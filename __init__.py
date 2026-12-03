"""What ComfyUI loads. The pack itself is `creator/`.

Everything used to sit here, at the root of the clone, which put thirty-four
modules in the same listing as the README, the tests, the docs and the vendored
tools — and gave the code no boundary to be inside of. It is a package now, and
this file is what ComfyUI still finds: the entry point it imports, the two
route modules that register themselves, and where the frontend lives.

Two things deliberately did *not* move. `locales/` stays at the root because
ComfyUI reads it from the custom-node directory itself rather than from any
module (`app/custom_node_manager.py`), so a translation filed under `creator/`
would be a translation nobody loads. And the node class ids inside are frozen
whatever the directories do — they are what saved workflows name.
"""

from .creator import refine_routes  # noqa: F401  (registers /continuity/refine)
from .creator import server_routes  # noqa: F401  (registers /continuity/assets)
from .creator.creator_node import comfy_entrypoint  # noqa: F401
from .creator.routes import answers  # noqa: F401  (registers /continuity/answers)
from .creator.routes import blockout  # noqa: F401  (registers /continuity/blockout)
from .creator.routes import chat  # noqa: F401  (registers /continuity/chat)
from .creator.routes import control  # noqa: F401  (registers /continuity/control)
from .creator.routes import director  # noqa: F401  (registers /continuity/director)
from .creator.routes import download  # noqa: F401  (registers /continuity/download)
from .creator.routes import families  # noqa: F401  (registers /continuity/families)
from .creator.routes import folders  # noqa: F401  (registers /continuity/folders)
from .creator.routes import forge  # noqa: F401  (registers /continuity/forge)
from .creator.routes import lift  # noqa: F401  (registers /continuity/lift)
from .creator.routes import neural  # noqa: F401  (registers /continuity/neural)
from .creator.routes import window_director  # noqa: F401
from .creator.routes import projects  # noqa: F401  (registers /continuity/projects)
from .creator.routes import personal_prompt_library  # noqa: F401
from .creator.routes import prompt_editor  # noqa: F401  (registers /continuity/prompt-editor)
from .creator.routes import plate  # noqa: F401  (registers /continuity/plate)
from .creator.routes import refmod  # noqa: F401  (registers /continuity/refmod)
from .creator.routes import reference_inputs  # noqa: F401  (reference preparation evidence)
from .creator.routes import lora_diagnostics  # noqa: F401  (last LoRA application report)
from .creator.routes import render  # noqa: F401  (registers /continuity/render)
from .creator.routes import reveal  # noqa: F401  (registers /continuity/reveal)
from .creator.routes import sheet  # noqa: F401  (registers /continuity/sheet)
from .creator.routes import location_sheet  # noqa: F401
from .creator.routes import location_camera_depth  # noqa: F401
from .creator.routes import seed_hunter  # noqa: F401
from .creator.routes import storage  # noqa: F401  (registers /continuity/storage)
from .creator.routes import system_monitor  # noqa: F401  (registers /continuity/system-monitor)
from .creator.routes import upscale  # noqa: F401  (registers /continuity/upscale)
from .creator.routes import voice_clone  # noqa: F401  (registers /continuity/voice-clone)

WEB_DIRECTORY = "./web"

__all__ = ["comfy_entrypoint", "WEB_DIRECTORY"]
