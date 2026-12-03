"""The last finished Creator video, scoped to the project that queued it."""

from collections import OrderedDict
import hmac
import json
import logging
import secrets
from pathlib import Path
from time import time_ns

from . import outputs, project_covers, projects


TICKET = "continuity_last_video_ticket"
_INDEX = ".last-video.json"
_TICKETS = OrderedDict()
_TICKET_LIMIT = 8192
_PLAYBACK_LIMIT = 16
_WIDGETS = {"MiniMaxH3Creator": "creator_data", "MiniMaxH3Timeline": "timeline_data"}
_LOG = logging.getLogger(__name__)


def capture(store, project_id, node_id):
    if not isinstance(node_id, str) or not node_id or len(node_id) > 256:
        raise ValueError("Invalid video producer.")
    with projects._LOCK:
        store.path_for_id(project_id)
        ticket = secrets.token_urlsafe(32)
        _TICKETS[ticket] = (store.owner, project_id, node_id)
        while len(_TICKETS) > _TICKET_LIMIT:
            _TICKETS.popitem(last=False)
    return ticket


def without_ticket(graph):
    """Strip submission-only capabilities from portable media metadata."""
    if not isinstance(graph, dict):
        return graph
    result = dict(graph)
    for node_id, node in graph.items():
        meta = node.get("_meta") if isinstance(node, dict) else None
        if isinstance(meta, dict) and TICKET in meta:
            result[node_id] = {**node, "_meta": {key: value for key, value in meta.items() if key != TICKET}}
    return result


def _producer(hidden):
    graph = getattr(hidden, "prompt", None)
    if not isinstance(graph, dict):
        return None
    node_id = getattr(hidden, "unique_id", None)
    dynamic = getattr(hidden, "dynprompt", None)
    if dynamic is not None and node_id is not None:
        node_id = dynamic.get_real_node_id(node_id)
    node = graph.get(node_id) or graph.get(str(node_id)) or {}
    widget = _WIDGETS.get(node.get("class_type"))
    if widget is None:
        return None
    piece = json.loads(node["inputs"][widget])
    return (node_id, node, piece) if isinstance(piece, dict) else None


def selected_render(hidden):
    """Explicit card jobs are eligible for take history without replacing the project video."""
    try:
        producer = _producer(hidden)
        return producer is not None and producer[2].get("selected_render") is True
    except (AttributeError, KeyError, TypeError, ValueError):
        return False


def _submitted(hidden, *, consume=True):
    producer = _producer(hidden)
    if not producer:
        return None
    node_id, node, piece = producer
    if not piece.get("project_id"):
        return None
    project_id = projects._id(piece["project_id"])
    meta = node.get("_meta") or {}
    if TICKET in meta:
        ticket = meta[TICKET]
        if not isinstance(ticket, str):
            return None
        with projects._LOCK:
            binding = _TICKETS.get(ticket)
            if binding is None or binding[1:] != (project_id, str(node_id)):
                return None
            if consume:
                _TICKETS.pop(ticket)
        return projects.runtime_store(binding[0], migrate=False), project_id
    # Existing clients and single-user headless queues are the default owner.
    # In multi-user mode runtime_store requires real submission authority.
    return projects.runtime_store(migrate=False), project_id


def note_saved(hidden, saved, path):
    """Register only a successful output save. A bookkeeping error can't fail a render."""
    try:
        if saved.get("type") != "output" or (location := outputs.relative(path)) is None:
            return
        submitted = _submitted(hidden)
        if not submitted or selected_render(hidden):
            return
        store, project_id = submitted
        relative, managed = location
        project_covers._parts(relative, "video")
        version = project_covers._version(Path(path))
        if not version:
            return
        row = {"project": project_id, "kind": "video", "path": relative, "managed": managed, "version": version,
               "saved_at_ns": time_ns(), "access": secrets.token_hex(32)}
        with projects._LOCK:
            folder = store.path_for_id(project_id)
            target = projects._child(folder, _INDEX)
            try:
                previous = _saved(projects._read(target), store.owner)
            except (FileNotFoundError, ValueError):
                previous = []
            if previous and previous[0]["saved_at_ns"] > row["saved_at_ns"]:
                return
            # A restored player can move to the fullscreen comparison reel on
            # the next render, where its native range requests still need to work.
            playback = [item for item in previous if item.get("path") != relative or item.get("managed") != managed]
            projects._write(target, {"schema": 1, "owner": store.owner, "saved": [row, *playback][:_PLAYBACK_LIMIT]})
    except Exception:
        _LOG.debug("Continuity could not record the latest project video.", exc_info=True)


def _saved(record, owner):
    if (not isinstance(record, dict) or record.get("schema") != 1 or record.get("owner") != owner
            or not isinstance(record.get("saved"), list)):
        return []
    return [row for row in record["saved"][:_PLAYBACK_LIMIT]
            if isinstance(row, dict) and type(row.get("saved_at_ns")) is int]


def _entries(store, project_id, history):
    folder = store.path_for_id(project_id)
    try:
        row = projects._read(projects._child(folder, _INDEX))
    except FileNotFoundError:
        # Versions written before this index used the project cover ledger.
        return [item for item in project_covers._rows(folder)
                if item["project"] == project_id and item["kind"] == "video"]
    except ValueError:
        return []
    saved = _saved(row, store.owner)
    return saved if history else saved[:1]


def resolve(store, project_id, wanted=None, access=None):
    with projects._LOCK:
        for row in _entries(store, project_id, wanted is not None):
            if (row.get("project") != project_id or row.get("kind") != "video"
                    or not isinstance(row.get("version"), str) or not projects._DIGEST.fullmatch(row["version"])
                    or (wanted is not None and wanted != row["version"])):
                continue
            token = row.get("access")
            if access is not None and (not isinstance(token, str) or not hmac.compare_digest(token, access)):
                continue
            try:
                project_covers._parts(row.get("path"), "video")
            except ValueError:
                continue
            path = outputs.locate(row["path"], managed=row.get("managed") is True, old_version=row["version"], project_store=store)
            if path is None or (location := outputs.relative(path, project_store=store)) is None:
                continue
            relative, managed = location
            subfolder, _, filename = relative.rpartition("/")
            return {"filename": filename, "subfolder": subfolder, "type": "output",
                    "continuity_output": managed, "version": row["version"],
                    **({"access": token, "owner": store.owner} if isinstance(token, str) else {})}, path
    return None
