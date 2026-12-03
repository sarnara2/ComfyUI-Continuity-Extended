"""The project and media API. Requests only see the active ComfyUI user's projects."""

import asyncio
import os
from pathlib import Path, PureWindowsPath
import tempfile

from aiohttp import web
import folder_paths
from server import PromptServer

from .. import assets, folder_reveal, folders, legacy_media, outputs, projects, storage
from ..guard import _same_origin, same_origin
from .storage import _local
from .diagnostics import io_error_response, os_error_detail


_HEADERS = {"Cache-Control": "no-store"}


def _error(exc):
    if isinstance(exc, projects.ProjectError):
        return web.json_response({"error": str(exc), "code": exc.code, **exc.details}, status=exc.status, headers=_HEADERS)
    if isinstance(exc, FileNotFoundError):
        return web.json_response({"error": "A project file could not be found.", "code": "project_missing",
                                  "detail": os_error_detail(exc)}, status=404, headers=_HEADERS)
    filesystem = io_error_response(exc, headers=_HEADERS)
    if filesystem is not None:
        return filesystem
    if isinstance(exc, OSError):
        return web.json_response({"error": "The project folder could not be read or written.",
                                  "code": "project_io_failed", "detail": os_error_detail(exc)}, status=500, headers=_HEADERS)
    return web.json_response({"error": "The project request is invalid.", "code": "project_invalid"}, status=400, headers=_HEADERS)


async def _body(request):
    try:
        body = await request.json()
    except (TypeError, ValueError) as exc:
        raise projects.ProjectError("Send the project data as JSON.") from exc
    if not isinstance(body, dict):
        raise projects.ProjectError("Send the project data as a JSON object.")
    return body


def _local_only(request):
    if not _local(request):
        raise projects.ProjectError("Use the local ComfyUI window to choose or open a machine folder.",
                                    "project_local_only", 403)


def _check_media_origin(request):
    origin = request.headers.get("Origin")
    if request.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none") or (
            origin is not None and not _same_origin(origin, request.headers.get("Host", ""))):
        raise projects.ProjectError("That request came from another site.", "project_forbidden", 403)


async def _run(request, action, *, migrate=True):
    try:
        def run():
            store = projects.for_request(request, migrate=migrate)
            data = action(store)
            if store.owner != "default" and isinstance(data, dict):
                listed = data.get("projects") or ([data["project"]] if isinstance(data.get("project"), dict) else [])
                grants = [outputs.project_video_outputs.stream_grant(store.owner, row["id"]) for row in listed
                          if row.get("id") and not row.get("missing")]
                if grants:
                    data["video_access"] = grants
            return data
        data = await asyncio.to_thread(run)
        return web.json_response(data, headers=_HEADERS)
    except (projects.ProjectError, OSError, ValueError, KeyError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.get("/continuity/projects")
async def project_list(request):
    def listing(store):
        with projects._LOCK:
            rows = store.list_projects()
            hidden = [key for key, entry in store._index().items()
                      if isinstance(entry, dict) and entry.get("hidden") and not entry.get("deletion")]
            return {"projects": rows, "hidden": hidden, "default_parent": os.fspath(store.root)}
    return await _run(request, listing)


@PromptServer.instance.routes.post("/continuity/projects")
@same_origin
async def project_create(request):
    try:
        body = await _body(request)
        if body.get("parent") is not None or body.get("output_root") is not None:
            _local_only(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: store.create(body.get("id"), body.get("snapshot"),
                      title=body.get("title"), parent=body.get("parent"), output_root=body.get("output_root"),
                      source_id=body.get("source_id"), duplicate=body.get("duplicate", False)))


@PromptServer.instance.routes.post("/continuity/projects/locate")
@same_origin
async def project_locate(request):
    try:
        _local_only(request)
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: {"project": store.locate(body.get("folder"), body.get("id"))})


@PromptServer.instance.routes.get("/continuity/projects/{id}")
async def project_get(request):
    return await _run(request, lambda store: {"project": store.get(request.match_info["id"])})


@PromptServer.instance.routes.post("/continuity/projects/{id}/remove")
@same_origin
async def project_remove(request):
    from ..project_remove import remove

    try:
        body = await _body(request)
        if body.get("mode") == "local":
            _local_only(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: remove(store, request.match_info["id"], body.get("mode"),
                      body.get("revision"), body.get("folder")), migrate=False)


