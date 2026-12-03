"""Trusted, bounded local library context for the project Agent."""

from functools import lru_cache
import json
import math
from pathlib import Path
import re

from . import lorasearch


_LORA = re.compile(r"\bloras?\b|로라|ローラ|洛拉", re.I)
_STYLE = re.compile(r"\bstyles?\b|스타일|スタイル|风格|風格", re.I)
_CHANGE = re.compile(
    r"\b(?:add|attach|apply|remove|delete|take off|set|change|enable|disable|put)\b|^\s*(?:please\s+)?use\b"
    r"|추가|붙여|적용|넣어|빼|제거|삭제|바꿔|설정|켜|꺼|追加|適用|変更|外して|削除|添加|应用|應用|移除|删除|更改|設定", re.I,
)
_REMOVE = re.compile(r"\b(?:remove|delete|take off)\b|빼|제거|삭제|外して|削除|移除|删除", re.I)
_READ_ONLY = re.compile(r"\b(?:do not|don't|never|without)\s+(?:apply|add|attach|change|remove|set|use)\b"
                        r"|(?:적용|추가|변경|삭제|제거)\s*(?:하지\s*마|없이)|適用しない|不要(?:添加|应用|移除)", re.I)
_STYLE_BOOK = Path(__file__).resolve().parents[1] / "web" / "creator" / "presets" / "atlasstyle.js"


def request(text):
    """Search on an explicit library mention. Mutations require an action word."""
    text = text[:2000]
    quoted = re.findall(r'["“]([^"”\n]{2,200})["”]', text)
    candidates = " ".join(quoted) if quoted else text[:800]
    words = lorasearch.words_of(candidates)[:48]
    # Keep project language in the request and remove the common control words
    # so a model tagged “style” does not crowd out the requested name.
    query = " ".join(word for word in words if word not in {
        "lora", "loras", "style", "atlas", "library", "preset", "find", "search", "show", "for", "the",
        "look", "card", "cast", "global", "on", "off", "add", "attach", "apply", "use", "remove", "set",
        "로라", "스타일", "찾아", "적용", "추가", "빼줘", "카드", "전역",
    })
    change = bool(_CHANGE.search(text)) and not _READ_ONLY.search(text)
    return {"loras": bool(_LORA.search(text)), "styles": bool(_STYLE.search(text)),
            "change": change, "remove": change and bool(_REMOVE.search(text)), "query": query}


@lru_cache(maxsize=1)
def styles():
    # The bundled atlas style descriptors are a generated object with JSON
    # members and a JS trailing comma. Never evaluate JavaScript on the server.
    source = _STYLE_BOOK.read_text(encoding="utf-8")
    block = source.split("export const CUTS = ", 1)[1].strip().removesuffix(";")
    return json.loads(re.sub(r",\s*}\Z", "}", block))


def search_loras(query):
    from .server_routes import _collect_loras, _collect_named, _lora_names

    # Rank names across the complete catalog and enrich a bounded shortlist.
    # Includes recent sidecars too, so a match can come from tags/trigger words.
    candidates = ({"name": name, "base": re.split(r"[/\\]", name)[-1]} for name in _lora_names())
    names = [row["name"] for row in lorasearch.search(candidates, query, limit=24)["hits"]]
    recent = _collect_loras("")["loras"]
    named = _collect_named(names)["loras"] if names else []
    unique = {row["name"]: row for row in [*recent, *named]}
    return lorasearch.search(unique.values(), query, limit=12)["hits"]


def search_styles(query):
    catalogue = ({"name": key, "title": phrase} for key, phrase in styles().items())
    return [{"id": row["name"], "phrase": row["title"]}
            for row in lorasearch.search(catalogue, query, limit=12)["hits"]]


def style_text(text, phrase):
    """Use the atlas's one-leading-clause convention and retain the user's text."""
    text = text.strip()
    for old in sorted(styles().values(), key=len, reverse=True):
        if text[:len(old)].casefold() == old.casefold() and (
                len(text) == len(old) or text[len(old)] in " \t\n,.;:—-"):
            text = text[len(old):].lstrip(" \t\n,.;:—-")
            break
    return f"{phrase}, {text}" if text else phrase


def stored_stack(timeline, scope, card_id, cast_handle, family):
    """The exact serialized stack targeted by a proposed LoRA action."""
    if scope == "global":
        owner = timeline
    elif scope == "card":
        owner = next((card for card in timeline.get("segments", ()) if card.get("card_id") == card_id), None)
    else:
        member = next((row for row in timeline.get("subjects", ()) if row.get("handle") == cast_handle), None)
        owner = member.get("wears", {}).get(family, {}) if member else None
    return owner.get("loras", []) if owner is not None else None


def valid_strength(value):
    return type(value) in (float, int) and -25 <= value <= 25 and math.isfinite(value)
