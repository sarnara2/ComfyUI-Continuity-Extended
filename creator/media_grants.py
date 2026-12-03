"""Durable signatures for native media requests that cannot carry ComfyUI user headers."""

from functools import lru_cache
import hmac
import os
from pathlib import Path
import tempfile


def _directory():
    import folder_paths

    system_root = getattr(folder_paths, "get_system_user_directory", None)
    return Path(system_root("continuity") if system_root else Path(folder_paths.get_user_directory()) / "__continuity")


@lru_cache(maxsize=4)
def _read_key(path, identity):
    secret = path.read_bytes()
    if len(secret) != 32:
        raise ValueError("The Continuity media signing key could not be read.")
    return secret


def _secret(directory, *, create):
    destination = directory / "native-media"
    key_file = destination / "signing.key"
    if create and not key_file.is_file():
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        # Publish a populated directory atomically. Concurrent servers and a restart
        # halfway through initialization can never read a partially written secret.
        with tempfile.TemporaryDirectory(prefix=".media-", dir=directory) as temporary:
            candidate = Path(temporary) / key_file.name
            with candidate.open("xb") as target:
                target.write(os.urandom(32))
                target.flush()
                os.fsync(target.fileno())
            try:
                os.rename(temporary, destination)
            except OSError:
                if not key_file.is_file():
                    raise
    stat = key_file.stat()
    return _read_key(key_file, (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns))


def _signature(purpose, owner, identifier, *, create):
    message = "\0".join((purpose, owner, identifier)).encode("utf-8")
    return hmac.digest(_secret(_directory(), create=create), message, "sha256").hex()


def sign(purpose, owner, identifier):
    return _signature(purpose, owner, identifier, create=True)


def verify(purpose, owner, identifier, signature):
    if not isinstance(signature, str) or not signature.isascii() or len(signature) != 64:
        return False
    try:
        expected = _signature(purpose, owner, identifier, create=False)
    except (ValueError, OSError):
        return False
    return hmac.compare_digest(expected, signature)
