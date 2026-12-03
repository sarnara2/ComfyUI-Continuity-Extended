"""Refine already-adopted H3 takes under their original conditions."""

from contextlib import nullcontext
import hashlib
import json
import math
import os
import uuid

from comfy_api.latest import io

from . import joint_takes, outputs, take_latents

_OWNER = "continuity_joint_owner"
DEFAULT_UPSCALER = "minimax_h3_latent_upscaler_3d_conv_v1_fp16.safetensors"
_FPS = 24
_GRID = 17
_PHASE = (0, 1, 5, 9, 13)
SAMPLE_NODE = "ContinuityH3JointSample"
SAVE_NODE = "ContinuityH3JointSave"
CACHED_NODE = "ContinuityH3JointCachedSpan"
_CACHE_VERSION = 1
_PROVENANCE_TAG = "mmc_joint_upscale"


class JointError(ValueError):
    def __init__(self, message, code="invalid_take"):
        super().__init__(message)
        self.code = code

    def issue(self, card=None):
        return {"card": card, "code": self.code, "reason": str(self)}


def _token_at(frame):
    cycle, rest = divmod(frame, _GRID)
    if rest not in _PHASE:
        raise JointError("The adopted take boundary is off H3's latent frame grid.")
    return 5 * cycle + _PHASE.index(rest)


def _frame_at(token):
    return take_latents.frames_for_tokens(token)


def _audio_at(frame):
    return round(frame * 5 / 3)


def _pixel_count(seconds):
    frames = float(seconds) * _FPS
    if not math.isclose(frames, round(frames), abs_tol=0.001, rel_tol=0):
        raise JointError("The adopted take trim does not fall on a 24 fps frame.")
    return round(frames)


def _model_ids(cache):
    return (cache["route"], cache["checkpoint"], cache["vae"], cache["dtype"],
            cache["audio_vae"], cache["loras"], cache.get("lora_loader", "vendored"))


def _matches_parent(left, right):
    a, b = left["cache"], right["cache"]
    known = ((a["part"] and a["part"] == b.get("parent_part"))
             or a["file"]["sha256"] == b.get("parent_sha256"))
    return (right["card"] == left["card"] + 1 and b["blend"] and known and not right.get("cut")
            and b["head"] > 1 and (b["head"] - 5) % _GRID == 0
            and b["head"] <= left["frames"] and a["tail"] == 0
            and left["start"] + left["frames"] == a["frames"]
            and right["start"] == 0 and _model_ids(a) == _model_ids(b))


def _groups(rows):
    """Return independently denoised spans, all on their original H3 grid."""
    result = []
    placed = []
    for row in rows:
        origin = 0
        linked = bool(placed and _matches_parent(placed[-1], row))
        if linked:
            previous = placed[-1]
            boundary = (previous["origin"] + previous["cache"]["head"]
                        + previous["start"] + previous["frames"])
            origin = boundary - row["cache"]["head"]
        if placed and (not linked or origin < 0 or origin % _GRID):
            result.append(placed)
            placed, origin = [], 0
        placed.append({**row, "origin": origin})
    if placed:
        result.append(placed)
    return result


def _check_model(folder, recorded):
    name = recorded.get("name")
    if not name or not recorded.get("size") or take_latents.model_stamp(folder, name) != recorded:
        raise JointError("A model or LoRA recorded for an adopted take is missing or changed.", "missing_model")
    return name


