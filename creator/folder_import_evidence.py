"""Recover an older grant's file identities from its own managed imports."""

import hashlib
import json
import os
from pathlib import Path
import re
import stat

import folder_paths

from . import assets, refmod


_REVISION = re.compile(r"[0-9a-f]{16}(?:-[1-9][0-9]*)?")
_DIGEST = re.compile(r"[0-9a-f]{64}")
_COLLISION = re.compile(r"-[0-9a-f]{8}$")


def _redirected(path):
    info = path.lstat()
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def _child(root, relative):
    path = root
    for part in relative:
        path /= part
        try:
            if _redirected(path):
                return None
        except FileNotFoundError:
            return None
    return path


def _raise(error):
    raise error


def _source_name(root, name, revision, size, mtime, sidecars=()):
    """Decode only names whose old import stamp confirms their original path."""
    if not root:
        return None
    stem, ext = os.path.splitext(name)
    # Old versions put a random suffix on conflicting cache files. It may
    # also be part of a real filename; only the original import stamp decides.
    names = [name]
    if _COLLISION.search(stem):
        names.append(_COLLISION.sub("", stem) + ext)
    for candidate in names:
        source = os.path.join(root, *candidate.split("/"))
        identity = f"{source}|{size}|{mtime}"
        for extension, side_size, side_mtime in sidecars:
            sibling = os.path.splitext(source)[0] + extension
            identity += f"|{sibling}|{side_size}|{side_mtime}"
        if hashlib.sha256(identity.encode("utf-8")).hexdigest()[:16] == revision.split("-")[0]:
            return candidate
    return None


def _managed_imports(root, grant_id, mods, original_root):
    from .folders import FolderError, reference_digest, relative

    scope = _child(Path(root).resolve(), ("continuity", "imports", grant_id))
    if scope is None or not scope.is_dir():
        return
    for revision in scope.iterdir():
        if not _REVISION.fullmatch(revision.name) or _redirected(revision) or not revision.is_dir():
            continue
        for directory, children, files in os.walk(revision, onerror=_raise):
            directory = Path(directory)
            children[:] = [child for child in children if not _redirected(directory / child)]
            for filename in files:
                path = directory / filename
                if mods:
                    if path.suffix.lower() != refmod.EXT:
                        continue
                elif not assets.classify(filename) or path.suffix.lower() == ".svg":
                    continue
                try:
                    name = relative(path.relative_to(revision).as_posix())
                except FolderError:
                    continue
                digest = None
                if not _redirected(path) and path.resolve() == path and path.is_file():
                    try:
                        companions = refmod.sidecars(str(path)) if mods else ()
                        if not any(_redirected(Path(sibling)) for sibling in companions):
                            sidecars = []
                            for sibling in companions:
                                info = os.stat(sibling)
                                sidecars.append((os.path.splitext(sibling)[1], info.st_size, info.st_mtime_ns))
                            info = path.stat()
                            original = _source_name(original_root, name, revision.name, info.st_size, info.st_mtime_ns, sidecars)
                            if original is None:
                                yield name, None
                                continue
                            name = original
                            digest = reference_digest(str(path), str(revision))
                    except (OSError, FolderError, refmod.RefModError):
                        pass
                yield name, digest


def _migrated_imports(owner, grant_id, original_root):
    from .folders import FolderError, relative

    if not owner or not hasattr(folder_paths, "get_user_directory"):
        return
    try:
        if relative(owner) != owner or "/" in owner:
            return
    except FolderError:
        return
    root = Path(folder_paths.get_user_directory()).resolve()
    manifest = _child(root, (owner, "continuity", "legacy-migration.json"))
    if manifest is None or not manifest.is_file():
        return
    try:
        report = json.loads(manifest.read_text(encoding="utf-8"))
    except (ValueError, UnicodeError):
        return
    if not isinstance(report, dict) or report.get("schema") != 1 or report.get("mode") != "copy":
        return
    mapping = report.get("mapping")
    mapping = mapping.get("input") if isinstance(mapping, dict) else None
    rows = report.get("entries")
    if not isinstance(mapping, dict) or not isinstance(rows, list):
        return
    prefix = f"continuity/imports/{grant_id}/"
    for row in rows:
        if (not isinstance(row, dict) or row.get("scope") != "input" or row.get("target_scope") != "user"
                or row.get("status") not in ("copied", "identical")):
            continue
        old = row.get("old")
        if not isinstance(old, str) or not old.startswith(prefix):
            continue
        expected = "continuity/legacy_media/" + old
        revision, _, name = old[len(prefix):].partition("/")
        digest = row.get("sha256")
        if (not _REVISION.fullmatch(revision) or mapping.get(old) != expected or row.get("new") != expected
                or not isinstance(digest, str) or not _DIGEST.fullmatch(digest)):
            continue
        try:
            if relative(name) != name or not assets.classify(name) or name.lower().endswith(".svg"):
                continue
        except FolderError:
            continue
        original = _source_name(original_root, name, revision, row.get("size"), row.get("mtime_ns"))
        yield (original, digest) if original else (name, None)


def legacy_import_evidence(grant_id, *, owner=None, original_root=None):
    if not isinstance(grant_id, str) or not re.fullmatch(r"[0-9a-f]{32}", grant_id):
        return {}
    roots = []
    if hasattr(folder_paths, "get_input_directory"):
        roots.append((folder_paths.get_input_directory(), False))
    if hasattr(folder_paths, "get_folder_paths"):
        try:
            configured = folder_paths.get_folder_paths(refmod.FOLDER)
        except KeyError:
            configured = []
        for root in configured:
            roots.append((root, True))
    if hasattr(folder_paths, "models_dir"):
        default = (Path(folder_paths.models_dir) / refmod.FOLDER, True)
        if not any(Path(path) == default[0] and mods for path, mods in roots):
            roots.append(default)
    sources = [_managed_imports(root, grant_id, mods, original_root) for root, mods in roots]
    sources.append(_migrated_imports(owner, grant_id, original_root))
    evidence = {}
    try:
        for items in sources:
            for name, digest in items:
                # Two different imported revisions of the same relative path cannot
                # identify which revision a legacy external token originally meant.
                evidence[name] = digest if evidence.get(name, digest) == digest else None
    except OSError:
        # A partially read archive could hide a conflicting revision. The
        # caller can still use recorded proofs and an accessible original.
        return {}
    return evidence
