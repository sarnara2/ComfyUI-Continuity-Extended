"""Lossless, inert Technique atoms in authored prompt strings.

The editor stores a strict wrapper, not executable HTML.  Refine/translation
keep the complete atom literal; generation unwraps only the presentation
metadata and reads its ordinary prompt text.  Nothing here changes owner data.
"""

import base64
import binascii
import hashlib
import json
import re


_TECHNIQUE = re.compile(
    r'<mmc-technique id="(?P<id>[A-Za-z0-9][A-Za-z0-9_./-]{0,199})" '
    r'instance="(?P<instance>[A-Za-z0-9_-]{1,100})" '
    r'title="(?P<title>[A-Za-z0-9_-]{1,1600})"'
    r'(?: recipe="(?P<recipe>[A-Za-z0-9_-]{1,65536})")?>'
    r'(?P<text>(?:(?!</?mmc-technique\b)[\s\S])*)</mmc-technique>'
)
_TECHNIQUE_TAG = re.compile(r'<(?P<close>/?)mmc-technique\b[^<>]*>')
_SCREEN_TEXT = re.compile(r'(On-screen text:[ \t]*)("(?:\\.|[^"\\])*")')
_SCREEN_LITERAL = re.compile(r'<mmc-screen-literal data="([A-Za-z0-9_-]{1,65536})"/>')
_CANONICAL_OPEN = '<mmc-technique id="technique" instance="literal" title="VGVjaG5pcXVl">'
_PROMPT_FIELDS = frozenset({
    "prompt", "body", "text", "source", "original", "summary", "retention_analysis",
    "subject_definitions", "detailed_description", "integrated_multimodal_description",
    "multimodal_description", "global_prompt", "video_description", "reference_sheet",
    "soundscape", "music", "overall_soundscape", "non_diegetic_music", "prompt_override",
    "description", "usage_rules",
})


def technique_spans(text):
    """Return only complete, non-nested atoms in their original field order.

    Canonical base64url UTF-8 titles match the frontend codec.  The literal body
    is never HTML-unescaped: existing @handles, dialogue, punctuation and
    whitespace retain exactly their authored spelling.
    """
    if not isinstance(text, str) or "<mmc-technique " not in text:
        return []
    spans = []
    # An inner apparently valid wrapper inside a malformed/nested parent is
    # not an independent atom.  Walk outer boundaries before accepting a match.
    depth, opening = 0, None
    candidates = []
    for tag in _TECHNIQUE_TAG.finditer(text):
        if not tag.group("close"):
            if depth == 0:
                opening = tag.start()
            depth += 1
        elif depth:
            depth -= 1
            if depth == 0:
                candidates.append((opening, tag.end()))
    for start, end in candidates:
        match = _TECHNIQUE.fullmatch(text, start, end)
        if match is None:
            continue
        encoded = match.group("title")
        try:
            decoded = base64.b64decode(encoded + "=" * (-len(encoded) % 4),
                                       altchars=b"-_", validate=True)
            title = decoded.decode("utf-8")
        except (ValueError, UnicodeError, binascii.Error):
            continue
        if (re.fullmatch(r"[\s\ufeff]*", title) or re.search(r"[\x00-\x1f\x7f]", title)
                or re.fullmatch(r"[\s\ufeff]*", match.group("text"))
                or base64.urlsafe_b64encode(decoded).decode("ascii").rstrip("=") != encoded):
            continue
        recipe_token, recipe = match.group("recipe"), None
        if recipe_token:
            try:
                recipe_bytes = base64.b64decode(recipe_token + "=" * (-len(recipe_token) % 4),
                                                altchars=b"-_", validate=True)
                recipe = json.loads(recipe_bytes.decode("utf-8"))
                if (not isinstance(recipe, dict) or recipe.get("kind") not in
                        {"camera", "environment", "screen-text", "expression"} or recipe.get("version") != 1
                        or isinstance(recipe.get("version"), bool)
                        or base64.urlsafe_b64encode(recipe_bytes).decode("ascii").rstrip("=") != recipe_token):
                    continue
            except (ValueError, UnicodeError, binascii.Error):
                continue
        spans.append({"start": match.start(), "end": match.end(),
                      "raw": match.group(0), "id": match.group("id"),
                      "instance": match.group("instance"), "title": title,
                      "text": match.group("text"), **({"recipe": recipe} if recipe is not None else {})})
    return spans


