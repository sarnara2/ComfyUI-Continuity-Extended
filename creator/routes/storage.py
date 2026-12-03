"""User-selected local storage; only Continuity-owned files leave core userdata."""

import asyncio
import ipaddress
import subprocess

from aiohttp import web
from server import PromptServer

from .. import folder_reveal, folders, projects, storage
from ..guard import same_origin
from .diagnostics import io_error_response

_chooser = asyncio.Lock()


def _local(request):
    try:
        peer = ipaddress.ip_address(request.remote or "")
        return peer.is_loopback or bool(getattr(peer, "ipv4_mapped", None) and peer.ipv4_mapped.is_loopback)
    except ValueError:
        return False


def _error(exc):
    filesystem = io_error_response(exc)
    if filesystem is not None:
        return filesystem
    fallback = "storage_unwritable" if isinstance(exc, OSError) else "storage_failed"
    return web.json_response({"error": str(exc), "code": getattr(exc, "code", fallback)}, status=400)


async def _work(function, *args):
    try:
        body = await asyncio.get_running_loop().run_in_executor(None, function, *args)
        return web.json_response(body, headers={"Cache-Control": "no-store"})
    except (storage.StorageError, OSError, KeyError) as exc:
        return _error(exc)


def _with_project_location(request, status):
    try:
        root = projects.for_request(request, migrate=False).root
    except projects.ProjectError:
        return status
    return {**status, "projects_root": str(root), "projects_available": root.is_dir()}


@PromptServer.instance.routes.get("/continuity/storage")
async def read_storage(request):
    return await _work(lambda: _with_project_location(request, storage.info()))


@PromptServer.instance.routes.post("/continuity/storage")
@same_origin
async def change_storage(request):
    if not _local(request):
        return web.json_response({"error": "Open ComfyUI on localhost to change this machine's saved-data folder.",
                                  "code": "storage_local_only"}, status=403)
    try:
        body = await request.json()
    except ValueError:
        return _error(storage.StorageError("Send a saved-data root path.", "storage_invalid_path"))
    if not isinstance(body, dict) or "root" not in body:
        return web.json_response({"error": "Send a saved-data root path.", "code": "storage_invalid_path"}, status=400)
    return await _work(lambda: _with_project_location(request, storage.switch_root(body["root"])))


@PromptServer.instance.routes.post("/continuity/storage/choose")
@same_origin
async def choose_storage(request):
    if not _local(request):
        return web.json_response({"error": "Open ComfyUI on localhost to choose a folder on this machine.",
                                  "code": "storage_local_only"}, status=403)
    try:
        async with _chooser:
            chosen = await asyncio.get_running_loop().run_in_executor(None, folders.choose)
        return web.json_response({"root": chosen}, headers={"Cache-Control": "no-store"})
    except (folders.FolderError, OSError, subprocess.TimeoutExpired) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/storage/reveal")
@same_origin
async def reveal_storage(request):
    if not _local(request):
        return web.json_response({"error": "Open ComfyUI on localhost to open folders on this machine.",
                                  "code": "storage_local_only"}, status=403)
    try:
        body = await request.json()
    except ValueError:
        return _error(storage.StorageError("Choose the node, project library, or saved-data folder.", "storage_invalid_path"))
    if not isinstance(body, dict) or body.get("target") not in ("node", "data", "projects"):
        return web.json_response({"error": "Choose the node, project library, or saved-data folder.", "code": "storage_invalid_path"}, status=400)
    def reveal():
        if body["target"] == "projects":
            try:
                root = projects.for_request(request, migrate=False).root
            except projects.ProjectError as exc:
                raise storage.StorageError(str(exc), "storage_invalid_path") from exc
            if not root.is_dir():
                raise storage.StorageError("The project library folder does not exist yet.", "storage_invalid_path")
            path = str(root)
        else:
            path = storage.node_root() if body["target"] == "node" else storage.root()
        folder_reveal.reveal(path)
        return {"path": path}
    return await _work(reveal)


def _legacy_file(request):
    name = request.match_info["file"]
    if not storage.valid_user_file(name):
        raise storage.StorageError("Not a Continuity user-data file.", "storage_invalid_path")
    path = PromptServer.instance.user_manager.get_request_user_filepath(request, name, create_dir=False)
    if path is None:
        raise storage.StorageError("No saved-data folder is available for this user.", "storage_invalid_path")
    return path


@PromptServer.instance.routes.get("/continuity/storage/userdata/{file}")
async def read_user(request):
    try:
        path = _legacy_file(request)
        body = await asyncio.get_running_loop().run_in_executor(None, storage.read_user, path)
        return web.json_response(body, headers={"Cache-Control": "no-store"})
    except FileNotFoundError:
        return web.json_response({"error": "No saved data exists for this file.", "code": "storage_missing"}, status=404)
    except (storage.StorageError, OSError, ValueError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/storage/userdata/{file}")
@same_origin
async def write_user(request):
    try:
        path = _legacy_file(request)
        body = await request.json()
        return await _work(lambda: (storage.write_user(path, body), {"saved": True})[1])
    except (storage.StorageError, OSError, ValueError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.delete("/continuity/storage/userdata/{file}")
@same_origin
async def delete_user(request):
    try:
        path = _legacy_file(request)
        return await _work(lambda: (storage.delete_user(path), {"deleted": True})[1])
    except (storage.StorageError, OSError, ValueError, KeyError) as exc:
        return _error(exc)
