"""Small, optional H3 seam snapshots beside a take, never a second video cache.

Only a render containing a Clown seam emits the writer/reader inputs. A
snapshot contains two baseline tokens and at most 22 tail tokens (73 frames),
not the full sampler output, audio, model objects or pickle. Its identity is
the delivered MP4 plus the checkpoint, VAE and canvas. Older takes remain
usable: their actual delivered pixels are encoded in bounded windows instead.
"""

import hashlib
import json
import logging
import os
import tempfile

VERSION = 1
MAX_BYTES = 64 * 1024 * 1024
MAX_TAIL_TOKENS = 22
SUFFIX = ".clown.safetensors"


def video(latent):
    samples = latent.get("samples") if isinstance(latent, dict) else None
    if getattr(samples, "is_nested", False):
        samples = samples.unbind()[0]
    if getattr(samples, "ndim", 0) != 5 or int(samples.shape[0]) != 1:
        raise ValueError("Clown source requires one H3 video latent [1,C,T,H,W]")
    return samples


def frames_for_tokens(count):
    # Metadata is not trusted: constant-time arithmetic also prevents a
    # corrupted full-length value from turning validation into a huge loop.
    cycles, rest = divmod(max(0, int(count)), 5)
    return cycles * 17 + sum((1, 4, 4, 4, 4)[:rest])


