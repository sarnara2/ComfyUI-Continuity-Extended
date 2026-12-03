"""Independent card and take identities for project and saved-version copies."""
from hashlib import sha256
import json
import os
import secrets
import shutil
import stat
import struct
import uuid

from . import card_take_metadata, projects


class CopyOwnership:
    def __init__(self, snapshot, original_id, project_id, *, all_owned=False):
        self.original_id = original_id
        self.project_id = project_id
        self.namespace = uuid.UUID(project_id)
        self.all_owned = all_owned
        self.cards = {}
        self.takes = {}
        self.movies = {}
        self.adopted = {}
        self.files = {}
        self.companions = []
        self.add_snapshot(snapshot)

    def add_snapshot(self, snapshot):
        timeline = snapshot.get("timeline")
        for number, card in enumerate(timeline.get("segments", []) if isinstance(timeline, dict) else [], 1):
            if not isinstance(card, dict):
                continue
            old = card.get("card_id")
            if not isinstance(old, str) or not old:
                old = f"legacy-position:{number}"
            self.cards.setdefault(old, self.card_id(old))
            take = card.get("take")
            if not isinstance(take, dict) or not isinstance(take.get("filename"), str):
                continue
            self.add_take(take, old, number)

    def media_key(self, value):
        if not value.startswith("project-video/"):
            return value
        return value.removesuffix(" [continuity-output]")

    def add_take(self, take, card, number):
        key = self.media_key(take["filename"])
        self.cards.setdefault(card, self.card_id(card))
        owners = self.adopted.setdefault(key, [])
        if (number, card) not in owners:
            owners.append((number, card))
        if isinstance(take.get("take_id"), str):
            self.takes[take["take_id"]] = self.take_id(take["take_id"])

    def adoption(self, value):
        return self.adopted.get(self.media_key(value))

    def card_id(self, source):
        return str(uuid.uuid5(self.namespace, "card:" + source))

    def take_id(self, source):
        return uuid.uuid5(self.namespace, "take:" + source).hex

    def rebind(self, value, key=None):
        if isinstance(value, dict):
            result = {k: self.rebind(v, k) for k, v in value.items()}
            name = value.get("filename")
            if isinstance(name, str) and self.media_key(name) in self.files:
                src, dst = self.files[self.media_key(name)]
                for field in ("sha256", "pin_sha256"):
                    digest = value.get(field)
                    if digest:
                        from .file_identity import digest_for_file
                        if digest == digest_for_file(src):
                            result[field] = digest_for_file(dst)
            return result
        if isinstance(value, list):
            return [self.rebind(item, key) for item in value]
        if not isinstance(value, str):
            return value
        if key in ("filename", "path", "parent_file", "file"):
            for prefix in (projects.REFERENCE_PREFIX, "project-video/"):
                old = f"{prefix}{self.original_id}/"
                if value.startswith(old):
                    return f"{prefix}{self.project_id}/" + value[len(old):]
        if key == "project_id" and value == self.original_id:
            return self.project_id
        if key in ("card_id", "card_ids", "history_card_ids", "source_card_id", "target_card_id", "pass_cards", "previous_pass"):
            return self.card_id(value) if value else value
        if key in ("clown_source", "seam_clown_source") and value in self.cards:
            return self.cards[value]
        if key == "take_id":
            return self.takes.get(value, self.take_id(value) if self.all_owned else value)
        if key == "part" and self.all_owned and len(value) == 32:
            return uuid.uuid5(self.namespace, "part:" + value).hex
        return value

    def remux(self, src, dst, name):
        """Copy compressed packets verbatim. Stamp the independent destination take."""
        import av

        adoptions = self.adoption(name)
        try:
            source = av.open(str(src))
        except av.FFmpegError:
            if adoptions:
                raise
            # An unrelated legacy MP4 may have a missing stream header. It
            # remains part of the independent shelf as the same raw file.
            shutil.copy2(src, dst)
            return
        with source:
            metadata = dict(source.metadata)
            original = card_take_metadata.read(metadata)
            if self.all_owned and original and original["project_id"] != self.original_id:
                original = None
            if adoptions or original:
                number, head = adoptions[0] if adoptions else (original["card_number"], original["card_id"])
                group = [card for _, card in adoptions or ()]
                if original:
                    if self.all_owned or original["card_id"] in self.cards:
                        head = original["card_id"]
                    number = original["card_number"]
                    group = original.get("card_ids") or [head]
                transform = self.card_id if self.all_owned else self.cards.__getitem__
                group = list(dict.fromkeys([transform(head), *(transform(k) for k in group if self.all_owned or k in self.cards)]))
                anchor = original["take_id"] if original else self.media_key(name)
                identifier = self.take_id(anchor)
                identity = card_take_metadata.encode(self.project_id, group[0], number, take_id=identifier, card_ids=group)
                if not identity:
                    raise projects.ProjectError("The copied take has invalid card metadata.")
                metadata[card_take_metadata.TAG] = json.dumps(identity[card_take_metadata.TAG], separators=(",", ":"))
                self.movies[self.media_key(name)] = identifier
            self.rebind_movie_metadata(metadata)
            if metadata == dict(source.metadata):
                shutil.copy2(src, dst)
                return
            with av.open(str(dst), "w", format="mp4", options={"movflags": "use_metadata_tags+faststart"}) as output:
                output.metadata.update(metadata)
                streams = {s.index: output.add_stream_from_template(s) for s in source.streams}
                for packet in source.demux():
                    if packet.dts is None and packet.pts is None:
                        continue
                    packet.stream = streams[packet.stream.index]
                    output.mux(packet)
    def rebind_movie_metadata(self, metadata):
        def prompt(nodes):
            if not isinstance(nodes, dict):
                return nodes
            rewritten = dict(nodes)
            for key, node in nodes.items():
                if not isinstance(node, dict):
                    continue
                widget = {"MiniMaxH3Creator": "creator_data", "MiniMaxH3Timeline": "timeline_data"}.get(node.get("class_type"))
                inputs = node.get("inputs")
                if not widget or not isinstance(inputs, dict) or not isinstance(inputs.get(widget), str):
                    continue

                def rebind_owned(data):
                    return self.rebind(data) if data.get("project_id") == self.original_id else data

                encoded = projects._map_encoded_object(inputs[widget], rebind_owned)
                if encoded != inputs[widget]:
                    rewritten[key] = {**node, "inputs": {**inputs, widget: encoded}}
            return rewritten

        for key, transform in (("prompt", prompt), ("mmc_whole_parts", self.rebind)):
            if key in metadata and (self.all_owned or key == "prompt"):
                metadata[key] = projects._map_encoded_object(metadata[key], transform)
        if self.all_owned and "mmc_take_part" in metadata:
            metadata["mmc_take_part"] = self.rebind(metadata["mmc_take_part"], "part")

    def finish_media(self):
        if self.companions:
            from .project_video_outputs import publish_copy
            fingerprints = {}
            def media_file(path):
                if path not in fingerprints:
                    fingerprints[path] = fingerprint(path)
                return fingerprints[path]

            # Parent hashes cross card boundaries, including reordered cards.
            # Check original bytes before changing a joint-cache parent link.
            hashes = {media_file(src)["sha256"]: media_file(dst)["sha256"]
                      for src, dst in dict.fromkeys(self.files.values())}
            for src, dst, movie, clone, key in self.companions:
                def prepare(temporary):
                    try:
                        copy_latent(src, temporary, media_file(movie), media_file(clone), key, hashes)
                    except (ValueError, KeyError, TypeError):
                        if not self.all_owned:
                            raise
                        shutil.copy2(src, temporary)
                publish_copy(src, dst, prepare)

    def finish(self, original, copied):
        result = self.rebind(copied)
        timeline = result.get("timeline")
        if isinstance(timeline, dict):
            ui = timeline.get("extended_ui")
            if isinstance(ui, dict) and isinstance(ui.get("card_names"), dict):
                ui["card_names"] = {self.card_id(k): v for k, v in ui["card_names"].items()}
            for number, (old, card) in enumerate(zip(original["timeline"].get("segments", []), timeline.get("segments", [])), 1):
                if not isinstance(old, dict):
                    continue
                if not card.get("card_id"):
                    card["card_id"] = self.cards[f"legacy-position:{number}"]
                if not isinstance(old.get("take"), dict):
                    continue
                take = card["take"]
                old_name = old["take"].get("filename")
                if isinstance(old_name, str) and (identifier := self.movies.get(self.media_key(old_name))):
                    take["take_id"] = identifier
                take.pop("render_prompt_id", None)
        translations = result.get("translations")
        if isinstance(translations, dict):
            for key in ("cards", "card_globals"):
                if isinstance(translations.get(key), dict):
                    translations[key] = {self.card_id(k): v for k, v in translations[key].items()}
        return result


