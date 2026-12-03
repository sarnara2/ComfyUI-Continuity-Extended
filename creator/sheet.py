"""Optional Character Sheet Builder bridge. The installed node owns generation."""

import base64
import copy
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid
from pathlib import Path
from urllib.parse import quote

import folder_paths

from . import file_identity, outputs, storage

NODE = "MiniMaxH3CharacterSheet"
SHEET_KEY = "continuity-sheet-builder"
OUTPUT_KEY = "continuity-sheet-preview"
PUBLISH_NODE = "ContinuitySheetPublish"
SOCKETS = {"model": "MODEL", "clip": "CLIP", "video_vae": "VAE", "audio_vae": "VAE"}
LOADERS = ("UNETLoader", "CLIPLoader", "VAELoader")
H3_CORE = ("MiniMaxH3SigmaShift", "MiniMaxH3ReferenceToVideo")
INTERNALS = ("H3SheetGrid", "H3SheetCellSink", "H3SheetOnePassSink", "H3SheetOrderGate", "H3SheetJoin")
MODEL_FOLDERS = {"model": "diffusion_models", "clip": "text_encoders",
                 "video_vae": "vae", "audio_vae": "vae"}
_RUN = re.compile(r"continuity_sheet_[0-9a-f]{32}\Z")
_BOARD = re.compile(r"[A-Za-z0-9_-]{1,120}\Z")
_RUN_FILE = ".continuity-sheet-run.json"
_PIPELINE = "character_sheet_v1"
_publish_lock = threading.RLock()


class SheetError(ValueError):
    """A sheet request that cannot safely run or be exported."""


def _registry():
    # Optional-backend detection happens on use, after custom nodes have loaded.
    import nodes
    return nodes.NODE_CLASS_MAPPINGS


def _kind(entry):
    return entry[0]


def _options(entry):
    kind = _kind(entry)
    if isinstance(kind, (list, tuple)):
        return list(kind)
    return list(entry[1].get("options", [])) if len(entry) > 1 else []


def _default(entry):
    details = entry[1] if len(entry) > 1 else {}
    if "default" in details:
        return details["default"]
    choices = _options(entry)
    return choices[0] if choices else None


def _schema(registry, node):
    if node not in registry:
        raise SheetError(f"missing registered node: {node}")
    return registry[node].INPUT_TYPES()


def _core_url(node_class):
    import nodes
    owner = sys.modules[node_class.__module__.split(".")[0]]
    plugin_root = Path(owner.__file__).resolve().parent
    for name, directory in nodes.EXTENSION_WEB_DIRS.items():
        web_dir = Path(directory).resolve()
        core = web_dir / "h3sheet_core.mjs"
        if core.is_file() and folder_paths.is_within_directory(str(plugin_root), str(web_dir)):
            return f"/extensions/{quote(name, safe='')}/h3sheet_core.mjs"
    return ""


def capabilities(registry=None, routes_available=True, builder_core_url=None):
    registry = _registry() if registry is None else registry
    answer = {"installed": NODE in registry, "available": False, "reason": "builder_missing",
              "node": NODE, "builder_base": "/h3-character-sheet", "missing_nodes": [],
              "schema": {}, "defaults": {}, "models": {}, "model_defaults": {}, "builder_core_url": "",
              "managed_sheets": True}
    if not answer["installed"]:
        return answer
    missing = [name for name in (*LOADERS, *H3_CORE, *INTERNALS) if name not in registry]
    answer["missing_nodes"] = missing
    schema = _schema(registry, NODE)
    answer["builder_core_url"] = _core_url(registry[NODE]) if builder_core_url is None else builder_core_url
    required = schema.get("required", {})
    outputs = tuple(registry[NODE].RETURN_TYPES)
    incompatible = any(name not in required or _kind(required[name]) != kind
                       for name, kind in SOCKETS.items()) or not outputs or outputs[0] != "IMAGE"
    widgets = {key: value for group in ("required", "optional")
               for key, value in schema.get(group, {}).items() if key not in SOCKETS}
    incompatible |= any(name not in widgets or _kind(widgets[name]) != kind
                        for name, kind in {"sheet_data": "STRING", "output_name": "STRING", "single_pass": "BOOLEAN"}.items())
    defaults = {key: _default(value) for key, value in widgets.items()}
    incompatible |= any(key in required and value is None for key, value in defaults.items())
    if not missing:
        clip_type = _schema(registry, "CLIPLoader")["required"].get("type")
        clip_types = _options(clip_type) if clip_type is not None else []
        incompatible |= "minimax" not in clip_types
    answer["schema"] = {group: schema.get(group, {}) for group in ("required", "optional")}
    answer["defaults"] = defaults
    loader_fields = {"model": ("UNETLoader", "unet_name"), "clip": ("CLIPLoader", "clip_name"),
                     "video_vae": ("VAELoader", "vae_name"), "audio_vae": ("VAELoader", "vae_name")}
    choices = {}
    for role, folder in MODEL_FOLDERS.items():
        files = list(folder_paths.get_filename_list(folder))
        loader, field = loader_fields[role]
        if loader in registry:
            entry = _schema(registry, loader)["required"].get(field)
            incompatible |= entry is None
            advertised = _options(entry) if entry is not None else []
            files = [file for file in files if file in advertised]
        choices[role] = files
    answer["models"] = choices
    preferences = {"model": ("minimax", "ref2va"), "clip": ("qwen3", "minimax"),
                   "video_vae": ("minimax", "video"), "audio_vae": ("minimax", "audio")}
    for role, files in choices.items():
        words = preferences[role]
        answer["model_defaults"][role] = next((file for file in files if all(word in file.lower() for word in words)), "")
    answer["reason"] = ("nodes_missing" if missing else "builder_incompatible" if incompatible
                        else "builder_routes_missing" if not routes_available else "")
    answer["available"] = not answer["reason"]
    return answer


