"""Local folder grants for the shared picker; original files stay read-only."""

import asyncio
from .diagnostics import io_error_response
import functools
import ipaddress
import os
import subprocess

from aiohttp import web
from server import PromptServer

import folder_paths

from .. import assets, folder_reveal, folders, preview, refmod, server_routes, storage
from ..guard import same_origin, _same_origin

_chooser = asyncio.Lock()
_registry_writes = asyncio.Lock()


def _registry(request, view=False):
    # Media elements cannot send the frontend's comfy-user header. The folder
    # listing supplies its user id; the random folder grant is still required.
    if view and request.query.get("user"):
        request = request.clone(headers={**request.headers, "comfy-user": request.query["user"]})
    path = PromptServer.instance.user_manager.get_request_user_filepath(request, folders.FILE, create_dir=False)
    if path is None:
        raise folders.FolderError("no folder storage for this user")
    return storage.user_path(path)


async def _json_work(function, *args):
    try:
        body = await asyncio.get_running_loop().run_in_executor(None, storage.serialized(function), *args)
        return web.json_response(body, headers={"Cache-Control": "no-store"})
    except (folders.FolderError, refmod.RefModError, storage.StorageError, OSError) as exc:
        filesystem = io_error_response(exc)
        if filesystem is not None:
            return filesystem
        return web.json_response({"error": str(exc)}, status=400)


def _media_origin(handler):
    @functools.wraps(handler)
    async def guarded(request):
        origin = request.headers.get("Origin")
        if request.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none") or (
                origin is not None and not _same_origin(origin, request.headers.get("Host", ""))):
            return web.json_response({"error": "that request came from another site"}, status=403)
        try:
            return await handler(request)
        except (folders.FolderError, refmod.RefModError, OSError, KeyError) as exc:
            return web.json_response({"error": str(exc)}, status=404)
    return guarded


@PromptServer.instance.routes.post("/continuity/folders/list")
@same_origin
async def list_folders(request):
    filename = _registry(request)
    user = PromptServer.instance.user_manager.get_request_user_id(request)
    local = _local_request(request)
    def listing():
        rows = folders.load(filename)
        if local and os.path.isdir(storage.default_root()):
            fixed = folders.register(filename, storage.default_root())
            rows = [{**fixed, "fixed": True}, *(row for row in rows if row["id"] != fixed["id"])]
        elif not local:
            rows = [row for row in rows if not folders.is_user_data(row)]
        return {"folders": rows, "user": user}
    return await _json_work(listing)


@PromptServer.instance.routes.post("/continuity/folders/choose")
@same_origin
async def choose_folder(request):
    return await _pick_local_folder(request)


@PromptServer.instance.routes.post("/continuity/folders/relink")
@same_origin
async def relink_folder(request):
    body = await request.json()
    if (not isinstance(body, dict) or set(body) - {"folder", "paths"}
            or not isinstance(body.get("folder"), str) or not body["folder"]):
        return web.json_response({"error": "select a registered folder to reconnect"}, status=400)
    folder_id, paths = body["folder"], body.get("paths", [])
    prefix = f"{folders.SCHEME}{folder_id}/"
    limit = len(prefix) + folders.MAX_RELATIVE + 128
    if (not isinstance(paths, list) or len(paths) > folders.MAX_ASSETS
            or any(not isinstance(token, str) or not token.startswith(prefix) or len(token) > limit for token in paths)):
        return web.json_response({"error": "send file references from the selected folder"}, status=400)
    return await _pick_local_folder(request, folder_id, paths)


def _local_request(request):
    try:
        peer = ipaddress.ip_address(request.remote or "")
        return peer.is_loopback or bool(getattr(peer, "ipv4_mapped", None) and peer.ipv4_mapped.is_loopback)
    except ValueError:
        return False


async def _pick_local_folder(request, folder_id=None, paths=()):
    if not _local_request(request):
        return web.json_response({"error": "open ComfyUI on localhost to choose a folder on this machine"}, status=403)
    try:
        loop = asyncio.get_running_loop()
        if folder_id is not None:
            def known_grant():
                return any(row["id"] == folder_id for row in folders.load(_registry(request)))
            if not await loop.run_in_executor(None, storage.serialized(known_grant)):
                raise folders.FolderError("that folder is not registered")
        async with _chooser:
            chosen = await loop.run_in_executor(None, folders.choose)
        if chosen is None:
            return web.json_response({"folder": None})
        async with _registry_writes:
            if folder_id is not None:
                return await _json_work(lambda: folders.relink(_registry(request), folder_id, chosen, paths))
            return await _json_work(lambda: {"folder": folders.register(_registry(request), chosen)})
    except (folders.FolderError, storage.StorageError, OSError, subprocess.TimeoutExpired) as exc:
        return web.json_response({"error": str(exc)}, status=400)


