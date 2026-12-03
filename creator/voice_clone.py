"""MiniMax H3 reference-to-voice, using the native packed AV sampler."""

from dataclasses import dataclass
import hashlib
import hmac
import json
import math
import os
from pathlib import Path
import re
import secrets
import tempfile
import uuid

from . import outputs, projects, storage
from .output_names import claim_numbered_stem


LOAD_NODE = "ContinuityH3VoiceReference"
SAVE_NODE = "ContinuityH3SaveVoice"
SHELF = f"{outputs.MINIMAX_ROOT}/voice_audio"
CANVAS = 320
LANGUAGES = ("Korean", "English", "Japanese", "Chinese", "Spanish", "French",
             "German", "Portuguese", "Russian", "Italian", "Arabic")
FORMATS = {"flac": "flac", "wav": "pcm_s16le", "mp3": "libmp3lame"}
NEEDED_WEIGHTS = ("ref2va", "clip", "audio_vae")
_REFERENCE_KEY = secrets.token_bytes(32)
_TAGS = re.compile(r"<\s*/?\s*(?:d|subject|audio|picture|video)(?=\s|>)", re.IGNORECASE)


class VoiceError(ValueError):
    pass


@dataclass(frozen=True)
class VoiceRequest:
    path: str
    trim: tuple[float, float] | None
    prompt: str
    frames: int
    seed: int
    steps: int
    sampler_name: str
    scheduler: str
    format: str
    lora_name: str | None
    lora_strength: float
    title: str = ""

    @property
    def duration(self):
        return self.frames / 24


def compile_voice_prompt(text, language, gender="", voice=""):
    if not isinstance(text, str) or not text.strip() or len(text) > 4000:
        raise VoiceError("Enter the words to speak (up to 4,000 characters).")
    if "\0" in text or _TAGS.search(text):
        raise VoiceError("Enter the dialogue without model tags.")
    if language not in LANGUAGES:
        raise VoiceError("Choose a supported spoken language.")
    if gender not in ("", "female", "male"):
        raise VoiceError("Choose a supported voice gender.")
    if (not isinstance(voice, str) or len(voice) > 400 or "\0" in voice
            or len(voice.splitlines()) > 1 or any(ch in voice for ch in "\r\n<>")):
        raise VoiceError("Use a short, single-line voice description without model tags.")

    role = {"": "speaker", "female": "female speaker", "male": "male speaker"}[gender]
    direction = f", {voice.strip()}," if voice.strip() else ""
    spoken = f"<d>[{language}] {text}</d>"
    return (
        "subject definitions:\n"
        f"<Audio 1> is the voice reference for the {role} (S1).\n"
        f"<Subject 1> is the {role} with the voice of <Audio 1>.\n\n"
        "retention analysis:\n"
        "<Audio 1>: reference - the target speaker follows <Audio 1>'s voice timbre and measured delivery "
        "without copying the original signal.\n\n"
        "detailed description:\n"
        f"<Subject 1> (S1){direction} says: {spoken}\n\n"
        "overall soundscape:\n"
        f"<Subject 1>'s dialogue: {spoken}\n\n"
        "non diegetic music: N/A"
    )


def _number(value, minimum, maximum, message):
    if type(value) not in (int, float) or not minimum <= value <= maximum or not math.isfinite(value):
        raise VoiceError(message)
    return float(value)


def _title(value):
    if not isinstance(value, str) or len(value) > 120 or "\0" in value:
        raise VoiceError("Enter a voice title of up to 120 characters.")
    return value.strip()


