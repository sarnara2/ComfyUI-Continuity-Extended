"""Small outgoing-prose rules shared by the video compilers.

These functions return new text. Authored fields and protected chip contents
are never rewritten or segmented into sentences here.
"""

import re

from .prompt_techniques import unwrap_techniques

FULL_STOPS = (".", "。", "．", "｡")
_EDGE_SPACE = re.compile(r"^[\s\ufeff]+|[\s\ufeff]+$")
_TRAILING_SPACE = re.compile(r"[\s\ufeff]+$")
_CLOSING_FENCE = re.compile(r"(?:^|[\r\n])[ \t]*(?:`{3,}|~{3,})[ \t]*$")


def terminal_period(text):
    """Finish one nonempty prompt field, outside its literal content.

    Preserve authored full stops, ellipses, N/A and surrounding whitespace.
    Repeated compilation is idempotent: only a missing terminal stop is added.
    """
    value = str(text or "")
    content = _TRAILING_SPACE.sub("", value)
    plain = unwrap_techniques(content)
    stripped = _EDGE_SPACE.sub("", plain)
    if not stripped or stripped.casefold() == "n/a" or plain.rstrip().endswith(FULL_STOPS):
        return value
    # Keep a closing Markdown fence on its own line. Appending directly to its
    # delimiter would make the next compiler pass treat following fields as code.
    stop = "\n." if _CLOSING_FENCE.search(plain) else "."
    return content + stop + value[len(content):]
