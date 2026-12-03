"""Durable Continuity edit documents, scoped to a ComfyUI user."""

import hashlib
import json
import logging
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
import threading
import time
import unicodedata
import uuid

from . import file_identity, storage


REFERENCE_PREFIX = "project-ref:"
_REFERENCE_LIST_LIMIT = 20_000
_MANIFEST = "project.json"
_INDEX = ".projects.json"
_LEGACY_INDEX = ".projects-before-local-storage.json"
_PREVIOUS = "previous.json"
_VERSION_MANIFEST = "version.json"
_SCHEMA = 1
_OP_LIMIT = 512
_RESERVATION_GRACE_MS = 24 * 60 * 60 * 1000
_BAD_COMPONENT = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
_WIN_DEVICE = re.compile(r"(?i)^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)")
_DIGEST = re.compile(r"[0-9a-f]{64}\Z")
_LOCK = threading.RLock()
_DUPLICATE_LOCKS = [threading.Lock() for _ in range(31)]
_KEEP = object()
_LOG = logging.getLogger(__name__)


class ProjectError(ValueError):
    def __init__(self, message, code="project_invalid", status=400, **details):
        super().__init__(message)
        self.code = code
        self.status = status
        self.details = details


class _LinkedProjectPath(ProjectError):
    """A project path or one of its parents is a redirect."""


class _IncompatibleProject(ProjectError):
    """An intact document which this reader must not replace with a backup."""


def _id(value):
    if not isinstance(value, str):
        raise ProjectError("A project, version, or edit ID is required.")
    try:
        parsed = uuid.UUID(value)
    except (ValueError, AttributeError) as exc:
        raise ProjectError("A project, version, or edit ID is invalid.") from exc
    if str(parsed) != value:
        raise ProjectError("A project, version, or edit ID is invalid.")
    return value


def _title(value, fallback=None):
    if value is None and fallback is not None:
        return fallback
    if not isinstance(value, str) or not value.strip() or len(value) > 160 or any(ord(ch) < 32 for ch in value):
        raise ProjectError("Enter a non-empty name of at most 160 characters.")
    return value.strip()


def _component(value, fallback, limit=100):
    name = _BAD_COMPONENT.sub("_", value).strip(" .")[:limit].rstrip(" .") or fallback
    return "_" + name if _WIN_DEVICE.match(name) else name


def _folder_key(name):
    return unicodedata.normalize("NFC", name).casefold()


def _catalog_operation(entry):
    return any(entry.get(k) for k in ("pending", "move_to", "rename_to", "deletion"))


def _expired_create_reservation(project_id, row, folder, root, present, cutoff):
    # Ordinary creation holds _LOCK from reservation through publication.
    # A long-running duplicate or any partially created directory still owns its name.
    opened = row.get("last_opened_at")
    if (row.keys() != {"folder", "title", "pending", "last_opened_at"} or row["pending"] is not True
            or folder.parent != root or folder.name != row["title"] or type(opened) is not int
            or not 0 < opened <= cutoff or folder in present):
        return False
    try:
        _id(project_id)
    except ProjectError:
        return False
    return not any(root / f".continuity-{operation}-{project_id}" in present for operation in ("duplicate", "rename"))


def _registered_folder_names(entries, parent, exclude=None):
    for key, entry in entries.items():
        if key == exclude or not isinstance(entry, dict):
            continue
        value = entry.get("folder")
        if isinstance(value, str) and Path(value).parent == parent:
            yield Path(value).name
        pending = entry.get("rename_to")
        if isinstance(pending, str) and isinstance(value, str) and Path(value).parent == parent:
            yield pending


def _folder_names(parent, current=None):
    try:
        for child in parent.iterdir():
            if child.name != current:
                yield child.name
    except FileNotFoundError:
        pass


def _folder_conflict():
    return ProjectError("A folder with this name already exists.", "project_folder_conflict", 409)


def _folder_candidate(parent, title, fallback, taken):
    name = _component(title, fallback, 160)
    if title != name:
        raise ProjectError("Choose a name that can also be used as a folder name.")
    if _folder_key(name) in taken:
        raise _folder_conflict()
    _child(parent, name)
    # Path.resolve() can replace the requested spelling with the old on-disk
    # name on Windows. Retain the requested spelling after validating it.
    return parent / name


def _move_directory(source, target):
    if not any(name == source.name for name in _folder_names(source.parent)):
        raise ProjectError("The project folder could not be found.", "project_missing", 404)
    if any(_folder_key(name) == _folder_key(target.name) for name in _folder_names(target.parent)):
        raise _folder_conflict()
    try:
        source.rename(target)
    except FileExistsError as exc:
        raise _folder_conflict() from exc


def _asset_name(filename):
    path = PurePosixPath(str(filename).replace("\\", "/"))
    name = path.name
    if len(name) > 159 and 1 < len(path.suffix) < 16:
        name = path.stem[:159 - len(path.suffix)] + path.suffix
    return _component(name, "asset", 159)


def _snapshot(value):
    if not isinstance(value, dict):
        raise ProjectError("The project snapshot must be a JSON object.")
    try:
        return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError, UnicodeError, RecursionError) as exc:
        raise ProjectError("The project snapshot contains invalid JSON values.") from exc


def _verify_revision(value):
    if type(value) is not int or value < 1:
        raise ProjectError("A valid saved project revision is required.")


def _save_marker(encoded, base_revision, title=_KEEP, output_root=_KEEP):
    flags = json.dumps([base_revision, [title is _KEEP, None if title is _KEEP else title],
                        [output_root is _KEEP, None if output_root is _KEEP else output_root]], ensure_ascii=False)
    return hashlib.sha256(encoded + b"\n" + flags.encode("utf-8")).hexdigest()


def _reference(locator):
    if not isinstance(locator, str) or not locator.startswith(REFERENCE_PREFIX):
        raise ProjectError("The project reference is invalid.")
    parts = locator[len(REFERENCE_PREFIX):].split("/")
    if len(parts) != 3 or not _DIGEST.fullmatch(parts[1]) or parts[2] != _component(parts[2], "asset", 160):
        raise ProjectError("The project reference is invalid.")
    return _id(parts[0]), parts[1], parts[2]


def _snapshot_references(value):
    if isinstance(value, dict):
        for item in value.values():
            yield from _snapshot_references(item)
    elif isinstance(value, list):
        for item in value:
            yield from _snapshot_references(item)
    elif isinstance(value, str) and value.startswith(REFERENCE_PREFIX):
        try:
            yield _reference(value)
        except ProjectError:
            # Authored prompt text may also start with these literal words.
            return


def _map_encoded_object(value, visit):
    if not isinstance(value, str):
        return visit(value)
    try:
        parsed = json.loads(value)
    except (ValueError, RecursionError):
        return value
    if not isinstance(parsed, dict):
        return value
    mapped = visit(parsed)
    return value if mapped == parsed else json.dumps(mapped, ensure_ascii=False, separators=(",", ":"))


def _map_snapshot(snapshot, visit):
    # Existing projects store PreStage as a serialized workflow stash, whose
    # blob is also serialized. Decode only these two known positions.
    if not isinstance(snapshot, dict) or "prestage" not in snapshot:
        return visit(snapshot)

    def stage(value):
        if not isinstance(value, dict) or "blob" not in value:
            return visit(value)
        result = visit({k: v for k, v in value.items() if k != "blob"})
        result["blob"] = _map_encoded_object(value["blob"], visit)
        return result

    result = visit({k: v for k, v in snapshot.items() if k != "prestage"})
    result["prestage"] = _map_encoded_object(snapshot["prestage"], stage)
    return result


def _project_reference_set(snapshot):
    references = set()

    def collect(value):
        references.update(_snapshot_references(value))
        return value

    _map_snapshot(snapshot, collect)
    return references


