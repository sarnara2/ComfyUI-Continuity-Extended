"""Lossless, field-owned speech selections. Offsets on the wire are UTF-16.

These are editor metadata, never model prompt tags. Every selection is tied to
the exact source text; stale positions cannot bind a different card or field.
"""

import re

_DIALOGUE = re.compile(r"<d>(?:(?!</?d>)[\s\S])*?</d>")
_ATOM = re.compile(r"<[^<>\r\n]+>|\(S#narrator\)|\(S(?:@?[A-Za-z0-9_-]+)(?:\s*,\s*S?@?[A-Za-z0-9_-]+)*\)|@[A-Za-z][A-Za-z0-9_-]*")
class SpeechRangeError(ValueError):
    pass


def utf16_length(text):
    return len(text.encode("utf-16-le", errors="surrogatepass")) // 2


def read(text, metadata):
    """Return code-point ranges, None for absent/stale metadata, reject bad data."""
    if metadata is None:
        return None
    if not isinstance(metadata, dict) or type(metadata.get("version")) is not int or metadata["version"] != 1:
        raise SpeechRangeError("invalid speech range metadata")
    if metadata.get("text") != text:
        return None
    entries = metadata.get("ranges")
    if not isinstance(entries, list):
        raise SpeechRangeError("invalid speech range metadata")
    offsets, position = {0: 0}, 0
    for index, char in enumerate(text):
        position += 2 if ord(char) > 0xffff else 1
        offsets[position] = index + 1
    result, previous = [], 0
    atoms = [(item.start(), item.end()) for item in _ATOM.finditer(text)]
    for item in entries:
        if not isinstance(item, dict):
            raise SpeechRangeError("invalid speech range metadata")
        start, end, kind, raw = (item.get(key) for key in ("start", "end", "kind", "raw"))
        if (type(start) is not int or type(end) is not int or start not in offsets or end not in offsets
                or start < previous or end <= start or kind not in ("dialogue", "sound")
                or not isinstance(raw, str)):
            raise SpeechRangeError("invalid speech range metadata")
        a, b = offsets[start], offsets[end]
        if text[a:b] != raw or not raw.strip():
            raise SpeechRangeError("invalid speech range metadata")
        if any(x < a < y or x < b < y for x, y in atoms):
            raise SpeechRangeError("a speech selection cannot split a prompt tag")
        dialogue = list(_DIALOGUE.finditer(raw))
        if (kind == "dialogue" and len(dialogue) != 1
                or kind == "sound" and re.search(r"</?d\b", raw)
                or "<mmc-technique" in raw or "</mmc-technique" in raw):
            raise SpeechRangeError("invalid speech range metadata")
        result.append((a, b, kind))
        previous = end
    return tuple(result)


def pack(text, ranges):
    return {"version": 1, "text": text, "ranges": [
        {"start": utf16_length(text[:a]), "end": utf16_length(text[:b]),
         "kind": kind, "raw": text[a:b]} for a, b, kind in ranges]}


class Ledger(tuple):
    """Opaque tokens plus exact source and output locations, including duplicates."""

    def __new__(cls, entries, source, spans, selected, explicit=False):
        result = super().__new__(cls, entries)
        result.source = source
        result.spans = tuple(spans)
        result.selected = tuple(selected)
        result.explicit = explicit
        result.outputs = {source: result.selected}
        return result

    def remember(self, text, placements):
        ranges = []
        for index, destination in placements:
            a, b = self.spans[index]
            for start, end, kind in self.selected:
                if a <= start and end <= b:
                    ranges.append((destination + start - a, destination + end - a, kind))
        ranges.sort()
        self.outputs[text] = tuple(ranges)
        return text

    def metadata(self, text):
        # No string-search relocation: identical utterances retain their own
        # token/source identity, or the result has no trusted range mapping.
        ranges = self.outputs.get(text)
        return pack(text, ranges) if ranges is not None else None

    def restore(self, written):
        parts, placements, position, length = [], [], 0, 0
        for index, (token, raw) in enumerate(self):
            start = written.index(token, position)
            prefix = written[position:start]
            parts.extend((prefix, raw))
            length += len(prefix)
            placements.append((index, length))
            length += len(raw)
            position = start + len(token)
        parts.append(written[position:])
        return self.remember("".join(parts), placements)

    def remember_parts(self, parts):
        placements, offset, index = [], 0, 0
        for kind, text in parts:
            if kind == "speech":
                if index >= len(self) or text != self[index][1]:
                    raise ValueError("the dialogue ledger does not belong to its source")
                placements.append((index, offset))
                index += 1
            offset += len(text)
        return self.remember("".join(text for _, text in parts), placements)
