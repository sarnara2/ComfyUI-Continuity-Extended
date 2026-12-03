"""The cast library, read without a browser: who is kept, and one of them walked into a piece.

The library is the frontend's (`web/creator/presets.js`): an index file with a
row per preset and a body file per row, both in ComfyUI's userdata, and a kept
member is a preset of scope `cast` whose body is them with their files named
rather than handled. On a node, *From the library* reads that body and
`presets.addSubjectToPiece` lands them: their files attach, handles are issued,
and the subject is written against those handles.

A render asked for by a script (`routes/render.py`) has no page to do that in,
so a prompt that says `@anna` there cited nobody. This module is the same
landing, in Python, onto the piece the route builds: `land` is
`addSubjectToPiece` with `pool: true`, the way the chat room casts — the files
go on the piece's shelf as `castref-N` or `ref-N` according to ownership,
separate from the script's own ledger (`pic-N`).

Pure: no ComfyUI, no disk. The route reads the two files and hands them in.
"""

from copy import deepcopy
import re

from . import compile as core
from .families.h3 import contextir, subjects

SCOPE = "cast"
LIST_SLOTS = ("from", "motion", "voice", "replaces")
VOICE_LIMIT = 3
SUBJECT_TAKES = ("person", "object", "scene", "style")
FILE_FIELDS = ("track", "trim", "crop", "description", "usage_rules", "enabled",
               "retention_mode", "replacement_origin", "replacement_annotation", "mods")
PANEL_FIELDS = ("cut", "rect", "points", "crop", "takes", "description", "usage_rules", "retention_mode")
# A name written after an `@`: no hyphen, which is what tells it from a file's
# handle (`subjects.HANDLE_RE`).
_NAME = re.compile(r"(?<![\w@])@([A-Za-z][A-Za-z0-9_]{0,31})(?![\w-])")
_TAG = re.compile(r"@([A-Za-z0-9_-]+)\b")


def roster(index):
    """The index file's kept members, newest first -> `[row]`.

    A row is the library's own (`id`, `name`, `facts`, `updated`). Shipped rows
    carry no body file and nobody ships a person, so they are left out.
    """
    rows = (index or {}).get("presets") if isinstance(index, dict) else None
    kept = [row for row in rows or []
            if isinstance(row, dict) and row.get("scope") == SCOPE and not row.get("builtin")
            and isinstance(row.get("id"), str) and str(row.get("name") or "").strip()]
    return sorted(kept, key=lambda row: row.get("updated") or 0, reverse=True)


def member(body):
    """A body file's member, or None where it holds nobody."""
    data = (body or {}).get("data") if isinstance(body, dict) else None
    stored = (data or {}).get("cast") if isinstance(data, dict) else None
    return stored if isinstance(stored, dict) else None


def cited(prompt, rows):
    """The kept members a prompt names, in the order it names them -> `[row]`.

    In any case, as `chat.validate` accepts a name in any case; the newest of
    two rows with one name, which is the one the library shows first.
    """
    by_name = {}
    for row in rows:
        by_name.setdefault(str(row["name"]).strip().lower(), row)
    out = []
    for word in _NAME.findall(prompt or ""):
        row = by_name.get(word.lower())
        if row is not None and row not in out:
            out.append(row)
    return out


def summary(row, stored=None):
    """One member as a listing says them: name, what they are, what is behind them."""
    facts = row.get("facts") if isinstance(row.get("facts"), dict) else {}
    stored = stored or {}
    wears = stored.get("wears") if isinstance(stored.get("wears"), dict) else {}
    return {
        "name": str(row["name"]).strip(),
        "takes": stored.get("takes") or facts.get("takes") or "person",
        "description": str(stored.get("description") or ""),
        "pictures": sum(1 for f in stored.get("files") or []
                        if isinstance(f, dict) and (f.get("kind") or "image") == "image"),
        "voice": any(isinstance(f, dict) and f.get("slot") == "voice"
                     for f in stored.get("files") or []),
        # The families they wear a LoRA on, which is where they are most themselves.
        "loras": sorted(family for family, entry in wears.items()
                        if isinstance(entry, dict) and entry.get("loras")),
    }


def _scope_kind(asset):
    return "audio" if asset.get("kind") == "audio" or asset.get("track") == "sound" \
        else asset.get("kind")


def _take_options(asset):
    return core.TAKES.get(_scope_kind(asset), ()) if asset.get("role") == "reference" else ()