def _inspect_take(entry, authored, project_lookup, compiler, whole_preview):
    card = entry["segment"]
    if entry.get("clip"):
        raise JointError(f"Card {card} uses an imported clip.", "imported_clip")
    spec = whole_preview._window(entry["spec"], card - 1)
    if spec.get("crop"):
        raise JointError(f"Card {card} needs an uncropped native H3 take for joint upscale.", "cropped_take")
    path, _ = project_lookup(spec["filename"])
    if not path:
        raise JointError(f"The adopted take for card {card} is missing.", "missing_video")
    location = outputs.relative(path)
    if location is None or not location[1]:
        raise JointError(f"The adopted take for card {card} is outside Continuity output.", "outside_output")
    try:
        cache = joint_takes.inspect(path, outputs.directory())
    except FileNotFoundError as exc:
        raise JointError(f"Card {card} has no saved full H3 take cache.", "missing_cache") from exc
    except joint_takes.ChangedTakeError as exc:
        raise JointError(f"Card {card}'s video changed after its full H3 take cache was saved.", "changed_take") from exc
    except (ValueError, OSError) as exc:
        raise JointError(f"Card {card}'s full H3 take cache could not be read or is incompatible.", "invalid_cache") from exc
    try:
        start, frames = _pixel_count(spec["start"]), _pixel_count(spec["duration"])
    except JointError as exc:
        raise JointError(f"Card {card}'s trim does not fall on a 24 fps frame.", "invalid_trim") from exc
    if start < 0 or frames < 1 or start + frames > cache["frames"]:
        raise JointError(f"Card {card}'s trim is outside its saved take.", "invalid_trim")
    _check_model("diffusion_models", cache["checkpoint"])
    _check_model("vae", cache["vae"])
    _check_model("vae", cache["audio_vae"])
    for lora, _ in cache["loras"]:
        _check_model("loras", lora)
    current = authored[card - 1]
    cut = (not current.get("continue")
           or compiler._continue_source(current.get("continue_from"), card - 1) is not None
           or compiler._blend(current) != cache["head"])
    return {"card": card, "card_id": current.get("card_id") or f"card-{card}",
            "file": spec["filename"], "path": path,
            "start": start, "frames": frames, "sound": spec["sound"], "cut": cut, "cache": cache}


def _plan(data, project_reference, *, issues=None):
    import folder_paths
    from . import compile as compiler, whole_preview
    from .families.h3 import models

    # No current timeline prompt or reference file is opened. Those conditions
    # have already been frozen into each adopted take's companion file.
    data = whole_preview._blob(data)
    if compiler.piece_family(data) != "h3":
        raise JointError("Joint upscale is available for MiniMax H3 takes.", "unsupported_family")
    weights = models.weights_from_blob(data)
    name = weights.get("upscaler") or DEFAULT_UPSCALER
    if not folder_paths.get_full_path("latent_upscale_models", name):
        raise JointError("Choose a trained H3 latent upscaler under Weights.", "missing_upscaler")

    def invalid_take(card, _error):
        issues.append(JointError(f"Card {card}'s saved take metadata is invalid.").issue(card))

    selected = whole_preview.selected_takes(data, include_clips=True,
                                            on_invalid=invalid_take if issues is not None else None)
    if len(selected) < 2 and not issues:
        raise JointError("Adopt at least two MiniMax H3 takes for joint upscale.", "insufficient_takes")
    project_lookup = whole_preview._resolver(project_reference)
    authored = compiler.timeline_segments(data)
    rows = []
    for entry in selected:
        card = entry["segment"]
        try:
            rows.append(_inspect_take(entry, authored, project_lookup, compiler, whole_preview))
        except JointError as exc:
            if issues is None:
                raise
            issues.append(exc.issue(card))
        except (ValueError, OSError, KeyError, TypeError, AttributeError):
            if issues is None:
                raise
            issues.append(JointError(f"Card {card}'s saved take metadata is invalid.").issue(card))
    if len({(row["cache"]["width"], row["cache"]["height"]) for row in rows}) > 1:
        different = JointError("Joint upscale requires adopted takes on the same canvas.", "different_canvas")
        if issues is None:
            raise different
        issues.extend(different.issue(row["card"]) for row in rows)
    if issues:
        return [], name
    return _groups(rows), name


def _checkpoint_root(data, project_store=None):
    from . import projects

    project_id = data.get("project_id")
    if not project_id:
        return None
    studio = project_store or outputs.project_video_outputs.store()
    folder = studio.path_for_id(project_id)
    return projects._child(folder, "upscale", ".continuity-joint")


def _prior_cards(root):
    from . import projects

    with projects._LOCK:
        try:
            cards = projects._read(projects._child(root, "cards.json"))
        except (FileNotFoundError, ValueError):
            return set()
    return {key for key in cards if isinstance(key, str)} if isinstance(cards, list) else set()


def _remember_cards(root, group):
    from . import projects

    with projects._LOCK:
        path = projects._child(root, "cards.json")
        cards = _prior_cards(root)
        group_ids = {row["card_id"] for row in group}
        if not group_ids <= cards:
            projects._write(path, sorted(cards | group_ids))


def _geometry(group, scale):
    cache = group[0]["cache"]
    width = round(cache["width"] * scale / 32) * 32
    height = round(cache["height"] * scale / 32) * 32
    if (max(width, height) > 8192 or width <= cache["width"] or height <= cache["height"]
            or abs(width / cache["width"] - height / cache["height"]) > 0.05):
        raise JointError("The selected upscale does not fit the H3 canvas grid.")
    return width, height


