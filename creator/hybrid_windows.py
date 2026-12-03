"""Adapter for the optionally installed Geiru Context Suite's H3 windows."""

import hashlib
import json
import os
import re
from types import SimpleNamespace

from comfy_api.latest import io

from . import accel, mux, raylight, settings


HYBRID_NODE = "H3ClownHybridWindows"
DIRECTOR_NODE = "GeiruWindowDirector"
PREVIEW_NODE = "ContinuityHybridPreview"
ROUTER_NODE = "ContinuityH3HybridRouter"
_ACTIONS = {"reroll", "approve", "rewind", "blend"}
_JOB_ID = re.compile(r"[A-Za-z0-9_-]{24,80}\Z")


def _frames(raw, key, default, minimum):
    value = raw.get(key, default)
    if type(value) is not int or not minimum <= value <= 16384 or (value - 5) % 17:
        raise ValueError(f"{key} must be an H3 frame count (17n + 5).")
    return value


def request(data, *, asset_stamps=()):
    """Read authored window settings and the current queue's Director action."""
    raw = data.get("hybrid_windows")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ValueError("Hybrid Windows settings must be an object.")
    mode = raw.get("mode", "off")
    if mode == "off":
        return None
    if mode not in ("hybrid", "director"):
        raise ValueError("Unknown Hybrid Windows mode.")
    length = _frames(raw, "window_frames", 124, 22)
    overlap = _frames(raw, "overlap_frames", 39, 5)
    if overlap >= length:
        raise ValueError("Hybrid Windows overlap must leave at least 17 new frames per window.")
    switch = raw.get("switch_step")
    if switch is not None and (type(switch) is not int or not 1 <= switch <= 200):
        raise ValueError("Hybrid Windows switch step must be an integer from 1 to 200.")

    action = data.get("hybrid_director_action", {})
    if mode == "director" and not isinstance(action, dict):
        raise ValueError("Window Director action must be an object.")
    # Ephemeral actions select work within a take. A changed authored request or
    # asset revision receives a new fingerprint, never the old window cache.
    signature = ""
    if mode == "director":
        submitted = {key: value for key, value in data.items()
                     if key != "hybrid_director_action"}
        signature = hashlib.sha256(json.dumps(
            [submitted, asset_stamps], sort_keys=True, ensure_ascii=False
        ).encode("utf-8")).hexdigest()
    return {"mode": mode, "length": length, "overlap": overlap,
            "switch": switch, "action": action, "signature": signature}


def _latents(frames):
    return (frames - 5) // 17 * 5 + 2


def _pixel_at(step):
    cycles, tail = divmod(step, 5)
    return cycles * 17 + (0, 1, 5, 9, 13)[tail]


def _schedule(count, length, overlap):
    from comfy import context_windows, model_base

    if (not hasattr(context_windows, "WindowingState")
            or not all(hasattr(getattr(model_base, "MiniMaxH3", None), name) for name in (
                "map_context_window_to_modalities", "_window_payload",
                "_denoise_mask_values"))):
        raise ValueError("Hybrid Windows requires ComfyUI's MiniMax H3 context windows.")
    handler = SimpleNamespace(context_length=length, context_overlap=overlap)
    return context_windows.create_windows_static_standard(count, handler, {})


def _windows(frame_count, requested):
    return [{"start_frame": _pixel_at(window[0]), "end_frame": _pixel_at(window[-1] + 1)}
            for window in _schedule(_latents(frame_count), _latents(requested["length"]),
                                    _latents(requested["overlap"]))]


def _timeline(frame_counts, length, overlap):
    from .hybrid_timing import plan_timeline

    return plan_timeline(frame_counts, window_frames=length, overlap_frames=overlap,
                         schedule=_schedule)


def _window_rows(timeline, numbers):
    return [{"start_frame": window.start_frame,
             "end_frame": min(window.end_frame, timeline.frame_count),
             "cards": [numbers[index] for index in window.card_indices]}
            for window in timeline.windows]


def common_route(payloads, compiled):
    """Automatic H3 routes may share Ref2VA, which also accepts keyframes."""
    if (len(compiled) < 2 or any(shot is None for shot in compiled)
            or {shot.checkpoint for shot in compiled} != {"fl2va", "ref2va"}
            or any((payload.get("request") or {}).get("checkpoint", "auto")
                   not in (None, "", "auto", "ref2va") for payload in payloads)):
        return payloads
    return [{**payload, "request": {**payload["request"], "checkpoint": "ref2va"}}
            if shot.checkpoint == "fl2va" else payload
            for payload, shot in zip(payloads, compiled)]


def _loras(payload, shot, weights):
    from . import compile as compiler, pika

    request = pika.without_duplicate_adapter(payload, shot.checkpoint, weights).get("request", {})
    return [(row["name"], float(row.get("strength", 1.0)))
            for row in compiler.active_loras(request.get("loras"), shot.checkpoint)]


