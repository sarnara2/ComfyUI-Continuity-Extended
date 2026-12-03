"""The PreStage sheet studio and archived Builder results."""

import asyncio
import ipaddress
import json
import subprocess

from aiohttp import web
from server import PromptServer

from .. import jobs, settings, sheet, sheet_image
from ..guard import same_origin
from .diagnostics import io_error_response

_chooser = asyncio.Lock()


def _error(exc):
    filesystem = io_error_response(exc)
    if filesystem is not None:
        return filesystem
    return web.json_response({"error": str(exc)}, status=400)


def _builder_routes():
    routes = {(route.method, route.path) for route in PromptServer.instance.routes}
    return ("GET", "/h3-character-sheet") in routes and ("POST", "/h3-character-sheet/action") in routes


@PromptServer.instance.routes.get("/continuity/sheet/capabilities")
async def capabilities(request):
    try:
        result = await asyncio.get_running_loop().run_in_executor(None, sheet.capabilities)
        if result["available"] and not _builder_routes():
            result.update(available=False, reason="builder_routes_missing")
        return web.json_response(result, headers={"Cache-Control": "no-store"})
    except (sheet.SheetError, KeyError, TypeError, AttributeError) as exc:
        return web.json_response({"installed": True, "available": False,
                                  "reason": "builder_incompatible", "error": str(exc)})


@PromptServer.instance.routes.post("/continuity/sheet/run")
@same_origin
async def run(request):
    try:
        body = await request.json()
        if not _builder_routes():
            raise sheet.SheetError("builder_routes_missing")
        loop = asyncio.get_running_loop()
        graph, plan = await loop.run_in_executor(None, sheet.build, body)
        await loop.run_in_executor(None, sheet.prepare_run, plan["name"])
        prompt_id = await jobs.enqueue(graph, body.get("client_id"))
        return web.json_response({"prompt_id": prompt_id, **plan})
    except jobs.JobError as exc:
        return web.json_response({"error": str(exc)}, status=500)
    except (json.JSONDecodeError, sheet.SheetError, OSError, ValueError, TypeError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/sheet/results")
@same_origin
async def results(request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise sheet.SheetError("select a Continuity sheet run")
        loop = asyncio.get_running_loop()
        published = await loop.run_in_executor(None, sheet.publish_run, body.get("name"))
        return web.json_response({"files": published}, headers={"Cache-Control": "no-store"})
    except (OSError, ValueError, TypeError) as exc:
        return _error(exc)


async def _export(request, source_for, copy_for=None):
    try:
        peer = ipaddress.ip_address(request.remote or "")
        local = peer.is_loopback or (isinstance(peer, ipaddress.IPv6Address) and
                                    bool(peer.ipv4_mapped and peer.ipv4_mapped.is_loopback))
    except ValueError:
        local = False
    if not local:
        return web.json_response({"error": "open ComfyUI on localhost to save on this machine"}, status=403)
    try:
        body = await request.json()
        loop = asyncio.get_running_loop()
        source = await loop.run_in_executor(None, source_for, body)
        title = body.get("title", "Save sheet PNG")
        if not isinstance(title, str):
            raise sheet.SheetError("the dialog title must be text")
        async with _chooser:
            destination = await loop.run_in_executor(None, sheet.choose_save, source.name, title)
        if destination is None:
            return web.json_response({"cancelled": True})
        if copy_for is not None:
            return web.json_response(await loop.run_in_executor(None, copy_for, body, destination))
        # The source may have been recomposed while the native dialog was open.
        source = await loop.run_in_executor(None, source_for, body)
        return web.json_response(await loop.run_in_executor(None, sheet.export_copy, source, destination))
    except (json.JSONDecodeError, sheet.SheetError, OSError, subprocess.TimeoutExpired, ValueError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/sheet/export")
@same_origin
async def export(request):
    return await _export(request, sheet.export_source)


@PromptServer.instance.routes.get("/continuity/sheet/image/capabilities")
async def image_capabilities(request):
    result = await asyncio.to_thread(lambda: sheet_image.capabilities(settings.load()["sheet_defaults"]))
    return web.json_response(result, headers={"Cache-Control": "no-store"})


@PromptServer.instance.routes.post("/continuity/sheet/image/plan")
@same_origin
async def image_plan(request):
    try:
        return web.json_response(sheet_image.plan(await request.json()))
    except (ValueError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/sheet/image/run")
@same_origin
async def image_run(request):
    try:
        body = await request.json()
        loop = asyncio.get_running_loop()
        graph, plan = await loop.run_in_executor(None, sheet_image.build, body)
        prompt_id = await jobs.enqueue(graph, body.get("client_id"))
        return web.json_response({"prompt_id": prompt_id, **plan})
    except jobs.JobError as exc:
        return web.json_response({"error": str(exc)}, status=500)
    except (OSError, ValueError, TypeError, KeyError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/sheet/image/results")
@same_origin
async def image_results(request):
    from .. import sheet_image_output

    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise sheet.SheetError("select a Continuity sheet run")
        loop = asyncio.get_running_loop()
        name = body.get("name")
        result = await loop.run_in_executor(None, sheet_image_output.results, name)
        if body.get("prompt_id") and result["files"]:
            await asyncio.to_thread(sheet_image_output.record_history_time, name, body["prompt_id"],
                                    PromptServer.instance.prompt_queue)
        return web.json_response(result, headers={"Cache-Control": "no-store"})
    except (OSError, ValueError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.get("/continuity/sheet/image/library")
async def image_library(request):
    from .. import projects, sheet_image_output

    try:
        def read():
            return sheet_image_output.library(store=projects.for_request(request, migrate=False),
                                              query=request.query.get("query", ""),
                                              from_ms=request.query.get("from_ms"), until_ms=request.query.get("until_ms"),
                                              cursor=request.query.get("cursor"), limit=request.query.get("limit", 24))
        page = await asyncio.to_thread(read)
        return web.json_response(page, headers={"Cache-Control": "no-store"})
    except (OSError, ValueError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/sheet/image/delete")
@same_origin
async def image_delete(request):
    from comfy.cli_args import args

    from .. import projects, sheet_image_output

    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise sheet.SheetError("select a Continuity sheet run")
        store = projects.for_request(request, migrate=False)
        result = await asyncio.to_thread(sheet_image_output.delete_run, body.get("name"), store,
                                         keep_files=getattr(args, "multi_user", False))
        return web.json_response(result, headers={"Cache-Control": "no-store"})
    except (OSError, ValueError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/sheet/image/export")
@same_origin
async def image_export(request):
    from .. import sheet_image_output

    return await _export(request, sheet_image_output.export_source, sheet_image_output.export_copy)
