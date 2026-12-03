"""Folders granted by the local picker, and imports into core's existing roots."""

import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid

import folder_paths

from . import assets, refmod
from .file_identity import digest_for_file

FILE = "continuity.folders.json"
SCHEME = "external:"
MAX_ASSETS = 20000
MAX_CHECKS = 256
MAX_RELATIVE = 4096
MAX_SUMMARY_FOLDERS = 12
MAX_SUMMARY_ENTRIES = 20000
KINDS = ("image", "video", "audio", "renders", "refmods")
_ID = re.compile(r"^[a-f0-9]{32}$")
_DIGEST = re.compile(r"^[a-f0-9]{64}$")
_imports = threading.Lock()
_registry_lock = threading.Lock()


class FolderError(ValueError):
    pass


def _records(filename):
    try:
        with open(filename, encoding="utf-8") as handle:
            raw = json.load(handle)
    except FileNotFoundError:
        return []
    except (OSError, ValueError) as exc:
        raise FolderError("could not read the saved folders") from exc
    if not isinstance(raw, dict) or not isinstance(raw.get("folders"), list):
        raise FolderError("the saved folder list is invalid")
    rows = []
    for row in raw["folders"]:
        if not isinstance(row, dict) or not _ID.fullmatch(str(row.get("id", ""))):
            continue
        path = row.get("path")
        if not isinstance(path, str) or not os.path.isabs(path):
            continue
        entry = {"id": row["id"], "path": path,
                 "name": str(row.get("name") or os.path.basename(path) or path)}
        if "identity" in row:
            identity = row["identity"]
            if not isinstance(identity, str) or not re.fullmatch(r"[0-9a-f]+:[0-9a-f]+", identity):
                raise FolderError("the saved folder identity is invalid")
            entry["identity"] = identity
        if "revision" in row:
            if not isinstance(row["revision"], str) or not _ID.fullmatch(row["revision"]):
                raise FolderError("the saved folder revision is invalid")
            entry["revision"] = row["revision"]
        if "proofs" in row:
            proofs = row["proofs"]
            if not isinstance(proofs, dict) or any(not isinstance(digest, str) or not _DIGEST.fullmatch(digest)
                                                   for digest in proofs.values()):
                raise FolderError("the saved folder reference history is invalid")
            for tail in proofs:
                _split_tail(tail)
            entry["proofs"] = proofs
        rows.append(entry)
    return rows


def _public(row):
    return {key: row[key] for key in ("id", "path", "name")}


def load(filename):
    return [_public(row) for row in _records(filename)]


def _folder_identity(path):
    # A directory's edit time changes whenever its contents change. The native
    # (volume, file ID) survives a rename, including on NTFS.
    stat = os.stat(path)
    return f"{stat.st_dev:x}:{stat.st_ino:x}" if stat.st_dev and stat.st_ino else None


def save(filename, rows):
    directory = os.path.dirname(filename)
    os.makedirs(directory, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".continuity-folders-", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"folders": rows}, handle, ensure_ascii=False)
        os.replace(temporary, filename)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def register(filename, path):
    path = os.path.realpath(path)
    if not os.path.isdir(path):
        raise FolderError("that folder is no longer available")
    with _registry_lock:
        identity = _folder_identity(path)
        rows = _records(filename)
        row = next((r for r in rows if identity and r.get("identity") == identity), None)
        if row is None:
            row = next((r for r in rows if "identity" not in r
                        and os.path.normcase(r["path"]) == os.path.normcase(path)), None)
        entry = {"id": row["id"] if row else uuid.uuid4().hex, "path": path,
                 "name": os.path.basename(path.rstrip(os.sep)) or path}
        if identity:
            entry["identity"] = identity
        if row is None or any(row.get(key) != value for key, value in entry.items()):
            if row is None:
                rows.append(entry)
            else:
                row.update(entry)
            save(filename, rows)
        return _public(entry)


