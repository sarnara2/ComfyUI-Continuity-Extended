"""Read-only evidence from H3's existing reference preparation, never an encoder.

The preview is the actual RGB presentation handed to the tokenizer (reduced
only for display), not a reconstruction of vision-encoder patches. DiT latent
dimensions and token counts are recorded separately. A record describes the
last preparation with these inputs, not a promise about the next render.
"""

import hashlib
import json
import logging
import os
import re
import threading
import time
import uuid
from pathlib import Path

from . import compile as compiler, media, refmod, storage

_LOCK = threading.RLock()
_KEY = re.compile(r"[a-f0-9]{40}\Z")
_IMAGE = re.compile(r"[a-f0-9]{40}-[a-f0-9]{12}-\d+-\d+\.png\Z")
_MAX_RECORDS = 128
_MAX_BYTES = 512 * 1024 * 1024
_MAX_SAMPLES = 24
_MAX_PICTURES = 128


def directory():
    root = Path(storage.cache_directory("previews")) / "reference-inputs"
    if root.is_symlink() or (hasattr(root, "is_junction") and root.is_junction()):
        raise ValueError("reference input previews cannot be a filesystem link")
    root.mkdir(parents=True, exist_ok=True)
    return root


def _assets(compiled):
    attached = [*compiled.ref_images, *compiled.ref_videos, *compiled.ref_audios,
                *[a for a in (compiled.first_frame, compiled.last_frame) if a is not None]]
    return {a.handle: a for parent in attached for a in (parent, *parent.panels)}


def _stamp(filename):
    try:
        return media.stamp(filename) if filename else None
    except (media.MediaError, OSError, ValueError):
        return {"missing": filename}


def key_for(compiled):
    """Source identity + processing settings, never a bare card-local @handle.

    No pixels, VAE, file hashing, or writes are needed to open the prompt view.
    Runtime-only seam/storyboard content has no source stamp; the UI therefore
    explicitly describes all evidence as the last preparation, including it.
    """
    assets = _assets(compiled)
    sources = []
    for asset in assets.values():
        row = compiler._asset_dict(asset)
        row.pop("description", None)
        row.pop("usage_rules", None)
        row.pop("retention_mode", None)
        for panel in row.get("panels", ()):
            panel.pop("retention_mode", None)
        row["source_stamp"] = _stamp(asset.filename)
        mod = asset.mod_for(refmod.DEFAULT_SPACE)
        if mod:
            row["mod_stamp"] = _stamp(mod)
        sources.append(row)
    config = {name: getattr(compiled, name, None) for name in (
        "mode", "width", "height", "frames", "ratio_from_image", "continues",
        "ends_on", "feather", "ends_feather", "feather_pin", "ends_feather_pin",
        "continues_audio", "ends_on_audio", "audio_tail_s", "ends_tail_s",
        "seam_audio_handoff", "seam_audio_frames", "seam_handoff", "storyboard")}
    config.update(version=1, sources=sources, labels=compiled.labels,
                  plan=[(s["op"], s["asset"].handle) for s in compiled.plan])
    raw = json.dumps(config, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:40]


def safe_key(compiled):
    try:
        return key_for(compiled)
    except Exception:
        logging.debug("[Continuity] reference input identity unavailable", exc_info=True)
        return None


