"""Small project-owned index of proven output versions. The output shelves stay shared."""

import hashlib
import hmac
import json
import secrets
from pathlib import Path, PurePosixPath

from . import file_identity, outputs, projects


_KEY = secrets.token_bytes(32)
_INDEX = ".output-covers.json"
_LIMIT = 9
PREFIX = "project-cover:"
_PIECES = {"MiniMaxH3Creator": "creator_data", "MiniMaxH3Timeline": "timeline_data"}


def _owner(hidden):
    graph = getattr(hidden, "prompt", None)
    if not isinstance(graph, dict):
        return None
    node_id = getattr(hidden, "unique_id", None)
    dynamic = getattr(hidden, "dynprompt", None)
    if dynamic is not None and node_id is not None:
        node_id = dynamic.get_real_node_id(node_id)
    node = graph.get(node_id, {})
    submitted_user = (node.get("_meta") or {}).get("continuity_project_user")
    if node.get("class_type") == "MiniMaxH3PreStage":
        stage = json.loads(node["inputs"]["prestage_data"])
        peer = stage.get("peer")
        if type(peer) not in (int, str) or not str(peer).isdigit():
            return None
        # A peer is a local graph id, including when the pair lives in a subgraph.
        prefix, separator, _ = str(node_id).rpartition(":")
        node = graph.get(prefix + separator + str(peer))
        if node is None and str(node_id).isdigit():
            # A partial still-only API graph can omit its peer. Its saved workflow
            # must identify both ends of that exact top-level pair.
            workflow = (getattr(hidden, "extra_pnginfo", None) or {}).get("workflow", {})
            nodes = {str(item["id"]): item for item in workflow.get("nodes", [])
                     if isinstance(item, dict) and "id" in item}
            partner = nodes.get(str(peer), {})
            if (nodes.get(str(node_id), {}).get("type") == "MiniMaxH3PreStage"
                    and partner.get("type") in _PIECES):
                binding = (partner.get("properties") or {}).get("mmc_project") or {}
                return (projects._id(binding["id"]), submitted_user) if binding.get("id") else None
        if not node:
            return None
    widget = _PIECES.get(node.get("class_type"))
    if widget is None:
        return None
    piece = json.loads(node["inputs"][widget])
    if piece.get("project_id"):
        return projects._id(piece["project_id"]), (node.get("_meta") or {}).get("continuity_project_user") or submitted_user
    return None


def _parts(relative, kind):
    if not isinstance(relative, str) or not relative or len(relative) > 4096:
        raise ValueError("Invalid output path.")
    parts = relative.split("/")
    if any(not part or part in {".", ".."} or projects._BAD_COMPONENT.search(part) for part in parts):
        raise ValueError("Invalid output path.")
    if {"image": ".png", "video": ".mp4"}.get(kind) != PurePosixPath(relative).suffix.lower():
        raise ValueError("Invalid output type.")
    return parts


def _path(root, relative, kind):
    return projects._child(projects._normal(root), *_parts(relative, kind))


def _version(path):
    with path.open("rb") as stream:
        stamp = file_identity.file_stamp(stream)
    if not stamp:
        return None
    return hashlib.sha256(repr(stamp).encode("ascii")).hexdigest()


def _key(row):
    return hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest()


def _locator(row):
    suffix = outputs.MANAGED_SUFFIX if row.get("managed") is True else " [output]"
    return row["path"] + suffix


def _rows(folder):
    try:
        rows = projects._read(projects._child(folder, _INDEX))
    except FileNotFoundError:
        return []
    if not isinstance(rows, list):
        return []
    return [row for row in rows[:_LIMIT] if isinstance(row, dict)
            and all(isinstance(row.get(key), str) for key in ("project", "kind", "path", "version"))
            and row["kind"] in ("image", "video") and projects._DIGEST.fullmatch(row["version"])]


