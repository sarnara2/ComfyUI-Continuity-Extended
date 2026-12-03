"""Find existing saved whole renders. This module never creates media.

The frontend compares legacy input signatures against the embedded producer
snapshot. Frame counts, dates and directory order only filter candidates;
they never identify a render on their own.
"""

import asyncio
from collections import OrderedDict
import copy
from functools import cache
import json
import math
import os
import re
import threading

import folder_paths

from . import compile as compiler, outputs
from .families import registry

PRODUCERS = {"MiniMaxH3Creator": "creator_data", "MiniMaxH3Timeline": "timeline_data"}
MAX_HEADER_CACHE = 128
_headers = OrderedDict()
_headers_lock = threading.Lock()


class PreviewError(ValueError):
    """The adopted selection is not a valid local-media selection."""


class MissingFiles(PreviewError):
    def __init__(self, missing):
        self.missing = missing
        super().__init__("missing_files")


class SourceChangedError(RuntimeError):
    """An adopted source changed while the saved renders were being read."""


def _blob(data):
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except (TypeError, ValueError) as exc:
            raise PreviewError("data must contain a timeline object") from exc
    if not isinstance(data, dict):
        raise PreviewError("data must contain a timeline object")
    return compiler.as_piece(copy.deepcopy(data))


def selected_takes(data, *, include_clips=False, on_invalid=None):
    """Existing generated takes in timeline order, independent of render locks."""
    data = _blob(data)
    segments = compiler.timeline_segments(data)
    selected = []
    for start, _ in compiler.timeline_runs(data, segments):
        head = segments[start]
        take = head.get("take")
        if compiler.is_clip(head):
            if include_clips and str(head.get("filename") or "").strip():
                selected.append({"segment": start + 1, "spec": head, "clip": True})
            continue
        if not isinstance(take, dict) or not str(take.get("filename") or "").strip():
            continue
        # Rendering requires a held card; previewing an existing take does not.
        try:
            spec = compiler.take_spec({**head, "hold": True}, start)
            spec["sound"] = spec["sound"] and take.get("sound") is not False
            _window(spec, start)
        except (ValueError, TypeError) as exc:
            if on_invalid is None:
                raise
            on_invalid(start + 1, exc)
            continue
        selected.append({"segment": start + 1, "spec": spec})
    return selected


def _window(spec, index):
    window = compiler.clip_spec(spec, index)
    if not all(math.isfinite(window[key]) for key in ("start", "duration")):
        raise PreviewError("a preview's trim and duration must be finite")
    return window


def _inside(path, roots):
    path = os.path.normcase(os.path.realpath(path))
    for root in roots:
        root = os.path.normcase(os.path.realpath(root))
        try:
            if os.path.commonpath((root, path)) == root:
                return True
        except ValueError:
            pass
    return False


def _resolve(filename):
    name = str(filename).strip()
    if not name or "\0" in name or name.replace("\\", "/").startswith("//") \
            or re.match(r"^[A-Za-z][A-Za-z0-9+.-]*://", name):
        raise PreviewError("an adopted take must name local ComfyUI media")
    from . import legacy_media
    migrated = legacy_media.resolve(name)
    if migrated is not None:
        return migrated
    if name.endswith((outputs.MANAGED_SUFFIX, outputs.LEGACY_SUFFIX)):
        if outputs.valid_relative(name.rsplit(" [", 1)[0]) is None:
            raise PreviewError("an adopted take must stay inside its output folder")
        path = outputs.locator(name)
        if path is None:
            raise FileNotFoundError(name)
        return path
    roots = [folder_paths.get_input_directory(), folder_paths.get_output_directory(),
             folder_paths.get_temp_directory()]
    path = os.path.realpath(folder_paths.get_annotated_filepath(name))
    if path.replace("\\", "/").startswith("//") or not _inside(path, roots):
        raise PreviewError("an adopted take must stay inside ComfyUI input, output or temp")
    if not os.path.isfile(path):
        raise FileNotFoundError(name)
    return path


def _resolver(project_reference):
    """Give this read a consistent view of a locator without guessing from its name."""
    @cache
    def lookup(value):
        name = value.strip()
        if name.startswith("project-ref:"):
            from . import projects

            try:
                resolve = project_reference or (lambda locator: projects.runtime_store(migrate=False).resolve_reference(locator))
                path = os.fspath(resolve(name))
                return path, projects._reference(name)[1]
            except projects.ProjectError as exc:
                if exc.status == 404:
                    return None, None
                raise PreviewError(str(exc)) from exc
        try:
            path = _resolve(name)
            from . import project_video_migration

            return path, project_video_migration.content_key(name, path)
        except FileNotFoundError:
            return None, None

    return lookup