def _provider(name, keys):
    import nodes

    node = nodes.NODE_CLASS_MAPPINGS.get(name)
    if node is None:
        raise ValueError("Install the optional Geiru Context Suite to use this mode.")
    if getattr(node, "FUNCTION", None) != "patch" or not callable(getattr(node, "INPUT_TYPES", None)):
        raise ValueError("The installed Geiru Context Suite does not support this window adapter.")
    schema = node.INPUT_TYPES()
    sockets = set(schema.get("required", {})) | set(schema.get("optional", {}))
    if not keys <= sockets:
        raise ValueError("The installed Geiru Context Suite does not support this window adapter.")
    return accel.node_defaults(node, skip=keys)


def inspect(requested, family, payloads, compiled, weights, sampling, acceleration,
            run, *, guide=None, neural=None, finish=None, authored_cards=None,
            director_plan=False, cards=None, seed=None):
    """Build a window report using the same frame grid and sampler as the graph."""
    if requested is None:
        return None
    if (family.id != "h3" or not compiled or len(compiled) != authored_cards
            or any(shot is None for shot in compiled)):
        raise ValueError("Hybrid Windows needs one authored generation per MiniMax H3 card. "
                         "Use separate cards without merged passes, held cards or existing clips.")
    shot, payload = compiled[0], payloads[0]
    if any(one.continues or one.ends_on or one.continues_audio or one.ends_on_audio
           for one in compiled):
        raise ValueError("Hybrid Windows needs a self-contained shot without card-to-card seams.")

    mode = requested["mode"]
    timeline = None
    config = {}
    reason = ""
    length, overlap = requested["length"], requested["overlap"]
    if len(compiled) > 1:
        lengths = [one.frames for one in compiled]
        timeline = _timeline(lengths, length, overlap)
        if len(timeline.windows) == 1 and timeline.aligned_frames >= 39:
            length = timeline.aligned_frames - 17
            overlap = min(overlap, length - 17)
            timeline = _timeline(lengths, length, overlap)
            reason = "Window length was shortened to fit at least two windows across these cards."
        if len(timeline.windows) < 2:
            raise ValueError("These cards are too short for two Hybrid Windows.")
        numbers = list(cards or range(1, len(compiled) + 1))
        windows = _window_rows(timeline, numbers)
        # Provider options that keep latent anchors or run an independent
        # soundtrack would override the ownership at a hard cut.
        config.update(sound_first=False, back_capstone=False, keystone_swap=False)
    else:
        windows = _windows(shot.frames, requested)
    if len(windows) == 1:
        if mode == "director":
            raise ValueError("Window Director needs at least two windows. Use a smaller window.")
        return {"status": "ordinary", "windows": windows,
                "reason": "This shot fits in a single window and will use ordinary H3 sampling."}

    from .families.h3 import render as h3

    samplers = [h3.sampling_mod.for_payload(sampling, one_payload, one, weights)
                for one, one_payload in zip(compiled, payloads)]
    sampling = samplers[0]
    if (raylight.enabled(weights) or run.vdn or any(
            run.within(one_sampling, one, one_payload)
            for one_sampling, one, one_payload in zip(samplers, compiled, payloads))
            or acceleration.block_cache != "off" or acceleration.spectrum
            or (acceleration.vsa or {}).get("enabled") is True):
        raise ValueError("Hybrid Windows needs local H3 without VDN, a turbo lead-in, "
                         "step caches or VSA.")
    if (any(one.motion_fix or one.face or one.refine or one.redetail or one.screens
            or (guide is not None and one.guide is not None) for one in compiled)
            or neural or finish):
        raise ValueError("Hybrid Windows currently requires a shot without secondary "
                         "motion, face, guide, screen, upscale or finishing passes.")
    if timeline is not None:
        base = (shot.checkpoint, shot.width, shot.height)
        loras = _loras(payload, shot, weights)
        if any((one.checkpoint, one.width, one.height) != base
               or _loras(one_payload, one, weights) != loras
               or one_sampling != sampling
               for one, one_payload, one_sampling in zip(compiled[1:], payloads[1:], samplers[1:])):
            raise ValueError("Hybrid Windows cards must share checkpoint, canvas, "
                             "active LoRAs and sampler settings.")
    switch = requested["switch"]
    switch = min(6, sampling.steps - 1) if switch is None else switch
    if not 1 <= switch < sampling.steps:
        raise ValueError("Hybrid Windows needs an initial step and at least one blending step.")

    config.update(context_length=length, context_overlap=overlap,
                  switch_step=switch, split_conds_to_windows=False,
                  # Whole-picture mode and Director have different state lifetimes.
                  finished_handoff=mode == "director", crash_protection=False)
    defaults = _provider(HYBRID_NODE, {"model", *config})
    plan = {"status": "ready", "windows": windows, "model": {**defaults, **config}}
    if reason:
        plan["reason"] = reason
    if timeline is not None:
        plan["timeline"] = timeline
        plan["card_ranges"] = [
            {"card": number, "start_frame": card.start_frame, "end_frame": card.end_frame}
            for number, card in zip(numbers, timeline.cards)]
    if mode == "director":
        from .take_latents import model_stamp

        # A changed device/model route must not resume a compatible-looking
        # window with different weights. Names and active LoRAs are stamped
        # into the queue payload, the same way as for ordinary rendering.
        model_files = [model_stamp(weights.slots[slot].folder, weights.get(slot))
                       for slot in (shot.checkpoint, "clip", "vae", "audio_vae")]
        execution = [requested["signature"], shot.checkpoint, model_files,
                     sampling.seed, sampling.steps,
                     sampling.cfg, sampling.sampler_name, sampling.scheduler,
                     sampling.shift_video, sampling.shift_audio,
                     sampling.custom_sigmas, str(acceleration), switch, "window-adapter-v1"]
        if timeline is not None:
            execution += [lengths, seed, config, "multi-card-v1"]
        signature = hashlib.sha256(json.dumps(execution, sort_keys=True).encode("utf-8")).hexdigest()
        plan["signature"] = signature
        action = requested["action"]
        job_id, command = action.get("job_id"), action.get("action", "reroll")
        director_fields = {"model", "run_name", "rewind_to_window",
                           "new_seed_on_reroll", "action"}
        director_defaults = _provider(DIRECTOR_NODE, director_fields)
        if director_plan and not action:
            return plan
        if (not isinstance(job_id, str) or _JOB_ID.fullmatch(job_id) is None
                or not isinstance(command, str) or command not in _ACTIONS):
            raise ValueError("Start or resume Window Director with a project-specific job.")
        request_id = action.get("request_id")
        if not isinstance(request_id, str) or _JOB_ID.fullmatch(request_id) is None:
            raise ValueError("Window Director needs a new action ID for each queue request.")
        if action.get("signature") != signature:
            raise ValueError("Window Director inputs changed. Start a new job or restore its settings.")
        rewind = action.get("window", 1)
        if type(rewind) is not int or not 1 <= rewind <= len(windows):
            raise ValueError("Window Director rewind window is outside this job.")
        run_name = "continuity_" + hashlib.sha256(f"{job_id}:{signature}".encode()).hexdigest()
        plan["director"] = {
            **director_defaults, "run_name": run_name, "rewind_to_window": rewind,
            "new_seed_on_reroll": action.get("new_seed") is True, "action": command,
        }
        plan["request_id"] = request_id
    return plan


