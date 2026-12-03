"""Local account connection and protected field rewrites for the prompt editor."""

import asyncio
from urllib.parse import urlsplit

from aiohttp import web
from server import PromptServer

from .. import chatgpt_subscription, jobs, projects
from ..families import refine
from ..guard import same_origin
from .projects import _body, _check_media_origin, _error, _HEADERS
from .storage import _local


BASE = "/continuity/refine/subscription/chatgpt"
LOCAL_ONLY = "Open ComfyUI locally in single-user mode to use ChatGPT sign-in."
CHOOSE_MODEL = "Choose a model in the refiner settings before sending a message."
_STATUS_FIELDS = ("available", "connected", "pending", "error", "models")


def _single_user():
    from comfy.cli_args import args
    return not args.multi_user


def check_local(request):
    _check_media_origin(request)
    try:
        address = urlsplit("http://" + request.headers.get("Host", ""))
        local_host = address.hostname in {"localhost", "127.0.0.1", "::1"} and (
            address.username is None and not (address.path or address.query or address.fragment)
            and (address.port is None or address.port > 0))
    except ValueError:
        local_host = False
    browser = request.headers.get("Origin") or request.headers.get("Sec-Fetch-Site") in ("same-origin", "none")
    if not (local_host and _local(request) and browser and _single_user()) or request.headers.get("Authorization"):
        raise projects.ProjectError(LOCAL_ONLY, "chatgpt_local_only", 403)


def _reply(status):
    return web.json_response(status, headers=_HEADERS)


async def require_connected():
    status = await asyncio.to_thread(chatgpt_subscription.status)
    if not status["connected"]:
        raise projects.ProjectError(status.get("error") or "Sign in to ChatGPT in Model settings.",
                                    "chatgpt_sign_in_required", 401)


async def _account(request, action, fields):
    try:
        check_local(request)
        result = await asyncio.to_thread(action)
        return _reply({key: result[key] for key in fields if key in result})
    except (projects.ProjectError, OSError, ValueError, TypeError) as exc:
        return _error(exc)
    except refine.RefineError as exc:
        return web.json_response({"error": str(exc)}, status=400, headers=_HEADERS)


@PromptServer.instance.routes.get(BASE)
async def subscription_status(request):
    return await _account(request, chatgpt_subscription.status, _STATUS_FIELDS)


@PromptServer.instance.routes.post(BASE + "/login")
@same_origin
async def subscription_login(request):
    return await _account(request, chatgpt_subscription.start_login, ("url", "attempt_id"))


@PromptServer.instance.routes.post(BASE + "/logout")
@same_origin
async def subscription_logout(request):
    return await _account(request, chatgpt_subscription.logout, _STATUS_FIELDS)


@PromptServer.instance.routes.get(BASE + "/models")
async def subscription_models(request):
    return await _account(request, lambda: {"models": chatgpt_subscription.model_catalog()}, ("models",))


@PromptServer.instance.routes.post(BASE + "/rewrite")
@same_origin
async def subscription_rewrite(request):
    from .. import media, refine_routes, speech_ranges

    try:
        check_local(request)
        body = await _body(request)
        name = body.get("model")
        if not isinstance(name, str) or not name.strip() or len(name) > 300:
            raise projects.ProjectError(CHOOSE_MODEL)
        if body.get("kind") != "field" or body.get("field") not in (
                "prompt", "summary", "retention_analysis", "soundscape", "music", "segment"):
            raise projects.ProjectError("ChatGPT sign-in supports field and card drafts in the prompt editor.")
        await require_connected()
        # Reuse the field/speech/reference guards and remote job semantics.
        # Text-only mode also keeps the compiler from opening attached pictures.
        request_body = {**body, "model": name.strip(), "backend": "remote", "reference_images": False, "eject": False}
        answer_id = jobs.answer_later(
            lambda: refine_routes._run_field(request_body, _chat_override=chatgpt_subscription.chat), body.get("client_id"),
            (refine.RefineError, refine_routes.compiler.CompileError, media.MediaError, speech_ranges.SpeechRangeError))
        return _reply(jobs.answer_ticket(answer_id))
    except (projects.ProjectError, OSError, ValueError, TypeError) as exc:
        return _error(exc)
    except jobs.JobError as exc:
        return web.json_response({"error": str(exc)}, status=503, headers=_HEADERS)
