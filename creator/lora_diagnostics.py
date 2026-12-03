"""Bounded, tensor-free results of actual LoRA loader applications."""
from collections import OrderedDict
from datetime import datetime, timezone
import logging
import os
import threading

_records = OrderedDict()
_lock = threading.Lock()
_MAX_RECORDS = 128
LOG = logging.getLogger("continuity")


def _version(path):
    stat = os.stat(path)
    return stat.st_mtime_ns, stat.st_size


def record(rows, results, target, loader, base=""):
    """Best-effort metadata only; diagnostics must never fail a loaded LoRA."""
    try:
        _record(rows, results, target, loader, base)
    except Exception:
        LOG.warning("Continuity: could not record optional LoRA application diagnostics", exc_info=True)


def _record(rows, results, target, loader, base):
    paths = {row["name"]: row["path"] for row in rows}
    now = datetime.now(timezone.utc).isoformat()
    with _lock:
        for result in results:
            name = result["name"]
            try:
                version = _version(paths[name])
            except OSError:
                continue
            _records.pop(name, None)
            _records[name] = (version, {**result, "target": target, "loader": loader,
                                      "base": base, "at": now})
        while len(_records) > _MAX_RECORDS:
            _records.popitem(last=False)


def latest(name, path):
    version = _version(path)
    with _lock:
        item = _records.get(name)
        return dict(item[1]) if item and item[0] == version else None