def is_user_data(row):
    from . import storage
    return os.path.normcase(row["path"]) == os.path.normcase(os.path.realpath(storage.default_root()))


def _check_mutable(row):
    if is_user_data(row):
        raise FolderError("the fixed user_data folder cannot be removed or relocated")


def remove(filename, folder_id):
    with _registry_lock:
        rows = _records(filename)
        for row in rows:
            if row["id"] == folder_id:
                _check_mutable(row)
        kept = [row for row in rows if row["id"] != folder_id]
        if len(kept) == len(rows):
            raise FolderError("that folder is not registered")
        save(filename, kept)


def _active_record(filename, folder_id):
    with _registry_lock:
        rows = _records(filename)
        row = next((r for r in rows if r["id"] == folder_id), None)
        if row is None:
            raise FolderError("that folder is not registered")
        path = row["path"]
        # Grants always store the physical path selected by the picker. An old
        # location redirected elsewhere must not silently change the selection.
        resolved = os.path.realpath(path)
        if not os.path.isdir(resolved):
            raise FolderError("that folder is no longer available")
        identity = _folder_identity(resolved)
        if "identity" in row and identity != row["identity"]:
            raise FolderError("that folder is no longer available")
        if "identity" not in row and os.path.normcase(resolved) != os.path.normcase(path):
            raise FolderError("that folder is no longer available")
        if "identity" not in row and identity:
            row["identity"] = identity
            save(filename, rows)
        return {**row, "path": resolved}


def folder(filename, folder_id):
    return _public(_active_record(filename, folder_id))


def relative(name):
    parts = str(name).replace("\\", "/").split("/")
    if any(not part or part in (".", "..") or part.endswith((".", " ")) or ":" in part or "\0" in part for part in parts):
        raise FolderError("not a file in the selected folder")
    return "/".join(parts)


def _split_tail(tail):
    revision = None
    if tail.startswith(":"):
        header, sep, tail = tail.partition("/")
        revision = header[1:]
        if not sep or not _ID.fullmatch(revision):
            raise FolderError("invalid reference revision")
    if not tail or len(tail) > MAX_RELATIVE:
        raise FolderError("not a file in the selected folder")
    return revision, relative(tail)


def _token_parts(token):
    if not isinstance(token, str) or not token.startswith(SCHEME):
        raise FolderError("not a file in the selected folder")
    folder_id, sep, tail = token[len(SCHEME):].partition("/")
    if not sep or not _ID.fullmatch(folder_id):
        raise FolderError("not a file in the selected folder")
    revision, name = _split_tail(tail)
    return folder_id, revision, name


def _tail(revision, name):
    return f":{revision}/{name}" if revision else name


def _media_path(root, name):
    path = os.path.realpath(os.path.join(root, *name.split("/")))
    if not folder_paths.is_within_directory(root, path) or not os.path.isfile(path):
        raise FolderError("not a file in the selected folder")
    if path.lower().endswith(refmod.EXT):
        refmod.header(path)
    elif assets.classify(path) not in ("image", "video", "audio") or path.lower().endswith(".svg"):
        raise FolderError("not a supported media file")
    return path


def reference_digest(path, root):
    digest = digest_for_file(path)
    if not str(path).lower().endswith(refmod.EXT):
        return digest
    # RefMod views and imports also consume the companion image(s).
    members = [(refmod.EXT.lower(), digest)]
    for sidecar in sorted(refmod.sidecars(os.fspath(path)), key=lambda item: os.path.splitext(item)[1].lower()):
        real = os.path.realpath(sidecar)
        if not folder_paths.is_within_directory(root, real):
            raise FolderError("the reference preview is outside the selected folder")
        members.append((os.path.splitext(sidecar)[1].lower(), digest_for_file(real)))
    return hashlib.sha256(json.dumps(members, separators=(",", ":")).encode("utf-8")).hexdigest()


