"""Stable video locators for registered projects. A title or folder move never changes a locator."""

from collections import OrderedDict
from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps
import os
from pathlib import Path
from types import SimpleNamespace
import shutil
import tempfile

from . import media_grants, projects

PREFIX = "project-video/"
QUEUE_OWNER = "continuity_request_owner"
SHELVES = ("video_takes", "video_renders", "upscale")
_request_store = ContextVar("continuity_video_store", default=None)
_workers = OrderedDict()
_verified_folders = OrderedDict()


def stream_grant(owner, project_id):
    return {"owner": owner, "project": projects._id(project_id),
            "access": media_grants.sign("project-video", owner, project_id)}


def media_store(request, name):
    owner = request.query.get("owner")
    if owner is None:
        return projects.for_request(request, migrate=False)
    project_id, _ = parts(name)
    access = request.query.get("access")
    if (not isinstance(owner, str) or not 0 < len(owner) <= 256
            or request.headers.get("comfy-user", owner) != owner
            or not isinstance(access, str) or not projects._DIGEST.fullmatch(access)
            or not media_grants.verify("project-video", owner, project_id, access)):
        raise projects.ProjectError("This project video is unavailable.", "project_forbidden", 403)
    return projects.for_owner(owner, migrate=False)


@contextmanager
def using_store(factory):
    token = _request_store.set(factory)
    try:
        yield
    finally:
        _request_store.reset(token)


def for_request(handler):
    @wraps(handler)
    async def wrapped(request, *args, **kwargs):
        with using_store(lambda: projects.for_request(request, migrate=False)):
            return await handler(request, *args, **kwargs)
    return wrapped


def _queue_id():
    from comfy_execution.utils import get_executing_context

    context = get_executing_context()
    return context.prompt_id if context else None


def bind_worker(hidden):
    """Bind expanded nodes to the authenticated submitter, never to a client-supplied username."""
    from comfy.cli_args import args

    if not getattr(args, "multi_user", False):
        return
    from . import project_last_video

    binding = project_last_video._submitted(hidden, consume=False)
    if not binding:
        return
    prompt_id = _queue_id()
    if prompt_id:
        with projects._LOCK:
            owner = binding[0].owner
            if prompt_id in _workers and _workers[prompt_id] != owner:
                raise projects.ProjectError("A queued graph cannot mix project owners.")
            _workers[prompt_id] = owner
            _workers.move_to_end(prompt_id)
            while len(_workers) > 256:
                _workers.popitem(last=False)


def worker_scope():
    """Partition Comfy's caches before expansion, when hidden.prompt is not populated yet."""
    from comfy.cli_args import args
    if not getattr(args, "multi_user", False):
        return None
    from comfy_execution.utils import get_executing_context
    context = get_executing_context()
    if not context:
        return None
    with projects._LOCK:
        owner = _workers.get(context.prompt_id)
    if owner is None:
        from server import PromptServer
        queue = PromptServer.instance.prompt_queue
        running, _ = queue.get_current_queue_volatile()
        for _, prompt_id, graph, *_ in running:
            if prompt_id == context.prompt_id and context.node_id in graph:
                bind_worker(SimpleNamespace(unique_id=context.node_id, prompt=graph))
                break
        with projects._LOCK:
            owner = _workers.get(context.prompt_id)
    return owner or context.prompt_id


def store():
    factory = _request_store.get()
    if factory is not None:
        return factory()
    from comfy.cli_args import args

    owner = None
    if getattr(args, "multi_user", False):
        prompt_id = _queue_id()
        with projects._LOCK:
            owner = _workers.get(prompt_id)
        if owner is None and prompt_id:
            # A route-queued job has no Creator node to carry a render ticket.
            # Public /prompt extra_data is index 3; only our authenticated route
            # supplies this key in the private server-only tuple at index 5.
            from server import PromptServer
            running, _ = PromptServer.instance.prompt_queue.get_current_queue_volatile()
            for item in running:
                if item[1] == prompt_id and len(item) > 5:
                    owner = item[5].get(QUEUE_OWNER)
                    break
    return projects.runtime_store(owner, migrate=False)


def shelf_prefix(project_id, shelf):
    if shelf not in SHELVES:
        raise ValueError("Invalid project video shelf.")
    return f"{PREFIX}{projects._id(project_id)}/{shelf}"


def parts(name):
    from . import outputs

    if outputs.valid_relative(name) != name or not name.startswith(PREFIX):
        raise ValueError("Invalid project video path.")
    fields = name[len(PREFIX):].split("/")
    if (len(fields) not in (3, 4) or fields[1] not in SHELVES
            or len(fields) == 4 and fields[1:3] != ["video_renders", "assembled"]):
        raise ValueError("Invalid project video shelf.")
    return projects._id(fields[0]), "/".join(fields[1:])