def copy_project(store, source, source_id, snapshot, destination, new_id):
    from . import card_take_history, project_video_outputs

    versions_dir = projects._child(source, "recovery", "versions")
    with projects._LOCK:
        versions = list(store._versions(versions_dir, source_id).values())
    ownership = CopyOwnership(snapshot, source_id, new_id, all_owned=True)
    for _, version in versions:
        ownership.add_snapshot(version["snapshot"])

    history = {}
    for card in ownership.cards:
        rows = card_take_history._read(card_take_history._target(source, card), [])
        if not isinstance(rows, list):
            continue
        history[card] = [row for row in rows if isinstance(row, dict) and isinstance(row.get("take"), dict)
                         and isinstance(row["take"].get("filename"), str)]
    for card, rows in history.items():
        for row in rows:
            take = row["take"]
            number = take.get("generated_card_number")
            ownership.add_take(take, card, number if type(number) is int and 1 <= number <= 9999 else 1)

    _copy_references(store, source, source_id, destination, new_id)
    copied_videos = {}

    def video(value):
        return project_video_outputs.copy_snapshot_video(value, source_id, new_id, source, destination,
                                                         copied_videos, ownership, store)

    for shelf in project_video_outputs.SHELVES:
        shelves = [(shelf,)]
        if shelf == "video_renders":
            shelves.append((shelf, "assembled"))
        for prefix in shelves:
            folder = projects._child(source, *prefix)
            for name, info in sorted(projects._reference_entries(folder)):
                if name.startswith(".") or not name.lower().endswith(".mp4") or not stat.S_ISREG(info.st_mode):
                    continue
                local = "/".join((*prefix, name))
                video(f"{project_video_outputs.PREFIX}{source_id}/{local}")

    def map_snapshot(value):
        return store._copy_project_snapshot(value, source_id, new_id, source, destination,
                                            ownership=ownership, copied_videos=copied_videos)

    mapped = map_snapshot(snapshot)
    saved_versions = [(path, record, map_snapshot(record["snapshot"])) for path, record in versions]
    remapped_history = {}
    for card, rows in history.items():
        published = []
        for row in rows:
            reference = row["take"]["filename"]
            try:
                copied = video(reference)
            except projects.ProjectError as exc:
                if exc.code in ("project_video_missing", "project_identity_conflict"):
                    continue  # A stale unadopted history row is not a live project reference.
                raise
            published.append((reference, {**row, "take": {**row["take"], "filename": copied}}))
        remapped_history[card] = published
    ownership.finish_media()
    for card, rows in remapped_history.items():
        if not rows:
            continue
        records = []
        for ref, row in rows:
            new = ownership.rebind(row)
            key = ownership.media_key(ref)
            if key in ownership.movies:
                new["take"]["take_id"] = ownership.movies[key]
            new["take"].pop("render_prompt_id", None)
            records.append(new)
        projects._write(card_take_history._target(destination, ownership.card_id(card)), records)
    for path, record, saved in saved_versions:
        new_version = str(uuid.uuid5(ownership.namespace, "version:" + record["id"]))
        remaining = path.relative_to(versions_dir).parts
        if len(remaining) == 1:
            remaining = (f"{new_version}.json",)
        target = projects._child(destination, "recovery", "versions", *remaining)
        version = {**record, "id": new_version, "project_id": new_id,
                   "snapshot": ownership.finish(record["snapshot"], saved)}
        if (evidence := projects._copy_stamp_source(record)) is not None:
            version["copy_stamp_source"] = evidence
        projects._write(target, version)
    _copy_output_receipts(store, source, source_id, destination, new_id, ownership, video)
    return ownership.finish(snapshot, mapped)


