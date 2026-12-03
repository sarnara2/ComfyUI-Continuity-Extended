"""Publish a completed H3 Image character sheet and its derived PNG files."""

from itertools import accumulate
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory
import threading
import uuid

import numpy as np
from PIL import Image

from comfy_api.latest import io

from . import file_identity, outputs, storage
from . import sheet as builder_sheet
from .output_names import claim_numbered_stem, safe_output_title
from .sheet import SheetError, _export_copy
from .sheet_image import DEFAULT_LAYOUT, LAYOUTS, VIEW_LABELS


OUTPUT_NODE = "ContinuityH3ImageSheetSave"
_RUN_NAME = re.compile(r"continuity_h3image_sheet_[0-9a-f]{32}\Z")
_MANIFEST = ".continuity-h3image-sheet.json"
_STEM = re.compile(r"(.+)_(\d{3,})\Z")
_SHA256 = re.compile(r"[0-9a-f]{64}\Z")
_ROLES = {"sheet": "sheet.png", "faces": "faces.png", "composite": "comparison.png"}
_CLASSIC_VIEW_NAMES = ("front.png", "three-quarter.png", "profile.png", "back.png")
_SPLIT_WARNING = "The views could not be separated confidently. The complete sheet was saved."
_MISSING_WARNING = "Some saved sheet files are missing or have changed."
_PUBLISH_LOCK = threading.Lock()


def new_run_name():
    return f"continuity_h3image_sheet_{uuid.uuid4().hex}"


def _run_folder(name):
    if not isinstance(name, str) or not _RUN_NAME.fullmatch(name):
        raise SheetError("Select a valid H3 Image sheet run.")
    return f"{outputs.H3_SHEETS}/{name}"


def _index(root=None):
    parent = Path(outputs.directory() if root is None else root).parent
    return Path(storage._safe(os.fspath(parent), "machine/h3image-sheet-runs"))


def _index_file(root, name):
    _run_folder(name)
    return Path(storage._safe(os.fspath(_index(root)), f"{name}.json"))


def _pending(root, name):
    _run_folder(name)
    return Path(storage._safe(os.fspath(_index(root)), f".pending/{name}"))


def _flat_filename(stem, old_filename):
    return f"{stem}.png" if old_filename == _ROLES["sheet"] else f"{stem}_{old_filename}"


def _claim_stem(root, title):
    claims = Path(storage._safe(os.fspath(_index(root)), ".numbers"))
    shelf = Path(storage._safe(root, outputs.H3_SHEETS))
    previous = Path(storage._safe(root, outputs.PREVIOUS_H3_SHEETS))
    return claim_numbered_stem(shelf, claims, title, fallback="H3Sheet", file_suffix_pattern=r"(?:_[a-z0-9-]+)?\.png",
                               previous_shelves=[previous])


def _one_image(batch):
    if len(batch.shape) != 4 or batch.shape[0] != 1 or batch.shape[-1] not in (1, 3, 4):
        raise SheetError("A sheet stage must return exactly one image.")
    pixels = batch[0].detach().cpu().float().numpy()
    pixels = np.rint(np.clip(pixels, 0, 1) * 255).astype(np.uint8)
    if pixels.shape[-1] == 1:
        pixels = pixels[..., 0]
    image = Image.fromarray(pixels)
    if image.mode == "RGBA":
        background = Image.new("RGB", image.size, "white")
        background.paste(image, mask=image.getchannel("A"))
        return background
    return image.convert("RGB")