def _input_stamps(group):
    root = outputs.directory()
    return [list(map(list, joint_takes.stamp(row["path"], root))) for row in group]


def _verify_saved_takes(group):
    if any(take_latents.fingerprint(row["path"]) != row["cache"]["file"] for row in group):
        raise JointError("An adopted take changed while joint upscale was running.")


def _cache_key(group, inputs, upscaler, width, height, steps, denoise, length, overlap):
    # A project's name, a card's display number and its saved path may move.
    # Only inputs consumed by this upscale determine its disk identity.
    rows = [{key: row[key] for key in ("start", "frames", "sound", "origin", "cache")} for row in group]
    weights = take_latents.model_stamp("latent_upscale_models", upscaler)
    try:
        from comfyui_version import __version__ as engine
    except ImportError:
        engine = ""
    value = [_CACHE_VERSION, engine, weights, width, height, steps, denoise, length, overlap, rows, inputs]
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False,
                                    separators=(",", ":")).encode("utf-8")).hexdigest()


def _checkpoint(root, key, width, height, group):
    from .joint_progress import Checkpoint

    return Checkpoint(root, key, width, height, sum(row["frames"] for row in group), fps=_FPS)


def _result_id(groups, keys, crf):
    if not keys:
        return None
    sources = [(row["card"], row["card_id"], row["file"]) for group in groups for row in group]
    return hashlib.sha256(json.dumps([keys, sources, crf], separators=(",", ":")).encode()).hexdigest()


def _cache_states(root, groups, upscaler, scale, steps, denoise, length, overlap):
    prior = _prior_cards(root) if root else set()
    states = []
    keys = []
    for group in groups:
        state = "pending"
        if root:
            width, height = _geometry(group, scale)
            key = _cache_key(group, _input_stamps(group), upscaler, width, height, steps, denoise, length, overlap)
            keys.append(key)
            state = _checkpoint(root, key, width, height, group).status()
        for row in group:
            card = {"card": row["card"], "status": "pending"}
            if state == "completed":
                card["status"] = "completed"
            elif state == "decoding":
                card["stage"] = "decode"
            elif row["card_id"] in prior:
                card["status"] = "stale"
            states.append(card)
    return states, keys


def inspect(data, *, project_reference=None, project_store=None, options=None):
    issues = []
    try:
        groups, upscaler = _plan(data, project_reference, issues=issues)
        states = []
        if not issues:
            root = _checkpoint_root(data, project_store) if isinstance(data, dict) else None
            if options is None:
                options = {"scale": 2., "steps": 6, "denoise": .2, "window_seconds": 5., "overlap_seconds": 1.25}
            states, keys = _cache_states(root, groups, upscaler, *_options(**options))
            from . import settings
            result_id = _result_id(groups, keys, settings.video_crf()) if keys else None
    except JointError as exc:
        issues.append(exc.issue())
    except (ValueError, OSError, KeyError, TypeError, AttributeError):
        issues.append(JointError("The saved take selection could not be read.").issue())
    if issues:
        issues.sort(key=lambda issue: issue["card"] or 0)
        return {"status": "unavailable", "reason": issues[0]["reason"], "cards": [], "issues": issues}
    return {"status": "ready", "reason": "", "cards": [row["card"] for g in groups for row in g],
            "spans": [[row["card"] for row in group] for group in groups], "card_states": states,
            "result_id": result_id}


def _options(scale, steps, denoise, window_seconds, overlap_seconds):
    scale, denoise, window_seconds, overlap_seconds = map(
        float, (scale, denoise, window_seconds, overlap_seconds))
    if (not 1 < scale <= 4 or type(steps) is not int or not 1 <= steps <= 200
            or not 0 < denoise < 1 or not 0 < overlap_seconds < window_seconds <= 60):
        raise JointError("Joint upscale settings are out of range.")
    length = max(7, 2 + 5 * round((window_seconds * _FPS - 5) / _GRID))
    overlap = min(length - 5, max(2, 2 + 5 * round((overlap_seconds * _FPS - 5) / _GRID)))
    return scale, steps, denoise, length, overlap