@PromptServer.instance.routes.post("/continuity/projects/{id}/previous-snapshot-match")
@same_origin
async def project_previous_snapshot_match(request):
    try:
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: store.previous_snapshot_match(
        request.match_info["id"], body.get("revision"), body.get("snapshot"),
        head_revision=body.get("head_revision")), migrate=False)


@PromptServer.instance.routes.post("/continuity/projects/{id}/last-video/ticket")
@same_origin
async def project_video_ticket(request):
    from .. import project_last_video

    try:
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: {
        "ticket": project_last_video.capture(store, request.match_info["id"], body.get("node")),
    })


@PromptServer.instance.routes.get("/continuity/projects/{id}/card-takes")
async def project_card_takes(request):
    from .. import card_take_history

    project = request.match_info["id"]
    card = request.query.get("card")
    if card is None:
        return await _run(request, lambda store: {"whole": card_take_history.last_whole(store, project)}, migrate=False)
    return await _run(request, lambda store: {"takes": card_take_history.card_history(store, project, card)}, migrate=False)


@PromptServer.instance.routes.get("/continuity/projects/{id}/last-video")
async def project_last_video_info(request):
    from .. import project_last_video

    def info(store):
        match = project_last_video.resolve(store, request.match_info["id"])
        return {"video": match[0] if match else None}

    return await _run(request, info)


@PromptServer.instance.routes.get("/continuity/projects/{id}/last-video/content")
async def project_last_video_content(request):
    from .. import project_last_video

    try:
        _check_media_origin(request)
        version = request.query.get("version", "")
        access = request.query.get("access", "")
        owner = request.query.get("owner", "")
        # Native video/range requests do not carry ComfyUI's selected user
        # header. The secret in the owner's completion record authorizes only
        # that exact file version and remains valid across a process restart.
        if not projects._DIGEST.fullmatch(version) or not projects._DIGEST.fullmatch(access) or not owner:
            raise FileNotFoundError
        match = await asyncio.to_thread(lambda: project_last_video.resolve(
            projects.for_owner(owner, migrate=False), request.match_info["id"], version, access))
        if not match:
            raise FileNotFoundError
        return web.FileResponse(match[1], headers={**_HEADERS, "X-Content-Type-Options": "nosniff",
                                                   "Content-Security-Policy": "sandbox; default-src 'none'",
                                                   "Cross-Origin-Resource-Policy": "same-origin"})
    except (projects.ProjectError, OSError, ValueError, KeyError, TypeError) as exc:
        return _error(exc)


@PromptServer.instance.routes.put("/continuity/projects/{id}")
@same_origin
async def project_save(request):
    try:
        body = await _body(request)
        if "output_root" in body:
            _local_only(request)
    except projects.ProjectError as exc:
        return _error(exc)
    fields = {key: body[key] for key in ("title", "output_root") if key in body}
    return await _run(request, lambda store: store.save(request.match_info["id"], body.get("base_revision"),
                      body.get("op_id"), body.get("snapshot"), **fields))


@PromptServer.instance.routes.get("/continuity/projects/{id}/versions")
async def project_versions(request):
    return await _run(request, lambda store: {"versions": store.list_versions(request.match_info["id"])})


@PromptServer.instance.routes.post("/continuity/projects/{id}/versions")
@same_origin
async def project_version_save(request):
    try:
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: {"version": store.save_version(request.match_info["id"],
                      body.get("id"), body.get("title"), body.get("base_revision"))})


@PromptServer.instance.routes.post("/continuity/projects/{id}/versions/{version}/fork")
@same_origin
async def project_version_fork(request):
    try:
        body = await _body(request)
        if body.get("parent") is not None:
            _local_only(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: store.fork_version(request.match_info["id"],
                      request.match_info["version"], body.get("id"),
                      title=body.get("title"), parent=body.get("parent")))


@PromptServer.instance.routes.put("/continuity/projects/{id}/versions/{version}")
@same_origin
async def project_version_rename(request):
    try:
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: {"version": store.rename_version(request.match_info["id"],
                      request.match_info["version"], body.get("title"))})


