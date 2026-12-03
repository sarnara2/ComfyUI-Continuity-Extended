"""Remove explicitly selected media files from the current user's picker roots."""

import json
import os
from pathlib import Path
import stat
import tempfile

import folder_paths

from . import assets, folders, outputs, projects, refmod, storage


def strings(snapshot):
    """Walk stored draft/workflow blobs as well as ordinary snapshot fields."""
    if isinstance(snapshot, str):
        yield snapshot
        if snapshot.lstrip().startswith(("{", "[")):
            try:
                nested = json.loads(snapshot)
            except ValueError:
                return
            yield from strings(nested)
    elif isinstance(snapshot, dict):
        # Comfy image receipts may represent the same path as three fields.
        if isinstance(snapshot.get("filename"), str) and isinstance(snapshot.get("subfolder"), str):
            relative = "/".join(filter(None, (snapshot["subfolder"].rstrip("/"), snapshot["filename"])))
            yield relative + (" [output]" if snapshot.get("type") == "output" else "")
        for item in snapshot.values():
            yield from strings(item)
    elif isinstance(snapshot, list):
        for item in snapshot:
            yield from strings(item)


def project_documents(store, entries, identifier, *, allow_missing=False):
    """Read a registered project's documents under projects._LOCK."""
    folder, _, record, _ = store._record(entries, identifier, allow_missing=allow_missing)
    yield from folder_documents(store, folder, identifier, record)


def folder_documents(store, folder, identifier, record, *, resume_renames=True):
    """Read references at this physical folder, including copies outside the catalog."""
    if record is not None:
        yield "current", record["snapshot"]
    previous = projects._child(folder, "recovery", projects._PREVIOUS)
    try:
        record = projects._read_project(previous)
    except FileNotFoundError:
        pass
    else:
        if record.get("id") != identifier or record.get("owner") != store.owner:
            raise ValueError("Unverified project recovery")
        yield "previous", record["snapshot"]
    versions = store._versions(projects._child(folder, "recovery", "versions"), identifier, resume_renames=resume_renames)
    for _, record in versions.values():
        yield "version", record["snapshot"]
    chat = projects._child(folder, "chat")
    from . import prompt_editor, prompt_management

    editor = prompt_editor.Store(store, identifier)
    for group in ("sessions", "drafts"):
        records, complete = prompt_management._chat_rows(editor, chat, group)
        if not complete:
            raise ValueError("Unverified project attachments")
        for record, _ in records.values():
            context = record.get("context", {}) if group == "drafts" else record
            yield "attachments", context.get("attachments", [])


def saved_documents(store, detaching_project=None):
    entries = store._index()
    for identifier, entry in entries.items():
        if entry.get("pending"):
            continue
        # Saving the detach has just rotated the previous head into the
        # crash buffer. Checking that one buffer as a second consumer would
        # make every ordinary confirmed deletion keep its own source.
        # If the current manifest failed, _record yields the recovery data
        # as "current" too, so that live recovery is still protected.
        for kind, snapshot in project_documents(store, entries, identifier):
            if identifier != detaching_project or kind != "previous":
                yield snapshot
    yield from other_saved_documents(store)


def other_saved_documents(store, *, source=None):
    def read(path, field, name):
        if source is not None:
            source[field] = name
        yield projects._read(projects._normal(path))
        if source is not None:
            source.clear()

    workflows = projects._child(store.user_root, "workflows")
    matrix_link = workflows / "Stability Matrix"
    matrix_workflows = None
    packages = store.user_directory.parent.parent
    if (os.name == "nt" and hasattr(matrix_link, "is_junction") and matrix_link.is_junction()
            and packages.name.casefold() == "packages"
            and (packages.parent / ".sm-portable").is_file()):
        # Stability Matrix connects its workflow library to the ComfyUI user
        # workspace. Follow this known junction only for reading references.
        expected = projects._normal(packages.parent / "Workflows")
        if matrix_link.resolve(strict=True) == expected:
            matrix_workflows = expected

    def check_walk(error):
        if not isinstance(error, FileNotFoundError):
            raise error
    roots = (workflows, matrix_workflows) if matrix_workflows is not None else (workflows,)
    for root in roots:
        for directory, children, names in os.walk(root, followlinks=False, onerror=check_walk):
            if Path(directory) == workflows and matrix_workflows is not None:
                children[:] = [name for name in children if workflows / name != matrix_link]
            for child in children:
                projects._normal(Path(directory) / child)
            for name in names:
                if name.lower().endswith(".json"):
                    path = Path(directory) / name
                    relative = path.relative_to(root)
                    if root == matrix_workflows:
                        relative = Path(matrix_link.name) / relative
                    yield from read(path, "blocking_workflow", relative.as_posix())
    local_presets = Path(storage.user_path(os.fspath(store.user_root / "continuity.presets.json"))).parent
    for directory in {store.user_root, local_presets}:
        if directory.is_dir():
            for file in directory.iterdir():
                if storage.valid_user_file(file.name) and (".preset." in file.name or file.name.endswith(
                        (".presets.json", ".cast-presets.json", ".sheet-prompt-presets.json"))):
                    yield from read(file, "blocking_preset", file.name)


