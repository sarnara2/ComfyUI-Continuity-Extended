"""Resolve the former public names of H3 videos filed for manual project review."""

from functools import lru_cache
import json
import os

from . import file_identity, storage


_MAX_LEDGER_SIZE = 4 * 1024 * 1024


@lru_cache(maxsize=2)
def _ledger(path, version):
    with open(path, "rb") as handle:
        data = handle.read(_MAX_LEDGER_SIZE + 1)
    if len(data) > _MAX_LEDGER_SIZE:
        raise ValueError("The video archive index is too large.")
    doc = json.loads(data)
    if not isinstance(doc, dict) or type(doc.get("schema")) is not int or doc["schema"] != 1:
        return {}
    rows = doc.get("files")
    return rows if isinstance(rows, dict) else {}


def resolve(root, relative, *, old_version=None, expected_sha=None):
    """Accept a single exact old managed path; the archived filename is derived locally."""
    from . import outputs

    if not isinstance(relative, str) or outputs.valid_relative(relative) != relative:
        return None
    shelf, _, filename = relative.rpartition("/")
    if shelf not in (outputs.H3_TAKES, outputs.H3_RENDERS) or not filename.lower().endswith(".mp4"):
        return None
    try:
        index = storage._safe(os.path.dirname(root), "machine/unassigned-video-archive.json")
        rows = _ledger(index, file_identity.version_for_file(index))
        row = rows.get(relative)
        if not isinstance(row, dict):
            return None
        digest, versions = row.get("sha256"), row.get("versions")
        if (not isinstance(digest, str) or not outputs._DIGEST.fullmatch(digest)
                or not isinstance(versions, list)
                or not all(isinstance(v, str) and outputs._DIGEST.fullmatch(v) for v in versions)
                or old_version is not None and old_version not in versions
                or expected_sha is not None and expected_sha != digest):
            return None
        bucket = shelf.rsplit("/", 1)[1]
        target = storage._safe(root, f"{outputs.MINIMAX_ROOT}/미검증/{bucket}/{filename}")
        if file_identity.digest_for_file(target) == digest:
            return os.path.normpath(target)
    except (OSError, ValueError, RecursionError):
        pass
    return None

