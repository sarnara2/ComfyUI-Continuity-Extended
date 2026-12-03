"""Flat project reference storage with stable content-addressed locators."""

import os
from pathlib import Path
import shutil
import stat
import tempfile
import unicodedata

from . import projects as project


_INDEX = ".continuity-reference-index.json"
AGENT_UPLOAD_GRACE_MS = 10 * 60 * 1000


def _keyname(name):
    return unicodedata.normalize("NFC", name).casefold()


def _publish(source, target):
    """Publish without replacing a file that appeared after name allocation."""
    source = Path(source)
    if os.name == "nt":
        source.rename(target)
    else:
        os.link(source, target)
        source.unlink()


class Library:
    def __init__(self, folder, project_id):
        self.project_id = project_id
        self.root = project._child(folder, "references")
        self.index = project._child(folder, _INDEX)

    def locator(self, key):
        return f"{project.REFERENCE_PREFIX}{self.project_id}/{key}"

    def entries(self):
        try:
            saved = project._read(self.index)
        except FileNotFoundError:
            return {}
        except (ValueError, UnicodeError) as exc:
            raise self.corrupt() from exc
        if not isinstance(saved, dict) or saved.get("schema") != 1 or not isinstance(saved.get("entries"), dict):
            raise self.corrupt()
        files = set()
        for key, row in saved["entries"].items():
            project._reference(self.locator(key))
            if not isinstance(row, dict) or type(row.get("deleted")) is not bool:
                raise self.corrupt()
            name = row.get("file")
            if name is None and row["deleted"]:
                continue
            if (not isinstance(name, str) or name.startswith(".") or project._asset_name(name) != name
                    or _keyname(name) in files):
                raise self.corrupt()
            files.add(_keyname(name))
        return saved["entries"]

    @staticmethod
    def corrupt():
        return project.ProjectError("The project reference index is invalid.", "project_reference_conflict", 409)

    def write(self, entries):
        project._write(self.index, {"schema": 1, "entries": entries})

    def add_pending(self, key):
        entries = self.entries()
        if key not in entries:
            entries[key] = {"file": None, "deleted": True}
            self.write(entries)

    def _occupied(self, entries):
        names = {_keyname(name) for name in os.listdir(self.root)}
        # Entries reserve their names even before an interrupted import finishes.
        names.update(_keyname(row["file"]) for row in entries.values() if row.get("file"))
        return names

    @staticmethod
    def _reserve_name(name, occupied):
        # Hidden temp files belong to the store. An uploaded hidden basename
        # is given a visible, safe name just as it is in the picker.
        name = name.lstrip(".") or "asset"
        stem, suffix = os.path.splitext(name)
        candidate = name
        count = 2
        while _keyname(candidate) in occupied:
            tail = f" ({count}){suffix}"
            prefix = stem[:max(1, 159 - len(tail))].rstrip(" .") or "asset"
            candidate = prefix + tail
            count += 1
        occupied.add(_keyname(candidate))
        return candidate

    def _legacy(self):
        buckets, rows = [], []
        for digest, info in project._reference_entries(self.root):
            if not project._DIGEST.fullmatch(digest) or not stat.S_ISDIR(info.st_mode):
                continue
            try:
                bucket = project._child(self.root, digest)
            except project._LinkedProjectPath:
                continue
            buckets.append(bucket)
            for name, info in project._reference_entries(bucket):
                if stat.S_ISREG(info.st_mode) and name == project._component(name, "asset", 160):
                    rows.append((info.st_mtime_ns, f"{digest}/{name}", project._child(bucket, name)))
        return buckets, [(key, path) for _, key, path in sorted(rows)]

    def migrate(self, *, copy_only=False):
        entries = self.entries()
        buckets, sources = self._legacy()
        if not sources and not buckets:
            if not copy_only:
                self._finish_deletes(entries)
            return entries
        occupied = self._occupied(entries)
        planned, changed = [], False
        for key, source in sources:
            digest, name = key.split("/", 1)
            try:
                project._verify_reference(source, digest)
            except (OSError, project.ProjectError):
                # An unrecognized or changed file stays in the old directory.
                continue
            if key not in entries:
                entries[key] = {"file": self._reserve_name(project._asset_name(name), occupied), "deleted": False}
                changed = True
            planned.append((key, source))
        if changed:
            self.write(entries)
        for key, source in planned:
            row = entries[key]
            if row["deleted"]:
                if not copy_only:
                    source.unlink(missing_ok=True)
                continue
            target = project._child(self.root, row["file"])
            digest = key.split("/", 1)[0]
            if target.exists():
                project._verify_reference(target, digest)
                if not copy_only:
                    source.unlink(missing_ok=True)
            elif copy_only:
                self._prepare(source, target, digest)
            else:
                _publish(source, target)
        if not copy_only:
            for bucket in buckets:
                try:
                    bucket.rmdir()
                except OSError:
                    # User-supplied or unverified entries are never removed.
                    pass
            self._finish_deletes(entries)
        return entries

    def _prepare(self, source, target, digest):
        descriptor, temp_name = tempfile.mkstemp(prefix=".reference-copy-", dir=self.root)
        try:
            with os.fdopen(descriptor, "wb") as incoming, source.open("rb") as original:
                shutil.copyfileobj(original, incoming)
                incoming.flush()
                os.fsync(incoming.fileno())
            shutil.copystat(source, temp_name)
            project._verify_reference(temp_name, digest)
            _publish(temp_name, target)
        finally:
            if os.path.exists(temp_name):
                os.unlink(temp_name)

    def locate(self, key, entries=None, *, verify=True):
        entries = self.entries() if entries is None else entries
        row = entries.get(key)
        digest, name = key.split("/", 1)
        if row is not None and not row["deleted"]:
            path = project._child(self.root, row["file"])
            if path.is_file():
                if verify:
                    project._verify_reference(path, digest)
                return path
        if row is None or not row["deleted"]:
            legacy = project._child(self.root, digest, name)
            if legacy.is_file():
                if verify:
                    project._verify_reference(legacy, digest)
                return legacy
        raise project.ProjectError("The project reference file is missing.", "project_reference_missing", 404)

    def store(self, name, digest, incoming, *, agent_session=None):
        entries = self.migrate()
        key = f"{digest}/{name}"
        row = entries.get(key)
        # The first copy establishes provenance. A regular import that reuses
        # an Agent upload makes its purpose shared, permanently.
        previous = row.get("agent_uploads") if row else None
        agent_only = agent_session is not None and (row is None or isinstance(previous, dict))
        updated = None
        if agent_only:
            project._id(agent_session)
            now = project._now()
            updated = {key: started for key, started in (previous or {}).items()
                       if type(started) is int and started + AGENT_UPLOAD_GRACE_MS > now}
            updated[agent_session] = now
        if row and row["deleted"] and row.get("file"):
            target = project._child(self.root, row["file"])
            if target.is_file():
                project._verify_reference(target, digest)
                row["deleted"] = False
                self._agent_provenance(row, updated)
                self.write(entries)
                return self.locator(key)
        if row is None or row["deleted"]:
            row = {"file": self._reserve_name(name, self._occupied(entries)), "deleted": False}
            self._agent_provenance(row, updated)
            entries[key] = row
            self.write(entries)
        target = project._child(self.root, row["file"])
        if target.exists():
            project._verify_reference(target, digest)
        else:
            _publish(incoming, target)
        if row.get("agent_uploads") != updated:
            self._agent_provenance(row, updated)
            self.write(entries)
        return self.locator(key)

    @staticmethod
    def _agent_provenance(row, uploads):
        if uploads is None:
            row.pop("agent_uploads", None)
        else:
            row["agent_uploads"] = uploads

    def assets(self):
        from .assets import classify

        entries = self.migrate()
        rows = []
        missing = []
        for key, row in entries.items():
            if row["deleted"]:
                missing.append(self.locator(key))
                continue
            try:
                path = self.locate(key, entries, verify=False)
                info = path.stat()
            except (OSError, project.ProjectError):
                missing.append(self.locator(key))
                continue
            kind = classify(path.name)
            if kind:
                rows.append({"path": self.locator(key), "name": path.name, "kind": kind,
                             "subfolder": "", "size": info.st_size, "mtime": info.st_mtime})
        rows.sort(key=lambda row: (-row["mtime"], _keyname(row["name"]), row["path"]))
        limit = project._REFERENCE_LIST_LIMIT
        return {"assets": rows[:limit], "folders": [], "truncated": len(rows) > limit,
                **({"missing_reference_paths": missing[:limit]} if missing else {})}

    def clear(self, paths=None):
        keys = None
        if paths is not None:
            keys = set()
            for locator in paths:
                owner, digest, name = project._reference(locator)
                if owner != self.project_id:
                    raise project.ProjectError("The reference belongs to another project.",
                                               "project_identity_conflict", 409)
                keys.add(f"{digest}/{name}")
        entries = self.migrate()
        keys = [key for key, row in entries.items() if not row["deleted"] and (keys is None or key in keys)]
        for key in keys:
            try:
                self.locate(key, entries)
            except project.ProjectError as exc:
                if exc.code != "project_reference_missing":
                    raise
        for key in keys:
            entries[key]["deleted"] = True
        if keys:
            self.write(entries)
        pending = self._finish_deletes(entries)
        return {"removed": [self.locator(key) for key in keys], **({"pending_cleanup": pending} if pending else {})}

    def _finish_deletes(self, entries):
        changed, pending = False, 0
        for key, row in entries.items():
            if not row["deleted"] or not row.get("file"):
                continue
            try:
                path = project._child(self.root, row["file"])
                if path.exists():
                    project._verify_reference(path, key.split("/", 1)[0])
                    path.unlink()
            except (OSError, project.ProjectError):
                pending += 1
                continue
            row["file"] = None
            changed = True
        if changed:
            self.write(entries)
        return pending
