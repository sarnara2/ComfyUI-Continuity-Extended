"""Continuity's saved render locations and compatibility with older outputs."""

import hashlib
import json
import os
import re

from . import project_video_outputs, storage


MANAGED_SUFFIX = " [continuity-output]"
LEGACY_SUFFIX = " [output]"
_SHEET_RUN = re.compile(r"continuity_h3image_sheet_[0-9a-f]{32}\Z")
_DIGEST = re.compile(r"[0-9a-f]{64}\Z")


def directory():
    return storage._safe(storage.node_root(), os.path.join("user_data", "output"))


def legacy_directory():
    import folder_paths

    return os.path.realpath(folder_paths.get_output_directory())


def output_roots():
    return directory(), legacy_directory()


def ensure_library():
    from . import output_migration

    return output_migration.ensure(legacy_directory(), directory())


def valid_relative(name):
    if not isinstance(name, str) or not name or len(name) > 4096:
        return None
    name = name.replace("\\", "/")
    if any(not part or part.startswith(".") or part.endswith((" ", "."))
           or ILLEGAL.search(part) for part in name.split("/")):
        return None
    return name


def mesh_shelves(managed):
    return (MESHES,) if managed else (LEGACY_MESHES, MESHES)


def is_mesh_path(name, *, managed):
    return (valid_relative(name) is not None and name.lower().endswith(".glb")
            and name.startswith(tuple(f"{shelf}/" for shelf in mesh_shelves(managed))))


def _mesh_preview(relative, root, managed):
    """Resolve only the cutout and known swatches next to a kept mesh."""
    if not isinstance(relative, str):
        return None
    folder, separator, filename = relative.replace("\\", "/").rpartition("/.lift/")
    if not separator or not filename.endswith(".png") or "/" in filename:
        return None
    stem = filename[:-4]
    base, _, suffix = stem.rpartition(".")
    stems = (stem, base) if suffix in MESH_MAPS else (stem,)
    try:
        path = storage._safe(root, f"{folder}/.lift/{filename}")
        if not os.path.isfile(path):
            return None
        for candidate in stems:
            mesh = f"{folder}/{candidate}.glb"
            if candidate and is_mesh_path(mesh, managed=managed) and os.path.isfile(storage._safe(root, mesh)):
                return path
    except storage.StorageError:
        pass
    return None


def managed_folder(name):
    if name.startswith(project_video_outputs.PREFIX):
        return project_video_outputs.file_path(name)
    return storage._safe(directory(), name)


def image_relocation_target(relative):
    """Canonical destination for a PNG from an old non-H3 model shelf."""
    name = valid_relative(relative)
    if name is None:
        return None
    parent, _, target = name.partition("/")
    shelf, slash, filename = target.partition("/")
    if (parent == MINIMAX_ROOT and slash and shelf in _RELOCATED_IMAGE_SHELVES
            and filename.lower().endswith(".png")):
        return target
    return None


def _image_relocation_record(root, relative):
    key = hashlib.sha256(relative.encode("utf-8")).hexdigest()
    return storage._safe(os.path.dirname(root), f"machine/prestage-output-relocations/{key}.json")


def _image_relocation_path(root, canonical, target):
    name = valid_relative(target)
    if (name is None or "/" not in name or not name.lower().endswith(".png")
            or name.rpartition("/")[0] != canonical.rpartition("/")[0]):
        raise ValueError("Invalid relocated PreStage image path")
    return storage._safe(root, name)


def _read_image_relocation(record):
    with open(record, "rb") as handle:
        data = handle.read(16 * 1024 + 1)
    if len(data) > 16 * 1024:
        raise ValueError("Invalid relocated PreStage image record")
    return json.loads(data)


@storage.serialized
def record_image_relocation(relative, target, *, old_version, sha256):
    """Publish an exact alias after a file has reached its new model shelf."""
    from . import file_identity

    name = valid_relative(relative)
    canonical = image_relocation_target(name)
    if (canonical is None or not isinstance(sha256, str) or not _DIGEST.fullmatch(sha256)
            or old_version is not None and (not isinstance(old_version, str) or not _DIGEST.fullmatch(old_version))):
        raise ValueError("Invalid relocated PreStage image evidence")
    root = directory()
    path = _image_relocation_path(root, canonical, target)
    if file_identity.digest_for_file(path) != sha256:
        raise ValueError("The relocated PreStage image is different from its source")
    record = _image_relocation_record(root, name)
    evidence = {"schema": 1, "source": name, "target": target, "old_version": old_version, "sha256": sha256}
    try:
        saved = _read_image_relocation(record)
    except FileNotFoundError:
        storage._write_json(record, evidence)
    else:
        if saved != evidence:
            raise ValueError("A different PreStage image already uses this relocation record")


