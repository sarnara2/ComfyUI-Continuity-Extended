"""Read authoring-only facial expression recipes on a disposable H3 prompt view."""

import math
import re

from ...prompt_techniques import canonicalize_prompt_inputs, mask_techniques, technique_spans
from . import contextir, subjects


_ACTOR = re.compile(r"^\s*@([A-Za-z][A-Za-z0-9_]{0,31})(?![\w-])")
_CITATION = re.compile(r"@([A-Za-z][A-Za-z0-9_]{0,31})(?![\w-])")
_NON_VISUAL = re.compile(r"</?d>|</?mmc-|\[Shot\s+\d+\]")


def _expression_spans(text):
    if ' recipe="' not in text:
        return ()
    dialogue = tuple(subjects.COMPLETE_DIALOGUE_RE.finditer(text))
    return [span for span in technique_spans(text)
            if span.get("recipe", {}).get("kind") == "expression"
            and not any(match.start() <= span["start"] < match.end() for match in dialogue)]


def split(text):
    """Remove expression atoms, leaving all surrounding prose and dialogue intact."""
    text = text if isinstance(text, str) else ""
    spans = _expression_spans(text)
    if not spans:
        return text, ()
    chunks, position = [], 0
    for span in spans:
        chunks.append(text[position:span["start"]])
        position = span["end"]
    chunks.append(text[position:])
    return "".join(chunks), spans


def actor(span):
    body, recipe = span["text"], span["recipe"]
    match = _ACTOR.match(body)
    if (match and match[1] == recipe.get("actor") and not _NON_VISUAL.search(body)
            and set(_CITATION.findall(body)) == {match[1]}):
        return match[1]
    return None


def select(spans, actors, *, card_id=None, global_scope=False):
    """One sequence per actor at this scope; a later chip replaces an earlier one."""
    chosen = {}
    for span in spans:
        who = actor(span)
        target = span["recipe"].get("card_id")
        if who not in actors or (target is not None and (not global_scope or target != card_id)):
            continue
        if target is None and who in chosen and chosen[who]["recipe"].get("card_id") is not None:
            continue
        chosen[who] = span
    return chosen


def duration(span, *, untimed=False):
    """Validate the timing layer independently from English wording."""
    phases = span["recipe"].get("phases")
    if not isinstance(phases, list) or not 1 <= len(phases) <= 12:
        raise ValueError("Expression cues need between one and twelve phases.")
    if not all(isinstance(phase, dict) for phase in phases):
        raise ValueError("An expression phase is invalid.")
    times = [phase.get("seconds") for phase in phases]
    if untimed and span["recipe"].get("card_id") is None:
        if times == [None]:
            return None
        raise ValueError("Timed global expression cues need a target card.")
    if any(type(seconds) not in (int, float) or not 0.1 <= seconds <= 120
           or abs(seconds * 10 - round(seconds * 10)) > 1e-6 for seconds in times):
        raise ValueError("Expression phases need a duration in tenths of a second.")
    return math.fsum(times)


def visual_prompt(text, spans):
    """Add cues after authored opening action and before another written shot."""
    if not spans:
        return text
    cues = [canonicalize_prompt_inputs(span["raw"], "prompt") for span in spans]
    body, sections = contextir.split_sections(text)
    shots = list(subjects.prose_matches(contextir.SHOT_RE, mask_techniques(body)))
    stop = shots[1].start() if len(shots) > 1 else len(body)
    body = contextir.join_paragraphs(body[:stop], *cues, body[stop:])
    if not sections:
        return body
    return contextir.join_paragraphs(
        *(f"{name}:\n{value}" for name, value in sections.items()),
        f"detailed_description: {body}")
