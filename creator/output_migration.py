"""Move proven Continuity artifacts out of ComfyUI's shared output directory."""

from collections import Counter
from functools import lru_cache
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import threading

from . import assets, file_identity, outputs, storage, take_latents


INDEX = ".continuity-output-migration"
_PART = re.compile(r"[0-9a-f]{32}\Z")
_DIGEST = re.compile(r"[0-9a-f]{64}\Z")
_OWNERS = {"MiniMaxH3Creator": "creator_data", "MiniMaxH3Timeline": "timeline_data",
           "MiniMaxH3PreStage": "prestage_data"}
_IMAGE_SHELVES = {*outputs.IMAGE_SHELVES.values(), "krea2_image", "moss_image"}
_SHELVES = {"video_renders": ".mp4", "video_takes": ".mp4", **dict.fromkeys(_IMAGE_SHELVES, ".png")}
_FIELDS = ("prompt", "continuity_producer", "mmc_whole_parts", "mmc_take_part")
_ARCHIVE_PREFIXES = ("minimax/renders/", "continuity/renders/h3/")
# Frozen source shelf in the historical ComfyUI relocation ledger.
_SHEET_BUCKET = outputs.PREVIOUS_H3_SHEETS.split("/")[-1]
_SHEET_RUN = re.compile(r"continuity_sheet_[0-9a-f]{32}\Z")
_SHEET_TYPES = {".png", ".mp4", ".json", ".txt"}
_MESH_BUCKET = "meshes"
_lock = threading.Lock()
_finished = {}
_log = logging.getLogger(__name__)


def _redirect(path):
    return path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction())


def _path(root, relative):
    parts = relative.split("/")
    if any(not part or part in {".", ".."} or part.endswith((".", " "))
           or re.search(r'[\\:\x00-\x1f<>"|?*]', part) for part in parts):
        raise ValueError("Invalid Continuity migration path")
    path = root
    for part in parts:
        path /= part
        if _redirect(path):
            raise ValueError("Continuity migration cannot follow a filesystem link")
    if not path.resolve().is_relative_to(root):
        raise ValueError("Continuity migration path leaves its root")
    return path


def _relative_kind(relative):
    parts = relative.split("/")
    if len(parts) < 3 or parts[0] != outputs.MINIMAX_ROOT or any(part.startswith(".") for part in parts):
        return None
    if parts[1] == _SHEET_BUCKET and len(parts) >= 4 and _SHEET_RUN.fullmatch(parts[2]):
        return _SHEET_BUCKET if Path(parts[-1]).suffix.lower() in _SHEET_TYPES else None
    if parts[1] == _MESH_BUCKET and Path(parts[-1]).suffix.lower() == ".glb":
        return _MESH_BUCKET
    expected = _SHELVES.get(parts[1])
    return ("image" if expected == ".png" else parts[1]) if expected and parts[-1].lower().endswith(expected) else None


def _candidates(root):
    for shelf in sorted((*_SHELVES, _SHEET_BUCKET, _MESH_BUCKET)):
        try:
            base = _path(root, f"{outputs.MINIMAX_ROOT}/{shelf}")
        except ValueError:
            continue
        for directory, dirs, files in os.walk(base, followlinks=False):
            parent = Path(directory)
            dirs[:] = sorted(name for name in dirs if not name.startswith(".") and not _redirect(parent / name))
            for name in sorted(files):
                candidate = parent / name
                relative = candidate.relative_to(root).as_posix()
                kind = _relative_kind(relative)
                if kind and not _redirect(candidate) and candidate.is_file():
                    yield relative, candidate, kind


def _known_producer(node, kind):
    if not isinstance(node, dict):
        return False
    name = node.get("class_type")
    wanted = {"MiniMaxH3PreStage"} if kind == "image" else {"MiniMaxH3Creator", "MiniMaxH3Timeline"}
    inputs = node.get("inputs")
    if name not in wanted or not isinstance(inputs, dict):
        return False
    try:
        return isinstance(json.loads(inputs.get(_OWNERS[name], "")), dict)
    except (TypeError, ValueError):
        return False