def relocated_image(relative, *, old_version=None, output_root=None):
    """Resolve only a recorded intra-node image move with unchanged bytes."""
    from . import file_identity

    name = valid_relative(relative)
    canonical = image_relocation_target(name)
    if canonical is None:
        return None
    root = os.fspath(output_root) if output_root is not None else directory()
    try:
        data = _read_image_relocation(_image_relocation_record(root, name))
        if (not isinstance(data, dict) or data.get("schema") != 1 or data.get("source") != name
                or (old_version is not None and old_version != data.get("old_version"))):
            return None
        path = _image_relocation_path(root, canonical, data.get("target"))
        if isinstance(data.get("sha256"), str) and file_identity.digest_for_file(path) == data["sha256"]:
            return path
    except (OSError, ValueError):
        pass
    return None


def video_relocation_shelf(relative):
    name = valid_relative(relative)
    if name is None or not name.lower().endswith(".mp4"):
        return None
    return {"minimax/renders": H3_RENDERS,
            "minimax/renders/takes": H3_TAKES}.get(name.rpartition("/")[0])


def video_relocation_record(root, relative):
    key = hashlib.sha256(relative.encode("utf-8")).hexdigest()
    return storage._safe(os.path.dirname(root), f"machine/video-output-relocations/{key}.json")


def relocated_video(relative, *, old_version=None):
    """Keep old take locators embedded in saved whole videos usable after a move."""
    from . import file_identity

    shelf = video_relocation_shelf(relative)
    if shelf is None:
        return None
    root = directory()
    try:
        data = _read_image_relocation(video_relocation_record(root, relative))
        if (not isinstance(data, dict) or data.get("schema") != 1 or data.get("source") != relative
                or (old_version is not None and old_version != data.get("old_version"))):
            return None
        target = valid_relative(data.get("target"))
        if target is None or target.rpartition("/")[0] != shelf or not target.lower().endswith(".mp4"):
            return None
        path = storage._safe(root, target)
        digest = data.get("sha256")
        if isinstance(digest, str) and _DIGEST.fullmatch(digest) and file_identity.digest_for_file(path) == digest:
            return path
    except (OSError, ValueError):
        pass
    return None


def _relocated_sheet(name, old_version):
    parts = name.split("/")
    if len(parts) != 4 or "/".join(parts[:2]) not in CHARACTER_SHELVES or not _SHEET_RUN.fullmatch(parts[2]):
        return None
    from .sheet_image_output import legacy_alias

    path = legacy_alias(parts[2], parts[3], old_version=old_version)
    return os.fspath(path) if path is not None else None


def locate(relative, *, managed=False, old_version=None, project_store=None):
    """Resolve a saved output without confusing two files with the same name."""
    name = valid_relative(relative)
    root = directory() if managed else legacy_directory()
    if name is None:
        return _mesh_preview(relative, root, managed) if old_version is None else None
    from . import project_video_migration

    if managed and name.startswith(project_video_outputs.PREFIX):
        try:
            path = project_video_outputs.file_path(name, project_store=project_store)
            if os.path.isfile(path):
                if old_version is None:
                    return path
                from . import output_migration

                if output_migration.version(path) == old_version:
                    return path
        except (OSError, ValueError):
            pass
        if old_version is not None:
            return project_video_migration.historical(name, old_version=old_version, project_store=project_store)
        return None
    if managed and project_video_migration.source_shelf(name):
        evidence = project_video_migration.record(name)
        if evidence and (old_version is None or old_version in evidence["old_versions"]):
            return project_video_migration.historical(name, old_version=old_version, project_store=project_store,
                                                      evidence=evidence)
    try:
        path = os.path.normpath(existing_character_sheet_path(root, name) if managed else storage._safe(root, name))
    except storage.StorageError:
        return None
    if not managed and project_video_outputs.in_nested_project(path, root):
        return None
    if managed:
        moved_sheet = _relocated_sheet(name, old_version)
        if moved_sheet is not None:
            return moved_sheet
    else:
        from . import output_migration

        migrated = output_migration.resolve(root, directory(), name, old_version=old_version, prepared=True)
        if migrated is not None:
            return os.fspath(migrated)
    if os.path.isfile(path):
        if old_version is None:
            return path
        from . import output_migration

        if output_migration.version(path) == old_version:
            return path
    if not managed:
        # Old saved references keep their original [output] scope after a run moves.
        match = _LEGACY_LOCATION_FILE.fullmatch(name)
        if match:
            try:
                moved = storage._safe(directory(), f"{H3_LOCATION_SHEETS}/{match[1]}")
                if os.path.isfile(moved) and (old_version is None or output_migration.version(moved) == old_version):
                    return moved
            except (OSError, storage.StorageError):
                return None
    if managed:
        from . import video_archive

        return (relocated_image(name, old_version=old_version) or relocated_video(name, old_version=old_version)
                or video_archive.resolve(root, name, old_version=old_version))
    return None