def _value(name, value, entry):
    kind = _kind(entry)
    options = _options(entry)
    if options:
        if value not in options:
            raise SheetError(f"unsupported {name}: {value}")
    elif kind == "STRING":
        if not isinstance(value, str):
            raise SheetError(f"{name} must be text")
    elif kind == "BOOLEAN":
        if not isinstance(value, bool):
            raise SheetError(f"{name} must be a boolean")
    elif kind == "INT":
        if isinstance(value, bool) or not isinstance(value, int):
            raise SheetError(f"{name} must be an integer")
    elif kind == "FLOAT":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise SheetError(f"{name} must be a number")
    else:
        raise SheetError(f"unsupported Builder input: {name}")
    return value


def _inputs(registry, node, values):
    schema = _schema(registry, node)
    answer = {}
    for name, entry in schema.get("required", {}).items():
        if name in values:
            answer[name] = values[name]
        else:
            value = _default(entry)
            if value is None:
                raise SheetError(f"unsupported required {node} input: {name}")
            answer[name] = value
    for name in schema.get("optional", {}):
        if name in values:
            answer[name] = values[name]
    unknown = set(values) - set(answer)
    if unknown:
        raise SheetError(f"unsupported {node} inputs: {', '.join(sorted(unknown))}")
    return answer


def build(body, registry=None):
    registry = _registry() if registry is None else registry
    capability = capabilities(registry)
    if not capability["available"]:
        raise SheetError(capability["reason"])
    if not isinstance(body, dict):
        raise SheetError("send the sheet request as an object")
    payload = body.get("sheet_data", {})
    settings = body.get("settings", {})
    models = body.get("models", {})
    if not all(isinstance(value, dict) for value in (payload, settings, models)):
        raise SheetError("sheet_data, settings and models must be objects")
    model_files = {}
    for role, folder in MODEL_FOLDERS.items():
        filename = models.get(role)
        if not isinstance(filename, str) or filename not in capability["models"][role]:
            raise SheetError(f"choose an installed {role} file")
        full = folder_paths.get_full_path(folder, filename)
        if not full or not os.path.isfile(full):
            raise SheetError(f"missing model file: {filename}")
        model_files[role] = filename

    schema = capability["schema"]
    widgets = {key: value for group in ("required", "optional")
               for key, value in schema.get(group, {}).items() if key not in SOCKETS}
    unknown = set(settings) - set(widgets)
    if unknown:
        raise SheetError(f"unsupported Builder settings: {', '.join(sorted(unknown))}")
    values = {key: _value(key, value, widgets[key]) for key, value in settings.items()
              if key not in ("output_name", "sheet_data")}
    name = "continuity_sheet_" + uuid.uuid4().hex
    payload = copy.deepcopy(payload)
    payload["name"] = name
    values.update({"output_name": name, "sheet_data": json.dumps(payload, ensure_ascii=False)})
    values.update({"model": ["continuity-sheet-model", 0], "clip": ["continuity-sheet-clip", 0],
                   "video_vae": ["continuity-sheet-video-vae", 0], "audio_vae": ["continuity-sheet-audio-vae", 0]})
    graph = {}
    for key, node, inputs in (
        ("continuity-sheet-model", "UNETLoader", {"unet_name": model_files["model"], "weight_dtype": "default"}),
        ("continuity-sheet-clip", "CLIPLoader", {"clip_name": model_files["clip"], "type": "minimax"}),
        ("continuity-sheet-video-vae", "VAELoader", {"vae_name": model_files["video_vae"]}),
        ("continuity-sheet-audio-vae", "VAELoader", {"vae_name": model_files["audio_vae"]}),
        (SHEET_KEY, NODE, values),
    ):
        graph[key] = {"class_type": node, "inputs": _inputs(registry, node, inputs)}
    graph[OUTPUT_KEY] = {"class_type": PUBLISH_NODE, "inputs": {"name": name, "completed_folder": [SHEET_KEY, 3]}}
    return graph, {"name": name, "output_node": OUTPUT_KEY, "sheet_node": SHEET_KEY}