def _provenance(path, kind):
    """Use embedded owner metadata, never a coincidentally similar filename."""
    try:
        if kind == "image":
            embedded = assets.read_embedded(path, keys=_FIELDS)
        else:
            import av

            with av.open(os.fspath(path)) as source:
                raw = {key: source.metadata.get(key) for key in _FIELDS}
            embedded = {"mmc_take_part": raw.pop("mmc_take_part")}
            for key, value in raw.items():
                try:
                    embedded[key] = json.loads(value)
                except (TypeError, ValueError):
                    pass
    except (OSError, ValueError):
        return None
    part = embedded.get("mmc_take_part")
    if kind == "video_takes" and isinstance(part, str) and _PART.fullmatch(part):
        return "continuity_take"
    parts = embedded.get("mmc_whole_parts")
    if kind == "video_renders" and isinstance(parts, dict) and parts.get("version") == 1:
        rows = parts.get("parts")
        if isinstance(rows, list) and rows and all(isinstance(row, dict) and (
                isinstance(row.get("part"), str) and _PART.fullmatch(row["part"])
                or isinstance(row.get("file"), str) and type(row.get("start")) in (int, float)
                and type(row.get("duration")) in (int, float) and row["duration"] > 0) for row in rows):
            return "continuity_reel"
    prompt = embedded.get("prompt")
    if not isinstance(prompt, dict):
        return None
    producer = embedded.get("continuity_producer")
    if isinstance(producer, dict) and type(producer.get("index")) is int and producer["index"] >= 0:
        if _known_producer(prompt.get(str(producer.get("node"))), kind):
            return "continuity_producer"
        return None
    # Some early expanded graphs recorded the saver directly. Require its
    # exact generated destination prefix, as multiple savers can share a graph.
    saver = "MiniMaxH3SaveImage" if kind == "image" else "MiniMaxH3Save"
    match = re.fullmatch(r"(.+)_\d{5,}_(?:s\d+)?\.[^.]+", path.name)
    if match and any(isinstance(node, dict) and node.get("class_type") == saver
                     and isinstance(node.get("inputs"), dict)
                     and isinstance(node["inputs"].get("filename_prefix"), str)
                     and Path(node["inputs"]["filename_prefix"].replace("\\", "/")).name == match[1]
                     for node in prompt.values()):
        return "continuity_saver"
    return None


def inventory(source_root, *, verify_archived=False):
    """Count header ownership, with optional exact checks of unmarked takes."""
    root = Path(source_root).resolve()
    archive = _archive(root) if verify_archived else {}
    rows = Counter()
    for relative, path, kind in _candidates(root):
        if kind == _SHEET_BUCKET:
            try:
                proof = archive.get(relative)
                verified = proof and _archived(root, proof, _fingerprint(path))
            except (OSError, ValueError):
                verified = False
            rows[(kind, "verified_sheet_archive" if verified else "unverified")] += 1
            continue
        proof = _provenance(path, kind)
        if not proof and verify_archived and kind != "image":
            try:
                sidecar = _path(root, relative + take_latents.SUFFIX)
                candidate = archive.get(relative)
                if candidate or sidecar.is_file():
                    observed = _fingerprint(path)
                    if sidecar.is_file() and _clown_sidecar(sidecar, observed):
                        proof = "clown_sidecar"
                    elif candidate and _archived(root, candidate, observed):
                        proof = "verified_archive"
            except (OSError, ValueError):
                pass
        rows[(relative.split("/")[1], proof or "unverified")] += 1
    return dict(rows)


def version(path):
    """The exact pre-migration file version used by existing cover records."""
    with Path(path).open("rb") as stream:
        stamp = file_identity.file_stamp(stream)
    return hashlib.sha256(repr(stamp).encode("ascii")).hexdigest() if stamp else None


