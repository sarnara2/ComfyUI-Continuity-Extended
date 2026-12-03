"""Load H3 Image adapters in ComfyUI or Diffusers naming conventions."""
import os
import re

from comfy_api.latest import io

from ... import lora
from .still import LORA_NODE

_BLOCK = re.compile(
    r"^(?:(?:base_model\.model|transformer|diffusion_model)\.)*"
    r"(?P<group>transformer_blocks|blocks|token_refiner\.refiner_blocks)\.(?P<index>\d+)\."
    r"(?P<layer>attn\.to_[qkv]|attn\.to_out\.0|ff\.net\.0\.proj|ff\.net\.2)\."
    r"(?P<suffix>lora_[AB](?:\.default)?(?:\.weight)?|lora_(?:up|down)\.weight|alpha|dora_scale)$"
)
_LAYERS = {"attn.to_out.0": "attn.out_proj", "ff.net.0.proj": "mlp.fc1", "ff.net.2": "mlp.fc2"}


def adapt_image_keys(model, key_map, weights):
    """Map separate Q/K/V adapters onto slices of H3's fused projection.

    Offsets preserve each branch's own rank and alpha, including LoRAs that
    adapt only one branch. Diffusers and core store the SwiGLU halves in
    opposite order, so its output-side factor is reordered too.
    """
    adapted = dict(weights)
    for key, tensor in weights.items():
        match = _BLOCK.match(key)
        if not match:
            continue
        group, index, layer, suffix = match.groups()
        block = "token_refiner.blocks" if group.startswith("token_refiner.") else "blocks"
        split = layer.startswith("attn.to_") and layer != "attn.to_out.0"
        module = f"diffusion_model.{block}.{index}." + ("attn.qkv_proj" if split else _LAYERS[layer])
        target = key_map.get(module)
        if not isinstance(target, str):
            continue
        alias = key[:-(len(suffix) + 1)]
        if alias not in key_map:
            if split:
                rows = model.get_model_object(module).weight.shape[0]
                if rows % 3:
                    raise ValueError(f"{module} cannot be split into H3 Q/K/V projections")
                width = rows // 3
                target = (target, (0, "qkv".index(layer[-1]) * width, width))
            key_map[alias] = target
        if layer == "ff.net.0.proj" and tensor.ndim and suffix.startswith(("lora_B", "lora_up", "dora_scale")):
            if tensor.shape[0] % 2:
                raise ValueError(f"Odd SwiGLU output dimension in {key}")
            adapted[key] = tensor.roll(tensor.shape[0] // 2, dims=0)
    return adapted


class ContinuityH3ImageLoRA(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id=LORA_NODE, category="Continuity/internal", is_dev_only=True,
                         inputs=[io.Model.Input("model"), io.String.Input("lora_name"),
                                 io.Float.Input("strength_model", default=1.0, min=-100.0, max=100.0)],
                         outputs=[io.Model.Output()])

    @classmethod
    def fingerprint_inputs(cls, model, lora_name, strength_model):
        stat = os.stat(lora.resolve(lora_name))
        return (stat.st_mtime_ns, stat.st_size)

    @classmethod
    def execute(cls, model, lora_name, strength_model):
        import comfy.utils

        if strength_model == 0:
            return io.NodeOutput(model)
        path = lora.resolve(lora_name)
        weights, metadata = comfy.utils.load_torch_file(path, safe_load=True, return_metadata=True)
        row = {"name": lora_name.replace("\\", "/"), "path": path, "strength": strength_model,
               "weights": weights, "metadata": metadata}
        patched = lora._apply_core(model, [row], "h3image", adapt_keys=adapt_image_keys)
        return io.NodeOutput(patched)
