"""SHA-256 for user media, reused while the same regular file is unchanged."""

from collections import OrderedDict
import hashlib
import os
from pathlib import Path
import stat
import threading
import time


_checked = OrderedDict()
_lock = threading.Lock()
_WINDOWS_EPOCH_100NS = 116444736000000000


class FileChangedError(OSError):
    """The path or its contents changed while the digest was being checked."""


def _change_time(stream, info):
    if os.name != "nt":
        return info.st_ctime_ns
    # Windows st_ctime is creation time. Ask for the filesystem's change
    # time to detect in-place copies that preserve size and modification time.
    import ctypes
    import msvcrt

    basic = (ctypes.c_longlong * 5)()  # FILE_BASIC_INFO: four times and padded attributes
    handle = ctypes.c_void_p(msvcrt.get_osfhandle(stream.fileno()))
    found = ctypes.windll.kernel32.GetFileInformationByHandleEx(handle, 0, ctypes.byref(basic), ctypes.sizeof(basic))
    return basic[3] if found else None


def _stamp(info):
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns


def file_stamp(stream, info=None):
    """A stable identity/version tuple for an open file, or None if unavailable."""
    info = os.fstat(stream.fileno()) if info is None else info
    if not info.st_ino or not stat.S_ISREG(info.st_mode):
        return None
    changed = _change_time(stream, info)
    return (*_stamp(info), changed) if changed else None


def _recent_windows_change(stamp):
    # ChangeTime is an absolute FILETIME. Several quick writes can get the
    # same value, including writes which deliberately restore the old mtime.
    now = time.time_ns() // 100 + _WINDOWS_EPOCH_100NS
    return os.name == "nt" and now - stamp[-1] < 20_000_000


def _file_usn(stream):
    """Return the per-file NTFS journal revision, if this volume supplies one."""
    import ctypes
    import msvcrt

    record = ctypes.create_string_buffer(1024)
    size = ctypes.c_uint32()
    handle = ctypes.c_void_p(msvcrt.get_osfhandle(stream.fileno()))
    # FSCTL_READ_FILE_USN_DATA with no input requests a USN_RECORD_V2.
    if (ctypes.windll.kernel32.DeviceIoControl(handle, 0x000900EB, None, 0, record,
            len(record), ctypes.byref(size), None) and size.value >= 32
            and record.raw[4:6] == b"\x02\x00"):
        return int.from_bytes(record.raw[24:32], "little") or None
    return None


def weight_cache_stamp(stream):
    """Return a cheap cache key without reading adapter weights a second time."""
    stamp = file_stamp(stream)
    if stamp is None or os.name != "nt":
        return stamp
    usn = _file_usn(stream)
    if usn is None and _recent_windows_change(stamp):
        return None
    return (*stamp, usn)


def version_for_file(path):
    """A hashable version for decode caches after a file is moved or replaced."""
    with open(path, "rb") as stream:
        stamp = file_stamp(stream)
        if stamp is not None:
            if os.name != "nt":
                return stamp
            usn = _file_usn(stream)
            if usn is not None:
                return (*stamp, usn)
    # Decode and assembly keys must stay the same across a long operation and
    # process restarts. On a volume without a journal, always identify the
    # content; digest_for_file can still reuse a settled file's checksum.
    return ("sha256", digest_for_file(path))


def digest_for_file(path, *, use_cache=True):
    """Return a hex digest with optional reuse of a stable file version."""
    path = Path(path)
    with path.open("rb") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode):
            raise OSError(f"Expected a regular file: {path}")
        stamp = file_stamp(stream, info)
        recent = use_cache and stamp is not None and _recent_windows_change(stamp)
        usn = _file_usn(stream) if recent else None
        # With no journal, wait until ChangeTime is older than its possible
        # clock tick before caching. A digest taken in that tick cannot seed
        # a later cache hit, even after the clock has moved on.
        cacheable = use_cache and stamp is not None and (not recent or usn is not None)
        key = (path, stamp, usn)
        if cacheable:
            with _lock:
                cached = _checked.get(key)
                if (cached is not None and _stamp(path.stat()) == _stamp(info)
                        and file_stamp(stream) == stamp
                        and (usn is None or _file_usn(stream) == usn)):
                    _checked.move_to_end(key)
                    return cached
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if (_stamp(path.stat()) != _stamp(info) or file_stamp(stream) != stamp
                or usn is not None and _file_usn(stream) != usn):
            raise FileChangedError(f"The file changed while its contents were being checked: {path}")
        if cacheable:
            with _lock:
                _checked[key] = digest
                if len(_checked) > 128:
                    _checked.popitem(last=False)
        return digest
