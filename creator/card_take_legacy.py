"""Recover take identities from project-owned MP4 headers without decoding frames."""
from functools import lru_cache
from pathlib import Path
import re

from . import compile as compiler
from . import file_identity, outputs, projects, project_video_migration, project_video_outputs


@lru_cache(maxsize=4)
def _archived_takes(source, report, version):
    # The old report can contain hundreds of entries. Index each verified report once.
    from . import output_migration
    entries = output_migration._archive(source)
    if file_identity.version_for_file(report) != version:
        raise ValueError("The historical migration report changed while reading it.")
    return {row["old"]: (shared, row["sha256"]) for shared, row in entries.items()
            if shared.startswith(outputs.H3_TAKES + "/")}


def migrated_take(store, project, old):
    """Verify the two recorded moves from the old Comfy shelf into this exact project."""
    if not isinstance(old, str) or store.owner != "default":
        return None
    from . import output_migration
    name = outputs.valid_relative(old.removesuffix(outputs.LEGACY_SUFFIX))
    if not name or not name.lower().endswith(".mp4") or not name.startswith(output_migration._ARCHIVE_PREFIXES):
        return None
    try:
        source = Path(outputs.legacy_directory()).resolve()
        report = output_migration._archive_path()
        if report.stat().st_size > 16 * 1024 * 1024:
            return None
        archive = _archived_takes(source, report, file_identity.version_for_file(report))
        if name not in archive:
            return None
        shared, digest = archive[name]
        row = project_video_migration.record(shared)
        if not row or row["owner"] != store.owner or row["sha256"] != digest:
            return None
        original = output_migration._path(source, name)
        if original.exists() and file_identity.digest_for_file(original) != digest:
            return None
        prefix = project_video_outputs.shelf_prefix(project, "video_takes") + "/"
        for target in row["targets"]:
            if target.startswith(prefix):
                try:
                    path = project_video_outputs.file_path(target, project_store=store)
                    if file_identity.digest_for_file(path) == digest:
                        return target + outputs.MANAGED_SUFFIX
                except (OSError, ValueError):
                    continue
    except (OSError, ValueError, AttributeError):
        return None
    return None


def _files(folder):
    if not folder.is_dir():
        return ()
    result = []
    for path in folder.iterdir():
        try:
            if (not path.name.lower().endswith(".mp4") or outputs.valid_relative(path.name) != path.name
                    or path.is_symlink() or not path.is_file()):
                continue
            safe = projects._child(folder, path.name)
            stat = safe.stat()
            stamp = (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns,
                     getattr(stat, "st_changetime_ns", stat.st_ctime_ns))
            result.append((str(safe), *stamp))
        except OSError:
            continue
    return tuple(sorted(result, key=lambda item: (-item[4], item[0])))


@lru_cache(maxsize=4096)
def _header(path, device, inode, size, mtime, change):
    from .whole_preview import _read_candidate
    info = _read_candidate(path)
    if not info:
        return None
    data = info.get("data") or {}
    cards = data.get("segments")
    result = {"id": info.get("take_part"), "width": info["width"], "height": info["height"],
              "duration_s": info["frames"] / info["fps"], "has_audio": info["has_audio"]}
    if identity := info.get("card_take"):
        result["card_take"] = identity
    if details := info.get("take_details"):
        result["take_details"] = details
    if not isinstance(cards, list) or not cards:
        return result
    if data.get("seed_hunter_action") or data.get("joint_upscale_action"):
        return None
    try:
        runs = compiler.timeline_runs(data, cards)
        heads = [cards[start] for start, _ in runs]
        active = [card for card in heads if compiler.is_clip(card) or
                  not compiler.is_held(card) or compiler.is_kept(card)]
        ids = [card.get("card_id") for card in active]
        parts = info.get("whole_parts") or []
        if parts and len(parts) != len(ids):
            return result if identity else None
        generated = {p["part"]: (c.get("card_id"), c.get("seed", info.get("seed")))
                     for c, p in zip(active, parts) if p.get("part") and not compiler.is_clip(c) and not compiler.is_held(c)}
        result.update(project=data.get("project_id"), cards=tuple(c.get("card_id") for c in cards),
                      previous={c["card_id"]: c["take"] for c in heads
                                if c.get("card_id") and isinstance(c.get("take"), dict)},
                      selected_render=data.get("selected_render") is True,
                      whole=data.get("selected_render") is not True and bool(active) and len(active) == len(heads),
                      parts=generated,
                      single=(ids[0], active[0].get("seed", info.get("seed"))) if len(ids) == 1
                      and not compiler.is_held(active[0]) and not compiler.is_clip(active[0]) else None)
    except (ValueError, KeyError, AttributeError, TypeError):
        return result if identity else None
    return result


