"""Build independent location views from an existing photograph and optionally film one shot."""

import json
import math
import re
from dataclasses import dataclass
from pathlib import Path, PurePosixPath, PureWindowsPath
from secrets import randbits
from types import SimpleNamespace

from .families.h3image import still
from .outputs import H3_LOCATION_SHEETS
from .prompt_techniques import unwrap_techniques

OUTPUT_FOLDER = H3_LOCATION_SHEETS
LEGACY_OUTPUT_FOLDER = "continuity/location_sheets"
VIDEO_SAVER = "ContinuityLocationSheetVideoSave"
ANGLES = {
    "front": ("front view", "Retain the original frontal viewpoint and level horizon."),
    "front-left": ("front left three-quarter view", "Move the camera 45 degrees around the scene to the left and look back toward the same center."),
    "front-right": ("front right three-quarter view", "Move the camera 45 degrees around the scene to the right and look back toward the same center."),
    "left": ("left side view", "Move the camera a quarter turn to the left and photograph the space side-on."),
    "right": ("right side view", "Move the camera a quarter turn to the right and photograph the space side-on."),
    "rear-left": ("rear left three-quarter view", "Move the camera around the left side to a rear diagonal, about 135 degrees from the original position, and look back at the scene."),
    "rear-right": ("rear right three-quarter view", "Move the camera around the right side to a rear diagonal, about 135 degrees from the original position, and look back at the scene."),
    "reverse": ("reverse view", "Move the camera to the opposite side and look back toward the original camera position."),
    "side": ("side view", "Move the camera to the side for a distinct lateral view across the same space."),
    "eye-level": ("eye-level view", "Place the camera at standing eye height with a level horizon, facing the original scene."),
    "low": ("low-angle view", "Lower the camera to about knee height and tilt upward toward the same space."),
    "ground": ("ground-level view", "Place the camera just above the ground and look across it nearly parallel to the surface."),
    "high": ("high-angle view", "Raise the camera and look down into the same space from above."),
    "overhead": ("top-down view", "Position the camera directly above the space and aim vertically downward."),
    "close": ("close view", "Physically move closer to an existing prominent feature of the original scene. Maintain the focal length and show nearby surface detail."),
    "wide": ("distant establishing view", "Step the camera back at the same focal length and frame the overall layout and existing landmarks."),
}
VIEW_IDS = tuple(ANGLES)
_CUSTOM_ID = re.compile(r"custom-([1-9][0-9]?)")
CONTINUITY = ("Preserve the physical layout, landmarks, materials, lighting and time of day of the original location. "
              "Show only what is visible from the requested camera. Infer newly revealed surfaces from the surroundings.")
_CAMERA_WORDS = json.loads((Path(__file__).resolve().parents[1] / "web" / "creator" /
                            "location-camera-language.json").read_text(encoding="utf-8"))

# Each list is in preference order. Match installed basenames, retaining the
# real relative path (including a platform's native subfolder separators).
_H3_CLIP = ("text_encoders", ("qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
                              "qwen3vl_32b_minimax_h3_int8_convrot.safetensors",
                              "qwen3vl_32b_minimax_h3_bf16.safetensors"))
_H3_VIDEO = {
    "model": ("diffusion_models", ("minimax_h3_fused_refdelta_r1024_turbo8_mystic07_int8_convrot.safetensors",
                                  "minimax_h3_ref2va_pruned_int8_convrot.safetensors", "minimax_h3_ref2va.safetensors")),
    "clip": _H3_CLIP,
    "vae": ("vae", ("minimax_h3_video_vae_fp16.safetensors", "minimax_h3_video_vae_int8_convrot.safetensors")),
    "audio_vae": ("vae", ("minimax_h3_audio_vae_fp32.safetensors",)),
}
_SHARED_NODES = {"UNETLoader", "CLIPLoader", "VAELoader", "VAEDecode", "LoadImage", "MiniMaxH3SaveImage"}
_IMAGE_NODES = _SHARED_NODES | {still.CONDITIONING_NODE, "ManualSigmas", "ConditioningZeroOut",
                                "KSamplerSelect", "SamplerCustom", "KSampler"}
_VIDEO_NODES = _SHARED_NODES | {"MiniMaxH3SigmaShift", "MiniMaxH3ReferenceToVideo", "VAEDecodeAudio",
                                "CreateVideo", VIDEO_SAVER, "BasicScheduler", "RandomNoise", "BasicGuider",
                                "SamplerCustomAdvanced", "KSamplerSelect"}