def _project_previews(snapshot, project_id):
    """Shortlist authored pictures and video stills without scanning or opening media."""
    def obj(value):
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except (ValueError, RecursionError):
                return {}
        return value if isinstance(value, dict) else {}

    def objects(value):
        return (item for item in value if isinstance(item, dict)) if isinstance(value, list) else ()

    timeline = obj(snapshot.get("timeline"))
    cards = list(objects(timeline.get("segments")))
    stage = obj(snapshot.get("prestage"))
    stage = obj(stage.get("blob", stage))

    def candidates():
        for card in cards:
            yield obj(card.get("take")).get("filename")
            if card.get("kind") == "clip":
                yield card.get("filename")
        for asset in objects(timeline.get("assets")):
            yield asset.get("filename")
        yield obj(stage.get("init")).get("filename")
        for ref in objects(stage.get("refs")):
            yield ref.get("filename")
        for card in cards:
            for asset in objects(card.get("assets")):
                yield asset.get("filename")

    seen, result = set(), []
    for path in candidates():
        if not isinstance(path, str) or not path or path in seen or len(path) > 4096:
            continue
        if path.startswith(REFERENCE_PREFIX) and not path.startswith(f"{REFERENCE_PREFIX}{project_id}/"):
            continue
        suffix = PurePosixPath(re.sub(r" \[(?:input|output|continuity-output|temp)\]$", "", path)).suffix.lower()
        if suffix in {".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".gif", ".tif", ".tiff"}:
            kind = "image"
        elif suffix in {".mp4", ".mkv", ".mov", ".webm", ".avi", ".m4v", ".mpg", ".mpeg", ".wmv"}:
            kind = "video"
        else:
            continue
        seen.add(path)
        result.append({"kind": kind, "path": path})
        if len(result) == 9:  # three visible stills plus fallbacks for unavailable files
            break
    return result


def _inside(root, path):
    try:
        return os.path.commonpath((os.path.normcase(root), os.path.normcase(path))) == os.path.normcase(root)
    except ValueError:
        return False


def _normal(path):
    if not isinstance(path, (str, os.PathLike)):
        raise ProjectError("Choose an absolute folder on the ComfyUI host.")
    try:
        candidate = Path(path)
        if not candidate.is_absolute() or ".." in candidate.parts or "\x00" in str(candidate):
            raise ProjectError("Choose an absolute folder on the ComfyUI host.")
        for part in (candidate, *candidate.parents):
            if part.is_symlink() or (hasattr(part, "is_junction") and part.is_junction()):
                raise _LinkedProjectPath("Project folders cannot pass through symbolic links or junctions.")
        return candidate.resolve(strict=False)
    except (OSError, RuntimeError) as exc:
        raise ProjectError("The project folder cannot be resolved.") from exc


def _child(root, *parts):
    path = _normal(Path(root).joinpath(*parts))
    if not _inside(root, path) or path == root:
        raise ProjectError("The file leaves this project folder.")
    return path


def _read(path):
    with path.open(encoding="utf-8-sig") as handle:
        return json.load(handle)


def _chat_item_removed(folder, kind, project_id, identifier):
    # Most project edits never address a draft. Avoid touching chat storage
    # unless this operation has a corresponding file.
    relative = ("chat", kind, f"{_id(identifier)}.json")
    if not folder.joinpath(*relative).exists():
        return False
    try:
        record = _read(_child(folder, *relative))
    except FileNotFoundError:
        return False
    return (isinstance(record, dict) and record.get("schema") == 1
            and record.get("id") == identifier and record.get("project_id") == project_id
            and record.get("removed") is True)


def _verify_reference(path, digest):
    message = "A stored reference has changed on disk."
    try:
        actual = file_identity.digest_for_file(path)
    except file_identity.FileChangedError as exc:
        raise ProjectError(message, "project_reference_conflict", 409) from exc
    if actual != digest:
        raise ProjectError(message, "project_reference_conflict", 409)


def _reference_entries(folder):
    try:
        with os.scandir(folder) as entries:
            for entry in entries:
                try:
                    info = entry.stat(follow_symlinks=False)
                except FileNotFoundError:
                    continue
                if getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                    continue
                yield entry.name, info
    except (FileNotFoundError, NotADirectoryError):
        return


def _write(path, value):
    storage._write_json(os.fspath(path), value)


def _now():
    return int(time.time() * 1000)


def _version_metadata(record):
    return {key: record[key] for key in ("id", "title", "revision", "created_at")}


def _copy_stamp_source(record):
    """The original authored input for a browser take-stamp rebase."""
    if (record.get("revision") == 1 or "project_id" in record) and isinstance(record.get("copy_stamp_source"), dict):
        return record["copy_stamp_source"]
    snapshot = record["snapshot"]
    timeline = snapshot.get("timeline")
    cards = timeline.get("segments") if isinstance(timeline, dict) else None
    if isinstance(cards, list) and any(isinstance(card, dict) and isinstance(card.get("take"), dict)
            and card["take"].get("stamp") for card in cards):
        return {"timeline": timeline, "translations": snapshot.get("translations")}
    return None


def _read_project(path, *, version=False):
    record = _read(path)
    schema = record.get("schema") if isinstance(record, dict) else None
    if type(schema) is int and schema > _SCHEMA:
        raise _IncompatibleProject("This file was saved with a newer project format. Update Continuity to open it.",
                                   "project_newer_format", 409)
    if (type(schema) is not int or schema != _SCHEMA
            or not isinstance(record.get("snapshot"), dict)
            or not isinstance(record.get("title"), str)
            or type(record.get("revision")) is not int or record["revision"] < 1):
        raise ValueError("invalid project metadata")
    if not version and type(record.get("updated_at")) is not int:
        # Some manually restored manifests lack the gallery timestamp. Preserve
        # the authored head; this display fallback is only used in memory.
        record["updated_at"] = path.stat().st_mtime_ns // 1_000_000
    return record


class ProjectStore:
    def __init__(self, user_root, owner, *, user_directory=None, node_local=False, migrate=True):
        self.owner = owner
        self.user_root = _normal(user_root)
        self.legacy_root = _child(self.user_root, "continuity", "projects")
        self.user_directory = _normal(user_directory) if user_directory is not None else self.user_root.parent
        self.node_root = _normal(storage.node_root())
        self.managed_root = _child(self.node_root, "user_data", "projects")
        self.root = self.legacy_root
        if _inside(self.node_root, self.legacy_root):
            raise ProjectError("Set the ComfyUI user directory outside the node installation.")
        if node_local:
            if owner != _component(owner, "user"):
                raise ProjectError("The ComfyUI user is invalid.", "project_forbidden", 403)
            self.root = self.managed_root if owner == "default" else _child(self.managed_root, ".users", owner)
            if migrate:
                self._move_legacy_projects()

    def _folder(self, raw, *, selected=False):
        path = _normal(raw)
        if path == path.parent or (_inside(self.node_root, path) and not _inside(self.root, path)):
            raise ProjectError("Choose a dedicated project folder in your project storage.")
        private_users = self.managed_root / ".users"
        if self.root == self.managed_root and _inside(private_users, path):
            raise ProjectError("That folder is outside this user's saved data.", "project_forbidden", 403)
        if _inside(self.user_directory, path) and not _inside(self.user_root, path):
            raise ProjectError("That folder is outside this user's saved data.", "project_forbidden", 403)
        if selected and not path.is_dir():
            raise ProjectError("The selected folder does not exist.", "project_missing", 404)
        return path

    @staticmethod
    def _read_index(root):
        try:
            value = _read(_child(root, _INDEX))
        except FileNotFoundError:
            return None
        except (ValueError, UnicodeError) as exc:
            raise ProjectError("The recent projects index could not be read.", "project_corrupt", 409) from exc
        if not isinstance(value, dict) or value.get("schema") != _SCHEMA or not isinstance(value.get("projects"), dict):
            raise ProjectError("The recent projects index could not be read.", "project_corrupt", 409)
        return value["projects"]

    def _index(self):
        return self._read_index(self.root) or {}

    def _write_index(self, entries):
        _write(_child(self.root, _INDEX), {"schema": _SCHEMA, "projects": entries})

    def _move_legacy_projects(self):
        """Move complete default projects as directories, resuming after interruption."""
        legacy_index = _child(self.legacy_root, _INDEX)
        if not legacy_index.is_file():
            return
        with _LOCK:
            legacy = self._read_index(self.legacy_root)
            if legacy is None:
                return
            archive = _child(self.root, _LEGACY_INDEX)
            if archive.exists():
                archive = _child(self.root, f".projects-before-local-storage-{uuid.uuid4()}.json")
            entries = {key: dict(row) if isinstance(row, dict) else row
                       for key, row in {**legacy, **self._index()}.items()}
            self._write_index(entries)
            for project_id, entry in entries.items():
                if project_id not in legacy or not isinstance(entry, dict):
                    continue
                self._move_legacy_entry(project_id, entry, entries)
            _write(archive, {"schema": _SCHEMA, "projects": legacy})
            if self._read_index(self.legacy_root) != legacy:
                raise ProjectError("The previous project index changed during the move.", "project_folder_conflict", 409)
            legacy_index.unlink()

    def _move_legacy_entry(self, project_id, entry, entries):
        try:
            if entry.get("rename_to") is not None:
                _, entry, _, _ = self._record(entries, project_id)
            source = self._folder(entry.get("folder"))
            if source.parent != self.legacy_root:
                return
            name = _id(project_id)
            planned = entry.get("move_to")
            if planned is None:
                if not source.is_dir():
                    return
                # Prove the UUID and owner before moving an indexed folder.
                self._load_record(source, project_id)
                target = _child(self.root, source.name)
                if target.exists() or (self.root == self.managed_root and target.name.lower() == ".users"):
                    target = _child(self.root, f"{source.name}-{name}")
                if target.exists():
                    raise ProjectError("A destination project folder already exists.", "project_folder_conflict", 409)
            else:
                target = self._folder(planned)
                if target.parent != self.root or target.name not in (source.name, f"{source.name}-{name}"):
                    raise ProjectError("The saved project move has an invalid destination.")
        except ProjectError as exc:
            _LOG.warning("Continuity could not move project %s: %s", project_id, exc.code)
            return
        if source.exists():
            if target.exists():
                _LOG.warning("Continuity kept project %s at its original location because the destination exists.", project_id)
                return
            if planned is not None:
                # The old location could have changed while the move was interrupted.
                try:
                    self._load_record(source, project_id)
                except ProjectError as exc:
                    _LOG.warning("Continuity could not resume moving project %s: %s", project_id, exc.code)
                    return
            entry["move_to"] = os.fspath(target)
            self._write_index(entries)
            try:
                source.rename(target)
            except OSError as exc:
                # The source is still the active location when access is denied
                # or an old data directory was configured on a different volume.
                del entry["move_to"]
                self._write_index(entries)
                _LOG.warning("Continuity kept project %s at its original location (move error %s).", project_id, exc.errno)
                return
        try:
            self._load_record(target, project_id)
        except ProjectError as exc:
            _LOG.warning("Continuity could not verify the moved project %s: %s", project_id, exc.code)
            return
        entry["folder"] = os.fspath(target)
        del entry["move_to"]
        self._write_index(entries)

    def _load_record(self, folder, project_id=None, *, allow_missing=False):
        path = _child(folder, _MANIFEST)

        recovered = False
        try:
            record = _read_project(path)
        except _IncompatibleProject:
            raise
        except (FileNotFoundError, ValueError, UnicodeError) as head_error:
            if allow_missing and not isinstance(head_error, FileNotFoundError):
                # A reference check cannot infer the contents of an unreadable head
                # from an older recovery copy.
                raise ProjectError("The project saved file could not be read.", "project_corrupt", 409) from head_error
            try:
                record = _read_project(_child(folder, "recovery", _PREVIOUS))
                recovered = True
            except _IncompatibleProject:
                raise
            except (FileNotFoundError, ValueError, UnicodeError) as exc:
                if isinstance(head_error, FileNotFoundError) and isinstance(exc, FileNotFoundError):
                    if allow_missing:
                        return None, False
                    raise ProjectError("Locate the project folder that contains project.json.", "project_missing", 404) from head_error
                raise ProjectError("The project could not be read from its saved or recovery file.", "project_corrupt", 409) from head_error
        if record.get("owner") != self.owner:
            raise ProjectError("This project belongs to a different ComfyUI user.", "project_forbidden", 403)
        actual_id = _id(record.get("id"))
        if project_id is not None and actual_id != project_id:
            raise ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
        return record, recovered

    def _entry(self, entries, project_id):
        _id(project_id)
        entry = entries.get(project_id)
        if not isinstance(entry, dict):
            raise ProjectError("This project is not registered for the current user.", "project_missing", 404)
        return entry

    def _record(self, entries, project_id, *, allow_missing=False, refresh=True):
        if refresh and isinstance(project_id, str) and project_id not in entries:
            self._reconcile_folders(entries, lookup=_id(project_id))
        entry = self._entry(entries, project_id)
        if entry.get("deletion"):
            raise ProjectError("Project deletion is pending. Retry deletion in the project list.",
                               "project_deletion_pending", 409)
        if entry.get("rename_to") is not None:
            try:
                self._finish_rename(entries, project_id, entry)
            except (ProjectError, OSError):
                if not self._cancel_rename(entries, project_id, entry):
                    raise
            entry = entries[project_id]
        folder = self._folder(entry.get("folder"))
        try:
            record, recovered = self._load_record(folder, project_id, allow_missing=allow_missing)
        except ProjectError as exc:
            if (not refresh or folder.parent != self.root or _catalog_operation(entry)
                    or exc.code not in ("project_missing", "project_identity_conflict")):
                raise
            self._reconcile_folders(entries, lookup=project_id)
            if entries[project_id]["folder"] == entry["folder"]:
                raise
            return self._record(entries, project_id, allow_missing=allow_missing, refresh=False)
        if record is None and refresh and folder.parent == self.root and not _catalog_operation(entry):
            self._reconcile_folders(entries, lookup=project_id)
            if entries[project_id]["folder"] != entry["folder"]:
                return self._record(entries, project_id, allow_missing=True, refresh=False)
        return folder, entry, record, recovered

    def _public(self, folder, entry, record, recovered=False, snapshot=False):
        fields = {key: record[key] for key in ("id", "title", "revision", "updated_at")}
        fields.update(folder=os.fspath(folder), last_opened_at=entry.get("last_opened_at", 0),
                      output_root=record.get("output_root"), missing=False)
        if recovered:
            fields["recovered"] = True
        if isinstance(record.get("origin"), dict):
            fields["origin"] = record["origin"]
        if snapshot:
            fields["snapshot"] = record["snapshot"]
        return fields

    def _remember(self, entries, record, folder, *, opened=False, recovered=False, catalog_required=True):
        previous = entries.get(record["id"], {})
        revision = record["revision"]
        indexed_revision = previous.get("revision")
        if recovered and type(indexed_revision) is int:
            revision = max(revision, indexed_revision)
        entries[record["id"]] = {
            "folder": os.fspath(folder), "title": record["title"], "revision": revision,
            "updated_at": record["updated_at"],
            "last_opened_at": _now() if opened else previous.get("last_opened_at", 0),
        }
        if previous.get("hidden"):
            entries[record["id"]]["hidden"] = True
        if isinstance(record.get("origin"), dict):
            entries[record["id"]]["origin"] = record["origin"]
        try:
            self._write_index(entries)
        except OSError as exc:
            if catalog_required:
                raise
            _LOG.debug("Continuity could not refresh the recent entry for project %s (I/O error %s).",
                       record["id"], exc.errno)
        return entries[record["id"]]

    def _reconcile_folders(self, entries, *, lookup=None):
        # External project roots can be offline. Only reconcile children of a
        # successfully enumerated default directory; never follow links.
        try:
            children = list(_normal(self.root).iterdir())
        except (FileNotFoundError, ProjectError):
            return
        present = set(children)
        cutoff = _now() - _RESERVATION_GRACE_MS
        stale_reservations = {}
        reserved = set()
        for key, row in entries.items():
            if not isinstance(row, dict) or not _catalog_operation(row) or not isinstance(row.get("folder"), str):
                continue
            old = Path(row["folder"])
            if _expired_create_reservation(key, row, old, self.root, present, cutoff):
                stale_reservations[key] = old
                continue
            reserved.add(old)
            if isinstance(row.get("rename_to"), str):
                reserved.add(old.parent / row["rename_to"])
            if isinstance(row.get("move_to"), str):
                reserved.add(Path(row["move_to"]))
        discovered = {}
        identities = {}
        for path in children:
            if path.name.startswith(".") or path in reserved:
                continue
            try:
                folder = self._folder(path)
                if not folder.is_dir():
                    continue
                record, recovered = self._load_record(folder)
            except (ProjectError, OSError, ValueError):
                continue
            metadata = {key: record[key] for key in ("title", "revision", "updated_at")}
            discovered.setdefault(record["id"], []).append((folder, metadata, recovered))
            identities[folder] = record["id"]
        changed = False
        for key, old in stale_reservations.items():
            if old in reserved or (lookup is not None and lookup != key):
                continue
            candidates = discovered.get(key, [])
            if len(candidates) == 1:
                # The completed project was manually moved. Let discovery bind
                # its verified new location while preserving the recent timestamp.
                entries[key] = {k: v for k, v in entries[key].items() if k != "pending"}
                changed = True
            elif not candidates and lookup is None:
                del entries[key]
                changed = True
            elif len(candidates) > 1 and lookup == key:
                raise ProjectError("Several folders contain the same project. Locate the intended folder.",
                                   "project_identity_conflict", 409)
        for key, candidates in discovered.items():
            prior = entries.get(key, {})
            if (not isinstance(prior, dict) or _catalog_operation(prior)
                    or (lookup is not None and key != lookup and not prior)):
                continue
            if prior:
                if not isinstance(prior.get("folder"), str):
                    continue
                old = Path(prior["folder"])
                if old.parent != self.root or old in reserved:
                    continue
                # A readable original wins over any manual copies. An unreadable
                # original might still own the ID, so leave that binding alone.
                if identities.get(old) == key:
                    candidates = [candidate for candidate in candidates if candidate[0] == old]
                elif old in present and old not in identities:
                    continue
            if len(candidates) != 1:
                if key == lookup:
                    raise ProjectError("Several folders contain the same project. Locate the intended folder.",
                                       "project_identity_conflict", 409)
                continue
            folder, record, recovered = candidates[0]
            revision = record["revision"]
            if recovered and type(prior.get("revision")) is int:
                revision = max(revision, prior["revision"])
            updated = {**prior, "folder": str(folder), "title": record["title"], "revision": revision,
                       "updated_at": record["updated_at"], "last_opened_at": prior.get("last_opened_at", 0)}
            if updated != prior:
                entries[key] = updated
                changed = True
        # Missing default projects disappear from the gallery. Retain hidden
        # identities across temporary removals and ambiguous manual copies.
        if lookup is None:
            for key, row in list(entries.items()):
                if not isinstance(row, dict) or row.get("hidden") or _catalog_operation(row) or key in discovered:
                    continue
                if not isinstance(row.get("folder"), str):
                    continue
                folder = Path(row["folder"])
                if folder.parent == self.root and folder not in present:
                    del entries[key]
                    changed = True
        if changed:
            self._write_index(entries)

    def list_projects(self, *, include_hidden=False):
        from . import project_covers

        with _LOCK:
            entries = self._index()
            # A refresh of recent folders is opportunistic. If the catalog
            # cannot be updated, continue with its last durable bindings.
            reconciled = dict(entries)
            try:
                self._reconcile_folders(reconciled)
            except OSError as exc:
                _LOG.debug("Continuity could not refresh recent project folders (I/O error %s).", exc.errno)
            else:
                entries = reconciled
            result = []
            for project_id, entry in entries.items():
                if not isinstance(entry, dict):
                    continue
                if entry.get("deletion"):
                    deletion = entry["deletion"]
                    if isinstance(deletion, dict) and type(deletion.get("revision")) is int:
                        result.append({"id": project_id, "folder": entry.get("folder"), "title": entry.get("title"),
                                       "revision": deletion["revision"],
                                       "missing": True, "deleting": True, "problem_code": "project_deletion_pending"})
                    else:
                        result.append({"id": project_id, "title": entry.get("title"), "missing": True,
                                       "problem_code": "project_corrupt"})
                    continue
                if entry.get("hidden") and not include_hidden:
                    continue
                try:
                    folder, entry, record, recovered = self._record(entries, project_id, refresh=False)
                    self._migrate_reference_library(folder, project_id)
                    item = self._public(folder, entry, record, recovered)
                    authored = _project_previews(record["snapshot"], project_id)
                    item["previews"] = project_covers.tiles(folder, project_id, authored)
                    result.append(item)
                except (ProjectError, OSError) as exc:
                    if not entry.get("pending"):
                        code = exc.code if isinstance(exc, ProjectError) else (
                            "storage_permission_denied" if isinstance(exc, PermissionError) else "project_io_failed")
                        result.append({**entry, "id": project_id, "missing": True, "problem_code": code})
            def recent_order(row):
                return tuple(value if type(value) is int else 0
                             for value in (row.get("last_opened_at"), row.get("updated_at")))
            return sorted(result, key=recent_order, reverse=True)

    def get(self, project_id):
        with _LOCK:
            entries = self._index()
            folder, _, record, recovered = self._record(entries, project_id)
            self._migrate_reference_library(folder, project_id)
            entry = self._remember(entries, record, folder, opened=True, recovered=recovered, catalog_required=False)
            project = self._public(folder, entry, record, recovered, snapshot=True)
            if record["revision"] == 1 and isinstance(record.get("copy_stamp_source"), dict):
                project["copy_stamp_source"] = record["copy_stamp_source"]
            return project

    def previous_snapshot_match(self, project_id, revision, snapshot, *, head_revision=None):
        """Prove a workflow snapshot was saved at its stated revision without writing."""
        _verify_revision(revision)
        if head_revision is not None:
            _verify_revision(head_revision)
        encoded = _snapshot(snapshot)
        with _LOCK:
            entry = self._entry(self._index(), project_id)
            if any(entry.get(key) for key in ("rename_to", "move_to", "pending")):
                raise ProjectError("The project was saved in another window. Reload it or save a copy.",
                                   "project_revision_conflict", 409)
            folder = self._folder(entry.get("folder"))
            record, recovered = self._load_record(folder, project_id)
            current = record["revision"]
            result = {"matched": False, "current_revision": current}
            if recovered or revision > current or (head_revision is not None and head_revision != current):
                return result
            if revision == current:
                result["matched"] = _snapshot(record["snapshot"]) == encoded
                return result
            if revision == current - 1:
                try:
                    previous = _read_project(_child(folder, "recovery", _PREVIOUS))
                except (FileNotFoundError, ValueError, UnicodeError):
                    previous = None
                if (previous and previous.get("id") == project_id and previous.get("owner") == self.owner
                        and previous["revision"] == revision and _snapshot(previous["snapshot"]) == encoded):
                    result["matched"] = True
                    return result
            ops = record.get("ops")
            if isinstance(ops, list):
                marker = _save_marker(encoded, revision - 1)
                digest = hashlib.sha256(encoded).hexdigest()
                result["matched"] = any(isinstance(op, dict) and (
                    op.get("revision") == revision and (op.get("marker") == marker or op.get("snapshot_sha256") == digest)
                    or op.get("base_sha256") == digest and (
                        op.get("base_revision") == revision if "base_revision" in op else op.get("revision") == revision + 1))
                    for op in ops)
            return result

    def path_for_id(self, project_id):
        with _LOCK:
            folder, _, _, _ = self._record(self._index(), project_id)
            return folder

    @staticmethod
    def _reference_library(folder, project_id):
        from .project_references import Library
        return Library(folder, project_id)

    def _migrate_reference_library(self, folder, project_id):
        try:
            self._reference_library(folder, project_id).migrate()
        except (OSError, ProjectError):
            _LOG.warning("Continuity kept unverified references in project %s.", project_id)

    def list_reference_assets(self, project_id):
        with _LOCK:
            return self._reference_library(self.path_for_id(project_id), project_id).assets()

    def clear_reference_assets(self, project_id, *, paths=None):
        with _LOCK:
            return self._reference_library(self.path_for_id(project_id), project_id).clear(paths)

    def deleted_reference_locators(self, project_id):
        with _LOCK:
            library = self._reference_library(self.path_for_id(project_id), project_id)
            return {library.locator(key) for key, row in library.entries().items() if row["deleted"]}

    def _reserve(self, entries, project_id, title, parent, *, automatic=False, duplicate_from=None):
        parent = self.root if parent is None else self._folder(parent, selected=True)
        reserved = {_folder_key(name) for name in _folder_names(parent)}
        if (parent == self.root and _folder_key(title) not in reserved
                and any(_folder_key(name) == _folder_key(title) for name in _registered_folder_names(entries, parent))):
            self._reconcile_folders(entries)
        reserved.update(_folder_key(name) for name in _registered_folder_names(entries, parent))
        if automatic:
            stem = title = _component(title, "project", 160)
            number = 2
            while _folder_key(title) in reserved:
                suffix = f" ({number})"
                title = f"{stem[:160 - len(suffix)].rstrip()}{suffix}"
                number += 1
        folder = _folder_candidate(parent, title, "project", reserved)
        self._folder(folder)
        entry = {"folder": os.fspath(folder), "title": title, "pending": True, "last_opened_at": _now()}
        if duplicate_from is not None:
            entry["duplicate_from"] = duplicate_from
        entries[project_id] = entry
        self._write_index(entries)
        return folder, entry

    def _replayed_create(self, entries, project_id):
        if project_id not in entries or (isinstance(entries[project_id], dict) and entries[project_id].get("pending")):
            self._reconcile_folders(entries, lookup=project_id)
        entry = entries.get(project_id)
        if entry is None:
            return None
        try:
            folder, entry, record, recovered = self._record(entries, project_id)
        except ProjectError as exc:
            if exc.code == "project_missing" and entry.get("pending"):
                if entry.get("duplicate_from") is not None:
                    raise ProjectError("This project ID was already used for a copy.", "project_operation_reused", 409)
                return None
            raise
        if record.get("duplicate") is not None:
            raise ProjectError("This project ID was already used for a copy.", "project_operation_reused", 409)
        if entry.get("pending"):
            entry = self._remember(entries, record, folder, opened=True, recovered=recovered, catalog_required=False)
        return {"project": self._public(folder, entry, record, recovered, snapshot=True), "replayed": True,
                **({"source_snapshot": record["copy_stamp_source"]}
                   if record["revision"] == 1 and "copy_stamp_source" in record else {})}

    def _create(self, entries, project_id, title, parent, snapshot, output_root, prepare=None,
                origin=None, *, automatic=False, copy_stamp_source=None):
        entry = entries.get(project_id)
        if entry is None:
            folder, entry = self._reserve(entries, project_id, title, parent, automatic=automatic)
        else:
            folder = self._folder(entry.get("folder"))
        title = entry["title"]
        folder.mkdir(parents=True, exist_ok=True)
        known = {"recovery", "references"}
        if prepare is not None and entry.get("pending"):
            # A space or device error may leave verified videos from a prior copy attempt.
            from . import project_video_outputs
            known.update(project_video_outputs.SHELVES)
        if any(child.name not in known and not child.name.startswith(".continuity-") for child in folder.iterdir()):
            raise ProjectError("The reserved folder already contains other files.", "project_folder_conflict", 409)
        _child(folder, "references").mkdir(exist_ok=True)
        _child(folder, "recovery").mkdir(exist_ok=True)
        if prepare is not None:
            snapshot = prepare(folder)
        else:
            self._check_added_references(folder, project_id, snapshot)
        record = {"schema": _SCHEMA, "id": project_id, "owner": self.owner, "title": title,
                  "revision": 1, "updated_at": _now(), "snapshot": snapshot, "output_root": output_root, "ops": []}
        if origin is not None:
            record["origin"] = origin
        if copy_stamp_source is not None:
            record["copy_stamp_source"] = copy_stamp_source
        _write(_child(folder, _MANIFEST), record)
        entry = self._remember(entries, record, folder, opened=True)
        return {"project": self._public(folder, entry, record, snapshot=True)}

    def create(self, project_id, snapshot, *, title=None, parent=None, output_root=None, source_id=None,
               origin=None, duplicate=False):
        _id(project_id)
        if type(duplicate) is not bool:
            raise ProjectError("Invalid project copy request.")
        if duplicate:
            return self._duplicate_project(project_id, source_id, title=title, parent=parent)
        _snapshot(snapshot)
        if origin is not None:
            _snapshot(origin)
        automatic = title is None
        if not automatic:
            title = _title(title)
        with _LOCK:
            entries = self._index()
            existing = self._replayed_create(entries, project_id)
            if existing is not None:
                return existing
            output = os.fspath(self._folder(output_root, selected=True)) if output_root is not None else None
            if source_id is None:
                return self._create(entries, project_id, title or "제목 없음", parent, snapshot, output,
                                    origin=origin, automatic=automatic)
            if _id(source_id) == project_id:
                raise ProjectError("A project copy needs a new project ID.", "project_identity_conflict", 409)
            source, _, original, _ = self._record(entries, source_id)
            if automatic:
                title = f"{original['title'][:58]} (복사본)"

            def prepare(destination):
                return self._copy_project_snapshot(snapshot, source_id, project_id, source, destination)

            return self._create(entries, project_id, title, parent, snapshot, output, prepare,
                                automatic=automatic)

    def _duplicate_project(self, project_id, source_id, *, title, parent):
        if _id(source_id) == project_id:
            raise ProjectError("A project copy needs a new project ID.", "project_identity_conflict", 409)
        # Replays of one operation serialize without blocking other projects'
        # autosaves while a potentially large video archive is being copied.
        with _DUPLICATE_LOCKS[hash(project_id) % len(_DUPLICATE_LOCKS)]:
            return self._run_duplicate(project_id, source_id, title=title, parent=parent)

    def _run_duplicate(self, project_id, source_id, *, title, parent):
        from .project_copy import copy_project

        intent = {"id": project_id, "source_id": source_id, "owner": self.owner}

        def result(entries, folder, entry, record, *, replayed=False, recovered=False):
            if entry.get("pending"):
                entry = self._remember(entries, record, folder, opened=True, recovered=recovered, catalog_required=False)
            return {"project": self._public(folder, entry, record, recovered, snapshot=True),
                    **({"replayed": True} if replayed else {}),
                    **({"source_snapshot": record["copy_stamp_source"]}
                       if record["revision"] == 1 and "copy_stamp_source" in record else {})}

        with _LOCK:
            entries = self._index()
            if project_id not in entries:
                self._reconcile_folders(entries, lookup=project_id)
            entry = entries.get(project_id)
            source = original = None
            if entry is None:
                source, _, original, _ = self._record(entries, source_id)
                name = _title(title, f"{original['title'][:58]} (복사본)")
                folder, entry = self._reserve(entries, project_id, name, parent,
                                              automatic=title is None, duplicate_from=source_id)
            else:
                folder = self._folder(entry.get("folder"))
                if not entry.get("pending") or folder.is_dir():
                    folder, entry, record, recovered = self._record(entries, project_id)
                    if record.get("duplicate") != intent:
                        raise ProjectError("This project ID was already used.", "project_operation_reused", 409)
                    return result(entries, folder, entry, record, replayed=True, recovered=recovered)
                if not entry.get("pending") or entry.get("duplicate_from") != source_id:
                    raise ProjectError("This project ID was already used.", "project_operation_reused", 409)

            # A sibling directory on the same volume stays invisible to the
            # project gallery until the complete copy can be renamed into place.
            staged = _child(folder.parent, f".continuity-duplicate-{project_id}")
            journal = _child(staged, ".copy-intent.json")
            complete = _child(staged, _MANIFEST)
            if staged.is_dir():
                try:
                    if _read(journal) != intent:
                        raise _folder_conflict()
                except FileNotFoundError:
                    # The process may have stopped between opening the atomic
                    # JSON temporary and publishing the creation intent.
                    if any(not re.fullmatch(r"\.continuity-[a-z0-9_]{8}", child.name)
                           or not stat.S_ISREG(_child(staged, child.name).stat().st_mode)
                           for child in staged.iterdir()):
                        raise _folder_conflict()
                if complete.is_file():
                    record, _ = self._load_record(staged, project_id)
                    if record.get("duplicate") != intent:
                        raise _folder_conflict()
                    _move_directory(staged, folder)
                    return result(entries, folder, entry, record, replayed=True)
            if source is None:
                source, _, original, _ = self._record(entries, source_id)

        if staged.is_dir():
            shutil.rmtree(staged)
        staged.mkdir()
        _write(journal, intent)
        _child(staged, "references").mkdir()
        _child(staged, "recovery").mkdir()
        snapshot = copy_project(self, source, source_id, original["snapshot"], staged, project_id)
        evidence = _copy_stamp_source(original)
        with _LOCK:
            entries = self._index()
            entry = self._entry(entries, project_id)
            if (not entry.get("pending") or entry.get("duplicate_from") != source_id
                    or self._folder(entry.get("folder")) != folder):
                raise ProjectError("The project copy reservation changed.", "project_operation_reused", 409)
            current_folder, _, current, _ = self._record(entries, source_id)
            if current_folder != source or current["revision"] != original["revision"]:
                raise ProjectError("The source project changed during the copy. Try again.",
                                   "project_changed", 409)
            record = {"schema": _SCHEMA, "id": project_id, "owner": self.owner, "title": entry["title"],
                      "revision": 1, "updated_at": _now(), "snapshot": snapshot, "output_root": None,
                      "ops": [], "duplicate": intent}
            if evidence is not None:
                record["copy_stamp_source"] = evidence
            _write(complete, record)
            _move_directory(staged, folder)
            return result(entries, folder, entry, record)

    def save(self, project_id, base_revision, operation_id, snapshot, *, title=_KEEP, output_root=_KEEP):
        _verify_revision(base_revision)
        _id(operation_id)
        encoded = _snapshot(snapshot)
        if title is not _KEEP:
            title = _title(title)
        if output_root is not _KEEP and output_root is not None:
            output_root = os.fspath(self._folder(output_root, selected=True))
        marker = _save_marker(encoded, base_revision, title, output_root)
        with _LOCK:
            entries = self._index()
            folder, entry, record, recovered = self._record(entries, project_id)
            operations = record.get("ops", [])
            if not isinstance(operations, list) or any(
                    not isinstance(op, dict) or not isinstance(op.get("id"), str)
                    or not isinstance(op.get("marker"), str) or type(op.get("revision")) is not int
                    for op in operations):
                raise ProjectError("The project's save history could not be verified. Open the project and save a copy.",
                                   "project_corrupt", 409)
            for operation in operations:
                if operation["id"] == operation_id:
                    if operation["marker"] != marker:
                        raise ProjectError("This edit ID was already used for different changes.", "project_operation_reused", 409)
                    if entry.get("title") != record["title"]:
                        entry = self._remember(entries, record, folder, recovered=recovered, catalog_required=False)
                    return {"project": self._public(folder, entry, record, recovered),
                            "op_revision": operation["revision"], "replayed": True}
            self._check_revision(record, base_revision)
            if _chat_item_removed(folder, "drafts", project_id, operation_id):
                raise ProjectError("This draft was deleted.", "prompt_editor_missing", 409)
            self._check_added_references(folder, project_id, snapshot, before=record["snapshot"])
            from . import card_take_history
            card_take_history.remember_changes(folder, record["snapshot"], snapshot)
            revision = base_revision + 1
            if recovered:
                # The damaged head may have already published the next
                # revision. Never let another browser save against its number.
                indexed_revision = entry.get("revision")
                revision = max(revision + 1, indexed_revision + 1 if type(indexed_revision) is int else 0)
            changed = {**record, "revision": revision, "updated_at": _now(), "snapshot": snapshot,
                       "ops": [*operations[-(_OP_LIMIT - 1):],
                               {"id": operation_id, "marker": marker, "revision": revision, "base_revision": base_revision,
                                "snapshot_sha256": hashlib.sha256(encoded).hexdigest(),
                                "base_sha256": hashlib.sha256(_snapshot(record["snapshot"])).hexdigest()}]}
            if title is not _KEEP:
                changed["title"] = title
            changed.pop("copy_stamp_source", None)
            if output_root is not _KEEP:
                changed["output_root"] = output_root
            if title is not _KEEP:
                if not recovered:
                    # The current manifest proves which project owns this exact path.
                    # Before retiring an overlapping row, look for its moved folder.
                    for other_id, other in list(entries.items()):
                        if (other_id != project_id and isinstance(other, dict)
                                and isinstance(other.get("folder"), str) and Path(other["folder"]) == folder
                                and not other.get("hidden") and not _catalog_operation(other)):
                            if folder.parent == self.root:
                                self._reconcile_folders(entries, lookup=other_id)
                                entry = entries[project_id]
                                if Path(entries[other_id]["folder"]) != folder:
                                    continue
                            del entries[other_id]
                reserved = {_folder_key(name) for name in _folder_names(folder.parent, folder.name)}
                reserved.update(_folder_key(name) for name in _registered_folder_names(entries, folder.parent, project_id))
                target = _folder_candidate(folder.parent, title, "project", reserved)
                if target.name != folder.name:
                    changed, entry = self._rename_project(entries, entry, folder, target, record, changed, operation_id)
                    return {"project": self._public(target, entry, changed), "op_revision": revision}
            _write(_child(folder, "recovery", _PREVIOUS), record)
            _write(_child(folder, _MANIFEST), changed)
            if entry.get("title") != changed["title"]:
                entry = self._remember(entries, changed, folder, catalog_required=False)
            return {"project": self._public(folder, entry, changed), "op_revision": revision}

    def _rename_project(self, entries, entry, source, target, record, changed, operation_id):
        project_id = record["id"]
        self._folder(target)
        for key, other in entries.items():
            if key != project_id and isinstance(other, dict) and isinstance(other.get("folder"), str):
                if _inside(source, other["folder"]):
                    raise ProjectError("This folder contains another registered project.", "project_folder_conflict", 409)
        output_root = changed.get("output_root")
        if isinstance(output_root, str) and _inside(source, output_root):
            changed["output_root"] = os.fspath(target / Path(output_root).relative_to(source))
        pending_name = f".rename-{operation_id}.json"
        _write(_child(source, "recovery", _PREVIOUS), record)
        _write(_child(source, "recovery", pending_name), changed)
        entry.update(rename_to=target.name, rename_op=operation_id)
        self._write_index(entries)
        try:
            return self._finish_rename(entries, project_id, entry)
        except (ProjectError, OSError):
            # A denied rename with the original folder still intact is not a
            # deferred edit. Once the folder has moved the journal owns it.
            self._cancel_rename(entries, project_id, entry)
            raise

    def _cancel_rename(self, entries, project_id, entry):
        source = self._folder(entry["folder"])
        if source.name != Path(entry["folder"]).name or source.name not in _folder_names(source.parent):
            return False
        self._load_record(source, project_id)
        operation_id = entry.get("rename_op")
        entry.pop("rename_to", None)
        entry.pop("rename_op", None)
        self._write_index(entries)
        try:
            _child(source, "recovery", f".rename-{_id(operation_id)}.json").unlink(missing_ok=True)
        except (ProjectError, OSError):
            pass
        return True

    def _finish_rename(self, entries, project_id, entry):
        source = Path(entry["folder"])
        self._folder(source)
        name = entry["rename_to"]
        operation_id = _id(entry.get("rename_op"))
        if not isinstance(name, str) or name != _component(name, "project", 160) or name == source.name:
            raise ProjectError("The pending project rename is invalid.", "project_corrupt", 409)
        target = source.parent / name
        self._folder(target)
        temporary = source.parent / f".continuity-rename-{project_id}"
        names = set(_folder_names(source.parent))
        if source.name in names and target.name in names:
            raise _folder_conflict()
        current = target if target.name in names else (temporary if temporary.name in names else source)
        self._load_record(self._folder(current), project_id)
        pending_name = f".rename-{operation_id}.json"
        pending_path = _child(current, "recovery", pending_name)
        try:
            pending = _read_project(pending_path)
        except (FileNotFoundError, ValueError, UnicodeError) as exc:
            raise ProjectError("The pending project rename is invalid.", "project_corrupt", 409) from exc
        if (pending.get("id") != project_id or pending.get("owner") != self.owner
                or name != _component(pending["title"], "project", 160)
                or not any(op.get("id") == operation_id and op.get("revision") == pending["revision"]
                           for op in pending.get("ops", []) if isinstance(op, dict))):
            raise ProjectError("The pending project rename is invalid.", "project_corrupt", 409)
        if current.name == source.name and _folder_key(source.name) == _folder_key(target.name):
            _move_directory(source, temporary)
            current = temporary
        if current.name != target.name:
            try:
                _move_directory(current, target)
            except (ProjectError, OSError):
                if current == temporary:
                    _move_directory(temporary, source)
                raise
        _write(_child(target, _MANIFEST), pending)
        entry = self._remember(entries, pending, target)
        try:
            _child(target, "recovery", pending_name).unlink(missing_ok=True)
        except OSError:
            pass  # An already committed project remains usable.
        return pending, entry

    @staticmethod
    def _check_revision(record, base_revision):
        if record["revision"] != base_revision:
            raise ProjectError("The project was saved in another window. Reload it or save a copy.",
                               "project_revision_conflict", 409, current_revision=record["revision"])

    def locate(self, path, project_id=None):
        if project_id is not None:
            _id(project_id)
        folder = self._folder(path, selected=True)
        with _LOCK:
            entries = self._index()
            if project_id is not None and entries.get(project_id, {}).get("rename_to") is not None:
                self._record(entries, project_id)
            record, recovered = self._load_record(folder, project_id)
            entry = entries.get(record["id"])
            if entry and entry.get("deletion"):
                raise ProjectError("Project deletion is pending. Retry deletion in the project list.",
                                   "project_deletion_pending", 409)
            if entry and os.path.normcase(entry.get("folder", "")) != os.path.normcase(folder):
                try:
                    self._load_record(self._folder(entry.get("folder")), record["id"])
                except (_LinkedProjectPath, NotADirectoryError):
                    # The selected folder already proved its identity. Never
                    # follow an alias left at the former location.
                    pass
                except ProjectError as exc:
                    if exc.code not in {"project_missing", "project_identity_conflict", "project_forbidden"}:
                        raise
                else:
                    raise ProjectError("The same project is still registered at another folder. Use a copy with a new project ID.",
                                       "project_identity_conflict", 409)
            if entry:
                entry.pop("hidden", None)
            entry = self._remember(entries, record, folder, opened=True, recovered=recovered)
            return self._public(folder, entry, record, recovered, snapshot=True)

    def list_versions(self, project_id):
        with _LOCK:
            folder = self.path_for_id(project_id)
            versions = _child(folder, "recovery", "versions")
            result = [_version_metadata(record) for _, record in self._versions(versions, project_id).values()]
            return sorted(result, key=lambda row: row["created_at"], reverse=True)

    @staticmethod
    def _version_record(path, project_id, version_id=None):
        try:
            record = _read_project(path, version=True)
        except _IncompatibleProject:
            raise
        except (ValueError, UnicodeError) as exc:
            raise ProjectError("This saved version could not be read.", "project_corrupt", 409) from exc
        actual_id = _id(record.get("id"))
        if record.get("project_id") != project_id or (version_id is not None and actual_id != version_id):
            raise ProjectError("This saved version belongs to another project.", "project_identity_conflict", 409)
        if type(record.get("created_at")) is not int:
            raise ProjectError("This saved version could not be read.", "project_corrupt", 409)
        return record

    def _versions(self, versions, project_id, *, resume_renames=True):
        if not versions.is_dir():
            return {}
        for path in sorted(versions.glob(".rename-*.json")):
            try:
                version_id = _id(path.name.removeprefix(".rename-").removesuffix(".json"))
            except ProjectError:
                continue
            if not resume_renames:
                raise ProjectError("The saved version rename is incomplete.", "project_folder_conflict", 409)
            self._finish_version_rename(versions, project_id, version_id)
        result = {}
        for child in sorted(versions.iterdir()):
            if child.name.startswith("."):
                continue
            try:
                path = _child(versions, child.name)
                if path.is_dir():
                    path = _child(path, _VERSION_MANIFEST)
                    record = self._version_record(path, project_id)
                elif path.suffix == ".json":
                    try:
                        version_id = _id(path.stem)
                    except ProjectError:
                        continue
                    record = self._version_record(path, project_id, version_id)
                else:
                    continue
            except (FileNotFoundError, _LinkedProjectPath):
                continue
            if record["id"] in result:
                raise ProjectError("Two folders contain the same version.", "project_identity_conflict", 409)
            result[record["id"]] = path, record
        return result

    def save_version(self, project_id, version_id, title, base_revision):
        _id(version_id)
        title = _title(title)
        _verify_revision(base_revision)
        with _LOCK:
            folder, _, record, _ = self._record(self._index(), project_id)
            versions = _child(folder, "recovery", "versions")
            registered = self._versions(versions, project_id).get(version_id)
            if registered:
                _, previous = registered
                if (previous["revision"], previous.get("created_title", previous["title"])) != (base_revision, title):
                    raise ProjectError("This version ID was already used.", "project_operation_reused", 409)
                return _version_metadata(previous)
            target = _folder_candidate(versions, title, "version",
                                       {_folder_key(name) for name in _folder_names(versions)})
            temporary = _child(versions, f".continuity-save-{version_id}")
            staged = _child(temporary, _VERSION_MANIFEST)
            try:
                version = self._version_record(staged, project_id, version_id)
            except FileNotFoundError:
                self._check_revision(record, base_revision)
                version = {"schema": _SCHEMA, "id": version_id, "project_id": project_id, "title": title,
                           "revision": base_revision, "created_at": _now(), "snapshot": record["snapshot"]}
                _write(staged, version)
            if (version["title"], version["revision"]) != (title, base_revision):
                raise ProjectError("This version ID was already used.", "project_operation_reused", 409)
            _move_directory(temporary, target)
            return _version_metadata(version)

    def rename_version(self, project_id, version_id, title):
        _id(version_id)
        title = _title(title)
        with _LOCK:
            versions = _child(self.path_for_id(project_id), "recovery", "versions")
            current = self._versions(versions, project_id).get(version_id)
            if current is None:
                raise ProjectError("That saved version could not be found.", "project_missing", 404)
            source, version = current
            legacy = source.parent == versions
            current_name = source.name if legacy else source.parent.name
            reserved = {_folder_key(name) for name in _folder_names(versions, None if legacy else current_name)}
            target = _folder_candidate(versions, title, "version", reserved)
            if not legacy and current_name == target.name and version["title"] == title:
                return _version_metadata(version)
            pending = _child(versions, f".rename-{version_id}.json")
            _write(pending, {"title": title, "source": current_name, "legacy": legacy})
            try:
                return _version_metadata(self._finish_version_rename(versions, project_id, version_id))
            except (ProjectError, OSError):
                original_intact = source.is_file() and (legacy or source.parent.name in _folder_names(versions))
                copied_legacy = legacy and (target / _VERSION_MANIFEST).is_file()
                if original_intact and not copied_legacy:
                    # The original is still intact; a blocked name can be
                    # corrected in the dialog without a deferred rename.
                    pending.unlink(missing_ok=True)
                raise

    def _finish_version_rename(self, versions, project_id, version_id):
        pending_path = _child(versions, f".rename-{version_id}.json")
        pending = _read(pending_path)
        if not isinstance(pending, dict) or type(pending.get("legacy")) is not bool:
            raise ProjectError("A saved version rename could not be read.", "project_corrupt", 409)
        title = _title(pending.get("title"))
        source_name = pending.get("source")
        legacy = pending["legacy"]
        if (not isinstance(source_name, str) or not source_name or source_name.startswith(".")
                or _BAD_COMPONENT.search(source_name) or (legacy and source_name != f"{version_id}.json")):
            raise ProjectError("A saved version rename could not be read.", "project_corrupt", 409)
        source = versions / source_name
        target_name = _component(title, "version", 160)
        _child(versions, source_name)
        _child(versions, target_name)
        target = versions / target_name
        temporary = _child(versions, f".continuity-rename-{version_id}")
        names = set(_folder_names(versions))
        dest = _child(target, _VERSION_MANIFEST)
        if legacy:
            if target.name not in names:
                version = self._version_record(source, project_id, version_id)
                changed = {**version, "title": title, "created_title": version.get("created_title", version["title"])}
                _write(_child(temporary, _VERSION_MANIFEST), changed)
                _move_directory(temporary, target)
            changed = self._version_record(dest, project_id, version_id)
            if changed["title"] != title:
                raise _folder_conflict()
            if source.is_file():
                original = self._version_record(source, project_id, version_id)
                if changed != {**original, "title": title,
                               "created_title": original.get("created_title", original["title"])}:
                    raise _folder_conflict()
                source.unlink()
        else:
            if source.name != target.name and source.name in names and target.name in names:
                raise _folder_conflict()
            current = target if target.name in names else (temporary if temporary.name in names else source)
            version = self._version_record(_child(current, _VERSION_MANIFEST), project_id, version_id)
            if (current.name == source.name and source.name != target.name
                    and _folder_key(source.name) == _folder_key(target.name)):
                _move_directory(source, temporary)
                current = temporary
            if current.name != target.name:
                try:
                    _move_directory(current, target)
                except (ProjectError, OSError):
                    if current == temporary:
                        _move_directory(temporary, source)
                    raise
            changed = {**version, "title": title, "created_title": version.get("created_title", version["title"])}
            _write(dest, changed)
        pending_path.unlink(missing_ok=True)
        return changed

    def fork_version(self, project_id, version_id, new_id, *, title=None, parent=None):
        _id(version_id)
        _id(new_id)
        if project_id == new_id:
            raise ProjectError("A project copy needs a new project ID.", "project_identity_conflict", 409)
        with _LOCK:
            entries = self._index()
            existing = self._replayed_create(entries, new_id)
            if existing is not None:
                return existing
            folder, _, _, _ = self._record(entries, project_id)
            current = self._versions(_child(folder, "recovery", "versions"), project_id).get(version_id)
            if current is None:
                raise ProjectError("That saved version could not be found.", "project_missing", 404)
            _, version = current
            automatic = title is None
            title = _title(title, version["title"])

            def prepare(destination):
                return self._copy_project_snapshot(version["snapshot"], project_id, new_id, folder, destination)

            result = self._create(entries, new_id, title, parent, version["snapshot"], None, prepare,
                                  automatic=automatic, copy_stamp_source=_copy_stamp_source(version))
            result["source_snapshot"] = version.get("copy_stamp_source", version["snapshot"])
            return result

    def _copy_project_snapshot(self, snapshot, source_id, new_id, source, destination,
                               *, ownership=None, copied_videos=None):
        from .project_copy import CopyOwnership
        separate_copy = ownership is None
        if separate_copy:
            ownership = CopyOwnership(snapshot, source_id, new_id)
            copied_videos = {}
        mapped = _map_snapshot(snapshot, lambda value: self._copy_snapshot_references(
            value, source_id, new_id, source, destination, copied_videos, ownership))
        # A project-reference movie can be both a library asset and an adopted take.
        # Keep the library copy under references and give its take a separate MP4.
        if isinstance(mapped.get("timeline"), dict):
            from . import project_video_outputs
            old_cards = snapshot["timeline"].get("segments", [])
            for old, card in zip(old_cards, mapped["timeline"].get("segments", [])):
                take = old.get("take") if isinstance(old, dict) else None
                name = take.get("filename") if isinstance(take, dict) else None
                if isinstance(name, str) and name in ownership.adopted and name.startswith(REFERENCE_PREFIX):
                    card["take"]["filename"] = project_video_outputs.copy_snapshot_video(
                        name, source_id, new_id, source, destination, copied_videos, ownership, self)
        if separate_copy:
            ownership.finish_media()
        mapped = ownership.finish(snapshot, mapped) if separate_copy else mapped
        if mapped.get("director_job"):
            mapped["director_job"] = None  # Worker checkpoints belong to the source project's ID.

        def keep_sheet_history(stage):
            sheet = stage.get("sheet") if isinstance(stage, dict) else None
            if not isinstance(sheet, dict) or not sheet.get("active"):
                return stage
            # The saved outputs remain addressable. The source project's
            # queue receipt must not control a job from the copied project.
            return {**stage, "sheet": {**sheet, "active": None}}

        if "prestage" in mapped:
            mapped["prestage"] = _map_encoded_object(mapped["prestage"], keep_sheet_history)
        return mapped

    def _copy_snapshot_references(self, value, source_id, new_id, source, destination, copied_videos, ownership):
        if isinstance(value, dict):
            return {key: self._copy_snapshot_references(item, source_id, new_id, source, destination, copied_videos, ownership) for key, item in value.items()}
        if isinstance(value, list):
            return [self._copy_snapshot_references(item, source_id, new_id, source, destination, copied_videos, ownership) for item in value]
        if isinstance(value, str) and (value.startswith("project-video/")
                or value in ownership.adopted and not value.startswith(REFERENCE_PREFIX)):
            from . import project_video_outputs
            return project_video_outputs.copy_snapshot_video(value, source_id, new_id, source, destination, copied_videos, ownership, self)
        if not isinstance(value, str) or not value.startswith(REFERENCE_PREFIX):
            return value
        try:
            owner, digest, name = _reference(value)
        except ProjectError:
            return value
        if owner != source_id:
            raise ProjectError("The reference does not belong to the project being copied.", "project_reference_conflict", 409)
        try:
            original = self._reference_library(source, source_id).locate(f"{digest}/{name}")
        except ProjectError as exc:
            if exc.code == "project_reference_missing":
                self._reference_library(destination, new_id).add_pending(f"{digest}/{name}")
                return f"{REFERENCE_PREFIX}{new_id}/{digest}/{name}"
            raise
        if ownership.all_owned:
            library = self._reference_library(destination, new_id)
            try:
                library.locate(f"{digest}/{name}")
                return library.locator(f"{digest}/{name}")
            except ProjectError as exc:
                if exc.code != "project_reference_missing":
                    raise
        with original.open("rb") as stream:
            return self._import_stream(destination, new_id, name, stream, expected=digest)

    def _check_added_references(self, folder, project_id, snapshot, *, before=None):
        added = _project_reference_set(snapshot) - _project_reference_set(before)
        for owner, digest, name in added:
            if owner != project_id:
                raise ProjectError("Add the reference to this project before saving it.", "project_reference_conflict", 409)
            library = self._reference_library(folder, project_id)
            key = f"{digest}/{name}"
            entries = library.entries()
            if entries.get(key, {}).get("deleted"):
                continue  # Undo and saved versions may restore an existing pending binding.
            try:
                library.locate(key, entries)
            except ProjectError as exc:
                if exc.code != "project_reference_missing":
                    raise
                raise ProjectError("The new reference has not been copied to this project.",
                                   "project_reference_missing", 409) from exc

    def import_reference(self, project_id, source):
        path = Path(source)
        with path.open("rb") as stream:
            return self.import_reference_stream(project_id, path.name, stream)

    def import_reference_stream(self, project_id, filename, stream, *, agent_session=None):
        folder = self.path_for_id(project_id)
        return self._import_stream(folder, project_id, filename, stream, agent_session=agent_session)

    def _import_stream(self, folder, project_id, filename, stream, *, expected=None, agent_session=None):
        name = _asset_name(filename)
        references = _child(folder, "references")
        references.mkdir(exist_ok=True)
        hashing = hashlib.sha256()
        with tempfile.NamedTemporaryFile(dir=references, prefix=".import-", delete=False) as temporary:
            incoming = Path(temporary.name)
            try:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    temporary.write(chunk)
                    hashing.update(chunk)
                temporary.flush()
                os.fsync(temporary.fileno())
                temporary.close()
                digest = hashing.hexdigest()
                if expected is not None and digest != expected:
                    raise ProjectError("A stored reference has changed on disk.", "project_reference_conflict", 409)
                with _LOCK:
                    if agent_session is not None and _chat_item_removed(folder, "sessions", project_id, agent_session):
                        raise ProjectError("This conversation was deleted.", "prompt_editor_missing", 409)
                    return self._reference_library(folder, project_id).store(
                        name, digest, incoming, agent_session=agent_session)
            finally:
                temporary.close()
                incoming.unlink(missing_ok=True)

    def resolve_reference(self, locator):
        project_id, digest, name = _reference(locator)
        with _LOCK:
            library = self._reference_library(self.path_for_id(project_id), project_id)
            return library.locate(f"{digest}/{name}")


def for_owner(owner, *, migrate=True):
    import folder_paths

    root = folder_paths.get_public_user_directory(owner)
    if root is None:
        raise ProjectError("The ComfyUI user is invalid.", "project_forbidden", 403)
    return ProjectStore(root, owner, user_directory=folder_paths.get_user_directory(),
                        node_local=True, migrate=migrate)


def for_request(request, *, migrate=True):
    from server import PromptServer

    try:
        owner = PromptServer.instance.user_manager.get_request_user_id(request)
    except KeyError as exc:
        raise ProjectError("The ComfyUI user is invalid.", "project_forbidden", 403) from exc
    return for_owner(owner, migrate=migrate)


def runtime_store(owner=None, *, migrate=True):
    from comfy.cli_args import args

    if owner is None:
        if args.multi_user:
            raise ProjectError("This graph needs an authorized project owner.", "project_forbidden", 403)
        owner = "default"
    return for_owner(owner, migrate=migrate)


def resolve_runtime_reference(locator, *, owner=None):
    if owner is None:
        from . import project_video_outputs
        return project_video_outputs.store().resolve_reference(locator)
    return runtime_store(owner).resolve_reference(locator)


def without_deleted_references(snapshot, store=None):
    """Project a render request without authored references marked deleted."""
    references = _project_reference_set(snapshot)
    if not references:
        return snapshot
    store = store() if callable(store) else store or runtime_store()
    deleted = set()
    for project_id in {owner for owner, _, _ in references}:
        try:
            deleted.update(store.deleted_reference_locators(project_id))
        except ProjectError as exc:
            if exc.code != "project_missing":
                raise
    if not deleted:
        return snapshot

    def present(item):
        filename = item.get("filename") if isinstance(item, dict) else item
        return not isinstance(filename, str) or filename not in deleted

    def project_inputs(value):
        if isinstance(value, list):
            return [project_inputs(item) for item in value]
        if not isinstance(value, dict):
            return value
        return {key: project_inputs([item for item in item_list if present(item)]
                                     if key in {"assets", "refs"} and isinstance(item_list, list)
                                     else item_list)
                for key, item_list in value.items()}

    # A cited asset keeps its typed handle and can be reattached. An explicit
    # init image or footage card also keeps its locator so its normal missing
    # source check can refuse a run that would otherwise change the scene.
    return _map_snapshot(snapshot, project_inputs)