def _resolved(filename, token):
    folder_id, revision, name = _token_parts(token)
    row = _active_record(filename, folder_id)
    path = _media_path(row["path"], name)
    tail = _tail(revision, name)
    if revision != row.get("revision"):
        wanted = row.get("proofs", {}).get(tail)
        if not wanted or reference_digest(path, row["path"]) != wanted:
            raise FolderError("this file does not match the original reference")
    return row, tail, name, path


def resolve(filename, token):
    row, _, name, path = _resolved(filename, token)
    return _public(row), name, path


def _remember(filename, token, imported_path=None, imported_digest=None):
    row, tail, _, path = _resolved(filename, token)
    if imported_path is not None and os.path.normcase(path) != os.path.normcase(os.fspath(imported_path)):
        raise FolderError("the selected folder changed during import")
    digest = reference_digest(path, row["path"])
    if imported_digest is not None and digest != imported_digest:
        raise FolderError("the selected file changed during import")
    with _registry_lock:
        rows = _records(filename)
        current = next((r for r in rows if r["id"] == row["id"]), None)
        if current is None or current.get("revision") != row.get("revision") or current.get("identity") != row.get("identity"):
            raise FolderError("the selected folder changed during import")
        if os.path.normcase(os.path.realpath(current["path"])) != os.path.normcase(row["path"]):
            raise FolderError("the selected folder changed during import")
        known = current.setdefault("proofs", {})
        if _split_tail(tail)[0] != current.get("revision") and known.get(tail) != digest:
            raise FolderError("the selected file changed during import")
        # Re-importing an edited file creates a new managed copy. It must not
        # retarget an external handle the user has already saved as a favorite.
        if imported_digest is not None and tail in known:
            return
        if known.get(tail) != digest:
            known[tail] = digest
            save(filename, rows)


def remember(filename, token):
    _remember(filename, token)


def remember_import(filename, token, original_resolved_path, digest):
    _remember(filename, token, original_resolved_path, digest)


def _candidate(root, name, *, hash_contents=True):
    path = os.path.realpath(os.path.join(root, *name.split("/")))
    if not folder_paths.is_within_directory(root, path) or not os.path.isfile(path):
        return "missing", None
    if not hash_contents:
        return "unverified", None
    try:
        return "verified", reference_digest(_media_path(root, name), root)
    except (FolderError, refmod.RefModError):
        return "changed", None
    except OSError:
        return "unverified", None