def _slot_take(takes, slot, asset):
    wanted = {"from": takes, "motion": "motion", "voice": "voice", "replaces": "edit"}.get(slot)
    return wanted if wanted in _take_options(asset) else None


def _inherit_take(takes, slot, asset):
    """Narrow a file to what its slot says, unless it is narrowed already.
    `state.inheritTake`."""
    wanted = _slot_take(takes, slot, asset)
    if not wanted:
        return
    standing = asset.get("takes") if asset.get("takes") in _take_options(asset) else "full"
    if standing == "full":
        asset["takes"] = wanted


def _taken(piece):
    taken = set()
    for asset in piece.get("assets") or []:
        taken.add(asset.get("handle"))
        taken.update(panel.get("handle") for panel in asset.get("panels") or [])
    return taken


def _next(taken, prefix="ref"):
    n = 1
    while f"{prefix}-{n}" in taken:
        n += 1
    taken.add(f"{prefix}-{n}")
    return f"{prefix}-{n}"


def _plate(file, panel_prefix, taken):
    """A file the library holds as a cutout or a sheet, as the plate it is.
    `state.plateEntry` with the pool's prefixes."""
    panels, aliases = [], {}
    for source in file["panels"]:
        if not isinstance(source, dict) or not source.get("path"):
            continue
        panel = {"handle": _next(taken, panel_prefix), "filename": source["path"],
                 **{key: deepcopy(source[key]) for key in PANEL_FIELDS if key in source}}
        if source.get("source_handle"):
            aliases[source["source_handle"]] = len(panels)
        panels.append(panel)
    return panels, aliases


def _signature(asset):
    signature = {key: value for key, value in asset.items() if key != "handle"}
    signature["reference_owner"] = "cast" if asset.get("reference_owner") == "cast" else "project"
    signature["ref_size"] = asset.get("ref_size") or "max"
    if isinstance(asset.get("replacement_origin"), dict):
        signature["replacement_origin"] = {key: value for key, value in asset["replacement_origin"].items()
                                           if key != "handle"}
    if asset.get("panels"):
        signature["panels"] = [{key: value for key, value in row.items() if key != "handle"}
                               for row in asset["panels"]]
    return signature


def _file_entry(file, taken):
    slot = file.get("slot")
    owner = file.get("reference_owner")
    if owner not in ("cast", "project"):
        owner = "project" if slot in ("replaces", "usage") else "cast"
    prefix = "castref" if owner == "cast" else "ref"
    entry = {"handle": _next(taken, prefix), "kind": file.get("kind") or "image",
             "role": "reference", "filename": file["filename"], "reference_owner": owner,
             "ref_size": file.get("ref_size") or "max",
             **{key: deepcopy(file[key]) for key in FILE_FIELDS if key in file}}
    if file.get("takes") in _take_options(entry):
        entry["takes"] = file["takes"]
    panels, aliases = [], {}
    if file.get("panels"):
        panels, aliases = _plate(file, "castref" if owner == "cast" else "refpanel", taken)
        if panels:
            entry["panels"] = panels
    return entry, aliases


def _retag(text, names):
    parts, _ = contextir._quoted_parts(str(text))
    return "".join(part if literal else _TAG.sub(
        lambda match: f"@{names[match[1]]}" if match[1] in names else match[0], part)
        for part, literal in parts)


def _features(stored):
    """`state.subjectFeatures`: rows with something in them."""
    out = []
    for item in stored.get("features") or []:
        if isinstance(item, str):
            row = {"is": item.strip(), "instead": ""}
        elif isinstance(item, dict):
            row = {"is": str(item.get("is") or "").strip(),
                   "instead": str(item.get("instead") or "").strip()}
            if item.get("attr"):
                row["attr"] = str(item["attr"]).strip()
        else:
            continue
        if row["is"] or row.get("attr"):
            out.append(row)
    return out