def _copy_references(store, source, source_id, destination, new_id):
    from .project_video_outputs import is_project_directory, publish_copy

    original = store._reference_library(source, source_id)
    copied = store._reference_library(destination, new_id)
    def copy_folder(source_folder, destination_folder):
        for name, info in sorted(projects._reference_entries(source_folder)):
            if name.startswith("."):
                continue
            if stat.S_ISREG(info.st_mode):
                src = projects._child(source_folder, name)
                dst = projects._child(destination_folder, name)
                publish_copy(src, dst, lambda temporary: shutil.copy2(src, temporary))
            elif stat.S_ISDIR(info.st_mode):
                original_subfolder = projects._child(source_folder, name)
                if is_project_directory(original_subfolder):
                    continue
                subfolder = projects._child(destination_folder, name)
                subfolder.mkdir(exist_ok=True)
                copy_folder(original_subfolder, subfolder)

    entries = {
        key: {k: v for k, v in row.items() if k != "agent_uploads"}
        for key, row in original.entries().items()
    }
    copy_folder(original.root, copied.root)
    for key, row in entries.items():
        if row["deleted"]:
            continue
        try:
            copied.locate(key, entries)
        except projects.ProjectError as exc:
            if exc.code != "project_reference_missing":
                raise
    if entries:
        copied.write(entries)


