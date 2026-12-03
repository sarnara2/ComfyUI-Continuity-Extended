"""Delete one registered, verified project folder without following its media links."""

import errno
import os
from pathlib import Path
import shutil
import stat
import uuid

from . import projects
from .routes.diagnostics import os_error_detail


def _blocker(entry):
    title = entry.get("title") if isinstance(entry, dict) else None
    return {"blocking_project": title} if isinstance(title, str) and title.strip() else {}


def _check_nested(root, names):
    from .project_video_outputs import is_project_directory

    remaining = [projects._child(root, name) for name in names]
    while remaining:
        folder = remaining.pop()
        if not folder.is_dir():
            continue
        if is_project_directory(folder):
            raise projects.ProjectError("This folder contains another registered project.",
                                        "project_removal_nested", 409, blocking_project=folder.name)
        for name, info in projects._reference_entries(folder):
            if stat.S_ISDIR(info.st_mode):
                remaining.append(folder / name)


def _check_folder(store, entries, folder, project_id):
    from . import card_take_history, project_covers, project_last_video, project_references, project_video_outputs, seed_hunter

    protected = (store.root, store.user_root, store.user_directory, store.node_root, Path.home())
    if any(projects._inside(folder, root) for root in protected):
        raise projects.ProjectError("Choose a dedicated project folder in your project storage.")
    for other_id, entry in entries.items():
        if other_id != project_id and isinstance(entry, dict) and isinstance(entry.get("folder"), str):
            if projects._inside(folder, entry["folder"]):
                raise projects.ProjectError("This folder contains another registered project.",
                                            "project_removal_nested", 409, **_blocker(entry))
    known = {projects._MANIFEST, "references", "recovery", "chat", *project_video_outputs.SHELVES,
             card_take_history._DIRECTORY, seed_hunter._DIR, project_references._INDEX, project_covers._INDEX,
             project_last_video._INDEX}
    return sorted(item.name for item in folder.iterdir() if item.name in known)


def _physical_documents(store, folder):
    from . import media_removal

    try:
        record, _ = store._load_record(store._folder(folder), allow_missing=True)
    except projects.ProjectError as exc:
        if exc.code == "project_forbidden":
            return
        raise
    if record is None:
        raise ValueError("Project identity is unavailable")
    for _, document in media_removal.folder_documents(store, folder, record["id"], record, resume_renames=False):
        yield document


