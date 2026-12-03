"""Resolve verified post-migration copies without rewriting saved workflows."""

import functools
import json
import os
from pathlib import Path, PurePosixPath

import folder_paths

from . import outputs, storage
from .file_identity import digest_for_file, version_for_file

def _relative(name):
    raw = str(name).replace("\\", "/")
    if not raw or raw.startswith("/") or ":" in raw or "\0" in raw:
        return None
    if any(part in ("", ".", "..") for part in raw.split("/")):
        return None
    return PurePosixPath(raw)


@functools.lru_cache(maxsize=4)
def _read(manifest, identity):
    try:
        value = json.loads(manifest.read_text(encoding="utf-8"))
        mapping = value.get("mapping", {})
        return mapping if isinstance(mapping, dict) else {}
    except (OSError, ValueError, AttributeError):
        return {}


def resolve(locator, *, owner=None):
    raw = str(locator or "").strip()
    output = raw.endswith(" [output]")
    raw = raw[:-9] if output else raw.removesuffix(" [input]")
    name = _relative(raw)
    if not name:
        return None
    if (output and name.parts[0] not in {"minimax", "continuity", "minimax_sheets"}) or (
            not output and name.parts[0] != "continuity"):
        return None
    if not hasattr(folder_paths, "get_user_directory"):
        return None
    if owner is None:
        try:
            from comfy.cli_args import args
        except ImportError:
            return None
        if getattr(args, "multi_user", False):
            return None
        owner = "default"
    if _relative(owner) is None or len(PurePosixPath(owner).parts) != 1:
        return None
    user = Path(folder_paths.get_user_directory(), owner)
    manifest = user / "continuity" / "legacy-migration.json"
    try:
        kind = "output" if output else "input"
        rows = _read(manifest, version_for_file(manifest)).get(kind, {})
        relative = _relative(rows.get(name.as_posix(), ""))
        if not relative:
            return None
        if output:
            if relative.parts[0] != "minimax_h3":
                return None
            scope = Path(folder_paths.get_output_directory()).resolve()
            target = Path(storage._safe(scope, relative.as_posix()))
            if not target.is_file():
                resolved = outputs.locate(relative.as_posix())
                if resolved is None:
                    return None
                target = Path(resolved)
        else:
            scope = user.resolve()
            target = (scope / relative).resolve()
            if not target.is_relative_to(scope / "continuity/legacy_media") or not target.is_file():
                return None
        source_root = Path(folder_paths.get_output_directory() if output else folder_paths.get_input_directory()).resolve()
        original = (source_root / name).resolve()
        if original.is_relative_to(source_root) and original.is_file():
            a, b = original.stat(), target.stat()
            if (a.st_size, a.st_mtime_ns) != (b.st_size, b.st_mtime_ns):
                return None
            if digest_for_file(original) != digest_for_file(target):
                return None
        return os.fspath(target)
    except (OSError, AttributeError, TypeError, ValueError):
        return None


def for_request(request, locator):
    from server import PromptServer
    try:
        owner = PromptServer.instance.user_manager.get_request_user_id(request)
    except KeyError:
        return None
    return resolve(locator, owner=owner)
