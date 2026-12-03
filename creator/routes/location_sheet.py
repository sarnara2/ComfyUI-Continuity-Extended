"""Build a place's selected views as one Comfy job and read its saved outputs."""

import asyncio
from pathlib import Path
import re
import stat
import uuid

from aiohttp import web
import folder_paths
from server import PromptServer

from .. import jobs, location_sheet, outputs, projects, project_video_outputs, storage
from ..guard import same_origin
from .diagnostics import io_error_response

_RUN_ID = re.compile(r"[0-9a-f]{32}")
_OUTPUT = re.compile(r"([a-z]+(?:-[a-z0-9]+)?)_[0-9]{5,}_\.(png|mp4)")
_CURSOR = re.compile(r"([0-9]{1,20}):([0-9a-f]{32})")
_PAGE_RUNS = 16
_NO_CACHE = {"Cache-Control": "no-store"}


def _shelf(legacy):
    if legacy:
        return folder_paths.get_output_directory(), location_sheet.LEGACY_OUTPUT_FOLDER
    return outputs.directory(), location_sheet.OUTPUT_FOLDER


def _run_folder(name, *, legacy=False):
    if not isinstance(name, str) or not _RUN_ID.fullmatch(name):
        raise ValueError("Choose a valid location sheet run.")
    root, shelf = _shelf(legacy)
    relative = f"{shelf}/{name}"
    return relative, Path(storage._safe(root, relative))


def _entries(directory):
    try:
        yield from directory.iterdir()
    except (FileNotFoundError, NotADirectoryError):
        return


def _entry_stat(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        return None
    return info


def _files_in(name, *, legacy):
    relative, directory = _run_folder(name, legacy=legacy)
    for item in _entries(directory):
        match = _OUTPUT.fullmatch(item.name)
        if match is None:
            continue
        view, extension = match.groups()
        if (view == "video") != (extension == "mp4"):
            continue
        try:
            order = location_sheet.view_order(view) if view != "video" else float("inf")
        except ValueError:
            continue
        info = _entry_stat(item)
        if info is None or not stat.S_ISREG(info.st_mode):
            continue
        yield (order, item.name), {"kind": "video" if view == "video" else "image", "view": view,
                                   "filename": item.name, "subfolder": relative, "type": "output",
                                   **({} if legacy else {"continuity_output": True})}


def _files(name, shelves=(False, True)):
    files = {}
    for legacy in sorted(shelves):
        for key, descriptor in _files_in(name, legacy=legacy):
            files.setdefault(key, descriptor)
    return [files[key] for key in sorted(files)]


def _library(cursor=None):
    after = None
    if cursor is not None:
        match = _CURSOR.fullmatch(cursor)
        if not match:
            raise ValueError("Invalid location sheet results cursor.")
        after = (int(match[1]), match[2])

    # Directory mtimes allow paging by run without reading every output file.
    runs = {}
    for legacy in (False, True):
        root, shelf = _shelf(legacy)
        directory = Path(storage._safe(root, shelf))
        for entry in _entries(directory):
            if not _RUN_ID.fullmatch(entry.name):
                continue
            info = _entry_stat(entry)
            if info is not None and stat.S_ISDIR(info.st_mode):
                runs.setdefault(entry.name, {})[legacy] = info.st_mtime_ns

    ordered = sorted(((max(stamps.values()), name) for name, stamps in runs.items()), reverse=True)
    files = []
    page = []
    for key in ordered:
        if after is not None and key >= after:
            continue
        timestamp, name = key
        rows = _files(name, runs[name])
        if not rows:
            continue
        if len(page) == _PAGE_RUNS:
            return {"files": files, "next_cursor": page[-1]}
        page.append(f"{timestamp}:{name}")
        files.extend({**row, "run": name, "run_mtime": timestamp / 1_000_000_000} for row in rows)
    return {"files": files, "next_cursor": None}


def _prepare(request, body, name):
    _run_folder(name)  # Reject a redirected output shelf before queuing any work.
    images = [body.get("source")]
    rows = body.get("views")
    if isinstance(rows, list):
        images.extend(row.get("guide") for row in rows if isinstance(row, dict))
    store = None
    if any(isinstance(name, str) and name.strip().startswith("project-ref:") for name in images):
        store = projects.for_request(request, migrate=False)
        with project_video_outputs.using_store(lambda: store):
            graph, plan = location_sheet.build(body, name)
    else:
        graph, plan = location_sheet.build(body, name)
    return graph, plan, store


def _error(exc):
    filesystem = io_error_response(exc)
    if filesystem is not None:
        return filesystem
    if isinstance(exc, projects.ProjectError):
        return web.json_response({"error": str(exc), "code": exc.code}, status=exc.status)
    return web.json_response({"error": str(exc)}, status=400)


async def _capabilities(models=None):
    try:
        available = await asyncio.to_thread(location_sheet.capabilities, models)
        return web.json_response(available, headers=_NO_CACHE)
    except (OSError, ValueError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/location_sheet/capabilities")
@same_origin
async def selected_capabilities(request):
    try:
        body = await request.json()
        if not isinstance(body, dict) or not isinstance(body.get("models"), dict):
            raise ValueError("Choose the H3 Image weights in PreStage.")
    except ValueError as exc:
        return _error(exc)
    return await _capabilities(body["models"])


@PromptServer.instance.routes.get("/continuity/location_sheet/capabilities")
async def capabilities(request):
    return await _capabilities()


@PromptServer.instance.routes.post("/continuity/location_sheet/run")
@same_origin
async def run(request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("The location sheet request must be an object.")
        client = body.get("client_id")
        if client is not None and (not isinstance(client, str) or len(client) > 256):
            raise ValueError("Invalid ComfyUI client ID.")
        name = uuid.uuid4().hex
        graph, plan, store = await asyncio.to_thread(_prepare, request, body, name)
        required = [view["node_id"] for view in plan["views"]]
        if plan["video_node"] is not None:
            required.append(plan["video_node"])
        prompt_id = await jobs.enqueue(graph, client, required_outputs=required, project_store=store)
        return web.json_response({"name": name, "prompt_id": prompt_id, **plan}, headers=_NO_CACHE)
    except (OSError, ValueError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/location_sheet/results")
@same_origin
async def results(request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("Choose a valid location sheet run.")
        files = await asyncio.to_thread(_files, body.get("name"))
        return web.json_response({"files": files}, headers=_NO_CACHE)
    except (OSError, ValueError) as exc:
        return _error(exc)


@PromptServer.instance.routes.get("/continuity/location_sheet/library")
async def library(request):
    try:
        page = await asyncio.to_thread(_library, request.query.get("cursor"))
        return web.json_response(page, headers=_NO_CACHE)
    except (OSError, ValueError) as exc:
        return _error(exc)