def relink(filename, folder_id, chosen, paths=()):
    """Move one explicitly chosen grant. Only original content can reuse its file handles."""
    if not isinstance(paths, (list, tuple)) or len(paths) > MAX_ASSETS:
        raise FolderError("too many selected files to relink")
    requested = set()
    for token in paths:
        token_id, revision, name = _token_parts(token)
        if token_id != folder_id:
            raise FolderError("the selected files belong to another folder")
        requested.add(_tail(revision, name))
    root = os.path.realpath(chosen)
    if not os.path.isdir(root):
        raise FolderError("that folder is no longer available")
    identity = _folder_identity(root)
    with _registry_lock:
        previous = next((r for r in _records(filename) if r["id"] == folder_id), None)
    if previous is None:
        raise FolderError("that folder is not registered")
    _check_mutable(previous)
    evidence = dict(previous.get("proofs", {}))
    if not previous.get("revision"):
        # Older imports were namespaced by grant and relative path only.
        from .folder_import_evidence import legacy_import_evidence
        owner = os.path.basename(os.path.dirname(filename))
        for name, digest in legacy_import_evidence(folder_id, owner=owner, original_root=previous["path"]).items():
            evidence.setdefault(name, digest)
    original = previous["path"]
    try:
        original_trusted = bool(previous.get("identity") and _folder_identity(original) == previous["identity"])
    except OSError:
        original_trusted = False
    if original_trusted:
        for tail in requested:
            revision, name = _split_tail(tail)
            if revision == previous.get("revision") and not evidence.get(tail):
                _, digest = _candidate(original, name)
                if digest:
                    evidence[tail] = digest
    report = {key: set() for key in ("verified", "changed", "missing", "unverified", "unavailableTokens")}
    candidates = {}
    known_names = {_split_tail(tail)[1] for tail, digest in evidence.items() if digest}
    retire = identity is None or identity != previous.get("identity")
    for tail in sorted(requested.union(evidence)):
        revision, name = _split_tail(tail)
        expected = evidence.get(tail)
        if name not in candidates:
            candidates[name] = _candidate(root, name, hash_contents=name in known_names)
        status, digest = candidates[name]
        if status != "missing" and not expected:
            status = "unverified"
        elif status == "verified" and digest != expected:
            status = "changed"
        report[status].add(name)
        if status != "verified":
            report["unavailableTokens"].add(f"{SCHEME}{folder_id}/{tail}")
            if revision == previous.get("revision"):
                retire = True
    report = {key: sorted(items) for key, items in report.items()}
    if any(evidence.values()) and not report["verified"]:
        return {"folder": None, "report": report}
    with _registry_lock:
        rows = _records(filename)
        current = next((r for r in rows if r["id"] == folder_id), None)
        if current != previous or _folder_identity(root) != identity:
            raise FolderError("the selected folder changed; choose its location again")
        current.update(path=root, name=os.path.basename(root.rstrip(os.sep)) or root)
        if identity:
            current["identity"] = identity
        else:
            current.pop("identity", None)
        if retire:
            current["revision"] = uuid.uuid4().hex
        proofs = {tail: digest for tail, digest in evidence.items() if digest}
        if proofs:
            current["proofs"] = proofs
        save(filename, rows)
        return {"folder": _public(current), "report": report}


def _publisher(row):
    """Prefer a previously issued handle for verified content, including after multiple moves."""
    prefix = f"{SCHEME}{row['id']}/"
    revision = row.get("revision")
    if not revision:
        return lambda name, path: prefix + name
    aliases = {}
    for tail, digest in row.get("proofs", {}).items():
        token_revision, name = _split_tail(tail)
        if token_revision != revision:
            aliases.setdefault(os.path.normcase(name), []).append((tail, digest))

    def issue(name, path):
        earlier = aliases.get(os.path.normcase(name))
        if earlier:
            actual = reference_digest(path, row["path"])
            for tail, digest in earlier:
                if digest == actual:
                    return prefix + tail
        return prefix + _tail(revision, name)

    return issue


def listing(filename, folder_id, kind, directory=None):
    # An omitted directory retains the original recursive contract. The shared
    # picker opts into immediate-child browsing with an explicit root "".
    if directory is not None:
        return directory_listing(filename, folder_id, kind, directory)
    if kind not in KINDS:
        raise FolderError("not a picker tab")
    selected = _active_record(filename, folder_id)
    issue = _publisher(selected)
    root = os.path.realpath(selected["path"])
    pending, rows, visited = [root], [], set()
    while pending:
        directory = pending.pop()
        identity = os.path.normcase(os.path.realpath(directory))
        if identity in visited:
            continue
        visited.add(identity)
        try:
            with os.scandir(directory) as scan:
                entries = sorted(scan, key=lambda entry: entry.name)
        except OSError:
            if directory == root:
                raise
            continue
        for entry in entries:
            try:
                if entry.name.startswith(".") or not folder_paths.is_within_directory(root, os.path.realpath(entry.path)):
                    continue
                if entry.is_dir(follow_symlinks=False):
                    pending.append(entry.path)
                    continue
                if not entry.is_file(follow_symlinks=True):
                    continue
                name = os.path.relpath(entry.path, root).replace(os.sep, "/")
                if kind == "refmods":
                    if not entry.name.lower().endswith(refmod.EXT):
                        continue
                    row = refmod.row_for(entry.path, name[:-len(refmod.EXT)])
                else:
                    media_kind = assets.classify(entry.name)
                    if entry.name.lower().endswith(".svg") or media_kind not in (("image", "video") if kind == "renders" else (kind,)):
                        continue
                    stat = entry.stat()
                    row = {"name": entry.name, "kind": media_kind, "size": stat.st_size,
                           "mtime": stat.st_mtime, "subfolder": os.path.dirname(name).replace(os.sep, "/")}
                row["path"] = issue(name, entry.path)
            except (OSError, FolderError, refmod.RefModError):
                continue
            rows.append(row)
            if len(rows) >= MAX_ASSETS:
                return {"assets": sorted(rows, key=lambda row: row["mtime"], reverse=True), "truncated": True}
    return {"assets": sorted(rows, key=lambda row: row["mtime"], reverse=True), "truncated": False}


