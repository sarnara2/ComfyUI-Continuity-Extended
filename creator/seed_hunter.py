"""Project-local, immutable Seed Hunter reservations and explicit take promotion."""

from contextlib import contextmanager
from copy import deepcopy
import hashlib
import hmac
import logging
import os
from pathlib import Path
import re
import secrets
import shutil
import tempfile
import threading
from urllib.parse import quote, urlencode
import uuid

from . import file_identity, outputs, project_video_outputs, projects


_SCHEMA = 1
_DIR = "seed_hunter"
_MANIFEST = "run.json"
_MAX_SEED = 2**53 - 1  # The browser must be able to round-trip every seed exactly.
_SLOTS = range(3)
_STAGE_STEPS = {"preview": ("candidate_steps", 6), "final": ("final_steps", 2)}
_STAGE_FILES = {"preview": ("preview.mp4", "candidate.safetensors"),
                "final": ("final.mp4", "final.safetensors")}
_FILES = {"preview.mp4": "preview.mp4", "candidate.safetensors": "preview.mp4.joint.safetensors",
          "final.mp4": "final.mp4", "final.safetensors": "final.mp4.joint.safetensors"}
_LOG = logging.getLogger(__name__)
# Rendering/copying an MP4 must not hold the global projects lock.
_WRITERS = [threading.RLock() for _ in range(61)]


def _conflict(message):
    return projects.ProjectError(message, "seed_hunter_conflict", 409)


def _card_id(value):
    # Older authored workflows can own stable user-defined Unicode IDs.
    if (not isinstance(value, str) or not 1 <= len(value) <= 256 or value in (".", "..")
            or any(ord(ch) < 32 or ch in "/\\" for ch in value)):
        raise projects.ProjectError("Select a saved card to use Seed Hunter.")
    return value


def _store(studio):
    return studio if studio is not None else project_video_outputs.store()


def _manifest(studio, project_id, run_id):
    folder = project_video_outputs._registered_folder(studio, project_id)
    return projects._child(folder, _DIR, projects._id(run_id), _MANIFEST)


def _load(studio, project_id, run_id, card_id=None):
    path = _manifest(studio, project_id, run_id)
    record = projects._read(path)
    if (not isinstance(record, dict) or record.get("schema") != _SCHEMA or record.get("project_id") != project_id
            or record.get("run_id") != run_id or record.get("owner") != studio.owner
            or record.get("stage") not in _STAGE_FILES
            or card_id is not None and record.get("card_id") != _card_id(card_id)):
        raise projects.ProjectError("This candidate does not belong to the selected project and card.",
                                    "seed_hunter_missing", 404)
    return path, record


def _row(run, slot):
    if type(slot) is int and slot in _SLOTS:
        for row in run["candidates"]:
            if row["slot"] == slot:
                return row
    raise projects.ProjectError("Select one of this run's candidates.")


def _check_card(piece, card_id):
    cards = piece.get("segments")
    if not isinstance(cards, list) or not all(isinstance(card, dict) for card in cards):
        raise _conflict("Save the timeline and select its card again.")
    positions = [index for index, card in enumerate(cards) if card.get("card_id") == _card_id(card_id)]
    if len(positions) != 1:
        raise _conflict("The card was removed, replaced or has no unique identity.")
    index = positions[0]
    card = cards[index]
    if piece.get("family", "h3") != "h3" or card.get("kind") == "clip":
        raise _conflict("Seed Hunter needs a MiniMax H3 generation card.")
    hybrid = piece.get("hybrid_windows") or {}
    if not isinstance(hybrid, dict) or hybrid.get("mode", "off") != "off":
        raise _conflict("Close Hybrid Windows before running Seed Hunter.")
    if card.get("hold") is True:
        raise _conflict("Unlock this card before using Seed Hunter.")
    if (len(cards) > 1 and piece.get("render") == "single" or index > 0 and card.get("merge")
            or index + 1 < len(cards) and cards[index + 1].get("merge")):
        raise _conflict("Separate this card from its shared generation pass first.")
    return index


