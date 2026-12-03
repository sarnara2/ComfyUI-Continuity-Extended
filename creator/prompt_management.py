"""Scoped inventory and cleanup for one Continuity project's Agent data."""

import json
import os
import stat

from . import assets, projects, prompt_editor, storage
from .project_references import AGENT_UPLOAD_GRACE_MS


_KINDS = ("sessions", "refine_drafts", "attachments")
_LIMIT = 20_000
_UNAVAILABLE = "Item has changed or is no longer available"
_UNVERIFIED = "Could not verify all references"


def _chat_rows(store, root, kind):
    directory = projects._child(root, kind)
    try:
        candidates = list(directory.iterdir())
    except FileNotFoundError:
        return {}, True
    rows, complete = {}, True
    for path in candidates:
        if path.suffix != ".json":
            continue
        try:
            identifier = projects._id(path.stem)
        except projects.ProjectError:
            continue
        try:
            checked = store._file(root, kind, identifier)
            info = checked.lstat()
            if not stat.S_ISREG(info.st_mode):
                complete = False
                continue
            item = store._load(root, kind, identifier)
            if item is not None:
                rows[identifier] = (item, info.st_size)
        except (OSError, projects.ProjectError, ValueError, TypeError, RecursionError):
            complete = False
    return rows, complete


def _workflow_references(value, references):
    if isinstance(value, dict):
        for child in value.values():
            _workflow_references(child, references)
    elif isinstance(value, list):
        for child in value:
            _workflow_references(child, references)
    elif isinstance(value, str):
        value = value.lstrip()
        if value.startswith(projects.REFERENCE_PREFIX):
            references.update(projects._snapshot_references(value))
        elif value.startswith(("{", "[")) and projects.REFERENCE_PREFIX in value:
            try:
                child = json.loads(value)
            except ValueError:
                return  # Unstructured prompt text.
            _workflow_references(child, references)


def _saved_workflow_references(user_root):
    workflows = projects._child(user_root, "workflows")
    references = set()

    def unreadable(error):
        if not isinstance(error, FileNotFoundError):
            raise error

    for directory, subfolders, files in os.walk(workflows, followlinks=False, onerror=unreadable):
        relative = os.path.relpath(directory, workflows)
        for name in subfolders:
            projects._child(workflows, relative, name)
        for name in files:
            if name.lower().endswith(".json"):
                path = projects._child(workflows, relative, name)
                if not stat.S_ISREG(path.lstat().st_mode):
                    raise ValueError("Workflow is not a regular file")
                _workflow_references(projects._read(path), references)
    return references


def _saved_preset_references(user_root):
    references = set()
    roots = {str(user_root), os.path.dirname(storage.user_path(os.path.join(user_root, "continuity.presets.json")))}
    for folder in sorted(roots):
        try:
            with os.scandir(folder) as entries:
                names = sorted(entry.name for entry in entries if storage.valid_user_file(entry.name)
                               and (".preset." in entry.name or entry.name.endswith((".presets.json", ".cast-presets.json",
                                                                                     ".sheet-prompt-presets.json"))))
        except FileNotFoundError:
            continue
        for name in names:
            path = projects._child(folder, name)
            if not stat.S_ISREG(path.lstat().st_mode):
                raise ValueError("Preset is not a regular file")
            _workflow_references(projects._read(path), references)
    return references


def _reference_uses(store, folder, record, sessions, drafts):
    uses = {}
    groups = (
        ("Used in project or recovery", projects._project_reference_set(record["snapshot"])),
        ("Used in a conversation", set(projects._snapshot_references(
            [row.get("attachments") for row, _ in sessions.values()]))),
        ("Used in a draft", set(projects._snapshot_references(
            [row.get("context", {}).get("attachments") for row, _ in drafts.values()]))),
    )
    for reason, references in groups:
        for key in references:
            uses.setdefault(key, reason)
    previous = projects._child(folder, "recovery", projects._PREVIOUS)
    if previous.exists():
        recovered = projects._read_project(previous)
        if recovered.get("id") != store.project_id or recovered.get("owner") != store.project_store.owner:
            raise ValueError("Recovery data belongs to a different project")
        for key in projects._project_reference_set(recovered["snapshot"]):
            uses.setdefault(key, "Used in project or recovery")
    versions = projects._child(folder, "recovery", "versions")
    for _, version in store.project_store._versions(versions, store.project_id).values():
        for key in projects._project_reference_set(version["snapshot"]):
            uses.setdefault(key, "Used in a saved version")
    for key in _saved_workflow_references(store.project_store.user_root):
        uses.setdefault(key, "Used in a saved workflow")
    for key in _saved_preset_references(store.project_store.user_root):
        uses.setdefault(key, "Used in a saved preset")
    return uses