@PromptServer.instance.routes.post("/continuity/projects/{id}/reveal")
@same_origin
async def project_reveal(request):
    try:
        _local_only(request)
    except projects.ProjectError as exc:
        return _error(exc)

    def reveal(store):
        path = store.path_for_id(request.match_info["id"])
        folder_reveal.reveal(str(path))
        return {"path": str(path)}

    return await _run(request, reveal)


@PromptServer.instance.routes.get("/continuity/projects/{id}/references")
async def project_reference_file(request):
    try:
        _check_media_origin(request)
        locator = request.query.get("path")
        project_id, _, _ = projects._reference(locator)
        if project_id != request.match_info["id"]:
            raise projects.ProjectError("The reference belongs to another project.", "project_identity_conflict", 409)
        path = await asyncio.to_thread(lambda: projects.for_request(request).resolve_reference(locator))
        return web.FileResponse(path, headers={**_HEADERS, "X-Content-Type-Options": "nosniff",
                                              "Cross-Origin-Resource-Policy": "same-origin",
                                              "Content-Security-Policy": "sandbox; default-src 'none'"})
    except (projects.ProjectError, OSError, ValueError) as exc:
        return _error(exc)


@PromptServer.instance.routes.get("/continuity/projects/{id}/reference-assets")
async def project_reference_assets(request):
    try:
        _check_media_origin(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: {**store.list_reference_assets(request.match_info["id"]), "can_delete": True})


@PromptServer.instance.routes.post("/continuity/projects/{id}/references/delete")
@same_origin
async def project_references_delete(request):
    try:
        _check_media_origin(request)
        body = await _body(request)
        # An empty object deliberately requests a full clear. Reject a
        # misspelled selection instead of treating it as a full clear.
        if set(body) - {"paths"}:
            raise projects.ProjectError("Send only the selected project reference paths.")
        paths = body.get("paths")
        if "paths" in body and (not isinstance(paths, list) or not 1 <= len(paths) <= projects._REFERENCE_LIST_LIMIT
                                 or any(not isinstance(path, str) or not path for path in paths)):
            raise projects.ProjectError("Send one or more selected project reference paths.")
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: store.clear_reference_assets(request.match_info["id"], paths=paths))


@PromptServer.instance.routes.post("/continuity/projects/{id}/covers")
@same_origin
async def register_output_cover(request):
    from .. import project_covers

    try:
        body = await _body(request)
        await asyncio.to_thread(lambda: project_covers.redeem(projects.for_request(request),
                                request.match_info["id"], body.get("receipts")))
        return web.json_response({"ok": True}, headers=_HEADERS)
    except (projects.ProjectError, OSError, ValueError) as exc:
        return _error(exc)


@PromptServer.instance.routes.get("/continuity/projects/{id}/covers/{key}/content")
async def output_cover_content(request):
    from .. import preview, project_covers

    try:
        _check_media_origin(request)
        store = await asyncio.to_thread(projects.for_request, request)
        args = (store, request.match_info["id"], request.match_info["key"])
        path = await asyncio.to_thread(project_covers.resolve, *args)
        thumb = await preview.thumbnail(str(path))
        if not thumb or path != await asyncio.to_thread(project_covers.resolve, *args):
            raise FileNotFoundError
        return web.FileResponse(thumb, headers={**_HEADERS, "Content-Type": "image/webp",
                                                "X-Content-Type-Options": "nosniff",
                                                "Cross-Origin-Resource-Policy": "same-origin"})
    except (projects.ProjectError, OSError, ValueError) as exc:
        return _error(exc)


@PromptServer.instance.routes.post("/continuity/projects/{id}/references")
@same_origin
async def project_reference_upload(request):
    try:
        store = projects.for_request(request)
        return await upload_reference(request, store, request.match_info["id"])
    except (projects.ProjectError, OSError, ValueError, KeyError, AssertionError) as exc:
        return _error(exc)