def _digest(data):
    return hashlib.sha256(projects._snapshot(data)).hexdigest()


def _projection(piece, index):
    """Mirror the single target used by the worker, retaining broader context for donor-dependent graphs."""
    data = {key: value for key, value in piece.items()
            if key not in {"project_id", "extended_ui", "card_views", "segments", "seed_hunter_action"}}
    cards = piece["segments"]
    card = cards[index]
    following = cards[index + 1] if index + 1 < len(cards) else {}
    board = card.get("storyboard", piece.get("storyboard"))
    # A BFS prefix depends on the previous generated shot even when the regular
    # video seam is switched off on the authored card.
    if index and (card.get("aligned_guide") or card.get("guide_seam")):
        from . import compile as compiler
        if compiler._guide_head_choice(piece, cards, index, index + 1):
            return {**data, "segments": cards}
    if (card.get("continue") or card.get("continue_audio") or card.get("seam_pin")
            or card.get("seam_handoff") == "clown" or board or piece.get("sound")
            or following.get("kind") == "clip" and (following.get("continue") or following.get("continue_audio"))
            or any(other.get("seam_pin") for other in cards)):
        return {**data, "segments": cards}
    # Variant groups pick on the original card number. Ignore the text or take
    # of an unrelated shot while preserving every input that can set this canvas.
    data.update(card_index=index, card=card)
    aspect = piece.get("aspect_source")
    if aspect == "pill":
        return data
    if isinstance(aspect, dict):
        number = aspect.get("card")
        if type(number) is int and 1 <= number <= len(cards):
            data["aspect_donor"] = cards[number - 1]
        return data
    if isinstance(aspect, str) and aspect not in ("", "auto"):
        data["aspect_donor"] = cards[0]
        return data
    # The native canvas compiler uses the first supplied clip/take's geometry
    # when the target has no preferred keyframe and the project uses auto framing.
    # The filepath cannot change the geometry stored on the card.
    geometry = []
    for other in cards:
        source = other if other.get("kind") == "clip" else other.get("take")
        if isinstance(source, dict) and source.get("filename"):
            geometry.append([source.get("width"), source.get("height"), source.get("crop")])
    if geometry:
        data["auto_framing"] = geometry
    return data


def _source_versions(value, studio):
    """Track replace-in-place media, including adopted source MP4s and trimmed clips."""
    files = set()
    loras = set()
    def walk(item):
        if isinstance(item, dict):
            if isinstance(item.get("filename"), str) and item["filename"]:
                files.add(item["filename"])
            if isinstance(item.get("mods"), dict):
                files.update(name for name in item["mods"].values() if isinstance(name, str) and name)
            if isinstance(item.get("loras"), list):
                loras.update(entry["name"] for entry in item["loras"] if isinstance(entry, dict)
                             and isinstance(entry.get("name"), str) and entry["name"])
            for child in item.values():
                if isinstance(child, (dict, list)):
                    walk(child)
        elif isinstance(item, list):
            for child in item:
                walk(child)
    walk(value)
    versions = []
    for kind, name in sorted([("media", file) for file in files] + [("lora", name) for name in loras]):
        try:
            if kind == "lora":
                from . import lora
                path = lora.resolve(name)
            elif name.startswith(projects.REFERENCE_PREFIX):
                path = studio.resolve_reference(name)
            elif name.endswith(outputs.MANAGED_SUFFIX):
                path = outputs.locate(name[:-len(outputs.MANAGED_SUFFIX)], managed=True, project_store=studio)
            else:
                from . import media
                path = media.resolve(name)
            version = _artifact_version(Path(path)) if path else None
            if path and str(path).lower().endswith(".mp4"):
                for ext in (".clown.safetensors", ".joint.safetensors"):
                    companion = Path(str(path) + ext)
                    if companion.is_file() and not companion.is_symlink():
                        versions.append((name + ext, _artifact_version(companion)))
        except (FileNotFoundError, OSError, ValueError):
            version = None
        versions.append((kind, name, version))
    return versions


