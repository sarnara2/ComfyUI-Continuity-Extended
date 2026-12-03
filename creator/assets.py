"""The picker's folders and files: the listing walk, the roots it browses, what
one render carries in its own file.

Its own module because it needs core's `folder_paths` and nothing else — no
aiohttp, no PromptServer, no torch — so all of it can be tested with that one
module stubbed, while `server_routes` drags in the whole install.
"""

import json
import os
import stat
import sys

import folder_paths


def classify(filename):
    for kind in ("image", "video", "audio"):
        if folder_paths.filter_files_content_types([filename], [kind]):
            return kind
    return None


def scan(root, annotation="", *, allow_file_links=True, skip_projects=False):
    """Walk one media folder -> `(assets, folders)`.

    `annotation` is ComfyUI's ` [output]` suffix.

    The folders come back because the folders *are* the answer: a shelf in the
    picker is a directory on this disk and nothing else, so the listing has to
    report every one of them — including the ones holding no media, which the
    file rows alone can never mention. A shelf that came from anywhere but here
    is a shelf that outlives the directory it named (#40): delete the input
    folder from a terminal and the picker went on offering its contents.

    Carried inside `path` rather than as a separate field because the path is
    the one thing that survives into creator_data: every consumer downstream —
    the thumb and probe routes here, `media.resolve` at execute time — already
    goes through `get_annotated_filepath`, so an annotated path is a file the
    whole pipeline can reach with no second load path.

    Read off `os.scandir`'s entries rather than `os.walk`'s names, because
    enumerating the directory has already answered everything this asks. Going
    back by path — `islink`, `getmtime`, `getsize` — is three more syscalls per
    file, and on Windows that is the entire cost of a listing: `FindFirstFileW`
    hands back the size and the timestamps inline, so `DirEntry.stat()` there is
    free for everything except a symlink, while `os.path.getmtime` on a path
    string is a fresh open through the whole filter driver stack, virus scanner
    included. On Linux and macOS the same change saves two syscalls of three and
    nothing was ever slow enough to notice, which is how a folder of renders
    that lists in a second here listed in minutes on someone's Windows
    server (#4).
    """
    assets = []
    folders = []
    pending = [root]
    index = 0
    while index < len(pending):
        directory = pending[index]
        index += 1
        try:
            with os.scandir(directory) as scan:
                entries = sorted(scan, key=lambda e: e.name)
        except OSError:
            continue
        if skip_projects and directory != root:
            names = {entry.name for entry in entries}
            if {"recovery", "references"} <= names and ("project.json" in names
                    or os.path.isfile(os.path.join(directory, "recovery", "previous.json"))):
                continue
        subfolder = os.path.relpath(directory, root)
        subfolder = "" if subfolder == "." else subfolder.replace(os.sep, "/")
        if subfolder:
            folders.append(subfolder)
        for entry in entries:
            if entry.name.startswith("."):
                continue
            try:
                if entry.is_dir(follow_symlinks=False):
                    # Windows reports a junction as a directory even in a
                    # no-follow query. Only descend into actual child folders.
                    if os.name == "nt" and entry.stat(follow_symlinks=False).st_reparse_tag == stat.IO_REPARSE_TAG_MOUNT_POINT:
                        continue
                    pending.append(entry.path)
                    continue
            except OSError:
                continue
            kind = classify(entry.name)
            if kind is None:
                continue
            # A symlink pointing outside the root is a file this pack cannot
            # open: `get_annotated_filepath` resolves the link and then refuses
            # it for leaving the folder, so listing it would offer a thumbnail
            # that fails at execute time with "not in the input folder any
            # more" — about a file that is plainly sitting right there.
            #
            # Not worked around: the containment check is core's and is the
            # thing standing between a crafted filename and the rest of the
            # disk. Symlinking media into input/ does not work; the flag that
            # does is `--input-directory`, and the README says so.
            #
            # `is_symlink` reads the type the enumeration already returned, so
            # what cost a syscall per file now costs one per symlink.
            if entry.is_symlink() and (not allow_file_links or not folder_paths.is_within_directory(root, entry.path)):
                continue
            try:
                info = entry.stat()
            except OSError:
                continue
            if not stat.S_ISREG(info.st_mode):
                continue
            relative = f"{subfolder}/{entry.name}" if subfolder else entry.name
            assets.append({
                "path": relative + annotation,
                "name": entry.name,
                "subfolder": subfolder,
                "kind": kind,
                "size": info.st_size,
                "mtime": info.st_mtime,
            })
    return assets, folders


def output_path(request, filename):
    """Resolve a scoped render locator without confusing equal relative names."""
    from . import legacy_media, outputs

    if filename.endswith(outputs.MANAGED_SUFFIX):
        relative = filename.removesuffix(outputs.MANAGED_SUFFIX)
        if relative.startswith(outputs.project_video_outputs.PREFIX):
            from . import projects
            try:
                return outputs.locate(relative, managed=True, project_store=outputs.project_video_outputs.media_store(request, relative))
            except (ValueError, OSError):
                return None
        return outputs.locate(relative, managed=True)
    if filename.endswith(" [output]"):
        return (outputs.locate(filename.removesuffix(" [output]"))
                or legacy_media.for_request(request, filename))
    return None


