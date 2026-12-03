"""Index completed takes by project and persistent card identity, independently of adoption."""

import hashlib
import json
import logging
from time import time_ns

from . import outputs, projects, project_last_video
from .card_take_legacy import recovered, whole_by_take_id

_LOG = logging.getLogger(__name__)
_DIRECTORY = "take_history"


def _target(folder, card):
    if not isinstance(card, str) or not card or len(card) > 256:
        raise ValueError("Invalid card identity.")
    return projects._child(folder, _DIRECTORY, hashlib.sha256(card.encode()).hexdigest() + ".json")


def _read(path, default):
    try:
        return projects._read(path)
    except FileNotFoundError:
        return default


def _put(folder, card, take):
    target = _target(folder, card)
    rows = _read(target, [])
    identifier = take.get("take_id")
    for row in rows:
        saved = row["take"]
        if (identifier and saved.get("take_id") == identifier
                or not identifier and not saved.get("take_id") and saved["filename"] == take["filename"]):
            merged = {**saved, **take}
            if merged == saved:
                return
            row["take"] = merged
            break
    else:
        rows.insert(0, {"take": take, "recorded": time_ns()})
    target.parent.mkdir(exist_ok=True)
    projects._write(target, rows)


def _takes(snapshot):
    data = snapshot.get("timeline") if isinstance(snapshot, dict) else None
    cards = data.get("segments", []) if isinstance(data, dict) else []
    return {card["card_id"]: card["take"] for card in cards
            if isinstance(card, dict) and isinstance(card.get("card_id"), str) and card["card_id"]
            and isinstance(card.get("take"), dict) and isinstance(card["take"].get("filename"), str)}


def remember_changes(folder, before, after):
    old, new = _takes(before), _takes(after)
    for card in old.keys() | new.keys():
        if old.get(card) == new.get(card):
            continue
        if card in old:
            _put(folder, card, old[card])


def record_output(hidden, reports, whole=None, *, prompt_id=None, whole_render_ms=None):
    """This runs after mux success; an isolated prompt never owns an ordinary result."""
    try:
        graph = getattr(hidden, "prompt", None)
        if not graph:
            return
        node_id = hidden.unique_id
        if getattr(hidden, "dynprompt", None):
            node_id = hidden.dynprompt.get_real_node_id(node_id)
        node = graph.get(str(node_id)) or graph.get(node_id) or {}
        raw = (node.get("inputs") or {}).get(project_last_video._WIDGETS.get(node.get("class_type")))
        if not raw:
            return
        data = json.loads(raw)
        if not data.get("project_id") or data.get("seed_hunter_action"):
            return
        binding = project_last_video._submitted(hidden, consume=False)
        if not binding:
            return
        store, project = binding
        from . import compile as compiler
        cards = data.get("segments", [])
        groups = {start + 1: [card.get("card_id") for card in cards[start:end]]
                  for start, end in compiler.timeline_runs(data, cards)}
        with projects._LOCK:
            folder = store.path_for_id(project)
            for report in reports:
                number = report["segment"]
                if not 1 <= number <= len(cards) or not cards[number - 1].get("card_id"):
                    continue
                _put(folder, cards[number - 1]["card_id"], {
                    **{k: v for k, v in report.items() if k not in ("segment", "filename", "subfolder", "type", "continuity_output")},
                    "history_card_ids": groups.get(number), "filename": _reference(report),
                    **({"render_prompt_id": prompt_id} if prompt_id else {})})
            if prompt_id and type(whole_render_ms) in (float, int) and 0 < whole_render_ms < 86_400_000_000:
                for card_ids in groups.values():
                    if not card_ids or not card_ids[0]:
                        continue
                    target = _target(folder, card_ids[0])
                    rows = _read(target, [])
                    matching = [row["take"] for row in rows if row["take"].get("render_prompt_id") == prompt_id]
                    if matching:
                        for take in matching:
                            take["whole_render_ms"] = whole_render_ms
                        projects._write(target, rows)
            if whole:
                target = projects._child(folder, _DIRECTORY, "last-whole.json")
                target.parent.mkdir(exist_ok=True)
                latest = {"filename": _reference(whole)}
                if identifier := whole.get("take_id"):
                    latest["take_id"] = identifier
                projects._write(target, latest)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        _LOG.warning("Could not index the saved card or whole video.", exc_info=True)


def _reference(saved):
    path = "/".join(filter(None, (saved.get("subfolder"), saved["filename"])))
    return path + (outputs.MANAGED_SUFFIX if saved.get("continuity_output") else " [output]")


def _resolve(store, project, ref):
    if not isinstance(ref, str):
        return None
    for suffix in (outputs.MANAGED_SUFFIX, " [output]"):
        if ref.endswith(suffix):
            path = outputs.valid_relative(ref[:-len(suffix)])
            if not path or not path.lower().endswith(".mp4"):
                return None
            if path.startswith("project-video/") and not path.startswith("project-video/" + project + "/"):
                return None
            disk = outputs.locate(path, managed=suffix == outputs.MANAGED_SUFFIX, project_store=store)
            if not disk and suffix == " [output]":
                from .card_take_legacy import migrated_take
                return migrated_take(store, project, path)
            if disk and (location := outputs.relative(disk, project_store=store)):
                if location[0].startswith("project-video/") and not location[0].startswith("project-video/" + project + "/"):
                    return None
                return location[0] + (outputs.MANAGED_SUFFIX if location[1] else " [output]")
    return None