def model(graph, link, plan):
    timeline = plan.get("timeline")
    timing = json.dumps({
        "frames": [card.end_frame - card.start_frame for card in timeline.cards],
        "length": plan["model"]["context_length"],
        "overlap": plan["model"]["context_overlap"],
    }, sort_keys=True) if timeline is not None else ""
    request_id = plan.get("request_id", "")
    if timing or request_id:
        # Geiru creates a mutable handler. Force a fresh one for a changed
        # ownership map or Director action, even on the same checkpoint.
        cache_key = json.dumps([timing, request_id])
        link = graph.node(ROUTER_NODE, model=link, request_id=cache_key, timing="").out(0)
    patched = graph.node(HYBRID_NODE, model=link, **plan["model"]).out(0)
    if plan.get("director"):
        patched = graph.node(DIRECTOR_NODE, model=patched, **plan["director"]).out(0)
    if timing:
        patched = graph.node(ROUTER_NODE, model=patched, request_id="", timing=timing).out(0)
    return patched


class ContinuityH3HybridRouter(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id=ROUTER_NODE, display_name="Continuity H3 Hybrid Card Routing",
            category="Continuity/internal", is_dev_only=True,
            inputs=[io.Model.Input("model"), io.String.Input("timing"),
                    io.String.Input("request_id")],
            outputs=[io.Model.Output()])

    @classmethod
    def execute(cls, model, timing, request_id):
        # request_id participates in graph caching. The provider's run_name
        # stays fixed within the same Director job.
        if timing:
            from .hybrid_timing import install_router

            data = json.loads(timing)
            plan = _timeline(data["frames"], data["length"], data["overlap"])
            install_router(model.model_options.get("context_handler"), plan)
        return io.NodeOutput(model)


class ContinuityHybridPreview(io.ComfyNode):
    """Return a temporary playback file, with no adoptable take or finished metadata."""

    @classmethod
    def define_schema(cls):
        return io.Schema(node_id=PREVIEW_NODE, display_name="Continuity Window Preview",
                         category="Continuity/internal", is_dev_only=True, is_output_node=True,
                         inputs=[io.Custom("MMC_REEL").Input("reel"), io.Float.Input("fps")],
                         outputs=[io.Boolean.Output("done")])

    @classmethod
    def execute(cls, reel, fps):
        import folder_paths

        width, height = mux.reel_geometry(reel)
        directory, name, counter, subfolder, _ = folder_paths.get_save_image_path(
            "continuity-window/Preview", folder_paths.get_temp_directory(), width, height)
        filename = f"{name}_{counter:05}_.mp4"
        mux.write(os.path.join(directory, filename), reel, fps=float(fps),
                  crf=settings.video_crf(), metadata=None)
        return io.NodeOutput(True, ui={"mmc_video": [
            {"filename": filename, "subfolder": subfolder, "type": "temp"},
        ]})


NODES = [ContinuityHybridPreview, ContinuityH3HybridRouter]
