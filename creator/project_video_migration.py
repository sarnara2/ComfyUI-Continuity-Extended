"""Read verified historical video names and retire the old server's temporary hardlinks."""
import hashlib
import json
import logging
import os
from pathlib import Path
import stat

from . import file_identity, project_video_outputs, projects, storage

_LOG = logging.getLogger(__name__)
_MARKER = "machine/project-video-migration-bridges.json"
_SUFFIXES = (".joint.safetensors", ".clown.safetensors")


def source_shelf(name):
    from . import outputs

    if not isinstance(name, str) or outputs.valid_relative(name) != name or not name.lower().endswith(".mp4"):
        return None
    if name.startswith(project_video_outputs.PREFIX):
        try:
            return project_video_outputs.parts(name)[1].rpartition("/")[0]
        except ValueError:
            return None
    return {
        outputs.H3_TAKES: "video_takes", outputs.H3_RENDERS: "video_renders",
        outputs.H3_RENDERS + "/assembled": "video_renders/assembled",
        "minimax/renders": "video_renders", "minimax/renders/takes": "video_takes",
    }.get(name.rpartition("/")[0])


def record(name):
    from . import outputs

    shelf = source_shelf(name)
    if shelf is None:
        return None
    key = hashlib.sha256(name.encode("utf-8")).hexdigest()
    try:
        filename = storage._safe(os.path.dirname(outputs.directory()), f"machine/project-video-relocations/{key}.json")
        data = outputs._read_image_relocation(filename)
        if not isinstance(data, dict) or (data.get("schema"), data.get("owner"), data.get("source")) != (1, "default", name):
            return None
        targets, versions, digest = data.get("targets"), data.get("old_versions"), data.get("sha256")
        if (not isinstance(targets, list) or not 0 < len(targets) <= 64
                or not isinstance(versions, list) or len(versions) > 128
                or not all(isinstance(v, str) and outputs._DIGEST.fullmatch(v) for v in [digest, *versions])
                or not all(isinstance(t, str) and t.startswith(project_video_outputs.PREFIX)
                           and source_shelf(t) == shelf for t in targets)
                or name.startswith(project_video_outputs.PREFIX) and targets != [name]):
            return None
        return data
    except (OSError, ValueError, TypeError, RecursionError):
        return None


def historical(name, *, old_version=None, project_store=None, expected_sha=None, evidence=None):
    """Only a signed-in owner's registered target with the original bytes can satisfy an old name."""
    row = evidence if evidence is not None else record(name)
    if not row or (old_version is not None and old_version not in row["old_versions"]
                   or expected_sha is not None and expected_sha != row["sha256"]):
        return None
    try:
        studio = project_store or project_video_outputs.store()
        if studio.owner != row["owner"]:
            return None
    except (OSError, ValueError):
        return None
    for target in row["targets"]:
        try:
            path = project_video_outputs.file_path(target, project_store=studio)
            if file_identity.digest_for_file(path) == row["sha256"]:
                return path
        except (OSError, ValueError):
            continue
    return None


def content_key(locator, path):
    """Separate project copies can still match immutable whole-video provenance."""
    from . import outputs

    if not path:
        return None
    if locator.endswith(outputs.LEGACY_SUFFIX):
        # These names can have different bytes than equally named managed files.
        # Read the candidate's canonical identity, whose content is checked below.
        place = outputs.relative(path)
        name = place[0] if place and place[1] else ""
    elif locator.endswith(outputs.MANAGED_SUFFIX):
        name = locator.removesuffix(outputs.MANAGED_SUFFIX).replace("\\", "/")
    else:
        return None
    row = record(name)
    if row and file_identity.digest_for_file(path) == row["sha256"]:
        return row["sha256"]
    return None


def _is_ntfs(root):
    if os.name != "nt":
        return False
    import ctypes

    volume = ctypes.create_unicode_buffer(32768)
    fs = ctypes.create_unicode_buffer(64)
    api = ctypes.windll.kernel32
    return bool(api.GetVolumePathNameW(os.fspath(root), volume, len(volume))
                and api.GetVolumeInformationW(volume.value, None, 0, None, None, None, fs, len(fs))
                and fs.value.upper() == "NTFS")