def locator(filename):
    """Return a path for an output locator, including old migrated references."""
    if filename.endswith(MANAGED_SUFFIX):
        return locate(filename[:-len(MANAGED_SUFFIX)], managed=True)
    if filename.endswith(LEGACY_SUFFIX):
        return locate(filename[:-len(LEGACY_SUFFIX)])
    return None


def relative(path, *, project_store=None):
    absolute = os.path.abspath(path)
    if project_video_outputs.shelf_for_file(absolute):
        try:
            mapped = project_video_outputs.relative(absolute, project_store=project_store)
            return (mapped, True) if mapped else None
        except (ValueError, OSError):
            return None
    for managed, root in ((True, directory()), (False, legacy_directory())):
        try:
            name = os.path.relpath(absolute, root).replace(os.sep, "/")
            if valid_relative(name) is not None and os.path.normcase(storage._safe(root, name)) == os.path.normcase(absolute):
                return name, managed
        except (OSError, ValueError):
            continue
    return None


def report_reference(row):
    name = "/".join(part for part in (row.get("subfolder"), row.get("filename")) if part)
    if row.get("continuity_output"):
        return name + MANAGED_SUFFIX
    return f"{name} [{row.get('type') or 'output'}]"


def save_path(prefix, width, height):
    import folder_paths

    if prefix.startswith(project_video_outputs.PREFIX):
        project, local = project_video_outputs.rooted(prefix)
        # Validate the physical shelf before core creates anything, including symlink/junction checks.
        storage._safe(project, local)
        folder, stem, counter, subfolder, _ = folder_paths.get_save_image_path(local, project, width, height)
        stable = prefix.split("/", 2)[:2]
        return folder, stem, counter, "/".join([*stable, subfolder.replace(os.sep, "/")]), prefix
    ensure_library()
    if prefix.startswith(H3_LOCATION_SHEETS + "/"):
        storage._safe(directory(), prefix)
    return folder_paths.get_save_image_path(prefix, directory(), width, height)

# The shelves. All of them live under `continuity/` so the pack keeps one shelf
# in somebody else's output folder, and they are split one level deeper so the
# gallery sorts finished videos apart from PreStage stills with no special case
# in the picker: a shelf chip is just a subfolder, and these are subfolders.
#
# **These are the default and only the default.** They were `minimax/` until the
# pack stopped being named after one of its families, and an install that
# already has a settings file keeps whatever is in it.
# Where somebody's finished renders land is not something a rename gets to
# change under them.
RENDERS = "continuity/renders"
STILLS = "continuity/stills"
MINIMAX_ROOT = "minimax_h3"
H3_RENDERS = f"{MINIMAX_ROOT}/video_renders"
H3_TAKES = f"{MINIMAX_ROOT}/video_takes"
H3_LOCATION_SHEETS = f"{MINIMAX_ROOT}/sheets_image_location"
_LEGACY_LOCATION_FILE = re.compile(
    r"continuity/location_sheets/([0-9a-f]{32}/(?:[a-z]+(?:-[a-z0-9]+)?_[0-9]{5,}_\.png|video_[0-9]{5,}_\.mp4))")
H3_SHEETS = f"{MINIMAX_ROOT}/sheets_image_subject_object"
PREVIOUS_H3_SHEETS = f"{MINIMAX_ROOT}/sheets_image"
CHARACTER_SHELVES = (H3_SHEETS, PREVIOUS_H3_SHEETS)


