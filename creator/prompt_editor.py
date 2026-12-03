"""Project-local conversation and prompt proposals. The timeline still owns applying them."""

import hashlib
import json
import math
from pathlib import Path
import re
import uuid

from . import agent_library, assets, projects
from .compile import AUDIO_TAKES as _AUDIO_ROLES, IMAGE_TAKES as _IMAGE_ROLES, TRACKS as _VIDEO_TRACKS, VIDEO_TAKES as _VIDEO_ROLES
from .families.h3 import contextir


FIELDS = {"global": ("prompt", "soundscape", "music"),
          "card_global": ("prompt", "soundscape", "music"),
          "card": ("prompt", "summary", "retention_analysis")}
MAX_ACTIONS = 8
MAX_ATTACHMENTS = 8
MAX_FIELDS = 600
MAX_TEXT = 40_000
MAX_CONTEXT = 900_000
MAX_TITLE = 80
RECENT_TURN_IDS = 200
MAX_ITEMS = 80
_CARD_ID = re.compile(r"[A-Za-z0-9_-]{1,120}\Z")
_CAST_HANDLE = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,31}\Z")
_BOOT = uuid.uuid4().hex
_LEGACY_HEADING = re.compile(r"^[ \t]*([a-z_]+)[ \t]*:[ \t]*(.*)$")
_INLINE_FIELDS = ("subject_definitions", "overall_soundscape", "non_diegetic_music")
_LEGACY_FIELDS = {*_INLINE_FIELDS, "summary", "retention_analysis", "detailed_description",
                  "integrated_multimodal_description"}
_CARD_SETTINGS = ("duration_s", "video_join", "audio_join", "seam_handoff", "storyboard")
_SEAM_HANDOFFS = ("frames", "latent", "levelled", "masked")
_STORYBOARD_CHOICES = ("inherit", "off", "previous")
_APPEND_TEXT = ("prompt", "summary", "retention_analysis")
_MEDIA_ACTIONS = ("register_reference", "register_cast", "register_voice")
_LORA_ACTIONS = ("set_lora", "remove_lora")
_REVIEW_LOCALES = ("ko", "ja", "zh", "zh-cn", "zh-tw")


def fail(message, code="prompt_editor_invalid", status=400):
    raise projects.ProjectError(message, code, status)


def obj(value):
    return value if isinstance(value, dict) else {}


def rows(value):
    return value if isinstance(value, list) else []


def string(value):
    return value if isinstance(value, str) else ""