def _bridge_paths(row, studio, shared):
    if not isinstance(row, dict):
        raise ValueError("Invalid migration bridge.")
    source, target = row.get("source"), row.get("target")
    if (not isinstance(source, str) or not isinstance(target, str)
            or type(row.get("size")) is not int or row["size"] <= 0
            or type(row.get("mtime_ns")) is not int or row["mtime_ns"] <= 0):
        raise ValueError("Invalid migration bridge identity.")
    suffix = next((ext for ext in _SUFFIXES if source.endswith(ext)), "")
    if suffix and not target.endswith(suffix):
        raise ValueError("Mismatched migration payload.")
    old = source.removesuffix(suffix) if suffix else source
    new = target.removesuffix(suffix) if suffix else target
    if (not old.startswith(("minimax_h3/video_takes/", "minimax_h3/video_renders/", "project-video/"))
            or not new.startswith("project-video/") or source_shelf(old) is None
            or source_shelf(old) != source_shelf(new)
            or old.startswith("project-video/") and old != new):
        raise ValueError("Invalid migration bridge path.")
    # Disallow a remapped/removed/foreign target even if files happen to share bytes.
    evidence = record(old)
    if not evidence or new not in evidence["targets"]:
        raise ValueError("Unknown migration bridge.")
    canonical = project_video_outputs.file_path(new, project_store=studio)
    return Path(storage._safe(shared, source)), projects._normal(canonical + suffix)


def _retire(source, target, row):
    # Capture the link before the final identity check so another writer cannot
    # swap an unrelated file into the pathname between the check and unlink.
    if source == target:
        return False

    def proven(link):
        info = link.lstat()
        return (stat.S_ISREG(info.st_mode) and info.st_nlink >= 2
                and info.st_size == row["size"] and info.st_mtime_ns == row["mtime_ns"]
                and os.path.samestat(info, target.lstat()))

    # A process stopped just after rename leaves a recognizable, resumable link.
    key = hashlib.sha256((row["source"] + "\0" + row["target"]).encode()).hexdigest()
    held = source.with_name(".continuity-bridge-" + key)
    if held.exists():
        if not proven(held):
            return False
        held.unlink()
    if not source.exists():
        return True
    if not proven(source):
        return False
    source.rename(held)
    try:
        if not proven(held):
            return False
        held.unlink()
        return True
    finally:
        if held.exists() and not source.exists():
            try:
                # NTFS rename never replaces a concurrently re-created source.
                held.rename(source)
            except OSError:
                _LOG.warning("Retained a migration bridge for recovery at %s", held)


def retire_legacy_bridges():
    """On new-backend startup, release only old-server compatibility hardlinks from a published migration."""
    from . import outputs

    try:
        shared = outputs.directory()
        marker = Path(storage._safe(os.path.dirname(shared), _MARKER))
        if not marker.is_file() or not _is_ntfs(shared):
            return
        with marker.open("rb") as handle:
            raw = handle.read(8 * 1024 * 1024 + 1)
        if len(raw) > 8 * 1024 * 1024:
            return
        plan = json.loads(raw)
        if not isinstance(plan, dict) or (plan.get("schema"), plan.get("owner")) != (1, "default"):
            return
        entries = plan.get("entries")
        if not isinstance(entries, list) or not 0 < len(entries) <= 20000:
            return
        studio = projects.for_owner("default", migrate=False)
        complete = True
        for row in entries:
            try:
                source, target = _bridge_paths(row, studio, shared)
                complete = _retire(source, target, row) and complete
            except (OSError, ValueError):
                complete = False
        if complete and marker.read_bytes() == raw:
            marker.unlink()
        elif not complete:
            _LOG.warning("Some historical video bridges could not be verified; retained them for review.")
    except (OSError, ValueError, RecursionError):
        _LOG.warning("Continuity could not read the project video migration marker.", exc_info=True)