def _output_provenance(data, groups, scale):
    """Describe each source take using the saved media and the submitted card order."""
    from . import compile as compiler, projects, whole_preview

    data = whole_preview._blob(data)
    project = data.get("project_id")
    if not project:
        return ""
    projects._id(project)
    cards = compiler.timeline_segments(data)
    passes = {start + 1: range(start, end) for start, end in compiler.timeline_runs(data, cards)}
    entries = []
    for group in groups:
        for row in group:
            number = row["card"]
            members = [{"card_number": index + 1, "card_id": cards[index]["card_id"]}
                       for index in passes.get(number, ()) if cards[index].get("card_id")]
            item = {"card_number": number, "cards": members,
                    "source_filename": os.path.basename(row["path"]),
                    "source_part_id": row["cache"].get("part"),
                    "source_sha256": (row["cache"].get("file") or {}).get("sha256"),
                    "start_frame": row["start"], "frames": row["frames"]}
            identity = (whole_preview._read_candidate(row["path"]) or {}).get("card_take") or {}
            if identity:
                item.update(source_take_id=identity["take_id"],
                            source_project_id=identity["project_id"],
                            source_card_id=identity["card_id"],
                            source_generated_card_number=identity["card_number"])
                if source_cards := identity.get("card_ids"):
                    item["source_card_ids"] = source_cards
            entries.append(item)
    return json.dumps({"version": 1, "project_id": project, "scale": scale, "takes": entries},
                      separators=(",", ":"), ensure_ascii=True)


def _send_scope(phase, *, cards=(), span=0, total=0):
    try:
        from server import PromptServer

        from .livepreview import _prompt_id

        if (prompt_id := _prompt_id()) and PromptServer.instance.client_id:
            PromptServer.instance.send_sync("mmc_joint_scope", {
                "prompt_id": prompt_id, "phase": phase, "cards": list(cards), "span": span, "total": total,
            }, PromptServer.instance.client_id)
    except (AttributeError, ImportError, RuntimeError):
        pass


def emit(graph, data, unique_id, filename_prefix, *, project_reference=None, scale=2.0,
         steps=6, denoise=.2, window_seconds=5., overlap_seconds=1.25):
    from . import models, settings

    groups, upscaler = _plan(data, project_reference)
    scale, steps, denoise, length, overlap = _options(
        scale, steps, denoise, window_seconds, overlap_seconds)
    parts = {}
    keys = []
    root = _checkpoint_root(data) if isinstance(data, dict) else None
    for index, group in enumerate(groups):
        cache = group[0]["cache"]
        width, height = _geometry(group, scale)
        plan = json.dumps(group, sort_keys=True)
        span_args = {"width": width, "height": height, "plan": plan,
                     "span_index": index + 1, "span_total": len(groups)}
        storage = {}
        state = "pending"
        if root:
            stamps = _input_stamps(group)
            key = _cache_key(group, stamps, upscaler, width, height, steps, denoise, length, overlap)
            keys.append(key)
            state = _checkpoint(root, key, width, height, group).status()
            storage = {"project_id": data["project_id"], "cache_key": key, "input_stamps": json.dumps(stamps)}
        if state == "completed":
            span = graph.node(CACHED_NODE, **span_args, **storage)
        else:
            model_args = {}
            if state != "decoding":
                checkpoint = cache["checkpoint"]["name"]
                loader, extra = models.loader_for("UNETLoader", None, checkpoint)
                options = {"unet_name": checkpoint, **extra}
                if not models.is_gguf(checkpoint):
                    options["weight_dtype"] = cache["dtype"]
                unet = graph.node(loader, **options).out(0)
                unet = graph.node("MiniMaxH3LoraBasis", model=unet, checkpoint=checkpoint).out(0)
                model_args["model"] = models.builtin_preview(graph, unet, _FPS)
            vae = graph.node("VAELoader", vae_name=cache["vae"]["name"]).out(0)
            span = graph.node(SAMPLE_NODE, vae=vae, upscaler=upscaler, steps=steps, denoise=denoise,
                              length=length, overlap=overlap, **span_args, **storage, **model_args)
        parts[f"{_group_slot(index)[0]}.{_group_slot(index)[1]}"] = span.out(0)
    crf = settings.video_crf()
    saved = graph.node(SAVE_NODE, filename_prefix=f"{filename_prefix}-joint",
                       crf=crf, count=len(groups), result_id=_result_id(groups, keys, crf) or "",
                       provenance=_output_provenance(data, groups, scale), **parts)
    saved.set_override_display_id(unique_id)
    return saved


