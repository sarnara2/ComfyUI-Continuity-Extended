"""Capture only H3 LoRA basis sidecars after the family's normal loader."""
from comfy_api.latest import io

from ...h3lora import sidecars


class MiniMaxH3LoraBasis(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="MiniMaxH3LoraBasis",
            category="continuity/internal",
            inputs=[io.Model.Input("model"), io.String.Input("checkpoint")],
            outputs=[io.Model.Output()],
        )

    @classmethod
    def execute(cls, model, checkpoint):
        return io.NodeOutput(sidecars.capture(model, checkpoint))


NODES = [MiniMaxH3LoraBasis]