@PromptServer.instance.routes.post("/continuity/folders/remember")
@same_origin
async def remember_file(request):
    body = await request.json()
    if (not isinstance(body, dict) or not isinstance(body.get("path"), str)
            or not body["path"].startswith(folders.SCHEME) or len(body["path"]) > folders.MAX_RELATIVE + 256):
        return web.json_response({"error": "select a registered file"}, status=400)
    def remember():
        folders.remember(_registry(request), body["path"])
        return {"remembered": True}
    return await _json_work(remember)


@PromptServer.instance.routes.post("/continuity/folders/remove")
@same_origin
async def remove_folder(request):
    body = await request.json()
    async with _registry_writes:
        return await _json_work(lambda: (folders.remove(_registry(request), body.get("folder")), {"removed": True})[1])


@PromptServer.instance.routes.post("/continuity/folders/assets")
@same_origin
async def folder_assets(request):
    body = await request.json()
    if not isinstance(body, dict):
        return web.json_response({"error": "send the selected folder as an object"}, status=400)
    if "directory" in body and not isinstance(body["directory"], str):
        return web.json_response({"error": "send a relative directory"}, status=400)
    return await _json_work(folders.listing, _registry(request), body.get("folder"), body.get("kind"),
                            body.get("directory"))


@PromptServer.instance.routes.post("/continuity/folders/metadata")
@same_origin
async def folder_metadata(request):
    body = await request.json()
    if not isinstance(body, dict) or not isinstance(body.get("rememberFavorites", False), bool):
        return web.json_response({"error": "send the registered file paths as an object"}, status=400)
    return await _json_work(folders.metadata, _registry(request), body.get("paths"), body.get("kind"),
                            body.get("rememberFavorites", False))


@PromptServer.instance.routes.post("/continuity/folders/summaries")
@same_origin
async def folder_summaries(request):
    body = await request.json()
    if not isinstance(body, dict):
        return web.json_response({"error": "send the selected folders as an object"}, status=400)
    return await _json_work(folders.folder_summaries, _registry(request), body.get("folder"),
                            body.get("directories"))


@PromptServer.instance.routes.post("/continuity/folders/import")
@same_origin
async def import_assets(request):
    body = await request.json()
    picked = body.get("assets")
    if not isinstance(picked, list) or any(not isinstance(row, dict) for row in picked):
        return web.json_response({"error": "send the selected files as assets"}, status=400)
    filename = _registry(request)
    def copy_selected():
        return {"assets": [folders.import_file(filename, row) if str(row.get("path", "")).startswith(folders.SCHEME)
                           else row for row in picked]}
    return await _json_work(copy_selected)


@PromptServer.instance.routes.post("/continuity/folders/reveal")
@same_origin
async def reveal_folder(request):
    body = await request.json()
    filename = _registry(request)
    def reveal():
        path = folders.folder(filename, body.get("folder"))["path"]
        folder_reveal.reveal(path)
        return {"path": path}
    return await _json_work(reveal)


def _source(request, *, picture=False):
    row, _, path = folders.resolve(_registry(request, view=True), request.query.get("filename", ""))
    if picture and path.lower().endswith(refmod.EXT):
        sidecar = refmod.preview_path(path)
        if sidecar is None or not folder_paths.is_within_directory(row["path"], sidecar):
            raise folders.FolderError("the reference preview is unavailable")
        return sidecar
    return path


@PromptServer.instance.routes.get("/continuity/folders/view")
@_media_origin
async def view_file(request):
    path = await asyncio.to_thread(_source, request, picture=True)
    return web.FileResponse(path, headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})


@PromptServer.instance.routes.get("/continuity/folders/thumb")
@_media_origin
async def thumb(request):
    path = await asyncio.to_thread(_source, request, picture=True)
    crop = server_routes._query_crop(request.query.get("crop"))
    result = await preview.thumbnail(path, crop=crop, full=request.query.get("full") == "1")
    if result is None:
        return web.Response(status=404)
    return web.FileResponse(result, headers={"Content-Type": "image/webp", "Cache-Control": "no-cache"})


@PromptServer.instance.routes.get("/continuity/folders/probe")
@_media_origin
async def probe(request):
    path = await asyncio.to_thread(_source, request)
    if path.lower().endswith(refmod.EXT):
        meta = refmod.header(path)
        return web.json_response({"has_audio": False, "duration": None,
                                  "width": meta["latent_w"] * 16, "height": meta["latent_h"] * 16})
    return await _json_work(server_routes._read_header, path)


@PromptServer.instance.routes.get("/continuity/folders/peaks")
@_media_origin
async def peaks(request):
    path = await asyncio.to_thread(_source, request)
    result = await preview.waveform(path)
    return web.json_response(result or {"peaks": None}, headers={"Cache-Control": "no-cache"})