def parse_request(body, project_id, *, samplers, schedulers):
    reference = body.get("reference")
    if not isinstance(reference, dict):
        raise VoiceError("Choose an audio reference.")
    path = reference.get("path")
    try:
        owner, _, _ = projects._reference(path)
    except projects.ProjectError as exc:
        raise VoiceError("Choose an audio reference saved to this project.") from exc
    if owner != project_id:
        raise projects.ProjectError("The reference belongs to another project.", "project_identity_conflict", 409)
    trim = reference.get("trim")
    if trim is not None:
        message = "Choose a valid audio reference range."
        if not isinstance(trim, dict):
            raise VoiceError(message)
        start = _number(trim.get("start"), 0, 86_400, message)
        end = _number(trim.get("end"), 0, 86_400, message)
        if end <= start:
            raise VoiceError(message)
        trim = (start, end)
    seconds = _number(body.get("duration", 10), 1, 60, "Voice duration must be between 1 and 60 seconds.")
    from comfy_extras.nodes_minimax_h3 import temporal_shape

    frames, _, _ = temporal_shape(round(seconds * 24))
    seed = body.get("seed")
    if seed is None:
        seed = secrets.randbits(64)
    if type(seed) is not int or not 0 <= seed < 2**64:
        raise VoiceError("Choose a valid seed.")

    lora = body.get("lora")
    lora_name, lora_strength = None, 1.0
    if lora is not None:
        if (not isinstance(lora, dict) or not isinstance(lora.get("name"), str) or
                not lora["name"].strip() or len(lora["name"]) > 512):
            raise VoiceError("Choose an installed H3 voice LoRA.")
        lora_name = lora["name"]
        lora_strength = _number(lora.get("strength", 1.0), -4, 4, "Choose a valid LoRA strength.")
    steps = body.get("steps", 8 if lora_name else 20)
    if type(steps) is not int or not 1 <= steps <= 100:
        raise VoiceError("Choose 1–100 voice generation steps.")
    sampler = body.get("sampler_name", "res_multistep")
    scheduler = body.get("scheduler", "simple")
    if sampler not in samplers or scheduler not in schedulers:
        raise VoiceError("Choose a valid voice sampler and scheduler.")
    format = body.get("format", "flac")
    if not isinstance(format, str) or format not in FORMATS:
        raise VoiceError("Choose FLAC, WAV or MP3.")
    prompt = compile_voice_prompt(body.get("text"), body.get("language", "English"),
                                 body.get("gender", ""), body.get("voice", ""))
    return VoiceRequest(path, trim, prompt, frames, seed, steps, sampler, scheduler, format,
                        lora_name, lora_strength, _title(body.get("title", "")))


def reference_ticket(owner, request):
    payload = json.dumps([owner, request.path, request.trim], ensure_ascii=True, separators=(",", ":"))
    stamp = hmac.new(_REFERENCE_KEY, payload.encode("ascii"), hashlib.sha256).hexdigest()
    return stamp + ":" + payload


