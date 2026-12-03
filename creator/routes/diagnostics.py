"""Report confirmed filesystem failures without exposing a server file path."""
import errno
import os

from aiohttp import web


def os_error_detail(exc):
    winerror = getattr(exc, "winerror", None)
    codes = ", ".join(f"{name} {value}" for name, value in (("errno", exc.errno), ("WinError", winerror))
                      if value is not None)
    detail = f"{type(exc).__name__} ({codes})" if codes else type(exc).__name__
    return f"{detail} — {os.strerror(exc.errno)}" if isinstance(exc.errno, int) else detail


def io_error_response(exc, *, headers=None):
    if not isinstance(exc, OSError):
        return None
    winerror = getattr(exc, "winerror", None)
    if exc.errno in (errno.ENOSPC, errno.EDQUOT) or winerror in (39, 112):
        status, code, message = 507, "storage_disk_full", "There is not enough disk space."
    elif isinstance(exc, PermissionError) or exc.errno in (errno.EACCES, errno.EPERM, errno.EROFS) or winerror in (5, 19):
        status, code, message = 403, "storage_permission_denied", "Access was denied."
    elif isinstance(exc, FileNotFoundError) or exc.errno == errno.ENOENT or winerror in (2, 3):
        status, code, message = 404, "storage_file_missing", "The file or folder could not be found."
    else:
        return None
    return web.json_response({"error": message, "code": code, "detail": os_error_detail(exc)}, status=status, headers=headers)