def _inputs(studio, project_id, card_id, piece, *, base_revision=None):
    if not isinstance(piece, dict) or piece.get("project_id", project_id) != project_id:
        raise _conflict("The open timeline belongs to a different project.")
    index = _check_card(piece, card_id)
    _, _, record, _ = studio._record(studio._index(), project_id)
    if base_revision is not None:
        projects._verify_revision(base_revision)
        if record["revision"] != base_revision:
            raise _conflict("The project was saved in another window. Reopen its current version.")
    saved = record["snapshot"].get("timeline", {})
    saved_index = _check_card(saved, card_id)
    inputs = _projection(piece, index)
    return {"submitted": _digest(inputs), "saved": _digest(_projection(saved, saved_index)),
            "media": _digest({"files": _source_versions(inputs, studio)})}


def _check_inputs(studio, project_id, run, piece):
    if _inputs(studio, project_id, run["card_id"], piece) != run["signature"]:
        raise _conflict("The saved card, timeline inputs, or source media changed. Start a new hunt.")


def _seed(value, *, reserve=0):
    if value is None:
        return secrets.randbelow(min(2**32, _MAX_SEED - reserve + 1))
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,16}", value):
        value = int(value)
    if type(value) is not int or not 0 <= value <= _MAX_SEED - reserve:
        raise projects.ProjectError("The seed is outside the supported exact integer range.")
    return value


def _reserve(studio, project_id, card_id, body, stage):
    piece = body.get("piece")
    run_id = projects._id(body.get("request_id")) if body.get("request_id") is not None else str(uuid.uuid4())
    path = _manifest(studio, project_id, run_id)
    signature = _inputs(studio, project_id, card_id, piece,
                        base_revision=body.get("base_revision") if stage == "preview" else None)
    args = {key: body.get(key) for key in ("base_seed", "comparison_seed", "final_seed", "count",
                                            "short_edge", "run_id", "slot")}
    field, default = _STAGE_STEPS[stage]
    steps = body.get(field, default)
    if type(steps) is not int or not 1 <= steps <= 200:
        raise projects.ProjectError("Seed Hunter steps must be a whole number from 1 to 200.")
    # Requests from clients that predate step controls must still replay their old receipts.
    if field in body:
        args[field] = steps
    audio_mode = body.get("final_audio_mode", "original")
    if audio_mode not in ("original", "refine") or stage == "preview" and "final_audio_mode" in body:
        raise projects.ProjectError("Select a valid final audio mode when finishing a candidate.")
    if audio_mode == "refine":
        args["final_audio_mode"] = audio_mode
    operation = _digest({"stage": stage, "card": card_id, "inputs": signature, "args": args})
    if path.exists():
        _, existing = _load(studio, project_id, run_id, card_id)
        if existing.get("operation") != operation:
            raise _conflict("This request ID was already used with different settings.")
        return existing
    run = {"schema": _SCHEMA, "run_id": run_id, "stage": stage, "project_id": project_id,
           "owner": studio.owner, "card_id": card_id, "created_at": projects._now(),
           "operation": operation, "signature": signature, "access": secrets.token_hex(32), field: steps}
    if stage == "preview":
        count = body.get("count", 3)
        if type(count) is not int or not 1 <= count <= 3:
            raise projects.ProjectError("Choose between one and three candidates.")
        target = piece.get("short_edge", 768)
        if type(target) is not int or not 384 <= target <= 2048:
            raise projects.ProjectError("Choose a valid H3 project resolution.")
        edge = body.get("short_edge")
        if edge is None:
            edge = min(target, 480)
        if type(edge) is not int or not 384 <= edge <= 768 or edge % 32:
            raise projects.ProjectError("Use a preview short edge from 384 to 768, in steps of 32.")
        base = _seed(body.get("base_seed"), reserve=(count - 1) * 1000)
        comparison = _seed(body.get("comparison_seed", base))
        run.update(short_edge=min(edge, target), base_seed=base, comparison_seed=comparison,
                   candidates=[{"slot": index, "seed": base + 1000 * index, "comparison_seed": comparison,
                                "status": "pending"} for index in range(count)])
    else:
        _, source = _load(studio, project_id, body.get("run_id"), card_id)
        slot = body.get("slot")
        row = _row(source, slot)
        if source["stage"] != "preview" or source["signature"] != signature or not _available(studio, source, row):
            raise _conflict("The original candidate or its saved latent is unavailable or out of date.")
        run.update(short_edge=source["short_edge"], source_run_id=source["run_id"], source_slot=slot,
                   comparison_seed=row["comparison_seed"], candidates=[{"slot": slot, "seed": row["seed"],
                   "comparison_seed": row["comparison_seed"], "final_seed": _seed(body.get("final_seed")),
                   "final_audio_mode": audio_mode, "status": "pending"}])
    projects._write(path, run)
    return run