def _copy_output_receipts(store, source, source_id, destination, new_id, ownership, video):
    from . import card_take_history, outputs, project_covers, project_last_video, project_video_outputs
    from .project_video_outputs import publish_copy

    rebound = {}

    def mapped_row(row):
        if row.get("project") != source_id or row.get("kind") != "video":
            return None
        path = row.get("path")
        version = row.get("version")
        if not isinstance(version, str) or not projects._DIGEST.fullmatch(version):
            return None
        try:
            project_covers._parts(path, "video")
        except ValueError:
            return None
        managed = row.get("managed") is True
        location = outputs.locate(path, managed=managed, old_version=version, project_store=store)
        if not location:
            return None
        original = projects._normal(location)
        key = path + (outputs.MANAGED_SUFFIX if managed else outputs.LEGACY_SUFFIX)
        qualified = outputs.relative(original, project_store=store)
        owned = f"{project_video_outputs.PREFIX}{source_id}/"
        if qualified and qualified[1] and qualified[0].startswith(owned):
            copied = video(qualified[0])
            _, local = project_video_outputs.parts(copied)
            dst = projects._child(destination, local)
        else:
            # A legacy shared output is copied only if this project's receipt
            # identified its exact file version; never scan the shared output.
            name = sha256(f"{path}\0{version}\0{managed}".encode()).hexdigest()[:16]
            local = f"video_renders/{name}-{projects._asset_name(original.name)}"
            copied = f"{project_video_outputs.PREFIX}{new_id}/{local}"
            dst = projects._child(destination, local)
            if not dst.exists():
                publish_copy(original, dst, lambda temp: ownership.remux(original, temp, key))
        new_version = project_covers._version(dst)
        if not new_version:
            return None
        rebound[key] = copied + outputs.MANAGED_SUFFIX
        return {**row, "project": new_id, "path": copied, "managed": True, "version": new_version}

    try:
        source_covers = project_covers._rows(source)
    except ValueError:
        source_covers = []  # Cover thumbnails are optional; authored references are authoritative.
    covers = [mapped for row in source_covers if (mapped := mapped_row(row))]
    if covers:
        projects._write(projects._child(destination, project_covers._INDEX), covers)
    recent = []
    for row in project_last_video._entries(store, source_id, True):
        if (mapped := mapped_row(row)) and type(row.get("saved_at_ns")) is int:
            recent.append({**mapped, "access": secrets.token_hex(32)})
    if recent:
        projects._write(projects._child(destination, project_last_video._INDEX),
                        {"schema": 1, "owner": store.owner, "saved": recent})

    path = projects._child(source, card_take_history._DIRECTORY, "last-whole.json")
    saved = card_take_history._read(path, None)
    ref = saved.get("filename") if isinstance(saved, dict) else None
    if isinstance(ref, str):
        copied = rebound.get(ref)
        if copied is None and ref.startswith(f"{project_video_outputs.PREFIX}{source_id}/"):
            copied = video(ref)
        if copied is None:
            return
        _, local = project_video_outputs.parts(copied.removesuffix(outputs.MANAGED_SUFFIX))
        if projects._child(destination, local).is_file():
            updated = ownership.rebind({**saved, "filename": copied})
            projects._write(projects._child(destination, card_take_history._DIRECTORY, "last-whole.json"), updated)


def fingerprint(path):
    from .file_identity import digest_for_file
    stat = os.stat(path)
    return {"size": stat.st_size, "mtime_ns": stat.st_mtime_ns, "sha256": digest_for_file(path)}


def copy_latent(src, dst, original, copied, metadata_key, hashes):
    """Rebind only a proven native companion. Tensor bytes are never unpacked."""
    with src.open("rb") as inp:
        raw = inp.read(8)
        if len(raw) != 8:
            raise projects.ProjectError("The copied take has an invalid latent file.")
        length, = struct.unpack("<Q", raw)
        if not 2 <= length <= min(100_000_000, src.stat().st_size - 8):
            raise projects.ProjectError("The copied take has an invalid latent header.")
        table = json.loads(inp.read(length))
        metadata = table["__metadata__"]
        details = json.loads(metadata[metadata_key])
        if details.get("file") != original:
            # It was already unusable in the source. Preserve that fact and its bytes.
            shutil.copy2(src, dst)
            return
        new_details = {**details, "file": copied}
        if details.get("parent_sha256") in hashes:
            new_details["parent_sha256"] = hashes[details["parent_sha256"]]
        metadata[metadata_key] = json.dumps(new_details)
        encoded = json.dumps(table, separators=(",", ":")).encode("utf8")
        encoded += b" " * (-len(encoded) % 8)
        with open(dst, "wb") as out:
            out.write(struct.pack("<Q", len(encoded)))
            out.write(encoded)
            shutil.copyfileobj(inp, out, 1024 * 1024)

