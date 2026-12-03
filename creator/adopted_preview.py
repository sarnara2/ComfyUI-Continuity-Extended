"""Play and assemble the currently selected media, without submitting a render."""

import hashlib
import json
import math
import os
import shutil
import tempfile
import threading

from . import adopted_cache, compile as compiler, file_identity, outputs, whole_preview

_commit = threading.Lock()
MAX_REPEAT_COUNT = 20


def validate_repeat_count(operation, count):
    if (type(count) is not int or not 1 <= count <= MAX_REPEAT_COUNT
            or (operation != "assemble" and count != 1)):
        raise whole_preview.PreviewError("invalid_preview_repeat_count")
    return count


def selection(data, *, project_reference=None):
    piece = whole_preview._blob(data)
    segments = compiler.timeline_segments(piece)
    runs = compiler.timeline_runs(piece, segments) if segments else []
    lookup = whole_preview._resolver(project_reference)
    rows, missing = [], []
    previous_end = None
    previous_segment = None
    for start, end in runs:
        segment = segments[start]
        clip = compiler.is_clip(segment)
        take = segment.get("take")
        locator = segment.get("filename") if clip else take.get("filename") if isinstance(take, dict) else None
        if not locator:
            missing.append({"segment": start + 1, "kind": "clip" if clip else "unrendered"})
            continue
        spec = segment if clip else compiler.take_spec({**segment, "hold": True}, start)
        window = whole_preview._window(spec, start)
        if clip:
            window["sound"] &= spec.get("has_audio") is not False
        else:
            window["sound"] &= take.get("sound") is not False
        name = window["filename"]
        media = lookup(name)
        try:
            if media[0] is None:
                raise FileNotFoundError(name)
            stamp = whole_preview._stamp(media[0])
        except FileNotFoundError:
            missing.append({"segment": start + 1, "kind": "clip" if clip else "take"})
            continue
        linked = previous_end == start and segment.get("continue") is True
        raw_donor = segment.get("continue_from")
        raw_donor = raw_donor - 1 if type(raw_donor) is int else start - 1
        adjacent = linked and bool(rows) and rows[-1]["segment"] - 1 <= raw_donor < start
        recorded = _saved_card(segment)
        raw_lock = segment.get("level_lock")
        lock = "on" if raw_lock is True or raw_lock == "on" else (
            "off" if raw_lock is False or raw_lock == "off" else "auto")
        native, tone = _provenance(rows[-1], media[0], window) if adjacent and not clip else (False, False)
        boundary = {
            "mode": "continuous" if adjacent else "cut",
            "source_segment": rows[-1]["segment"] if adjacent else None,
            "blend_frames": segment.get("feather"),
            "native_exact": native,
            "tone_applied": tone,
            "protected_start": any(_has_frame(row, "first_frame") or row.get("feather_pin") is True for row in (segment, recorded)),
            "protected_previous_end": any(_has_frame(row, "last_frame")
                                          for row in (previous_segment, _saved_card(previous_segment))),
            "level_lock_mode": lock,
        }
        rows.append({"segment": start + 1, "spec": spec, "window": window, "clip": clip,
                     "path": media[0], "stamp": stamp, "media": media, "mix": [],
                     "boundary": boundary})
        previous_end = end
        previous_segment = segments[end - 1]
    rules = compiler.rules_of(piece)
    return piece, rows, missing, rules, lookup


def _has_frame(segment, role):
    return any(isinstance(asset, dict) and asset.get("role") == role
               for asset in (segment or {}).get("assets", []))


def _saved_card(segment):
    take = (segment or {}).get("take")
    saved = take.get("settings") if isinstance(take, dict) else None
    card = saved.get("card") if isinstance(saved, dict) else None
    return card if isinstance(card, dict) else {}


