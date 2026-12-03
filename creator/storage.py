"""Continuity's user files and caches, separate from ComfyUI's own user root."""

import functools
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import threading
import time
import uuid


POINTER = "continuity.storage.json"
MARKER = ".continuity-storage.json"
SCOPES = ("machine", "users", "cache")
MACHINE_FILES = ("continuity.settings.json", "minimax_creator.settings.json", "continuity.credentials.json",
                 "continuity.chatgpt-session.json")
MACHINE_LOCKS = {"continuity.chatgpt-session.json.lock"}
USER_FILES = {"presets", "cast-presets", "stars", "picker", "folders", "loras", "chats", "sheet-prompt-presets",
              "environment-recipes", "personal-prompt-library"}
_BODY = re.compile(r"^(?:continuity|minimax_creator)\.(?:preset|chat)\.[A-Za-z0-9_-]+\.json$")
_MISSING = object()
lock = threading.RLock()
_state = {}


class StorageError(ValueError):
    def __init__(self, message, code="storage_failed"):
        super().__init__(message)
        self.code = code


def serialized(function):
    @functools.wraps(function)
    def call(*args, **kwargs):
        with lock:
            return function(*args, **kwargs)
    return call


def node_root():
    return str(Path(__file__).resolve().parent.parent)


def legacy_root():
    import folder_paths

    return os.path.realpath(folder_paths.get_user_directory())


def default_root():
    return os.path.join(node_root(), "user_data")


def pointer_path():
    return _safe(node_root(), os.path.join("user_data", POINTER))


def valid_user_file(name):
    if not isinstance(name, str) or os.path.basename(name) != name or "\\" in name or "\0" in name:
        return False
    return bool(_BODY.fullmatch(name) or any(name == f"{prefix}.{kind}.json"
                for prefix in ("continuity", "minimax_creator") for kind in USER_FILES))


def _inside(parent, child):
    try:
        return os.path.commonpath((os.path.realpath(parent), os.path.realpath(child))) == os.path.realpath(parent)
    except ValueError:
        return False


def _safe(root_, relative):
    target = os.path.join(root_, relative)
    if not _inside(root_, target):
        raise StorageError("A saved-data folder points outside the selected storage folder.")
    cursor = Path(root_)
    for part in Path(relative).parts:
        cursor /= part
        if cursor.is_symlink() or (hasattr(cursor, "is_junction") and cursor.is_junction()):
            raise StorageError("Saved-data folders cannot contain symbolic links or junctions.")
    return target