def land(stored, piece, *, name=None):
    """Walk one kept member into `piece`, files and all -> their subject.

    `presets.addSubjectToPiece(stored, piece, {pool: true})`. A file the shelf
    already holds is used rather than attached twice, and a name the piece
    already has is kept apart (`anna_2`), as on the node.
    """
    assets = piece.setdefault("assets", [])
    cast = piece.setdefault("subjects", [])
    takes = stored.get("takes") if stored.get("takes") in SUBJECT_TAKES else "person"
    taken = _taken(piece)
    slots = {slot: [] for slot in LIST_SLOTS}
    notes, triggers = {}, {}
    renamed, pending_claims, created = {}, [], []
    for file in stored.get("files") or []:
        if not isinstance(file, dict) or not file.get("filename"):
            continue
        slot = file.get("slot")
        incoming, aliases = _file_entry(file, taken)
        _inherit_take(takes, slot, incoming)
        panels = incoming.get("panels") or []
        if incoming.get("takes") and len(panels) == 1 and not panels[0].get("takes"):
            panels[0]["takes"] = incoming["takes"]
        signature = _signature(incoming)
        asset = next((a for a in assets if _signature(a) == signature), None)
        if asset is None:
            asset = incoming
            assets.append(asset)
            created.append(asset)
        else:
            taken.difference_update([incoming["handle"], *(panel["handle"] for panel in panels)])
        if file.get("source_handle"):
            renamed[file["source_handle"]] = asset["handle"]
        for old, index in aliases.items():
            renamed[old] = asset["panels"][index]["handle"]
        pending_claims.append((file, asset["handle"]))

    for file, fallback in pending_claims:
        handle = renamed.get(file.get("claim_handle"), fallback)
        slot = file.get("slot")
        if slot in slots and handle not in slots[slot]:
            slots[slot].append(handle)
        if file.get("note"):
            notes[handle] = file["note"]
        if file.get("trigger"):
            triggers[handle] = file["trigger"]

    names = {str(s.get("handle") or "").lower() for s in cast if isinstance(s, dict)}
    base = str(name or stored.get("handle") or "subject")
    if not subjects.HANDLE_RE.match(base):
        base = "subject"
    name, n = base, 2
    while name.lower() in names:
        suffix = f"_{n}"
        name, n = f"{base[:32 - len(suffix)]}{suffix}", n + 1

    subject = {"handle": name, "takes": takes, "from": slots["from"]}
    if stored.get("handle"):
        renamed[stored["handle"]] = name
    if slots["motion"]:
        subject["motion"] = slots["motion"]
    if slots.get("voice"):
        voices = slots["voice"][:VOICE_LIMIT]
        subject["voice"] = voices[0] if len(voices) == 1 else voices
    if slots["replaces"]:
        subject["replaces"] = slots["replaces"]
    for key in ("description", "usage_rules", "replaces_what"):
        if stored.get(key):
            subject[key] = _retag(stored[key], renamed)
    features = _features(stored)
    if stored.get("replacement_reference_only"):
        subject["replacement_reference_only"] = True
    if stored.get("relationship") in subjects.MARKERS:
        subject["relationship"] = stored["relationship"]
    if notes:
        subject["notes"] = {handle: _retag(text, renamed) for handle, text in notes.items()}
    if triggers:
        subject["triggers"] = {handle: _retag(text, renamed) for handle, text in triggers.items()}
    for asset in created:
        for row in [asset, *(asset.get("panels") or [])]:
            for key in ("description", "usage_rules"):
                if row.get(key):
                    row[key] = _retag(row[key], renamed)
        origin = asset.get("replacement_origin")
        if isinstance(origin, dict):
            handle = renamed.get(origin.get("handle"))
            source = next((row for row in assets if row.get("kind") == "video"
                           and (row["handle"] == handle or row.get("filename") == origin.get("filename"))), None)
            if source:
                origin["handle"] = source["handle"]
            else:
                origin.pop("handle", None)
    # What they wear, by family, as the blob stores it; a member kept before
    # the rows existed carries a flat list, which `chat.cast_entries` and
    # `subjects.parse` both still read.
    if isinstance(stored.get("wears"), dict) and stored["wears"]:
        subject["wears"] = {str(family): dict(entry) for family, entry in stored["wears"].items()
                            if isinstance(entry, dict)}
    elif isinstance(stored.get("loras"), list) and stored["loras"]:
        subject["loras"] = list(stored["loras"])
    # `state.seedSubject`: the baseline rows in front, once.
    if not stored.get("seeded"):
        attributes = [key for key, _ in subjects.ATTRIBUTES.get(takes, subjects.ATTRIBUTES["person"])[1]]
        features = [{"attr": attr, "is": "", "instead": ""} for attr in attributes] + features
    if features:
        subject["features"] = features
    subject["seeded"] = True
    cast.append(subject)
    return subject
