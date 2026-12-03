"""One user's prompt library, shared by all of their Continuity projects."""

import asyncio
import hashlib
import os
from pathlib import Path
import re
import shutil
import tempfile
import uuid

from aiohttp import web
from server import PromptServer

from .. import projects, storage
from ..guard import same_origin
from .projects import _body, _check_media_origin, _error, _reference_source


_ROUTE = "/continuity/personal-prompt-library"
_FILE = "continuity.personal-prompt-library.json"
_HEADERS = {"Cache-Control": "no-store"}
_ID = re.compile(r"[A-Za-z0-9_-]{1,96}")
_BUCKET = re.compile(r"[a-f0-9]{24}")
_MEDIA_NAME = re.compile(r"[a-f0-9]{32}\.[a-z0-9]{2,5}")
_DEFAULT_BUCKET = hashlib.sha256(b"default").hexdigest()[:24]
_TYPES = {
    ".png": ("image", "image/png"), ".jpg": ("image", "image/jpeg"),
    ".jpeg": ("image", "image/jpeg"), ".webp": ("image", "image/webp"),
    ".avif": ("image", "image/avif"), ".gif": ("image", "image/gif"),
    ".bmp": ("image", "image/bmp"), ".mp4": ("video", "video/mp4"),
    ".webm": ("video", "video/webm"), ".mov": ("video", "video/quicktime"),
    ".m4v": ("video", "video/mp4"), ".mkv": ("video", "video/x-matroska"),
}


def _user_file(request):
    manager = PromptServer.instance.user_manager
    filename = manager.get_request_user_filepath(request, _FILE, create_dir=False)
    if not filename:
        raise projects.ProjectError("The prompt library is unavailable for this user.", "project_forbidden", 403)
    return filename


def _bucket(filename):
    return hashlib.sha256(Path(filename).parent.name.encode("utf-8")).hexdigest()[:24]


def _library_path(bucket, filename):
    if not _BUCKET.fullmatch(bucket):
        raise FileNotFoundError
    folder = "personal_prompt_library"
    if bucket != _DEFAULT_BUCKET:
        folder += f"/users/{bucket}"
    return Path(storage._safe(storage.default_root(), f"{folder}/{filename}"))


def _media_path(bucket, name, *, legacy=False):
    suffix = Path(name).suffix
    if not _BUCKET.fullmatch(bucket) or not _MEDIA_NAME.fullmatch(name) or suffix not in _TYPES:
        raise FileNotFoundError
    if legacy:
        return Path(storage._safe(storage.default_root(), f"personal_prompt_media/{bucket}/{name}"))
    return _library_path(bucket, f"media/{name}")


def _invalid():
    return projects.ProjectError("The personal prompt library data is invalid.")


def _text(value, limit):
    if not isinstance(value, str) or len(value) > limit or "\x00" in value:
        raise _invalid()
    return value


def _row(value, seen):
    if not isinstance(value, dict):
        raise _invalid()
    identifier = _text(value.get("id"), 96)
    if not _ID.fullmatch(identifier) or identifier in seen:
        raise _invalid()
    seen.add(identifier)
    star = value.get("starred_at")
    if star is not None and (type(star) is not int or not 0 <= star <= 9007199254740991):
        raise _invalid()
    return {"id": identifier, "title": _text(value.get("title", ""), 160), "starred_at": star}


def _thumbnail(value, bucket):
    if value is None:
        return None
    if not isinstance(value, dict):
        raise _invalid()
    source = _text(value.get("src"), 260)
    prefix = f"{_ROUTE}/media/{bucket}/"
    if not source.startswith(prefix):
        raise _invalid()
    try:
        path = _media_path(bucket, source[len(prefix):])
    except FileNotFoundError as exc:
        raise _invalid() from exc
    kind = _TYPES[path.suffix][0]
    if value.get("kind") != kind:
        raise _invalid()
    return {"kind": kind, "name": _text(value.get("name", ""), 260), "src": source}


def _clean(packs, bucket):
    if not isinstance(packs, list):
        raise _invalid()
    result, pack_ids, prompt_ids = [], set(), set()
    for value in packs:
        pack = _row(value, pack_ids)
        if not isinstance(value.get("prompts"), list):
            raise _invalid()
        pack["prompts"] = []
        for draft in value["prompts"]:
            prompt = _row(draft, prompt_ids)
            prompt["prompt"] = _text(draft.get("prompt", ""), 60000)
            prompt["note"] = _text(draft.get("note", ""), 60000)
            prompt["thumbnail"] = _thumbnail(draft.get("thumbnail"), bucket)
            pack["prompts"].append(prompt)
        result.append(pack)
    return result


