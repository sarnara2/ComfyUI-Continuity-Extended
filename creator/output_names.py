"""Filesystem-safe titles for flat Continuity output names."""

from hashlib import sha256
from pathlib import Path
import re
import unicodedata

from .outputs import ILLEGAL


_WINDOWS_DEVICE = re.compile(r"(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])\Z", re.IGNORECASE)


def safe_output_title(title, fallback):
    if not isinstance(title, str):
        return fallback
    title = unicodedata.normalize("NFC", title.strip()).replace("/", "_").replace("\\", "_")
    title = ILLEGAL.sub("_", title).strip(" .")
    if _WINDOWS_DEVICE.fullmatch(title.partition(".")[0].rstrip()):
        title = "_" + title
    # Allow room for the output shelf, number, and role suffix on Windows,
    # and for filesystems whose name limit counts UTF-8 bytes.
    title = title.encode("utf-8", errors="ignore")[:110].decode("utf-8", errors="ignore").rstrip(" .")
    return title or fallback


def claim_numbered_stem(shelf, claims, title, *, fallback, file_suffix_pattern, previous_shelves=()):
    """Reserve the next number for a title, even across simultaneous processes."""
    shelf, claims = Path(shelf), Path(claims)
    shelf.mkdir(parents=True, exist_ok=True)
    claims.mkdir(parents=True, exist_ok=True)
    base = safe_output_title(title, fallback)
    key = base.casefold()
    identity = sha256(key.encode("utf-8")).hexdigest()
    filename = re.compile(rf"{re.escape(key)}_(\d{{3,}}){file_suffix_pattern}\Z")
    patterns = [(claims, re.compile(rf"{identity}_(\d{{3,}})\Z")), (shelf, filename)]
    patterns.extend((directory, filename) for directory in previous_shelves if directory.is_dir())
    counters = (int(match[1]) for directory, pattern in patterns for entry in directory.iterdir()
                if (match := pattern.fullmatch(unicodedata.normalize("NFC", entry.name).casefold())))
    counter = max(counters, default=0) + 1
    while True:
        try:
            with (claims / f"{identity}_{counter:03d}").open("xb"):
                return f"{base}_{counter:03d}"
        except FileExistsError:
            counter += 1
