"""Project editor speech selections into an unchanged compiled preview.

This is display metadata, not an input to generation. A selection is relocated
only with its complete owning field and an unambiguous compiler label map.
Repeated utterances are never searched for independently of their field.
"""

import re
from collections import Counter, defaultdict

from . import speech_ranges
from .families import refine
from .families.h3 import contextir, subjects
from .prompt_techniques import technique_spans, unwrap_techniques

_FIELDS = {"prompt": tuple(contextir.BODY_FIELDS), "summary": ("summary",),
           "retention_analysis": ("retention_analysis",),
           "subject_definitions": ("subject_definitions",),
           "soundscape": (contextir.SOUNDSCAPE_FIELD,), "music": (contextir.MUSIC_FIELD,)}
_HEAD = re.compile(r"^[ \t]*(" + "|".join(re.escape(name) for names in _FIELDS.values()
                                         for name in names) + r")[ \t]*:[ \t]*")
_HANDLE = re.compile(r"(?<![\w@])@([A-Za-z][A-Za-z0-9_-]*)(?![\w-])")


def _record(owner, field, text):
    mapping = owner.get("speech_ranges") if isinstance(owner, dict) else None
    record = mapping.get(field) if isinstance(mapping, dict) else None
    if not isinstance(record, dict) or not isinstance(record.get("text"), str):
        return None
    original = record["text"]
    try:
        ranges = speech_ranges.read(original, record)
    except speech_ranges.SpeechRangeError:
        return None
    if ranges is None or original.strip() != text.strip():
        return None
    offset = len(original) - len(original.lstrip())
    end = len(original.rstrip())
    if any(a < offset or b > end for a, b, _ in ranges):
        return None
    return tuple((a - offset, b - offset, kind) for a, b, kind in ranges)


def _sources(piece, cards):
    """Effective authored fields, before the compiler joins their boundaries.

    Generation serializers have already projected enabled translations into
    these values and their corresponding source/refined metadata maps.
    """
    rows = []

    def add(owner, field, text):
        text = str(text or "")
        if text.strip():
            rows.append((field, text.strip(), _record(owner, field, text)))

    def sections(owner, local=False):
        owned = owner.get("prompt_sections") or {}
        draft = owner.get("refined") or {}
        enabled = isinstance(draft, dict) and draft.get("enabled") is not False
        selected = draft.get("fields") if enabled else []
        written = draft.get("sections") if enabled else {}
        written = written if isinstance(written, dict) else {}
        for field in ("summary", "retention_analysis", "subject_definitions"):
            replacement = local and enabled and field in written and (
                not isinstance(selected, list) or field in selected)
            if replacement:
                add(draft, field, written[field])
            else:
                if isinstance(owned, dict):
                    add(owner, field, owned.get(field))
                if field == "retention_analysis":
                    for block in owner.get("retention_blocks") or ():
                        if isinstance(block, dict) and block.get("type") == "text":
                            add(block, field, block.get("text"))

    # Match the compiler's global join: a legacy whole-document rewrite has
    # absorbed the global body already, so its original selection is dormant.
    head = cards[0] if cards else {}
    local = head.get("global_overrides") if len(cards) == 1 else None
    if not isinstance(local, dict) or local.get("enabled") is not True:
        local = None
    draft = head.get("refined")
    rewritten = (isinstance(draft, dict) and draft.get("enabled") is not False
                 and str(draft.get("body") or "").strip()
                 and draft.get("technique_source_prompt") is not True
                 and (not isinstance(draft.get("fields"), list) or "prompt" in draft["fields"]))
    if local is not None:
        add(local, "prompt", local.get("prompt"))
    elif not rewritten or draft.get("scope") == "shot":
        add(piece, "prompt", piece.get("prompt"))
    sections(piece)
    for card in cards:
        draft = card.get("refined")
        enabled = isinstance(draft, dict) and draft.get("enabled") is not False
        fields = draft.get("fields") if enabled else []
        body = draft.get("body") if enabled else None
        if (body and (local is None or draft.get("scope") == "shot" or isinstance(fields, list))
                and (not isinstance(fields, list) or "prompt" in fields)
                and draft.get("technique_source_prompt") is not True):
            add(draft, "prompt", body)
        else:
            add(card, "prompt", card.get("prompt"))
        sections(card, local=True)
    for field in ("soundscape", "music"):
        if local is not None:
            add(local, field, local.get(field))
            continue
        # A single card's nonempty audio field replaces the global one;
        # merged passes concatenate global and card contributions.
        if len(cards) != 1 or not cards[0].get(field):
            add(piece, field, piece.get(field))
        for card in cards:
            add(card, field, card.get(field))
    return rows


def _sections(text):
    """Actual outer section spans; a heading inside dialogue/code is literal."""
    result, current, beginning, offset = [], None, 0, 0
    for line, literal in contextir._protocol_lines(text):
        prefix = len(contextir.BFS_TRIGGER) if offset == 0 and line.startswith(contextir.BFS_TRIGGER) else 0
        match = _HEAD.match(line[prefix:]) if not literal else None
        if match:
            if offset > beginning:
                result.append((current, beginning, offset))
            current, beginning = match[1], offset + prefix + match.end()
        offset += len(line)
    if offset > beginning:
        result.append((current, beginning, offset))
    return result


def _replace(text, ranges, edits):
    """Map exact range boundaries through known compiler substitutions only."""
    edits = sorted(edits)
    if any(a < previous for (_, previous, _), (a, _, _) in zip(edits, edits[1:])):
        return None
    for start, end, _ in ranges:
        if any(a < start < b or a < end < b for a, b, _ in edits):
            return None

    def position(at):
        return at + sum(len(value) - (b - a) for a, b, value in edits if b <= at)

    chunks, previous = [], 0
    for start, end, value in edits:
        chunks.extend((text[previous:start], value))
        previous = end
    chunks.append(text[previous:])
    return "".join(chunks), tuple((position(a), position(b), kind) for a, b, kind in ranges)