def _window_rows(origins, ends, length, overlap):
    """Per-card contexts cross into the next card only on its held head."""
    result = []
    stride = max(5, ((length - overlap) // 5) * 5)
    for owner, (start, stop) in enumerate(zip(origins, ends, strict=True)):
        if start % 5 or stop % 5 != 2 or stop <= start:
            raise JointError("A take does not fit H3's context window phase.")
        if stop - start <= length:
            result.append((start, stop, owner))
            continue
        last = stop - length
        positions = range(start, last, stride)
        result.extend((offset, offset + length, owner) for offset in positions)
        result.append((last, stop, owner))
    return result


def _conditioning(conditioning, owner, origin, frames):
    from .families.h3.payload import FRAME_INDEX_KEY

    result = []
    for embedding, original in conditioning:
        metadata = {**original, _OWNER: owner, "minimax_frame_count": frames}
        if keyframes := original.get("minimax_keyframes"):
            metadata["minimax_keyframes"] = []
            for source in keyframes:
                keyframe = dict(source)
                at = keyframe.pop(FRAME_INDEX_KEY, keyframe.get("resolved_frame_index", 0))
                keyframe["resolved_frame_index"] = at + origin
                metadata["minimax_keyframes"].append(keyframe)
        result.append([embedding, metadata])
    return result


def _assemble(group, loader):
    import torch

    track_v, track_a, positive, negative, origins, stops = [], [], [], [], [], []
    cursor = 0
    last = group[-1]
    stop_frame = last["origin"] + last["cache"]["head"] + last["cache"]["frames"] + last["cache"]["tail"]
    for index, row in enumerate(group):
        video, audio, pos, neg = loader(row)
        origin = row["origin"]
        end = origin + _frame_at(video.shape[2])
        begin = _token_at(cursor - origin)
        track_v.append(video[:, :, begin:])
        # The two clocks are rounded independently. Match the current span
        # clock at the join rather than letting a one-token error accumulate.
        span_audio = audio[..., _audio_at(cursor - origin):]
        delta = (_audio_at(end) - _audio_at(cursor)) - span_audio.shape[-1]
        if delta == 1:
            span_audio = torch.cat((span_audio, span_audio[..., -1:]), dim=-1)
        elif delta == -1:
            span_audio = span_audio[..., :-1]
        elif delta:
            raise JointError("The adopted H3 audio does not match its video timebase.")
        track_a.append(span_audio)
        origins.append(_token_at(origin))
        stops.append(_token_at(end))
        cursor = end
        positive.extend(_conditioning(pos, index, origin, stop_frame))
        negative.extend(_conditioning(neg, index, origin, stop_frame))
    return (torch.cat(track_v, dim=2), torch.cat(track_a, dim=-1),
            positive, negative, origins, stops)


def _context_model(model, rows, video_shape):
    from comfy import context_windows as cw, patcher_extension

    maximum = max(stop - start for start, stop, _ in rows)

    def schedule(count, *_):
        if count != video_shape[2]:
            raise JointError("The joint sampler received a different latent timebase.")
        return [list(range(start, stop)) for start, stop, _ in rows]

    class JointContext(cw.IndexListContextHandler):
        def should_use_context(self, model, conds, x_in, timestep, model_options):
            # Even one window must select its one frozen owner and rebase pins.
            return True

        def evaluate_context_windows(self, calc_cond_batch, model, x_in, conds, timestep,
                                     enumerated_context_windows, *args, **kwargs):
            evaluated = []
            for index, window in enumerated_context_windows:
                owner = rows[index][2]
                selected = [[condition for condition in group if condition.get(_OWNER) == owner]
                            if group else group for group in conds]
                if any(before and not after for before, after in zip(conds, selected, strict=True)):
                    raise JointError("A sampling window is missing its adopted take's frozen conditioning.")
                evaluated.extend(super().evaluate_context_windows(
                    calc_cond_batch, model, x_in, selected, timestep, [(index, window)], *args, **kwargs))
            return evaluated

    def budget(executor, patcher, noise_shape, conds, *args, **kwargs):
        # Core's packed [B, 1, N] estimate treats all channels as area and
        # does not recognize H3 A/V windows. Budget the real video shape.
        if len(noise_shape) == 3 and noise_shape[1] == 1:
            batch, channels, _, height, width = video_shape
            noise_shape = [batch, channels, maximum, height, width]
        return executor(patcher, noise_shape, conds, *args, **kwargs)

    model = model.clone()
    model.model_options["context_handler"] = JointContext(
        cw.ContextSchedule("continuity-adopted-takes", schedule),
        cw.get_matching_fuse_method(cw.ContextFuseMethods.PYRAMID),
        context_length=maximum, dim=2, causal_window_fix=False)
    model.add_wrapper_with_key(patcher_extension.WrappersMP.PREPARE_SAMPLING,
                               "ContinuityJointWindowBudget", budget)
    return model


def _decode_blocks(vae, video, first, frames, *, skip=0):
    import nodes
    from comfy import model_management

    tokens = int(video.shape[2])
    limit = first + frames
    decoder = nodes.VAEDecode()
    for start in range(0, tokens, 20):
        stop = min(start + 20, tokens)
        show_from, show_to = max(first + skip, _frame_at(start)), min(limit, _frame_at(stop))
        if show_from >= show_to:
            continue
        model_management.throw_exception_if_processing_interrupted()
        # Decode with a complete temporal cycle of context at either edge and
        # discard that context. Clamp to the full take, never across a cut.
        halo_start, halo_stop = max(0, start - 5), min(tokens, stop + 5)
        origin = _frame_at(halo_start)
        images = decoder.decode(vae, {"samples": video[:, :, halo_start:halo_stop]})[0]
        block = images[show_from - origin:show_to - origin]
        if int(block.shape[0]) != show_to - show_from:
            raise JointError("The H3 VAE changed the adopted timeline frame count.")
        yield block


def _accepted_audio(group):
    """Use the sound of the adopted files, with exact timeline sample bounds."""
    import torch

    from . import media, mux

    decoded = []
    rate, channels = None, None
    for row in group:
        if not row["sound"]:
            decoded.append(None)
            continue
        waveform, source_rate = media._load_audio_file(row["path"])
        if rate is None:
            rate, channels = int(source_rate), int(waveform.shape[0])
        if (int(source_rate), int(waveform.shape[0])) != (rate, channels):
            raise JointError("Adopted take audio sample rates and layouts differ.")
        decoded.append(waveform.cpu())
    if rate is None:
        return None
    tracks, cursor = [], 0
    for row, waveform in zip(group, decoded, strict=True):
        at = round(row["start"] * rate / _FPS)
        count = round((cursor + row["frames"]) * rate / _FPS) - round(cursor * rate / _FPS)
        if waveform is None:
            tracks.append(torch.zeros((channels, count), dtype=torch.float32))
        else:
            tracks.append(mux._fit(waveform[..., at:at + count], count))
        cursor += row["frames"]
    return {"waveform": torch.cat(tracks, dim=-1).unsqueeze(0), "sample_rate": rate}


class ContinuityH3JointSample(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        from .timeline import PASS_TYPE

        return io.Schema(node_id=SAMPLE_NODE, display_name="Continuity H3 Joint Upscale Span",
                         category="Continuity/internal", is_dev_only=True,
                         inputs=[io.Model.Input("model", optional=True), io.Vae.Input("vae"),
                                 io.Int.Input("width", min=32, max=8192),
                                 io.Int.Input("height", min=32, max=8192),
                                 io.String.Input("upscaler"), io.Int.Input("steps", min=1, max=200),
                                 io.Float.Input("denoise", min=0.01, max=0.99),
                                 io.Int.Input("length", min=7), io.Int.Input("overlap", min=2),
                                 io.String.Input("plan"),
                                 io.Int.Input("span_index", optional=True, default=1, min=1),
                                 io.Int.Input("span_total", optional=True, default=1, min=1),
                                 io.String.Input("project_id", optional=True),
                                 io.String.Input("cache_key", optional=True),
                                 io.String.Input("input_stamps", optional=True)],
                         outputs=[io.Custom(PASS_TYPE).Output()])

    @classmethod
    def fingerprint_inputs(cls, upscaler, plan, project_id="", **kwargs):
        if project_id:
            # Always validate disk receipts for managed jobs. A cached Comfy
            # node can otherwise point at a moved or missing frame spool.
            return float("nan")
        return (take_latents.model_stamp("latent_upscale_models", upscaler), _input_stamps(json.loads(plan)))

    @classmethod
    def execute(cls, vae, width, height, upscaler, steps, denoise, length, overlap, plan,
                model=None, span_index=1, span_total=1, project_id="", cache_key="", input_stamps=""):
        import itertools

        from . import spill

        group = json.loads(plan)
        cards = [row["card"] for row in group]
        scope = {"cards": cards, "span": span_index, "total": span_total}
        root = _checkpoint_root({"project_id": project_id}) if project_id else None
        checkpoint = _checkpoint(root, cache_key, width, height, group) if root else None
        stamps = _input_stamps(group)
        if checkpoint and (stamps != json.loads(input_stamps) or cache_key != _cache_key(
                group, stamps, upscaler, width, height, steps, denoise, length, overlap)):
            raise JointError("An adopted take changed while joint upscale was running.")
        with checkpoint.locked() if checkpoint else nullcontext():
            if checkpoint and (spec := checkpoint.result()) is not None:
                _verify_saved_takes(group)
                _send_scope("reused", **scope)
                return io.NodeOutput(spec)
            refined = checkpoint.load_latent() if checkpoint else None
            if refined is None:
                if model is None:
                    raise JointError("The saved upscale checkpoint is unavailable. Start joint upscale again.")
                _send_scope("sampling", **scope)
                refined = cls._sample(model, group, width, height, upscaler, steps, denoise, length, overlap)
                if stamps != _input_stamps(group):
                    raise JointError("An adopted take changed while joint upscale was running.")
                if checkpoint:
                    checkpoint.save_latent(refined)
            else:
                _verify_saved_takes(group)
            first = group[0]["cache"]["head"] + group[0]["start"]
            frames = sum(row["frames"] for row in group)
            _send_scope("decoding", **scope)
            if checkpoint:
                _remember_cards(root, group)
                cursor = checkpoint.frames_written()
                for block in _decode_blocks(vae, refined, first, frames, skip=cursor):
                    checkpoint.append_frames(cursor, block)
                    cursor += int(block.shape[0])
                soundtrack = _accepted_audio(group)
                if stamps != _input_stamps(group):
                    raise JointError("An adopted take changed while joint upscale was running.")
                spec = checkpoint.finish(soundtrack)
                _send_scope("completed", **scope)
                return io.NodeOutput(spec)
            soundtrack = _accepted_audio(group)
            if stamps != _input_stamps(group):
                raise JointError("An adopted take changed while joint upscale was running.")
            blocks = _decode_blocks(vae, refined, first, frames)
            first_block = next(blocks)
            spec = spill.write(first_block, soundtrack, _FPS)
            if int(spec["frames"]) != frames:
                spec = spill.rewrite({**spec, "frames": frames}, itertools.chain((first_block,), blocks))
            _send_scope("completed", **scope)
            return io.NodeOutput(spec)

    @staticmethod
    def _sample(model, group, width, height, upscaler, steps, denoise, length, overlap):
        import torch
        from comfy import nested_tensor, utils
        import latent_preview

        from . import lora, model_loading, sigma_node
        from .families.h3 import latentup

        root = outputs.directory()
        video, audio, positive, negative, origins, ends = _assemble(
            group, lambda row: joint_takes.load(row["path"], root, row["cache"]))
        video = latentup.upscale(video, width, height, upscaler)
        cache = group[0]["cache"]
        if cache["loras"]:
            loader = "core" if cache.get("lora_loader") == "core" else "h3lora"
            entries = [{"name": _check_model("loras", stamp), "strength": strength}
                       for stamp, strength in cache["loras"]]
            model = lora.apply(model, entries, cache["route"], family="h3", loader=loader)
        model = _context_model(model, _window_rows(origins, ends, length, overlap), video.shape)
        model = model_loading.observe_sampling_model(model)
        seed = cache["seed"]
        picture_noise = torch.randn(video.shape, dtype=torch.float32,
                                    generator=torch.Generator().manual_seed(seed)).to(video.dtype)
        av = nested_tensor.NestedTensor((video, audio))
        noise = nested_tensor.NestedTensor((picture_noise, torch.zeros_like(audio)))
        mask = nested_tensor.NestedTensor((torch.ones_like(video, dtype=torch.float32),
                                           torch.zeros_like(audio, dtype=torch.float32)))
        result = sigma_node.sample(
            model, noise, steps, 1.0, "lcm", "simple", positive, negative, av,
            denoise=denoise, noise_mask=mask, seed=seed,
            callback=latent_preview.prepare_callback(model, steps),
            disable_pbar=not utils.PROGRESS_BAR_ENABLED)
        if not getattr(result, "is_nested", False):
            raise JointError("Joint upscale did not return native H3 video and audio.")
        return result.unbind()[0]


class ContinuityH3JointCachedSpan(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        from .timeline import PASS_TYPE

        return io.Schema(node_id=CACHED_NODE, display_name="Continuity H3 Joint Cached Span",
                         category="Continuity/internal", is_dev_only=True,
                         inputs=[io.String.Input("project_id"), io.String.Input("cache_key"),
                                 io.String.Input("plan"), io.String.Input("input_stamps"),
                                 io.Int.Input("width", min=32, max=8192), io.Int.Input("height", min=32, max=8192),
                                 io.Int.Input("span_index", min=1), io.Int.Input("span_total", min=1)],
                         outputs=[io.Custom(PASS_TYPE).Output()])

    @classmethod
    def fingerprint_inputs(cls, **kwargs):
        return float("nan")

    @classmethod
    def execute(cls, project_id, cache_key, plan, input_stamps, width, height, span_index, span_total):
        group = json.loads(plan)
        root = _checkpoint_root({"project_id": project_id})
        if root is None or _input_stamps(group) != json.loads(input_stamps):
            raise JointError("An adopted take changed while joint upscale was running.")
        checkpoint = _checkpoint(root, cache_key, width, height, group)
        with checkpoint.locked():
            spec = checkpoint.result()
            if spec is None:
                raise JointError("The saved upscale checkpoint is unavailable. Start joint upscale again.")
        _verify_saved_takes(group)
        _send_scope("reused", cards=[row["card"] for row in group], span=span_index, total=span_total)
        return io.NodeOutput(spec)


_SLOTS_PER_GROUP = 100


def _group_slot(index):
    group, slot = divmod(index, _SLOTS_PER_GROUP)
    return f"spans_{group}", f"span{slot}"


class ContinuityH3JointSave(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        from .compile import MAX_SEGMENTS
        from .timeline import PASS_TYPE

        groups = [io.Autogrow.Input(f"spans_{group}", optional=True,
                                   template=io.Autogrow.TemplatePrefix(
                                       io.Custom(PASS_TYPE).Input("span"), "span", min=0,
                                       max=min(_SLOTS_PER_GROUP, MAX_SEGMENTS - first)))
                  for group, first in enumerate(range(0, MAX_SEGMENTS, _SLOTS_PER_GROUP))]
        return io.Schema(node_id=SAVE_NODE, display_name="Continuity H3 Joint Upscale Save",
                         category="Continuity/internal", is_dev_only=True, is_output_node=True,
                         inputs=[io.String.Input("filename_prefix"), io.Int.Input("crf", min=0, max=51),
                                 io.Int.Input("count", min=1, max=MAX_SEGMENTS),
                                 io.String.Input("provenance", optional=True, default=""),
                                 io.String.Input("result_id", optional=True, default=""), *groups],
                         outputs=[io.Boolean.Output("done")])

    @classmethod
    def fingerprint_inputs(cls, filename_prefix, **kwargs):
        if filename_prefix.startswith(outputs.project_video_outputs.PREFIX):
            return outputs.project_video_outputs.worker_scope()
        return None

    @classmethod
    def execute(cls, filename_prefix, crf, count, provenance="", result_id="", **groups):
        from comfy.cli_args import args

        from . import model_loading, mux

        parts = []
        for index in range(count):
            group, slot = _group_slot(index)
            if not (spec := (groups.get(group) or {}).get(slot)):
                raise JointError("Joint upscale is missing a finished span.")
            parts.append({"pass": spec})
        width, height = mux.reel_geometry(parts)
        rate, _ = mux._audio_format(parts)
        if rate is not None:
            cursor = 0
            aligned = []
            for reel_part in parts:
                spec = reel_part["pass"]
                end = cursor + int(spec["frames"])
                samples = round(end * rate / _FPS) - round(cursor * rate / _FPS)
                aligned.append({"pass": {**spec, "timeline_audio_samples": samples}})
                cursor = end
            parts = aligned
        directory, name, counter, subfolder, _ = outputs.save_path(filename_prefix, width, height)
        temporary = os.path.join(directory, f".continuity-joint-{uuid.uuid4().hex}.tmp.mp4")
        try:
            _send_scope("saving")
            metadata = {_PROVENANCE_TAG: provenance} if provenance and not args.disable_metadata else None
            mux.write(temporary, parts, fps=_FPS, crf=crf, metadata=metadata)
            while True:
                filename = f"{name}_{counter:05}_.mp4"
                final = os.path.join(directory, filename)
                try:
                    if os.name == "nt":
                        os.rename(temporary, final)
                    else:
                        os.link(temporary, final)
                    break
                except FileExistsError:
                    counter += 1
        finally:
            if os.path.isfile(temporary):
                os.unlink(temporary)
        entry = {"filename": filename, "subfolder": subfolder, "type": "output", "continuity_output": True}
        if result_id:
            entry["result_id"] = result_id
        return io.NodeOutput(True, ui={"mmc_joint_video": [entry], **model_loading.output_timing()})


NODES = [ContinuityH3JointSample, ContinuityH3JointCachedSpan, ContinuityH3JointSave]