def reserve(studio, project_id, card_id, body, stage):
    if stage not in _STAGE_FILES:
        raise projects.ProjectError("Invalid Seed Hunter stage.")
    with projects._LOCK:
        run = _reserve(studio, project_id, _card_id(card_id), body, stage)
    return {"run": _public(studio, run)}


def validate_inputs(project_id, run_id, piece, *, project_store=None):
    studio = _store(project_store)
    with projects._LOCK:
        _, run = _load(studio, project_id, run_id)
        _check_inputs(studio, project_id, run, piece)


def bind_execution_settings(project_id, run_id, widgets, *, project_store=None):
    studio = _store(project_store)
    digest = _digest(widgets)
    with projects._LOCK:
        path, run = _load(studio, project_id, run_id)
        if run["stage"] == "final":
            path, run = _load(studio, project_id, run["source_run_id"], run["card_id"])
        if run.get("execution_settings") is None:
            run["execution_settings"] = digest
            projects._write(path, run)
        elif run["execution_settings"] != digest:
            raise _conflict("Sampling, models, or generation settings changed. Start a new hunt.")


def graph_slot(project_id, run_id, slot, *, project_store=None):
    studio = _store(project_store)
    with projects._LOCK:
        _, run = _load(studio, project_id, run_id)
        row = _row(run, slot)
        return {**{key: value for key, value in run.items() if key in
                   ("run_id", "card_id", "short_edge", "stage", "source_run_id", "source_slot", "signature",
                    "candidate_steps", "final_steps")},
                **deepcopy(row)}


def _artifact(studio, run, slot, kind):
    _row(run, slot)
    if kind not in _STAGE_FILES[run["stage"]]:
        raise projects.ProjectError("Invalid Seed Hunter artifact.")
    root = project_video_outputs._registered_folder(studio, run["project_id"])
    return projects._child(root, _DIR, run["run_id"], str(slot), _FILES[kind])


def artifact_path(project_id, run_id, slot, kind, *, project_store=None):
    studio = _store(project_store)
    with projects._LOCK:
        _, run = _load(studio, project_id, run_id)
        return _artifact(studio, run, slot, kind)


def ready_preview_path(project_id, run_id, slot, *, project_store=None):
    """Resolve a final reservation to exactly the preview pair accepted by that job."""
    studio = _store(project_store)
    with projects._LOCK:
        _, run = _load(studio, project_id, run_id)
        _row(run, slot)
        if run["stage"] != "final":
            raise _conflict("Select a final reservation to load a candidate.")
        _, source = _load(studio, project_id, run["source_run_id"], run["card_id"])
        row = _row(source, run["source_slot"])
        if source["stage"] != "preview" or not _available(studio, source, row):
            raise _conflict("The original candidate or its latent changed before final sampling.")
        return _artifact(studio, source, row["slot"], "preview.mp4")


def _artifacts(studio, run, slot):
    return [_artifact(studio, run, slot, kind) for kind in _STAGE_FILES[run["stage"]]]


def _stamp(path):
    stat = path.stat()
    if not path.is_file() or not stat.st_size:
        raise FileNotFoundError(path)
    return [stat.st_size, stat.st_mtime_ns]


def _artifact_version(path):
    with path.open("rb") as stream:
        info = os.fstat(stream.fileno())
        if not info.st_size:
            raise FileNotFoundError(path)
        # ChangeTime / inode detect replacement with the same size and mtime.
        version = file_identity.file_stamp(stream, info)
        return list(version) if version else [info.st_size, info.st_mtime_ns, file_identity.digest_for_file(path)]


