"""Disposable exact previews and explicitly kept exports have separate owners."""

import filecmp
import hashlib
import os
import re
import shutil
import stat
import tempfile
import threading

from . import media_grants, outputs, storage

LOCK = threading.RLock()
_KEY = re.compile(r"[a-f0-9]{64}")


def stream_access(owner, key):
    # The same native player URL must still authorize a range read after reconnect.
    return media_grants.sign("exact-preview", owner, key)


def allows_stream(owner, key, access):
    return (isinstance(owner, str) and 0 < len(owner) <= 256
            and isinstance(key, str) and _KEY.fullmatch(key)
            and isinstance(access, str) and _KEY.fullmatch(access)
            and media_grants.verify("exact-preview", owner, key, access))


class CacheChanged(ValueError):
    pass


def _root(owner):
    user = hashlib.sha256(owner.encode("utf-8")).hexdigest()
    return storage._safe(storage.cache_directory("previews"), f"adopted/{user}")


def path(owner, key):
    if not isinstance(key, str) or not _KEY.fullmatch(key):
        raise ValueError("Invalid exact preview.")
    return storage._safe(_root(owner), f"{key}.mp4")


def _stat(filename):
    info = os.lstat(filename)
    return info if stat.S_ISREG(info.st_mode) and info.st_nlink == 1 else None


def resolve(owner, key):
    filename = path(owner, key)
    if not _stat(filename):
        raise FileNotFoundError(filename)
    return filename


def _entries(owner):
    try:
        with os.scandir(_root(owner)) as entries:
            candidates = [entry.path for entry in entries if entry.name.endswith(".mp4")
                          and _KEY.fullmatch(entry.name[:-4])]
    except FileNotFoundError:
        return []
    rows = []
    for filename in sorted(candidates):
        try:
            info = _stat(filename)
        except FileNotFoundError:
            continue
        if info:
            rows.append((filename, info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_ino))
    return rows


def _summary(rows):
    revision = hashlib.sha256(repr(rows).encode("utf-8")).hexdigest()
    return {"count": len(rows), "bytes": sum(row[1] for row in rows), "revision": revision}


def inventory(owner):
    with LOCK:
        return _summary(_entries(owner))


def clear(owner, revision):
    with LOCK:
        rows = _entries(owner)
        summary = _summary(rows)
        if revision != summary["revision"]:
            raise CacheChanged("Exact preview files changed. Review the total again.")
        for filename, *_ in rows:
            os.unlink(filename)
        return _summary([])


def export(owner, key, family, project_id=None):
    """Publish the exact preview bytes to the durable video shelf before download."""
    with LOCK:
        source = resolve(owner, key)
        shelf = outputs.project_video(outputs.default_video(family, "Assembled"), family, project_id).rsplit("/", 1)[0]
        base = f"{shelf}/assembled/Timeline_{key[:20]}"
        relative = f"{base}.mp4"
        index = 2
        while os.path.lexists(target := outputs.managed_folder(relative)):
            if _stat(target) and filecmp.cmp(source, target, shallow=False):
                return relative + outputs.MANAGED_SUFFIX
            relative = f"{base}-{index}.mp4"
            index += 1
        folder = os.path.dirname(target)
        os.makedirs(folder, exist_ok=True)
        fd, staged = tempfile.mkstemp(prefix=".export-", suffix=".mp4", dir=folder)
        os.close(fd)
        try:
            shutil.copyfile(source, staged)
            # Publish without overwriting a keeper created since the name check.
            if os.name == "nt":
                os.rename(staged, target)
            else:
                os.link(staged, target)
        finally:
            if os.path.exists(staged):
                os.unlink(staged)
        return relative + outputs.MANAGED_SUFFIX
