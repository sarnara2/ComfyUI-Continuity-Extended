"""`/continuity/download`: a file, a folder or a selection, to the browser's
own Downloads folder — see `downloads.py` for why the pack needs one.

A GET, so the frontend can hand the URL to an `<a download>` and the browser
streams it to disk: a 2 GB render never passes through the page. One file is
served as itself; anything more is zipped into a temporary
file first (a zip's central directory is written last, so it cannot be
streamed as it is built without a seekable target), sent, and removed.

The paths are POSTed first and come back as a ticket, a short-lived handle on
the path list that the GET then names. The GET takes nothing else, for two
reasons: a picker selection can be a few hundred paths, past what a URL
holds; and a GET cannot be guarded (`guard.py`), so one that took paths
would let any page an `<img>` loads on zip the whole output folder to temp
as often as it liked. A ticket only comes from the guarded POST.
"""

import asyncio
import os
import secrets
import tempfile
import time
from urllib.parse import quote

from aiohttp import web
from server import PromptServer

from .. import downloads, folders, outputs, projects, storage
from ..guard import same_origin

# A ticket is fetched within a second of being made; ten minutes is for a
# browser that asks where to save before it starts the request.
TICKET_SECONDS = 600
_tickets = {}   # ticket -> (made at, paths, name, granted-folder registry)
CHUNK = 1 << 20   # bytes per read when streaming a zip back


def _disposition(filename):
    """`attachment` with the name both ways: plain for old clients, RFC 5987
    for a name with a character the plain form cannot carry."""
    plain = filename.encode("ascii", "replace").decode().replace('"', "_")
    return f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(filename)}"


def _take_ticket(ticket):
    now = time.monotonic()
    for stale in [k for k, row in _tickets.items() if now - row[0] > TICKET_SECONDS]:
        del _tickets[stale]
    found = _tickets.get(ticket)
    if found is None:
        raise downloads.DownloadError("that download has expired; press Download again")
    return found[1:]


@PromptServer.instance.routes.post("/continuity/download")
@same_origin
async def download_ticket(request):
    """{paths: [...], name?} -> {ticket}, after checking every path resolves,
    so a bad selection is refused here rather than as a broken download."""
    try:
        body = await request.json()
    except ValueError:
        return web.json_response({"error": "the request body was not JSON"}, status=400)
    if not isinstance(body, dict):
        return web.json_response({"error": "the request body must be a JSON object"}, status=400)
    paths = body.get("paths")
    if not isinstance(paths, list) or not paths or not all(isinstance(p, str) for p in paths):
        return web.json_response({"error": "paths must be a list of file names"}, status=400)
    registry = None
    try:
        if any(path.startswith(folders.SCHEME) for path in paths):
            registry = PromptServer.instance.user_manager.get_request_user_filepath(
                request, folders.FILE, create_dir=False)
            if registry is None:
                raise downloads.DownloadError("no folder storage for this user")
            registry = storage.user_path(registry)
        owner = None
        if any(path.startswith(outputs.project_video_outputs.PREFIX) for path in paths):
            owner = projects.for_request(request, migrate=False).owner
        with outputs.project_video_outputs.using_store(lambda: projects.runtime_store(owner, migrate=False)):
            for path in paths:
                downloads.resolve(path, registry)
    except (downloads.DownloadError, storage.StorageError) as exc:
        return web.json_response({"error": str(exc)}, status=404)
    ticket = secrets.token_urlsafe(16)
    _tickets[ticket] = (time.monotonic(), paths, body.get("name"), registry, owner)
    return web.json_response({"ticket": ticket})


@PromptServer.instance.routes.get("/continuity/download")
async def download(request):
    """?ticket=… -> the file, or a zip of them."""
    try:
        paths, name, registry, owner = _take_ticket(request.query.get("ticket", ""))
        with outputs.project_video_outputs.using_store(lambda: projects.runtime_store(owner, migrate=False)):
            if len(paths) == 1 and os.path.isfile(target := downloads.resolve(paths[0], registry)):
                return web.FileResponse(target, headers={
                    "Content-Disposition": _disposition(os.path.basename(target))})
            entries = downloads.plan(paths, registry)
            filename = downloads.zip_name(paths, entries, name, registry)
    except downloads.DownloadError as exc:
        return web.json_response({"error": str(exc)}, status=404)

    loop = asyncio.get_running_loop()
    handle, archive = tempfile.mkstemp(prefix="continuity-", suffix=".zip")
    os.close(handle)
    try:
        await loop.run_in_executor(None, downloads.write_zip, entries, archive)
        # Streamed by hand rather than as a FileResponse: aiohttp prepares a
        # returned FileResponse again after the handler, by which time the
        # `finally` below has removed the file it would stat.
        response = web.StreamResponse(headers={
            "Content-Type": "application/zip", "Content-Disposition": _disposition(filename)})
        response.content_length = os.path.getsize(archive)
        await response.prepare(request)
        with open(archive, "rb") as source:
            while chunk := await loop.run_in_executor(None, source.read, CHUNK):
                await response.write(chunk)
        await response.write_eof()
        return response
    finally:
        os.remove(archive)