def _registered_folder(studio, project_id, entries=None):
    # Native video makes several range requests per clip. Avoid reparsing the full
    # authored timeline on each request while still checking the owner index and
    # local manifest identity after rename, relink, replacement or recovery.
    with projects._LOCK:
        index = entries if entries is not None else studio._index()
        if project_id not in index:
            return studio._record(index, project_id)[0]
        entry = studio._entry(index, project_id)
        folder = studio._folder(entry.get("folder"))
        key = (studio.root, studio.owner, project_id)
        try:
            manifest = projects._child(folder, "project.json")
            stat = manifest.stat()
            stamp = (folder, stat.st_dev, stat.st_ino, stat.st_mtime_ns, stat.st_ctime_ns, stat.st_size)
        except FileNotFoundError:
            stamp = None
        if stamp is not None and not projects._catalog_operation(entry) and _verified_folders.get(key) == stamp:
            return folder
        verified, _, _, recovered = studio._record(index, project_id)
        if stamp is not None and not recovered and verified == folder and not projects._catalog_operation(entry):
            _verified_folders[key] = stamp
            _verified_folders.move_to_end(key)
            while len(_verified_folders) > 256:
                _verified_folders.popitem(last=False)
        return verified


def rooted(name, *, project_store=None):
    project_id, local = parts(name)
    folder = _registered_folder(project_store or store(), project_id)
    return os.fspath(folder), local


def file_path(name, *, project_store=None):
    if not name.lower().endswith(".mp4"):
        raise ValueError("Project video storage only serves MP4 files.")
    folder, local = rooted(name, project_store=project_store)
    return os.fspath(projects._child(folder, *local.split("/")))


def is_project_directory(path):
    folder = Path(path)
    return ((folder / "references").is_dir() and (folder / "recovery").is_dir()
            and ((folder / "project.json").is_file() or (folder / "recovery" / "previous.json").is_file()))


def in_nested_project(path, common_root):
    folder, root = Path(path), Path(common_root)
    while folder != root and folder.is_relative_to(root):
        if is_project_directory(folder):
            return True
        folder = folder.parent
    return False


def shelf_for_file(path):
    candidate = Path(path)
    if candidate.suffix.lower() != ".mp4":
        return None
    shelf = candidate.parent
    if shelf.name == "assembled" and shelf.parent.name == "video_renders":
        shelf = shelf.parent
    if shelf.name not in SHELVES:
        return None
    if (shelf.parent / "project.json").is_file() or (shelf.parent / "recovery" / "previous.json").is_file():
        return shelf
    return None


def relative(path, *, project_store=None):
    """Translate only MP4s in registered shelves owned by the caller."""
    candidate = Path(path)
    shelf = shelf_for_file(candidate)
    if shelf is None:
        return None
    studio = project_store or store()
    with projects._LOCK:
        entries = studio._index()
        for project_id, entry in entries.items():
            if isinstance(entry, dict) and os.path.normcase(entry.get("folder", "")) == os.path.normcase(shelf.parent):
                root = _registered_folder(studio, project_id, entries)
                if root == shelf.parent:
                    break
        else:
            # A picker can be the first reader after a manual move. The saved
            # identity must still resolve uniquely to this exact default folder.
            if shelf.parent.parent != studio.root:
                return None
            try:
                record, _ = studio._load_record(studio._folder(shelf.parent))
                project_id = record["id"]
                if _registered_folder(studio, project_id, entries) != shelf.parent:
                    return None
            except projects.ProjectError:
                return None
        local = candidate.relative_to(shelf.parent)
        if projects._child(shelf.parent, *local.parts) == candidate:
            return f"{PREFIX}{project_id}/{local.as_posix()}"
        return None