def _attachments(store, root, record, sessions, drafts, complete):
    library = store.project_store._reference_library(root.parent, store.project_id)
    entries = library.entries()
    candidates = [(key, row) for key, row in entries.items()
                  if not row["deleted"] and isinstance(row.get("agent_uploads"), dict)]
    if not candidates:
        return []
    try:
        uses = _reference_uses(store, root.parent, record, sessions, drafts) if complete else None
    except (OSError, ValueError, TypeError, AttributeError, KeyError, RecursionError):
        uses = None
    now = projects._now()
    result = []
    for key, row in candidates:
        identifier = library.locator(key)
        try:
            path = library.locate(key, entries, verify=False)
            info = path.lstat()
            kind = assets.classify(path.name)
            if not kind or not stat.S_ISREG(info.st_mode):
                continue
        except (OSError, projects.ProjectError):
            continue
        reason = _UNVERIFIED if uses is None or info.st_nlink != 1 else uses.get(projects._reference(identifier))
        if reason is None:
            for session_id, started in row["agent_uploads"].items():
                try:
                    projects._id(session_id)
                    if type(started) is not int:
                        raise ValueError("Invalid upload time")
                    if started + AGENT_UPLOAD_GRACE_MS <= now:
                        continue
                    session, _ = sessions.get(session_id, ({}, 0))
                    if (session.get("updated_at", 0) <= started
                            and not projects._chat_item_removed(root.parent, "sessions", store.project_id, session_id)):
                        reason = "Upload in progress"
                        break
                except (OSError, ValueError, TypeError):
                    reason = _UNVERIFIED
                    break
        result.append({"id": identifier, "path": identifier, "name": path.name, "kind": kind,
                       "bytes": info.st_size, "protected": reason is not None, "reason": reason})
    return sorted(result, key=lambda row: (row["name"].casefold(), row["id"]))


def _inventory(store):
    root, record = store._record()
    sessions, complete_sessions = _chat_rows(store, root, "sessions")
    drafts, complete_drafts = _chat_rows(store, root, "drafts")
    data = {
        "sessions": [{**{key: row.get(key) for key in ("id", "title", "updated_at", "state")}, "bytes": size}
                     for item, size in sessions.values() for row in (store._public_session(item),)],
        "refine_drafts": [{**{key: row.get(key) for key in ("id", "title", "created_at", "status")}, "bytes": size}
                          for row, size in drafts.values()
                          if row.get("source") == "refine" and store._applied(row, record).get("status") == "pending"],
        "attachments": _attachments(store, root, record, sessions, drafts, complete_sessions and complete_drafts),
    }
    data["sessions"].sort(key=lambda row: row["updated_at"] or 0, reverse=True)
    data["refine_drafts"].sort(key=lambda row: row["created_at"] or 0, reverse=True)
    data["totals"] = {key: {"count": len(rows), "bytes": sum(row["bytes"] for row in rows)}
                      for key, rows in data.items()}
    return data, root, sessions, drafts


def inventory(store):
    with projects._LOCK:
        data, _, _, _ = _inventory(store)
        return data


def _replace_with_tombstone(store, root, kind, identifier):
    store._write(root, kind, {"schema": 1, "id": identifier, "project_id": store.project_id, "removed": True})


def delete(store, body):
    kind, ids, all_items = body.get("kind"), body.get("ids"), body.get("all") is True
    unlink = kind == "attachments" and body.get("mode") == "node"
    allowed = {"kind", "ids", "all", "mode"} if unlink else {"kind", "ids", "all"}
    if (kind not in _KINDS or set(body) - allowed or
            ("all" in body and type(body["all"]) is not bool) or
            not isinstance(ids, list) or not 1 <= len(ids) <= _LIMIT):
        prompt_editor.fail("Choose the items to remove.")
    for identifier in ids:
        if kind == "attachments":
            owner, _, _ = projects._reference(identifier)
            if owner != store.project_id:
                prompt_editor.fail("The reference belongs to another project.", "project_identity_conflict", 409)
        else:
            projects._id(identifier)
    with projects._LOCK:
        data, root, sessions, drafts = _inventory(store)
        available = {item["id"]: item for item in data[kind]}
        selected = list(dict.fromkeys(ids))
        removed, skipped = [], []
        if unlink:
            # Drop membership in the Agent upload list. Keep the project file
            # and its stable locator available to every other reference.
            blocked = [{"id": identifier, "reason": (available.get(identifier) or {}).get("reason") or _UNAVAILABLE}
                       for identifier in selected if identifier not in available or available[identifier]["protected"]]
            if blocked:
                return {"removed": [], "skipped": blocked, **data}
            library = store.project_store._reference_library(root.parent, store.project_id)
            entries = library.entries()
            for identifier in selected:
                _, digest, name = projects._reference(identifier)
                entries[f"{digest}/{name}"].pop("agent_uploads", None)
            library.write(entries)
            return {"removed": selected, "skipped": [], **inventory(store)}
        for identifier in selected:
            row = available.get(identifier)
            reason = _UNAVAILABLE if row is None else row.get("reason")
            if reason is not None:
                skipped.append({"id": identifier, "reason": reason})
                continue
            try:
                if kind == "attachments":
                    store.project_store.clear_reference_assets(store.project_id, paths=[identifier])
                else:
                    target = "sessions" if kind == "sessions" else "drafts"
                    _replace_with_tombstone(store, root, target, identifier)
            except (OSError, projects.ProjectError):
                skipped.append({"id": identifier, "reason": _UNVERIFIED})
                continue
            removed.append(identifier)
        if kind == "sessions":
            removed_ids = set(removed)
            last_drafts = {sessions[identifier][0].get("draft_id") for identifier in removed}
            all_removed = all_items and set(available) <= removed_ids
            for identifier, (draft, _) in drafts.items():
                if draft.get("source") != "chat":
                    continue
                if all_removed or identifier in last_drafts or draft.get("session_id") in removed_ids:
                    try:
                        _replace_with_tombstone(store, root, "drafts", identifier)
                    except OSError:
                        skipped.append({"id": identifier, "reason": _UNVERIFIED})
        return {"removed": removed, "skipped": skipped, **inventory(store)}