def _existing_metadata(store, ref):
    """Check a reachable, already-indexed file without scanning its directory."""
    from .whole_preview import _read_candidate

    managed = ref.endswith(outputs.MANAGED_SUFFIX)
    suffix = outputs.MANAGED_SUFFIX if managed else outputs.LEGACY_SUFFIX
    disk = outputs.locate(ref.removesuffix(suffix), managed=managed, project_store=store)
    if disk:
        return _read_candidate(disk) or {}
    return {}


def card_history(store, project, card):
    with projects._LOCK:
        folder = store.path_for_id(project)
        rows = list(_read(_target(folder, card), []))
        # Saved versions and the last good manifest are identity evidence for pre-index projects.
        current, _ = store._load_record(folder, project)
        versions = store._versions(projects._child(folder, "recovery", "versions"), project)
        previous = _read(projects._child(folder, "recovery", projects._PREVIOUS), {})
        records = [current, *(v for _, v in versions.values())]
        if previous.get("id") == project and previous.get("owner") == store.owner:
            records.append(previous)
        for record in records:
            take = _takes(record.get("snapshot")).get(card)
            if take:
                rows.append({"take": take, "recorded": 0})
    identities = {}
    discovered = recovered(store, project, card=card, identities=identities)
    by_id = {}
    for take in discovered:
        if identifier := take.get("take_id"):
            by_id.setdefault(identifier, take)
    rows.extend({"take": take} for take in discovered)
    result, names, seen_ids, checked = {}, {}, {}, {}
    for row in rows:
        take = row["take"]
        raw = take.get("filename")
        if not isinstance(raw, str):
            continue
        if raw not in names:
            names[raw] = _resolve(store, project, raw)
        name = names[raw]
        identifier = take.get("take_id")
        if name and name not in identities:
            checked[name] = _existing_metadata(store, name)
            identities[name] = checked[name].get("card_take")
        identity = identities.get(name)
        if identifier and (not identity or identity["take_id"] != identifier or identity["card_id"] != card):
            # The old filename may have been reused by a different card. Only
            # recover the same take ID from the originating project's shelves.
            replacement = by_id.get(identifier)
            if replacement is None:
                continue
            name = replacement["filename"]
            take = {**replacement, **take}
            identity = identities[name]
        if identity:
            # A fork's saved take can keep its exact project-owned reference.
            # A record without an ID must not lend its settings to a newly
            # tagged file merely because its filename was reused.
            if not identifier or identity["card_id"] != card:
                continue
            take = {**take, "generated_card_number": identity["card_number"],
                    "history_card_ids": identity.get("card_ids") or [card]}
        if not name:
            continue
        if name not in checked:
            checked[name] = _existing_metadata(store, name)
        take = {**checked[name].get("take_details", {}), **take, "filename": name}
        take.pop("render_prompt_id", None)
        if identifier in seen_ids:
            first_name = seen_ids[identifier]
            result[first_name] = {**take, **result[first_name]}
        elif name in result:
            result[name] = {**take, **result[name]}
        else:
            result[name] = take
            if identifier:
                seen_ids[identifier] = name
    return list(result.values())


def last_whole(store, project):
    with projects._LOCK:
        folder = store.path_for_id(project)
        latest = _read(projects._child(folder, _DIRECTORY, "last-whole.json"), None)
        older = [] if latest else list(project_last_video._entries(store, project, True))
    if latest:
        path = _resolve(store, project, latest.get("filename"))
        if identifier := latest.get("take_id"):
            identity = _existing_metadata(store, path).get("card_take", {}) if path else {}
            if identity.get("take_id") == identifier and identity.get("project_id") == project:
                return path
            return whole_by_take_id(folder, project, identifier)
        return path
    # Old completions also include partial renders. Accept only a submitted project whose
    # entire strip really contributed, never a newer file chosen by directory timestamp.
    if ref := recovered(store, project):
        return ref
    from . import whole_preview, compile as compiler
    for row in older:
        if row.get("kind") != "video" or row.get("project") != project:
            continue
        disk = outputs.locate(row["path"], managed=row.get("managed") is True,
                              old_version=row.get("version"), project_store=store)
        if not disk:
            continue
        info = whole_preview._read_candidate(disk) or {}
        data = info.get("data") or {}
        if data.get("project_id") != project or not data.get("segments") or data.get("selected_render") is True:
            continue
        try:
            strip = compiler.as_piece(data)
            if len(compiler.timeline_segments(compiler.rendered_piece(strip))) != len(compiler.timeline_segments(strip)):
                continue
        except (ValueError, TypeError, KeyError):
            continue
        if info.get("whole_parts") and (where := outputs.relative(disk, project_store=store)):
            return where[0] + (outputs.MANAGED_SUFFIX if where[1] else " [output]")
    return None