def _available(studio, run, row):
    if row["status"] != "ready":
        return False
    try:
        return [_artifact_version(path) for path in _artifacts(studio, run, row["slot"])] == row["artifacts"]
    except FileNotFoundError:
        return False


def _lock_for(run_id, slot):
    return _WRITERS[hash((run_id, slot)) % len(_WRITERS)]


@contextmanager
def render_slot(project_id, run_id, slot, stage, *, project_store=None):
    studio = _store(project_store)
    with _lock_for(run_id, slot):
        with projects._LOCK:
            _, run = _load(studio, project_id, run_id)
            row = _row(run, slot)
            if stage != run["stage"]:
                raise _conflict("This reservation belongs to a different sampling stage.")
            writable = row["status"] != "ready"
            if not writable and not _available(studio, run, row):
                raise _conflict("A finished candidate file changed. Start a new hunt.")
            if writable:
                _artifacts(studio, run, slot)[0].parent.mkdir(exist_ok=True, parents=True)
        yield writable


def publish_slot(project_id, run_id, slot, stage, report, *, project_store=None):
    studio = _store(project_store)
    with _lock_for(run_id, slot), projects._LOCK:
        path, run = _load(studio, project_id, run_id)
        row = _row(run, slot)
        if stage != run["stage"]:
            raise _conflict("This reservation belongs to a different sampling stage.")
        if row["status"] == "ready":
            if not _available(studio, run, row):
                raise _conflict("A finished candidate file changed. Start a new hunt.")
            return deepcopy(row["report"])
        artifacts = [_artifact_version(file) for file in _artifacts(studio, run, slot)]
        # File locations come exclusively from this ledger, never from node output metadata.
        safe = {key: value for key, value in report.items() if key in {
            "segment", "duration_s", "width", "height", "has_audio", "seed", "applied_passes",
            "created_at_ms", "generation_ms", "sampling_step_ms", "sampling_step_passes", "sampling_step_partial",
            "joint_eligible", "final_seed", "pin_lineage", "take_id", "generated_card_number"}}
        safe.update(run_id=run_id, slot=slot, stage=stage, card_id=run["card_id"], seed=row["seed"])
        if stage == "final":
            safe.update(final_seed=row["final_seed"], final_audio_mode=row.get("final_audio_mode", "original"))
        projects._snapshot(safe)
        row.update(status="ready", artifacts=artifacts, report=safe)
        projects._write(path, run)
        return deepcopy(safe)


def _public(studio, run):
    result = {key: value for key, value in run.items() if key in {"run_id", "stage", "card_id", "short_edge",
              "base_seed", "comparison_seed", "created_at", "source_run_id", "source_slot",
              "candidate_steps", "final_steps"}}
    public_rows = []
    for row in run["candidates"]:
        candidate = {key: deepcopy(value) for key, value in row.items() if key not in ("artifacts", "adoption")}
        if _available(studio, run, row):
            url = (f"/continuity/projects/{run['project_id']}/seed-hunter/{quote(run['card_id'], safe='')}"
                   f"/media/{run['run_id']}/{row['slot']}")
            candidate["media_url"] = url + "?" + urlencode({"owner": studio.owner, "access": run["access"]})
        elif row["status"] == "ready":
            candidate["status"] = "missing"
        public_rows.append(candidate)
    return {**result, "candidates": public_rows}


def list_runs(studio, project_id, card_id):
    _card_id(card_id)
    directory = projects._child(studio.path_for_id(project_id), _DIR)
    if not directory.exists():
        return {"runs": [], "step_controls": True}
    runs = []
    for entry in directory.iterdir():
        try:
            projects._id(entry.name)
        except projects.ProjectError:
            continue
        try:
            _, run = _load(studio, project_id, entry.name)
            if run["card_id"] == card_id:
                if type(run.get("created_at")) is not int:
                    raise ValueError("Missing reservation timestamp")
                runs.append(_public(studio, run))
        except FileNotFoundError:
            continue  # an uncommitted reservation
        except (ValueError, KeyError, TypeError, AttributeError, NotADirectoryError):
            _LOG.warning("Skipped an unreadable Seed Hunter reservation %s", entry.name)
            continue
    return {"runs": sorted(runs, key=lambda item: (item["created_at"], item["run_id"]), reverse=True),
            "step_controls": True}


