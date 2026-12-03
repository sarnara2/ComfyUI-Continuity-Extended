"""Serve local preparation evidence; opening this route never runs a model."""

import asyncio

from aiohttp import web
from server import PromptServer

from .. import reference_inputs


@PromptServer.instance.routes.get("/continuity/reference-inputs/{key}")
async def reference_input_record(request):
    try:
        record = await asyncio.to_thread(reference_inputs.read, request.match_info["key"])
        return web.json_response(record, headers={"Cache-Control": "no-store"})
    except (ValueError, OSError):
        raise web.HTTPNotFound()


@PromptServer.instance.routes.get("/continuity/reference-inputs/{key}/{filename}")
async def reference_input_image(request):
    try:
        path = reference_inputs.image_path(request.match_info["key"], request.match_info["filename"])
        if not path.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Cache-Control": "no-store"})
    except (ValueError, OSError):
        raise web.HTTPNotFound()
