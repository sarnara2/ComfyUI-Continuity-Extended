"""Authoring guidance shared by the H3 refiner and Agent."""

from pathlib import Path


_GUIDE = (Path(__file__).resolve().parents[1]
          / "skills" / "continuity-story" / "references" / "cinematic-h3.md")


def guidance():
    return _GUIDE.read_text(encoding="utf-8").strip()