def _directory(filename, folder_id, directory, *, selected=None):
    if not isinstance(directory, str) or len(directory) > MAX_RELATIVE:
        raise FolderError("not a directory in the selected folder")
    name = relative(directory) if directory else ""
    if selected is None:
        selected = _active_record(filename, folder_id)
    root = os.path.realpath(selected["path"])
    path = os.path.realpath(os.path.join(root, *name.split("/"))) if name else root
    if not folder_paths.is_within_directory(root, path) or not os.path.isdir(path):
        raise FolderError("not a directory in the selected folder")
    return selected, name, root, path


def _asset_row(path, name, kind):
    """Fresh listing metadata only; never import, decode, probe or build media."""
    if kind == "refmods":
        if not name.lower().endswith(refmod.EXT) or not path.lower().endswith(refmod.EXT):
            return None
        return refmod.row_for(path, name[:-len(refmod.EXT)])
    media_kind = assets.classify(path)
    if name.lower().endswith(".svg") or path.lower().endswith(".svg") or media_kind not in (("image", "video") if kind == "renders" else (kind,)):
        return None
    stat = os.stat(path)
    return {"name": name.rsplit("/", 1)[-1], "kind": media_kind, "size": stat.st_size,
            "mtime": stat.st_mtime, "subfolder": name.rpartition("/")[0]}


def directory_listing(filename, folder_id, kind, directory):
    if kind not in KINDS:
        raise FolderError("not a picker tab")
    selected, name, root, path = _directory(filename, folder_id, directory)
    issue = _publisher(selected)
    rows, children, truncated = [], [], False
    with os.scandir(path) as scan:
        entries = sorted(scan, key=lambda entry: entry.name)
    for entry in entries:
        try:
            resolved = os.path.realpath(entry.path)
            if entry.name.startswith(".") or not folder_paths.is_within_directory(root, resolved):
                continue
            child = relative(f"{name}/{entry.name}" if name else entry.name)
            if entry.is_dir(follow_symlinks=True):
                children.append({"name": entry.name, "directory": child})
            elif entry.is_file(follow_symlinks=True):
                row = _asset_row(resolved, child, kind)
                if row is None:
                    continue
                row["path"] = issue(child, resolved)
                rows.append(row)
            else:
                continue
        except (OSError, FolderError, refmod.RefModError):
            continue
        if len(rows) + len(children) >= MAX_ASSETS:
            truncated = True
            break
    return {"assets": sorted(rows, key=lambda row: row["mtime"], reverse=True),
            "folders": children, "directory": name,
            "parent": name.rpartition("/")[0] if name else None, "truncated": truncated}


