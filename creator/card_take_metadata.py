"""Portable identity for a generated card take, stored in its MP4 container."""

import json
import math
import re
from time import time_ns
from uuid import uuid4

from . import projects

TAG = "mmc_card_take"
DETAILS_TAG = "mmc_take_details"
_TAKE_ID = re.compile(r"[0-9a-f]{32}\Z")
_MAX_TAG_BYTES = 3 * 1024 * 1024


def _card_id(value):
    return (isinstance(value, str) and 0 < len(value) <= 256
            and value == value.strip() and all(ord(char) >= 32 for char in value))


def _identity(project_id, card_id, card_number, take_id, card_ids=None):
    try:
        projects._id(project_id)
    except ValueError:
        return None
    if (not _card_id(card_id) or type(card_number) is not int or not 1 <= card_number <= 9999
            or not isinstance(take_id, str) or not _TAKE_ID.fullmatch(take_id)):
        return None
    identity = {"version": 1, "project_id": project_id, "card_id": card_id,
                "card_number": card_number, "take_id": take_id}
    if card_ids is not None:
        if (not isinstance(card_ids, list) or not 1 <= len(card_ids) <= 10000
                or card_ids[0] != card_id or not all(_card_id(value) for value in card_ids)
                or len(set(card_ids)) != len(card_ids)):
            return None
        if len(card_ids) > 1:
            identity["card_ids"] = card_ids
    return identity


def encode(project_id, card_id, card_number, *, take_id=None, card_ids=None):
    identity = _identity(project_id, card_id, card_number,
                         uuid4().hex if take_id is None else take_id, card_ids)
    return {TAG: identity} if identity else {}


def read(tags):
    raw = tags.get(TAG)
    if not isinstance(raw, str) or len(raw) > _MAX_TAG_BYTES:
        return None
    try:
        row = json.loads(raw)
        if not isinstance(row, dict) or type(row.get("version")) is not int or row["version"] != 1:
            return None
        return _identity(row.get("project_id"), row.get("card_id"), row.get("card_number"),
                         row.get("take_id"), row.get("card_ids"))
    except (ValueError, RecursionError):
        return None


def receipt(tags):
    identity = tags.get(TAG)
    if not identity:
        return {}
    return {"take_id": identity["take_id"], "generated_card_number": identity["card_number"]}


def readable_prompt(payload, compiled, family):
    """Apply the same final text normalization as the actual segment encoder."""
    if compiled is None or payload.get("clip"):
        return ""
    override = payload.get("prompt_override")
    if not override:
        return getattr(compiled, "prompt", "")
    if family == "h3":
        from .families.h3.contextir import normalize_model_prompt
        return normalize_model_prompt(override, bfs=getattr(compiled, "aligned_guide", None) is not None)
    if family == "ltx25":
        from .prompt_text import terminal_period
        return terminal_period(override)
    return ""


def _details(row):
    result = {}
    created = row.get("created_at_ms")
    if type(created) is int and 0 < created <= 8_640_000_000_000_000:
        result["created_at_ms"] = created
    for key in ("generation_ms", "whole_render_ms"):
        value = row.get(key)
        if type(value) in (float, int) and 0 < value <= 86_400_000_000 and math.isfinite(value):
            result[key] = value
    prompt = row.get("model_prompt")
    if isinstance(prompt, str) and prompt.strip() and len(prompt) <= 128_000:
        result["model_prompt"] = prompt
    return result


def take_details(prompt=None, timings=None):
    row = {"created_at_ms": time_ns() // 1_000_000, **(timings or {}), "model_prompt": prompt}
    return _details(row)


def read_details(tags):
    raw = tags.get(DETAILS_TAG)
    if not isinstance(raw, str) or len(raw) > 800_000:
        return {}
    try:
        row = json.loads(raw)
        return _details(row) if isinstance(row, dict) else {}
    except (ValueError, RecursionError):
        return {}


def submitted_passes(hidden):
    """Use the queued authored order, before the render compacts held cards."""
    from . import compile as compiler, project_last_video

    graph = getattr(hidden, "prompt", None)
    if not isinstance(graph, dict):
        return None
    try:
        node_id = hidden.unique_id
        if dynamic := getattr(hidden, "dynprompt", None):
            node_id = dynamic.get_real_node_id(node_id)
        node = graph.get(node_id) or graph.get(str(node_id)) or {}
        widget = project_last_video._WIDGETS.get(node.get("class_type"))
        if not widget:
            return None
        data = json.loads(node["inputs"][widget])
        project = projects._id(data.get("project_id"))
        segments = data["segments"]
        if not isinstance(segments, list):
            return None
        passes = {start + 1: [card.get("card_id") for card in segments[start:end]]
                  for start, end in compiler.timeline_runs(data, segments)}
        return project, passes
    except (AttributeError, KeyError, TypeError, ValueError):
        return None


def for_pass(submission, number):
    if submission is not None:
        project, passes = submission
        if cards := passes.get(number):
            return encode(project, cards[0], number, card_ids=cards)
    return {}

