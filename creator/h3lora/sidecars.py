"""Keep a checkpoint's small AdaLN basis on its owning ModelPatcher.

Adapted from ComfyUI-H3-PowerLoraStack (Apache-2.0). Unlike upstream's global
load hook, Continuity reads only named sidecars after its own H3 loader.
"""
import logging

import folder_paths
import torch
from safetensors import SafetensorError, safe_open

ATTACHMENT = "continuity_h3_adaln_sidecars"
NAMES = ("adaln_basis", "adaln_mean", "silu_t_emb_grid")
LOG = logging.getLogger("continuity")


def capture(model, checkpoint):
    if not checkpoint.lower().endswith(".safetensors"):
        return model
    path = folder_paths.get_full_path("diffusion_models", checkpoint)
    if path is None:
        LOG.warning("Continuity H3: optional AdaLN sidecars unavailable for %s", checkpoint)
        return model
    found = {}
    try:
        with safe_open(path, framework="pt", device="cpu") as handle:
            keys = set(handle.keys())
            for name in NAMES:
                key = next((key for key in (name, "diffusion_model." + name) if key in keys), None)
                if key is not None:
                    value = handle.get_tensor(key)
                    dimensions = 1 if name == "adaln_mean" else 2
                    if (value.ndim != dimensions or not value.is_floating_point()
                            or not bool(torch.isfinite(value).all())):
                        LOG.warning("Continuity H3: invalid optional %s; keeping the existing AdaLN fallback", name)
                        continue
                    found[name] = value
    except (OSError, SafetensorError, ValueError, RuntimeError) as exc:
        LOG.warning("Continuity H3: optional AdaLN sidecars unavailable for %s (%s)", checkpoint, exc)
        return model
    if not found:
        return model
    patched = model.clone()
    patched.set_attachments(ATTACHMENT, found)
    return patched


def collect(model):
    return model.get_attachment(ATTACHMENT) or {}


def basis(values, table):
    """Return the exact baked affine map in the porter's [dense, curve] form."""
    projection, mean = values.get("adaln_basis"), values.get("adaln_mean")
    if not torch.is_tensor(projection) or not torch.is_tensor(mean):
        return None
    if projection.ndim != 2 or mean.ndim != 1:
        return None
    if (not projection.is_floating_point() or not mean.is_floating_point()
            or not bool(torch.isfinite(projection).all()) or not bool(torch.isfinite(mean).all())):
        return None
    if projection.shape == (table.shape[1], mean.shape[0]):
        projection = projection.T
    if projection.shape != (mean.shape[0], table.shape[1]):
        return None
    return projection.detach().to(device="cpu", dtype=torch.float32), mean.detach().to(device="cpu", dtype=torch.float32), 0.0
