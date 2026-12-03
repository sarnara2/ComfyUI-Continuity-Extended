"""Exercise real PNG bytes and run publication without a model or server."""

from concurrent.futures import ThreadPoolExecutor
from itertools import accumulate
import json
import os
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
import types
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw

import layout


def module(name, **attributes):
    result = types.ModuleType(name)
    vars(result).update(attributes)
    return result


class ImageBatch:
    """The CPU side of a ComfyUI BHWC tensor, without importing torch."""

    def __init__(self, pixels):
        self.pixels = pixels
        self.shape = pixels.shape

    def __getitem__(self, index):
        return ImageBatch(self.pixels[index])

    def detach(self):
        return self

    def cpu(self):
        return self

    def float(self):
        return ImageBatch(self.pixels.astype(np.float32))

    def numpy(self):
        return self.pixels


def input_socket(name, **settings):
    return name, settings


io = types.SimpleNamespace(
    ComfyNode=object, NodeOutput=lambda *args, **kwargs: (args, kwargs),
    Schema=lambda **schema: schema,
    Image=types.SimpleNamespace(Input=input_socket), String=types.SimpleNamespace(Input=input_socket),
    Boolean=types.SimpleNamespace(Input=input_socket, Output=input_socket),
)
with patch.dict(sys.modules, {
    "folder_paths": module("folder_paths"),
    "comfy_api": module("comfy_api"),
    "comfy_api.latest": module("comfy_api.latest", io=io),
}):
    fixture = layout.load("sheet_image_output", package="h3_image_sheet_output_test")
    FIXTURE_MODULES = {key: value for key, value in sys.modules.items()
                       if key == fixture.__name__ or key.startswith(fixture.__name__ + ".")}
output = fixture.sheet_image_output


def sample_strip(background=(242, 240, 231), crossing=False):
    image = Image.new("RGB", (480, 188), background)
    draw = ImageDraw.Draw(image)
    # Four stances with unequal spaces, requiring a gap rather than equal quarters.
    panels = [
        (12, 19, 103, 165), (115, 12, 219, 178),
        (249, 20, 371, 164), (385, 18, 468, 178),
    ]
    for rect, color in zip(panels, ["navy", "red", "green", "black"]):
        draw.ellipse(rect, fill=color)
    if crossing:
        draw.rectangle((160, 75, 300, 105), fill="purple")
    return image


def sample_turnaround(rows, columns):
    width, height = 112, 140
    image = Image.new("RGB", (columns * width, rows * height), "white")
    colors = ["navy", "red", "green", "black", "teal", "orange"]
    draw = ImageDraw.Draw(image)
    for row in range(rows):
        for column in range(columns):
            left = column * width
            top = row * height
            # Off-center silhouettes without aligning the split to exact quarters.
            shift = (column * 9 + row * 5) % 16
            draw.ellipse((left + 8 + shift, top + 14, left + 75 + shift, top + 125),
                         fill=colors[row * columns + column])
    return image, colors[:rows * columns]


def sample_portrait_sheet(portrait_weight, portrait_side, crossing=False):
    background = (238, 242, 249)
    body_width, height = 120, 320
    portrait_width = round(body_width * portrait_weight)
    widths = [body_width] * 3
    colors = ["navy", "red", "green"]
    index = 0 if portrait_side == "left" else len(widths)
    widths.insert(index, portrait_width)
    colors.insert(index, "teal")
    boundaries = [0, *accumulate(widths)]
    image = Image.new("RGB", (boundaries[-1], height), background)
    draw = ImageDraw.Draw(image)
    for panel, (start, stop) in enumerate(zip(boundaries, boundaries[1:])):
        if panel == index:
            draw.ellipse((start + 8, 10, stop - 8, 215), fill=colors[panel])
            # A head-and-shoulders portrait uses the canvas's full outer edge.
            left, right = (start, stop - 8) if portrait_side == "left" else (start + 8, stop - 1)
            draw.rectangle((left, 190, right, height - 1), fill=colors[panel])
        else:
            draw.ellipse((start + 17 + panel, 14, stop - 21 + panel, height - 14), fill=colors[panel])
    if crossing:
        portrait_boundary = boundaries[1] if portrait_side == "left" else boundaries[-2]
        draw.rectangle((portrait_boundary - 65, 212, portrait_boundary + 65, 250), fill="purple")
    return image, colors, background


class SheetOutputTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(sys.modules, FIXTURE_MODULES))
        self.directory = Path(self.enterContext(TemporaryDirectory())).resolve()
        self.root = self.directory / "managed"
        self.enterContext(patch.object(output.outputs, "directory", lambda: str(self.root)))
        self.run_name = output.new_run_name()
        self.clean = sample_strip()

    def read(self, entry):
        with Image.open(output.export_source(entry)) as image:
            self.assertEqual(image.size, (entry["width"], entry["height"]))
            self.assertEqual(image.format, "PNG")
            return image.copy()

    def test_renamed_shelf_keeps_stored_paths_across_results_export_and_comfy_scope(self):
        from importlib import import_module
        migration = import_module(output.__package__ + ".output_migration")
        current, previous = output.outputs.CHARACTER_SHELVES
        self.assertEqual(current, "minimax_h3/sheets_image_subject_object")
        legacy_root = self.directory / "comfy-output"
        self.enterContext(patch.object(output.outputs, "legacy_directory", return_value=str(legacy_root)))
        row = output.publish(self.run_name, self.clean)["files"][0]
        name = row["filename"]
        old = {**row, "subfolder": previous}
        canonical = self.root / current / name
        other = self.root / previous / name
        original = canonical.read_bytes()
        pinned_version = migration.version(canonical)
        for physical in (other, canonical):
            if physical == other:
                canonical.parent.rename(other.parent)
            else:
                other.parent.rename(canonical.parent)
            for descriptor in (row, old):
                reference = output.outputs.report_reference(descriptor)
                self.assertEqual(Path(output.outputs.locator(reference)), physical)
                self.assertEqual(output.export_source(descriptor).read_bytes(), original)
            self.assertEqual(output.results(self.run_name)["files"], [row])
            self.assertEqual(output.library()["runs"][0]["cover"], row)
            self.assertEqual(Path(output.outputs.locate(previous + "/" + name, managed=True,
                             old_version=pinned_version)), physical)
            self.assertIsNone(output.outputs.locate(previous + "/" + name, managed=True, old_version="f" * 64))
        unmanaged = legacy_root / previous / name
        self.assertIsNone(output.outputs.locate(previous + "/" + name))
        unmanaged.parent.mkdir(parents=True)
        unmanaged.write_bytes(b"native ComfyUI file")
        self.assertEqual(Path(output.outputs.locate(previous + "/" + name)), unmanaged)
        self.assertEqual(Path(output.outputs.locate(previous + "/" + name, managed=True)), canonical)
        self.assertIsNone(output.outputs.locate(previous + "/../" + name, managed=True))
        # A file added manually to the old shelf has no counter claim. Reserve
        # a higher number so its old filename can never open a new result.
        other.parent.mkdir()
        (other.parent / "H3Sheet_076.png").write_bytes(original)
        next_row = output.publish(output.new_run_name(), self.clean)["files"][0]
        self.assertEqual((next_row["filename"], next_row["subfolder"]), ("H3Sheet_077.png", current))

    def test_old_comfy_archive_ledger_resolves_only_verified_builder_bytes(self):
        from importlib import import_module
        migration = import_module(output.__package__ + ".output_migration")
        current, previous = output.outputs.CHARACTER_SHELVES
        legacy = self.directory / "comfy-shared"
        legacy.mkdir()
        self.enterContext(patch.object(output.outputs, "legacy_directory", return_value=str(legacy)))
        run = "continuity_sheet_" + "b" * 32
        name = f"{run}/board.png"
        old_name, new_name = f"{previous}/{name}", f"{current}/{name}"
        shared = legacy / old_name
        shared.parent.mkdir(parents=True)
        self.clean.save(shared)
        evidence = migration._fingerprint(shared)
        archived = {**evidence, "old": "minimax_sheets/" + name}
        index = migration._index_dir(legacy, self.root)
        self.assertTrue(migration._migrate(legacy, self.root, index, old_name, migration._SHEET_BUCKET, archived, True))
        self.assertFalse((self.root / old_name).exists())
        self.assertTrue((self.root / new_name).is_file())
        self.assertEqual(migration.resolve(legacy, self.root, old_name, old_version=evidence["version"]), self.root / new_name)
        self.assertEqual(migration.resolve(legacy, self.root, old_name, old_version="e" * 64), None)
        shared.unlink()
        self.assertEqual(Path(output.outputs.locate(old_name)), self.root / new_name)
        (self.root / new_name).write_bytes(b"unrelated replacement")
        self.assertIsNone(output.outputs.locate(old_name))

    def test_clean_sheet_individual_views_faces_and_presentation_are_independent(self):
        faces = Image.new("RGB", (480, 120), "orange")
        photo = Image.new("RGB", (150, 300), "cyan")
        report = output.publish(self.run_name, self.clean, faces=faces, source=photo, save_views=True)
        self.assertEqual(output.results(self.run_name), report)
        self.assertEqual(list(map(lambda row: row["role"], report["files"])),
                         ["sheet", "faces", "composite", "view", "view", "view", "view"])
        self.assertNotIn("warning", report)
        clean, expressions, comparison, *views = report["files"]
        self.assertEqual(self.read(clean).tobytes(), self.clean.tobytes())
        self.assertEqual(self.read(expressions).tobytes(), faces.tobytes())
        composed = self.read(comparison)
        photo_width = 154
        self.assertEqual(composed.size, (photo_width + 16 + self.clean.width, 308))
        start = photo_width + 16
        self.assertEqual(composed.crop((start, 0, start + 480, 188)).tobytes(), self.clean.tobytes())
        self.assertEqual(composed.crop((start, 188, start + 480, 308)).tobytes(), faces.tobytes())
        self.assertEqual(composed.getpixel((20, 25)), (0, 255, 255))
        cursor = 0
        for index, (row, color) in enumerate(zip(views, ["navy", "red", "green", "black"]), 1):
            part = self.read(row)
            self.assertEqual(row["index"], index)
            self.assertEqual(part.tobytes(), self.clean.crop((cursor, 0, cursor + part.width, 188)).tobytes())
            expected = Image.new("RGB", (1, 1), color).getpixel((0, 0))
            colors = {tuple(pixel) for pixel in np.asarray(part).reshape(-1, 3)}
            self.assertEqual(colors - {(242, 240, 231)}, {expected})
            cursor += part.width
        self.assertEqual(cursor, self.clean.width)
        self.assertEqual({row["subfolder"] for row in report["files"]}, {output.outputs.H3_SHEETS})
        self.assertEqual({row["run"] for row in report["files"]}, {self.run_name})
        for row in report["files"]:
            self.assertEqual(output.outputs.locator(output.outputs.report_reference(row)), os.fspath(output.export_source(row)))

    def test_ambiguous_and_empty_sheets_never_publish_guess_crops(self):
        for image in (sample_strip(crossing=True), Image.new("RGB", self.clean.size, "white")):
            with self.subTest(image=image):
                report = output.publish(output.new_run_name(), image, save_views=True)
                self.assertEqual([row["role"] for row in report["files"]], ["sheet"])
                self.assertIn("could not be separated confidently", report["warning"])
                self.assertEqual(self.read(report["files"][0]).tobytes(), image.tobytes())

    def test_three_four_six_presets_save_ordered_and_unmixed_view_pngs(self):
        expected = {
            "both-sides": (1, 4, ["front", "profile-left", "profile-right", "back"]),
            "front-angles": (1, 3, ["front", "three-quarter-left", "three-quarter-right"]),
            "six-views": (2, 3, ["front", "three-quarter-left", "profile-left",
                                 "back", "three-quarter-right", "profile-right"]),
        }
        for layout, (rows, columns, names) in expected.items():
            with self.subTest(layout=layout):
                name = output.new_run_name()
                sheet, colors = sample_turnaround(rows, columns)
                faces = Image.new("RGB", (sheet.width, 64), "orange")
                report = output.publish(name, sheet, layout=layout, faces=faces, save_views=True)
                self.assertEqual(output.results(name), report)
                self.assertEqual([row["role"] for row in report["files"][:3]], ["sheet", "faces", "composite"])
                self.assertNotIn("warning", report)
                photos = report["files"][3:]
                self.assertEqual([photo["index"] for photo in photos], list(range(1, rows * columns + 1)))
                self.assertEqual([photo["view"] for photo in photos], names)
                stem = Path(report["files"][0]["filename"]).stem
                self.assertEqual([photo["filename"] for photo in photos], [f"{stem}_{name}.png" for name in names])
                self.assertEqual([photo["view_label"] for photo in photos], [output.VIEW_LABELS[name] for name in names])
                for photo, color in zip(photos, colors):
                    part = self.read(photo)
                    found = set(map(tuple, np.asarray(part).reshape(-1, 3))) - {(255, 255, 255)}
                    self.assertEqual(found, {Image.new("RGB", (1, 1), color).getpixel((0, 0))})

    def test_wide_presets_preserve_the_native_portrait_and_three_body_views_in_both_orders(self):
        presets = {
            "wide-turnaround": (1.3, ["front", "profile-right", "back"]),
            "wide-front-angles": (2.5, ["front", "three-quarter-left", "profile-left"]),
        }
        for layout, (weight, body_views) in presets.items():
            for portrait_side in ("left", "right"):
                with self.subTest(layout=layout, side=portrait_side):
                    name = output.new_run_name()
                    sheet, colors, background = sample_portrait_sheet(weight, portrait_side)
                    faces = Image.new("RGB", (sheet.width, 64), "orange")
                    report = output.publish(name, sheet, layout=layout, portrait_side=portrait_side,
                                            faces=faces, save_views=True)
                    self.assertNotIn("warning", report)
                    self.assertEqual(output.results(name), report)
                    clean, face_row, composite, *views = report["files"]
                    self.assertEqual([item["role"] for item in (clean, face_row, composite)],
                                     ["sheet", "faces", "composite"])
                    self.assertEqual(self.read(clean).tobytes(), sheet.tobytes())
                    self.assertEqual(self.read(face_row).tobytes(), faces.tobytes())
                    self.assertEqual(self.read(composite).size, (sheet.width, sheet.height + faces.height))
                    named_views = body_views[:]
                    named_views.insert(0 if portrait_side == "left" else len(named_views), "portrait")
                    self.assertEqual([row["view"] for row in views], named_views)
                    self.assertEqual([row["index"] for row in views], [1, 2, 3, 4])
                    stem = Path(clean["filename"]).stem
                    self.assertEqual([row["filename"] for row in views], [f"{stem}_{name}.png" for name in named_views])
                    portrait = next(row for row in views if row["view"] == "portrait")
                    self.assertEqual(portrait["view_label"], "Face close-up")
                    self.assertGreater(portrait["width"], max(row["width"] for row in views if row is not portrait))
                    cursor = 0
                    for row, color in zip(views, colors):
                        part = self.read(row)
                        expected = Image.new("RGB", (1, 1), color).getpixel((0, 0))
                        distinct_colors = set(map(tuple, np.asarray(part).reshape(-1, 3))) - {background}
                        self.assertEqual(distinct_colors, {expected})
                        self.assertEqual(part.tobytes(),
                                         sheet.crop((cursor, 0, cursor + part.width, sheet.height)).tobytes())
                        cursor += part.width
                    self.assertEqual(cursor, sheet.width)

    def test_wide_presets_do_not_guess_a_crop_across_a_portrait_boundary(self):
        for layout, weight in (("wide-turnaround", 1.3), ("wide-front-angles", 2.5)):
            for portrait_side in ("left", "right"):
                with self.subTest(layout=layout, side=portrait_side):
                    sheet, _, _ = sample_portrait_sheet(weight, portrait_side, crossing=True)
                    report = output.publish(output.new_run_name(), sheet, layout=layout,
                                            portrait_side=portrait_side, save_views=True)
                    self.assertEqual([row["role"] for row in report["files"]], ["sheet"])
                    self.assertEqual(self.read(report["files"][0]).tobytes(), sheet.tobytes())
                    self.assertIn("could not be separated confidently", report["warning"])

    def test_wide_manifest_rejects_invalid_position_or_changed_view_order(self):
        sheet, _, _ = sample_portrait_sheet(1.3, "right")
        report = output.publish(self.run_name, sheet, layout="wide-turnaround", portrait_side="right", save_views=True)
        manifest = output._index() / f"{self.run_name}.json"
        payload = json.loads(manifest.read_text(encoding="utf-8"))
        self.assertEqual(payload["portrait_side"], "right")
        for wrong_side in ("left", "center"):
            with self.subTest(side=wrong_side), self.assertRaises(output.SheetError):
                manifest.write_text(json.dumps({**payload, "portrait_side": wrong_side}), encoding="utf-8")
                output.results(self.run_name)

    def test_six_view_fails_closed_on_horizontal_or_vertical_crossing(self):
        for box in ((108, 85, 172, 195), (60, 165, 160, 218)):
            with self.subTest(crossing=box):
                image, _ = sample_turnaround(2, 3)
                ImageDraw.Draw(image).rectangle(box, fill="purple")
                report = output.publish(output.new_run_name(), image, layout="six-views", save_views=True)
                self.assertEqual([row["role"] for row in report["files"]], ["sheet"])
                self.assertIn("could not be separated confidently", report["warning"])

    def test_pre_layout_manifest_still_resolves_exact_classic_view_files(self):
        published = output.publish(self.run_name, self.clean, save_views=True)
        flat = json.loads((output._index() / f"{self.run_name}.json").read_text(encoding="utf-8"))
        legacy_run = output.new_run_name()
        directory = self.root / output.outputs.PREVIOUS_H3_SHEETS / legacy_run
        directory.mkdir(parents=True)
        files = []
        for current, item in zip(published["files"], flat["files"]):
            old_name = item["old_filename"]
            shutil.copyfile(output.export_source(current), directory / old_name)
            fields = ("role", "width", "height", "sha256", "index")
            files.append({**{field: item[field] for field in fields if field in item}, "filename": old_name})
        payload = {"version": 1, "run": legacy_run, "files": files}
        (directory / output._MANIFEST).write_text(json.dumps(payload), encoding="utf-8")
        report = output.results(legacy_run)
        self.assertEqual({row["run"] for row in report["files"]}, {legacy_run})
        self.assertEqual([part["filename"] for part in report["files"] if part["role"] == "view"],
                         ["front.png", "three-quarter.png", "profile.png", "back.png"])
        for part in report["files"]:
            self.assertTrue(output.export_source(part).is_file())

    def test_optional_branches_never_duplicate_clean_output_without_a_comparison(self):
        faces = Image.new("RGB", (451, 120), "orange")
        photo = Image.new("RGB", (840, 120), "cyan")
        for includes_faces in (False, True):
            for includes_photo in (False, True):
                with self.subTest(faces=includes_faces, photo=includes_photo):
                    report = output.publish(output.new_run_name(), self.clean, faces=faces if includes_faces else None,
                                            source=photo if includes_photo else None)
                    roles = ["sheet"] + (["faces"] if includes_faces else [])
                    if includes_faces or includes_photo:
                        roles.append("composite")
                    self.assertEqual([row["role"] for row in report["files"]], roles)
                    if includes_photo:
                        compare = self.read(report["files"][-1])
                        self.assertEqual(compare.width, 976)
                        self.assertEqual(compare.getpixel((20, 0)), (255, 255, 255))
                        self.assertEqual(compare.getpixel((20, compare.height // 2)), (0, 255, 255))

    def test_only_registered_unchanged_pngs_can_be_exported(self):
        entry = output.publish(self.run_name, self.clean)["files"][0]
        path = output.export_source(entry)
        self.assertTrue(path.is_file())
        (path.parent / "other.png").write_bytes(path.read_bytes())
        for invalid in (
            {**entry, "filename": "other.png"},
            {**entry, "filename": "../sheet.png"},
            {**entry, "subfolder": "../" + self.run_name},
            {**entry, "subfolder": "minimax_sheets/" + self.run_name},
            {**entry, "continuity_output": False},
        ):
            with self.subTest(invalid=invalid), self.assertRaises(output.SheetError):
                output.export_source(invalid)
        # Other generated files stay readable if one gallery file was changed later.
        report = output.publish(output.new_run_name(), self.clean, save_views=True)
        damaged = report["files"][-1]
        self.read(damaged)
        output.export_source(damaged).write_bytes(path.read_bytes())
        damaged_name = damaged["run"]
        after = output.results(damaged_name)
        self.assertEqual(after["files"], report["files"][:-1])
        self.assertIn("missing or have changed", after["warning"])
        with self.assertRaises(output.SheetError):
            output.export_source(damaged)

    def test_partial_failure_and_concurrent_completion_do_not_publish_bad_runs(self):
        self.assertEqual(output.results(self.run_name), {"files": []})
        origin = Image.Image.save

        def fail_second(image, path, *args, **kwargs):
            if Path(path.name).name == "faces.png":
                raise OSError("simulated interrupted save")
            return origin(image, path, *args, **kwargs)

        with patch.object(Image.Image, "save", fail_second), self.assertRaises(OSError):
            output.publish(self.run_name, self.clean, faces=self.clean)
        shelf = self.root / output.outputs.H3_SHEETS
        self.assertEqual(list(shelf.glob("*")), [])
        self.assertEqual(output.results(self.run_name), {"files": []})
        with ThreadPoolExecutor(max_workers=2) as workers:
            copies = [workers.submit(output.publish, self.run_name, self.clean) for _ in range(2)]
            self.assertEqual(sum(result.exception() is None for result in copies), 1)
            self.assertEqual(sum(isinstance(result.exception(), output.SheetError) for result in copies), 1)
        self.assertEqual([path.name for path in shelf.iterdir()], ["H3Sheet_001.png"])
        self.assertEqual(len(output.results(self.run_name)["files"]), 1)

    def test_save_as_verifies_even_when_file_version_is_unchanged(self):
        entry = output.publish(self.run_name, self.clean)["files"][0]
        source = output.export_source(entry)
        copy = self.directory / "copied.png"
        with patch.object(output.file_identity, "_change_time", return_value=1):
            cached = output.file_identity.digest_for_file(source)
            self.assertTrue(output.export_copy(entry, copy)["saved"])
            self.assertEqual(copy.read_bytes(), source.read_bytes())
            with self.assertRaises(output.SheetError):
                output.export_copy(entry, copy)
            stat = source.stat()
            data = source.read_bytes()
            source.write_bytes(data[:-1] + bytes([data[-1] ^ 1]))
            os.utime(source, ns=(stat.st_atime_ns, stat.st_mtime_ns))
            self.assertEqual(output.file_identity.digest_for_file(source), cached)
            self.assertEqual(output.results(self.run_name)["files"], [])
            with self.assertRaises(output.SheetError):
                output.export_copy(entry, self.directory / "tampered.png")
            self.assertFalse((self.directory / "tampered.png").exists())

    def test_deleting_one_run_keeps_linked_changed_and_unrelated_pngs(self):
        self.enterContext(patch.dict(sys.modules, {"folder_paths": module("folder_paths",
                                get_output_directory=lambda: str(self.directory / "legacy-output"))}))
        self.enterContext(patch.object(output.storage, "user_path", lambda path: path))
        store = types.SimpleNamespace(_index=lambda: {}, user_root=self.directory, user_directory=self.directory.parent)
        first = output.publish(self.run_name, self.clean, save_views=True)
        second_name = output.new_run_name()
        second = output.publish(second_name, self.clean)
        files = [output.export_source(row) for row in first["files"]]
        second_file = output.export_source(second["files"][0])
        workflows = self.directory / "workflows"
        workflows.mkdir()
        linked = workflows / "fixture.json"
        linked.write_text(json.dumps({"widgets_values": [
            f"{output.outputs.PREVIOUS_H3_SHEETS}/{first['files'][0]['filename']} [continuity-output]"
        ]}), encoding="utf-8")
        self.assertEqual(output.delete_run(self.run_name, store), {"kept": True})
        self.assertTrue(all(path.is_file() for path in files))
        linked.unlink()
        # A preset may record a sheet as a structured ComfyUI output descriptor.
        preset = self.directory / "continuity.cast-presets.json"
        preset.write_text(json.dumps({"photo": first["files"][0]}), encoding="utf-8")
        self.assertEqual(output.delete_run(self.run_name, store), {"kept": True})
        preset.unlink()
        original = files[-1].read_bytes()
        files[-1].write_bytes(b"unrelated data")
        with self.assertRaises(output.SheetError):
            output.delete_run(self.run_name, store)
        self.assertTrue(all(path.is_file() for path in files))
        files[-1].write_bytes(original)
        self.assertEqual(output.delete_run(self.run_name, store), {"kept": False})
        self.assertEqual(output.delete_run(self.run_name, store), {"kept": False})
        self.assertEqual(output.results(self.run_name)["files"], [])
        self.assertTrue(all(not path.exists() for path in files))
        self.assertTrue(second_file.is_file())

    def test_invalid_run_names_and_invalid_manifests_are_rejected(self):
        for name in (None, "../tmp", "continuity_sheet_" + "f" * 32, self.run_name.upper(), self.run_name + "/"):
            with self.subTest(name=name), self.assertRaises(output.SheetError):
                output.results(name)
        entry = output.publish(self.run_name, self.clean)["files"][0]
        manifest = output._index() / f"{entry['run']}.json"
        payload = json.loads(manifest.read_text(encoding="utf-8"))
        payload["files"][0]["filename"] = "../sheet.png"
        manifest.write_text(json.dumps(payload), encoding="utf-8")
        with self.assertRaises(output.SheetError):
            output.results(self.run_name)

    def test_common_results_group_page_filter_and_read_variants(self):
        names = [output.new_run_name() for _ in range(4)]
        for n, name in enumerate(names):
            cover = output.publish(name, self.clean, title="Shared", save_views=True)["files"][0]
            file = self.root / cover["subfolder"] / cover["filename"]
            os.utime(file, (1000 + n, 1000 + n))
        with patch.object(output, "_verified_file", side_effect=AssertionError("listing eagerly read a PNG")):
            first = output.library(limit=2)
            self.assertEqual([row["name"] for row in first["runs"]], names[::-1][:2])
            self.assertTrue(all(row["file_count"] == 5 and row["cover"]["role"] == "sheet" for row in first["runs"]))
            second = output.library(limit=2, cursor=first["next_cursor"])
            self.assertEqual([row["name"] for row in second["runs"]], list(reversed(names[:2])))
            self.assertIsNone(second["next_cursor"])
            filtered = output.library(query="Shared_002_front", from_ms=1_001_000, until_ms=1_002_000)
            self.assertEqual([r["name"] for r in filtered["runs"]], [names[1]])
            self.assertEqual(output.library(query="not present")["runs"], [])
        self.assertEqual(len(output.results(names[0])["files"]), 5)
        for params in ({"limit": -1}, {"cursor": "bad"}, {"from_ms": 10, "until_ms": 5}):
            with self.assertRaises(ValueError):
                output.library(**params)

    def test_only_matching_comfy_history_supplies_duration(self):
        result = output.publish(self.run_name, self.clean)
        prompt = "123"
        events = [(event, {"prompt_id": prompt, "timestamp": when}) for event, when in (
            ("execution_start", 10000), ("execution_success", 12750))]
        record = {"outputs": {"45": {"mmc_h3_image_sheet": [result]}}, "status": {"messages": events}}
        queue = types.SimpleNamespace(get_history=lambda prompt_id, map_function: {prompt_id: map_function(record)})
        output.record_history_time(self.run_name, "another-job", queue)
        self.assertIsNone(output.library()["runs"][0]["elapsed_ms"])
        output.record_history_time(self.run_name, prompt, queue)
        self.assertEqual(output.library()["runs"][0]["elapsed_ms"], 2750)

    def test_historical_duration_from_other_authorized_project(self):
        output.publish(self.run_name, self.clean)
        project = self.directory / "Another"
        project.mkdir()
        snap = {"prestage": json.dumps({"sheet": {"history": [{"name": self.run_name, "elapsed_ms": 8300}]}})}
        record = {"schema": 1, "id": "other", "owner": "allowed", "revision": 2, "title": "Other", "snapshot": snap}
        (project / "project.json").write_text(json.dumps(record), encoding="utf-8")
        store = types.SimpleNamespace(owner="allowed", _folder=Path, _index=lambda: {"other": {"folder": str(project)}})
        self.assertEqual(output.library(store=store)["runs"][0]["elapsed_ms"], 8300)
        store.owner = "different"
        self.assertIsNone(output.library(store=store)["runs"][0]["elapsed_ms"])

    def test_node_schema_optional_faces_and_bhwc_conversion(self):
        schema = output.ContinuityH3ImageSheetSave.define_schema()
        self.assertTrue(schema["is_output_node"])
        self.assertEqual([name for name, _ in schema["inputs"]],
                         ["sheet", "source", "run_name", "save_views", "include_photo",
                          "layout", "portrait_side", "faces", "title"])
        self.assertEqual(schema["inputs"][-3][1], {"default": "left", "optional": True})
        self.assertEqual(schema["inputs"][-2][1], {"optional": True})
        self.assertEqual(schema["inputs"][-1][1], {"default": "", "optional": True})
        clean = ImageBatch(np.asarray(self.clean, dtype=np.float32)[None] / 255)
        photo = ImageBatch(np.array([[[[0.0, 0.5, 1.0, 1.0], [1.0, 0.0, 0.0, 0.0]]]], dtype=np.float16))
        values, result = output.ContinuityH3ImageSheetSave.execute(clean, photo, self.run_name, True, True)
        self.assertEqual(values, (True,))
        self.assertEqual(result["ui"]["mmc_h3_image_sheet"], [output.results(self.run_name)])
        self.assertEqual(output._one_image(photo).getpixel((0, 0)), (0, 128, 255))
        self.assertEqual(output._one_image(photo).getpixel((1, 0)), (255, 255, 255))
        with self.assertRaises(output.SheetError):
            output._one_image(ImageBatch(np.zeros((2, 3, 4, 3))))


if __name__ == "__main__":
    unittest.main()