def _invalid():
    return projects.ProjectError("Choose a reference from ComfyUI input, output or a granted folder.")


def _project_container(path):
    return next((folder for folder in path.parents if outputs.project_video_outputs.is_project_directory(folder)), None)


def _key(value):
    return os.path.normcase(value.replace("\\", "/"))


def _picker_aliases(path):
    aliases = {os.fspath(path)}
    for root, suffix in ((folder_paths.get_input_directory(), " [input]"),
                         (folder_paths.get_output_directory(), outputs.LEGACY_SUFFIX),
                         (outputs.directory(), outputs.MANAGED_SUFFIX)):
        if path.is_relative_to(root):
            name = path.relative_to(root).as_posix()
            aliases.update((name, name + suffix))
    return aliases


def _resolve(store, registry, locator, local):
    """Use the selected namespace. Reading aliases or following links is not permission to unlink their targets."""
    aliases = {locator}
    companions = []
    owner = None
    if locator.startswith(projects.REFERENCE_PREFIX):
        owner, _, _ = projects._reference(locator)
        path = Path(store.resolve_reference(locator))
    elif locator.startswith(folders.SCHEME):
        if not local:
            raise projects.ProjectError("Use the local ComfyUI window to choose or open a machine folder.",
                                        "project_local_only", 403)
        grant, relative, resolved = folders.resolve(registry, locator)
        path = projects._normal(Path(grant["path"]) / relative)
        # The fixed user_data grant is for browsing results. Its project,
        # user, cache and machine branches are not ordinary external originals.
        private_roots = (store.user_directory, Path(storage.default_root()), Path(storage.root()))
        in_private = any(path.is_relative_to(root) for root in private_roots)
        if (not outputs.valid_relative(relative) or path != Path(resolved) or _project_container(path)
                or (in_private and not path.is_relative_to(Path(outputs.directory())))):
            raise _invalid()
        if path.suffix.lower() == refmod.EXT:
            refmod.header(os.fspath(path))
            companions = [projects._normal(extra) for extra in refmod.sidecars(os.fspath(path))]
    elif refmod.is_mod(locator):
        if outputs.valid_relative(locator[len(refmod.SCHEME):]) is None:
            raise _invalid()
        path = projects._normal(refmod.resolve(locator))
        refmod.header(os.fspath(path))
        companions = [projects._normal(extra) for extra in refmod.sidecars(os.fspath(path))]
    else:
        relative = locator
        for suffix, root_name in ((outputs.MANAGED_SUFFIX, "output"), (" [output]", "legacy-output"),
                                  (" [input]", "input")):
            if locator.endswith(suffix):
                relative = locator[:-len(suffix)]
                break
        else:
            root_name = "input"
        relative = outputs.valid_relative(relative)
        if relative is None or locator.endswith(" [temp]"):
            raise _invalid()
        aliases.add(relative)
        if root_name == "output" and relative.startswith(outputs.project_video_outputs.PREFIX):
            path = Path(outputs.project_video_outputs.file_path(relative, project_store=store))
        else:
            root = assets.picker_root(root_name)
            path = projects._child(root, relative)
            if _project_container(path):
                raise _invalid()
        if root_name == "input":
            aliases.add(relative + " [input]")
    if not path.is_file():
        raise FileNotFoundError
    if not (refmod.is_mod(locator) or (locator.startswith(folders.SCHEME) and path.suffix.lower() == refmod.EXT)):
        if assets.classify(path.name) not in ("image", "video", "audio") or path.suffix.lower() == ".svg":
            raise _invalid()
    for member in [path, *companions]:
        aliases.update(_picker_aliases(member))
    return owner, path, {_key(a) for a in aliases}, companions


def _stamp(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode):
        raise _invalid()
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def _delete_bundle(path, companions):
    if not companions:
        path.unlink()
        return
    # Staging uses renames on the same volume. If another program holds a
    # preview open on Windows, leave the RefMod and its original previews intact.
    stage = Path(tempfile.mkdtemp(prefix=".continuity-remove-", dir=path.parent))
    moved = []
    try:
        for source in [*companions, path]:
            dest = stage / source.name
            source.rename(dest)
            moved.append((source, dest))
    except OSError:
        for source, dest in reversed(moved):
            if not source.exists():
                dest.rename(source)
        if not any(stage.iterdir()):
            stage.rmdir()
        raise
    try:
        for _, dest in moved:
            dest.unlink()
        stage.rmdir()
    except OSError as exc:
        # The selected names have been detached from the library. Report where
        # unfinished data remains instead of confirming complete disk removal.
        raise OSError(f"{exc} ({stage})") from exc