def _provenance(previous, path, window):
    """Verify a native pin at both adopted edit points from the saved file tags."""
    current = whole_preview._read_candidate(path) or {}
    proof = current.get("seam_provenance") or {}
    tone = proof.get("join_match") == "applied"
    native = proof.get("native")
    left = previous["window"]
    if not native or previous["clip"] or left.get("crop") or window.get("crop") or window["start"] != 0:
        return False, tone
    parent = whole_preview._read_candidate(previous["path"]) or {}
    fps = parent.get("fps", 0)
    compatible = (current.get("take_part") and parent.get("take_part") == native["parent_part"]
                  and current.get("take_part") != parent.get("take_part")
                  and all(current.get(key) == parent.get(key) for key in ("fps", "width", "height")))
    # Keep the donor's delivered tail and the receiver's first frame. Trims
    # at the remote edges of the two takes leave the seam's identity intact.
    if not compatible or fps <= 0 or parent.get("frames", 0) < native["overlap_frames"]:
        return False, tone
    return math.isclose((left["start"] + left["duration"]) * fps, parent["frames"],
                        rel_tol=0, abs_tol=.01), tone


def _digest(path, stamp):
    digest = file_identity.digest_for_file(path)
    if whole_preview._stamp(path) != stamp:
        raise whole_preview.SourceChangedError("preview_sources_changed")
    return digest


def bind(data, indices, *, project_reference=None):
    if not isinstance(indices, list) or not 1 <= len(indices) <= 2 or any(
            type(number) is not int or number < 1 for number in indices):
        raise whole_preview.PreviewError("invalid_preview_segment")
    _, rows, _, _, _ = selection(data, project_reference=project_reference)
    selected = {row["segment"]: row for row in rows}
    if any(number not in selected for number in indices):
        raise whole_preview.PreviewError("unreadable_preview_clip")
    return {"digests": {str(number): _digest(selected[number]["path"], selected[number]["stamp"]) for number in indices}}


def _loop(piece, rows, missing):
    if missing or not rows:
        return None
    segments = compiler.timeline_segments(piece)
    target = segments[rows[-1]["segment"] - 1]
    pin = target.get("seam_pin")
    if not isinstance(pin, dict) or pin.get("mode") != "loop":
        return None
    take = target.get("take")
    lineage = take.get("pin_lineage") if isinstance(take, dict) else None
    window = rows[-1]["window"]
    if (not isinstance(lineage, dict) or lineage.get("mode") != "loop"
            or lineage.get("card_id") != target.get("card_id")
            or window["start"] != 0 or window["duration"] != take.get("duration_s") or window.get("crop")):
        return "changed"
    try:
        one = {**piece, "segments": [{k: v for k, v in row.items() if k != "seam_pin"}
                                     if row is not target else row for row in segments]}
        plan = compiler.seam_pin_plans(one)[len(segments) - 1]
        by_segment = {row["segment"]: row for row in rows}
        for key in ("left", "right"):
            expected = plan[key]
            actual = lineage[key]
            row = by_segment[expected["index"] + 1]
            confirmed = actual["clip"]
            if (expected["card_id"] != actual["card_id"] or expected["frames"] != actual["frames"]
                    or expected["audio"] != actual["audio"]
                    or any(expected["clip"].get(k) != confirmed.get(k) for k in ("filename", "start", "duration", "crop"))
                    or expected["clip"].get("pin_sha256") not in (None, confirmed.get("pin_sha256"))
                    or confirmed.get("pin_sha256") != _digest(row["path"], row["stamp"])):
                return "changed"
    except (AttributeError, KeyError, TypeError, ValueError, OSError, whole_preview.SourceChangedError):
        return "changed"
    return "ready"


def _loop_start(piece, rows, loop):
    if loop == "ready":
        pin = compiler.timeline_segments(piece)[-1]["seam_pin"]
        if pin.get("loop_target") == "previous":
            return len(rows) - 2
    return 0


def playlist(data, *, project_reference=None):
    piece, rows, missing, _, _ = selection(data, project_reference=project_reference)
    clips = [{"segment": row["segment"], "filename": row["window"]["filename"],
              "start": row["window"]["start"], "duration": row["window"]["duration"],
              "sound": row["window"]["sound"], "crop": row["window"].get("crop")}
             for row in rows]
    loop = _loop(piece, rows, missing)
    start = _loop_start(piece, rows, loop)
    return {"clips": clips, "missing": missing, "loop": loop, **({"loop_start": start} if start else {})}