def _read_reference_ticket(ticket):
    if not isinstance(ticket, str) or len(ticket) > 4096:
        raise VoiceError("Choose an audio reference saved to this project.")
    stamp, sep, payload = ticket.partition(":")
    if not sep or not re.fullmatch(r"[0-9a-f]{64}", stamp) or not payload.isascii():
        raise VoiceError("Choose an audio reference saved to this project.")
    expected = hmac.new(_REFERENCE_KEY, payload.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(stamp, expected):
        raise VoiceError("Choose an audio reference saved to this project.")
    return json.loads(payload)


def load_reference(ticket):
    from . import media

    owner, locator, trim = _read_reference_ticket(ticket)
    path = projects.resolve_runtime_reference(locator, owner=owner)
    try:
        waveform, rate = media._load_audio_file(os.fspath(path))
    except (OSError, ValueError) as exc:
        raise VoiceError("The chosen reference has no readable audio.") from exc
    if int(rate) <= 0 or waveform.ndim != 2 or waveform.shape[0] not in (1, 2):
        raise VoiceError("Choose a mono or stereo voice reference.")
    return media._cut_audio(path.name, {"waveform": waveform.unsqueeze(0), "sample_rate": int(rate)}, trim)


def pick_weights(snapshot):
    import folder_paths
    from . import chat, models, settings
    from .families.h3 import manifest, models as h3

    timeline = snapshot.get("timeline")
    timeline = timeline if isinstance(timeline, dict) else {}
    saved = timeline.get("models") if timeline.get("family", "h3") == "h3" else None
    remembered = settings.load().get("weights", {}).get("h3", {})
    if not isinstance(remembered, dict):
        remembered = {}
    selected = dict(remembered)
    if isinstance(saved, dict):
        selected.update({key: value for key, value in saved.items() if value})
    if any(not selected.get(key) for key in NEEDED_WEIGHTS):
        selected = {**chat.guess_weights(manifest.manifest(), models.available()), **selected}
    needed = {key: h3.SLOTS[key] for key in NEEDED_WEIGHTS}
    # Use the local installed weights and dtype. This isolated native sampler
    # has no video seam, remote Ray route or outer graph device overrides.
    dtype = selected.get("dtype")
    lookup = {key: selected.get(key) for key in needed}
    weights = models.Weights.from_blob({"models": {**lookup, "dtype": dtype}}, needed, routes=("ref2va",))
    models.check(weights, NEEDED_WEIGHTS)
    for key, slot in needed.items():
        filename = weights.get(key)
        folder = models.GGUF_FOLDERS.get(slot.folder, slot.folder) if models.is_gguf(filename) else slot.folder
        if filename not in folder_paths.get_filename_list(folder):
            raise VoiceError(f"{slot.label.capitalize()} was not found. Check the MiniMax H3 weights.")
    return weights


def build_graph(request, weights, ticket):
    from comfy_execution.graph_utils import GraphBuilder
    from . import models

    graph = GraphBuilder(prefix="")
    links = models.Links(graph, weights, routes=("ref2va",))
    reference = graph.node(LOAD_NODE, ticket=ticket).out(0)
    conditioned = graph.node("MiniMaxH3ReferenceToVideo", clip=links.clip, audio_vae=links.audio_vae,
                             prompt=request.prompt, width=CANVAS, height=CANVAS, length=request.frames,
                             ref_image_size="match", **{"ref_audios.ref_audio_0": reference})
    model = links.ref2va
    if request.lora_name:
        model = graph.node("LoraLoaderModelOnly", model=model, lora_name=request.lora_name,
                           strength_model=request.lora_strength).out(0)
    guider = graph.node("BasicGuider", model=model, conditioning=conditioned.out(0)).out(0)
    sigmas = graph.node("BasicScheduler", model=links.ref2va, steps=request.steps,
                        scheduler=request.scheduler, denoise=1.0).out(0)
    sampler = graph.node("KSamplerSelect", sampler_name=request.sampler_name).out(0)
    noise = graph.node("RandomNoise", noise_seed=request.seed).out(0)
    sample = graph.node("SamplerCustomAdvanced", noise=noise, guider=guider, sampler=sampler,
                        sigmas=sigmas, latent_image=conditioned.out(1)).out(0)
    audio = graph.node("VAEDecodeAudio", samples=sample, vae=links.audio_vae).out(0)
    graph.node(SAVE_NODE, audio=audio, format=request.format, take_id=uuid.uuid4().hex, title=request.title)
    return graph.finalize()


def write_audio(audio, format, title=""):
    import av
    import numpy as np

    if format not in FORMATS:
        raise VoiceError("Choose FLAC, WAV or MP3.")
    title = _title(title)
    waveform, rate = audio["waveform"], audio["sample_rate"]
    if (waveform.ndim != 3 or waveform.shape[0] != 1 or waveform.shape[1] not in (1, 2)
            or waveform.shape[2] < 1 or type(rate) is not int or not 1 <= rate <= 384_000):
        raise VoiceError("The generated audio is invalid.")
    samples = waveform[0].detach().float().cpu().numpy()
    if not np.isfinite(samples).all():
        raise VoiceError("The generated audio is invalid.")
    directory = Path(outputs.managed_folder(SHELF))
    directory.mkdir(parents=True, exist_ok=True)
    counters = Path(storage._safe(os.fspath(Path(outputs.directory()).parent), "machine/voice-audio-numbers"))
    layout = "mono" if samples.shape[0] == 1 else "stereo"
    rates = (8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000)
    output_rate = min(rates, key=lambda choice: abs(choice - rate)) if format == "mp3" else rate
    with tempfile.NamedTemporaryFile(dir=directory, prefix=".voice-", delete=False) as handle:
        temporary = Path(handle.name)
    try:
        with av.open(os.fspath(temporary), "w", format=format) as container:
            stream = container.add_stream(FORMATS[format], rate=output_rate)
            stream.layout = layout
            if format == "mp3":
                stream.bit_rate = 192_000 if output_rate >= 32_000 else 64_000
            for start in range(0, samples.shape[1], 4096):
                frame = av.AudioFrame.from_ndarray(
                    np.ascontiguousarray(samples[:, start:start + 4096]), format="fltp", layout=layout)
                frame.sample_rate = rate
                for packet in stream.encode(frame):
                    container.mux(packet)
            for packet in stream.encode():
                container.mux(packet)
        while True:
            stem = claim_numbered_stem(directory, counters, title, fallback="Voice",
                                       file_suffix_pattern=r"\.(?:flac|wav|mp3)")
            filename = f"{stem}.{format}"
            target = directory / filename
            try:
                if os.name == "nt":
                    temporary.rename(target)
                else:
                    os.link(temporary, target)
                break
            except FileExistsError:
                continue
    finally:
        temporary.unlink(missing_ok=True)
    return {"filename": filename, "subfolder": SHELF, "type": "output", "kind": "audio",
            "continuity_output": True, "format": format, "duration": samples.shape[1] / rate}