def legal_tail_tokens(count):
    """An end-aligned 5n+2 token window, capped at the existing 73-frame limit."""
    count = min(int(count), MAX_TAIL_TOKENS)
    return max(0, count) if count < 2 else 2 + 5 * ((count - 2) // 5)


def model_stamp(folder, name):
    """Selected model identity, including replacement-in-place invalidation."""
    import folder_paths

    name = str(name or "")
    path = folder_paths.get_full_path(folder, name) if name else None
    if not path:
        return {"name": name}
    info = os.stat(path)
    return {"name": name, "path": os.path.normcase(os.path.realpath(path)),
            "size": int(info.st_size), "mtime_ns": int(info.st_mtime_ns)}


def signature(weights, checkpoint, width, height):
    """Graph input, not a mutable global: model/canvas changes invalidate nodes."""
    return {
        "version": VERSION,
        "checkpoint": model_stamp(weights.slots[checkpoint].folder,
                                  weights.get(checkpoint)),
        "vae": model_stamp(weights.slots["vae"].folder, weights.vae),
        "width": int(width), "height": int(height),
    }


def sidecar_path(path, output_root):
    """Only a real MP4 below output/ can own a snapshot; never follow a link out."""
    root = os.path.normcase(os.path.realpath(output_root))
    path = os.path.realpath(path)
    try:
        confined = os.path.commonpath((root, os.path.normcase(path))) == root
    except ValueError:
        confined = False  # Registered external project folders can be on another drive.
    if not confined:
        from . import outputs
        if (root != os.path.normcase(os.path.realpath(outputs.directory()))
                or not outputs.project_video_outputs.relative(path)):
            raise ValueError("Clown snapshots must be beside a take in its registered video shelf.")
    if os.path.splitext(path)[1].lower() != ".mp4":
        raise ValueError("Clown snapshots belong to MP4 takes")
    result = path + SUFFIX
    if os.path.islink(result):
        raise ValueError("Clown snapshot cannot be a symbolic link")
    return result


def fingerprint(path):
    """Verify bytes too: a replaced video must never inherit an old latent."""
    before = os.stat(path)
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    after = os.stat(path)
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise ValueError("take changed while its Clown snapshot was being checked")
    return {"size": int(after.st_size), "mtime_ns": int(after.st_mtime_ns),
            "sha256": digest.hexdigest()}


def compact(latent, data):
    """Independent CPU copies: do not keep a complete GPU/AV sample alive."""
    import torch

    source = video(latent)
    tokens = int(source.shape[2])
    count = legal_tail_tokens(tokens)
    if count < 1 or (tokens != 1 and tokens % 5 != 2):
        raise ValueError("Clown snapshot source is not on H3's 5n+2 token grid")
    if tuple(source.shape[-2:]) != (int(data["height"]) // 16,
                                    int(data["width"]) // 16):
        raise ValueError("Clown snapshot canvas differs from its sampler latent")
    capstone = 5 * ((tokens - 1) // 5)
    tensors = {
        "anchor": torch.cat((source[:, :, :1], source[:, :, capstone:capstone + 1]),
                            dim=2).detach().to("cpu").contiguous(),
        "tail": source[:, :, -count:].detach().to("cpu").contiguous().clone(),
    }
    if sum(t.numel() * t.element_size() for t in tensors.values()) > MAX_BYTES - 65536:
        raise ValueError("Clown snapshot exceeds its bounded storage budget")
    if any(not torch.isfinite(t).all().item() for t in tensors.values()):
        raise ValueError("Clown snapshot contains non-finite values")
    meta = {**data, "source_tokens": tokens,
            "source_frames": frames_for_tokens(tokens),
            "tail_start_token": tokens - count,
            # A decoded head trim does not alter the native tail, but token 0
            # no longer describes the visible beginning of the delivered take.
            "anchor_exact": int(data.get("head_trim", 0)) == 0}
    return tensors, meta


def save(path, latent, data, output_root, delivered):
    """Atomic, bounded, non-pickle snapshot; called only after a successful mux."""
    from safetensors.torch import save_file

    target = sidecar_path(path, output_root)
    tensors, meta = compact(latent, data)
    meta.update({"file": fingerprint(path), "delivered_frames": int(delivered["frames"]),
                 "fps": float(data.get("fps", 24.0))})
    # The emitter omits repaired/trimmed-tail/refined samples entirely. Refuse
    # a hand-built writer request that tries to mislabel them as native too.
    if data.get("repaired") or int(data.get("tail_trim", 0)):
        raise ValueError("a repaired or tail-trimmed take has no exact sampler snapshot")
    if int(delivered["width"]) != int(meta["width"]) or \
            int(delivered["height"]) != int(meta["height"]):
        raise ValueError("delivered take canvas differs from its sampler snapshot")
    expected_frames = meta["source_frames"] - int(meta.get("head_trim", 0))
    if int(delivered["frames"]) != expected_frames:
        raise ValueError("delivered take length differs from its sampler snapshot")
    handle, temporary = tempfile.mkstemp(prefix=".clown-", suffix=".tmp",
                                         dir=os.path.dirname(target))
    os.close(handle)
    try:
        save_file(tensors, temporary, metadata={"continuity_clown": json.dumps(meta, sort_keys=True)})
        os.replace(temporary, target)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    logging.info("[MiniMax] Clown: saved native baseline/tail snapshot for %s", os.path.basename(path))


def load(path, expected, output_root, spec):
    """Return native tensors only for the same complete delivered file and model."""
    import torch
    from safetensors import safe_open

    target = sidecar_path(path, output_root)
    if not os.path.isfile(target) or os.path.getsize(target) > MAX_BYTES:
        raise ValueError("native Clown snapshot is missing or too large")
    with safe_open(target, framework="pt", device="cpu") as handle:
        meta = json.loads((handle.metadata() or {}).get("continuity_clown", "{}"))
        if not isinstance(meta, dict):
            raise ValueError("Clown snapshot metadata must be an object")
        tokens = meta.get("source_tokens")
        head = meta.get("head_trim", 0)
        have = meta.get("delivered_frames")
        fps = meta.get("fps")
        if type(tokens) is not int or tokens < 1 or (tokens != 1 and tokens % 5 != 2) or \
                type(head) is not int or head < 0 or type(have) is not int or have < 1 or \
                type(meta.get("source_frames")) is not int or \
                type(meta.get("tail_start_token")) is not int or \
                not isinstance(fps, (float, int)) or isinstance(fps, bool) or not 1 <= fps <= 120 or \
                type(meta.get("anchor_exact")) is not bool or \
                meta["anchor_exact"] != (head == 0) or \
                meta.get("source_frames") != frames_for_tokens(tokens) or \
                have != meta["source_frames"] - head or \
                meta.get("tail_start_token") != tokens - legal_tail_tokens(tokens):
            raise ValueError("Clown snapshot temporal provenance is invalid")
        if any(meta.get(key) != expected.get(key)
               for key in ("version", "checkpoint", "vae", "width", "height")):
            raise ValueError("Clown snapshot model/VAE/canvas changed")
        if spec.get("crop") or abs(float(spec.get("start", 0))) > 1e-6:
            raise ValueError("the take was cropped or its visible start was trimmed")
        seconds = int(meta["delivered_frames"]) / float(meta["fps"])
        if abs(float(spec.get("duration", seconds)) - seconds) > 0.51 / float(meta["fps"]):
            raise ValueError("the take's visible length was trimmed")
        if meta.get("file") != fingerprint(path):
            raise ValueError("the MP4 no longer matches its native Clown snapshot")
        if set(handle.keys()) != {"anchor", "tail"}:
            raise ValueError("Clown snapshot has an unsupported tensor layout")
        # Validate shapes before allocating tensors from an untrusted sidecar.
        shapes = {key: handle.get_slice(key).get_shape() for key in ("anchor", "tail")}
        ah, th = shapes["anchor"], shapes["tail"]
        spatial = [int(expected["height"]) // 16, int(expected["width"]) // 16]
        if len(ah) != 5 or len(th) != 5 or ah[0] != 1 or th[0] != 1 or \
                ah[1] != th[1] or ah[1] < 1 or ah[1] > 256 or ah[2] != 2 or \
                th[2] != legal_tail_tokens(tokens) or ah[-2:] != spatial or th[-2:] != spatial:
            raise ValueError("Clown snapshot tensor shape is not compatible")
        tensors = {key: handle.get_tensor(key) for key in shapes}
    if any(not t.is_floating_point() or not torch.isfinite(t).all().item()
           for t in tensors.values()):
        raise ValueError("Clown snapshot tensors are not finite floating point values")
    return tensors, meta


def anchor(latent, meta, provenance):
    return {"samples": latent, "continuity_clown_anchor": {
        "version": VERSION, "keystone_index": 0, "capstone_index": 1,
        "source_frames": int(meta["source_frames"]), "provenance": provenance}}


def context(latent, meta, provenance):
    return {"samples": latent, "continuity_clown_context": {
        "version": VERSION, "source_frames": int(meta["source_frames"]),
        "source_tokens": int(meta.get("source_tokens", latent.shape[2])),
        "tail_start_token": int(meta.get("tail_start_token", 0)),
        "provenance": provenance}}


def materialize(vae, data, source=None, clip_data=None, samples=None):
    """Native snapshot where valid, otherwise re-encode <=74 delivered frames.

    A fallback is a measured reconstruction, never called the original latent.
    This does not rewrite an adopted MP4, its adoption status or its soundtrack.
    """
    import torch
    from safetensors import SafetensorError
    from comfy_extras.nodes_minimax_h3 import _resize
    from . import media, outputs, spill

    expected = {key: data[key] for key in ("version", "checkpoint", "vae", "width", "height")}
    native, meta, reason = None, None, "no native sampler snapshot"
    if source is not None:
        have = int(source["frames"])
        read = lambda count, at: spill.frames(source, count, at)
        if samples is not None:
            try:
                native, meta = compact(samples, data)
            except (ValueError, TypeError, KeyError) as exc:
                reason = str(exc)
    else:
        spec = dict(clip_data or {})
        have = max(0, round(float(spec.get("duration", 0)) * media.TARGET_FPS))
        read = lambda count, at: media.clip_frames(spec, count, at)
        try:
            path = media.resolve(spec["filename"])
            location = outputs.relative(path)
            if location is None:
                raise ValueError("Clown snapshots must belong to a saved output")
            root = outputs.directory() if location[1] else outputs.legacy_directory()
            native, meta = load(path, expected, root, spec)
        except (OSError, ValueError, TypeError, KeyError, SafetensorError) as exc:
            reason = str(exc)
    if native is not None and int(native["anchor"].shape[1]) != \
            int(getattr(vae, "latent_channels", native["anchor"].shape[1])):
        native, meta, reason = None, None, "snapshot channels differ from the loaded video VAE"
    if native is not None and meta.get("anchor_exact"):
        logging.info("[MiniMax] Clown: native sampler baseline and tail")
        return anchor(native["anchor"], meta, "native"), context(native["tail"], meta, "native")
    if native is not None:
        reason = "the native opening was trimmed from the delivered take"

    if have < 1:
        raise ValueError("Clown source needs at least one delivered frame")
    # Classic one-frame seams may continue a 1--4 frame supplied clip. Keep
    # that existing use case: one actual frame at either end is sufficient.
    count = 1 if have < 5 else 5 + 17 * ((min(73, have) - 5) // 17)
    tail = vae.encode(_resize(read(count, "tail"), int(data["width"]), int(data["height"]), "center"))
    head = vae.encode(_resize(read(1, "head"), int(data["width"]), int(data["height"]), "center"))
    if getattr(tail, "ndim", 0) != 5 or getattr(head, "ndim", 0) != 5 or \
            int(head.shape[2]) != 1 or int(tail.shape[2]) != legal_tail_tokens(tail.shape[2]):
        raise ValueError("Clown source reconstruction requires the H3 video VAE")
    capstone = tail[:, :, -2:-1] if int(tail.shape[2]) > 1 else tail
    compact_anchor = torch.cat((head, capstone), dim=2)
    reconstructed = {"source_frames": have, "source_tokens": int(tail.shape[2]), "tail_start_token": 0}
    logging.info("[MiniMax] Clown: reconstructed delivered baseline (%s); native origin not claimed", reason)
    # A raw incoming overlap may have been removed from the beginning. Its
    # native tail still matches the visible file, so retain that exact tail.
    tail_result = context(native["tail"], meta, "native") if native is not None \
        else context(tail, reconstructed, "reconstructed")
    return anchor(compact_anchor, reconstructed, "reconstructed"), tail_result