def _locator(project, shelf, path):
    return f"project-video/{project}/{shelf}/{Path(path).name}" + outputs.MANAGED_SUFFIX


def _tagged_take(entry, project, card, ref, identities, seed=None):
    identity = entry.get("card_take")
    if not identity:
        return None
    if identities is not None:
        identities[ref] = identity
    if identity["project_id"] != project or identity["card_id"] != card:
        return None
    return {**_take(entry, ref, seed), "take_id": identity["take_id"],
            "generated_card_number": identity["card_number"],
            "history_card_ids": identity.get("card_ids") or [card]}


def whole_by_take_id(folder, project, take_id):
    """A single pass can be both a card's take and the saved whole video."""
    for path_info in _files(projects._child(folder, "video_renders")):
        entry = _header(*path_info) or {}
        identity = entry.get("card_take") or {}
        if not entry.get("selected_render") and identity.get("take_id") == take_id \
                and identity.get("project_id") == project:
            return _locator(project, "video_renders", path_info[0])
    return None


def recovered(store, project, *, card=None, identities=None):
    # The folder has already been bound to the current owner. In pre-project-ID
    # files, also require a persistent authored card identity in the submitted graph.
    with projects._LOCK:
        folder = store.path_for_id(project)
        data, _ = store._load_record(folder, project)
        known = {c.get("card_id") for c in data["snapshot"].get("timeline", {}).get("segments", []) if isinstance(c, dict)}
    known.discard(None)
    matches = []
    parts = {}
    for path_info in _files(projects._child(folder, "video_renders")):
        name = Path(path_info[0]).name
        entry = _header(*path_info)
        if not entry:
            continue
        ref = _locator(project, "video_renders", path_info[0])
        if card and entry.get("card_take"):
            single = entry.get("single")
            if take := _tagged_take(entry, project, card, ref, identities, single[1] if single and single[0] == card else None):
                matches.append(take)
        if not entry.get("cards") or re.search(r"-(raw|screens)_\d+_\.mp4$", name, re.I):
            continue
        owner = entry.get("project")
        if owner != project and (owner or known.isdisjoint(entry["cards"])):
            continue
        if entry.get("card_take") and entry["card_take"]["project_id"] != project:
            continue
        if not card:
            if entry["whole"]:
                return ref
            continue
        if (old := entry["previous"].get(card)) and old.get("filename"):
            matches.append(old)
        parts.update({part: seed for part, (cid, seed) in entry["parts"].items() if cid == card})
        if not entry.get("card_take") and entry["single"] and entry["single"][0] == card:
            matches.append(_take(entry, ref, entry["single"][1]))
    if card:
        for path_info in _files(projects._child(folder, "video_takes")):
            entry = _header(*path_info)
            if not entry:
                continue
            ref = _locator(project, "video_takes", path_info[0])
            if entry.get("card_take"):
                if take := _tagged_take(entry, project, card, ref, identities, parts.get(entry.get("id"))):
                    matches.append(take)
            elif entry.get("id") in parts:
                matches.append(_take(entry, ref, parts[entry["id"]]))
    return matches if card else None


def _take(entry, ref, seed):
    take = {key: entry[key] for key in ("width", "height", "duration_s", "has_audio")}
    if type(seed) is int:
        take["seed"] = seed
    return {**take, **entry.get("take_details", {}), "filename": ref}