def mask_techniques(text, preserve_lines=False):
    """Length-preserving parser view: chip-internal syntax is not surrounding prose."""
    spans = technique_spans(text)
    if not spans:
        return text
    parts, previous = [], 0
    for span in spans:
        mask = (re.sub(r"[^\r\n\v\f\x1c-\x1e\x85\u2028\u2029]", " ", span["raw"]) if preserve_lines
                else " " * (span["end"] - span["start"]))
        parts.extend((text[previous:span["start"]], mask))
        previous = span["end"]
    parts.append(text[previous:])
    return "".join(parts)


def unwrap_techniques(text):
    """Model-facing prose, with valid Technique presentation wrappers removed."""
    spans = technique_spans(text)
    if not spans:
        return text
    parts, previous = [], 0
    for span in spans:
        parts.extend((text[previous:span["start"]], _restore_screen_literals(span["text"])))
        previous = span["end"]
    parts.append(text[previous:])
    return "".join(parts)


def _restore_screen_literals(text):
    def restore(match):
        try:
            encoded = match[1]
            raw = base64.b64decode(encoded + "=" * (-len(encoded) % 4), altchars=b"-_", validate=True)
            value = raw.decode("utf-8")
            if (isinstance(json.loads(value), str)
                    and base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=") == encoded):
                return value
        except (ValueError, UnicodeError, binascii.Error):
            pass
        return match[0]
    return _SCREEN_LITERAL.sub(restore, text)


def _protect_screen_literals(text):
    def protect(match):
        try:
            if not isinstance(json.loads(match[2]), str):
                return match[0]
        except ValueError:
            return match[0]
        encoded = base64.urlsafe_b64encode(match[2].encode("utf-8")).decode("ascii").rstrip("=")
        return match[1] + '<mmc-screen-literal data="' + encoded + '"/>'
    return _SCREEN_TEXT.sub(protect, text)


_TOKEN = re.compile(r"\[\[MMC_TECHNIQUE_[a-f0-9]{16}_[1-9]\d*\]\]")


def protect_techniques(text, namespace=""):
    """Opaque atoms for legacy whole-prompt writers, scoped to one source field."""
    spans = technique_spans(text)
    if not spans:
        return text, ()
    digest = hashlib.sha256((namespace + "\0" + text).encode("utf-8")).hexdigest()[:16]
    parts, ledger, previous = [], [], 0
    for index, span in enumerate(spans, start=1):
        token = f"[[MMC_TECHNIQUE_{digest}_{index}]]"
        parts.extend((text[previous:span["start"]], token))
        ledger.append((token, span["raw"]))
        previous = span["end"]
    parts.append(text[previous:])
    return "".join(parts), tuple(ledger)


def preserve_techniques(source, written, protected):
    """Restore only this field's exact ordered atoms, or retain its source."""
    if not protected:
        return written, False
    if (_TOKEN.findall(written) != [token for token, _ in protected]
            or written.count("MMC_TECHNIQUE_") != len(protected)
            or technique_spans(written)):
        return source, True
    for token, original in protected:
        written = written.replace(token, original, 1)
    return written, False


def _canonicalize_techniques(text, expressions=None):
    spans = technique_spans(text)
    if not spans:
        return text
    parts, previous = [], 0
    for span in spans:
        kind = span.get("recipe", {}).get("kind")
        parts.append(text[previous:span["start"]])
        if kind == "expression" and expressions == "recipe":
            parts.append(span["raw"])
        elif kind != "expression" or expressions != "omit":
            body = _protect_screen_literals(span["text"]) if kind == "screen-text" else span["text"]
            parts.extend((_CANONICAL_OPEN, body, "</mmc-technique>"))
        previous = span["end"]
    parts.append(text[previous:])
    return "".join(parts)


def _personal_reference_text(value):
    if not isinstance(value, str) or '<mmc-technique id="personal-prompt/' not in value:
        return value
    spans = [span for span in technique_spans(value) if span["id"].startswith("personal-prompt/")]
    for span in reversed(spans):
        value = value[:span["start"]] + span["text"] + value[span["end"]:]
    return value


def canonicalize_prompt_inputs(value, field=None, *, expressions=None):
    """Copy-on-write conditioning view; saved editor state stays intact.

    Strip id/title/instance differences from known prompt-bearing values, while
    retaining one strict canonical wrapper until the compiler has finished its
    structural parsing.  Thus a line like ``summary:`` inside a Technique is
    still literal on repeated compiles.  Model output unwraps the last wrapper.
    Filenames, paths, model choices and all dict keys remain untouched. H3
    timelines keep expression recipes until card scoping. Other video
    families omit the cues on their disposable conditioning view.
    """
    if isinstance(value, str):
        return _canonicalize_techniques(value, expressions) if field in _PROMPT_FIELDS else value
    if isinstance(value, list):
        items = [canonicalize_prompt_inputs(item, field, expressions=expressions) for item in value]
        return value if all(a is b for a, b in zip(items, value)) else items
    if isinstance(value, dict):
        refined = value.get("refined")
        if isinstance(refined, dict) and refined.get("technique_source_prompt") is True:
            # A library insertion explicitly selected this written field.  Do
            # not disable or discard sibling refined sections, and never alter
            # the owner's saved results.  The temporary compiler view carries
            # only the selected body, not this UI selection flag.
            owner, draft = dict(value), dict(refined)
            draft.pop("technique_source_prompt", None)
            draft.pop("body", None)
            replaced = refined.get("replaced")
            if isinstance(replaced, dict) and isinstance(replaced.get("prompt"), str):
                owner["prompt"] = replaced["prompt"]
            legacy_body = refined.get("body")
            if (refined.get("enabled") is not False and isinstance(legacy_body, str)
                    and (not isinstance(refined.get("fields"), list) or refined.get("scope") != "shot")):
                # Older whole-document rewrites carried other fields inside
                # their body.  Selecting only the original description must
                # not quietly cancel their summary, retention or audio too.
                # Runtime-only import avoids a prompt_text/contextir cycle at
                # module import time; the splitter itself is pure.
                from .families.h3 import contextir
                _, carried = contextir.split_sections(legacy_body)
                if carried:
                    body, sections = contextir.split_sections(str(owner.get("prompt") or ""))
                    separate = draft.get("sections") if isinstance(draft.get("sections"), dict) else {}
                    for name, text in carried.items():
                        if not str(separate.get(name) or "").strip() and text != sections.get(name):
                            sections[name] = contextir.join_paragraphs(sections.get(name), text)
                    owner["prompt"] = contextir.join_paragraphs(body, *(
                        f"{name}:\n{text}" for name, text in sections.items()))
            owner["refined"] = draft
            value = owner
        # These are typed reference metadata, not independently parsed prompt sections.
        # Resolve personal library chips before matching a replacement target, deriving
        # attributes or composing a file caption. Keep the stored owner and handles intact.
        items = {key: canonicalize_prompt_inputs(item, key, expressions=expressions)
                 for key, item in value.items()}
        text_fields = ()
        if field == "subjects":
            text_fields = ("description", "usage_rules", "replaces_what")
            notes = value.get("notes")
            if isinstance(notes, dict):
                parsed = {handle: _personal_reference_text(note) for handle, note in notes.items()}
                if any(parsed[handle] is not note for handle, note in notes.items()):
                    items["notes"] = parsed
        elif field == "features":
            text_fields = ("is", "instead")
        elif field in ("assets", "refs", "panels"):
            text_fields = ("description", "usage_rules")
        for key in text_fields:
            if key in value:
                plain = _personal_reference_text(value[key])
                if plain is not value[key]:
                    items[key] = canonicalize_prompt_inputs(plain, key, expressions=expressions)
        return value if all(items[key] is item for key, item in value.items()) else items
    return value