def _assembled_file(path, digest, frames, fps, width, height):
    if not os.path.isfile(path):
        return False
    existing = whole_preview._read_candidate(path) or {}
    return (existing.get("assembly") == digest and existing.get("frames") == frames
            and existing.get("fps") == float(fps)
            and existing.get("width") == width and existing.get("height") == height)


def process(data, operation, *, project_reference=None, segment=None, should_cancel=None,
            cache_owner=None, repeat_count=1):
    from . import adopted_media

    repeat_count = validate_repeat_count(operation, repeat_count)
    piece, rows, missing, rules, lookup = selection(data, project_reference=project_reference)
    first_source = rows[0] if rows else None
    if operation == "inspect" and segment is not None:
        at = next((i for i, row in enumerate(rows) if row["segment"] == segment), 0)
        rows = rows[at - 1:at + 1] if at else []
        missing = []
    if operation == "assemble":
        unavailable = missing if repeat_count > 1 else [entry for entry in missing if entry["kind"] != "unrendered"]
        if unavailable:
            raise whole_preview.MissingFiles(unavailable)
    if len(rows) < (2 if operation == "inspect" else 1):
        raise whole_preview.PreviewError("not_enough_preview_clips")
    if operation == "assemble" and piece.get("sound"):
        skipped = {entry["segment"] for entry in missing}
        if absent := whole_preview._mixes(piece, rows, rules, lookup, skipped=skipped):
            raise whole_preview.MissingFiles(absent)
        # A generated take already contains the lane from its own sampling run.
        # Reapplying those cues would double both the waveform and its level.
        for row in rows:
            if not row["clip"]:
                row["mix"].clear()
    fps = rules.fps
    first = first_source["window"]
    width, height = first.get("source_width"), first.get("source_height")
    if piece.get("aspect_source") == "pill":
        width, height = compiler.output_canvas(piece, compiler._pill_canvas(piece))
    if not width or not height:
        dimensions = whole_preview._read_candidate(first_source["path"]) or {}
        width, height = dimensions.get("width"), dimensions.get("height")
        if width and height:
            import av

            from . import crop, media

            with av.open(first_source["path"], mode="r") as source:
                if media.stream_rotation(source, source.streams.video[0]) % 180:
                    width, height = height, width
            if first.get("crop"):
                width, height = crop.size((width, height), crop.parse(first["crop"]))
    if not width or not height:
        raise whole_preview.PreviewError("unreadable_preview_clip")
    width, height = max(2, int(width) // 2 * 2), max(2, int(height) // 2 * 2)
    sources = [(row["path"], row["stamp"]) for row in rows]
    sources.extend((media[0], stamp) for row in rows for _, media, stamp in row["mix"])
    versions = {path: file_identity.version_for_file(path) for path, _ in sources}

    def ready():
        if should_cancel is not None and should_cancel():
            raise adopted_media.MediaAssemblyCancelled()
        try:
            changed = any(whole_preview._stamp(path) != stamp
                          or file_identity.version_for_file(path) != versions[path]
                          for path, stamp in sources)
        except FileNotFoundError:
            changed = True
        if changed:
            raise whole_preview.SourceChangedError("preview_sources_changed")

    if operation == "inspect":
        report = adopted_media.inspect_seams(rows, fps=fps, width=width, height=height, should_cancel=should_cancel)
        ready()
        return {"seams": report}

    version = 2
    identity = [{key: row[key] for key in ("segment", "path", "window", "stamp", "mix", "boundary")} for row in rows]
    loop = _loop(piece, rows, missing)
    start = _loop_start(piece, rows, loop)
    if start:
        identity.append({"loop_start": start})
    body = json.dumps([version, float(fps), width, height, identity, versions, loop], sort_keys=True, ensure_ascii=False,
                      separators=(",", ":")).encode("utf-8")
    cycle_digest = hashlib.sha256(body).hexdigest()
    digest = (cycle_digest if repeat_count == 1 else hashlib.sha256(
        f"repeat:{repeat_count}:{cycle_digest}".encode("ascii")).hexdigest())
    commit = adopted_cache.LOCK if cache_owner is not None else _commit

    def destination(key):
        if cache_owner is not None:
            return adopted_cache.path(cache_owner, key), f"preview-cache:{key}"
        family = compiler.piece_family(piece)
        shelf = outputs.project_video(outputs.default_video(family, "Assembled"), family, piece.get("project_id")).rsplit("/", 1)[0]
        relative = f"{shelf}/assembled/Timeline_{key[:20]}.mp4"
        return outputs.managed_folder(relative), relative + outputs.MANAGED_SUFFIX

    path, filename = destination(digest)
    cycle_frames = sum(round(row["window"]["duration"] * fps) for row in rows)
    tail_frames = sum(round(row["window"]["duration"] * fps) for row in rows[start:])
    frames = cycle_frames + tail_frames * (repeat_count - 1)
    report = {"filename": filename, "loop": loop}
    if repeat_count > 1:
        report["repeat_count"] = repeat_count

    def assemble_cycle(target):
        result = adopted_media.assemble(target, rows, fps=fps, width=width, height=height,
                                        level_lock=any(row["boundary"]["mode"] == "continuous"
                                                       and row["boundary"]["level_lock_mode"] != "off"
                                                       for row in rows),
                                        metadata={"mmc_adopted_assembly": cycle_digest},
                                        should_cancel=should_cancel)
        if result["frames"] != cycle_frames:
            raise adopted_media.MediaAssemblyError("preview_window_past_end")
        return result

    with commit:
        ready()
        if _assembled_file(path, digest, frames, fps, width, height):
            return {**report, "cached": True, "frames": frames, "fps": float(fps)}
    folder = os.path.dirname(path)
    os.makedirs(folder, exist_ok=True)
    handle, staged = tempfile.mkstemp(prefix=".assembly-", suffix=".mp4", dir=folder)
    os.close(handle)
    try:
        if repeat_count == 1:
            result = assemble_cycle(staged)
        elif start:
            tail = rows[start:]
            join = {**tail[0], "boundary": {**tail[0]["boundary"], "mode": "cut", "source_segment": None}}
            sequence = rows + [join, *tail[1:]] * (repeat_count - 1)
            result = adopted_media.assemble(staged, sequence, fps=fps, width=width, height=height,
                                            level_lock=any(row["boundary"]["mode"] == "continuous"
                                                           and row["boundary"]["level_lock_mode"] != "off"
                                                           for row in sequence),
                                            metadata={"mmc_adopted_assembly": digest}, should_cancel=should_cancel)
        else:
            saved_cycle, _ = destination(cycle_digest)
            with tempfile.TemporaryDirectory(prefix=".cycle-", dir=folder) as scratch:
                cycle = os.path.join(scratch, "cycle.mp4")
                with commit:
                    use_saved_cycle = _assembled_file(saved_cycle, cycle_digest, cycle_frames, fps, width, height)
                    if use_saved_cycle:
                        # Cache clearing or replacement must leave a reader's cycle intact.
                        shutil.copyfile(saved_cycle, cycle)
                if not use_saved_cycle:
                    assemble_cycle(cycle)
                result = adopted_media.repeat_cycle(
                    staged, cycle, frames=cycle_frames, fps=fps, width=width, height=height,
                    repeat_count=repeat_count, metadata={"mmc_adopted_assembly": digest},
                    should_cancel=should_cancel)
        if result["frames"] != frames:
            raise adopted_media.MediaAssemblyError("preview_window_past_end")
        with commit:
            ready()
            os.replace(staged, path)
        return {**report, **result}
    finally:
        if os.path.exists(staged):
            os.unlink(staged)
