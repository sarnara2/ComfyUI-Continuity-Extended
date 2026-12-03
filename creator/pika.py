"""Local Pika H3 Flex identity and its published sampling contract."""

from collections import OrderedDict
import hashlib
import os
import re
import threading


SIGMAS = (1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0)
RECIPE = {"sampler": "lcm", "cfg": 1.0, "strength": 1.0, "steps": 6,
          "shift_video": 12.0, "shift_audio": 3.0}

# Comfy-Org/MiniMax-H3, revision 912b6e38b2092ec4d2e86d24183e0d59ea059d48.
# These are the complete safetensors SHA256 values, not Xet/header hashes.
KNOWN = {
    "cc5453aeecd6189468409003fe4cf1b57e52ff3a830a0a154b87decbe07358b7": "fl2va",
    "de3745ceb7d8d5c20898dd8fa3a05f1c0b00089ccd55297b2a8bab95c766b0e0": "ref2va",
}
KNOWN_SIZES = frozenset((1956172304,))
MAX_HASHES = 128
_hashes = OrderedDict()
_lock = threading.RLock()


def _basename(name):
    return str(name or "").replace("\\", "/").rsplit("/", 1)[-1].casefold()


def named(name):
    """The user's explicit filename convention; directory names do not count."""
    base = _basename(name)
    return "pika" in base or "피카" in base


def merged(name):
    """The selected checkpoint's basename declares a merged Pika model."""
    return named(name)


def without_duplicate_adapter(payload, checkpoint, weights):
    """Exclude Pika adapters only from a pass already using merged Pika weights.

    The saved stacks are untouched. The other checkpoint route can still use
    its separate adapter, and ordinary style LoRAs stay in this request.
    """
    if weights is None or not merged(weights.get(checkpoint)):
        return payload
    request = payload.get("request") or {}
    entries = request.get("loras") or []
    kept = [entry for entry in entries
            if not (entry.get("name") and
                    (named(entry["name"]) or identify(entry["name"])))]
    if len(kept) == len(entries):
        return payload
    return {**payload, "request": {**request, "loras": kept}}


def _stamp(stat):
    # Windows ctime is creation time, not change time; stat and fstat can
    # briefly disagree after a file is created. Size, write time and file ID
    # still detect a changed/replaced file there.
    changed = stat.st_ctime_ns if os.name != "nt" else 0
    return (stat.st_size, stat.st_mtime_ns, changed, stat.st_ino)


def forget():
    with _lock:
        _hashes.clear()


def _digest(path, verify):
    try:
        path = os.path.normcase(os.path.realpath(path))
        stamp = _stamp(os.stat(path))
        if stamp[0] not in KNOWN_SIZES:
            return None
        with _lock:
            cached = _hashes.get(path)
            if cached and cached[0] == stamp:
                _hashes.move_to_end(path)
                return cached[1]
            _hashes.pop(path, None)
            if not verify:
                return None
        # Hash outside the cache lock: library rows may ask for a cached
        # answer while the selected file is being read in a worker thread.
        digest = hashlib.sha256()
        with open(path, "rb") as handle:
            if _stamp(os.fstat(handle.fileno())) != stamp:
                return None
            for chunk in iter(lambda: handle.read(4 * 1024 * 1024), b""):
                digest.update(chunk)
            if _stamp(os.fstat(handle.fileno())) != stamp:
                return None
        # A file may have been replaced while its old handle was open.
        if _stamp(os.stat(path)) != stamp:
            return None
        value = digest.hexdigest()
        with _lock:
            _hashes[path] = (stamp, value)
            while len(_hashes) > MAX_HASHES:
                _hashes.popitem(last=False)
        return value
    except OSError:
        return None


def identify_path(name, path, *, verify=False):
    """Describe an already-resolved file; listings never start a full hash.

    A filename match is deliberately marked unverified. Only the two known
    complete hashes establish the adapter's task independently of its name.
    """
    if not path or not os.path.isfile(path):
        return None
    digest = _digest(path, verify)
    task = KNOWN.get(digest)
    verified = task is not None
    if not verified and not named(name):
        return None
    if not verified:
        base = _basename(name)
        task = ("ref2va" if re.search(r"ref2v", base) else
                "fl2va" if re.search(r"fl2v|first[_ -]?last", base) else None)
    return {"kind": "pika_h3_flex", "pika": True, "task": task,
            "verified": verified, "source": "sha256" if verified else "filename",
            "sha256": digest, "sigmas": list(SIGMAS), **RECIPE}


def identify(name, *, verify=True):
    """Identify one selected LoRA through ComfyUI's registered model folders."""
    import folder_paths

    if not isinstance(name, str) or not name or "\0" in name:
        return None
    relative = name.replace("\\", "/")
    if os.path.isabs(name) or os.path.splitdrive(name)[0] \
            or relative.startswith("/") or ".." in relative.split("/"):
        return None
    path = folder_paths.get_full_path("loras", name)
    if not path:
        return None
    return identify_path(name, path, verify=verify)
