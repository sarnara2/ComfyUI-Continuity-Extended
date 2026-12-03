"""Read exact adopted-take producer snapshots without creating or decoding media."""

import copy
import json
import os

import folder_paths

from . import assets, outputs, whole_preview


def _producer_metadata(path, header):
    node_id = header.get("node")
    if node_id is None or not isinstance(header.get("data"), dict):
        return None
    metadata = assets.read_embedded(path)
    prompt = metadata.get("prompt")
    producer = whole_preview._producer(prompt, {"continuity_producer": {"node": node_id, "index": 0}})
    if producer is None or producer["data"] != header["data"] or producer["seed"] != header.get("seed"):
        return None
    return {"prompt": {node_id: copy.deepcopy(prompt[node_id])}, "workflow": metadata.get("workflow")}


def read(path):
    """Return exact producer candidates for the caller's card-and-stamp check.

    Standalone takes only carry a part UUID. A nearby saved whole must contain
    that exact UUID once and an unambiguous producer snapshot. Dates, names,
    dimensions, frame counts and durations never identify a producer here.
    """
    empty = {"prompt": None, "workflow": None}
    path = os.path.realpath(path)
    roots = [folder_paths.get_input_directory(), folder_paths.get_temp_directory(), *outputs.output_roots()]
    if not whole_preview._inside(path, roots) and not outputs.relative(path):
        return empty
    try:
        source_stamp = whole_preview._stamp(path)
        source = whole_preview._read_candidate(path) or {}
        direct = _producer_metadata(path, source)
        if direct is not None:
            return direct if whole_preview._stamp(path) == source_stamp else empty
        part = source.get("take_part")
        if not part:
            return empty
        folders = whole_preview._candidate_folders([{"path": path}])
        paths = whole_preview._candidate_files(folders)
        snapshots = [(candidate, whole_preview._stamp(candidate)) for candidate in paths]
        matches = {}
        for candidate, _ in snapshots:
            header = whole_preview._read_candidate(candidate) or {}
            parts = header.get("whole_parts")
            if not isinstance(parts, list) or sum(isinstance(row, dict) and row.get("part") == part for row in parts) != 1:
                continue
            try:
                metadata = _producer_metadata(candidate, header)
            except (OSError, ValueError):
                continue
            if metadata is not None:
                key = json.dumps(metadata["prompt"], sort_keys=True, ensure_ascii=False)
                matches.setdefault(key, metadata)
        # Even an earlier match may have been renamed or changed while later
        # candidates were read. Validate the complete snapshot before returning.
        if (whole_preview._stamp(path) != source_stamp or paths != whole_preview._candidate_files(folders)
                or any(whole_preview._stamp(candidate) != stamp for candidate, stamp in snapshots)):
            return empty
        if len(matches) == 1:
            return next(iter(matches.values()))
        return {**empty, "candidates": list(matches.values())} if matches else empty
    except (OSError, ValueError):
        return empty