def input_path(request):
    """The absolute path behind a `?filename=` query, or None if it is not ours."""
    filename = request.query.get("filename", "")
    if filename.startswith("project-ref:"):
        from . import projects
        try:
            return os.fspath(projects.for_request(request).resolve_reference(filename))
        except (projects.ProjectError, OSError):
            return None
    if filename.endswith((" [continuity-output]", " [output]")):
        return output_path(request, filename)
    from . import legacy_media
    migrated = legacy_media.for_request(request, filename)
    if migrated is not None:
        return migrated
    if not filename or not folder_paths.exists_annotated_filepath(filename):
        return None
    return folder_paths.get_annotated_filepath(filename)


def read_embedded(path, keys=("prompt", "workflow"), *, present_only=False):
    """The `prompt` and `workflow` a finished render carries in its own file.

    Both save nodes write them — `MiniMaxH3Save` into the MP4's container tags,
    `MiniMaxH3SaveImage` into the PNG's text chunks — for the reason core's
    savers do: a render dropped back onto the canvas rebuilds the node that made
    it. Which means the file already holds every field a preset wants, and the
    only thing missing was a way for the browser to read it.

    Two readers because they are two containers, chosen by extension rather than
    by trying one and catching: `av` cannot see a PNG's text chunks and PIL
    cannot open an MP4, so a fallback chain here would only turn "the wrong
    reader" into "no metadata", which is the same answer for a file that has
    none and a file we failed to read.

    By default each requested field is returned, including missing fields as
    None. present_only preserves the distinction between absent and damaged
    tags. A present but unreadable producer is an invalid descriptor, so older
    consumers that fall back on None also refuse to guess its identity.
    """
    if os.path.splitext(path)[1].lower() in (".png", ".webp"):
        from PIL import Image

        with Image.open(path) as image:
            raw = {key: image.info[key] for key in keys if key in image.info}
    else:
        import av  # ComfyUI's own decoder stack, as `server_routes._read_header`.

        with av.open(path) as container:
            raw = {key: container.metadata[key] for key in keys if key in container.metadata}

    out = {} if present_only else dict.fromkeys(keys)
    for key, value in raw.items():
        try:
            out[key] = json.loads(value) if value else None
        except (TypeError, ValueError):
            out[key] = None
        # A caller reading a tagged file must never mistake an unreadable
        # producer for a legacy file and fall back to another graph node.
        if key == "continuity_producer" and out[key] is None:
            out[key] = {}
    return out


def render_metadata(path):
    """Return the producing node for regular renders and lineage for joint ones."""
    from .card_take_metadata import DETAILS_TAG
    from .neuraltwin import PRODUCER_KEY

    joint_key = "mmc_joint_upscale"
    values = read_embedded(path, ("prompt", "workflow", PRODUCER_KEY, joint_key, DETAILS_TAG), present_only=True)
    producer = values.get(PRODUCER_KEY)
    identity = None
    if isinstance(producer, dict):
        node = producer.get("node")
        index = producer.get("index", 0)
        valid_node = (isinstance(node, str) and bool(node.strip())) or (type(node) is int and node >= 0)
        if valid_node and type(index) is int and index >= 0:
            identity = {"node": str(node), "index": index}
    joint = values.get(joint_key)
    valid_joint = isinstance(joint, dict) and isinstance(joint.get("takes"), list) and bool(joint["takes"])
    invalid = None
    if joint_key in values and not valid_joint:
        invalid = "joint_upscale"
    elif PRODUCER_KEY in values and identity is None:
        invalid = "producer"
    details = values.get(DETAILS_TAG)
    take_prompt = details.get("model_prompt") if isinstance(details, dict) else None
    if not isinstance(take_prompt, str) or len(take_prompt) > 128_000 or not take_prompt.strip():
        take_prompt = None
    return {"prompt": values.get("prompt"), "workflow": values.get("workflow"),
            "producer": identity, "take_prompt": take_prompt,
            "joint_upscale": joint if valid_joint else None,
            **({"invalid_provenance": invalid} if invalid else {})}


def picker_root(name):
    """The absolute path of a root the picker browses, or None.

    Named rather than derived from a file, because the folder routes act on a
    directory and a directory has no ` [output]` suffix to read a root out of. Same two roots either way — nothing here rearranges `[temp]`.
    """
    if name == "output":
        from . import outputs
        return os.path.realpath(outputs.directory())
    if name == "legacy-output":
        return os.path.realpath(folder_paths.get_output_directory())
    if name in ("input", "", None):
        return os.path.realpath(folder_paths.get_input_directory())
    return None


def picker_path(root, relative, *, output=False):
    """Safe actual path for picker actions. Actions never follow output aliases."""
    if output and relative:
        from . import outputs, storage

        relative = outputs.valid_relative(relative)
        if relative is None:
            return None
        try:
            path = storage._safe(root, relative)
            if outputs.project_video_outputs.in_nested_project(path, root):
                return None
            return path
        except (storage.StorageError, OSError):
            return None
    try:
        target = os.path.realpath(os.path.join(root, relative))
        return target if folder_paths.is_within_directory(root, target) else None
    except (OSError, ValueError):
        return None


def clean_subfolder(raw):
    """A user-typed shelf name as a safe root-relative directory, or None.

    Rejects rather than sanitizes: a name that needs rewriting to be safe is a
    name the user should see refused, not silently changed.
    """
    raw = str(raw).strip().strip("/")
    if not raw:
        return ""
    parts = raw.replace("\\", "/").split("/")
    if any(not p or p.startswith(".") for p in parts):
        return None
    return "/".join(parts)


def reveal_command(path):
    """The OS's own "show me this folder", as an argv."""
    if sys.platform == "darwin":
        return ["open", path]
    if sys.platform.startswith("win"):
        return ["explorer", path]
    return ["xdg-open", path]
