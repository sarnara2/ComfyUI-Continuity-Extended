"""Resolve the window signature for a Window Director action."""

import asyncio
import json

from aiohttp import web
from server import PromptServer

from ..guard import same_origin


@PromptServer.instance.routes.post("/continuity/window-director/plan")
@same_origin
async def director_plan(request):
    from ..creator_node import _render

    try:
        body = await request.json()
        if not isinstance(body, dict) or not isinstance(body.get("piece"), dict):
            raise ValueError("Send a Window Director timeline.")
        samples = body.get("widgets") or {}
        if not isinstance(samples, dict):
            raise ValueError("The sampling settings are invalid.")
        result = await asyncio.to_thread(
            _render, json.dumps(body["piece"], ensure_ascii=False),
            int(samples.get("seed", 0)), int(samples.get("steps", 6)),
            float(samples.get("cfg", 1)), str(samples.get("sampler_name", "lcm")),
            str(samples.get("scheduler", "simple")), samples.get("block_cache", "off"),
            bool(samples.get("spectrum", False)), float(samples.get("spectrum_blend", 0.5)),
            "continuity-director", director_plan=True,
            **{key: samples[key] for key in ("shift_video", "shift_audio", "sage", "attention", "chunk_ffn", "fp16_accumulation")
               if key in samples},
        )
    except (ValueError, OSError, RuntimeError, TypeError) as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=422)
    return web.json_response(result)