def _managed_relative(name, board=None):
    if not isinstance(name, str) or not _RUN.fullmatch(name):
        raise SheetError("select a Continuity sheet run")
    if board is not None and (not isinstance(board, str) or not _BOARD.fullmatch(board)):
        raise SheetError("select a valid sheet board")
    return "/".join(part for part in (outputs.H3_SHEETS, name, board) if part)


def _json(path):
    if path.stat().st_size > 16 * 1024 * 1024:
        raise SheetError("the sheet manifest is too large")
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise SheetError("the sheet manifest is unavailable")
    return value


def prepare_run(name):
    """Mark runs actually submitted by Continuity, separate from Builder runs."""
    path = storage._safe(outputs.directory(), _managed_relative(name) + "/" + _RUN_FILE)
    storage._write_json(path, {"schema": 1, "run": name})


def _filename(value):
    return isinstance(value, str) and value.lower().endswith(".png") and "/" not in value and outputs.valid_relative(value) == value


def _png(path):
    with path.open("rb") as handle:
        if handle.read(8) != b"\x89PNG\r\n\x1a\n":
            raise SheetError("that file is not a PNG sheet")


def _working_manifest(root, name, board=None):
    directory = "/".join(part for part in ("minimax_sheets", name, board) if part)
    return _json(Path(storage._safe(root, f"{directory}/{board or name}.json")))


def _file_report(relative, record, board):
    return {"filename": record["sheetFile"], "subfolder": relative, "type": "output", "continuity_output": True,
            "name": record["run"], "board": board, "spec": record.get("spec", {})}


def _published_run(root, name):
    relative = _managed_relative(name)
    directory = Path(outputs.existing_character_sheet_path(root, relative))
    found = []
    boards = [None, *(value.name for value in sorted(directory.iterdir()) if _BOARD.fullmatch(value.name) and value.is_dir())]
    for board in boards:
        try:
            slot = _managed_relative(name, board)
            marker = _json(Path(outputs.existing_character_sheet_path(root, f"{slot}/{board or name}.json")))
            name_matches = marker.get("schema") == 1 and marker.get("run") == name
            filename = marker.get("sheetFile")
            if name_matches and _filename(filename):
                source = Path(outputs.existing_character_sheet_path(root, f"{slot}/{filename}"))
                if file_identity.digest_for_file(source) == marker.get("sha256"):
                    found.append(_file_report(slot, marker, board))
        except (ValueError, OSError):
            continue
    return found


def _published_archive(managed, legacy, name):
    """Read the original Builder manifests only through verified relocation proofs."""
    from . import output_migration

    def file(relative):
        return output_migration.resolve(legacy, managed, outputs.other_character_sheet_path(relative), prepared=True)

    def manifest(board=None):
        directory = _managed_relative(name, board)
        candidate = file(f"{directory}/{board or name}.json")
        record = _json(candidate) if candidate is not None else {}
        return record if record.get("pipeline") == _PIPELINE and record.get("name") == (board or name) else {}

    root = manifest()
    suite = root.get("suite")
    board_ids = [None]
    if isinstance(suite, dict):
        rows = suite.get("boards", [])
        if suite.get("name") != name or not isinstance(rows, list) or len(rows) > 64:
            return []
        board_ids = [row["folder"] for row in rows if isinstance(row, dict)
                     and isinstance(row.get("folder"), str) and _BOARD.fullmatch(row["folder"])]
    found = []
    for board in board_ids:
        record = manifest(board) if board else root
        filename = record.get("sheetFile")
        relative = _managed_relative(name, board)
        if _filename(filename) and file(f"{relative}/{filename}") is not None:
            found.append(_file_report(relative, {**record, "run": name}, board))
    return found


