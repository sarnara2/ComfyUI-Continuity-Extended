"""Optional full H3 takes and the conditioning that generated them."""

import json
import os
import tempfile

from . import take_latents

VERSION = 1
SUFFIX = ".joint.safetensors"
_TENSOR = "$joint_tensor"


class ChangedTakeError(ValueError):
    """The saved joint cache belongs to an earlier version of the video."""


class UnsupportedConditioning(ValueError):
    """An extension-specific live conditioning object cannot be stored as tensors."""


def capture_data(weights, shot, fps, *, head=0, tail=0, loras=(), seed=0,
                 blend=False, parent_file=""):
    from . import settings

    data = take_latents.signature(weights, shot.checkpoint, shot.width, shot.height)
    data.update(version=VERSION, route=shot.checkpoint, fps=float(fps),
                head=int(head), tail=int(tail), seed=int(seed), blend=bool(blend),
                parent_file=parent_file, dtype=weights.dtype,
                lora_loader=settings.lora_loader(),
                audio_vae=take_latents.model_stamp(weights.slots["audio_vae"].folder,
                                                  weights.audio_vae),
                loras=[(take_latents.model_stamp("loras", name), float(strength))
                       for name, strength in loras])
    return json.dumps(data, allow_nan=False, sort_keys=True)


def _sidecar(path, output_root):
    # Reuse the path guard that confines companion files to a real local MP4.
    guarded = take_latents.sidecar_path(path, output_root)
    target = guarded[:-len(take_latents.SUFFIX)] + SUFFIX
    if os.path.islink(target):
        raise ValueError("A joint upscale cache cannot be a symbolic link.")
    return target


def _cpu(tensor):
    return tensor.detach().to(device="cpu", copy=True).contiguous()


def _freeze(value, tensors):
    import torch

    if torch.is_tensor(value):
        key = f"condition_{len(tensors)}"
        tensors[key] = _cpu(value)
        return {_TENSOR: key}
    if isinstance(value, (list, tuple)):
        return [_freeze(item, tensors) for item in value]
    if isinstance(value, dict) and _TENSOR not in value and all(isinstance(k, str) for k in value):
        return {key: _freeze(item, tensors) for key, item in value.items()}
    if value is None or type(value) in (str, bool, int, float):
        return value
    raise UnsupportedConditioning(f"Unsupported joint conditioning value: {type(value).__name__}")


def _thaw(value, file):
    if isinstance(value, list):
        return [_thaw(item, file) for item in value]
    if isinstance(value, dict):
        if set(value) == {_TENSOR}:
            key = value[_TENSOR]
            if not isinstance(key, str) or not key.startswith("condition_"):
                raise ValueError("Joint conditioning has an invalid tensor reference.")
            return file.get_tensor(key)
        return {key: _thaw(item, file) for key, item in value.items()}
    return value