def folder_summaries(filename, folder_id, directories):
    """One bounded batch of *direct* folder contents, without decoding media.

    The picker requests only visible/nearby tiles. Do not recurse into children
    or probe videos here: large registered trees must remain cheap to browse.
    RefMods count only after their header passes the same validation as import.
    """
    if not isinstance(directories, list) or len(directories) > MAX_SUMMARY_FOLDERS or any(
            not isinstance(name, str) or len(name) > MAX_RELATIVE for name in directories):
        raise FolderError("send at most 12 relative directories")
    selected = _active_record(filename, folder_id)
    issue = _publisher(selected)
    root = os.path.realpath(selected["path"])
    summaries = []
    for directory in dict.fromkeys(directories):
        counts = {kind: 0 for kind in ("image", "video", "audio", "refmods")}
        result = {"directory": directory, "counts": counts, "previews": [],
                  "scope": "direct", "truncated": False}
        try:
            _, name, _, path = _directory(filename, folder_id, directory, selected=selected)
            candidates = []
            with os.scandir(path) as entries:
                for index, entry in enumerate(entries):
                    if index >= MAX_SUMMARY_ENTRIES:
                        result["truncated"] = True
                        break
                    try:
                        if entry.name.startswith(".") or not entry.is_file(follow_symlinks=True):
                            continue
                        resolved = os.path.realpath(entry.path)
                        if not folder_paths.is_within_directory(root, resolved):
                            continue
                        child = relative(f"{name}/{entry.name}" if name else entry.name)
                        if resolved.lower().endswith(refmod.EXT):
                            refmod.header(resolved)
                            counts["refmods"] += 1
                            continue
                        kind = assets.classify(resolved)
                        if resolved.lower().endswith(".svg") or kind not in ("image", "video", "audio"):
                            continue
                        counts[kind] += 1
                        if kind in ("image", "video"):
                            stat = entry.stat()
                            candidates.append({"name": entry.name, "kind": kind,
                                "path": child, "mtime": stat.st_mtime})
                            # Keep only three candidates in memory even in huge folders.
                            candidates.sort(key=lambda row: (-row["mtime"], row["name"].casefold()))
                            del candidates[3:]
                    except (OSError, FolderError, refmod.RefModError):
                        continue
            for preview in candidates:
                child = preview["path"]
                preview["path"] = issue(child, _media_path(root, child))
                result["previews"].append(preview)
        except (OSError, FolderError):
            result["unavailable"] = True
        summaries.append(result)
    return {"folders": summaries}


def _capture_missing_proofs(filename, pending):
    # The favorites shelf can read up to 256 rows. Record first observations in
    # one atomic update, respecting a simultaneous move, revoke or explicit import.
    if not pending:
        return
    with _registry_lock:
        rows = _records(filename)
        index = {row["id"]: row for row in rows}
        changed = False
        for snapshot, tail, digest in pending:
            current = index.get(snapshot["id"])
            if (not current or current.get("revision") != snapshot.get("revision")
                    or current.get("identity") != snapshot.get("identity")
                    or os.path.normcase(os.path.realpath(current["path"])) != os.path.normcase(snapshot["path"])):
                continue
            proofs = current.setdefault("proofs", {})
            if tail not in proofs:
                proofs[tail] = digest
                changed = True
        if changed:
            save(filename, rows)


def metadata(filename, paths, kind, remember_new=False):
    """Validate bounded remembered checks against their actual registered files.

    Rows may span directories/grants. A vanished or revoked file is simply not
    selected on restore. Client data never becomes a synthetic asset row.
    """
    if kind not in KINDS:
        raise FolderError("not a picker tab")
    if not isinstance(paths, list) or len(paths) > MAX_CHECKS or any(
            not isinstance(token, str) or not token for token in paths):
        raise FolderError("send at most 256 registered file paths")
    for token in paths:
        if len(token) > MAX_RELATIVE:
            _token_parts(token)  # Allow the grant/revision prefix on a bounded relative name.
    rows, missing, seen, pending = [], [], set(), []
    for token in paths:
        if token in seen:
            continue
        seen.add(token)
        try:
            selected, tail, name, path = _resolved(filename, token)
            row = _asset_row(path, name, kind)
            if row is None:
                raise FolderError("not a file for this picker tab")
            if remember_new and tail not in selected.get("proofs", {}):
                pending.append((selected, tail, reference_digest(path, selected["path"])))
            row["path"] = token
            rows.append(row)
        except (FolderError, refmod.RefModError, OSError):
            missing.append(token)
    _capture_missing_proofs(filename, pending)
    return {"assets": rows, "missing": missing}