def _block_details(block):
    if not block:
        return {}
    latent = block.get("latent")
    h, w = block.get("latent_h"), block.get("latent_w")
    count = block.get("latent_t", 1)
    if latent is not None and len(latent.shape) >= 4:
        h, w = int(latent.shape[-2]), int(latent.shape[-1])
        count = int(latent.shape[-3]) if len(latent.shape) >= 5 else 1
    audio = int(block.get("ref_audio_t", 0))
    if h is None or w is None:
        return {"reference_tokens": audio * 2} if audio else {}
    # H3's _frame_grid packs each 2x2 latent patch into one DiT row.
    return {"latent_width": int(w), "latent_height": int(h),
            "latent_frames": int(count),
            "reference_tokens": ((int(h) + 1) // 2) * ((int(w) + 1) // 2) * int(count) + audio * 2}


def _write_image(path, frame):
    from PIL import Image
    import torch
    # Never mutate the tensor used by the tokenizer/encoder or its cache.
    rgb = frame.detach().to(device="cpu", dtype=torch.float32)
    pixels = rgb.mul(255).round().clamp(0, 255).to(torch.uint8).numpy()
    im = Image.fromarray(pixels[:, :, :3], "RGB")
    im.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    im.save(path, format="PNG")
    return list(im.size)


def _unlink_images(root, record):
    for row in record.get("rows", []):
        for frame in row.get("frames", []):
            name = frame.get("file", "")
            if _IMAGE.fullmatch(name):
                (root / name).unlink(missing_ok=True)


def _prune(root, keep):
    records = sorted((p for p in root.glob("*.json") if _KEY.fullmatch(p.stem)),
                     key=lambda p: p.stat().st_mtime, reverse=True)
    # Clean only this feature's old unreferenced images. A grace period avoids
    # racing another process writing its next manifest into the same cache.
    referenced = set()
    for path in records:
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
            referenced.update(f.get("file", "") for r in document.get("rows", [])
                              for f in r.get("frames", []))
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    for path in root.iterdir():
        if (_IMAGE.fullmatch(path.name) and path.name not in referenced
                and not path.is_symlink() and path.stat().st_mtime < time.time() - 7200):
            path.unlink(missing_ok=True)
    owned = [p for p in root.iterdir() if p.is_file() and not p.is_symlink()
             and (_IMAGE.fullmatch(p.name) or p.suffix == ".json" and _KEY.fullmatch(p.stem))]
    total = sum(p.stat().st_size for p in owned)
    for index, path in enumerate(records):
        if path.stem == keep or (index < _MAX_RECORDS and total <= _MAX_BYTES):
            continue
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
            names = [f.get("file", "") for r in record.get("rows", []) for f in r.get("frames", [])]
            for name in names:
                if _IMAGE.fullmatch(name):
                    image = root / name
                    if image.exists():
                        total -= image.stat().st_size
                        image.unlink()
            total -= path.stat().st_size
            path.unlink()
        except (OSError, ValueError, TypeError, AttributeError):
            logging.debug("[Continuity] could not prune a reference preview", exc_info=True)


def capture(compiled, items, details=None, cache_events=None, prepared_key=None):
    """Called after successful existing encoding; failures cannot fail a render.

    `details` is parallel to tokenizer items, not to DiT blocks (a video/audio
    pair has two presentations but one block). All stored data is display-only.
    """
    made = []
    try:
        # Source revisions changed during preparation: do not call old pixels
        # evidence for the new file. No valid identity means no record.
        key = safe_key(compiled)
        if not prepared_key or key != prepared_key:
            return
        with _LOCK:
            root = directory()
            revision = uuid.uuid4().hex[:12]
            rows, counters = [], {"image": 0, "video": 0, "audio": 0}
            picture_count = 0
            assets = _assets(compiled)
            details, cache_events = details or [], cache_events or []
            for index, item in enumerate(items):
                kind = item["type"]
                counters[kind] += 1
                label = f"<{'Picture' if kind == 'image' else kind.title()} {counters[kind]}>"
                handles = [handle for handle, target in compiled.labels.items() if target == label]
                handle = next(iter(handles), "")
                asset = assets.get(handle.removesuffix(":audio"))
                row = {"label": label, "handles": handles, "kind": kind,
                       "filename": asset.filename if asset else None,
                       "refmod": asset.mod_for(refmod.DEFAULT_SPACE) if asset else None,
                       "ref_size": asset.ref_size if asset else None,
                       "crop": compiler._asset_dict(asset).get("crop") if asset else None,
                       "trim": compiler._asset_dict(asset).get("trim") if asset else None,
                       "cache": cache_events[index] if index < len(cache_events) else "not_used",
                       "frames": []}
                if index < len(details):
                    row.update(_block_details(details[index]))
                tensor = item.get("data")
                if tensor is not None and len(tensor.shape) == 4 and tensor.shape[0]:
                    n, h, w = map(int, tensor.shape[:3])
                    row.update(width=w, height=h, total_frames=n)
                    chosen = (list(range(n)) if n <= _MAX_SAMPLES else
                              sorted({round(i * (n - 1) / (_MAX_SAMPLES - 1)) for i in range(_MAX_SAMPLES)}))
                    times = item.get("timestamps", [])
                    for frame_index in chosen:
                        if picture_count >= _MAX_PICTURES:
                            break
                        name = f"{key}-{revision}-{index}-{frame_index}.png"
                        path = root / name
                        made.append(path)
                        display_size = _write_image(path, tensor[frame_index])
                        picture_count += 1
                        stamp = times[frame_index] if frame_index < len(times) else None
                        row["frames"].append({"file": name, "time": stamp,
                                              "display_size": display_size,
                                              "url": f"/continuity/reference-inputs/{key}/{name}"})
                rows.append(row)
            record = {"status": "prepared", "key": key, "created_at": time.time(),
                      "mode": compiled.mode, "width": compiled.width, "height": compiled.height,
                      "note": "last_preparation", "rows": rows}
            path = root / f"{key}.json"
            old = None
            if path.exists():
                try:
                    old = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    pass
            temp = root / f"{key}-{revision}.tmp"
            made.append(temp)
            temp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
            os.replace(temp, path)
            made.clear()
            if isinstance(old, dict):
                _unlink_images(root, old)
            _prune(root, keep=key)
    except Exception:  # display evidence must never change a successful encode
        logging.warning("[Continuity] reference input preview was not recorded", exc_info=True)
        for path in made:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass


def read(key):
    if not _KEY.fullmatch(key):
        raise ValueError("invalid reference input key")
    with _LOCK:
        path = directory() / f"{key}.json"
        if path.is_symlink():
            raise ValueError("invalid reference input record")
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(record, dict) or record.get("key") != key or not isinstance(record.get("rows"), list):
                raise ValueError("mismatched reference input record")
            return record
        except FileNotFoundError:
            return {"status": "not_prepared", "rows": []}


def image_path(key, filename):
    if not _KEY.fullmatch(key) or not _IMAGE.fullmatch(filename) or not filename.startswith(key + "-"):
        raise ValueError("invalid reference input image")
    path = directory() / filename
    if path.is_symlink():
        raise ValueError("invalid reference input image")
    return path
