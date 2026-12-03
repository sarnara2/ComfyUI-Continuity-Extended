"""Read the attachments of an authorized saved project, without exposing paths."""

import math
import os
from pathlib import Path
import re

from . import projects

_ROLES = {"reference", "first_frame", "last_frame", "guide"}
_KINDS = {"image", "video", "audio", "refmod"}
_HANDLE = re.compile(r"[\w.-]{1,120}\Z")
_CARD_ID = re.compile(r"[A-Za-z0-9_-]{1,120}\Z")
_MOST_FILES = 160
_MOST_PREVIEWS = 6
_SAMPLE_FRACTIONS = (0.05, 0.5, 0.95)
_IMAGE_EDGE = 480
_FRAME_EDGE = 320


def _obj(value):
    return value if isinstance(value, dict) else {}


def _rows(value):
    return value if isinstance(value, list) else []


def _handle(value):
    return value if isinstance(value, str) and _HANDLE.fullmatch(value) else None


def _trim(asset):
    trim = _obj(asset.get("trim"))
    start, end = trim.get("start"), trim.get("end")
    if (type(start) in (int, float) and type(end) in (int, float)
            and 0 <= start < end <= 86400 and math.isfinite(start) and math.isfinite(end)):
        return {"start": start, "end": end}
    return None


def _saved_range(asset, role):
    trim = _trim(asset)
    if trim is not None or role not in {"source_clip", "adopted_take"}:
        return trim
    duration = asset.get("duration_s")
    if type(duration) in (int, float) and 0 < duration <= 86400:
        return {"start": 0, "end": duration}
    return None


def _files(record, active_card=None, *, numbers=(), handles=()):
    timeline = _obj(_obj(record.get("snapshot")).get("timeline"))
    segments = _rows(timeline.get("segments"))
    cast = {}
    for subject in map(_obj, _rows(timeline.get("subjects"))):
        member = _handle(subject.get("handle"))
        if member:
            for source in _rows(subject.get("from")):
                if (source := _handle(source)):
                    cast.setdefault(source, []).append(member)
    descriptors = []

    def add(asset, scope, role=None, card=None, number=None, take_owner=None):
        locator = asset.get("filename")
        if not isinstance(locator, str) or not 0 < len(locator) <= 8192:
            return
        if role is None:
            role = asset.get("role")
            if not isinstance(role, str) or role not in _ROLES:
                role = "reference"
        kind = "video" if role in {"source_clip", "adopted_take"} else asset.get("kind")
        if locator.startswith("refmod:"):
            kind = "refmod"
        if not isinstance(kind, str) or kind not in _KINDS:
            return
        facts = {"scope": scope, "role": role, "kind": kind, "enabled": asset.get("enabled") is not False}
        handle = _handle(asset.get("handle"))
        if handle:
            facts["handle"] = handle
            if scope == "project" or len(segments) == 1:
                members = list(dict.fromkeys(cast.get(handle, [])))
                if members:
                    facts["cast_handles"] = members[:20]
        if isinstance(card, str) and _CARD_ID.fullmatch(card):
            facts["card_id"] = card
        if number is not None:
            facts["card_number"] = number
        if take_owner is not None and take_owner != number:
            facts["take_owner_card_number"] = take_owner
        track = asset.get("track")
        if kind == "video" and isinstance(track, str) and track in {"sound", "picture", "both"}:
            facts["track"] = track
        if trim := _saved_range(asset, role):
            facts["trim"] = trim
        descriptors.append((facts, locator, asset.get("preview_crop") or asset.get("crop")))

    for asset in map(_obj, _rows(timeline.get("assets"))):
        add(asset, "project")
    take_owner, take = None, {}
    for index, card in enumerate(map(_obj, segments), 1):
        identifier = card.get("card_id")
        is_clip = card.get("kind") == "clip"
        if is_clip:
            take_owner, take = None, {}
        elif not card.get("merge") or take_owner is None:
            take_owner, take = index, _obj(card.get("take"))
        if active_card and identifier != active_card:
            continue
        if not active_card and numbers and index not in numbers:
            continue
        if is_clip:
            add(card, "card", "source_clip", identifier, index)
            continue
        for asset in map(_obj, _rows(card.get("assets"))):
            add(asset, "card", card=identifier, number=index)
        # The card player shows the saved pass for a merged follower. Saved
        # take timing does not provide historical per-card cut boundaries.
        add(take, "card", "adopted_take", identifier, index, take_owner)
    private = {handle.casefold() for handle in handles}
    descriptors.sort(key=lambda entry: (
        not (str(entry[0].get("handle", "")).casefold() in private
             or any(name.casefold() in private for name in entry[0].get("cast_handles", ()))),
        bool(active_card or numbers) and entry[0]["scope"] != "card",
    ))
    return descriptors[:_MOST_FILES]


