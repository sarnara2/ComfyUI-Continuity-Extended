"""Pure authored-literal ranges shared by translation and refine recovery.

This module never registers routes, loads models, or rewrites stored text.
"""

from collections import Counter
import re

from . import refine
from ..prompt_techniques import mask_techniques
from .. import speech_ranges

LANGUAGES = ("English", "Chinese", "Spanish", "French", "German", "Portuguese",
             "Russian", "Japanese", "Korean", "Italian", "Arabic")

_TASK = (r"keyframe completion|reference generation|video editing|video continuation|"
         r"audio reuse|audio reference")
_SPEAKER = r"(?:\d+|@[A-Za-z][A-Za-z0-9_-]*)"
_IMMUTABLE = re.compile(
    # Whole dialogue, including an unfinished block, remains in its language.
    r"<d\s*>[\s\S]*?(?:</d\s*>|$)"
    r'|"(?:\\.|[^"\\])*"'
    r"|“[^”]*”|‘(?:[^’]|(?<=\w)’(?=\w))*’(?!\w)"
    r"|(?<!\w)'(?:\\.|(?<=\w)'(?=\w)|[^'\\])*'(?!\w)"
    r"|\{[^{}]*\|[^{}]*\}"
    r"|⟦[^⟦⟧\r\n]+⟧"
    r"|<[^<>\r\n]+>"
    r"|\(S" + _SPEAKER + r"(?:\s*,\s*S?" + _SPEAKER + r")*\)"
    r"|(?<![A-Za-z0-9_@])@[A-Za-z][A-Za-z0-9_-]*(?::[A-Za-z]+)?"
    r"|\[\s*(?:" + _TASK + r")(?:\s*\+\s*(?:" + _TASK + r"))*\s*\]"
    r"|\[\s*(?:Shot\s+\d+|" + "|".join(LANGUAGES) + r")\s*\]"
    r"|\b(?:subject_definitions|summary|retention_analysis|detailed_description|"
    r"integrated_multimodal_description|multimodal_description|global_prompt|"
    r"video_description|overall_soundscape|non_diegetic_music)\s*:"
    r"|\b(?:fully_preserved|partially_preserved|attribute_transfer|weak_reference|"
    r"fully_copy|partially_copy)\b"
    r"|\b\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?\b"
    r"|\b\d+(?:\.\d+)?\s*(?:–|—|-|~|to)\s*\d+(?:\.\d+)?(?:\s*(?:s|sec(?:onds?)?))?\b"
    r"|[-+]?(?:\d+(?:[.,]\d+)*|\.\d+)(?:[eE][+-]?\d+)?"
    r"|\r\n|\r|\n|\A[ \t]+|[ \t]+\Z",
    re.IGNORECASE,
)
_FIELD_HEADING = re.compile(
    r"(?:subject_definitions|summary|retention_analysis|detailed_description|"
    r"integrated_multimodal_description|multimodal_description|global_prompt|"
    r"video_description|overall_soundscape|non_diegetic_music)\s*:", re.IGNORECASE)
_SPEECH_MARKER = re.compile(
    r"\(S" + _SPEAKER + r"(?:\s*,\s*S?" + _SPEAKER + r")*\)", re.IGNORECASE)
_DIALOGUE_START = re.compile(r"<d\s*>", re.IGNORECASE)