def _labels(tags, compiled_labels=()):
    choices = defaultdict(set)
    for row in tags:
        if not isinstance(row, dict) or not isinstance(row.get("label"), str):
            continue
        # Bare Picture aliases are a second visual entry for the same label.
        if row.get("plain") or not (row["label"].startswith("<") or row["label"] in compiled_labels):
            continue
        for handle in row.get("handles") or ():
            if isinstance(handle, str):
                choices[handle.lstrip("@")].add(row["label"])
    return {handle: next(iter(values)) for handle, values in choices.items() if len(values) == 1}, choices


def _transformed(text, ranges, labels, choices, speaker_ids):
    edits, occupied = [], []
    for marker in subjects.prose_matches(subjects.SPEAKER_RE, text):
        handles = subjects._spoken(marker)
        if any(handle not in labels or labels[handle] not in speaker_ids for handle in handles):
            return None
        ids = {handle: speaker_ids[labels[handle]] for handle in handles}
        replacement = subjects.substitute_speakers(marker[0], labels, ids)
        edits.append((marker.start(), marker.end(), replacement))
        occupied.append((marker.start(), marker.end()))
    for marker in subjects.prose_matches(subjects.NARRATOR_RE, text):
        if "#narrator" not in speaker_ids:
            return None
        replacement = subjects.substitute_speakers(marker[0], {}, speaker_ids)
        edits.append((marker.start(), marker.end(), replacement))
        occupied.append((marker.start(), marker.end()))
    for token in subjects.prose_matches(_HANDLE, text):
        if any(a <= token.start() < b for a, b in occupied):
            continue
        if token[1] in choices and token[1] not in labels:
            return None  # Same local handle names different files in a merged pass.
        if token[1] in labels:
            edits.append((token.start(), token.end(), labels[token[1]]))
    value = _replace(text, ranges, edits)
    if value is None:
        return None
    text, ranges = value
    # Technique title/id removal affects positions but never selects its text.
    edits = [(span["start"], span["end"], unwrap_techniques(span["raw"])) for span in technique_spans(text)]
    value = _replace(text, ranges, edits)
    if value is None:
        return None
    text, ranges = value
    # Match the model-facing H3 cutoff alias without losing selections whose
    # ending moved by two characters. Incomplete dialogue remains literal.
    edits = []
    for dialogue in subjects.COMPLETE_DIALOGUE_RE.finditer(text):
        edits.extend((dialogue.start() + marker.start(), dialogue.start() + marker.end(), "<|cutoff|>")
                     for marker in re.finditer(re.escape("<cutoff>"), dialogue[0]))
    return _replace(text, ranges, edits)


def project(piece, cards, prompt, tags, *, compiled=None, request=None):
    """Return a canonical full-preview record, or None without trusted mappings.

    Unmatched/ambiguous fields keep conservative automatic boundaries. The
    helper never guesses which repeated full field or colliding local alias
    owns an occurrence, and never changes the compiled text itself.
    """
    rows = _sources(piece, cards)
    if not any(selected is not None for _, _, selected in rows):
        return None
    resolved = {**getattr(compiled, "labels", {}), **getattr(compiled, "subject_labels", {})}
    labels, choices = _labels(tags, set(resolved.values()))
    speaker_ids = {}
    ids = getattr(compiled, "speaker_ids", None)
    if ids is None and compiled is not None and request is not None:
        from . import compile as compiler
        body, _ = compiler.prompt_parts(request, compiler.grammar.of(compiler.piece_family(piece)))
        ids = subjects.speakers(compiled.cast, compiler.speaker_texts(request, body))
    if ids:
        speaker_ids = {resolved[handle]: number for handle, number in ids.items() if handle in resolved}
        if "#narrator" in ids:
            speaker_ids["#narrator"] = ids["#narrator"]
    candidates = []
    for field, text, selected in rows:
        mapped = _transformed(text, selected or (), labels, choices, speaker_ids)
        if mapped is not None:
            candidates.append((field, *mapped, selected is not None))
    duplicates = Counter((field, text) for field, text, _, _ in candidates)
    spans = _sections(prompt)
    applied = []
    for field, text, selected, explicit in candidates:
        if not explicit or duplicates[field, text] != 1:
            continue
        matches = []
        for section, a, b in spans:
            if section not in _FIELDS[field] and not (section is None and len(spans) == 1):
                continue
            at = prompt.find(text, a, b)
            while at != -1:
                matches.append(at)
                at = prompt.find(text, at + 1, b)
        if len(matches) != 1:
            continue
        at = matches[0]
        applied.append((at, at + len(text), [(at + a, at + b, kind) for a, b, kind in selected]))
    # A source field nested in another source field is not a second proof of
    # ownership. Reject both rather than prioritizing whichever was iterated.
    applied = [row for index, row in enumerate(applied) if not any(
        a < row[1] and row[0] < b for other, (a, b, _) in enumerate(applied) if other != index)]
    if not applied:
        return None
    try:
        selected = list(refine.protect_dialogue(prompt)[1].selected)
    except speech_ranges.SpeechRangeError:
        selected = []
    selected = [(a, b, kind) for a, b, kind in selected
                if not any(start < b and a < end for start, end, _ in applied)]
    selected.extend(item for _, _, items in applied for item in items)
    result = speech_ranges.pack(prompt, sorted(selected))
    try:
        speech_ranges.read(prompt, result)
    except speech_ranges.SpeechRangeError:
        return None
    return result