def _publish_board(legacy, managed, name, board, record):
    if record.get("name") != (board or name) or record.get("pipeline") != _PIPELINE:
        raise SheetError("the Builder sheet provenance could not be verified")
    filename = record.get("sheetFile")
    if not _filename(filename):
        raise SheetError("the Builder result has no finished sheet PNG")
    original = "/".join(part for part in ("minimax_sheets", name, board, filename) if part)
    source = Path(storage._safe(legacy, original))
    _png(source)
    digest = file_identity.digest_for_file(source)
    relative = _managed_relative(name, board)
    destination = Path(storage._safe(managed, f"{relative}/{filename}"))
    manifest = Path(storage._safe(managed, f"{relative}/{board or name}.json"))
    previous = _json(manifest) if manifest.exists() else {}
    spec = record.get("spec")
    marker = {"schema": 1, "run": name, "sheetFile": filename, "sha256": digest,
              "spec": spec if isinstance(spec, dict) else {}}
    if destination.exists():
        current = file_identity.digest_for_file(destination)
        if current != digest:
            if previous.get("run") != name or previous.get("sheetFile") != filename or previous.get("sha256") != current:
                raise SheetError("a different file already uses this managed sheet name")
            _export_copy(source, destination, digest=digest, replace=True)
    else:
        destination.parent.mkdir(parents=True, exist_ok=True)
        _export_copy(source, destination, digest=digest)
    if previous != marker:
        storage._write_json(os.fspath(manifest), marker)
    return _file_report(relative, marker, board)


def publish_run(name, completed_folder=None):
    """Publish the final sheet. The Builder keeps its frames and edit history."""
    relative = _managed_relative(name)
    managed, legacy = outputs.output_roots()
    with _publish_lock:
        try:
            registered = _json(Path(outputs.existing_character_sheet_path(managed, relative + "/" + _RUN_FILE)))
            if registered != {"schema": 1, "run": name}:
                raise SheetError("the sheet run does not belong to Continuity")
        except FileNotFoundError:
            if completed_folder is not None:
                raise SheetError("the sheet run was not registered") from None
            return _published_archive(managed, legacy, name)
        run_folder = Path(storage._safe(legacy, f"minimax_sheets/{name}"))
        if completed_folder is not None:
            finished_path = Path(completed_folder).resolve()
            if not finished_path.is_relative_to(run_folder.resolve()):
                raise SheetError("the Builder result belongs to a different job")
        try:
            original = _working_manifest(legacy, name)
        except FileNotFoundError:
            if completed_folder is not None:
                raise SheetError("the Builder did not write a sheet manifest") from None
            return _published_run(managed, name)
        suite = original.get("suite")
        if not isinstance(suite, dict):
            try:
                return [_publish_board(legacy, managed, name, None, original)]
            except FileNotFoundError:
                if completed_folder is not None:
                    raise
                return _published_run(managed, name)
        boards = suite.get("boards")
        if original.get("name") != name or original.get("pipeline") != _PIPELINE or suite.get("name") != name \
                or not isinstance(boards, list) or not 1 <= len(boards) <= 64:
            raise SheetError("the Builder sheet suite is invalid")
        result = []
        for item in boards:
            board = item.get("folder") if isinstance(item, dict) else None
            if not isinstance(board, str) or not _BOARD.fullmatch(board):
                raise SheetError("the Builder sheet board is invalid")
            try:
                result.append(_publish_board(legacy, managed, name, board, _working_manifest(legacy, name, board)))
            except FileNotFoundError:
                if completed_folder is not None:
                    raise
                result.extend(file for file in _published_run(managed, name) if file["board"] == board)
        return result