async def upload_reference(request, store, project_id, *, agent_session=None):
    await asyncio.to_thread(store.path_for_id, project_id)
    multipart = await request.multipart()
    file = await multipart.next()
    if file is None or file.name != "file" or not file.filename:
        raise projects.ProjectError("Select one image, audio or video reference file.")
    kind = assets.classify(file.filename)
    if kind not in {"image", "audio", "video"}:
        raise projects.ProjectError("This reference file type is not supported.")
    limit = getattr(request, "_client_max_size", 0)
    length = 0
    with tempfile.TemporaryFile() as stream:
        while chunk := await file.read_chunk():
            length += len(chunk)
            if limit and length > limit:
                raise web.HTTPRequestEntityTooLarge(max_size=limit, actual_size=length)
            await asyncio.to_thread(stream.write, chunk)
        if length == 0 or await multipart.next() is not None:
            raise projects.ProjectError("Select one non-empty reference file.")
        stream.seek(0)
        task = asyncio.create_task(asyncio.to_thread(
            lambda: store.import_reference_stream(project_id, file.filename, stream, agent_session=agent_session)))
        try:
            locator = await asyncio.shield(task)
        except asyncio.CancelledError:
            # Keep the input handle alive until the worker has released it.
            await task
            raise
    return web.json_response({"path": locator, "kind": kind}, headers=_HEADERS)


def _external_registry(request):
    registry = PromptServer.instance.user_manager.get_request_user_filepath(request, folders.FILE, create_dir=False)
    if registry is None:
        raise projects.ProjectError("The folder grant is unavailable for this user.", "project_forbidden", 403)
    return storage.user_path(registry)


def _reference_source(request, store, path):
    if path.startswith(projects.REFERENCE_PREFIX):
        return store.resolve_reference(path)
    if path.startswith(folders.SCHEME):
        try:
            _, _, source = folders.resolve(_external_registry(request), path)
        except folders.FolderError as exc:
            raise projects.ProjectError(str(exc), "project_reference_missing", 404) from exc
        return Path(source)
    if path.endswith((outputs.MANAGED_SUFFIX, " [output]")):
        source = assets.output_path(request, path)
        if source is None:
            raise projects.ProjectError("The rendered reference could not be found.", "project_reference_missing", 404)
        return Path(source)
    relative, _ = folder_paths.annotated_filepath(path)
    if (path.endswith("[temp]") or Path(relative).is_absolute() or PureWindowsPath(relative).drive
            or PureWindowsPath(relative).root or "\x00" in path):
        raise projects.ProjectError("Choose a reference from ComfyUI input, output or a granted folder.")
    moved = legacy_media.for_request(request, path)
    if moved is not None:
        return Path(moved)
    try:
        return Path(folder_paths.get_annotated_filepath(path))
    except ValueError as exc:
        raise projects.ProjectError("The reference leaves the selected folder.") from exc


@PromptServer.instance.routes.post("/continuity/media/remove")
@same_origin
async def remove_media(request):
    from .. import media_removal

    try:
        body = await _body(request)
    except projects.ProjectError as exc:
        return _error(exc)
    return await _run(request, lambda store: media_removal.remove(store, _external_registry(request), body,
                                                                  local=_local(request)))


@PromptServer.instance.routes.post("/continuity/projects/{id}/references/import")
@same_origin
async def project_reference_import(request):
    try:
        body = await _body(request)
        paths = body.get("paths")
        if not isinstance(paths, list) or not paths or any(not isinstance(path, str) or not path for path in paths):
            raise projects.ProjectError("Send the selected reference paths.")
    except projects.ProjectError as exc:
        return _error(exc)

    def copy(store):
        project_id = request.match_info["id"]
        store.path_for_id(project_id)
        sources = [_reference_source(request, store, path) for path in paths]
        kinds = [assets.classify(path.name) for path in sources]
        if any(kind not in {"image", "audio", "video"} for kind in kinds):
            raise projects.ProjectError("Only image, audio and video references can be imported here.")
        if any(not path.is_file() for path in sources):
            raise projects.ProjectError("A selected reference file is missing.", "project_reference_missing", 404)
        imported = []
        for original, source, kind in zip(paths, sources, kinds):
            locator = store.import_reference(project_id, source)
            if original.startswith(folders.SCHEME):
                _, digest, _ = projects._reference(locator)
                try:
                    folders.remember_import(_external_registry(request), original, str(source), digest)
                except folders.FolderError as exc:
                    raise projects.ProjectError(str(exc), "project_reference_conflict", 409) from exc
            imported.append({"path": locator, "kind": kind})
        return {"assets": imported}

    return await _run(request, copy)