def _background_distance(image, start, stop, tolerance, background_edge=None):
    """Use the outside borders as row-by-row background colour samples."""
    width, height = image.size
    edge = max(1, min(12, width // 64))
    if background_edge is not None:
        origin = 0 if background_edge == "left" else width - edge
        expected = np.median(np.asarray(image.crop((origin, 0, origin + edge, height))), axis=1)[:, None, :]
    else:
        left = np.median(np.asarray(image.crop((0, 0, edge, height))), axis=1)
        right = np.median(np.asarray(image.crop((width - edge, 0, width, height))), axis=1)
        columns = np.arange(start, stop)[None, :, None] / max(width - 1, 1)
        expected = left[:, None, :] + (right - left)[:, None, :] * columns
    pixels = np.asarray(image.crop((start, 0, stop, height)))
    return np.any(np.abs(pixels - expected) > tolerance, axis=2)


def _layout_settings(layout, portrait_side):
    if not isinstance(layout, str) or layout not in LAYOUTS:
        raise SheetError("Choose a supported character sheet layout.")
    settings = LAYOUTS[layout]
    if settings.get("portrait_weight") and portrait_side not in ("left", "right"):
        raise SheetError("Choose a supported portrait position.")
    return settings


def _with_portrait_slot(views, portrait, portrait_side):
    return (portrait, *views) if portrait_side == "left" else (*views, portrait)


def _view_entries(layout, settings, portrait_side):
    views = tuple(view for row in settings["view_rows"] for view in row)
    if settings.get("portrait_weight"):
        views = _with_portrait_slot(views, "portrait", portrait_side)
    names = _CLASSIC_VIEW_NAMES if layout == DEFAULT_LAYOUT else tuple(f"{view}.png" for view in views)
    return tuple({"filename": name, "view": view, "view_label": VIEW_LABELS[view]}
                 for name, view in zip(names, views))


def _split_strips(sheet, weights, *, background_edge=None):
    """Find vertical separator gaps before cutting a row into panels."""
    preview = sheet.copy()
    preview.thumbnail((1100, 640), Image.Resampling.LANCZOS)
    width, _ = preview.size
    total = sum(weights)
    if width < max(16, len(weights) * 4):
        return []
    foreground = _background_distance(preview, 0, width, 25, background_edge)
    blank = ~foreground.any(axis=0)
    edges = np.flatnonzero(np.diff(np.r_[False, blank, False]))
    spans = [(int(start), int(stop)) for start, stop in zip(edges[::2], edges[1::2])
             if stop - start >= 2]

    cuts = []
    for index, boundary in enumerate(accumulate(weights[:-1])):
        smaller_neighbor = min(weights[index], weights[index + 1])
        expected = width * boundary / total
        margin = min(width * 0.09, width * smaller_neighbor / total * 0.45)
        candidates = []
        for start, stop in spans:
            midpoint = (start + stop) / 2
            # When a wide preset has broad empty margins, keep the intended panel widths where possible.
            position = midpoint if background_edge is None else min(max(expected, start + 1), stop - 1)
            distance = abs(position - expected)
            if distance <= margin:
                candidates.append((distance, start - stop, position))
        if not candidates:
            return []
        _, _, position = min(candidates)
        cut = round(position * sheet.width / width)
        if (cuts and cut <= cuts[-1]) or _background_distance(sheet, cut - 1, cut + 1, 30, background_edge).any():
            return []
        cuts.append(cut)

    preview_cuts = [0, *(round(cut * width / sheet.width) for cut in cuts), width]
    if any(not foreground[:, start:stop].size or foreground[:, start:stop].mean() < 0.015
           for start, stop in zip(preview_cuts, preview_cuts[1:])):
        return []
    boundaries = [0, *cuts, sheet.width]
    return [sheet.crop((start, 0, stop, sheet.height)) for start, stop in zip(boundaries, boundaries[1:])]


def split_views(sheet, layout=DEFAULT_LAYOUT, portrait_side="left"):
    """Fail closed if any expected row or panel is ambiguous."""
    settings = _layout_settings(layout, portrait_side)
    view_rows = settings["view_rows"]
    if len(view_rows) == 1:
        weights = (1,) * len(view_rows[0])
        portrait_weight = settings.get("portrait_weight")
        if portrait_weight:
            weights = _with_portrait_slot(weights, portrait_weight, portrait_side)
            # The large portrait can touch its outside edge. Sample only from the body side.
            background_edge = "right" if portrait_side == "left" else "left"
            return _split_strips(sheet, weights, background_edge=background_edge)
        return _split_strips(sheet, weights)
    # The same separator checks apply along the other axis after swapping x/y.
    transposed = sheet.transpose(Image.Transpose.TRANSPOSE)
    rows = _split_strips(transposed, (1,) * len(view_rows))
    views = []
    for row, entries in zip(rows, view_rows):
        panels = _split_strips(row.transpose(Image.Transpose.TRANSPOSE), (1,) * len(entries))
        if not panels:
            return []
        views.extend(panels)
    return views


def _comparison(sheet, faces, source):
    if faces is not None:
        width = max(sheet.width, faces.width)
        stack = Image.new("RGB", (width, sheet.height + faces.height), "white")
        stack.paste(sheet, ((width - sheet.width) // 2, 0))
        stack.paste(faces, ((width - faces.width) // 2, sheet.height))
    else:
        stack = sheet
    if source is None:
        return stack
    scale = min(stack.width / source.width, stack.height / source.height)
    size = (max(1, round(source.width * scale)), max(1, round(source.height * scale)))
    photo = source.resize(size, Image.Resampling.LANCZOS)
    result = Image.new("RGB", (photo.width + 16 + stack.width, stack.height), "white")
    result.paste(photo, (0, (stack.height - photo.height) // 2))
    result.paste(stack, (photo.width + 16, 0))
    return result


def _descriptor(name, relative, row):
    role = row["role"]
    return {"filename": row["filename"], "subfolder": relative, "type": "output", "continuity_output": True,
            "kind": "image", "role": role, "width": row["width"], "height": row["height"], "run": name,
            **({key: row[key] for key in ("index", "view", "view_label")} if role == "view" else {})}


def _decoded_manifest(path, name, version):
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    if not isinstance(payload, dict) or payload.get("version") != version or payload.get("run") != name:
        raise SheetError("The H3 Image sheet manifest is invalid.")
    layout = payload.get("layout", DEFAULT_LAYOUT)
    portrait_side = payload.get("portrait_side", "left")
    view_entries = _view_entries(layout, _layout_settings(layout, portrait_side), portrait_side)
    rows = payload.get("files")
    stem = payload.get("stem")
    numbered = _STEM.fullmatch(stem) if isinstance(stem, str) else None
    if (not isinstance(rows, list) or not 1 <= len(rows) <= len(_ROLES) + len(view_entries)
            or (version == 2 and (not numbered or safe_output_title(numbered[1], "H3Sheet") != numbered[1]))):
        raise SheetError("The H3 Image sheet manifest is invalid.")
    filenames = set()
    for row in rows:
        if not isinstance(row, dict):
            raise SheetError("The H3 Image sheet manifest is invalid.")
        role, index = row.get("role"), row.get("index")
        if role == "view":
            entry = view_entries[index - 1] if type(index) is int and 1 <= index <= len(view_entries) else None
            original = entry["filename"] if entry else None
        else:
            original = _ROLES.get(role) if isinstance(role, str) else None
        filename = _flat_filename(stem, original) if original and version == 2 else original
        digest, old_version = row.get("sha256"), row.get("old_version")
        if (filename is None or filename != row.get("filename") or filename in filenames
                or (version == 2 and original != row.get("old_filename"))
                or any(type(row.get(key)) is not int or row[key] < 1 for key in ("width", "height"))
                or not isinstance(digest, str) or not _SHA256.fullmatch(digest)
                or (old_version is not None and (not isinstance(old_version, str) or not _SHA256.fullmatch(old_version)))):
            raise SheetError("The H3 Image sheet manifest is invalid.")
        filenames.add(filename)
        if role == "view":
            row.update(view=entry["view"], view_label=entry["view_label"])
    main = _flat_filename(stem, _ROLES["sheet"]) if version == 2 else _ROLES["sheet"]
    if main not in filenames:
        raise SheetError("The H3 Image sheet manifest is invalid.")
    return payload


def _check_png(path, digest):
    with path.open("rb") as handle:
        if handle.read(8) != b"\x89PNG\r\n\x1a\n":
            raise SheetError("That sheet file has changed.")
    if file_identity.digest_for_file(path, use_cache=False) != digest:
        raise SheetError("That sheet file has changed.")
    return path


def _file_at(root, relative, filename):
    return Path(storage._safe(root, f"{relative}/{filename}"))


def _existing_file(root, relative, filename):
    return Path(outputs.existing_character_sheet_path(root, f"{relative}/{filename}"))


def _verified_file(root, relative, row):
    return _check_png(_existing_file(root, relative, row["filename"]), row["sha256"])


def _copy_png(source, destination):
    with source.open("rb") as reader, destination.open("xb") as writer:
        shutil.copyfileobj(reader, writer)
        writer.flush()
        os.fsync(writer.fileno())


def _publish_png(source, destination):
    if os.name != "nt":
        os.link(source, destination)
        return
    # NTFS permits a hard link. Windows rename also refuses to replace an
    # existing file and covers volumes such as exFAT where hard links fail.
    try:
        os.link(source, destination)
    except FileExistsError:
        raise
    except OSError:
        temporary = source.with_name(f".publish-{uuid.uuid4().hex}")
        try:
            _copy_png(source, temporary)
            os.rename(temporary, destination)
        finally:
            temporary.unlink(missing_ok=True)


def _finalize_pending(root, name):
    index = _index_file(root, name)
    directory = _pending(root, name)
    manifest = _file_at(os.fspath(directory), ".", _MANIFEST)
    saved = _decoded_manifest(index, name, 2)
    job = _decoded_manifest(manifest, name, 2)
    if job is None:
        return saved
    if saved is not None and saved != job:
        raise SheetError("The H3 Image sheet manifest is invalid.")
    if saved is None:
        Path(storage._safe(root, outputs.H3_SHEETS)).mkdir(parents=True, exist_ok=True)
        for row in job["files"]:
            source = _check_png(_file_at(os.fspath(directory), ".", row["old_filename"]), row["sha256"])
            target = _file_at(root, outputs.H3_SHEETS, row["filename"])
            try:
                _publish_png(source, target)
            except FileExistsError:
                _check_png(target, row["sha256"])
        storage._write_json(os.fspath(index), job)
    # As long as the index is committed, intermediate sample copies can be
    # removed independently. A retry can clean up after a partial removal.
    for row in job["files"]:
        _file_at(os.fspath(directory), ".", row["old_filename"]).unlink(missing_ok=True)
    manifest.unlink()
    try:
        directory.rmdir()
    except OSError:
        pass  # Do not remove unknown files.
    return job


def _stage_manifest(root, name, temporary, layout, portrait_side, stem, files, warning):
    manifest = {"version": 2, "run": name, "stem": stem, "layout": layout, "files": files, "warning": warning}
    if LAYOUTS[layout].get("portrait_weight"):
        manifest["portrait_side"] = portrait_side
    storage._write_json(os.fspath(temporary / _MANIFEST), manifest)
    pending = _pending(root, name)
    pending.parent.mkdir(parents=True, exist_ok=True)
    os.rename(temporary, pending)
    return _finalize_pending(root, name)


def _describe(name, relative, files, warning):
    return {"files": [_descriptor(name, relative, row) for row in files],
            **({"warning": warning} if isinstance(warning, str) and warning else {})}


def publish(name, sheet, *, faces=None, source=None, save_views=False, layout=DEFAULT_LAYOUT,
            portrait_side="left", title=""):
    settings = _layout_settings(layout, portrait_side)
    view_entries = _view_entries(layout, settings, portrait_side)
    old_folder = _run_folder(name)
    root = outputs.directory()
    with _PUBLISH_LOCK:
        if (_finalize_pending(root, name) is not None
                or _existing_file(root, old_folder, _MANIFEST).exists()):
            raise SheetError("This H3 Image sheet run is already saved.")
        index = _index(root)
        index.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=index, prefix=".encode-") as tmp:
            temporary = Path(tmp)
            views = split_views(sheet, layout, portrait_side) if save_views else []
            entries = [("sheet", _ROLES["sheet"], sheet, {})]
            if faces is not None:
                entries.append(("faces", _ROLES["faces"], faces, {}))
            if faces is not None or source is not None:
                entries.append(("composite", _ROLES["composite"], _comparison(sheet, faces, source), {}))
            entries.extend(("view", entry["filename"], image,
                            {"index": index, "view": entry["view"], "view_label": entry["view_label"]})
                           for index, (entry, image) in enumerate(zip(view_entries, views), 1))
            files = []
            # Encode everything before reserving a number or exposing PNGs.
            for role, filename, image, details in entries:
                path = temporary / filename
                with path.open("xb") as handle:
                    image.save(handle, format="PNG")
                    handle.flush()
                    os.fsync(handle.fileno())
                files.append({"role": role, "old_filename": filename, "width": image.width, "height": image.height,
                              "sha256": file_identity.digest_for_file(path), **details})
            stem = _claim_stem(root, title)
            for row in files:
                row["filename"] = _flat_filename(stem, row["old_filename"])
            warning = _SPLIT_WARNING if save_views and not views else None
            result = _stage_manifest(root, name, temporary, layout, portrait_side, stem, files, warning)
    return _describe(name, outputs.H3_SHEETS, result["files"], result.get("warning"))


def _registered(name):
    old_folder = _run_folder(name)
    root = outputs.directory()
    with _PUBLISH_LOCK:
        saved = _finalize_pending(root, name)
        relative = outputs.H3_SHEETS if saved is not None else old_folder
        if saved is None:
            saved = _decoded_manifest(_existing_file(root, old_folder, _MANIFEST), name, 1)
    return relative, root, (saved or {}).get("files", []), (saved or {}).get("warning")


def results(name):
    relative, root, rows, warning = _registered(name)
    files = []
    for row in rows:
        try:
            _verified_file(root, relative, row)
        except (OSError, ValueError):
            warning = _MISSING_WARNING
            continue
        files.append(row)
    return _describe(name, relative, files, warning)


@lru_cache(maxsize=2048)
def _summary(path, name, version, root, relative, stamp):
    """Cache only manifest metadata. Opening a result still verifies its PNGs."""
    saved = _decoded_manifest(path, name, version)
    if not saved:
        return None
    rows = saved["files"]
    main = next(row for row in rows if row["role"] == "sheet")
    return {"name": name, "engine": "h3image", "title": saved.get("stem") or saved.get("title") or name,
            "elapsed_ms": saved.get("elapsed_ms"), "file_count": len(rows),
            "cover": _descriptor(name, relative, main)}, tuple(_descriptor(name, relative, row) for row in rows)


def _builder_summary(root, name, relative):
    folder = Path(outputs.existing_character_sheet_path(root, relative))
    files = []
    for board in [None, *(child.name for child in sorted(folder.iterdir()) if builder_sheet._BOARD.fullmatch(child.name))]:
        slot = builder_sheet._managed_relative(name, board)
        try:
            manifest = builder_sheet._json(_existing_file(root, slot, f"{board or name}.json"))
            filename = manifest.get("sheetFile")
            if (manifest.get("schema") != 1 or manifest.get("run") != name or not builder_sheet._filename(filename)
                    or not _SHA256.fullmatch(str(manifest.get("sha256", "")))):
                continue
            if _existing_file(root, slot, filename).is_file():
                files.append({**builder_sheet._file_report(slot, manifest, board), "role": "sheet", "run": name})
        except (OSError, ValueError, TypeError):
            continue
    if files:
        return ({"name": name, "engine": "legacy", "title": files[0]["filename"], "elapsed_ms": None,
                 "file_count": len(files), "cover": files[0]}, files)


def _library_sources(root):
    index = _index(root)
    if index.is_dir():
        for file in index.iterdir():
            name = file.stem
            if file.suffix == ".json" and _RUN_NAME.fullmatch(name):
                yield name, 2, outputs.H3_SHEETS
    for relative in outputs.CHARACTER_SHELVES:
        shelf = Path(storage._safe(root, relative))
        if not shelf.is_dir():
            continue
        for child in shelf.iterdir():
            if _RUN_NAME.fullmatch(child.name):
                yield child.name, 1, _run_folder(child.name)
            elif builder_sheet._RUN.fullmatch(child.name):
                yield child.name, 0, builder_sheet._managed_relative(child.name)


@lru_cache(maxsize=512)
def _snapshot_times(path, identifier, owner, is_version, stamp):
    from . import projects

    record = projects._read_project(path, version=is_version)
    bound = record.get("project_id") == identifier if is_version else (
        record.get("id") == identifier and record.get("owner") == owner)
    if not bound:
        raise ValueError("Project snapshot identity changed.")
    stage = record["snapshot"].get("prestage")
    stage = json.loads(stage) if isinstance(stage, str) else stage
    sheet = stage.get("sheet") if isinstance(stage, dict) else None
    sheet = json.loads(sheet) if isinstance(sheet, str) else sheet
    history = sheet.get("history", []) if isinstance(sheet, dict) else []
    return tuple((row["name"], row["elapsed_ms"]) for row in history if isinstance(row, dict)
                 and isinstance(row.get("name"), str) and type(row.get("elapsed_ms")) in (int, float)
                 and 0 <= row["elapsed_ms"] <= 2**53-1)


def _saved_run_times(store):
    from . import projects

    times = {}

    def collect(path, identifier, version=False):
        try:
            stat = path.stat()
            rows = _snapshot_times(path, identifier, store.owner, version, (stat.st_ino, stat.st_mtime_ns, stat.st_size))
            for name, duration in rows:
                if times.setdefault(name, duration) != duration:
                    times[name] = None
            return True
        except (OSError, ValueError, TypeError, RecursionError):
            return False

    for identifier, entry in store._index().items():
        if not isinstance(entry, dict) or entry.get("pending") or entry.get("deletion"):
            continue
        try:
            folder = store._folder(entry["folder"])
            head = collect(projects._child(folder, projects._MANIFEST), identifier)
            previous = collect(projects._child(folder, "recovery", projects._PREVIOUS), identifier)
            if not (head or previous):
                continue
            versions = projects._child(folder, "recovery", "versions")
            if versions.is_dir():
                for child in versions.iterdir():
                    if child.name.startswith("."):
                        continue
                    path = projects._child(versions, child.name)
                    if path.is_dir():
                        path = projects._child(path, projects._VERSION_MANIFEST)
                    if path.suffix == ".json":
                        collect(path, identifier, version=True)
        except (OSError, ValueError, TypeError, KeyError):
            continue
    return times


def library(*, query="", from_ms=None, until_ms=None, cursor=None, limit=24, store=None):
    if not isinstance(query, str) or len(query) > 256:
        raise SheetError("Invalid sheet name filter.")
    limit = int(limit)
    if not 1 <= limit <= 100:
        raise SheetError("Invalid sheet page size.")
    low = None if from_ms is None else int(from_ms)
    high = None if until_ms is None else int(until_ms)
    if low is not None and high is not None and low >= high:
        raise SheetError("Invalid sheet date range.")
    after = None
    if cursor is not None:
        parts = cursor.split(":", 1)
        if (len(parts) != 2 or not parts[0].isdecimal()
                or not (_RUN_NAME.fullmatch(parts[1]) or builder_sheet._RUN.fullmatch(parts[1]))):
            raise SheetError("Invalid sheet page.")
        after = (int(parts[0]), parts[1])
    root = outputs.directory()
    term = query.strip().casefold()
    items, seen = [], set()
    for name, version, relative in _library_sources(root):
        if name in seen:
            continue
        try:
            if version == 0:
                summary = _builder_summary(root, name, relative)
            else:
                path = _index_file(root, name) if version == 2 else _existing_file(root, relative, _MANIFEST)
                stat = path.stat()
                if not path.is_file() or stat.st_size > 1024 * 1024:
                    continue
                summary = _summary(path, name, version, root, relative, (stat.st_mtime_ns, stat.st_size, stat.st_ino))
            if not summary:
                continue
            record, variants = summary
            cover = record["cover"]
            main = _existing_file(root, cover["subfolder"], cover["filename"])
            if not main.is_file():
                for candidate in variants:
                    main = _existing_file(root, candidate["subfolder"], candidate["filename"])
                    if main.is_file():
                        cover = candidate
                        break
                else:
                    continue
            date = main.stat().st_mtime_ns // 1_000_000
        except (OSError, TypeError, ValueError, KeyError):
            continue
        seen.add(name)
        if ((low is not None and date < low) or (high is not None and date >= high)
                or (after and (date, name) >= after)):
            continue
        if term and not (term in record["title"].casefold() or term in name.casefold()
                         or any(term in file["filename"].casefold() for file in variants)):
            continue
        items.append({**record, "cover": cover, "created_at": date})
    items.sort(key=lambda row: (row["created_at"], row["name"]), reverse=True)
    page = items[:limit]
    if store is not None and any(row["elapsed_ms"] is None for row in page):
        recorded = _saved_run_times(store)
        for row in page:
            if row["elapsed_ms"] is None:
                row["elapsed_ms"] = recorded.get(row["name"])
    next_cursor = f"{page[-1]['created_at']}:{page[-1]['name']}" if len(items) > limit else None
    return {"runs": page, "next_cursor": next_cursor}


def record_history_time(name, prompt_id, queue):
    """Persist only ComfyUI's own completed execution timing for this exact output."""
    if not isinstance(prompt_id, str) or len(prompt_id) > 64 or not prompt_id:
        return
    def elapsed(record):
        outputs_for_run = [entry for node in record.get("outputs", {}).values() if isinstance(node, dict)
                           for entry in node.get("mmc_h3_image_sheet", []) if isinstance(entry, dict)]
        if not any(any(isinstance(f, dict) and f.get("run") == name for f in item.get("files", []))
                   for item in outputs_for_run):
            return None
        times = {}
        for event, info in (record.get("status") or {}).get("messages", []):
            if event in ("execution_start", "execution_success") and info.get("prompt_id") == prompt_id:
                times[event] = info.get("timestamp")
        start, end = times.get("execution_start"), times.get("execution_success")
        return end - start if type(start) is int and type(end) is int and end >= start else None
    duration = queue.get_history(prompt_id=prompt_id, map_function=elapsed).get(prompt_id)
    if duration is None:
        return
    with _PUBLISH_LOCK:
        path = _index_file(outputs.directory(), name)
        saved = _decoded_manifest(path, name, 2)
        if saved and saved.get("elapsed_ms") is None:
            saved["elapsed_ms"] = duration
            storage._write_json(os.fspath(path), saved)


def _saved_sheet_use(store, paths):
    """Use the same reference checks as deleting assets from the output picker."""
    from . import folders, media_removal

    try:
        registry = storage.user_path(os.fspath(store.user_root / folders.FILE))
        selected = {}
        for name in paths:
            root = outputs.directory()
            path = Path(outputs.existing_character_sheet_path(root, name))
            alternate = outputs.other_character_sheet_path(name)
            aliases = {media_removal._key(spelling) for spelling in (
                name, name + outputs.MANAGED_SUFFIX, name + outputs.LEGACY_SUFFIX, os.fspath(path))}
            if alternate:
                aliases.update(media_removal._key(spelling) for spelling in
                               (alternate, alternate + outputs.MANAGED_SUFFIX, storage._safe(root, alternate)))
            selected[name] = ("output", path, aliases, [])
        # Includes other project heads, crash backups, named versions, saved
        # workflows, cast presets, chat attachments and verified output aliases.
        return bool(media_removal._used_assets(store, registry, selected, detaching_project=None))
    except (OSError, ValueError, TypeError, KeyError, RecursionError):
        return True


def delete_run(name, store, *, keep_files=False):
    """Delete the registered PNGs for an unused run. Preserve existing references."""
    from . import projects

    old_folder = _run_folder(name)
    root = outputs.directory()
    with projects._LOCK, _PUBLISH_LOCK:
        index = _index_file(root, name)
        old_index = _existing_file(root, old_folder, _MANIFEST)
        flat, old = _finalize_pending(root, name), _decoded_manifest(old_index, name, 1)
        records = [(outputs.H3_SHEETS, index, flat), (old_folder, old_index, old)]
        paths = []
        for folder, _, manifest in records:
            for row in (manifest or {}).get("files", []):
                paths.append(f"{folder}/{row['filename']}")
                if row.get("old_version") and row.get("old_filename"):
                    paths.append(f"{old_folder}/{row['old_filename']}")
        if paths and (keep_files or _saved_sheet_use(store, paths)):
            return {"kept": True}
        # Verify the entire set before deleting. A renamed or overwritten file
        # does not belong to this manifest. A missing file allows a safe retry.
        to_remove = []
        for folder, manifest_path, manifest in records:
            if manifest is None:
                continue
            for row in manifest["files"]:
                try:
                    to_remove.append(_verified_file(root, folder, row))
                except FileNotFoundError:
                    continue
            to_remove.append(manifest_path)
        for path in to_remove:
            path.unlink(missing_ok=True)
        if old is not None:
            try:
                old_index.parent.rmdir()
            except OSError:
                pass
    return {"kept": False}


def legacy_alias(name, filename, *, old_version=None):
    """Find the verified flat PNG addressed by a legacy native-sheet locator."""
    root = outputs.directory()
    try:
        saved = _decoded_manifest(_index_file(root, name), name, 2)
        for row in (saved or {}).get("files", ()):
            if ("old_version" in row and row["old_filename"] == filename
                    and (old_version is None or row["old_version"] == old_version)):
                return _verified_file(root, outputs.H3_SHEETS, row)
    except (OSError, ValueError):
        pass
    return None


def _finish_legacy_cleanup(root, old_folder, old_manifest, legacy, flat):
    expected = {row["old_filename"]: row["sha256"] for row in flat["files"]}
    archived = {row["filename"]: row["sha256"] for row in legacy["files"]}
    if (archived != expected or not all("old_version" in row for row in flat["files"])
            or legacy.get("layout", DEFAULT_LAYOUT) != flat["layout"]
            or legacy.get("portrait_side", "left") != flat.get("portrait_side", "left")):
        raise SheetError("The old sheet files no longer match the saved run.")
    for row in flat["files"]:
        _verified_file(root, outputs.H3_SHEETS, row)
    old_paths = []
    for row in legacy["files"]:
        try:
            old_paths.append(_verified_file(root, old_folder, row))
        except FileNotFoundError:
            continue  # Cleanup may have stopped after moving some PNGs.
    for path in old_paths:
        path.unlink()
    old_manifest.unlink()
    try:
        old_manifest.parent.rmdir()
    except OSError:
        pass  # Leave files the sheet manifest does not own.


def migrate_run(name, *, title=""):
    """Flatten one previous native sheet using its own manifest as proof."""
    from . import output_migration

    old_folder = _run_folder(name)
    root = outputs.directory()
    old_manifest = _existing_file(root, old_folder, _MANIFEST)
    with _PUBLISH_LOCK:
        flat = _finalize_pending(root, name)
        legacy = _decoded_manifest(old_manifest, name, 1)
        if legacy is None:
            try:
                old_manifest.parent.rmdir()
            except OSError:
                pass
        elif flat is None:
            sources = [_verified_file(root, old_folder, row) for row in legacy["files"]]
            stem = _claim_stem(root, title or legacy.get("title", ""))
            with TemporaryDirectory(dir=_index(root), prefix=".relocate-") as tmp:
                temporary = Path(tmp)
                files = []
                for path, row in zip(sources, legacy["files"]):
                    filename = _flat_filename(stem, row["filename"])
                    target = temporary / row["filename"]
                    version = output_migration.version(path)
                    _copy_png(path, target)
                    _check_png(target, row["sha256"])
                    if output_migration.version(path) != version:
                        raise SheetError("The old sheet file changed during the move.")
                    files.append({**row, "filename": filename, "old_filename": row["filename"], "old_version": version})
                flat = _stage_manifest(root, name, temporary, legacy.get("layout", DEFAULT_LAYOUT),
                                       legacy.get("portrait_side", "left"), stem, files, legacy.get("warning"))
        if legacy is not None:
            _finish_legacy_cleanup(root, old_folder, old_manifest, legacy, flat)
    return results(name)


def _registered_export(body):
    if (not isinstance(body, dict) or body.get("type") != "output"
            or body.get("continuity_output") is not True):
        raise SheetError("Select a managed sheet PNG.")
    requested_folder = body.get("subfolder")
    if not isinstance(requested_folder, str):
        raise SheetError("Select a managed sheet PNG.")
    if requested_folder == outputs.PREVIOUS_H3_SHEETS or requested_folder.startswith(outputs.PREVIOUS_H3_SHEETS + "/"):
        requested_folder = outputs.other_character_sheet_path(requested_folder)
        if requested_folder is None:
            raise SheetError("Select a managed sheet PNG.")
    name = ((body.get("name") or body.get("run")) if requested_folder == outputs.H3_SHEETS
            else requested_folder.rsplit("/", 1)[-1])
    is_old = requested_folder == _run_folder(name)
    if not is_old and requested_folder != outputs.H3_SHEETS:
        raise SheetError("Select a managed sheet PNG.")
    relative, root, rows, _ = _registered(name)
    if not is_old and relative != outputs.H3_SHEETS:
        raise SheetError("Select a managed sheet PNG.")
    for row in rows:
        if is_old and relative == outputs.H3_SHEETS and "old_version" not in row:
            continue
        filename = row.get("old_filename", row["filename"]) if is_old else row["filename"]
        if filename == body.get("filename"):
            return _verified_file(root, relative, row), row["sha256"]
    raise SheetError("That PNG was not saved by this H3 Image sheet run.")


def export_source(body):
    source, _ = _registered_export(body)
    return source


def export_copy(body, destination):
    source, digest = _registered_export(body)
    return _export_copy(source, destination, digest=digest)


class ContinuityH3ImageSheetSave(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id=OUTPUT_NODE, display_name="Continuity H3 Image Sheet Save", category="Continuity/internal",
            is_dev_only=True, is_output_node=True,
            inputs=[
                io.Image.Input("sheet"), io.Image.Input("source"), io.String.Input("run_name"),
                io.Boolean.Input("save_views"), io.Boolean.Input("include_photo"),
                io.String.Input("layout", default=DEFAULT_LAYOUT, optional=True),
                io.String.Input("portrait_side", default="left", optional=True),
                io.Image.Input("faces", optional=True),
                io.String.Input("title", default="", optional=True),
            ],
            outputs=[io.Boolean.Output("done")],
        )

    @classmethod
    def execute(cls, sheet, source, run_name, save_views, include_photo, faces=None, layout=DEFAULT_LAYOUT,
                portrait_side="left", title=""):
        result = publish(run_name, _one_image(sheet), faces=_one_image(faces) if faces is not None else None,
                         source=_one_image(source) if include_photo else None,
                         save_views=save_views, layout=layout, portrait_side=portrait_side, title=title)
        return io.NodeOutput(True, ui={"mmc_h3_image_sheet": [result]})