def export_source(body):
    """Only a current, manifest-listed Builder or Continuity PNG may be exported."""
    if not isinstance(body, dict) or body.get("type", "output") != "output":
        raise SheetError("select an output sheet")
    filename = body.get("filename")
    subfolder = body.get("subfolder")
    if not isinstance(filename, str) or not isinstance(subfolder, str):
        raise SheetError("select a sheet file")
    if not _filename(filename):
        raise SheetError("select a sheet PNG")
    parts = subfolder.replace("\\", "/").split("/")
    shelf = parts[:2] if "/".join(parts[:2]) in outputs.CHARACTER_SHELVES else ["minimax_sheets"]
    if parts[:len(shelf)] != shelf or len(parts) - len(shelf) not in (1, 2) or any(part in ("", ".", "..") or ":" in part for part in parts):
        raise SheetError("that file is not in a Builder sheet folder")
    if body.get("continuity_output") is True:
        relative = _managed_relative(*parts[len(shelf):])
        if "/".join(shelf) not in outputs.CHARACTER_SHELVES:
            raise SheetError("select a managed sheet output")
        root = outputs.directory()
        directory = Path(outputs.existing_character_sheet_path(root, relative))
        source = Path(outputs.existing_character_sheet_path(root, relative + "/" + filename))
        manifest = Path(outputs.existing_character_sheet_path(root, relative + "/" + directory.name + ".json"))
        record = _json(manifest)
        name = parts[len(shelf)]
        valid = record.get("run") == name and record.get("sheetFile") == filename \
            and file_identity.digest_for_file(source) == record.get("sha256")
        if not valid and record.get("pipeline") == _PIPELINE:
            valid = any(row["subfolder"] == relative and row["filename"] == filename
                        for row in _published_archive(root, outputs.legacy_directory(), name))
        if not valid:
            raise SheetError("that sheet changed; refresh the results")
        _png(source)
        return source
    root = Path(folder_paths.get_output_directory()).resolve()
    directory = root.joinpath(*parts).resolve()
    source = (directory / filename).resolve()
    if (not folder_paths.is_within_directory(str(root), str(source)) or
            not folder_paths.is_within_directory(str(root.joinpath(*shelf)), str(source)) or source.parent != directory):
        raise SheetError("that sheet path leaves the output folder")
    manifest = directory / (directory.name + ".json")
    if not folder_paths.is_within_directory(str(directory), str(manifest.resolve())):
        raise SheetError("that manifest leaves the sheet folder")
    try:
        record = json.loads(manifest.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise SheetError("the sheet manifest is unavailable") from exc
    if not isinstance(record, dict):
        raise SheetError("the sheet manifest is unavailable")
    if record.get("sheetFile") != filename or not source.is_file():
        raise SheetError("that sheet changed; refresh the results")
    _png(source)
    return source


def choose_save(filename, title="Save sheet PNG"):
    if sys.platform != "win32":
        raise SheetError("Saving to a chosen folder requires ComfyUI running locally on Windows.")
    script = Path(__file__).with_name("sheet_save_dialog.ps1").read_text(encoding="utf-8")
    encoded = base64.b64encode(script.encode("utf-16le")).decode("ascii")
    env = dict(os.environ, CONTINUITY_SHEET_SAVE=json.dumps({"filename": filename, "title": title}, ensure_ascii=False))
    executable = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    result = subprocess.run([executable, "-NoProfile", "-STA", "-EncodedCommand", encoded],
                            capture_output=True, timeout=600, creationflags=subprocess.CREATE_NO_WINDOW, env=env)
    if result.returncode:
        raise SheetError("the Save As dialog could not open")
    return result.stdout.decode("utf-8-sig").strip() or None


def export_copy(source, destination):
    """Publish a complete copy without replacing any existing file."""
    return _export_copy(source, destination)


def _export_copy(source, destination, *, digest=None, replace=False):
    destination = Path(destination)
    if not destination.is_absolute() or destination.suffix.lower() != ".png" or not destination.parent.is_dir():
        raise SheetError("choose an existing folder and a PNG filename")
    if destination.exists() and not replace:
        raise SheetError("that file already exists; choose another filename")
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(prefix=".continuity-sheet-", suffix=".png", dir=destination.parent, delete=False) as outgoing:
            temporary = Path(outgoing.name)
            with Path(source).open("rb") as incoming:
                shutil.copyfileobj(incoming, outgoing, 1 << 20)
            outgoing.flush()
            os.fsync(outgoing.fileno())
        # Windows rename also works on FAT/exFAT and refuses an existing target.
        # POSIX rename replaces it, so publish with a no-clobber hard link there.
        if digest is not None and file_identity.digest_for_file(temporary) != digest:
            raise SheetError("the Builder sheet changed while it was being copied")
        if replace:
            os.replace(temporary, destination)
        elif sys.platform == "win32":
            os.rename(temporary, destination)
        else:
            os.link(temporary, destination)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return {"saved": True, "path": str(destination), "filename": destination.name}