def _fingerprint(path):
    before = path.stat()
    observed = version(path)
    digest = file_identity.digest_for_file(path, use_cache=False)
    after = path.stat()
    if (not stat.S_ISREG(after.st_mode) or not os.path.samestat(before, after)
            or before.st_size != after.st_size or before.st_mtime_ns != after.st_mtime_ns
            or version(path) != observed):
        raise ValueError("The artifact changed during migration verification")
    return {"sha256": digest, "size": before.st_size, "mtime_ns": before.st_mtime_ns, "version": observed}


def _clown_sidecar(path, video):
    try:
        if path.stat().st_size > take_latents.MAX_BYTES:
            return False
        with path.open("rb") as handle:
            size = int.from_bytes(handle.read(8), "little")
            if not 0 < size <= 131072:
                return False
            header = json.loads(handle.read(size))
        if not isinstance(header, dict) or set(header) != {"anchor", "tail", "__metadata__"}:
            return False
        values = json.loads(header["__metadata__"]["continuity_clown"])
        return values.get("version") == take_latents.VERSION and values.get("file") == {
            key: video[key] for key in ("sha256", "size", "mtime_ns")}
    except (OSError, TypeError, ValueError, KeyError, AttributeError):
        return False


def _archive_path():
    import folder_paths

    return _path(Path(folder_paths.get_user_directory()).resolve(), "default/continuity/legacy-migration.json")


def _archive(source):
    """Use the earlier verified Continuity copy report, never shelf names alone."""
    try:
        path = _archive_path()
        if path.stat().st_size > 16 * 1024 * 1024:
            return {}
        with path.open(encoding="utf-8") as handle:
            report = json.load(handle)
        if report.get("schema") != 1 or report.get("mode") != "copy" or Path(report["roots"]["output"]).resolve() != source:
            return {}
        mapping, entries = report["mapping"]["output"], report["entries"]
        if not isinstance(mapping, dict) or not isinstance(entries, list):
            return {}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}
    proven, conflicting = {}, set()
    for row in entries:
        if not isinstance(row, dict) or row.get("scope") != "output" or row.get("target_scope") != "output" \
                or row.get("status") not in {"copied", "identical"} or row.get("sidecar") is not False:
            continue
        old, new = row.get("old"), row.get("new")
        if not isinstance(old, str) or not isinstance(new, str) or mapping.get(old) != new \
                or not isinstance(row.get("sha256"), str) or not _DIGEST.fullmatch(row["sha256"]) \
                or type(row.get("size")) is not int or type(row.get("mtime_ns")) is not int:
            continue
        kind = _relative_kind(new)
        old_take = kind == "video_takes" and old.startswith(_ARCHIVE_PREFIXES) and "/takes/" in old
        old_sheet = kind == _SHEET_BUCKET and old == "minimax_sheets/" + new.split("/", 2)[-1]
        old_mesh = kind == _MESH_BUCKET and old == "continuity/meshes/" + new.split("/", 2)[-1]
        if not (old_take or old_sheet or old_mesh):
            continue
        if new in proven and proven[new]["sha256"] != row["sha256"]:
            conflicting.add(new)
        proven[new] = row
    return {relative: row for relative, row in proven.items() if relative not in conflicting}


def _archived(source, evidence, observed):
    if any(observed[key] != evidence[key] for key in ("sha256", "size", "mtime_ns")):
        return False
    original = _path(source, evidence["old"])
    return not original.exists() or _same_bytes(original, evidence)