def _reference(lookup, name):
    if not isinstance(name, str):
        return None
    try:
        path, digest = lookup(name)
    except (OSError, PreviewError):
        return None
    # A project reference has already been checked against its content hash.
    # Copies of a saved version can carry the same bytes at a new project path.
    return (path, digest) if path is not None else None


def _same_reference(a, b):
    return bool(a and b and (os.path.normcase(a[0]) == os.path.normcase(b[0])
                            or a[1] is not None and a[1] == b[1]))


def _stamp(path):
    stat = os.stat(path)
    return int(stat.st_mtime_ns), int(stat.st_size)


def _header_stamp(path):
    stat = os.stat(path)
    change = getattr(stat, "st_changetime_ns", stat.st_ctime_ns)
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, change


def _candidate_folders(sources):
    roots = outputs.output_roots()
    folders = set()
    for source in sources:
        place = outputs.relative(source["path"])
        if place is None:
            continue
        if place[1] and place[0].startswith(outputs.project_video_outputs.PREFIX):
            path = os.path.dirname(source["path"])
            if os.path.basename(path) == "video_takes":
                path = os.path.join(os.path.dirname(path), "video_renders")
            folders.add(os.path.normpath(path))
            continue
        parent = os.path.dirname(place[0])
        leaf = os.path.basename(parent).lower()
        if leaf == "takes":
            parent = os.path.dirname(parent)
        elif leaf == "video_takes":
            parent = os.path.join(os.path.dirname(parent), "video_renders")
        home = roots[0] if place[1] else roots[1]
        for root in roots:
            folder = os.path.join(root, parent) if parent else root
            if _inside(folder, [root]) and (root == home or os.path.isdir(folder)):
                folders.add(os.path.normpath(folder))
    return sorted(folders)


def _prefix_folders(data, configured):
    default = registry.default_prefixes()["video"][compiler.piece_family(data)]
    parents = set()
    for prefix in (default, configured, data.get("output_prefix")):
        if prefix:
            try:
                name = outputs.clean(prefix, default).rpartition("/")[0]
            except outputs.PrefixError:
                continue
            parents.add(name)
    folders = {os.path.normpath(folder) for root in outputs.output_roots() for parent in parents
               if _inside(folder := os.path.join(root, parent), [root]) and os.path.isdir(folder)}
    if data.get("project_id") and compiler.piece_family(data) == "h3":
        try:
            prefix = outputs.project_video(default, "h3", data["project_id"])
            root, local = outputs.project_video_outputs.rooted(prefix)
            folder = os.path.dirname(outputs.storage._safe(root, local))
            if os.path.isdir(folder):
                folders.add(folder)
        except (ValueError, OSError):
            pass
    return folders


def _candidate_files(folders):
    found = set()
    for folder in folders:
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    if not entry.name.lower().endswith(".mp4"):
                        continue
                    if entry.is_file(follow_symlinks=False) and outputs.relative(entry.path) is not None:
                        found.add(os.path.realpath(entry.path))
        except OSError:
            continue
    return sorted(found)


