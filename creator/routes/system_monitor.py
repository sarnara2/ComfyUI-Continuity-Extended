"""Report host load under the rendering preview."""

import asyncio
from concurrent.futures import ThreadPoolExecutor

from aiohttp import web
from server import PromptServer

from ..system_telemetry import Monitor


_monitor = Monitor()
_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="continuity-monitor")


@PromptServer.instance.routes.get("/continuity/system-monitor")
async def system_monitor(_request):
    reading = await asyncio.get_running_loop().run_in_executor(_worker, _monitor.snapshot)
    return web.json_response(reading, headers={"Cache-Control": "no-store"})