def _used_assets(store, registry, selected, detaching_project):
    names = {}
    physical = {}
    for locator, (_, path, aliases, companions) in selected.items():
        for alias in aliases:
            names.setdefault(alias, set()).add(locator)
        for member in [path, *companions]:
            physical.setdefault(member, set()).add(locator)
    used = set()
    checked = set()
    for document in saved_documents(store, detaching_project):
        for value in strings(document):
            if len(value) > 8192:
                continue
            used.update(names.get(_key(value), ()))
            if value in checked:
                continue
            if value.startswith(folders.SCHEME):
                checked.add(value)
                try:
                    _, _, actual = folders.resolve(registry, value)
                except (folders.FolderError, FileNotFoundError):
                    continue
                used.update(physical.get(Path(actual), ()))
            elif value.endswith((outputs.MANAGED_SUFFIX, outputs.LEGACY_SUFFIX)):
                # An older saved take or sheet can still resolve through a
                # verified migration record even when its locator has changed.
                checked.add(value)
                managed = value.endswith(outputs.MANAGED_SUFFIX)
                suffix = outputs.MANAGED_SUFFIX if managed else outputs.LEGACY_SUFFIX
                actual = outputs.locate(value[:-len(suffix)], managed=managed, project_store=store)
                if actual:
                    used.update(physical.get(Path(actual), ()))
    # Several picker namespaces can select the same file or a RefMod's
    # companion. A protected path protects every selected group containing it.
    return set().union(*(physical[member] for locator in used
                         for member in [selected[locator][1], *selected[locator][3]]))


def remove(store, registry, body, *, local):
    paths = body.get("paths")
    if (set(body) - {"mode", "paths", "project_id", "detached"} or body.get("mode") != "local" or type(body.get("detached", False)) is not bool
            or not isinstance(paths, list) or not 1 <= len(paths) <= projects._REFERENCE_LIST_LIMIT
            or any(not isinstance(p, str) or not p or len(p) > 8192 for p in paths)):
        raise projects.ProjectError("Send one or more selected project reference paths.")
    if body.get("project_id") is not None:
        projects._id(body["project_id"])
    removed, retained, failed = [], [], []
    def failure(locator, exc):
        missing = isinstance(exc, FileNotFoundError)
        failed.append({"path": locator, "error": "no such file" if missing else str(exc),
                       "code": "media_missing" if missing else getattr(exc, "code", "media_delete_failed")})
    with projects._LOCK:
        selected, stamps = {}, {}
        for locator in dict.fromkeys(paths):
            try:
                selection = _resolve(store, registry, locator, local)
                stamps[locator] = [_stamp(path) for path in [selection[1], *selection[3]]]
                selected[locator] = selection
            except (OSError, ValueError) as exc:
                failure(locator, exc)
        if selected:
            try:
                used = _used_assets(store, registry, selected, body.get("project_id") if body.get("detached") else None)
            except (ValueError, OSError, TypeError, KeyError, RecursionError):
                retained.extend({"path": locator, "reason": "unverified"} for locator in selected)
                return {"removed": removed, "retained": retained, "failed": failed}
            removed_paths = set()
            # Handle mods first when the same selection also names their image.
            for locator in sorted(selected, key=lambda name: not selected[name][3]):
                owner, path, _, companions = selected[locator]
                if locator in used:
                    retained.append({"path": locator, "reason": "in_use"})
                    continue
                if path in removed_paths:
                    removed.append(locator)
                    continue
                try:
                    # Re-resolve the caller's grant and the file identity after the potentially long usage scan.
                    now = _resolve(store, registry, locator, local)
                    if now[1] != path or now[3] != companions or [_stamp(p) for p in [path, *companions]] != stamps[locator]:
                        raise _invalid()
                    if owner:
                        result = store.clear_reference_assets(owner, paths=[locator])
                        if result.get("pending_cleanup") and path.exists():
                            raise OSError("The project folder could not be read or written.")
                    else:
                        _delete_bundle(path, companions)
                    removed.append(locator)
                    removed_paths.add(path)
                    removed_paths.update(companions)
                except (OSError, ValueError) as exc:
                    failure(locator, exc)
    return {"removed": removed, "retained": retained, "failed": failed}
