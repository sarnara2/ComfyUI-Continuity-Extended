"""Optional H3 VSA through ComfyUI's BlockSparseAttention implementation.

No attention maths are copied here. Core owns video-cube tiling, the exact
text/reference/audio prefix, and dense fallback outside the selected window.
This adapter supplies validated gates through reversible MODEL object patches
and refuses incompatible patches instead of silently replacing them.
"""

import math
import os
import re
import uuid

from comfy_api.latest import io


_KEY = "continuity_h3_vsa"
_GATE_KEY = re.compile(
    r"^(?:diffusion_model\.blocks|blocks|transformer_blocks)\.(\d+)"
    r"\.attn\.to_gate_compress\.(?:weight|set_weight)$")


def options(raw):
    """Node kwargs shared by graph and direct sampling; validate before work."""
    out = {
        "gate": str(raw.get("gate", "")).strip(),
        "keep_percent": float(raw.get("keep_percent", 10)),
        "start_percent": float(raw.get("start_percent", 0.2)),
        "end_percent": float(raw.get("end_percent", 1)),
        "min_tokens": int(raw.get("min_tokens", 12288)),
        "dense_blocks": str(raw.get("dense_blocks", "")).strip(),
    }
    if not all(math.isfinite(out[k]) for k in ("keep_percent", "start_percent", "end_percent")):
        raise ValueError("VSA percentages must be finite numbers.")
    if not 0.5 <= out["keep_percent"] <= 95:
        raise ValueError("VSA keep percent must be between 0.5 and 95.")
    if not 0 <= out["start_percent"] < out["end_percent"] <= 1:
        raise ValueError("VSA start must be earlier than end, between 0 and 1.")
    if not 0 <= out["min_tokens"] <= 1 << 20:
        raise ValueError("VSA minimum tokens must be between 0 and 1048576.")
    if out["dense_blocks"] and not re.fullmatch(
            r"\s*\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*\s*", out["dense_blocks"]):
        raise ValueError("VSA dense blocks must be numbers or ranges, for example: 0, 1, 47-49.")
    return out


def _check_existing_patches(model, dense_backend, attention):
    transformer = model.model_options.get("transformer_options", {})
    if transformer.get(_KEY) or transformer.get("patches_replace", {}).get("dit"):
        raise ValueError(
            "VSA needs unmodified H3 block replacements. Remove the existing sparse, "
            "FirstBlockCache, Spectrum, or other DiT replacement patch, or turn VSA off.")
    if any(re.search(r"\.attn(?:\.forward)?$", key) for key in model.object_patches):
        raise ValueError(
            "VSA cannot replace an H3 attention forward already patched by VDN or Sage. "
            "Use default or Kitchen attention, or turn VSA off.")
    override = transformer.get("optimized_attention_override")
    if override is not None:
        # Core's ModelAttentionBackend installs a closure over the selected
        # attention callable. Only the actual Kitchen callable is allowed;
        # a saved setting saying 'kitchen' does not make a foreign override safe.
        kitchen = attention.get_attention_function("comfy_kitchen_int8", None)
        cells = getattr(override, "__closure__", None) or ()
        if dense_backend != "kitchen" or kitchen is None or not any(
                cell.cell_contents is kitchen for cell in cells):
            raise ValueError(
                "VSA found an incompatible attention override. Use the default "
                "attention backend or ComfyUI's Kitchen dense fallback.")


def _external_gates(name, blocks, hidden_size, torch, ops, utils):
    from .lora import resolve

    # Do not put these large tensors in the LoRA cache. The patched model owns
    # their lifetime, and core's manual-cast layers handle loading/offloading.
    state = utils.load_torch_file(resolve(name), safe_load=True)
    weights = {}
    for key, weight in state.items():
        match = _GATE_KEY.fullmatch(key)
        if match is None:
            continue
        index = int(match[1])
        if index in weights:
            raise ValueError(f"VSA gate file contains duplicate weights for block {index}.")
        if not isinstance(weight, torch.Tensor) or weight.ndim != 2 or not weight.is_floating_point():
            raise ValueError(f"VSA gate block {index} must contain a floating-point weight matrix.")
        weights[index] = weight
    expected = set(range(len(blocks)))
    if set(weights) != expected:
        missing = sorted(expected - weights.keys())
        extra = sorted(weights.keys() - expected)
        raise ValueError(
            f"VSA needs one trained gate per H3 block ({len(blocks)} total). "
            f"Missing blocks: {missing}; unexpected blocks: {extra}. "
            "Select a compatible VSA gate file, not a regular turbo LoRA.")
    gates = []
    for index, block in enumerate(blocks):
        weight = weights[index]
        inner = block.attn.heads * block.attn.head_dim
        shape = (inner, hidden_size)
        if tuple(weight.shape) != shape:
            raise ValueError(
                f"VSA gate block {index} has shape {tuple(weight.shape)}, expected {shape}.")
        gate = ops.manual_cast.Linear(hidden_size, inner, bias=False, device="cpu", dtype=torch.bfloat16)
        # assign=True avoids a second full-size copy of a multi-gigabyte gate file.
        gate.load_state_dict({"weight": weight.to(device="cpu", dtype=torch.bfloat16)}, assign=True)
        gates.append(gate)
    return gates