def _destination(root, name):
    target = os.path.join(root, *relative(name).split("/"))
    if not folder_paths.is_within_directory(os.path.realpath(root), os.path.realpath(target)):
        raise FolderError("the import destination leaves ComfyUI's folder")
    return target


def _same_contents(source, target):
    return (os.path.isfile(target) and os.path.getsize(source) == os.path.getsize(target)
            and digest_for_file(source) == digest_for_file(target))


def _copy(source, root, name):
    target = _destination(root, name)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    target = _destination(root, name)
    with open(source, "rb") as incoming:
        outgoing = open(target, "xb")
        try:
            with outgoing:
                shutil.copyfileobj(incoming, outgoing, 1 << 20)
            shutil.copystat(source, target)
        except OSError:
            if os.path.exists(target):
                os.unlink(target)
            raise
    return target


def _import_group(root, prefix, files):
    # A path, size and timestamp locate a candidate. Content decides reuse:
    # editors, folder moves and backups can all retain the exact timestamp.
    # Keep RefMod previews alongside the matching revision of their latent.
    with _imports:
        revision = 0
        while True:
            directory = prefix if revision == 0 else f"{prefix}-{revision}"
            missing = []
            for source, name in files:
                relative_name = f"{directory}/{name}"
                target = _destination(root, relative_name)
                if not os.path.lexists(target):
                    missing.append((source, relative_name))
                elif not _same_contents(source, target):
                    break
            else:
                for source, relative_name in missing:
                    _copy(source, root, relative_name)
                return _destination(root, f"{directory}/{files[0][1]}")
            revision += 1


def import_file(filename, picked):
    row, name, source = resolve(filename, picked.get("path", ""))
    stat = os.stat(source)
    sidecars = [path for path in refmod.sidecars(source)
                if folder_paths.is_within_directory(row["path"], os.path.realpath(path))] if source.lower().endswith(refmod.EXT) else []
    identity = f"{source}|{stat.st_size}|{stat.st_mtime_ns}"
    for path in sidecars:
        extra = os.stat(path)
        identity += f"|{path}|{extra.st_size}|{extra.st_mtime_ns}"
    version = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:16]
    prefix = f"continuity/imports/{row['id']}/{version}"
    if source.lower().endswith(refmod.EXT):
        root = refmod.home()
        stem = os.path.splitext(name)[0]
        files = [(source, name)] + [(sidecar, stem + os.path.splitext(sidecar)[1]) for sidecar in sidecars]
        target = _import_group(root, prefix, files)
        mod_name = os.path.relpath(target, root).replace(os.sep, "/")[:-len(refmod.EXT)]
        imported = refmod.row_for(target, mod_name)
    else:
        root = folder_paths.get_input_directory()
        target = _import_group(root, prefix, [(source, name)])
        imported = {"path": os.path.relpath(target, root).replace(os.sep, "/"),
                    "kind": assets.classify(source)}
    remember_import(filename, picked["path"], source, reference_digest(target, root))
    return {**picked, **imported}


def choose():
    if sys.platform != "win32":
        raise FolderError("native folder selection is available on local Windows installations")
    # Package-owned constant code, never a user path interpolated into a shell.
    # IFileDialog supplies the full Explorer UI; its actual HWND is raised on
    # initialization instead of trusting a hidden owner's TopMost property.
    with open(os.path.join(os.path.dirname(__file__), "folder_dialog.ps1"), encoding="utf-8") as handle:
        script = handle.read()
    encoded = base64.b64encode(script.encode("utf-16le")).decode("ascii")
    executable = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    answer = subprocess.run([executable, "-NoProfile", "-STA", "-EncodedCommand", encoded],
                            capture_output=True, timeout=600, creationflags=subprocess.CREATE_NO_WINDOW)
    if answer.returncode:
        raise FolderError("the folder chooser could not open")
    return answer.stdout.decode("utf-8-sig").strip() or None