def other_character_sheet_path(relative):
    """Same file under the other character-sheet shelf, never a sibling shelf."""
    parts = relative.split("/")
    shelf = "/".join(parts[:2])
    if shelf not in CHARACTER_SHELVES or any(
            not part or "\\" in part or part in {".", ".."} or part.endswith((" ", ".")) or ILLEGAL.search(part)
            for part in parts[2:]):
        return None
    other = PREVIOUS_H3_SHEETS if shelf == H3_SHEETS else H3_SHEETS
    return "/".join([other, *parts[2:]])


def existing_character_sheet_path(root, relative):
    """Prefer the exact spelling. A renamed shelf is an alias only inside the same root."""
    path = storage._safe(root, relative)
    alternate = other_character_sheet_path(relative)
    if alternate is not None and not os.path.exists(path):
        candidate = storage._safe(root, alternate)
        if os.path.exists(candidate):
            return candidate
    return path


IMAGE_SHELVES = {
    "h3image": "minimax_h3_image",
    "h3still": "minimax_h3_still",
    "flux3klein": "flux3_klein_image",
    "flux2klein": "flux2_klein_image",
    "ideogram4": "ideogram4_image",
    "qwenedit": "qwen_edit_image",
    "qwen21": "qwen_2_1_image",
}
_MINIMAX_IMAGE_FAMILIES = {"h3image", "h3still"}
_RELOCATED_IMAGE_SHELVES = {
    shelf for family, shelf in IMAGE_SHELVES.items() if family not in _MINIMAX_IMAGE_FAMILIES
} | {"krea2_image", "moss_image"}

# The third shelf, and the odd one out: nothing sampled it. What lands here came
# off the upscale bench, which writes the file itself rather than handing a
# prefix to a save node — so this one is a directory under the output folder and
# not a `filename_prefix`, and none of the cleaning below applies to it. It is
# named here anyway because where this pack's finished files go is one question
# with one answer, and a second module quietly spelling "continuity/upscaled"
# would be the start of two.
UPSCALED = f"{MINIMAX_ROOT}/upscaled"

# And the fourth, for the same reason as the third: the image-to-3D tool writes
# its mesh itself (`liftnode.py`), so this is a directory rather than a prefix.
MESHES = f"{MINIMAX_ROOT}/meshes"
LEGACY_MESHES = "continuity/meshes"
MESH_MAPS = ("base_color", "roughness", "metallic", "normal_map", "occlusion")

# And the fifth: Game Forge's projects (`creator/forge/`). A project is a folder
# of finished, engine-ready files somebody goes looking for, so it sits on a
# shelf beside the renders — and like the two above it is written by the pack
# itself, so this too is a directory and not a prefix.
FORGE = "continuity/forge"

# What the two shelves held before there was a second family: one folder each,
# with H3's name on the files in both. Kept because `settings.py` has to be able
# to recognise them — a machine that never typed a folder is on these, and
# migrating it onto the per-family defaults below must not look like a folder
# somebody chose. Saved timelines can also carry the old H3 video default.
#
# Spelled out rather than built off `RENDERS`, which is what they used to be:
# these name a folder that exists on somebody's disk, so they have to keep
# saying `minimax/` after the default above stopped.
LEGACY_VIDEO_PREFIX = "minimax/renders/H3"
LEGACY_IMAGE_PREFIX = "minimax/stills/prestage"

# Tokens core's `compute_vars` expands. Listed only so the error message can
# tell the user what *is* allowed when they typo one; core owns the real list.
TOKENS = ("%year%", "%month%", "%day%", "%hour%", "%minute%", "%second%",
          "%width%", "%height%")

# Windows cannot create these, and a workflow shared from a Mac should not
# produce a folder its Windows half cannot write into.
ILLEGAL = re.compile(r'[<>:"|?*\x00-\x1f]')


class PrefixError(ValueError):
    """A typed output prefix cannot be used as a path."""