def copy_snapshot_video(value, source_id, new_id, source, destination, copied, ownership, studio):
    """Create an independent project-owned movie and verified latent companions."""
    from . import outputs

    key = ownership.media_key(value)
    if key in copied:
        binding = copied[key]
        return binding + (outputs.MANAGED_SUFFIX if key != value else "")
    tagged = bool(ownership.adoption(value))
    if value.startswith(PREFIX):
        name = value.removesuffix(outputs.MANAGED_SUFFIX)
        try:
            owner, local = parts(name)
        except ValueError:
            if tagged:
                raise projects.ProjectError("The adopted take has an invalid project video path.")
            return value
        if owner != source_id:
            if tagged:
                raise projects.ProjectError("The adopted take belongs to another project.", "project_identity_conflict", 409)
            return value
        original = projects._child(source, local)
        suffix = outputs.MANAGED_SUFFIX if name != value else ""
    elif tagged:
        import hashlib
        suffix = outputs.MANAGED_SUFFIX
        name = value
        if value.endswith((outputs.MANAGED_SUFFIX, outputs.LEGACY_SUFFIX)):
            managed = value.endswith(outputs.MANAGED_SUFFIX)
            name = value.removesuffix(outputs.MANAGED_SUFFIX if managed else outputs.LEGACY_SUFFIX)
            if outputs.valid_relative(name) != name:
                raise projects.ProjectError("The adopted take has an invalid video path.")
            resolved = outputs.locate(name, managed=managed, project_store=studio)
            original = Path(resolved) if resolved else None
        elif value.startswith(projects.REFERENCE_PREFIX):
            owner, _, name = projects._reference(value)
            if owner != source_id:
                raise projects.ProjectError("The adopted take belongs to another project.", "project_identity_conflict", 409)
            original = studio.resolve_reference(value)
        else:
            from .whole_preview import _resolve
            name = value.removesuffix(" [input]").removesuffix(" [temp]")
            if outputs.valid_relative(name) != name:
                raise projects.ProjectError("The adopted take has an invalid video path.")
            original = projects._normal(_resolve(value))
        local = f"video_takes/{hashlib.sha256(value.encode()).hexdigest()[:12]}-{Path(name).name}"
    else:
        return value
    if not local.lower().endswith(".mp4"):
        if tagged:
            raise projects.ProjectError("The adopted take must be an MP4 to copy its ownership.")
        return value
    binding = f"{PREFIX}{new_id}/{local}{suffix}"
    if not original or not original.is_file():
        if tagged:
            raise projects.ProjectError("The adopted take could not be copied because its video is missing.",
                                        "project_video_missing", 409)
        return binding
    clone = projects._child(destination, local)
    for extension in ("", ".joint.safetensors", ".clown.safetensors"):
        src = original if not extension else projects._child(original.parent, original.name + extension)
        if not src.is_file():
            continue
        dst = projects._child(destination, local + extension)
        if (tagged or ownership.all_owned) and extension:
            metadata_key = "continuity_joint" if extension.startswith(".joint") else "continuity_clown"
            ownership.companions.append((src, dst, original, clone, metadata_key))
            continue

        def prepare(temporary):
            if tagged or ownership.all_owned:
                ownership.remux(src, temporary, value)
                shutil.copystat(src, temporary)
            else:
                shutil.copy2(src, temporary)

        publish_copy(src, dst, prepare)
    if tagged or ownership.all_owned:
        pair = (original, projects._child(destination, local))
        ownership.files[value] = ownership.files[binding] = pair
        ownership.files[key] = ownership.files[ownership.media_key(binding)] = pair
    copied[key] = binding.removesuffix(outputs.MANAGED_SUFFIX) if value.startswith(PREFIX) else binding
    return binding


def publish_copy(src, dst, prepare):
    from . import file_identity

    dst.parent.mkdir(exist_ok=True, parents=True)
    fd, temporary = tempfile.mkstemp(prefix=".continuity-copy-", dir=dst.parent)
    try:
        with os.fdopen(fd, "rb+") as stream:
            before = src.stat()
            prepare(temporary)
            os.fsync(stream.fileno())
        after = src.stat()
        if (before.st_size, before.st_mtime_ns, before.st_ino) != (after.st_size, after.st_mtime_ns, after.st_ino):
            raise projects.ProjectError("The source video changed during the project copy.", "project_changed", 409)
        if dst.exists():
            if file_identity.digest_for_file(dst) != file_identity.digest_for_file(temporary):
                raise projects.ProjectError("The project copy already contains a different video file.",
                                            "project_identity_conflict", 409)
        else:
            os.replace(temporary, dst)
    finally:
        Path(temporary).unlink(missing_ok=True)


def gallery(studio):
    """List the project video shelves, never project manifests, drafts or sidecars."""
    from . import assets, outputs

    rows, folders = [], set()
    with projects._LOCK:
        entries = studio._index()
    for project_id in entries:
        try:
            folder = _registered_folder(studio, project_id)
            for shelf in SHELVES:
                source = projects._child(folder, shelf)
                if not source.is_dir():
                    continue
                files, _ = assets.scan(os.fspath(source), outputs.MANAGED_SUFFIX, allow_file_links=False)
                for row in files:
                    local = row["path"].removesuffix(outputs.MANAGED_SUFFIX)
                    name = f"{shelf_prefix(project_id, shelf)}/{local}"
                    if not local.lower().endswith(".mp4"):
                        continue
                    try:
                        parts(name)
                    except ValueError:
                        continue
                    sub = name.rpartition("/")[0]
                    rows.append({**row, "path": name + outputs.MANAGED_SUFFIX, "subfolder": sub,
                                 "output_scope": "managed", **({"video_access": stream_grant(studio.owner, project_id)}
                                 if studio.owner != "default" else {})})
                    folders.add(sub)
        except (ValueError, OSError, AttributeError):
            continue
    return rows, folders