def _verified_sheet_runs(source, target, archived):
    """Require a complete prior record and its bridge run’s actual manifest."""
    runs = {}
    for relative, row in archived.items():
        if _relative_kind(relative) == _SHEET_BUCKET:
            run = relative.split("/")[2]
            runs.setdefault(run, {})[relative] = row
    approved = set()
    for run, members in runs.items():
        prefix = f"{outputs.PREVIOUS_H3_SHEETS}/{run}/"
        manifest = prefix + run + ".json"
        try:
            if manifest not in members:
                continue
            paths = {}
            for relative, row in members.items():
                path = _path(source, relative)
                if not path.exists():
                    path = Path(outputs.existing_character_sheet_path(target, relative))
                # A same-size replacement on a coarse filesystem can retain
                # its timestamp. Re-read contents before retiring a sheet.
                if not _same_bytes(path, row, use_cache=False):
                    break
                paths[relative] = path
            if len(paths) != len(members) or paths[manifest].stat().st_size > 16 * 1024 * 1024:
                continue
            if _declared_sheet_files(paths, manifest, prefix, run):
                approved.add(run)
        except (OSError, ValueError):
            continue
    return approved


def _declared_sheet_files(paths, manifest, prefix, run):
    def metadata(path, owner):
        if path.stat().st_size <= 16 * 1024 * 1024:
            with path.open(encoding="utf-8") as handle:
                data = json.load(handle)
            if isinstance(data, dict) and data.get("pipeline") == "character_sheet_v1" and data.get("name") == owner:
                return data
        return {}

    def finished(record, directory):
        filename = record.get("sheetFile")
        return isinstance(filename, str) and filename.lower().endswith(".png") and directory + filename in paths \
            and "/" not in filename and "\\" not in filename

    root = metadata(paths[manifest], run)
    suite = root.get("suite")
    if not isinstance(suite, dict):
        return finished(root, prefix)
    boards = suite.get("boards")
    if suite.get("name") != run or not isinstance(boards, list) or not 1 <= len(boards) <= 64:
        return False
    for entry in boards:
        board = entry.get("folder") if isinstance(entry, dict) else None
        if not isinstance(board, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,120}", board):
            return False
        directory = f"{prefix}{board}/"
        path = paths.get(directory + board + ".json")
        if path is None or not finished(metadata(path, board), directory):
            return False
    return True


def _index_dir(source, target):
    key = hashlib.sha256(os.path.normcase(str(source)).encode("utf-8")).hexdigest()
    return _path(target, f"{INDEX}/{key}")


def _record_path(index, relative):
    name = hashlib.sha256(relative.encode("utf-8")).hexdigest() + ".json"
    return _path(index, name)


@lru_cache(maxsize=4096)
def _read_record(path, stamp):
    with path.open(encoding="utf-8") as handle:
        record = json.load(handle)
    if not isinstance(record, dict) or record.get("schema") != 1 or not isinstance(record.get("path"), str):
        raise ValueError("Continuity migration record is invalid")
    members, relative = record.get("members"), record["path"]
    kind = _relative_kind(relative)
    paired = kind in {"video_takes", "video_renders"}
    if not kind or not isinstance(members, dict) or set(members) not in (
            {relative}, {relative, relative + take_latents.SUFFIX} if paired else {relative}):
        raise ValueError("Continuity migration records have invalid paths")
    if any(not isinstance(row, dict) or not isinstance(row.get("sha256"), str) or not _DIGEST.fullmatch(row["sha256"])
           or type(row.get("size")) is not int or type(row.get("mtime_ns")) is not int
           or any(value is not None and (not isinstance(value, str) or not _DIGEST.fullmatch(value))
                  for value in (row.get("version"), row.get("target_version"))) for row in members.values()):
        raise ValueError("Continuity migration records have invalid evidence")
    return record


def _load_record(path):
    return _read_record(path, file_identity.version_for_file(path))


def _same_bytes(path, expected, *, use_cache=False):
    info = path.stat()
    return (stat.S_ISREG(info.st_mode) and info.st_size == expected["size"] and info.st_mtime_ns == expected["mtime_ns"]
            and file_identity.digest_for_file(path, use_cache=use_cache) == expected["sha256"])