def media_file(studio, project_id, card_id, run_id, slot, access):
    _, run = _load(studio, project_id, run_id, card_id)
    if not isinstance(access, str) or not access.isascii() or not hmac.compare_digest(access, run["access"]):
        raise projects.ProjectError("This candidate video is unavailable.", "project_forbidden", 403)
    row = _row(run, slot)
    if not _available(studio, run, row):
        raise FileNotFoundError
    return _artifact(studio, run, slot, _STAGE_FILES[run["stage"]][0])


def _stage_file(source, destination, temporary):
    """Copy without publishing; a retry can only reuse a byte-identical published file."""
    if destination.exists():
        if _stamp(destination) == _stamp(source) and file_identity.digest_for_file(destination) == file_identity.digest_for_file(source):
            return False
        raise _conflict("A different file already occupies this take name.")
    before = _stamp(source)
    shutil.copy2(source, temporary)
    if before != _stamp(source) or before != _stamp(temporary):
        raise _conflict("The candidate changed while its take was being saved.")
    return True


def adopt(studio, project_id, card_id, body):
    run_id, slot = projects._id(body.get("run_id")), body.get("slot")
    if type(slot) is not int or slot not in _SLOTS:
        raise projects.ProjectError("Select a valid candidate.")
    with _lock_for(run_id, slot):
        with projects._LOCK:
            path, run = _load(studio, project_id, run_id, card_id)
            _check_inputs(studio, project_id, run, body.get("piece"))
            row = _row(run, slot)
            if not _available(studio, run, row):
                raise _conflict("The candidate is incomplete or its files changed.")
            if body.get("action", "take") != "take":
                raise projects.ProjectError("Choose a take to adopt.")
            sources = _artifacts(studio, run, slot)
            folder = projects._child(studio.path_for_id(project_id), "video_takes")
            folder.mkdir(exist_ok=True)
            name = row.get("adoption")
            if not name:
                stem = f"seed_{run_id}_{slot + 1}"
                name, serial = stem + ".mp4", 1
                while any(projects._child(folder, name + ext).exists() for ext in ("", ".joint.safetensors")):
                    serial += 1
                    name = f"{stem}_{serial}.mp4"
                row["adoption"] = name
                projects._write(path, run)
            target = projects._child(folder, name)
            companion = projects._child(folder, name + ".joint.safetensors")
        pairs = [(sources[0], target)]
        if row["report"].get("joint_eligible") is True:
            pairs.insert(0, (sources[1], companion))
        # Large file copies do not block autosave. Commit only if the working project,
        # card and sources still match; put the optional companion in place before MP4.
        with tempfile.TemporaryDirectory(dir=folder, prefix=".continuity-seed-") as staging:
            publish = []
            for index, (source, destination) in enumerate(pairs):
                temporary = Path(staging) / f"{index}.tmp"
                if _stage_file(source, destination, temporary):
                    publish.append((temporary, destination))
            with projects._LOCK:
                _check_inputs(studio, project_id, run, body.get("piece"))
                if (folder != projects._child(studio.path_for_id(project_id), "video_takes")
                        or not _available(studio, run, row)):
                    raise _conflict("The project or candidate changed before the take was published.")
                from .project_references import _publish
                for temporary, destination in publish:
                    _publish(temporary, projects._child(folder, destination.name))
        prefix = project_video_outputs.shelf_prefix(project_id, "video_takes")
        take = {**row["report"], "filename": f"{prefix}/{name}{outputs.MANAGED_SUFFIX}"}
        data = {"take": take}
        if studio.owner != "default":
            data["video_access"] = project_video_outputs.stream_grant(studio.owner, project_id)
        return data