def _structure(text, metadata=None):
    """Fixed document order and spoken lines have stronger ownership than prose.

    Ordinary reference mentions may change order in another language. Field
    headings and which explicit speaker owns each literal utterance may not.
    The immutable walk already treats quoted text and whole speech blocks as
    literals, so heading/speaker-looking words inside them stay ordinary data.
    """
    visible = mask_techniques(text, preserve_lines=True)
    tokens = list(_IMMUTABLE.finditer(visible))
    headings = [match for match in tokens if _FIELD_HEADING.fullmatch(match.group(0))
                and not text[text.rfind("\n", 0, match.start()) + 1:match.start()].strip()]
    sound_ends = [end for _, end in refine._sound_spans(visible, [], bounded_only=True)]
    speech, previous = [], 0
    for match in tokens:
        if not _DIALOGUE_START.match(match.group(0)):
            continue
        boundary = max((heading.end() for heading in headings if heading.end() <= match.start()), default=0)
        boundary = max(boundary, max((end for end in sound_ends if end <= match.start()), default=0))
        context = visible[max(previous, boundary):match.start()]
        # A sign reading "(S2)" or an alternative containing a marker cannot
        # steal the preceding actual speaker's dialogue ownership.
        context = _IMMUTABLE.sub(
            lambda token: " " * len(token.group(0))
            if token.group(0).startswith(('"', "'", "“", "‘", "{", "⟦")) else token.group(0), context)
        markers = list(_SPEECH_MARKER.finditer(context))
        speaker = re.sub(r"\s", "", markers[-1].group(0)) if markers else ""
        speech.append((speaker, match.group(0)))
        previous = match.end()
    # In a compiled document, moving @ref-1 into another field is a field
    # change even if the document-wide token bag still looks identical.
    # Within one field the references can freely change grammatical order.
    def field_inventory(start, end):
        chosen = speech_ranges.read(text, metadata)
        scoped = speech_ranges.pack(text[start:end], [(a - start, b - start, kind)
                    for a, b, kind in chosen if start <= a and b <= end]) if chosen is not None else None
        return _inventory(text[start:end], scoped)
    fields = ([field_inventory(0, headings[0].start())] + [
        field_inventory(heading.end(), headings[index + 1].start() if index + 1 < len(headings) else len(text))
        for index, heading in enumerate(headings)] if headings else [])
    utterances = [utterance for _, utterance in refine.protect_dialogue(text, metadata)[1]]
    return [match.group(0) for match in headings], speech, fields, utterances

def _immutable_spans(text, metadata=None):
    """Use the refiner's trusted whole-utterance ledger, plus existing literals.

    This is a union of already parsed source ranges, not another speech parser.
    Overlapping quoted or dialogue literals stay one exact source slice, so a
    quoted example containing speech syntax cannot expose half of its quote.
    Adjacent independent tokens retain their separate identities.
    """
    ranges = [(match.start(), match.end()) for match in _IMMUTABLE.finditer(text)]
    ledger = refine.protect_dialogue(text, metadata)[1]
    ranges.extend(ledger.spans)
    merged = []
    for start, end in sorted(ranges, key=lambda pair: (pair[0], -pair[1])):
        if merged and start < merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return [(start, end, text[start:end]) for start, end in merged]


def _inventory(text, metadata=None):
    return Counter(value for _, _, value in _immutable_spans(text, metadata))


class ProseParts(list):
    pass


def _prose_spans(source, metadata=None):
    """The original syntax skeleton is CPU-owned, never model-authored."""
    parts, spans, position = ProseParts(), [], 0
    parts.source = source
    parts.selected = refine.protect_dialogue(source, metadata)[1].selected
    parts.literal_spans = {}
    parts.speech_output = None

    def prose(text):
        if not any(char.isalpha() for char in text):
            if text:
                parts.append(("literal", text))
            return
        leading, core, trailing = re.fullmatch(r"(\s*)([\s\S]*?)(\s*)", text).groups()
        key = f"s{len(spans)}"
        spans.append({"id": key, "text": core})
        parts.append(("span", key, leading, trailing))

    for start, end, literal in _immutable_spans(source, metadata):
        prose(source[position:start])
        parts.literal_spans[len(parts)] = (start, end)
        parts.append(("literal", literal))
        position = end
    prose(source[position:])
    return parts, spans


def assemble_prose(parts, values):
    """Restore fixed atoms, separating a handle from newly adjacent Latin text.

    Korean/Japanese/Chinese can touch a handle without hiding its boundary.
    Translating that prose into Latin text must not turn it into an email or
    extend the handle name. Only insert a separator outside the fixed atom.
    """
    chunks = [part[1] if part[0] == 'literal'
              else part[2] + values[part[1]] + part[3] for part in parts]
    for index in range(1, len(parts)):
        previous, current = parts[index - 1], parts[index]
        if (current[0] == 'literal' and current[1].startswith('@')
                and previous[0] == 'span' and re.search(r'[A-Za-z0-9_@]$', chunks[index - 1])):
            chunks[index - 1] += ' '
        elif (previous[0] == 'literal' and previous[1].startswith('@')
                and current[0] == 'span' and re.match(r'[A-Za-z0-9_-]', chunks[index])):
            chunks[index] = ' ' + chunks[index]
    result = ''.join(chunks)
    if isinstance(parts, ProseParts):
        selected, position = [], 0
        for index, chunk in enumerate(chunks):
            if index in parts.literal_spans:
                start, end = parts.literal_spans[index]
                selected.extend((position + a - start, position + b - start, kind)
                                for a, b, kind in parts.selected if start <= a and b <= end)
            position += len(chunk)
        parts.speech_output = speech_ranges.pack(result, selected)
    return result