def _check_shared(store, entries, project_id, folder, names):
    from . import assets, folders, media_removal, outputs, project_video_outputs, storage

    prefixes = (f"{projects.REFERENCE_PREFIX}{project_id}/", f"{project_video_outputs.PREFIX}{project_id}/")
    registry = storage.user_path(os.fspath(store.user_root / folders.FILE))
    picker_roots = [(Path(assets.picker_root(key)), suffix) for key, suffix in (
        ("input", " [input]"), ("legacy-output", outputs.LEGACY_SUFFIX), ("output", outputs.MANAGED_SUFFIX))]
    def selected(path):
        if not os.path.isabs(path):
            return False
        local = Path(os.path.normpath(path))
        return projects._inside(folder, local) and local != folder and local.relative_to(folder).parts[0] in names

    def references_selected(value):
        if value.startswith(prefixes):
            return True
        if value.startswith(folders.SCHEME):
            try:
                return selected(folders.resolve(registry, value)[2])
            except (folders.FolderError, FileNotFoundError):
                return False
        if os.path.isabs(value):
            return selected(value)
        for root, suffix in picker_roots:
            name = outputs.valid_relative(value.removesuffix(suffix))
            if name and folder.is_relative_to(root) and selected(root / name):
                return True
        return False

    def check(documents, label):
        try:
            in_use = any(references_selected(value) for document in documents
                         for value in media_removal.strings(document))
        except (OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
            detail = (os_error_detail(exc) if isinstance(exc, OSError) else str(exc)
                      if isinstance(exc, projects.ProjectError) else
                      "The saved reference information could not be read.")
            raise projects.ProjectError("Saved references could not be verified before deletion.",
                                        "project_removal_unverified", 409, detail=detail, **label) from exc
        if in_use:
            message = "Another project or saved version uses files in this project folder."
            if "blocking_workflow" in label:
                message = "A saved workflow uses files in this project folder."
            elif "blocking_preset" in label:
                message = "A saved preset uses files in this project folder."
            raise projects.ProjectError(message, "project_removal_in_use", 409, **label)

    checked_folders = {folder}
    parents = {store.root, folder.parent}
    for other_id, entry in entries.items():
        if other_id == project_id or (isinstance(entry, dict) and entry.get("pending")):
            continue
        # The head and previous snapshot can both be absent. Any remaining
        # saved versions or Agent attachments still count as references.
        check((doc for _, doc in media_removal.project_documents(store, entries, other_id, allow_missing=True)), _blocker(entry))
        checked = store._folder(entries[other_id]["folder"])
        checked_folders.add(checked)
        parents.add(checked.parent)

    # An Explorer copy has no distinct registry entry. A moved project can also
    # be in the same selected parent while its old registration is missing.
    for parent in parents:
        for name, info in projects._reference_entries(parent):
            other = parent / name
            if (name.startswith(".") or not stat.S_ISDIR(info.st_mode) or other in checked_folders
                    or not project_video_outputs.is_project_directory(other)):
                continue

            check(_physical_documents(store, other), {"blocking_project": name})
    source = {}
    check(media_removal.other_saved_documents(store, source=source), source)


def _remove_copy_intent(folder, expected):
    if expected is None:
        return
    marker = folder / ".copy-intent.json"
    try:
        info = marker.lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
            return
        matches = projects._read(marker) == expected
    except (FileNotFoundError, ValueError, RecursionError):
        return
    if matches:
        marker.unlink(missing_ok=True)


def remove(store, project_id, mode, revision=None, expected_folder=None):
    with projects._LOCK:
        entries = store._index()
        entry = store._entry(entries, project_id)
        if mode == "node" and not entry.get("deletion"):
            entry["hidden"] = True
            store._write_index(entries)
            return {"removed": True}
        if mode != "local" or type(revision) is not int or not isinstance(expected_folder, str):
            raise projects.ProjectError("The project request is invalid.")
        folder = store._folder(entry["folder"])
        if store._folder(expected_folder) != folder:
            raise projects.ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
        intent = entry.get("deletion")
        resuming = bool(intent)
        if not intent:
            folder, entry, record, _ = store._record(entries, project_id)
            if folder != store._folder(expected_folder):
                raise projects.ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
            store._check_revision(record, revision)
            names = _check_folder(store, entries, folder, project_id)
            _check_nested(folder, names)
            _check_shared(store, entries, project_id, folder, names)
            token = str(uuid.uuid4())
            stage = projects._child(folder, f".continuity-removing-{token}")
            stage.mkdir(mode=0o700)
            info = stage.stat()
            parent_info = folder.stat()
            intent = {"token": token, "dev": info.st_dev, "ino": info.st_ino,
                      "folder_dev": parent_info.st_dev, "folder_ino": parent_info.st_ino,
                      "revision": revision, "names": names, "staged": False}
            duplicate = record.get("duplicate")
            if isinstance(duplicate, dict) and duplicate.get("id") == project_id and duplicate.get("owner") == store.owner:
                intent["copy_intent"] = duplicate
            entry["deletion"] = intent
            try:
                store._write_index(entries)
            except OSError:
                stage.rmdir()
                raise
        elif intent["revision"] != revision:
            raise projects.ProjectError("Refresh the project list before retrying deletion.", "project_folder_conflict", 409)
        if folder.exists():
            info = folder.stat()
            if (info.st_dev, info.st_ino) != (intent["folder_dev"], intent["folder_ino"]):
                raise projects.ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
        stage = projects._child(folder, f".continuity-removing-{projects._id(intent['token'])}")
        if stage.exists():
            info = stage.stat()
            if (info.st_dev, info.st_ino) != (intent["dev"], intent["ino"]):
                raise projects.ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
            if resuming:
                _check_nested(stage, intent["names"])
                if not intent["staged"]:
                    _check_nested(folder, intent["names"])
                _check_shared(store, entries, project_id, folder, intent["names"])
        if not intent["staged"]:
            if not stage.is_dir():
                raise projects.ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
            # Move only the approved project entries. Unrelated siblings and
            # external reference/output folders stay exactly where they were.
            for name in intent["names"]:
                source = projects._child(folder, name)
                target = projects._child(stage, name)
                if source.exists():
                    if target.exists():
                        raise projects.ProjectError("That folder contains a different project.", "project_identity_conflict", 409)
                    source.rename(target)
            intent["staged"] = True
            store._write_index(entries)
        if stage.is_dir():
            shutil.rmtree(stage)
        # Recheck ownership on a retry too. A replacement at this path must
        # never be swept into the recursively deleted staging directory.
        _remove_copy_intent(folder, intent.get("copy_intent"))
        try:
            folder.rmdir()
        except FileNotFoundError:
            pass
        except OSError as exc:
            if exc.errno not in (errno.ENOTEMPTY, errno.EEXIST):
                raise
        del entries[project_id]
        store._write_index(entries)
        return {"removed": True}
