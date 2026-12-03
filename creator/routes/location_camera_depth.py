"""A small, optional near-white depth image for the location camera's photo mesh."""

import asyncio
from pathlib import PureWindowsPath
import threading

from aiohttp import web
from server import PromptServer

from .. import jobs, media, project_video_outputs
from ..guard import same_origin
from ..location_sheet import image_name

_preview_lock = threading.Lock()
_weights = ("depth_anything_3_mono_large.safetensors", "depth_anything_3_base.safetensors",
            "depth_anything_3_small.safetensors", "depth_anything_3_metric_large.safetensors")


def _depth_image(source, crop=None):
    from .. import bench, control, crop as framing

    path = media.resolve(image_name(source))
    installed = {PureWindowsPath(name).name.lower(): name
                 for name in bench.files(("geometry_estimation",))}
    model = next((installed[name] for name in _weights if name in installed), None)
    if not model:
        return web.Response(status=204)
    if not _preview_lock.acquire(blocking=False):
        return web.json_response({"busy": True}, status=409)
    try:
        refused = jobs.refuse_if_busy()
        if refused is not None:
            return refused
        frame = bench.open_image(path)
        window = framing.parse(crop)
        if window:
            import numpy as np
            from PIL import Image
            frame = np.asarray(framing.pil(Image.fromarray(frame), window))
        frame = bench.fit(frame, bench.PREVIEW_LONG_EDGE)
        depth = control.trace(frame, "depth", {"model": model, "detail": 392, "sky": True,
                                               "steady": False, "invert": False})
        data, _ = bench.png(depth[..., 0])
        return web.Response(body=data, content_type="image/png", headers={"Cache-Control": "private, no-store"})
    finally:
        _preview_lock.release()


@PromptServer.instance.routes.post("/continuity/location_sheet/camera_depth")
@same_origin
@project_video_outputs.for_request
async def camera_depth(request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("Choose a location photograph.")
        return await asyncio.to_thread(_depth_image, body.get("source"), body.get("crop"))
    except (ValueError, OSError) as exc:
        return web.json_response({"error": str(exc)}, status=400)