def _guarded_block(native, block, index, patch, torch):
    """Keep intentional dense fallbacks; fail clearly for unsupported execution."""
    def run(args, extra):
        image = args["img"]
        transformer = args["transformer_options"]
        layout = transformer.get("minimax_h3_layout")
        reason = None
        if image.device.type != "cuda" or image.dtype != torch.bfloat16:
            reason = (
                "H3 VSA requires CUDA and BF16 compute. Quantized weights are allowed "
                "when their compute dtype is BF16. Use BF16 compute or turn VSA off.")
        elif layout is None or layout.seq_len != image.shape[0] or args["rope_freqs"] is None:
            reason = (
                "VSA cannot identify H3's reference/audio prefix for this model call. "
                "Update ComfyUI or turn VSA off; references and audio must remain protected.")
        elif block.attn.to_gate_compress is None:
            reason = "VSA's trained gates are not active. Select a compatible gate file or turn VSA off."
        # Core already checks the sigma window. Do not read its GPU scalar a
        # second time on every healthy block just to repeat that decision.
        if reason is not None and patch.dense_reason(transformer, image.shape[0], index) is None:
            raise ValueError(reason)
        return native(args, extra)
    return run


def apply(model, gate="", keep_percent=10, start_percent=0.2, end_percent=1,
          min_tokens=12288, dense_blocks="", dense_backend="default"):
    # Optional core/backend imports happen only for an explicitly enabled VSA
    # node. An older ComfyUI can still load and use Continuity with VSA off.
    try:
        import torch
        import comfy.ops
        import comfy.utils
        import comfy.model_management
        import comfy.patcher_extension
        import comfy.ldm.modules.attention
        from comfy_extras import nodes_sparse_attention as sparse
    except ImportError as exc:
        raise ValueError(
            "VSA needs ComfyUI's BlockSparseAttention and a compatible comfy-kitchen "
            "Sol-Attn backend. Update those components or turn VSA off.") from exc

    required = ("SparseAttnPatch", "install_override", "make_h3_block_patch", "MiniMaxH3Model", "ck")
    if any(not hasattr(sparse, name) for name in required):
        raise ValueError("This ComfyUI lacks the required H3 VSA API. Update ComfyUI or turn VSA off.")

    values = options({"gate": gate, "keep_percent": keep_percent,
                      "start_percent": start_percent, "end_percent": end_percent,
                      "min_tokens": min_tokens, "dense_blocks": dense_blocks})
    if dense_backend not in ("default", "kitchen"):
        raise ValueError("VSA supports default or Kitchen dense attention only.")
    diffusion = model.get_model_object("diffusion_model")
    if not isinstance(diffusion, sparse.MiniMaxH3Model):
        raise ValueError("VSA is available only for a MiniMax H3 model.")
    if not diffusion.blocks or any(block.attn.head_dim != 128 for block in diffusion.blocks):
        raise ValueError("This VSA kernel requires MiniMax H3 attention with 128-dimensional heads.")
    _check_existing_patches(model, dense_backend, comfy.ldm.modules.attention)
    device = torch.device(model.load_device)
    try:
        kernel_available = device.type == "cuda" and sparse.ck.sol_attn_is_available(device)
    except (AttributeError, RuntimeError) as exc:
        raise ValueError(
            "VSA's Sol-Attn kernel is unavailable. Update comfy-kitchen or turn VSA off.") from exc
    if not kernel_available:
        raise ValueError(
            "VSA's Sol-Attn CUDA kernel is unavailable for this GPU/build. "
            "Install a compatible comfy-kitchen build or turn VSA off.")
    # Check endpoints before core expands ranges; a mistyped huge endpoint
    # must not allocate an enormous set just to report an invalid block.
    if any(int(index) >= len(diffusion.blocks) for index in re.findall(r"\d+", values["dense_blocks"])):
        raise ValueError(f"VSA dense block indices must be between 0 and {len(diffusion.blocks) - 1}.")
    dense = sparse.parse_block_list(values["dense_blocks"])
    if len(dense) == len(diffusion.blocks):
        raise ValueError("All H3 blocks are marked dense. Leave at least one sparse block or turn VSA off.")

    paths = [f"diffusion_model.blocks.{index}.attn.to_gate_compress" for index in range(len(diffusion.blocks))]
    if values["gate"]:
        gates = _external_gates(values["gate"], diffusion.blocks, diffusion.hidden_size,
                                torch, comfy.ops, comfy.utils)
    else:
        gates = [model.get_model_object(path) for path in paths]
        if any(gate_layer is None or gate_layer.weight is None for gate_layer in gates):
            raise ValueError(
                "This H3 checkpoint has no complete trained VSA gates. Select a compatible "
                "gate file from models/loras, use a VSA-trained checkpoint, or turn VSA off. "
                "A Pika turbo LoRA alone does not provide these gates.")
        for index, (block, gate_layer) in enumerate(zip(diffusion.blocks, gates)):
            shape = (block.attn.heads * block.attn.head_dim, diffusion.hidden_size)
            if tuple(gate_layer.weight.shape) != shape:
                raise ValueError(f"VSA's checkpoint gate for block {index} has an incompatible shape.")

    patched = model.clone()
    if values["gate"]:
        added_size = 0
        for path, gate_layer in zip(paths, gates):
            previous = model.get_model_object(path)
            added_size += comfy.model_management.module_size(gate_layer)
            if previous is not None:
                added_size -= comfy.model_management.module_size(previous)
            patched.add_object_patch(path, gate_layer)
        patched.size = model.model_size() + added_size
        patched.patches_uuid = uuid.uuid4()

    sampling = model.get_model_object("model_sampling")
    patch = sparse.SparseAttnPatch(
        tau=1.3, topk_ratio=values["keep_percent"] / 100, vsa=True,
        sigma_start=float(sampling.percent_to_sigma(values["start_percent"])),
        sigma_end=float(sampling.percent_to_sigma(values["end_percent"])),
        min_tokens=values["min_tokens"], dense_blocks=dense,
        sink_conditioning="exact_kv_and_rows", extra_tokens=0, verbose=True)
    transformer = patched.model_options["transformer_options"]
    sparse.install_override(patch, transformer)
    patched.add_callback_with_key(
        comfy.patcher_extension.CallbacksMP.ON_PREPARE_STATE, "block_sparse_attention",
        lambda model_patcher, timestep, model_options: sparse.install_override(patch, model_options["transformer_options"]))
    patched.add_callback_with_key(
        comfy.patcher_extension.CallbacksMP.ON_CLEANUP, "block_sparse_attention",
        lambda model_patcher: patch.reset())
    for index, block in enumerate(diffusion.blocks):
        native = sparse.make_h3_block_patch(block, index, patch)
        patched.set_model_patch_replace(
            _guarded_block(native, block, index, patch, torch), "dit", "double_block", index)
    transformer[_KEY] = {**values, "dense_backend": dense_backend}
    return patched