def _node_requirements(registry, required_nodes):
    missing = sorted(required_nodes.difference(registry))
    if "CLIPLoader" in registry and "minimax" not in registry["CLIPLoader"].INPUT_TYPES()["required"]["type"][0]:
        missing.append("CLIPLoader (minimax)")
    return missing


def _inventory(models=None):
    import folder_paths
    import nodes
    from . import sheet_image

    files = (sheet_image._recommended(sheet_image._choices()) if models is None or models == {}
             else sheet_image.resolve_sheet_models(models, prestage=True))
    registry = nodes.NODE_CLASS_MAPPINGS
    missing = _node_requirements(registry, _IMAGE_NODES)
    image_examples = {"model": "minimax_h3_image_pruned_int8_convrot.safetensors",
                      "clip": _H3_CLIP[1][0], "vae": "minimax_h3_image_vae_fp16.safetensors"}
    for field, example in image_examples.items():
        if not files[field]:
            missing.append(f"models/{sheet_image._FOLDERS[field]}/{example}")
    video = {}
    video_missing = _node_requirements(registry, _VIDEO_NODES)
    for role, (folder, candidates) in _H3_VIDEO.items():
        installed = {PurePosixPath(name.replace("\\", "/")).name.lower(): name
                     for name in folder_paths.get_filename_list(folder)}
        video[role] = next((installed[name] for name in candidates if name in installed), None)
        if not video[role]:
            video_missing.append(f"models/{folder}/{candidates[0]}")
    status = {"available": not missing, "engine": "h3image", "missing": missing,
              "loras": folder_paths.get_filename_list("loras"),
              "video_available": not video_missing, "video_missing": video_missing}
    return status, files, video


def capabilities(models=None):
    from . import settings

    return {**_inventory(models)[0], "image_defaults": settings.load()["sheet_defaults"]}


def _plain_text(value):
    if not isinstance(value, str) or "\0" in value or len(value) > 4000:
        raise ValueError("Use up to 4,000 characters per location prompt.")
    return value.strip()


def _text(value):
    return unwrap_techniques(_plain_text(value)).strip()


def image_name(source):
    if not isinstance(source, str) or not source.strip() or len(source) > 2048 or "\0" in source:
        raise ValueError("Choose a location photograph.")
    source = source.strip()
    if PureWindowsPath(source).anchor or ".." in PureWindowsPath(source).parts:
        raise ValueError("Choose the photograph from the file picker.")
    return source


@dataclass(frozen=True)
class View:
    label: str
    direction: str
    prompt: str
    guide: str | None


def view_order(key):
    if key in VIEW_IDS:
        return VIEW_IDS.index(key)
    custom = _CUSTOM_ID.fullmatch(key)
    if custom:
        return len(VIEW_IDS) + int(custom[1])
    raise ValueError("Choose a supported location view.")