def _write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=".continuity-", dir=os.path.dirname(path))
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(value, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def _read_pointer(path):
    try:
        with open(path, encoding="utf-8") as handle:
            saved = json.load(handle)
    except FileNotFoundError:
        return _MISSING
    if not isinstance(saved, dict) or saved.get("version") != 1 or "root" not in saved:
        raise StorageError("The Continuity saved-data selector is invalid.")
    return saved["root"]


def _write_pointer(target):
    default = os.path.normcase(target) == os.path.normcase(default_root())
    _write_json(pointer_path(), {"version": 1, "root": None if default else target})


def _digest(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.digest()


def _tree(directory, prefix):
    if not os.path.exists(directory):
        return []
    base = Path(directory)
    if base.is_symlink() or (hasattr(base, "is_junction") and base.is_junction()):
        raise StorageError("Saved-data folders cannot contain symbolic links or junctions.")
    if not os.path.isdir(directory):
        raise StorageError("A saved-data folder is occupied by a file.", "storage_conflict")
    rows = []
    for parent, dirs, files in os.walk(directory, followlinks=False):
        for name in dirs + files:
            candidate = Path(parent) / name
            if candidate.is_symlink() or (hasattr(candidate, "is_junction") and candidate.is_junction()):
                raise StorageError("Saved-data folders cannot contain symbolic links or junctions.")
        for name in files:
            source = os.path.join(parent, name)
            rows.append((source, os.path.join(prefix, os.path.relpath(source, directory))))
    return rows


def _legacy_entries():
    base = legacy_root()
    rows = []
    for name in MACHINE_FILES:
        source = Path(base) / name
        if source.is_symlink() or (hasattr(source, "is_junction") and source.is_junction()):
            raise StorageError("Saved-data files cannot contain symbolic links or junctions.")
        if source.is_file():
            rows.append((str(source), os.path.join("machine", name)))
    if os.path.isdir(base):
        for user in os.scandir(base):
            if not user.is_dir(follow_symlinks=False) or user.name.startswith("__"):
                continue
            if hasattr(Path(user.path), "is_junction") and Path(user.path).is_junction():
                raise StorageError("Saved-data folders cannot contain symbolic links or junctions.")
            for entry in os.scandir(user.path):
                if valid_user_file(entry.name) and entry.is_symlink():
                    raise StorageError("Saved-data files cannot contain symbolic links or junctions.")
                if entry.is_file(follow_symlinks=False) and valid_user_file(entry.name):
                    rows.append((entry.path, os.path.join("users", user.name, entry.name)))
    rows += _tree(_safe(base, os.path.join("continuity", "latents")), os.path.join("cache", "references"))
    rows += _tree(_safe(base, os.path.join("continuity", "previews")), os.path.join("cache", "previews"))
    return rows


def _managed_entries(source):
    return [row for scope in SCOPES for row in _tree(_safe(source, scope), scope)]


def _managed(directory):
    try:
        with open(_safe(directory, MARKER), encoding="utf-8") as handle:
            return (json.load(handle) == {"version": 1, "kind": "continuity-user-data"}
                    and all(os.path.isdir(_safe(directory, scope)) for scope in SCOPES))
    except (OSError, ValueError):
        return False


def _destination(raw):
    chosen = _safe(node_root(), "user_data") if raw is None else raw
    if not isinstance(chosen, str) or not chosen.strip() or not os.path.isabs(chosen):
        raise StorageError("Choose an absolute folder path for saved data.", "storage_invalid_path")
    chosen = os.path.realpath(chosen)
    if Path(chosen).parent == Path(chosen) or _inside(chosen, node_root()) or chosen == legacy_root():
        raise StorageError("Choose a dedicated folder for Continuity saved data.", "storage_invalid_path")
    if os.path.exists(chosen) and not os.path.isdir(chosen):
        raise StorageError("The saved-data path is not a folder.", "storage_invalid_path")
    return chosen


def _copy_snapshot(target, entries):
    """Verify a staged snapshot, preserve the previous managed snapshot, promote."""
    os.makedirs(target, exist_ok=True)
    managed = _managed(target)
    if not managed:
        existing = {relative: source for source, relative in _managed_entries(target)}
        incoming = {relative: source for source, relative in entries}
        if set(existing) - set(incoming) or any(relative in existing and _digest(source) != _digest(existing[relative])
                                                for relative, source in incoming.items()):
            raise StorageError("That folder contains different saved data. Choose an empty folder.", "storage_conflict")
    stage = tempfile.mkdtemp(prefix=".continuity-staging-", dir=target)
    previous = None
    moved = []
    promoted = []
    try:
        for source, relative in entries:
            destination = _safe(stage, relative)
            os.makedirs(os.path.dirname(destination), exist_ok=True)
            shutil.copy2(source, destination)
            if _digest(source) != _digest(destination):
                raise StorageError("Saved-data verification failed. The previous location is unchanged.")
            if os.path.basename(destination) in {"continuity.credentials.json", "continuity.chatgpt-session.json"}:
                os.chmod(destination, 0o600)
        for scope in SCOPES:
            os.makedirs(os.path.join(stage, scope), exist_ok=True)
        previous = _safe(target, os.path.join(".continuity-backups", time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:8]))
        for scope in SCOPES:
            old = _safe(target, scope)
            if os.path.exists(old):
                os.makedirs(previous, exist_ok=True)
                os.replace(old, os.path.join(previous, scope))
                moved.append(scope)
            os.replace(os.path.join(stage, scope), old)
            promoted.append(scope)
        _write_json(os.path.join(target, MARKER), {"version": 1, "kind": "continuity-user-data"})
    except BaseException:
        for scope in reversed(promoted):
            os.replace(os.path.join(target, scope), os.path.join(stage, scope))
        for scope in reversed(moved):
            os.replace(os.path.join(previous, scope), os.path.join(target, scope))
        raise
    finally:
        shutil.rmtree(stage)
    return {"files": len(entries), "backup": previous if moved else None}, moved


def _rollback(target, migration, moved):
    # A pointer write failed after promotion. Restore the old managed directories.
    backup = migration["backup"]
    failed = tempfile.mkdtemp(prefix=".continuity-unselected-", dir=target)
    for scope in SCOPES:
        os.replace(os.path.join(target, scope), os.path.join(failed, scope))
    for scope in moved:
        os.replace(os.path.join(backup, scope), os.path.join(target, scope))


def _ensure():
    identity = (legacy_root(), os.path.realpath(node_root()))
    if _state.get("identity") == identity:
        return
    _state.clear()
    _state["identity"] = identity
    try:
        saved = _read_pointer(pointer_path())
        inherited = saved is _MISSING
        if inherited:
            saved = _read_pointer(_safe(legacy_root(), POINTER))
        if saved is not _MISSING:
            target = _destination(saved)
            if not _managed(target):
                raise StorageError("The saved-data folder is missing or is not a Continuity data folder.")
            _state.update(root=target, legacy=False)
            if inherited:
                try:
                    _write_pointer(target)
                except (OSError, StorageError) as exc:
                    _state.update(error=str(exc), error_code=getattr(exc, "code", "storage_unwritable"))
            return
        target = _destination(None)
        if _managed(target):
            _write_pointer(target)
            _state.update(root=target, legacy=False)
            return
        migration, moved = _copy_snapshot(target, _legacy_entries())
        try:
            _write_pointer(target)
        except (OSError, StorageError):
            _rollback(target, migration, moved)
            raise
        _state.update(root=target, legacy=False)
    except (OSError, ValueError) as exc:
        _state.update(root=legacy_root(), legacy=True, error=str(exc),
                      error_code=getattr(exc, "code", "storage_unwritable"))


@serialized
def root():
    _ensure()
    return _state["root"]


@serialized
def info():
    current = root()
    return {"root": current, "default_root": default_root(), "node_root": node_root(),
            "is_default": current == os.path.realpath(default_root()), "legacy": _state["legacy"],
            "error": _state.get("error"), "error_code": _state.get("error_code")}


@serialized
def switch_root(raw):
    current = root()
    target = _destination(raw)
    if not _state["legacy"] and target == current:
        if _state.get("error_code"):
            _write_pointer(target)
            _state.pop("error", None)
            _state.pop("error_code", None)
        return info()
    if not _state["legacy"] and (_inside(current, target) or _inside(target, current)):
        raise StorageError("The new saved-data folder cannot contain or be inside the current folder.")
    entries = _legacy_entries() if _state["legacy"] else _managed_entries(current)
    if any(_inside(source, target) or _inside(target, source) and not _managed(target)
           for source in (os.path.join(legacy_root(), "continuity", "latents"),
                          os.path.join(legacy_root(), "continuity", "previews"))):
        raise StorageError("Choose a folder outside the existing reference caches.")
    migration, moved = _copy_snapshot(target, entries)
    try:
        _write_pointer(target)
    except (OSError, StorageError):
        _rollback(target, migration, moved)
        raise
    _state.update(root=target, legacy=False)
    _state.pop("error", None)
    _state.pop("error_code", None)
    return {**info(), "migration": migration}


@serialized
def machine_path(name):
    if name not in MACHINE_FILES and name not in MACHINE_LOCKS:
        raise StorageError("Not a Continuity machine settings file.")
    current = root()
    return os.path.join(current, name) if _state["legacy"] else _safe(current, os.path.join("machine", name))


@serialized
def cache_directory(kind):
    if kind not in ("references", "previews"):
        raise StorageError("Not a Continuity cache folder.")
    current = root()
    relative = os.path.join("continuity", "latents" if kind == "references" else "previews") if _state["legacy"] else os.path.join("cache", kind)
    path = _safe(current, relative)
    os.makedirs(path, exist_ok=True)
    return path


@serialized
def user_path(legacy_filename):
    name = os.path.basename(legacy_filename)
    if not valid_user_file(name):
        raise StorageError("Not a Continuity user-data file.")
    original = os.path.realpath(legacy_filename)
    relative = os.path.relpath(original, legacy_root())
    if not _inside(legacy_root(), original) or len(Path(relative).parts) != 2:
        raise StorageError("No saved-data folder is available for this user.")
    current = root()
    return original if _state["legacy"] else _safe(current, os.path.join("users", relative))


@serialized
def read_user(legacy_filename):
    with open(user_path(legacy_filename), encoding="utf-8") as handle:
        return json.load(handle)


@serialized
def write_user(legacy_filename, value):
    _write_json(user_path(legacy_filename), value)


@serialized
def delete_user(legacy_filename):
    try:
        os.remove(user_path(legacy_filename))
    except FileNotFoundError:
        pass