class ContinuityVSA(io.ComfyNode):
    @classmethod
    def fingerprint_inputs(cls, gate="", **kwargs):
        # The filename is an input, but replacing that file in place must also
        # invalidate this node and its downstream sampler inside an expansion.
        if not gate:
            return None
        from .lora import resolve

        try:
            stat = os.stat(resolve(gate))
            return (gate, stat.st_mtime_ns, stat.st_size)
        except (OSError, ValueError):
            # Do not reuse a previously loaded gate after removal; execute's
            # normal resolver reports the missing/unreadable file to the user.
            return (gate, "unavailable")

    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ContinuityVSA", display_name="Continuity H3 VSA",
            category="Continuity/internal", is_dev_only=True,
            inputs=[
                io.Model.Input("model"),
                io.String.Input("gate", default=""),
                io.Float.Input("keep_percent", default=10, min=0.5, max=95, step=0.5),
                io.Float.Input("start_percent", default=0.2, min=0, max=1, step=0.01),
                io.Float.Input("end_percent", default=1, min=0, max=1, step=0.01),
                io.Int.Input("min_tokens", default=12288, min=0, max=1 << 20, step=512),
                io.String.Input("dense_blocks", default=""),
                io.Combo.Input("dense_backend", options=["default", "kitchen"], default="default"),
            ], outputs=[io.Model.Output()])

    @classmethod
    def execute(cls, model, **kwargs) -> io.NodeOutput:
        return io.NodeOutput(apply(model, **kwargs))


NODES = [ContinuityVSA]
