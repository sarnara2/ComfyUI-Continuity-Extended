"""Stable visual anchors inside H3's denoiser, without changing its output clip.

The sampler keeps the real inherited prefix. Only a denoiser call sees the
source clip's first token in its place and one auxiliary token after the video.
Neither the sampler state nor the audio timeline gains a frame.
"""

import logging

import torch

import comfy.patcher_extension
import comfy.utils
from comfy.ldm.minimax.model import PackedLayout


ANCHOR_KEY = "continuity_clown_anchor"
WRAPPER_KEY = "continuity_clown_visual_anchor"


def _video(samples):
    streams = samples.unbind() if getattr(samples, "is_nested", False) else (samples,)
    video = streams[0]
    if video.ndim != 5:
        raise ValueError("Clown seam needs an H3 video latent [B, C, T, H, W].")
    return video


def anchor_tokens(anchor):
    video = _video(anchor["samples"])
    saved = anchor.get(ANCHOR_KEY)
    if saved is None:
        front, back = 0, 5 * ((int(video.shape[2]) - 1) // 5)
    else:
        if (not isinstance(saved, dict) or saved.get("version") != 1
                or type(saved.get("keystone_index")) is not int
                or type(saved.get("capstone_index")) is not int):
            raise ValueError("The saved Clown seam anchor is invalid.")
        front, back = saved["keystone_index"], saved["capstone_index"]
    if not 0 <= front < video.shape[2] or not 0 <= back < video.shape[2]:
        raise ValueError("The saved Clown seam anchor is outside its latent.")
    return video[:, :, front:front + 1], video[:, :, back:back + 1]


class _VisualAnchor:
    def __init__(self, keystone, capstone):
        self.keystone = keystone.detach().clone()
        self.capstone = capstone.detach().clone()
        self.layout_key = None
        self.layout = None

    def __call__(self, executor, x, timestep, c_concat=None, c_crossattn=None,
                 control=None, transformer_options=None, **conditions):
        shapes = conditions.get("latent_shapes")
        if shapes is None or len(shapes) < 2:
            raise ValueError("Clown seam requires H3 packed video and audio latents.")
        streams = comfy.utils.unpack_latents(x, shapes)
        video = streams[0]
        if (video.ndim != 5 or tuple(video.shape[1:2] + video.shape[-2:])
                != tuple(self.keystone.shape[1:2] + self.keystone.shape[-2:])
                or video.shape[0] % self.keystone.shape[0]):
            raise ValueError("The Clown seam anchor does not match this sampling canvas.")
        count = int(video.shape[2])
        real_front = video[:, :, :1]
        visual = video.clone()
        key = comfy.utils.repeat_to_batch_size(self.keystone, video.shape[0]).to(video)
        visual[:, :, :1] = key
        back = comfy.utils.repeat_to_batch_size(self.capstone, video.shape[0]).to(video)
        packed, extended_shapes = comfy.utils.pack_latents([
            torch.cat((visual, back), dim=2), *streams[1:]])
        mask = conditions.get("denoise_mask")
        if mask is None or mask.ndim != 5 or mask.shape[2] != count:
            raise ValueError("Clown seam requires a preserved real video prefix.")
        extended_mask = torch.cat((mask, torch.zeros_like(mask[:, :, :1])), dim=2)
        payload = dict(conditions.get("minimax_payload") or {})
        # Build with core's own constructor. The seam payload repair also sees
        # this layout, so keyed end frames and audio guides keep their positions
        # on older cores that need that repair before the network is called.
        if c_crossattn is None or c_crossattn.ndim != 3:
            raise ValueError("Clown seam requires H3 text conditioning.")
        signature = (c_crossattn.shape[1], count + 1,
                     (video.shape[3] + 1) // 2 * 2,
                     (video.shape[4] + 1) // 2 * 2, streams[1].shape[-1])
        layout_key = (id(payload.get("layout")), id(payload.get("keyframes")),
                      id(payload.get("refs")), signature)
        if self.layout_key != layout_key:
            self.layout = PackedLayout(*signature, keyframes=payload.get("keyframes"),
                                       refs=payload.get("refs"))
            self.layout_key = layout_key
        payload["layout"] = self.layout
        kwargs = {**conditions, "latent_shapes": extended_shapes,
                  "denoise_mask": extended_mask, "minimax_payload": payload}
        result = comfy.utils.unpack_latents(executor(packed, timestep, c_concat,
            c_crossattn, control, transformer_options, **kwargs), extended_shapes)
        restored = result[0][:, :, :count].clone()
        restored[:, :, :1] = real_front
        return comfy.utils.pack_latents([restored, *result[1:]])[0]


def apply(model, latent, anchor):
    """Patch only a matching, real masked prefix; missing old takes still run."""
    if anchor is None:
        logging.warning("[Continuity] Clown seam: no saved source anchor; using the real inherited prefix only.")
        return model
    keystone, capstone = anchor_tokens(anchor)
    video = _video(latent["samples"])
    if (tuple(video.shape[:2] + video.shape[-2:])
            != tuple(keystone.shape[:2] + keystone.shape[-2:])):
        logging.warning("[Continuity] Clown seam: source anchor uses another canvas; using the real inherited prefix only.")
        return model
    mask = latent.get("noise_mask")
    if mask is None:
        raise ValueError("Clown seam requires a preserved real video prefix.")
    mask = _video(mask)
    if mask.shape[2] != video.shape[2] or torch.count_nonzero(mask[:, :, :1]).item():
        raise ValueError("Clown seam requires a preserved real video prefix.")
    patched = model.clone()
    patched.add_wrapper_with_key(comfy.patcher_extension.WrappersMP.APPLY_MODEL,
                                 WRAPPER_KEY, _VisualAnchor(keystone, capstone))
    return patched
