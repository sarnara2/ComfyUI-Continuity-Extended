"""Expose actual LoRA application records without loading weights or models."""
from aiohttp import web
import folder_paths
from server import PromptServer

from .. import lora_diagnostics


@PromptServer.instance.routes.get("/continuity/lora_application")
async def lora_application(request):
    name = request.query.get("name", "")
    path = folder_paths.get_full_path("loras", name)
    if path is None:
        raise web.HTTPNotFound()
    try:
        application = lora_diagnostics.latest(name, path)
    except OSError:
        raise web.HTTPNotFound()
    return web.json_response({"application": application})