def clean(raw, default):
    """A user-typed output prefix -> one `get_save_image_path` will accept.

    Raises `PrefixError` rather than repairing: a prefix that has to be
    rewritten to be safe is one the user should see refused, so the files land
    where the field says they will. The exception is a trailing slash, which is
    not a mistake but a folder — "my-project/" plainly means "in there, named
    the usual thing", so it keeps the default's stem.
    """
    text = ("" if raw is None else str(raw)).strip().replace("\\", "/")
    if not text:
        return default

    if text.startswith("/") or re.match(r"^[A-Za-z]:", text):
        raise PrefixError(
            f"output folder {raw!r}: use a path relative to the output folder.")

    # A trailing slash names a folder; keep the default's filename stem.
    if text.endswith("/"):
        text += default.rsplit("/", 1)[-1]

    parts = text.split("/")
    for part in parts:
        if not part:
            raise PrefixError(f"output folder {raw!r}: empty folder name.")
        if part in (".", ".."):
            raise PrefixError(f"output folder {raw!r}: '.' and '..' are not allowed.")
        if part.startswith("."):
            raise PrefixError(f"output folder {raw!r}: folder names cannot start with a dot.")
        if ILLEGAL.search(part):
            raise PrefixError(
                f"output folder {raw!r}: a name cannot contain any of < > : \" | ? *")
        if part.endswith(" ") or part.endswith("."):
            raise PrefixError(
                f"output folder {raw!r}: a name cannot end with a space or a dot.")
    return "/".join(parts)


def default_video(family, stem):
    """Where `family` files its renders when nobody has said otherwise.

    A folder per family under the renders shelf, named by the family id, and the
    family's own stem on the files in it. Two statements at once and both are
    wanted: the folder is what the gallery's shelf chips sort on, so a piece
    shot on LTX 2.5 is one click away from the H3 ones rather than interleaved
    with them, and the stem is what a file dragged out of that folder still says
    about itself.

    Composed here rather than written out in each `declare.py` so that the shape
    of the tree is one decision — a family declares its name, not its path.
    """
    if family == "h3":
        return f"{H3_RENDERS}/{stem}"
    return f"{RENDERS}/{family}/{stem}"


def default_image(family, stem):
    """Where `family` files its stills. The stills shelf, laid out the same way
    — see `default_video`, of which this is the other half."""
    folder = IMAGE_SHELVES.get(family, f"{family}_image")
    return image_prefix_for_family(f"{MINIMAX_ROOT}/{folder}/{stem}", family)


def image_prefix_for_family(prefix, family):
    """Keep MiniMax stills within the MiniMax model folder."""
    root, slash, rest = prefix.partition("/")
    if family is not None and family not in _MINIMAX_IMAGE_FAMILIES and slash and root.casefold() == MINIMAX_ROOT:
        return rest
    return prefix


# The blob's own key is no longer written by the UI — where files land is a
# preference of this machine and lives in `settings.py`, so a workflow shared
# with someone else does not carry your folder names to their disk. It is still
# *read*, because a hand-edited blob is a supported way to drive these nodes and
# a prefix typed into one has to mean something. Blob first, then the setting.
#
# `default` is the caller's and is required: it is that family's row of the
# settings file, and there is no pack-wide answer left to fall back to.
def project_video(prefix, family, project_id):
    if family == "h3" and project_id and prefix.rpartition("/")[0] == H3_RENDERS:
        return f"{project_video_outputs.shelf_prefix(project_id, 'video_renders')}/{prefix.rpartition('/')[2]}"
    return prefix


def video(data, default, *, family=None):
    """The prefix a Creator or Timeline render lands under."""
    prefix = clean(data.get("output_prefix"), default)
    if family == "h3" and prefix.casefold() in (LEGACY_VIDEO_PREFIX.casefold(), f"{RENDERS}/h3/h3"):
        prefix = default
    if prefix.startswith(project_video_outputs.PREFIX):
        raise PrefixError("The project video shelf is chosen from the active project.")
    return project_video(prefix, family, data.get("project_id"))


def image(data, default, family=None):
    """The prefix a PreStage still lands under."""
    return image_prefix_for_family(clean(data.get("output_prefix"), default), family)


def takes(prefix):
    """A render's prefix -> the prefix its individual passes land under.

    One folder deeper, and named for what is in it. A piece shot a pass at a
    time writes a file per pass as well as the piece, and those are working
    files: they are what a card plays instead of being sampled again, and they
    are of no interest once the piece is finished. In their own shelf they sort
    apart from the renders in the gallery and can be swept in one gesture; mixed
    in with them, a ten-card piece would bury the video it made.

    The stem is the render's own, so a take is recognisably from the same
    render as the file beside it.
    """
    folder, _, stem = prefix.rpartition("/")
    if folder == H3_RENDERS:
        return f"{H3_TAKES}/{stem}"
    parent, _, leaf = folder.rpartition("/")
    if leaf == "video_renders":
        return "/".join(part for part in (parent, "video_takes", stem) if part)
    return f"{folder}/takes/{stem}" if folder else f"takes/{stem}"
