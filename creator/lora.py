"""LoRAs on top of the routed checkpoint.

The node already decides which of the two H3 checkpoints comes back out, so it
is also the only place that knows what a LoRA would be patching. FL2VA and
Ref2VA are different weights: a LoRA trained against one does nothing on the
other, so every entry names the checkpoints it belongs to and is skipped when
the other one is routed. What a file *is* is the user's call: whether it keyed
onto anything is not second-guessed here — the stack reports what it placed and
what it could not, and that report is the whole story when one does nothing.

**H3's loading does not go through the stock path.** `comfy.sd.load_lora_for_models`
is correct on a bf16 checkpoint and wrong on the quantized ones nearly everybody
runs H3 on, in three separate ways — a merge that requantizes the adapter into
rounding noise, adaLN pairs dropped for a basis mismatch, and key conventions
that resolve by guesswork. `h3lora` is the vendored answer to all three and its
own docstring argues the case; this module's job is to hand it the stack, in one
call, with the files this pack already has in memory.

One call and not one per LoRA, because a stack fuses: several adapters on one
layer concatenate along the rank axis into a single pair, so ten LoRAs cost one
extra matmul per layer rather than ten.

**Measured against core's, 2026-09-13, on the lab's int8 ConvRot bakes.** Core
no longer requantizes the way that argument assumes: since its June fixes it
dequantizes a touched layer, adds the delta and requantizes with fresh
stochastic rounding, so the whole layer's rounding is re-rolled to carry a
delta a fifth its size. Same seed, same card, two loaders: two different shots.
This stack keeps the bake and adds the delta exactly, and stays the default;
`settings.lora_loader` lets a machine pick core's to match a result made
outside this pack, and the guide LoRA pass always takes core's, since that is
what its files were published against (`h3/guidepass.MiniMaxH3GuideModel`).

**Every other family goes through core's loader**, which is `registry.LORA_STACK`'s
whole content: the vendored stack is an argument about H3's weights, not about
LoRAs, and a second family's adapters are core's to place. Which is also the
right answer for keeping up — LTX 2.5 takes LTX 2.3's LoRAs, and the key
conventions those were written in are ComfyUI's business to track, not this
pack's.

**A file pointed at the wrong weights is the user's mistake, and is raised as
one.** Nothing here inspects a LoRA to decide whether it belongs: what it is
trained for is not knowable from the file with any confidence, and refusing a
file on a guess would be refusing the one that works. What *is* knowable is
whether it landed — a stack that placed no key at all patched nothing, and
saying so beats a render that comes out looking exactly as it would have with
no LoRA at all.
"""

import logging
from threading import Lock

import folder_paths

from .compile import active_loras, lora_strength
from . import file_identity, lora_diagnostics
from .families import registry

LOG = logging.getLogger("continuity")

# One spare, no more. These files are ~700 MB each, and the point of holding any
# is only so re-queueing the same graph does not re-read from disk.
MAX_CACHED = 2

_CACHE = {}   # path -> (file version, state dict)
_CACHE_LOCK = Lock()


def resolve(name):
    path = folder_paths.get_full_path("loras", name)
    if path is None:
        raise ValueError(f"LoRA not found in models/loras: {name}")
    return path


def _load(path):
    import comfy.utils

    with _CACHE_LOCK:
        with open(path, "rb") as stream:
            version = file_identity.weight_cache_stamp(stream)
        cached = _CACHE.get(path)
        if version is not None and cached is not None and cached[0] == version:
            return cached[1]
        _CACHE.pop(path, None)
        if len(_CACHE) >= MAX_CACHED:
            _CACHE.pop(next(iter(_CACHE)))
        weights = comfy.utils.load_torch_file(path, safe_load=True)
        if version is not None:
            with open(path, "rb") as stream:
                if file_identity.weight_cache_stamp(stream) != version:
                    raise file_identity.FileChangedError(f"LoRA changed while loading: {path}")
            _CACHE[path] = (version, weights)
    return weights


def stack(entries, target, without="", family=registry.DEFAULT_VIDEO):
    """The rows the stack takes: every enabled LoRA claiming `target`, in order.

    `without` names one file to leave off — the turbo lead-in's, and nothing
    else so far. It is a name and not an index because the stack a payload
    carries is the merged one (`compile.merge_loras`), where a segment naming
    the same file replaces the piece's entry rather than adding to it, so the
    position of an entry is not stable and the file it names is.

    `row` is the position on the strip and is passed through because that is
    what a per-row control would select on. `weights` is the file itself: this
    pack holds it already, and a piece of six segments applies the same stack
    six times.
    """
    rows = []
    for entry in active_loras(entries, target, family):
        if without and entry["name"] == without:
            continue
        path = resolve(entry["name"])
        scales = modality(entry)
        row = {"name": entry["name"], "path": path,
               "strength": float(entry.get("strength", 1.0)),
               "weights": _load(path), "row": len(rows) + 1}
        if scales:
            row["modality"] = scales
        rows.append(row)
    return rows


