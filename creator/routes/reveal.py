"""The picker's Open folder: the OS's own file manager on one of its shelves (#23)."""

import asyncio
import os

from aiohttp import web
from server import PromptServer

from .. import assets, folder_reveal, outputs, projects
from ..guard import same_origin


@PromptServer.instance.routes.post("/continuity/reveal")
@same_origin
async def reveal_folder(request):
    """Open a folder the picker browses in the operating system's file manager.

    On the machine ComfyUI runs on — which is the only machine this process
    can open anything on, and is not always the one the browser is on. So the
    answer carries the path either way: on a local install the window comes up
    and the path is a caption; on a remote one nothing comes up, the reply
    says so, and the path is the thing you actually wanted (#23).

    Open Continuity's output by default. An old-only shelf can still be opened,
    and callers can name the legacy root when both contain the same shelf.
    """
    body = await request.json()
    root_name = body.get("root")
    root = assets.picker_root(root_name)
    if root is None:
        return web.json_response({"error": "not a folder the picker browses"}, status=400)
    subfolder = assets.clean_subfolder(body.get("subfolder", ""))
    if subfolder is None:
        return web.json_response({"error": "bad folder name"}, status=400)
    if root_name == "output" and not subfolder:
        try:
            await asyncio.to_thread(lambda: os.makedirs(root, exist_ok=True))
        except OSError:
            return web.json_response({"error": "could not open the output folder"}, status=400)
    target = assets.picker_path(root, subfolder, output=root_name in {"output", "legacy-output"})
    if root_name == "output" and subfolder.startswith(outputs.project_video_outputs.PREFIX):
        try:
            studio = projects.for_request(request, migrate=False)
            checked, local = outputs.project_video_outputs.rooted(subfolder + "/video.mp4", project_store=studio)
            target = os.fspath(projects._child(checked, os.path.dirname(local)))
        except (ValueError, OSError):
            target = None
    elif root_name == "output" and subfolder and not os.path.lexists(os.path.join(root, subfolder)):
        target = assets.picker_path(assets.picker_root("legacy-output"), subfolder, output=True)
    if target is None or not os.path.isdir(target):
        return web.json_response({"error": "no such folder"}, status=404)
    try:
        # Explorer can reuse a minimized window. Restore/raise that window,
        # without blocking ComfyUI's event loop while the shell opens it.
        await asyncio.get_running_loop().run_in_executor(None, folder_reveal.reveal, target)
    except OSError as exc:
        # No file manager to hand it to — a headless box, a container. The
        # path is still the answer.
        return web.json_response({"error": f"this machine has no file manager to open it in ({exc})",
                                  "path": target}, status=501)
    return web.json_response({"path": target})
