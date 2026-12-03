"""Queue native MiniMax H3 voice generation for the current project owner."""

import asyncio

from aiohttp import web
from server import PromptServer

from .. import assets, jobs, projects, voice_clone
from ..guard import same_origin
from .projects import _HEADERS, _body, _check_media_origin, _error


def _prepare(request, body):
    import av
    import folder_paths
    from comfy.samplers import KSampler

    store = projects.for_request(request)
    project_id = projects._id(body.get("project_id"))
    snapshot = store.get(project_id)["snapshot"]
    spec = voice_clone.parse_request(body, project_id, samplers=KSampler.SAMPLERS,
                                     schedulers=KSampler.SCHEDULERS)
    path = store.resolve_reference(spec.path)
    if assets.classify(path.name) not in ("audio", "video"):
        raise voice_clone.VoiceError("Choose an audio file or a video with sound.")
    try:
        with av.open(str(path)) as media:
            if len(media.streams.audio) == 0:
                raise voice_clone.VoiceError("The chosen reference has no readable audio.")
            stream = media.streams.audio[0]
            if stream.channels not in (1, 2):
                raise voice_clone.VoiceError("Choose a mono or stereo voice reference.")
    except av.error.FFmpegError as exc:
        raise voice_clone.VoiceError("The chosen reference has no readable audio.") from exc
    if spec.lora_name and spec.lora_name not in folder_paths.get_filename_list("loras"):
        raise voice_clone.VoiceError("Choose an installed H3 voice LoRA.")
    weights = voice_clone.pick_weights(snapshot)
    graph = voice_clone.build_graph(spec, weights, voice_clone.reference_ticket(store.owner, spec))
    return spec, graph


@PromptServer.instance.routes.post("/continuity/voice-clone")
@same_origin
async def queue_voice_clone(request):
    try:
        _check_media_origin(request)
        body = await _body(request)
        client_id = body.get("client_id")
        if client_id is not None and (not isinstance(client_id, str) or len(client_id) > 100):
            raise voice_clone.VoiceError("The voice generation request is invalid.")
        spec, graph = await asyncio.to_thread(_prepare, request, body)
        prompt_id = await jobs.enqueue(graph, client_id)
    except (projects.ProjectError, OSError) as exc:
        return _error(exc)
    except ValueError as exc:
        return web.json_response({"error": str(exc), "code": "voice_clone_invalid"},
                                 status=400, headers=_HEADERS)
    return web.json_response({"prompt_id": prompt_id, "duration": spec.duration, "frames": spec.frames},
                             status=202, headers=_HEADERS)