def _publish(source, target, evidence):
    target.parent.mkdir(parents=True, exist_ok=True)
    handle, filename = tempfile.mkstemp(prefix=".continuity-output-", dir=target.parent)
    temporary = Path(filename)
    try:
        with os.fdopen(handle, "wb") as destination, source.open("rb") as original:
            shutil.copyfileobj(original, destination, 1024 * 1024)
            destination.flush()
            os.fsync(destination.fileno())
        shutil.copystat(source, temporary)
        if not _same_bytes(temporary, evidence):
            raise ValueError("Continuity output copy differs from its source")
        # Windows rename and POSIX linking publish without overwriting a file
        # that a renderer could have created after this migration began.
        if os.name == "nt":
            temporary.rename(target)
        else:
            os.link(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)


def _retire(source, target, record):
    for relative, evidence in record["members"].items():
        managed, relocated = _managed_destination(target, relative, evidence)
        if (not _same_bytes(managed, evidence)
                or not relocated and version(managed) != evidence.get("target_version")):
            raise ValueError("The destination changed. Continuity kept the old artifact.")
    for relative, evidence in record["members"].items():
        original = _path(source, relative)
        pending = _pending(source, relative, evidence)
        if pending.exists():
            if not _same_bytes(pending, evidence):
                raise ValueError("The pending legacy file differs from the original")
            pending.unlink()
        if not original.exists():
            continue
        if not _same_bytes(original, evidence) or version(original) != evidence.get("version"):
            raise ValueError("The legacy path was reused by a different file")
        # If a writer replaces the path between the check and rename, keep
        # the renamed file accessible at its former location when possible.
        original.rename(pending)
        if not _same_bytes(pending, evidence):
            if not original.exists():
                pending.rename(original)
            raise ValueError("The legacy file changed while it was being moved")
        pending.unlink()


def _pending(source, relative, evidence):
    marker = hashlib.sha256(f"{relative}|{evidence['sha256']}".encode()).hexdigest()
    parent = relative.rpartition("/")[0]
    return _path(source, parent + "/.continuity-output-" + marker)


def _managed_destination(root, relative, row):
    path = _path(root, relative)
    if relative.startswith(outputs.PREVIOUS_H3_SHEETS + "/") and not path.exists():
        changed = Path(outputs.existing_character_sheet_path(root, relative))
        if changed != path and changed.is_file():
            return changed, True  # Callers verify the ledger's exact bytes.
    previous_version = row.get("target_version")
    if (previous_version is not None and relative.lower().endswith(".mp4")
            and os.path.normcase(root) == os.path.normcase(outputs.directory())):
        from . import project_video_migration

        # The legacy Comfy output and Continuity output can contain two different
        # videos under the same old name. Follow only this legacy ledger's bytes.
        moved = project_video_migration.historical(relative, expected_sha=row["sha256"])
        if moved is not None:
            return Path(moved), True
        if not path.exists():
            from . import video_archive

            archived = video_archive.resolve(root, relative, old_version=previous_version, expected_sha=row["sha256"])
            if archived is not None:
                return Path(archived), True
    if previous_version is not None and not path.is_file():
        relocated = outputs.relocated_image(relative, old_version=previous_version, output_root=root)
        if relocated is not None:
            return Path(relocated), True
    return path, False