def describe(record, active_card=None):
    """Attachment metadata that can go to a model or the read-only bridge."""
    return [facts for facts, _, _ in _files(record, active_card)]


def read(store, revision, active_card=None, *, numbers=(), handles=()):
    with projects._LOCK:
        _, record = store._record()
        if record["revision"] != revision:
            return None
        return _files(record, active_card, numbers=numbers, handles=handles)


def current_revision(store, revision):
    with projects._LOCK:
        _, record = store._record()
        return record["revision"] == revision


def _picture_path(store, locator):
    """Read a validated saved locator using the project owner's existing stores."""
    if locator.startswith(projects.REFERENCE_PREFIX):
        owner, _, _ = projects._reference(locator)
        return store.project_store.resolve_reference(locator) if owner == store.project_id else None

    from . import assets, folders, outputs, refmod, storage

    if refmod.is_mod(locator):
        return refmod.preview_path(refmod.resolve(locator))
    if locator.startswith("atlas:"):
        from . import media

        return media.resolve(locator)
    if locator.startswith(folders.SCHEME):
        registry = storage.user_path(os.fspath(store.project_store.user_root / folders.FILE))
        return _legacy_picture(store, folders.resolve(registry, locator)[2])
    annotated = next((suffix for suffix in (outputs.MANAGED_SUFFIX, outputs.LEGACY_SUFFIX, " [input]")
                      if locator.endswith(suffix)), "")
    relative = outputs.valid_relative(locator.removesuffix(annotated))
    if relative is None:
        return None
    if relative.startswith(outputs.project_video_outputs.PREFIX):
        if (annotated != outputs.MANAGED_SUFFIX
                or not relative.startswith(f"{outputs.project_video_outputs.PREFIX}{store.project_id}/")):
            return None
        return outputs.locate(relative, managed=True, project_store=store.project_store)
    if not annotated or annotated == " [input]":
        return _legacy_picture(store, projects._child(Path(assets.picker_root("input")), relative))
    return _legacy_picture(store, outputs.locate(relative, managed=annotated == outputs.MANAGED_SUFFIX,
                                                   project_store=store.project_store))


def _legacy_picture(store, path):
    from . import project_video_outputs

    if not path:
        return None
    source = projects._normal(path)
    for folder in source.parents:
        if project_video_outputs.is_project_directory(folder):
            return source if folder == store.project_store.path_for_id(store.project_id) else None
    return source


def _contact_sheet(pictures):
    from PIL import Image

    width, height = (max(picture.size[axis] for picture in pictures) for axis in (0, 1))
    sheet = Image.new("RGB", (width * len(pictures), height), (12, 12, 12))
    for index, picture in enumerate(pictures):
        sheet.paste(picture.convert("RGB"), (index * width + (width - picture.width) // 2,
                                             (height - picture.height) // 2))
    return sheet


def previews(store, descriptors, *, active):
    """An ordered, bounded list of thumbnails from the opt-in turn."""
    from PIL import Image
    import av

    from . import crop, preview
    from .file_identity import version_for_file

    pictures, seen = [], set()
    for index, (facts, locator, raw_crop) in enumerate(descriptors, 1):
        if not active():
            return []
        if len(pictures) >= _MOST_PREVIEWS:
            break
        if not facts["enabled"] or facts["kind"] == "audio" or facts.get("track") == "sound":
            continue
        key = (locator, str(raw_crop), str(facts.get("trim")))
        if key in seen:
            continue
        try:
            path = _picture_path(store, locator)
            if not path or not Path(path).is_file():
                continue
            version = version_for_file(path)
            framing = crop.parse(raw_crop, "agent attachment") if raw_crop else None
            if facts["kind"] == "video":
                trim = facts.get("trim") or {}
                frames = []
                for fraction in _SAMPLE_FRACTIONS:
                    if not active():
                        return []
                    frames.append(preview._picture(path, framing, (fraction, trim.get("start"), trim.get("end"))))
                for frame in frames:
                    frame.thumbnail((_FRAME_EDGE, _FRAME_EDGE), Image.Resampling.LANCZOS)
                picture = _contact_sheet(frames)
            else:
                picture = preview._picture(path, framing)
                picture.thumbnail((_IMAGE_EDGE, _IMAGE_EDGE), Image.Resampling.LANCZOS)
            if not active():
                return []
            if version != version_for_file(path):
                continue
        except (OSError, ValueError, TypeError, IndexError, av.FFmpegError):
            # Missing, audio-only or unsupported media still has its metadata.
            continue
        seen.add(key)
        pictures.append((index, picture))
    return pictures