def _copy_media(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    with source.open("rb") as stream:
        descriptor, temporary = tempfile.mkstemp(prefix=".thumbnail-", dir=target.parent)
        try:
            with os.fdopen(descriptor, "wb") as output:
                shutil.copyfileobj(stream, output, 1024 * 1024)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, target)
        finally:
            Path(temporary).unlink(missing_ok=True)


def _collect_legacy_media(document, bucket):
    names = {row["thumbnail"]["src"].rsplit("/", 1)[-1] for pack in document["packs"]
             for row in pack["prompts"] if row["thumbnail"]}
    for name in names:
        target = _media_path(bucket, name)
        if target.is_file():
            continue
        legacy = _media_path(bucket, name, legacy=True)
        if legacy.is_file():
            _copy_media(legacy, target)


@storage.serialized
def _load(filename):
    bucket = _bucket(filename)
    path = _library_path(bucket, "library.json")
    try:
        current = projects._read(path)
        migrated = False
    except FileNotFoundError:
        try:
            current = storage.read_user(filename)
        except FileNotFoundError:
            return {"revision": 0, "packs": []}
        migrated = True
    if not isinstance(current, dict) or type(current.get("revision")) is not int or current["revision"] < 0:
        raise _invalid()
    document = {"revision": current["revision"], "packs": _clean(current.get("packs"), bucket)}
    if migrated:
        _collect_legacy_media(document, bucket)
        projects._write(path, document)
    return document


@storage.serialized
def _save(filename, body):
    current = _load(filename)
    revision = body.get("revision")
    if type(revision) is not int or revision < 0:
        raise _invalid()
    if revision != current["revision"]:
        raise projects.ProjectError("The prompt library changed. Reopen it and try again.",
                                    "project_conflict", 409)
    bucket = _bucket(filename)
    document = {"revision": revision + 1, "packs": _clean(body.get("packs"), bucket)}
    _collect_legacy_media(document, bucket)
    projects._write(_library_path(bucket, "library.json"), document)
    return document


def _copy_thumbnail(request, filename, path):
    if not isinstance(path, str) or not path or len(path) > 4096:
        raise _invalid()
    store = projects.for_request(request, migrate=False)
    source = projects._normal(_reference_source(request, store, path))
    kind = _TYPES.get(source.suffix.lower())
    if kind is None:
        raise projects.ProjectError("Choose an image or video for the thumbnail.")
    if not source.is_file():
        raise FileNotFoundError
    bucket = _bucket(filename)
    name = uuid.uuid4().hex + source.suffix.lower()
    target = _media_path(bucket, name)
    _copy_media(source, target)
    display = path.removesuffix(" [continuity-output]").removesuffix(" [output]").removesuffix(" [input]")
    display = display.replace("\\", "/").rsplit("/", 1)[-1][:260] or source.name[:260]
    return {"thumbnail": {"kind": kind[0], "name": display, "src": f"{_ROUTE}/media/{bucket}/{name}"}}


@PromptServer.instance.routes.get(_ROUTE)
async def read_library(request):
    try:
        _check_media_origin(request)
        result = await asyncio.to_thread(_load, _user_file(request))
        return web.json_response(result, headers=_HEADERS)
    except (ValueError, OSError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.put(_ROUTE)
@same_origin
async def write_library(request):
    try:
        body = await _body(request)
        result = await asyncio.to_thread(_save, _user_file(request), body)
        return web.json_response(result, headers=_HEADERS)
    except (ValueError, OSError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post(_ROUTE + "/media")
@same_origin
async def copy_thumbnail(request):
    try:
        body = await _body(request)
        result = await asyncio.to_thread(_copy_thumbnail, request, _user_file(request), body.get("path"))
        return web.json_response(result, headers=_HEADERS)
    except (ValueError, OSError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.get(_ROUTE + "/media/{bucket}/{filename}")
async def thumbnail(request):
    try:
        _check_media_origin(request)
        bucket, name = request.match_info["bucket"], request.match_info["filename"]
        path = _media_path(bucket, name)
        if not path.is_file():
            path = _media_path(bucket, name, legacy=True)
        if not path.is_file():
            raise FileNotFoundError
        return web.FileResponse(path, headers={"Content-Type": _TYPES[path.suffix][1],
            "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin"})
    except (ValueError, OSError) as exc:
        return _error(exc)