def _migrate(source, target, index, relative, kind, archive, copy_only):
    path = _path(source, relative)
    source_version = version(path)
    if source_version is None:
        raise ValueError("The filesystem cannot identify this artifact's exact version")
    proof = _provenance(path, kind) if kind not in {_SHEET_BUCKET, _MESH_BUCKET} else None
    evidence = None
    side = relative + take_latents.SUFFIX
    sidecar = _path(source, side) if kind in {"video_takes", "video_renders"} else None
    paired = sidecar is not None and sidecar.is_file()
    if paired:
        side_version = version(sidecar)
        evidence = _fingerprint(path)
        if side_version is None or not _clown_sidecar(sidecar, evidence):
            raise ValueError("The Clown sidecar does not belong to its take")
        proof = proof or "clown_sidecar"
    if not proof and archive:
        evidence = evidence or _fingerprint(path)
        if _archived(source, archive, evidence):
            proof = "verified_sheet_archive" if kind == _SHEET_BUCKET else "verified_archive"
    if not proof:
        return False
    members = {relative: evidence or _fingerprint(path)}
    if members[relative]["version"] != source_version:
        raise ValueError("The artifact changed after its ownership was checked")
    if paired:
        members[side] = _fingerprint(sidecar)
        if members[side]["version"] != side_version:
            raise ValueError("The sidecar changed after its ownership was checked")

    for member, row in members.items():
        managed = _path(target, outputs.other_character_sheet_path(member) or member)
        if managed.exists() and not _same_bytes(managed, row):
            raise ValueError("A different artifact occupies the managed destination")
    for member in reversed(members):
        row = members[member]
        managed = _path(target, outputs.other_character_sheet_path(member) or member)
        if not managed.exists():
            _publish(_path(source, member), managed, row)
        if not _same_bytes(managed, row):
            raise ValueError("A different artifact occupies the managed destination")
        row["target_version"] = version(managed)
    record = {"schema": 1, "path": relative, "proof": proof, "members": members}
    storage._write_json(os.fspath(_record_path(index, relative)), record)
    if not copy_only:
        _retire(source, target, record)
    return True


def ensure(source_root, target_root, *, copy_only=False):
    """Run once for these roots per process. All original removal is restartable."""
    source, target = Path(source_root), Path(target_root)
    if _redirect(source) or _redirect(target):
        raise ValueError("Continuity migration cannot use a linked root")
    source, target = source.resolve(), target.resolve()
    if source.is_relative_to(target) or target.is_relative_to(source):
        return {}
    with _lock:
        roots = (source, target, copy_only)
        if roots in _finished:
            return _finished[roots].copy()
        counts = Counter()
        index = _index_dir(source, target)
        for recorded in () if copy_only else sorted(index.glob("*.json")):
            try:
                path = _path(index, recorded.name)
                record = _load_record(path)
                if _record_path(index, record["path"]) != path:
                    continue
                if any(_path(source, relative).exists() or _pending(source, relative, row).exists()
                       for relative, row in record["members"].items()):
                    _retire(source, target, record)
                    counts["resumed"] += 1
            except (OSError, ValueError):
                counts["preserved"] += 1
        archive = _archive(source)
        sheet_runs = _verified_sheet_runs(source, target, archive)
        for relative, _, kind in _candidates(source):
            try:
                if _record_path(index, relative).exists():
                    continue
                if kind == _SHEET_BUCKET and relative.split("/")[2] not in sheet_runs:
                    counts["unverified"] += 1
                    continue
                ready = _migrate(source, target, index, relative, kind, archive.get(relative), copy_only)
                state = "copied" if copy_only else "moved"
                counts[state if ready else "unverified"] += 1
            except (OSError, ValueError):
                counts["preserved"] += 1
        _finished[roots] = dict(counts)
        if counts:
            _log.info("Continuity output migration: %s", dict(counts))
        return _finished[roots].copy()


def resolve(source_root, target_root, relative, *, old_version=None, prepared=False):
    """Resolve a legacy output through a verified move or prepared copy."""
    if not isinstance(relative, str) or _relative_kind(relative) is None:
        return None
    try:
        source, target = Path(source_root).resolve(), Path(target_root).resolve()
        original = _path(source, relative)
        if old_version is None and not prepared and original.exists():
            return None
        record = _load_record(_record_path(_index_dir(source, target), relative))
        if record["path"] != relative:
            return None
        row = record["members"][relative]
        path, relocated = _managed_destination(target, relative, row)
        if old_version is not None and (old_version != row["version"]
                                        or not relocated and version(path) != row["target_version"]):
            return None
        if prepared and old_version is None and original.exists():
            # Files opened by the new backend can serve the exact prepared
            # copy while the original is being retired in a background job.
            try:
                if version(original) != row["version"]:
                    return None
            except FileNotFoundError:
                pass
            if not relocated and version(path) != row["target_version"]:
                return None
        return path if _same_bytes(path, row, use_cache=True) else None
    except (OSError, ValueError):
        return None