def _json(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (TypeError, ValueError):
            return None
    return value


def _producer(prompt, metadata):
    """One unambiguous known video producer, never a guessed nearby node."""
    if not isinstance(prompt, dict):
        return None
    producer = _json(metadata.get("continuity_producer"))
    if "continuity_producer" in metadata:
        if not isinstance(producer, dict):
            return None
        index = producer.get("index", 0)
        if isinstance(index, bool) or not isinstance(index, int) or index != 0:
            return None
        node_id = str(producer.get("node", ""))
        node = prompt.get(node_id)
    else:
        known = [(str(key), node) for key, node in prompt.items()
                 if isinstance(node, dict) and node.get("class_type") in PRODUCERS]
        if len(known) != 1:
            return None
        node_id, node = known[0]
    if not isinstance(node, dict) or node.get("class_type") not in PRODUCERS:
        return None
    inputs = node.get("inputs")
    if not isinstance(inputs, dict):
        return None
    data = _json(inputs.get(PRODUCERS[node["class_type"]]))
    if not isinstance(data, dict):
        return None
    seed = inputs.get("seed")
    if isinstance(seed, bool) or not isinstance(seed, (int, float)) or not math.isfinite(seed):
        seed = None
    return {"data": data, "seed": seed, "node": node_id}


def _read_candidate(path):
    """Read only container headers and existing metadata; never decode frames."""
    try:
        stamp = _header_stamp(path)
    except OSError:
        return None
    key = (path, *stamp)
    with _headers_lock:
        if key in _headers:
            _headers.move_to_end(key)
            return copy.deepcopy(_headers[key])
    result = None
    try:
        import av
        from . import card_take_metadata

        with av.open(path, mode="r") as container:
            video = next(iter(container.streams.video), None)
            if video is not None:
                producer = _producer(_json(container.metadata.get("prompt")), container.metadata)
                rate = video.average_rate
                fps = float(rate) if rate else 0.0
                if math.isfinite(fps) and fps > 0:
                    result = {**(producer or {"data": None, "seed": None, "node": None}),
                              "frames": int(video.frames or 0), "fps": fps,
                              "width": int(video.width), "height": int(video.height),
                              "has_audio": bool(container.streams.audio)}
                    if identity := card_take_metadata.read(container.metadata):
                        result["card_take"] = identity
                    if details := card_take_metadata.read_details(container.metadata):
                        result["take_details"] = details
                    parts = _json(container.metadata.get("mmc_whole_parts"))
                    if isinstance(parts, dict) and parts.get("version") == 1 and isinstance(parts.get("parts"), list):
                        result["whole_parts"] = parts["parts"]
                    part = container.metadata.get("mmc_take_part")
                    if isinstance(part, str) and re.fullmatch(r"[0-9a-f]{32}", part):
                        result["take_part"] = part
                    proof = _json(container.metadata.get("mmc_seam_provenance"))
                    if result.get("take_part") and isinstance(proof, dict) and proof.get("version") == 1:
                        clean = {"join_match": "applied"} if proof.get("join_match") == "applied" else {}
                        native = proof.get("native")
                        if isinstance(native, dict) and isinstance(native.get("parent_part"), str) \
                                and re.fullmatch(r"[0-9a-f]{32}", native["parent_part"]) \
                                and type(native.get("overlap_frames")) is int \
                                and 1 < native["overlap_frames"] <= 73:
                            clean["native"] = native
                        if clean:
                            result["seam_provenance"] = clean
                    assembly = container.metadata.get("mmc_adopted_assembly")
                    if isinstance(assembly, str) and re.fullmatch(r"[0-9a-f]{64}", assembly):
                        result["assembly"] = assembly
        if _header_stamp(path) != stamp:
            return None
    except Exception:  # An incomplete/unrelated saved file is not a candidate.
        return None
    with _headers_lock:
        _headers[key] = copy.deepcopy(result)
        _headers.move_to_end(key)
        while len(_headers) > MAX_HEADER_CACHE:
            _headers.popitem(last=False)
    return result


def _rendered_parts(data):
    try:
        data = _blob(data)
        segments = compiler.timeline_segments(data)
        return sum(not compiler.is_held(segments[start]) or compiler.is_kept(segments[start])
                   for start, _ in compiler.timeline_runs(data, segments))
    except (ValueError, TypeError, KeyError, AttributeError):
        return None


def _verify_sources(sources):
    for source in sources:
        try:
            if _stamp(source["path"]) == source["stamp"]:
                continue
        except OSError:
            pass
        raise SourceChangedError("an adopted take changed while looking for its saved whole render")


def _seconds_equal(a, b):
    return type(a) in (int, float) and type(b) in (int, float) and math.isclose(a, b, abs_tol=1e-6, rel_tol=0)


def _matches_name(lookup, name, current):
    if not current:
        return False
    if isinstance(name, str) and current[1] is not None and name.startswith("project-ref:"):
        from . import projects

        try:
            # The embedded locator records the hash. A new project copy may
            # own the same bytes even after the original project was removed.
            return projects._reference(name)[1] == current[1]
        except projects.ProjectError:
            return False
    return _same_reference(_reference(lookup, name), current)


def _unchanged_take(source, header):
    window = source["window"]
    return (not source.get("clip") and _seconds_equal(window["start"], 0)
            and _seconds_equal(window["duration"], source["spec"]["duration_s"])
            and not window.get("crop") and window["sound"] == header.get("has_audio"))


def _mix_matches(recorded, current, whole_stamp, lookup):
    if not isinstance(recorded, list) or len(recorded) != len(current):
        return False
    return all(isinstance(saved, dict) and media_stamp[0] <= whole_stamp[0]
               and _matches_name(lookup, saved.get("filename"), media)
               and all(saved.get(key) == cue[key] for key in ("at", "frames", "in_s", "seconds"))
               for saved, (cue, media, media_stamp) in zip(recorded, current))


def _part_matches(part, source, whole_stamp, lookup):
    if not isinstance(part, dict):
        return False
    window = source["window"]
    if "part" in part and not source.get("clip"):
        header = _read_candidate(source["path"]) or {}
        return bool(header.get("take_part") == part["part"] and header.get("take_part")
                    and _unchanged_take(source, header))
    return ("file" in part and _matches_name(lookup, part["file"], source["media"])
            and source["stamp"][0] <= whole_stamp[0]
            and _seconds_equal(part.get("start"), window["start"])
            and _seconds_equal(part.get("duration"), window["duration"])
            and part.get("crop") == window.get("crop") and part.get("sound") == window["sound"]
            and _mix_matches(part.get("mix", []), source["mix"], whole_stamp, lookup))


def _mixes(data, sources, rules, lookup, *, skipped=()):
    fps = rules.fps
    segments = compiler.timeline_segments(data)
    runs = compiler.timeline_runs(data, segments)
    authored = compiler.timeline_windows(data, segments, runs)
    # A preview can omit an empty pass, while the soundtrack remains placed
    # against the authored timeline. Leave the gap on the cue lookup clock.
    gap_frames = {start + 1: max(0, window.frames)
                  for (start, _), window in zip(runs, authored) if start + 1 in skipped}
    windows, at, previous = [], 0, 0
    for source in sources:
        number = source["segment"]
        at += sum(gap_frames.get(card, 0) for card in range(previous + 1, number))
        frames = round(source["window"]["duration"] * fps)
        windows.append(compiler.Window(at, frames, at, frames, True))
        at += frames
        previous = number
    lane = compiler.sound.parse(data.get("sound"), rules, max(at, sum(window.frames for window in authored)))
    missing = []
    for source, window in zip(sources, windows):
        for cue in compiler._block_dicts(compiler.sound.for_window(lane, window, rules), rules):
            media = lookup(cue["filename"])
            if media[0] is not None:
                source["mix"].append((cue, media, _stamp(media[0])))
            elif source.get("clip"):
                missing.append({"segment": source["segment"], "filename": cue["filename"], "kind": "mix"})
            else:
                # The mix is already in a generated part. A missing new cue
                # only prevents claiming a saved file splice applies the mix.
                source["mix"].append((cue, None, (0, 0)))
    return missing


def _history_takes(record, sources, whole_stamp, lookup):
    """A generated take may be written after the whole, within the same job."""
    if not record:
        return None
    named = {_reference_key(source["media"]): source["spec"]["filename"] for source in sources}
    reported = {segment: named[ref] for segment, name in record["takes"].items()
                if (ref := _reference_key(_reference(lookup, name))) in named}
    finished = record.get("finished_ms")
    finished_ns = finished * 1_000_000 + 999_999 if finished is not None else None
    if finished_ns is not None and whole_stamp[0] > finished_ns:
        return None
    names = set(reported.values())
    for source in sources:
        if source["stamp"][0] <= whole_stamp[0]:
            continue
        if (finished_ns is None or source["stamp"][0] > finished_ns
                or source["spec"]["filename"] not in names):
            return None
    return reported or None


def _legacy_aliases(data, sources, lookup):
    if not isinstance(data, dict):
        return []
    by_key = {_reference_key(source["media"]): source["spec"]["filename"] for source in sources}
    aliases = {}
    try:
        for card in compiler.timeline_segments(_blob(data)):
            take = card.get("take")
            name = take.get("filename") if isinstance(take, dict) else None
            if (ref := _reference_key(_reference(lookup, name))) in by_key and name != by_key[ref]:
                aliases[name] = by_key[ref]
    except (TypeError, ValueError, AttributeError):
        return []
    return list(aliases.items())


def _reference_key(media):
    return (media[1] or os.path.normcase(media[0])) if media else None


def discover(data, history=None, *, output_prefix=None, project_reference=None):
    """Return plausible existing files for the frontend's strict legacy matcher."""
    data = _blob(data)
    selected = selected_takes(data, include_clips=True)
    result = {"filename": None, "segments": [row["segment"] for row in selected],
              "candidates": [], "missing": []}
    if not selected:
        return result
    lookup = _resolver(project_reference)
    sources, missing = [], []
    for row in selected:
        window = _window(row["spec"], row["segment"] - 1)
        filename = window["filename"]
        try:
            media = lookup(filename)
            path = media[0]
            if path is None:
                raise FileNotFoundError(filename)
            stamp = _stamp(path)
        except FileNotFoundError:
            missing.append({"segment": row["segment"], "filename": filename,
                            **({"kind": "clip"} if row.get("clip") else {})})
            continue
        sources.append({**row, "path": path, "media": media, "stamp": stamp, "window": window, "mix": []})
    if missing:
        raise MissingFiles(missing)

    rules = compiler.rules_of(data)
    if data.get("sound") and (missing := _mixes(data, sources, rules, lookup)):
        raise MissingFiles(missing)
    fps = float(rules.fps) if rules else 24.0
    newest_source = max(source["stamp"][0] for source in sources)
    source_folders = set(_candidate_folders(sources))
    source_folders_key = {os.path.normcase(folder) for folder in source_folders}
    folders = sorted(source_folders | _prefix_folders(data, output_prefix))
    paths = set(_candidate_files(folders))
    by_path, conflicts = {}, set()
    for name, record in (history or {}).items():
        ref = _reference(lookup, name)
        if ref is None or outputs.relative(path := ref[0]) is None:
            continue
        paths.add(path)
        path_key = os.path.normcase(path)
        if path_key in by_path and by_path[path_key] != record:
            conflicts.add(path_key)
        by_path[path_key] = record
    best_score, different, found_saved = 0, [], False
    for path in sorted(paths):
        place = outputs.relative(path)
        if place is None:
            continue
        relative, managed = place
        if not managed:
            served = outputs.locate(relative)
            if served is not None and os.path.normcase(served) != os.path.normcase(path):
                continue
        elif not relative.startswith(outputs.project_video_outputs.PREFIX):
            # A migration bridge still listed in the old server's shared gallery
            # must not turn its single physical movie into two matching renders.
            from . import project_video_migration

            evidence = project_video_migration.record(relative)
            if evidence and project_video_migration.historical(relative, evidence=evidence):
                continue
        if any(part.lower() in {"takes", "video_takes"} for part in relative.split("/")[:-1]):
            continue
        try:
            stamp = _stamp(path)
        except OSError:
            continue
        candidate = _read_candidate(path)
        if candidate is None:
            continue
        producer = candidate.get("data")
        if isinstance(producer, dict) and producer.get("selected_render") is True:
            continue
        filename = relative + (outputs.MANAGED_SUFFIX if managed else outputs.LEGACY_SUFFIX)
        recorded = candidate.pop("whole_parts", None)
        candidate.pop("take_part", None)
        found_saved |= recorded is not None or isinstance(candidate.get("data"), dict)
        proven = False
        if recorded is not None and len(recorded) == len(sources):
            mismatches = [source["segment"] for part, source in zip(recorded, sources)
                          if not _part_matches(part, source, stamp, lookup)]
            proven = not mismatches
            score = len(sources) - len(mismatches)
            if mismatches and score > best_score:
                best_score, different = score, mismatches
        path_key = os.path.normcase(path)
        reported = _history_takes(by_path.get(path_key) if path_key not in conflicts else None,
                                   sources, stamp, lookup)
        if (recorded is not None and not proven) or (stamp[0] < newest_source and not (proven or reported)):
            continue
        direct = (len(sources) == 1 and not sources[0].get("clip")
                  and path_key == os.path.normcase(sources[0]["path"]))
        if not (direct or proven or reported) and os.path.normcase(os.path.dirname(path)) not in source_folders_key:
            continue
        if not (direct or proven) and _rendered_parts(candidate["data"]) != len(selected):
            continue
        rate = candidate.get("fps") or fps
        expected_frames = sum(int(round(source["window"]["duration"] * rate)) for source in sources)
        if candidate["frames"] > 0 and candidate["frames"] != expected_frames:
            continue
        try:
            if _stamp(path) != stamp:
                continue
        except OSError:
            continue
        if proven:
            candidate["recorded_match"] = True
        if direct and _unchanged_take(sources[0], candidate):
            candidate["direct_match"] = True
        if reported:
            candidate["reported_takes"] = reported
        if not proven and (aliases := _legacy_aliases(candidate.get("data"), sources, lookup)):
            candidate["source_aliases"] = aliases
        result["candidates"].append({"filename": filename, **candidate})
    _verify_sources([*sources, *({"path": media[0], "stamp": stamp} for source in sources
                                for _, media, stamp in source["mix"] if media)])
    if different and not any(row.get("recorded_match") or row.get("direct_match") for row in result["candidates"]):
        result["diagnostic"] = {"status": "different_footage", "segments": different}
    elif not found_saved and not result["candidates"]:
        result["diagnostic"] = {"status": "unavailable"}
    return result


async def find_existing(data, history=None, *, output_prefix=None, project_reference=None):
    """Discover existing files on a worker; no frames are assembled or decoded."""
    return await asyncio.to_thread(discover, data, history, output_prefix=output_prefix,
                                   project_reference=project_reference)