def _camera_direction(camera):
    if not isinstance(camera, dict):
        raise ValueError("Choose a camera position for the custom view.")
    mode = camera.get("mode", "orbit")
    if mode not in ("orbit", "free"):
        raise ValueError("Choose orbit or free camera placement.")
    limits = {"azimuth": (-180, 180), "elevation": (-85, 85), "distance": (0.25, 4),
              "target_x": (0, 1), "target_y": (0, 1)}
    if mode == "free":
        limits.update(distance=(1, 1), offset_x=(-2, 2), offset_y=(-2, 2), offset_z=(-2, 2))
    for name, (lower, upper) in limits.items():
        value = camera.get(name)
        if type(value) not in (int, float) or not lower <= value <= upper:
            raise ValueError(f"Choose a valid camera {name} between {lower} and {upper}.")
    # Match the precision of the live camera brief, including fractional gesture values.
    def rounded(value, scale=100):
        magnitude = math.floor(abs(value) * scale + .5) / scale
        return -magnitude if value < 0 else magnitude

    words = _CAMERA_WORDS
    azimuth, elevation, distance = (rounded(camera[name]) for name in ("azimuth", "elevation", "distance"))
    x, y = (rounded(camera[name] * 100, 10) for name in ("target_x", "target_y"))
    pivot = words["center"] if x == y == 50 else words["pivot"].format(x=f"{x:g}", y=f"{y:g}")
    side = "right" if azimuth >= 0 else "left"
    angle = abs(azimuth)
    if mode == "free":
        moves = []
        for axis, positive, negative in (("offset_x", "right", "left"), ("offset_y", "up", "down"),
                                         ("offset_z", "forward", "backward")):
            value = rounded(camera[axis])
            if value:
                moves.append(f"{abs(value):g} units {positive if value > 0 else negative}")
        position = words["move"].format(offsets=", ".join(moves)) if moves else words["still"]
        turns = []
        if azimuth:
            turns.append(words["pan"].format(angle=f"{angle:g}", side=side))
        if elevation:
            turns.append(words["tilt"].format(angle=f"{abs(elevation):g}", side="down" if elevation > 0 else "up"))
        heading = words["turn"].format(angles=" and ".join(turns)) if turns else words["heading"]
        return " ".join(filter(None, (pivot, position, heading, words["parallax"] if moves else "", words["lens"])))
    view = words["sectors"][int((angle + 22.5) // 45)].format(side=side)
    bearing = words["orbit"].format(angle=f"{angle:g}", side=side, view=view) if azimuth else words["bearing"]
    height = words["level"] if not elevation else words["raised" if elevation > 0 else "lowered"].format(
        angle=f"{abs(elevation):g}")
    framing = words["distance"] if distance == 1 else words["near" if distance < 1 else "far"].format(
        distance=f"{distance:g}")
    return " ".join((pivot, bearing, height, framing, words["lens"]))


def _request(body):
    if not isinstance(body, dict):
        raise ValueError("Choose a location photograph and at least one view.")
    source = image_name(body.get("source"))
    rows = body.get("views")
    if not isinstance(rows, list) or not 1 <= len(rows) <= len(ANGLES) + 99:
        raise ValueError("Select at least one location view.")
    selected = {}
    for row in rows:
        key = row.get("id") if isinstance(row, dict) else None
        if not isinstance(key, str) or key in selected:
            raise ValueError("Choose each supported location view once.")
        if key in ANGLES:
            if row.get("guide") or row.get("camera") or "camera_instruction" in row:
                raise ValueError("Use a custom view to set a camera position.")
            label, direction = ANGLES[key]
        elif _CUSTOM_ID.fullmatch(key):
            label = "custom camera view " + key.removeprefix("custom-")
            direction = _camera_direction(row.get("camera"))
            if "camera_instruction" in row:
                direction = _plain_text(row["camera_instruction"]) or direction
        else:
            raise ValueError("Choose a supported location view.")
        guide = image_name(row["guide"]) if row.get("guide") is not None else None
        # A single photograph supplies no reverse-facing surfaces. Old drafts may
        # still carry a projected guide for one of these angles.
        if guide and abs(row["camera"]["azimuth"]) >= 90:
            guide = None
        selected[key] = View(label, direction, _text(row.get("prompt", "")), guide)
    video = body.get("final_video", False)
    if type(video) is not bool:
        raise ValueError("Final video must be on or off.")
    if video and len(selected) > 8:
        raise ValueError("Choose at most eight views for a final video (nine pictures including the original).")
    loras = body.get("loras", [])
    if not isinstance(loras, list) or len(loras) > 32:
        raise ValueError("Choose up to 32 location sheet LoRAs.")
    for entry in loras:
        if not isinstance(entry, dict) or not isinstance(entry.get("name"), str) or not entry["name"].strip():
            raise ValueError("Choose a named location sheet LoRA.")
        triggers = entry.get("triggers") or []
        if not isinstance(triggers, list) or any(not isinstance(word, str) for word in triggers):
            raise ValueError("Use a list of trigger words for each LoRA.")
    return source, dict(sorted(selected.items(), key=lambda item: view_order(item[0]))), video, (
        _text(body.get("video_prompt", "")) if video else ""), loras


def _reference(source):
    from PIL import Image
    from . import media

    path = media.resolve(source)
    try:
        with Image.open(path) as photo:
            if getattr(photo, "is_animated", False):
                raise ValueError("Choose one still location photograph.")
            width, height = photo.size
            if photo.getexif().get(274) in (5, 6, 7, 8):
                width, height = height, width
    except Image.DecompressionBombError as error:
        raise ValueError("The location photograph is too large to open. Choose a smaller copy.") from error
    except Image.UnidentifiedImageError as error:
        raise ValueError("The selected file could not be opened as a location photograph.") from error
    return ("ContinuityLiftLoadImage" if media.uses_scoped_image_loader(source) else "LoadImage"), width / height


def _canvas(aspect, megapixels):
    aspect = max(9 / 21, min(21 / 9, aspect))
    height = math.sqrt(megapixels * 1048576 / aspect)
    return {"width": round(height * aspect / 32) * 32, "height": round(height / 32) * 32}


def _load_video(graph, weights):
    model = graph.node("UNETLoader", unet_name=weights["model"], weight_dtype="default").out(0)
    clip = graph.node("CLIPLoader", clip_name=weights["clip"], type="minimax", device="default").out(0)
    vae = graph.node("VAELoader", vae_name=weights["vae"]).out(0)
    return model, clip, vae


def _sample(graph, sampler, sigmas, model, positive, latent, vae, seed):
    noise = graph.node("RandomNoise", noise_seed=seed).out(0)
    guider = graph.node("BasicGuider", model=model, conditioning=positive).out(0)
    sample = graph.node("SamplerCustomAdvanced", noise=noise, guider=guider, sampler=sampler,
                        sigmas=sigmas, latent_image=latent).out(0)
    return graph.node("VAEDecode", samples=sample, vae=vae).out(0), sample


def _images(graph, files, source, views, canvas, steps, loras, seed):
    from . import render_image, sheet_image
    from .compile_image import active_image_loras, collect_triggers

    row = {**still.PRESTAGE_ROW, "steps": steps, "exact_image_sigmas": True}
    options = {"speed": "standard", "grain": "off", "sampling": row}
    sampling = sheet_image._sampling_plan(options)
    weights = render_image.ImageWeights(arch=still.ARCH, files=files)
    payload = SimpleNamespace(control=None, refs=[source], checkpoint_field="model")
    render_image.check(weights, payload, still)
    render_image.check_vision(weights, payload, still)
    model = render_image.emit_unet(graph, weights, "model")
    for name, strength in sheet_image._user_loras(loras):
        model = graph.node(still.LORA_NODE, model=model, lora_name=name, strength_model=strength).out(0)
    # This preview carries the executing prompt ID even on installations with native previews disabled.
    model = render_image.core.builtin_preview(graph, model, render_image.PREVIEW_FPS)
    triggers = collect_triggers(active_image_loras(loras))
    clip = render_image.emit_loader(graph, weights, "clip", type=still.CLIP_TYPE)
    vae = render_image.emit_loader(graph, weights, "vae")
    for key, view in views.items():
        if view.guide:
            loader, _ = _reference(view.guide)
            # MiniMaxH3ImageConditioning defines image_1 as the image being edited.
            references = [graph.node(loader, image=view.guide).out(0), source]
            brief = ("Complete <Picture 1>, the target camera composition, into one finished photograph. "
                     "Keep its framing and perspective. Reconstruct its missing regions and correct projection "
                     "distortions using <Picture 2>, the original location photograph, for scene details.")
        else:
            references = [source]
            brief = "Photograph the location in <Picture 1> from the following camera viewpoint."
        prompt = " ".join(filter(None, (brief, view.direction, CONTINUITY, view.prompt)))
        if triggers:
            prompt = f"{', '.join(triggers)}, {prompt}"
        image = sheet_image._sample(graph, model=model, clip=clip, vae=vae, references=references,
                                    prompt=prompt, **canvas, settings={**options, "seed": seed}, sampling=sampling)
        yield key, image


def _video(graph, weights, pictures, views, canvas, instruction, run_id, seed):
    from . import models, sampling

    model, clip, vae = _load_video(graph, weights)
    audio_vae = graph.node("VAELoader", vae_name=weights["audio_vae"]).out(0)
    defaults = sampling.DEFAULTS
    model = graph.node("MiniMaxH3SigmaShift", model=model, shift_video=defaults["shift_video"],
                       shift_audio=defaults["shift_audio"]).out(0)
    model = models.builtin_preview(graph, model, 24)
    labels = ["<Picture 1> is the original location."]
    labels.extend(f"<Picture {index}> is the {view.label} of this location."
                  for index, view in enumerate(views.values(), 2))
    prompt = " ".join([*labels, "Keep the geography, materials and lighting consistent.",
                       instruction or "Show a single steady establishing shot of this place."])
    refs = {f"ref_images.ref_image_{index}": image for index, image in enumerate(pictures)}
    conditioning = graph.node("MiniMaxH3ReferenceToVideo", clip=clip, vae=vae, audio_vae=audio_vae,
                              prompt=prompt, **canvas, length=124, ref_image_size="match", **refs)
    sampler = graph.node("KSamplerSelect", sampler_name=defaults["sampler_name"]).out(0)
    steps = 4 if "turbo8" in weights["model"].lower() else defaults["steps"]
    sigmas = graph.node("BasicScheduler", model=model, scheduler=defaults["scheduler"], steps=steps, denoise=1.0).out(0)
    image, sample = _sample(graph, sampler, sigmas, model, conditioning.out(0), conditioning.out(1), vae, seed)
    audio = graph.node("VAEDecodeAudio", samples=sample, vae=audio_vae).out(0)
    video = graph.node("CreateVideo", images=image, audio=audio, fps=24).out(0)
    return graph.node(VIDEO_SAVER, video=video, run_id=run_id).out(0)[0]


def save_video(video, run_id, hidden):
    from tempfile import TemporaryDirectory
    from comfy.cli_args import args
    from comfy_api.latest import Types
    from . import outputs

    if not isinstance(run_id, str) or not re.fullmatch("[0-9a-f]{32}", run_id):
        raise ValueError("Invalid location sheet run.")
    prefix = f"{OUTPUT_FOLDER}/{run_id}/video"
    directory, stem, counter, subfolder, _ = outputs.save_path(prefix, *video.get_dimensions())
    filename = f"{stem}_{counter:05}_.mp4"
    metadata = None
    if not args.disable_metadata:
        metadata = dict(hidden.extra_pnginfo or {})
        if hidden.prompt is not None:
            metadata["prompt"] = hidden.prompt
    # Only publish completed MP4s in the run directory reported by the results endpoint.
    with TemporaryDirectory(prefix=".pending-", dir=directory) as temp:
        pending = Path(temp) / filename
        video.save_to(str(pending), format=Types.VideoContainer("mp4"), codec=Types.VideoCodec("auto"),
                      metadata=metadata or None)
        pending.replace(Path(directory) / filename)
    return {"filename": filename, "subfolder": subfolder.replace("\\", "/"), "type": "output", "continuity_output": True}


def build(body, run_id):
    from comfy_execution.graph_utils import GraphBuilder
    from . import settings, visionweights
    import folder_paths

    if not isinstance(run_id, str) or not re.fullmatch("[0-9a-f]{32}", run_id):
        raise ValueError("Invalid location sheet run.")
    filename, views, final_video, instruction, loras = _request(body)
    image_settings = body.get("image_settings", {})
    if not isinstance(image_settings, dict) or image_settings.keys() - {"megapixels", "steps"}:
        raise ValueError("Choose a sheet resolution of 4, 8 or 16 MP and 1 to 200 image steps.")
    image_settings = {**settings.load()["sheet_defaults"], **image_settings}
    if not settings._valid_sheet_defaults(image_settings):
        raise ValueError("Choose a sheet resolution of 4, 8 or 16 MP and 1 to 200 image steps.")
    seed = body.get("seed")
    if seed is None:
        seed = randbits(53)
    elif type(seed) is not int or not 0 <= seed < 1 << 53:
        raise ValueError("Use a whole number from 0 to 9007199254740991 for the location sheet seed.")
    loader, aspect = _reference(filename)
    status, image_weights, video_weights = _inventory(body.get("models"))
    if not status["available"]:
        raise ValueError(" / ".join(status["missing"]))
    if final_video and not status["video_available"]:
        raise ValueError("MiniMax H3 video: " + ", ".join(status["video_missing"]))
    if final_video:
        encoder = video_weights["clip"]
        if visionweights.has_vision(folder_paths.get_full_path("text_encoders", encoder)) is False:
            raise ValueError(f"Choose an H3 text encoder with a vision tower: {encoder}")
    graph = GraphBuilder(prefix="location-")
    source = graph.node(loader, image=filename).out(0)
    prefix = f"{OUTPUT_FOLDER}/{run_id}"
    pictures = [source]
    results = []
    canvas = _canvas(aspect, image_settings["megapixels"])
    for key, image in _images(graph, image_weights, source, views, canvas, image_settings["steps"], loras, seed):
        save = graph.node("MiniMaxH3SaveImage", images=image, filename_prefix=f"{prefix}/{key}")
        results.append({"id": key, "node_id": save.out(0)[0]})
        pictures.append(image)
    video_node = _video(graph, video_weights, pictures, views, _canvas(aspect, 1), instruction, run_id, seed) if final_video else None
    return graph.finalize(), {"views": results, "video_node": video_node, "engine": status["engine"], "seed": seed, **canvas}
