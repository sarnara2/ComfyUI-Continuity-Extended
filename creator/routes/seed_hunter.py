"""Seed Hunter reservations. The normal, authenticated Creator queue runs each reserved slot."""

import asyncio

from aiohttp import web
from server import PromptServer

from .. import projects, seed_hunter
from ..guard import same_origin
from .projects import _body, _check_media_origin, _error, _HEADERS, _run

BASE = "/continuity/projects/{id}/seed-hunter/{card}"


@PromptServer.instance.routes.get(BASE)
async def list_runs(request):
    ids = request.match_info
    return await _run(request, lambda store: seed_hunter.list_runs(store, ids["id"], ids["card"]), migrate=False)


async def _post(request, action):
    try:
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    ids = request.match_info
    def apply(store):
        if action == "adopt":
            return seed_hunter.adopt(store, ids["id"], ids["card"], body)
        return seed_hunter.reserve(store, ids["id"], ids["card"], body, action)
    return await _run(request, apply, migrate=False)


@PromptServer.instance.routes.post(BASE + "/hunt")
@same_origin
async def hunt(request):
    return await _post(request, "preview")


@PromptServer.instance.routes.post(BASE + "/finalize")
@same_origin
async def finalize(request):
    return await _post(request, "final")


@PromptServer.instance.routes.post(BASE + "/adopt")
@same_origin
async def adopt(request):
    return await _post(request, "adopt")


@PromptServer.instance.routes.get(BASE + "/media/{run}/{slot}")
async def media(request):
    try:
        _check_media_origin(request)
        ids = request.match_info
        owner, access = request.query.get("owner"), request.query.get("access")
        if not owner or len(owner) > 256 or request.headers.get("comfy-user", owner) != owner:
            raise projects.ProjectError("This candidate video is unavailable.", "project_forbidden", 403)
        def path():
            return seed_hunter.media_file(projects.for_owner(owner, migrate=False), ids["id"], ids["card"],
                                          ids["run"], int(ids["slot"]), access)
        return web.FileResponse(await asyncio.to_thread(path), headers={**_HEADERS,
                                "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
                                "Content-Security-Policy": "sandbox; default-src 'none'"})
    except (projects.ProjectError, OSError, ValueError, KeyError, TypeError) as exc:
        return _error(exc)