def modality(entry):
    """`{"video": 1.0, "text": 1.0, "audio": a}` for an entry that damps one, or
    `None` for the ordinary case where it does not.

    H3 is one tower over a packed sequence of video, text and audio tokens, and
    the four modality-specific tensors in the checkpoint are ones no observed
    LoRA touches — so an adapter reaches the soundtrack whether or not it was
    trained to. Which matters because the training does the same: video and
    audio are denoised jointly, so a file trained on clips whose audio was
    silent, scraped or absent has learned that as surely as it learned the face,
    and it emits it under every render it is in.

    `h3lora.modality` is why there is a dial at all: adaLN is the one place H3
    separates cleanly, so a slice of `lora_B`'s rows is that modality's
    modulation exactly. It is not a mute — attention is joint, so the adapter
    still reaches audio positions through the tower — which is the whole reason
    this is a number the user sets per file and not a flag this decides for
    them. `video` and `text` stay at 1.0: what is being turned down is the
    LoRA's hold on the soundtrack, not its hold on the picture.
    """
    audio = lora_strength(entry, "audio")
    if audio == 1.0:
        return None
    return {"video": 1.0, "text": 1.0, "audio": max(0.0, min(1.0, audio))}


def apply(model, entries, target, without="", family=registry.DEFAULT_VIDEO, loader=""):
    """Patch `model` with every enabled LoRA that claims the `target` checkpoint.

    Returns the model untouched when the stack is empty — a piece with no LoRAs
    must not pay for a clone, and must not depend on any of this being
    importable either.

    Which stack does the patching is the family's, off `registry.LORA_STACK`;
    see this module's own docstring for the whole of the argument. `loader`
    overrides it for one caller — "core" or "h3lora" — where the result has to
    match what a file's own published workflow produces rather than what this
    pack argues is exact (the guide-LoRA pass; `guidepass.MiniMaxH3GuideModel`
    says why).
    """
    rows = stack(entries, target, without=without, family=family)
    if not rows:
        return model
    if (loader or registry.LORA_STACK.get(family)) == "h3lora":
        return _apply_h3(model, rows, target)
    return _apply_core(model, rows, target)


def _apply_h3(model, rows, target=""):
    """The vendored stack, in one call.

    The full report remains in the log. A bounded, tensor-free summary of the
    actual accepted targets is available from the file's detail sheet.
    """
    from .h3lora import apply as h3lora

    patched, report = h3lora.apply_stack(model, rows)
    lora_diagnostics.record(rows, report.rows, target, "h3lora", report.base)
    LOG.info("Continuity LoRAs:\n%s", report.text())
    return patched


def _apply_core(model, rows, target="", *, adapt_keys=None):
    """ComfyUI's own loader, one file at a time — `LoraLoaderModelOnly` written
    out, so the already-loaded file is reused instead of read again.

    Model only, no CLIP half: these families' LoRAs are transformer adapters,
    which is also how their official workflows patch them.

    A file that placed no key is raised on. Core logs a `NOT LOADED` line per
    unmatched key and carries on, which is right for the ordinary case of an
    adapter that covers some layers and not others, and wrong for the case that
    actually happens to people — an H3 LoRA left in the stack of a piece that
    has been switched to another family, quietly doing nothing to a render they
    are waiting on.
    """
    import comfy.lora
    import comfy.lora_convert

    patched = model
    results = []
    for row in rows:
        key_map = comfy.lora.model_lora_keys_unet(patched.model, {})
        weights = comfy.lora_convert.convert_lora(row["weights"])
        if adapt_keys is not None:
            weights = adapt_keys(patched, key_map, weights)
        loaded = comfy.lora.load_lora(weights, key_map)
        patched = patched.clone()
        placed = patched.add_patches(loaded, row["strength"])
        if row.get("metadata"):
            patched.set_attachments("lora_metadata", row["metadata"])
        if not placed:
            lora_diagnostics.record([row], [{"name": row["name"], "status": "unmatched",
                                            "merged": 0, "branched": 0, "configured": 0,
                                            "rejected": len(loaded), "skipped": 0, "unmatched": 0}], target, "core")
            raise ValueError(
                f"{row['name']} patched nothing: none of its keys belong to "
                f"the transformer this piece renders with. It is a LoRA for "
                f"other weights — take it out of the stack, or switch the "
                f"piece back to the family it was trained against.")
        LOG.info("Continuity LoRA: %s at %.2f — %d keys patched",
                 row["name"], row["strength"], len(set(placed)))
        accepted = set(placed)
        configs = sum(isinstance(loaded[key], tuple) and loaded[key][0] == "config" for key in accepted)
        results.append({"name": row["name"], "status": "partial" if len(accepted) < len(loaded) else "applied",
                        "merged": len(accepted) - configs, "configured": configs, "branched": 0,
                        "rejected": len(loaded) - len(accepted), "skipped": 0, "unmatched": 0})
    lora_diagnostics.record(rows, results, target, "core")
    return patched