def _shape(video, audio, data):
    expected_frames = take_latents.frames_for_tokens(video[2]) if len(video) == 5 else 0
    if (len(video) != 5 or tuple(video[:2]) != (1, 24) or video[2] < 2 or video[2] % 5 != 2
            or tuple(video[-2:]) != (data["height"] // 16, data["width"] // 16)
            or len(audio) != 4 or tuple(audio[:3]) != (1, 32, 2)
            or audio[-1] != round(expected_frames * 5 / 3)
            or data["head"] < 0 or data["tail"] < 0
            or expected_frames - data["head"] - data["tail"] != data["frames"]):
        raise ValueError("Joint cache does not align with the delivered H3 take.")
    return expected_frames


def save(path, latent, positive, negative, data, output_root, delivered,
         *, part_id, parent_part=None, candidate_only=False):
    from safetensors.torch import save_file

    if not candidate_only and (not positive or not negative):
        raise ValueError("A joint cache needs both native conditioning inputs.")
    target = _sidecar(path, output_root)
    sample = latent.get("samples") if isinstance(latent, dict) else None
    if not getattr(sample, "is_nested", False):
        raise ValueError("Joint cache requires a native H3 video and audio pair.")
    video, audio = sample.unbind()
    data = {**json.loads(data), "file": take_latents.fingerprint(path),
            "part": part_id, "parent_part": parent_part, "frames": int(delivered["frames"])}
    parent_file = data.pop("parent_file", "")
    if data["blend"] and not parent_part and parent_file:
        from . import outputs

        parent_path = outputs.locator(parent_file)
        if parent_path is not None:
            try:
                parent_cache = inspect(parent_path, output_root)
            except (OSError, ValueError):
                pass  # The new take remains eligible as an independent span.
            else:
                data["parent_sha256"] = parent_cache["file"]["sha256"]
    if (data["width"], data["height"]) != (int(delivered["width"]), int(delivered["height"])):
        raise ValueError("The joint cache canvas differs from the saved take.")
    _shape(video.shape, audio.shape, data)
    tensors = {}
    try:
        data["positive"] = _freeze(positive, tensors)
        data["negative"] = _freeze(negative, tensors)
    except UnsupportedConditioning:
        if not candidate_only:
            raise
        tensors.clear()
        data["positive"], data["negative"] = [], []
    tensors.update(video=_cpu(video), audio=_cpu(audio))
    metadata = {"continuity_joint": json.dumps(data, ensure_ascii=False, allow_nan=False,
                                               separators=(",", ":"))}
    fd, temporary = tempfile.mkstemp(prefix=".continuity-joint-", suffix=".tmp",
                                    dir=os.path.dirname(target))
    os.close(fd)
    try:
        save_file(tensors, temporary, metadata=metadata)
        os.replace(temporary, target)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    if candidate_only:
        return bool(data["positive"] and data["negative"])


def _read_header(file, path):
    data = json.loads((file.metadata() or {}).get("continuity_joint", "null"))
    if not isinstance(data, dict) or data.get("version") != VERSION:
        raise ValueError("This take has no compatible joint cache.")
    if data.get("fps") != 24.0 or data.get("route") not in ("fl2va", "ref2va"):
        raise ValueError("Joint upscale requires native 24 fps MiniMax H3 video.")
    info = os.stat(path)
    owner = data["file"]
    if (int(info.st_size), int(info.st_mtime_ns)) != (owner["size"], owner["mtime_ns"]):
        raise ChangedTakeError("The take changed after its joint cache was saved.")
    _shape(file.get_slice("video").get_shape(), file.get_slice("audio").get_shape(), data)
    return data


def inspect(path, output_root):
    from safetensors import SafetensorError, safe_open

    target = _sidecar(path, output_root)
    try:
        with safe_open(target, framework="pt", device="cpu") as file:
            data = _read_header(file, path)
            return {key: value for key, value in data.items() if key not in ("positive", "negative")}
    except (SafetensorError, KeyError, TypeError) as exc:
        raise ValueError("The adopted take cache is damaged.") from exc


def _load(path, output_root, expected, *, conditions):
    from safetensors import safe_open

    target = _sidecar(path, output_root)
    with safe_open(target, framework="pt", device="cpu") as file:
        data = _read_header(file, path)
        if ({key: value for key, value in data.items() if key not in ("positive", "negative")}
                != expected or take_latents.fingerprint(path) != data["file"]):
            raise ValueError("An adopted take or its joint cache changed before sampling.")
        pair = (file.get_tensor("video"), file.get_tensor("audio"))
        if conditions:
            return (*pair, _thaw(data["positive"], file), _thaw(data["negative"], file))
        return pair


def load(path, output_root, expected):
    return _load(path, output_root, expected, conditions=True)


def load_samples(path, output_root, expected):
    """H3 finalization rebuilds conditioning at the new canvas."""
    return _load(path, output_root, expected, conditions=False)


def stamp(path, output_root):
    def identity(name):
        info = os.stat(name)
        return int(info.st_mtime_ns), int(info.st_size)

    return identity(path), identity(_sidecar(path, output_root))