def tiles(folder, project_id, authored):
    try:
        rows = _rows(folder)
    except (ValueError, OSError):
        return authored
    known = {_locator(row): {"path": f"{PREFIX}{project_id}/{_key(row)}", "kind": row["kind"]}
             for row in rows if row["project"] == project_id}
    # If an accepted take is also a registered result, show its verified tile
    # once. A replacement at the old pathname must not bypass its version check.
    saved = [known.pop(item["path"], item) for item in authored]
    return [*saved[:3], *known.values(), *saved[3:]][:12]


def _record(store, project_id, rows):
    with projects._LOCK:
        folder = store.path_for_id(project_id)
        previous = _rows(folder)
        paths = {_locator(row) for row in rows}
        updated = [*rows, *(row for row in previous if _locator(row) not in paths)][:_LIMIT]
        if updated != previous:
            projects._write(projects._child(folder, _INDEX), updated)


def note_saved(hidden, entries, kind):
    """Optional metadata after an actual save. Never let a cover affect a render."""
    try:
        binding = _owner(hidden)
        if not binding:
            return None
        project_id, submitted_user = binding
        import folder_paths
        from comfy.cli_args import args

        rows = []
        for entry in entries[:3]:
            name = entry["filename"]
            if entry.get("type") != "output" or "/" in name or "\\" in name:
                continue
            sub = entry.get("subfolder", "").replace("\\", "/")
            relative = f"{sub}/{name}" if sub else name
            managed = entry.get("continuity_output") is True
            root = outputs.directory() if managed else folder_paths.get_output_directory()
            if managed and relative.startswith(outputs.project_video_outputs.PREFIX):
                actual = outputs.locate(relative, managed=True)
                version = _version(Path(actual)) if actual else None
            else:
                version = _version(_path(root, relative, kind))
            if version:
                rows.append({"project": project_id, "kind": kind, "path": relative, "version": version,
                             **({"managed": True} if managed else {})})
        if rows:
            if not args.multi_user:
                _record(projects.runtime_store(), project_id, rows)
            elif isinstance(submitted_user, str) and submitted_user:
                # The render worker has no authenticated HTTP user. The originating
                # user redeems this process-local receipt against their own store.
                return [{"row": row, "proof": _proof(submitted_user, row)} for row in rows]
    except Exception:
        # The media file has already been written. No context, stale project or
        # inaccessible cover index should turn a successful save into a failure.
        return None
    return None


def _proof(user, row):
    return hmac.new(_KEY, json.dumps([user, _key(row)]).encode(), "sha256").hexdigest()


def redeem(store, project_id, receipts):
    projects._id(project_id)
    if not isinstance(receipts, list) or not 1 <= len(receipts) <= 3:
        raise ValueError("Invalid render receipt.")
    rows = []
    for receipt in receipts:
        if not isinstance(receipt, dict) or not isinstance(receipt.get("row"), dict):
            raise ValueError("Invalid render receipt.")
        row, proof = receipt["row"], receipt.get("proof")
        if (row.get("project") != project_id or not isinstance(proof, str)
                or not hmac.compare_digest(_proof(store.owner, row), proof)):
            raise ValueError("Invalid render receipt.")
        rows.append(row)
    _record(store, project_id, rows)


def resolve(store, project_id, key, output_root=None):
    if not isinstance(key, str) or not projects._DIGEST.fullmatch(key):
        raise FileNotFoundError
    with projects._LOCK:
        folder = store.path_for_id(project_id)
        for row in _rows(folder)[:_LIMIT]:
            if row.get("project") == project_id and key == _key(row):
                _parts(row["path"], row["kind"])
                managed = row.get("managed") is True
                if output_root is not None and not managed:
                    path = _path(output_root, row["path"], row["kind"])
                    if _version(path) == row["version"]:
                        return path
                else:
                    path = outputs.locate(row["path"], managed=managed, old_version=row["version"], project_store=store)
                    if path is not None:
                        return Path(path)
    raise FileNotFoundError