def _json_size(value):
    try:
        return len(json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (ValueError, TypeError, RecursionError):
        fail("The prompt editor data is invalid.")


def _title(value, fallback):
    value = " ".join(string(value).split())[:MAX_TITLE]
    return value or fallback


def _address(row):
    row = obj(row)
    scope, field, card_id = row.get("scope"), row.get("field"), row.get("card_id")
    if not isinstance(scope, str) or field not in FIELDS.get(scope, ()):
        fail("A proposed prompt field is not supported.")
    if scope == "global":
        if card_id is not None:
            fail("A global field cannot name a card.")
    elif not isinstance(card_id, str) or not _CARD_ID.fullmatch(card_id):
        fail("A proposed card ID is invalid.")
    return scope, card_id, field


def _target(scope, card_id, field):
    return {"scope": scope, "field": field, **({"card_id": card_id} if card_id is not None else {})}


def _fields(context):
    result = {}
    fields = rows(obj(context).get("fields"))
    if len(fields) > MAX_FIELDS:
        fail("Too many prompt fields were selected. Choose fewer cards.")
    for row in fields:
        key = _address(row)
        if key in result or not isinstance(row.get("text"), str) or len(row["text"]) > MAX_TEXT:
            fail("The prompt editor field context is invalid.")
        result[key] = row
    return result


def _context(value, project_id):
    if (not isinstance(value, dict) or value.get("project_id") != project_id
            or type(value.get("revision")) is not int or value["revision"] < 1
            or _json_size(value) > MAX_CONTEXT):
        fail("The prompt editor project context is invalid.")
    _fields(value)
    return value


def _review(row, text, context, *, required):
    review = row.get("review_text")
    if review is not None and (not isinstance(review, str) or len(review) > MAX_TEXT):
        fail("The localized review text is invalid.")
    if required and string(context.get("review_locale")).lower() in _REVIEW_LOCALES and text.strip() and not string(review).strip():
        fail("The model did not provide the localized review for the proposed prompt.")
    return {"review_text": review} if string(review).strip() else {}


def _edits(value, context, *, allow_empty=False, review_required=False):
    if not isinstance(value, list) or (not value and not allow_empty) or len(value) > MAX_FIELDS:
        fail("Choose between 1 and 60 prompt fields to edit.")
    available = _fields(context)
    result, seen = [], set()
    locked = {row.get("id") for row in rows(context.get("cards")) if isinstance(row, dict)
              and isinstance(row.get("id"), str) and row.get("locked") is True}
    for row in value:
        key = _address(row)
        if key in seen or key not in available or key[1] in locked:
            fail("A proposed field is locked, repeated, or outside the selected scope.")
        text = row.get("text")
        if not isinstance(text, str) or len(text) > MAX_TEXT:
            fail("A proposed prompt is too long or invalid.")
        seen.add(key)
        result.append({**_target(*key), "text": text if text.strip() else "",
                       **_review(row, text, context, required=review_required)})
    if _json_size(result) > MAX_CONTEXT:
        fail("The proposed changes are too large. Choose fewer cards.")
    return result


def _action_duration(value):
    if type(value) not in (int, float) or not 0.1 <= value <= 120:
        fail("A proposed card duration is invalid.")
    return value


def _media_action(row, attachments, cast_handles):
    action_type = row["type"]
    identifier = row.get("attachment_id")
    file = attachments.get(identifier) if isinstance(identifier, str) else None
    if file is None:
        fail("Choose an attachment uploaded to this project.")
    action = {"type": action_type, "attachment_id": identifier}
    kind = file["kind"]
    if action_type == "register_reference":
        if row.keys() - {"type", "attachment_id", "role", "audio_track", "description"}:
            fail("A proposed attachment action contains an unsupported field.")
        track = row.get("audio_track")
        if track is not None:
            if kind != "video" or track not in _VIDEO_TRACKS:
                fail("A proposed video reference track is invalid.")
            action["audio_track"] = track
        role = row.get("role")
        roles = _AUDIO_ROLES if kind == "audio" or track == "sound" else _VIDEO_ROLES if kind == "video" else _IMAGE_ROLES
        if role is not None:
            if role not in roles:
                fail("The proposed reference role does not match the attachment.")
            action["role"] = role
    elif action_type == "register_cast":
        if row.keys() - {"type", "attachment_id", "name", "cast_handle", "description"} or kind != "image":
            fail("Choose an image attachment for a new cast member.")
        name = row.get("name")
        if not isinstance(name, str) or not name.strip() or len(name) > 80:
            fail("Enter a cast member name of 1 to 80 characters.")
        action.update(name=name.strip(), cast_handle=row["cast_handle"])
    else:
        handle = row.get("cast_handle")
        if (row.keys() - {"type", "attachment_id", "cast_handle"} or kind not in ("audio", "video")
                or not isinstance(handle, str) or handle not in cast_handles):
            fail("Choose an audio or video attachment and an existing or newly proposed cast member.")
        action["cast_handle"] = handle
    if row.get("description") is not None:
        description = row["description"]
        if not isinstance(description, str) or len(description) > MAX_TEXT:
            fail("A proposed attachment description is invalid.")
        if description.strip():
            action["description"] = description.strip()
    return action


def _actions(value, context, *, receipt=False, review_required=False):
    if not isinstance(value, list) or len(value) > MAX_ACTIONS:
        fail("Too many card actions or an invalid card action list.")
    if not value:
        return []
    cards = rows(context.get("cards"))
    card_ids = [obj(card).get("id") for card in cards]
    if any(not isinstance(card_id, str) or not _CARD_ID.fullmatch(card_id) for card_id in card_ids):
        fail("The timeline card context is invalid.")
    if len(set(card_ids)) != len(card_ids):
        fail("The timeline card context is invalid.")
    positions = {card_id: index for index, card_id in enumerate(card_ids)}
    attachments = {row["id"]: row for row in rows(context.get("attachments"))}
    cast_handles = {string(obj(row).get("handle")).lstrip("@") for row in rows(context.get("subjects"))}
    for row in map(obj, value):
        if row.get("type") == "register_cast":
            handle = row.get("cast_handle")
            if not isinstance(handle, str) or not _CAST_HANDLE.fullmatch(handle) or handle in cast_handles:
                fail("The proposed cast tag is invalid or already in use.")
            cast_handles.add(handle)
    result, configured, loras = [], set(), set()
    appended = False
    for row in value:
        row = obj(row)
        kind = row.get("type")
        if kind == "append_card":
            keys = {"type", "after_card_id", "duration_s", "inherit_seam", "inherit_references", "review_text", *_APPEND_TEXT}
            if receipt:
                keys.add("card_id")
            if appended or row.keys() - keys or "after_card_id" not in row:
                fail("Only one new card can be proposed at a time.")
            after = row["after_card_id"]
            if after != (card_ids[-1] if card_ids else None):
                fail("A new card must be added after the last card on the timeline.")
            inherit = row.get("inherit_seam", False)
            inherit_references = row.get("inherit_references", False)
            if (type(inherit) is not bool or type(inherit_references) is not bool
                    or ((inherit or inherit_references) and after is None)):
                fail("There is no previous card to inherit settings from.")
            if receipt:
                card_id = row.get("card_id")
                if not isinstance(card_id, str) or card_id in positions:
                    fail("A proposed card ID is invalid.")
                projects._id(card_id)
            else:
                card_id = str(uuid.uuid4())
            action = {"type": kind, "after_card_id": after, "card_id": card_id, "inherit_seam": inherit}
            if inherit_references:
                action["inherit_references"] = True
            for key in _APPEND_TEXT:
                text = row.get(key, "")
                if not isinstance(text, str) or len(text) > MAX_TEXT:
                    fail("A proposed prompt is too long or invalid.")
                action[key] = text if text.strip() else ""
            action.update(_review(row, "\n".join(action[key] for key in _APPEND_TEXT), context, required=review_required))
            if row.get("duration_s") is not None:
                action["duration_s"] = _action_duration(row["duration_s"])
            appended = True
        elif kind == "bridge_clips":
            keys = {"type", "left_card_id", "right_card_id", "duration_s"}
            if receipt:
                keys.add("card_id")
            left, right = row.get("left_card_id"), row.get("right_card_id")
            if (len(value) != 1 or appended or row.keys() - keys
                    or not isinstance(left, str) or not isinstance(right, str)
                    or left not in positions or right not in positions or positions[left] >= positions[right]
                    or not any(obj(pair).get("left_card_id") == left and obj(pair).get("right_card_id") == right
                               for pair in rows(context.get("motion_bridges")))):
                fail("Choose an available connection into an imported clip.")
            card_id = row.get("card_id") if receipt else str(uuid.uuid4())
            if not isinstance(card_id, str) or card_id in positions:
                fail("A proposed card ID is invalid.")
            projects._id(card_id)
            action = {"type": kind, "card_id": card_id, "left_card_id": left, "right_card_id": right}
            if row.get("duration_s") is not None:
                action["duration_s"] = _action_duration(row["duration_s"])
            appended = True
        elif kind == "configure_card":
            if row.keys() - {"type", "card_id", *_CARD_SETTINGS}:
                fail("A proposed card setting is not supported.")
            card_id = row.get("card_id")
            if (not isinstance(card_id, str) or card_id not in positions or card_id in configured
                    or cards[positions[card_id]].get("locked") is True):
                fail("A proposed card is locked, missing, or repeated.")
            action = {"type": kind, "card_id": card_id}
            for key in _CARD_SETTINGS:
                choice = row.get(key)
                if choice is None:
                    continue
                if key == "duration_s":
                    choice = _action_duration(choice)
                elif ((key in ("video_join", "audio_join") and type(choice) is not bool)
                      or (key == "seam_handoff" and choice not in _SEAM_HANDOFFS)
                      or (key == "storyboard" and choice not in _STORYBOARD_CHOICES)):
                    fail("A proposed card setting is invalid.")
                action[key] = choice
            if len(action) == 2:
                fail("Choose at least one setting to change on this card.")
            if positions[card_id] == 0 and any(action.get(key) not in (None, False, "inherit", "off")
                                               for key in _CARD_SETTINGS[1:]):
                fail("The first card has no previous card to connect to.")
            configured.add(card_id)
        elif kind in _MEDIA_ACTIONS:
            action = _media_action(row, attachments, cast_handles)
            if action in result:
                fail("The same attachment action was proposed more than once.")
        elif kind in _LORA_ACTIONS:
            action = _lora_action(row, context, positions, cards)
            key = tuple(action.get(field) for field in ("scope", "card_id", "cast_handle", "name"))
            if key in loras:
                fail("The same LoRA action was proposed more than once.")
            loras.add(key)
        else:
            fail("A proposed card action is not supported.")
        result.append(action)
    if _json_size(result) > MAX_CONTEXT:
        fail("The proposed changes are too large. Choose fewer cards.")
    return result


def _lora_action(row, context, positions, cards):
    if row.keys() - {"type", "scope", "card_id", "cast_handle", "name", "strength", "enabled"}:
        fail("A proposed LoRA action is invalid.")
    library = obj(context.get("library_actions"))
    scope, card_id, cast_handle = (row.get(key) for key in ("scope", "card_id", "cast_handle"))
    name, strength, enabled = (row.get(key) for key in ("name", "strength", "enabled"))
    remove = row["type"] == "remove_lora"
    if library.get("allow_remove" if remove else "allow_lora") is not True:
        fail("Request a LoRA change before proposing it.")
    if not isinstance(name, str) or not name or len(name) > 520:
        fail("A proposed LoRA action is invalid.")
    if scope == "card":
        if (not isinstance(card_id, str) or card_id not in positions or cast_handle is not None
                or cards[positions[card_id]].get("locked") is True):
            fail("A proposed card is locked, missing, or repeated.")
    elif scope == "cast":
        if (card_id is not None or not isinstance(cast_handle, str)
                or not any(obj(member).get("handle") == cast_handle for member in rows(context.get("subjects")))):
            fail("The selected cast member no longer exists.")
    elif scope != "global" or card_id is not None or cast_handle is not None:
        fail("A proposed LoRA action is invalid.")
    existing = next((rows(obj(stack).get("items")) for stack in rows(context.get("lora_stacks"))
                     if (obj(stack).get("scope"), obj(stack).get("card_id"), obj(stack).get("cast_handle"))
                     == (scope, card_id, cast_handle)), [])
    present = any(obj(entry).get("name") == name for entry in existing)
    if (remove and not present) or (not remove and name not in rows(library.get("loras")) and not present):
        fail("Choose a matching LoRA from the local library.")
    if ((strength is not None and not agent_library.valid_strength(strength))
            or (enabled is not None and type(enabled) is not bool)
            or (remove and (strength is not None or enabled is not None))):
        fail("A proposed LoRA action is invalid.")
    action = {"type": row["type"], "scope": scope, "name": name}
    if card_id is not None:
        action["card_id"] = card_id
    if cast_handle is not None:
        action["cast_handle"] = cast_handle
    if strength is not None:
        action["strength"] = strength
    if enabled is not None:
        action["enabled"] = enabled
    return action


def _style_edits(actions, context):
    library = obj(context.get("library_actions"))
    fields = _fields(context)
    result = []
    for row in actions:
        if obj(row).get("type") != "set_style":
            continue
        if library.get("allow_style") is not True:
            fail("Request a style change before proposing it.")
        if row.keys() - {"type", "scope", "card_id", "style_id", "review_text"}:
            fail("A proposed style action is invalid.")
        style_id = row.get("style_id")
        if not isinstance(style_id, str) or style_id not in rows(library.get("styles")):
            fail("Choose a matching style from the local library.")
        edit = {"scope": row.get("scope"), "card_id": row.get("card_id"), "field": "prompt"}
        target = fields.get(_address(edit))
        phrase = agent_library.styles().get(style_id)
        if not phrase or target is None:
            fail("A proposed style action is invalid.")
        result.append({**edit, "text": agent_library.style_text(target["text"], phrase),
                       "review_text": row.get("review_text")})
    return result


def _legacy_card_prompt(prompt):
    # The authored field is split the same way as in the timeline editor.
    # Use the compiler's protected-line reader for dialogue and technique text.
    parts, sections, lines = [], {}, []
    current = None

    def flush():
        value = "\n".join(lines).strip()
        if current is None:
            if value:
                parts.append(value)
        else:
            sections[current] = "\n\n".join(filter(None, (sections.get(current), value)))
        lines.clear()

    for line, literal in contextir._protocol_lines(prompt):
        line = line.rstrip("\r\n")
        match = _LEGACY_HEADING.match(line) if not literal else None
        if match and match[1] in _LEGACY_FIELDS:
            flush()
            current = match[1]
            lines.append(match[2])
        else:
            lines.append(line)
    if current is None:
        return prompt, {}
    flush()
    parts.extend(sections.get(key) for key in ("detailed_description", "integrated_multimodal_description"))
    parts.extend(f"{key}:\n{sections[key]}" for key in _INLINE_FIELDS if sections.get(key))
    return "\n\n".join(filter(None, parts)), sections


def _saved_field(timeline, scope, card_id, field):
    if scope == "global":
        original = obj(obj(timeline.get("refined")).get("replaced"))
        return string(original.get(field, timeline.get(field)))
    card = next((row for row in rows(timeline.get("segments")) if obj(row).get("card_id") == card_id), {})
    if scope == "card_global":
        return string(obj(card.get("global_overrides")).get(field))
    raw = string(card.get("prompt"))
    description, sections = _legacy_card_prompt(raw) if ":" in raw else (raw, {})
    if field == "prompt":
        return description if description.strip() else ""
    legacy = sections.get(field, "")
    if field == "retention_analysis" and isinstance(card.get("retention_blocks"), list):
        texts = [text for block in card["retention_blocks"] if obj(block).get("type") == "text"
                 and (text := string(block.get("text"))).strip()]
        if legacy and all(item.strip() != legacy.strip() for item in texts):
            texts.insert(0, legacy)
        text = "\n\n".join(texts)
        return text if text.strip() else ""
    written = string(obj(card.get("prompt_sections")).get(field))
    return written if written == legacy else "\n\n".join(filter(None, (written, legacy)))


def _saved_refinement(timeline, scope, card_id, field):
    if scope == "global":
        return string(timeline.get(field))
    card = next((row for row in rows(timeline.get("segments")) if obj(row).get("card_id") == card_id), {})
    if scope == "card_global":
        return string(obj(obj(obj(card.get("global_overrides")).get("refined")).get(field)).get("text"))
    refined = obj(card.get("refined"))
    return string(refined.get("body") if field == "prompt" else obj(refined.get("sections")).get(field))


def _saved_media_action(timeline, action, context):
    attachment = next((row for row in context["attachments"] if row["id"] == action["attachment_id"]), None)
    if attachment is None:
        return False
    saved_assets = rows(timeline.get("assets"))
    segments = rows(timeline.get("segments"))
    if action["type"] != "register_reference" and len(segments) == 1 and obj(segments[0]).get("kind") != "clip":
        saved_assets = [*saved_assets, *rows(obj(segments[0]).get("assets"))]
    assets = [row for row in saved_assets if isinstance(row, dict)
              and row.get("filename") == attachment["path"] and row.get("kind") == attachment["kind"]
              and row.get("role") == "reference"]
    if action["type"] == "register_reference":
        return any(row.get("reference_owner", "project") == "project"
                   and row.get("takes", "full") == action.get("role", "full")
                   and row.get("track", "picture") == action.get("audio_track", "picture")
                   and (not action.get("description") or row.get("description") == action["description"])
                   for row in assets)
    member = next((row for row in rows(timeline.get("subjects")) if isinstance(row, dict)
                   and row.get("handle") == action["cast_handle"]), None)
    if member is None:
        return False
    assets = [row for row in assets if row.get("reference_owner") == "cast"]
    if action["type"] == "register_cast":
        return (member.get("description") == action.get("description", action["name"])
                and any(row.get("handle") in rows(member.get("from")) for row in assets))
    voice = member.get("voice")
    voices = [voice] if isinstance(voice, str) else rows(voice)
    return any(row.get("handle") in voices and row.get("takes") == "voice"
               and (row["kind"] != "video" or row.get("track") == "sound")
               for row in assets)


def _reference_binding(row):
    return [row.get(key) for key in ("filename", "kind", "role", "takes", "track", "crop", "trim")]


def _promoted_prompt(text, timeline, context):
    """A first card's cast files can move into the shared pool when a card is appended."""
    originals = obj(context.get("previous_reference_bindings"))
    if not originals:
        return text
    pool = [row for row in rows(timeline.get("assets")) if isinstance(row, dict)]
    first = obj(timeline["segments"][0])
    local_handles = {obj(row).get("handle") for row in rows(first.get("assets"))}
    renamed = {}
    for handle, binding in originals.items():
        if handle in local_handles:
            continue
        matches = [row.get("handle") for row in pool if _reference_binding(row) == binding]
        if len(matches) == 1 and isinstance(matches[0], str) and matches[0] != handle:
            renamed[handle] = matches[0]
    if not renamed:
        return text
    handles = "|".join(re.escape(handle) for handle in renamed)
    citation = re.compile(r"(?:(?<![A-Za-z0-9_@])|(?<=\(S))@(" + handles + r")(?![A-Za-z0-9_-])")
    parts = re.split(r"(<d>[\s\S]*?</d>)", text)
    return "".join(part if i % 2 else citation.sub(lambda match: "@" + renamed[match[1]], part)
                   for i, part in enumerate(parts))


def _saved_action(timeline, action, context):
    """Verify a selected action against the project's serialized card data."""
    if action["type"] in _MEDIA_ACTIONS:
        return _saved_media_action(timeline, action, context)
    if action["type"] in _LORA_ACTIONS:
        stack = agent_library.stored_stack(timeline, action["scope"], action.get("card_id"),
                                           action.get("cast_handle"), context.get("family"))
        if stack is None:
            return False
        entry = next((row for row in stack if obj(row).get("name") == action["name"]), None)
        if action["type"] == "remove_lora":
            return entry is None
        if entry is None:
            return False
        strength = entry.get("strength", 1)
        if "strength" in action and (not agent_library.valid_strength(strength)
                                     or not math.isclose(strength, action["strength"], abs_tol=0.0051)):
            return False
        return "enabled" not in action or entry.get("enabled", True) is action["enabled"]
    segments = rows(timeline.get("segments"))
    index = next((i for i, card in enumerate(segments) if obj(card).get("card_id") == action["card_id"]), None)
    if index is None:
        return False
    card = segments[index]
    if card.get("kind") == "clip":
        return False
    if "duration_s" in action:
        actual = card.get("duration_s")
        if (type(actual) not in (int, float) or not 0.1 <= actual <= 120
                or not math.isclose(actual, action["duration_s"], rel_tol=0, abs_tol=0.02)):
            return False
    if action["type"] == "bridge_clips":
        pin = obj(card.get("seam_pin"))
        return (index > 0 and index + 1 < len(segments)
                and obj(segments[index + 1]).get("card_id") == action["right_card_id"]
                and obj(segments[index + 1]).get("kind") == "clip"
                and any(obj(row).get("card_id") == action["left_card_id"] for row in segments[:index])
                and pin.get("mode") == "bridge"
                and all(obj(pin.get(side)).get("card_id") == action[f"{side}_card_id"]
                        and re.fullmatch(r"[0-9a-f]{64}", string(obj(pin.get(side)).get("sha256")))
                        for side in ("left", "right")))
    if action["type"] == "append_card":
        previous = obj(segments[index - 1]) if index else {}
        if index != len(segments) - 1 or previous.get("card_id") != action["after_card_id"]:
            return False
        if action.get("inherit_references"):
            donor_assets = [row for row in rows(previous.get("assets")) if obj(row).get("role") == "reference"]
            if rows(card.get("assets")) != donor_assets or rows(card.get("screens")) != rows(previous.get("screens")):
                return False
        for key in _APPEND_TEXT:
            saved = string(card.get(key) if key == "prompt" else obj(card.get("prompt_sections")).get(key)).strip()
            proposed = action[key].strip()
            if saved != proposed and (index != 1 or saved != _promoted_prompt(proposed, timeline, context)):
                return False
        donor = previous if action["inherit_seam"] else {}
        return all((card.get(key) is True) == (donor.get(key) is True) for key in ("continue", "continue_audio"))
    if any(key in action and action[key] != (card.get(saved) is True)
           for key, saved in (("video_join", "continue"), ("audio_join", "continue_audio"))):
        return False
    if "seam_handoff" in action:
        handoff = obj(card.get("seam_preferences")).get("video_handoff", card.get("seam_handoff"))
        if handoff != action["seam_handoff"]:
            return False
    if "storyboard" in action:
        expected = {"inherit": None, "off": False if index else None, "previous": [index]}
        if card.get("storyboard") != expected[action["storyboard"]]:
            return False
    return True


def _reference_context(timeline):
    # The model needs a handle and a role. Never include stored file paths.
    def projected(entries, names):
        return [{key: entry[key][:4000] for key in names if isinstance(entry.get(key), str)}
                for entry in rows(entries)[:60] if isinstance(entry, dict) and isinstance(entry.get("handle"), str)
                and entry.get("enabled") is not False]
    names = ("handle", "kind", "role", "description")
    references = projected(timeline.get("assets"), names)
    for card in rows(timeline.get("segments")):
        if not isinstance(card, dict) or not isinstance(card.get("card_id"), str):
            continue
        references.extend({**ref, "card_id": card["card_id"]} for ref in projected(card.get("assets"), names))
    return {"references": references,
            "subjects": projected(timeline.get("subjects"), ("handle", "takes", "description"))}


def saved_context(record, active_card=None):
    from . import prompt_attachment_context

    timeline = obj(obj(record.get("snapshot")).get("timeline"))
    fields = [{**_target("global", None, name), "text": _saved_field(timeline, "global", None, name)}
              for name in FIELDS["global"]]
    cards, held = [], False
    for index, raw in enumerate(rows(timeline.get("segments")), 1):
        card = obj(raw)
        if card.get("kind") == "clip":
            held = False
            continue
        if not card.get("merge"):
            held = bool(card.get("hold"))
        card_id = card.get("card_id")
        if not isinstance(card_id, str) or not _CARD_ID.fullmatch(card_id):
            continue
        cards.append({"id": card_id, "number": index, "label": f"Card {index}", "locked": held})
        if held or (active_card is not None and card_id != active_card):
            continue
        for scope in ("card", "card_global") if obj(card.get("global_overrides")).get("enabled") is True else ("card",):
            extra = {"enabled": True} if scope == "card_global" else {}
            for name in FIELDS[scope]:
                fields.append({**_target(scope, card_id, name),
                               "text": _saved_field(timeline, scope, card_id, name), **extra})
    return {"project_id": record["id"], "revision": record["revision"], "title": record["title"],
            "source": "saved", "family": string(timeline.get("family")) or "h3", "activeCardId": active_card,
            "fields": fields, "cards": cards, "project_media": prompt_attachment_context.describe(record, active_card),
            **_reference_context(timeline)}


class Store:
    def __init__(self, project_store, project_id):
        self.project_store = project_store
        self.project_id = projects._id(project_id)

    def _record(self):
        owner = self.project_store
        folder, _, record, _ = owner._record(owner._index(), self.project_id)
        return projects._child(folder, "chat"), record

    def _file(self, root, kind, identifier):
        return projects._child(root, kind, f"{projects._id(identifier)}.json")

    def _load(self, root, kind, identifier):
        try:
            value = projects._read(self._file(root, kind, identifier))
        except FileNotFoundError:
            return None
        if (not isinstance(value, dict) or value.get("schema") != 1
                or value.get("project_id") != self.project_id or value.get("id") != identifier):
            fail("The prompt editor data belongs to another project or could not be read.",
                 "prompt_editor_corrupt", 409)
        return None if value.get("removed") is True else value

    def _write(self, root, kind, value):
        projects._write(self._file(root, kind, value["id"]), value)

    def _list(self, root, kind, *, limit=MAX_ITEMS):
        directory = projects._child(root, kind)
        try:
            entries = [(candidate.stat().st_mtime_ns, candidate.stem) for candidate in directory.iterdir()
                       if candidate.suffix == ".json" and not candidate.is_symlink()]
        except FileNotFoundError:
            return
        count = 0
        for _, identifier in sorted(entries, reverse=True):
            try:
                item = self._load(root, kind, identifier)
            except (projects.ProjectError, OSError, ValueError):
                continue
            if item:
                yield item
                count += 1
                if limit is not None and count >= limit:
                    break

    def context(self, active_card=None):
        with projects._LOCK:
            _, record = self._record()
            result = saved_context(record, active_card)
            if active_card is not None and not any(card["id"] == active_card for card in result["cards"]):
                fail("The selected card is no longer in the project.", "prompt_editor_conflict", 409)
            return _context(result, self.project_id)

    def _public_session(self, session):
        result = {key: value for key, value in session.items()
                  if key not in {"boot", "turn_history", "confirmation", "named_room"}}
        if result.get("state") == "working" and session.get("boot") != _BOOT:
            result["state"] = "interrupted"
        return result

    def _applied(self, draft, record):
        if draft.get("status") == "applied":
            return draft
        operation = next((row for row in record.get("ops", []) if row.get("id") == draft["id"]), None)
        if operation is not None:
            return {**draft, "status": "applied", "receipt": {"operation_id": draft["id"],
                                                               "revision": operation["revision"]}}
        return draft

    def _drafts(self, root, record, *, source=None, pending=False):
        rows = [self._applied(row, record) for row in self._list(root, "drafts")
                if source is None or row.get("source") == source]
        return [row for row in rows if not pending or row["status"] == "pending"]

    def drafts(self, source):
        with projects._LOCK:
            root, record = self._record()
            return self._drafts(root, record, source=source)

    def listing(self, pending=False, *, all_rooms=False):
        with projects._LOCK:
            root, record = self._record()
            stored = self._list(root, "sessions", limit=None if all_rooms else MAX_ITEMS)
            sessions = [{key: row[key] for key in ("id", "title", "updated_at", "state")}
                        for row in map(self._public_session, stored)]
            return {"sessions": sessions, "drafts": self._drafts(root, record, pending=pending)}

    def create_session(self, identifier, title):
        identifier = projects._id(identifier)
        title = " ".join(string(title).split())
        if not 1 <= len(title) <= MAX_TITLE or any(
                ord(char) < 32 or 0xD800 <= ord(char) <= 0xDFFF for char in title):
            fail("Enter a chat room title of 1 to 80 characters.")
        with projects._LOCK:
            root, _ = self._record()
            if projects._chat_item_removed(root.parent, "sessions", self.project_id, identifier):
                fail("This conversation was deleted.", "prompt_editor_missing", 409)
            existing = self._load(root, "sessions", identifier)
            if existing:
                if existing.get("named_room") is not True or existing.get("title") != title:
                    fail("This chat room ID already belongs to another conversation.", "prompt_editor_conflict", 409)
                return self.session(identifier)
            session = {"schema": 1, "id": identifier, "project_id": self.project_id, "title": title,
                       "named_room": True, "state": "ready", "updated_at": projects._now(),
                       "messages": [], "attachments": [], "draft_id": None}
            self._write(root, "sessions", session)
            return {"session": self._public_session(session), "draft": None}

    def session(self, identifier):
        with projects._LOCK:
            root, record = self._record()
            session = self._load(root, "sessions", identifier)
            if not session:
                fail("The chat could not be found.", "prompt_editor_missing", 404)
            draft_id = session.get("draft_id")
            draft = self._load(root, "drafts", draft_id) if draft_id else None
            return {"session": self._public_session(session), "draft": self._applied(draft, record) if draft else None}

    def _draft(self, root, identifier, edits, context, title, source, *, actions=(), record=None, session_id=None):
        if source == "chat" and isinstance(actions, list):
            if len(actions) > MAX_ACTIONS:
                fail("Too many card actions or an invalid card action list.")
            style_edits = _style_edits(actions, context) if any(obj(row).get("type") == "set_style" for row in actions) else []
            if style_edits:
                edits = edits + style_edits
                actions = [row for row in actions if obj(row).get("type") != "set_style"]
        actions = _actions(actions, context, review_required=source == "chat") if actions else []
        edits = _edits(edits, context, allow_empty=bool(actions), review_required=source == "chat")
        needed = {_address(edit) for edit in edits}
        short_context = {**context, "fields": [row for row in context["fields"] if _address(row) in needed]}
        short_context.pop("locked_readback", None)
        short_context.pop("previous_reference_bindings", None)
        if any(action.get("inherit_references") for action in actions) and record:
            segments = rows(obj(obj(record.get("snapshot")).get("timeline")).get("segments"))
            if len(segments) == 1:
                bindings = {row["handle"]: _reference_binding(row) for row in rows(obj(segments[0]).get("assets"))
                            if obj(row).get("role") == "reference" and isinstance(row.get("handle"), str)}
                if bindings:
                    short_context["previous_reference_bindings"] = bindings
        if "attachments" in short_context:
            used = {action.get("attachment_id") for action in actions}
            short_context["attachments"] = [row for row in context["attachments"] if row["id"] in used]
        draft = {"schema": 1, "project_id": self.project_id, "id": identifier, "title": _title(title, "Prompt changes"),
                 "created_at": projects._now(), "edits": edits, "context": short_context,
                 "status": "pending", "source": source}
        if session_id is not None:
            draft["session_id"] = session_id
        if actions:
            draft["actions"] = actions
        self._write(root, "drafts", draft)
        return draft

    def propose(self, edits, context, title=None, *, external=False, source="manual"):
        context = _context(context, self.project_id)
        with projects._LOCK:
            root, record = self._record()
            if external:
                if context != saved_context(record, context.get("activeCardId")):
                    fail("The project changed. Read it again before sending a draft.", "prompt_editor_conflict", 409)
                source = "mcp"
            elif source not in ("manual", "refine"):
                fail("This draft source is not supported.")
            return self._draft(root, str(uuid.uuid4()), edits, context, title, source)

    def _attachments(self, value):
        if not isinstance(value, list) or len(value) > MAX_ATTACHMENTS:
            fail("Choose up to 8 attachments for this chat.")
        attachments, seen = [], set()
        for row in map(obj, value):
            identifier, path = row.get("id"), row.get("path")
            if not isinstance(identifier, str) or not _CARD_ID.fullmatch(identifier) or identifier in seen:
                fail("A chat attachment ID is invalid or repeated.")
            owner, _, _ = projects._reference(path)
            if owner != self.project_id:
                fail("Choose an attachment uploaded to this project.")
            actual = self.project_store.resolve_reference(path)
            kind = assets.classify(actual.name)
            if kind is None or row.get("kind") != kind:
                fail("Choose an image, video, or audio attachment.")
            seen.add(identifier)
            attachments.append({"id": identifier, "path": path, "name": actual.name, "kind": kind})
        return attachments

    def begin_turn(self, identifier, turn_id, text, context, title=None, *, retry_of=None):
        projects._id(turn_id)
        if retry_of is not None:
            projects._id(retry_of)
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
            fail("Enter a message of 1 to 40,000 characters.")
        context = _context(context, self.project_id)
        text = text.strip()
        request = [text, context] if retry_of is None else [text, context, retry_of]
        fingerprint = hashlib.sha256(json.dumps(request, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
        with projects._LOCK:
            root, _ = self._record()
            if projects._chat_item_removed(root.parent, "sessions", self.project_id, identifier):
                fail("This conversation was deleted.", "prompt_editor_missing", 409)
            existing = self._load(root, "sessions", identifier)
            if existing:
                for row in existing.get("turn_history", []):
                    if row["id"] == turn_id:
                        if row["fingerprint"] != fingerprint:
                            fail("This chat request ID already belongs to another message.", "prompt_editor_conflict", 409)
                        return self._public_session(existing), False
                if existing.get("state") == "working" and existing.get("boot") == _BOOT:
                    fail("This conversation is already answering.", "prompt_editor_busy", 409)
            current = existing or {}
            if retry_of is not None:
                last = obj(rows(current.get("messages"))[-1]) if current.get("messages") else {}
                if (self._public_session(current).get("state") not in ("interrupted", "failed")
                        or current.get("turn_id") != retry_of or last.get("role") != "user" or last.get("text") != text):
                    fail("The last chat request has changed. Send the message again.", "prompt_editor_conflict", 409)
            room_title = current["title"] if current.get("named_room") is True else _title(
                title, current.get("title") or _title(text, "New chat"))
            session = {**current, "schema": 1, "id": identifier, "project_id": self.project_id,
                       "title": room_title,
                       "state": "working", "updated_at": projects._now(), "boot": _BOOT,
                       "turn_id": turn_id, "draft_id": None}
            session.pop("error", None)
            session.pop("confirmation", None)  # Retired state in older saved chats.
            if retry_of is not None:
                session["attachments"] = self._attachments(current.get("attachments", []))
            else:
                if "attachments" in context:
                    session["attachments"] = self._attachments(context["attachments"])
                session["messages"] = [*session.get("messages", []), {"role": "user", "text": text}]
            session["turn_history"] = [*session.get("turn_history", []),
                                       {"id": turn_id, "fingerprint": fingerprint}][-RECENT_TURN_IDS:]
            self._write(root, "sessions", session)
            return self._public_session(session), True

    def turn_active(self, identifier, turn_id):
        with projects._LOCK:
            root, _ = self._record()
            session = self._load(root, "sessions", identifier)
            return self._turn_is_current(session, turn_id)

    @staticmethod
    def _turn_is_current(session, turn_id):
        return bool(session and session["state"] == "working" and session.get("boot") == _BOOT
                    and session.get("turn_id") == turn_id)

    def finish_turn(self, identifier, turn_id, context, *, answer=None, error=None, interrupted=False):
        with projects._LOCK:
            root, record = self._record()
            session = self._load(root, "sessions", identifier)
            if not self._turn_is_current(session, turn_id):
                return
            if answer:
                if answer.get("intent") == "draft" and (answer.get("edits") or answer.get("actions")):
                    context = {**context, "attachments": session.get("attachments", [])}
                    draft = self._draft(root, str(uuid.uuid4()), answer.get("edits", []), context, answer.get("title"),
                                        "chat", actions=answer.get("actions", ()), record=record, session_id=identifier)
                    session["draft_id"] = draft["id"]
                session["messages"].append({"role": "assistant", "text": answer["message"]})
            session.update(state="interrupted" if interrupted else "failed" if error else "ready",
                           updated_at=projects._now())
            if error:
                session["error"] = str(error)[:1000]
            self._write(root, "sessions", session)

    def translation(self, identifier, draft_id, request_text=None):
        projects._id(draft_id)
        if request_text is not None and (not isinstance(request_text, str) or len(request_text) > 120):
            fail("The translation request is invalid.")
        with projects._LOCK:
            root, record = self._record()
            session = self._load(root, "sessions", identifier)
            if not session or session.get("draft_id") != draft_id or session["state"] != "ready":
                fail("There is no current draft translation for this chat.", "prompt_editor_conflict", 409)
            draft = self._load(root, "drafts", draft_id)
            if not draft or draft.get("source") != "chat":
                fail("There is no current draft translation for this chat.", "prompt_editor_conflict", 409)
            if not any(row.get("translation") and row.get("draft_id") == draft_id for row in session["messages"]):
                targets = _fields(draft["context"])
                blocks = []
                for edit in draft["edits"]:
                    if edit.get("review_text"):
                        label = string(targets.get(_address(edit), {}).get("label"))
                        blocks.append(f"{label}\n{edit['review_text']}" if label else edit["review_text"])
                blocks.extend(row["review_text"] for row in draft.get("actions", []) if row.get("review_text"))
                if not blocks:
                    fail("There is no current draft translation for this chat.", "prompt_editor_conflict", 409)
                if string(request_text).strip():
                    session["messages"].append({"role": "user", "text": request_text.strip()})
                session["messages"].append({"role": "assistant", "text": "\n\n".join(blocks),
                                            "translation": True, "draft_id": draft_id})
                session["updated_at"] = projects._now()
                self._write(root, "sessions", session)
            return {"session": self._public_session(session), "draft": self._applied(draft, record)}

    def cancel(self, identifier):
        with projects._LOCK:
            root, _ = self._record()
            session = self._load(root, "sessions", identifier)
            if not session:
                fail("The chat could not be found.", "prompt_editor_missing", 404)
            self.finish_turn(identifier, session.get("turn_id"), None, interrupted=True)
        return self.session(identifier)

    def receipt(self, identifier, operation_id, revision, edits=None, actions=None):
        if operation_id != identifier or type(revision) is not int:
            fail("The prompt edit save receipt is invalid.")
        with projects._LOCK:
            root, record = self._record()
            draft = self._load(root, "drafts", identifier)
            if not draft:
                fail("The prompt draft could not be found.", "prompt_editor_missing", 404)
            applied = self._applied(draft, record)
            if applied.get("receipt", {}).get("revision") != revision:
                fail("The project has not confirmed this prompt edit save.", "prompt_editor_conflict", 409)
            if edits is not None or actions is not None:
                selected_actions = _actions(actions if actions is not None else [], draft["context"], receipt=True)
                subset = _edits(edits if edits is not None else [], draft["context"], allow_empty=bool(selected_actions))
                proposed = {_address(row): row["text"] for row in draft["edits"]}
                if (any(proposed.get(_address(row)) != row["text"] for row in subset)
                        or any(action not in draft.get("actions", []) for action in selected_actions)):
                    fail("The prompt edit receipt does not match the draft.")
                if revision == record["revision"]:
                    timeline = obj(record["snapshot"].get("timeline"))
                    read = _saved_refinement if draft["source"] == "refine" else _saved_field
                    if any(read(timeline, *_address(row)).strip() != row["text"].strip() for row in subset):
                        fail("The saved fields do not match the prompt draft.", "prompt_editor_conflict", 409)
                    if any(not _saved_action(timeline, action, draft["context"]) for action in selected_actions):
                        fail("The saved timeline does not match the proposed card actions.", "prompt_editor_conflict", 409)
                applied["receipt"]["edits"] = subset
                if selected_actions:
                    applied["receipt"]["actions"] = selected_actions
            self._write(root, "drafts", applied)
            return applied


def token_file(owner):
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", owner):
        fail("This ComfyUI user cannot use the local prompt bridge.", "prompt_editor_forbidden", 403)
    return projects._child(Path(projects.storage.node_root()), "user_data", "machine",
                           f"prompt-editor-bridge-{owner}.token")
