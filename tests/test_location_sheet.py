"""Exercise every H3 Image view subset and the independent H3 video branch offline."""

from itertools import combinations, product
from pathlib import Path
import shutil
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock, patch

import layout
from test_h3_image_sheet_graph import CATALOG, MODULES, FIXTURE_MODULES

with patch.dict(sys.modules, {**MODULES, **FIXTURE_MODULES}):
    package = layout.load("location_sheet", package="h3_image_sheet_graph_test")
    sheet = package.location_sheet
RUN = "a1234567890bcdef" * 2
POSE = {"azimuth": 45, "elevation": -20, "distance": 1.25, "target_x": 0.2, "target_y": 0.7}


class ClipLoader:
    @staticmethod
    def INPUT_TYPES():
        return {"required": {"type": (["minimax"],)}}


class LocationSheet(unittest.TestCase):
    def setUp(self):
        catalog = {key: list(names) for key, names in CATALOG.items()}
        for folder, names in sheet._H3_VIDEO.values():
            catalog[folder].append("nested\\" + names[0])
        self.catalog = catalog
        folders = types.SimpleNamespace(get_full_path=lambda *_: None, get_filename_list=lambda key: catalog[key])
        registry = dict.fromkeys(sheet._IMAGE_NODES | sheet._VIDEO_NODES)
        registry["CLIPLoader"] = ClipLoader
        self.enterContext(patch.dict(sys.modules, {**MODULES, **FIXTURE_MODULES, "folder_paths": folders,
                                                  "nodes": types.SimpleNamespace(NODE_CLASS_MAPPINGS=registry)}))
        self.enterContext(patch.object(package.sheet_image.preferences, "load", return_value={"sheet_defaults": {"steps": 8, "megapixels": 16}}))
        self.enterContext(patch.object(sheet, "_reference", return_value=("LoadImage", 7 / 4)))

    def test_seed_is_shared_by_all_requested_images_and_optional_video(self):
        body = {"source": "place.jpg", "views": [{"id": "high"}, {"id": "custom-1", "camera": POSE}], "final_video": True}
        for seed in (0, 19, 2**53 - 1, None):
            graph, plan = sheet.build(body if seed is None else {**body, "seed": seed}, RUN)
            self.assertTrue(0 <= plan["seed"] < 2**53)
            if seed is not None:
                self.assertEqual(seed, plan["seed"])
            self.assertEqual([node["inputs"]["seed"] for node in graph.values() if node["class_type"] == "KSampler"],
                             [plan["seed"]] * 2)
            self.assertEqual([node["inputs"]["noise_seed"] for node in graph.values() if node["class_type"] == "RandomNoise"],
                             [plan["seed"]])
        for bad in (True, 1.5, -1, 2**53, "3"):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "seed"):
                sheet.build({**body, "seed": bad}, RUN)

    def test_every_selection_independently_samples_the_original_and_renumbers_the_video(self):
        all_views = ("reverse", "side", "high")
        for n, final_video in product(range(1, 4), (False, True)):
            for subset in combinations(all_views, n):
                with self.subTest(subset=subset, video=final_video):
                    body = {"source": "garden.png", "views": [{"id": key} for key in reversed(subset)]}
                    if final_video:
                        body["final_video"] = True
                    graph, plan = sheet.build(body, RUN)
                    self.assertEqual(plan["engine"], "h3image")
                    by_type = lambda name: [node["inputs"] for node in graph.values() if node["class_type"] == name]
                    self.assertEqual([r["id"] for r in plan["views"]], list(subset))
                    source = [[key, 0] for key, node in graph.items() if node["class_type"] == "LoadImage"][0]
                    saved = [graph[r["node_id"]]["inputs"] for r in plan["views"]]
                    self.assertEqual(by_type("MiniMaxH3SaveImage"), saved)
                    for row, view in zip(saved, subset):
                        self.assertEqual(row["filename_prefix"], f"{sheet.OUTPUT_FOLDER}/{RUN}/{view}")
                    refs = by_type(sheet.still.CONDITIONING_NODE)
                    self.assertEqual(len(by_type("ContinuityPreview")), 1 + int(final_video))
                    self.assertTrue(all((r["width"], r["height"]) == (plan["width"], plan["height"]) for r in refs))
                    self.assertEqual([r["images.image_1"] for r in refs], [source] * n)
                    self.assertTrue(all(r["width"] * r["height"] > 15 * 1024 ** 2 for r in refs))
                    texts = [r["prompt"] for r in refs]
                    for view, sentence in zip(subset, texts):
                        self.assertIn(sheet.ANGLES[view][1], sentence)
                        self.assertNotRegex(sentence.lower(), "espresso|staircase|scarf|café")
                    self.assertEqual(len(by_type("RandomNoise")), int(final_video))
                    self.assertEqual(len(by_type("KSampler")), n)
                    self.assertTrue(all(s["steps"] == 8 for s in by_type("KSampler")))
                    video_nodes = by_type("MiniMaxH3ReferenceToVideo")
                    self.assertEqual(len(video_nodes), int(final_video))
                    if final_video:
                        shot = video_nodes[0]
                        self.assertEqual([val for key, val in shot.items() if key.startswith("ref_images.")],
                                         [source, *(row["images"] for row in saved)])
                        self.assertEqual(shot["prompt"].count("<Picture"), n + 1)
                        self.assertEqual(graph[plan["video_node"]]["class_type"], sheet.VIDEO_SAVER)
                        self.assertEqual(graph[plan["video_node"]]["inputs"]["run_id"], RUN)
                    else:
                        self.assertIsNone(plan["video_node"])
                        self.assertFalse(by_type(sheet.VIDEO_SAVER) or by_type("VAEDecodeAudio"))

    def test_new_presets_can_be_selected_individually_or_together(self):
        for chosen in [(view,) for view in sheet.VIEW_IDS] + [sheet.VIEW_IDS, sheet.VIEW_IDS[:8]]:
            final_video = len(chosen) == 8
            body = {"source": "garden.png", "views": [{"id": view} for view in reversed(chosen)],
                    "final_video": final_video}
            with self.subTest(views=chosen):
                graph, plan = sheet.build(body, RUN)
                self.assertEqual([row["id"] for row in plan["views"]], list(chosen))
                prompts = [node["inputs"]["prompt"] for node in graph.values()
                           if node["class_type"] == sheet.still.CONDITIONING_NODE]
                for view, prompt in zip(chosen, prompts, strict=True):
                    self.assertIn(sheet.ANGLES[view][1], prompt)
                self.assertEqual(bool(plan["video_node"]), final_video)
        with self.assertRaisesRegex(ValueError, "eight"):
            sheet.build({"source": "garden.png", "views": [{"id": view} for view in sheet.VIEW_IDS[:9]],
                         "final_video": True}, RUN)

    def test_prestage_weights_used_for_selected_images_and_report_stale_paths(self):
        selected = {"model": "alternate/h3-image.safetensors", "clip": "alternate/qwen.safetensors",
                    "vae": "alternate/image-vae.safetensors"}
        for field, name in selected.items():
            self.catalog[package.sheet_image._FOLDERS[field]].append(name)
        self.assertTrue(sheet.capabilities(selected)["available"])
        body = {"source": "garden.png", "views": [{"id": "overhead"}], "models": selected}
        graph, _ = sheet.build(body, RUN)
        nodes = {node["class_type"]: node["inputs"] for node in graph.values()}
        for field, loader, argument in (("model", "UNETLoader", "unet_name"), ("clip", "CLIPLoader", "clip_name"),
                                        ("vae", "VAELoader", "vae_name")):
            self.assertEqual(nodes[loader][argument], selected[field])
        self.catalog["diffusion_models"].remove(selected["model"])
        with self.assertRaises(ValueError):
            sheet.build(body, RUN)

    def test_custom_text_stays_with_its_view_and_disabled_video_is_inert(self):
        body = {"source": "place.jpg", "views": [{"id": "reverse", "prompt": "  "},
                                                 {"id": "high", "prompt": "Show original paving."}],
                "video_prompt": None}
        graph, _ = sheet.build(body, RUN)
        views = [node["inputs"]["prompt"] for node in graph.values() if node["class_type"] == sheet.still.CONDITIONING_NODE]
        self.assertNotIn("paving", views[0])
        self.assertIn("Show original paving.", views[1])
        graph, _ = sheet.build({**body, "final_video": True, "video_prompt": "Slow pan left."}, RUN)
        self.assertEqual(sum("Slow pan left." in str(node) for node in graph.values()), 1)
        self.catalog["vae"] = [f for f in self.catalog["vae"] if "audio" not in f]
        self.assertFalse(sheet.capabilities()["video_available"])
        self.assertIsNone(sheet.build(body, RUN)[1]["video_node"])
        with self.assertRaisesRegex(ValueError, "MiniMax H3 video"):
            sheet.build({**body, "final_video": True, "video_prompt": ""}, RUN)

    def test_manual_cameras_use_per_view_guide_and_fixed_image_only_lora_chain(self):
        lora = "nested\\second.safetensors"
        self.catalog["loras"].append(lora)
        guide = "continuity/location_sheets/guides/camera.png [temp]"
        body = {"source": "tower.jpg", "views": [
            {"id": "custom-11", "camera": {**POSE, "azimuth": -100, "elevation": 40}},
            {"id": "custom-2", "camera": POSE, "guide": guide, "prompt": "Keep the original tiles."},
            {"id": "side"}], "final_video": True, "loras": [
                {"name": "extra.safetensors", "strength": 0.6, "triggers": ["FromCache"]},
                {"name": "nested/second.safetensors", "strength": -0.2, "triggers": ["fromcache", "shift"]},
                {"name": "skipped", "enabled": False, "triggers": ["ignored"]},
                {"name": "missing", "strength": 0, "triggers": ["unused"]}]}
        graph, plan = sheet.build(body, RUN)
        by_type = lambda code: [(key, node["inputs"]) for key, node in graph.items() if node["class_type"] == code]
        self.assertEqual([item["id"] for item in plan["views"]], ["side", "custom-2", "custom-11"])
        refs = [inputs for _, inputs in by_type(sheet.still.CONDITIONING_NODE)]
        self.assertEqual([set(key for key in ref if key.startswith("images.")) for ref in refs],
                         [{"images.image_1"}, {"images.image_1", "images.image_2"}, {"images.image_1"}])
        self.assertEqual(graph[refs[1]["images.image_1"][0]]["inputs"]["image"], guide)
        self.assertEqual(refs[1]["images.image_2"], refs[0]["images.image_1"])
        self.assertEqual(refs[2]["images.image_1"], refs[0]["images.image_1"])
        self.assertEqual(graph[refs[0]["images.image_1"][0]]["inputs"]["image"], "tower.jpg")
        self.assertIn("right front diagonal", refs[1]["prompt"])
        self.assertIn("upward at 20 degrees", refs[1]["prompt"])
        self.assertIn("20% from the left", refs[1]["prompt"])
        self.assertIn("Keep the original tiles.", refs[1]["prompt"])
        self.assertIn("left side", refs[2]["prompt"])
        self.assertIn("downward at 40 degrees", refs[2]["prompt"])
        for ref in refs:
            self.assertTrue(ref["prompt"].startswith("FromCache, shift, "))
            self.assertNotRegex(ref["prompt"], "fromcache|ignored|unused")
        chain = by_type(sheet.still.LORA_NODE)
        self.assertEqual([(n["lora_name"], n["strength_model"]) for _, n in chain],
                         [("extra.safetensors", 0.6), (lora, -0.2)])
        self.assertEqual(chain[1][1]["model"], [chain[0][0], 0])
        previews = by_type("ContinuityPreview")
        self.assertEqual(len(previews), 2)
        self.assertEqual(previews[0][1]["model"], [chain[-1][0], 0])
        self.assertTrue(all(n["model"] == [previews[0][0], 0] for _, n in by_type("KSampler")))
        self.assertEqual(previews[1][1]["model"], [by_type("MiniMaxH3SigmaShift")[0][0], 0])
        self.assertEqual(by_type("BasicGuider")[0][1]["model"], [previews[1][0], 0])
        _, video = by_type("MiniMaxH3ReferenceToVideo")[0]
        self.assertNotRegex(video["prompt"], "FromCache|tiles")
        self.assertIn("<Picture 3> is the custom camera view 2", video["prompt"])
        self.assertEqual([n for k, n in video.items() if k.startswith("ref_images.")],
                         [refs[0]["images.image_1"], *(graph[r["node_id"]]["inputs"]["images"] for r in plan["views"])])
        self.assertEqual(graph[by_type("MiniMaxH3SigmaShift")[0][1]["model"][0]]["class_type"], "UNETLoader")

    def test_guide_changes_image_roles_but_never_changes_the_direction(self):
        for mode, angle, guide_kind in product(("orbit", "free"), (-180, -90, -10, 0, 22.49, 45, 89, 90, 135, 180),
                                               ("flat", "depth", None)):
            with self.subTest(mode=mode, angle=angle, guide=guide_kind):
                camera = {**POSE, "mode": mode, "azimuth": angle, "distance": 1}
                if mode == "free":
                    camera.update(offset_x=.1, offset_y=-.03, offset_z=.75)
                row = {"id": "custom-1", "camera": camera, "prompt": "Use the original colors."}
                if guide_kind:
                    row["guide"] = f"{guide_kind}.png [temp]"
                graph, _ = sheet.build({"source": "room.png", "views": [row]}, RUN)
                inputs = next(n["inputs"] for n in graph.values() if n["class_type"] == sheet.still.CONDITIONING_NODE)
                refs = [graph[value[0]]["inputs"]["image"] for name, value in inputs.items() if name.startswith("images.")]
                if guide_kind and abs(angle) < 90:
                    self.assertEqual(refs, [row["guide"], "room.png"])
                    self.assertIn("Complete <Picture 1>, the target camera composition", inputs["prompt"])
                    self.assertIn("<Picture 2>, the original location photograph", inputs["prompt"])
                else:
                    self.assertEqual(refs, ["room.png"])
                    self.assertNotIn("<Picture 2>", inputs["prompt"])
                self.assertIn(sheet._camera_direction(camera), inputs["prompt"])
                self.assertIn("Use the original colors.", inputs["prompt"])
                if mode == "orbit" and 0 < abs(angle) < 22.5:
                    self.assertNotIn("original viewing direction", inputs["prompt"])

    def test_editable_direction_is_independent_of_pose_validation_and_scene_prompt(self):
        row = {"id": "custom-1", "camera": POSE, "prompt": "Keep the lighting soft."}
        auto = sheet._camera_direction(POSE)
        for guide in (None, "guide.png [temp]"):
            for edit in ("", "   ", "Move past the window.\n로우 앵글로 촬영."):
                view = {**row, "camera_instruction": edit}
                if guide:
                    view["guide"] = guide
                graph, _ = sheet.build({"source": "room.png", "views": [view]}, RUN)
                prompt = next(n["inputs"]["prompt"] for n in graph.values() if n["class_type"] == sheet.still.CONDITIONING_NODE)
                self.assertIn(edit.strip() or auto, prompt)
                self.assertIn(row["prompt"], prompt)
                if edit.strip():
                    self.assertNotIn(auto, prompt)
        for bad in (None, 73, "x" * 4001, "look\0right"):
            with self.subTest(bad=repr(bad)[:20]), self.assertRaises(ValueError):
                sheet._request({"source": "room.png", "views": [{**row, "camera_instruction": bad}]})
        for view in ({"id": "front", "camera_instruction": "Edited preset"},
                     {**row, "camera": {**POSE, "azimuth": 181}, "camera_instruction": "Edited invalid pose"}):
            with self.assertRaises(ValueError):
                sheet._request({"source": "room.png", "views": [view]})

    @unittest.skipUnless(shutil.which("node"), "node is required to compare the browser wording")
    def test_displayed_camera_direction_matches_conditioning_for_drag_coordinates(self):
        poses = []
        for yaw in (-180, -156.525, -90, -33.332, -7.2, -.005, -.0001, 0, 22.495, 45, 89.9, 157.5, 180):
            for pitch, distance, x, y in [(-43.251, .9, .3155, .9041), (0, 1, .5, .5), (71.995, 1.25, 0, 1)]:
                orbit = {**POSE, "azimuth": yaw, "elevation": pitch, "distance": distance, "target_x": x, "target_y": y}
                poses.extend([orbit, {**orbit, "mode": "free", "distance": 1, "offset_x": .0424,
                                      "offset_y": -.225, "offset_z": 0}])
        direction = Path(layout.WEB_ROOT, "location-camera-direction.js")
        ui = layout.run("const {cameraDirection}=await import(process.argv[1]);\n"
                        "console.log(JSON.stringify(JSON.parse(process.argv[2]).map(cameraDirection)));",
                        str(direction), poses)
        self.assertEqual(ui, [sheet._camera_direction(pose) for pose in poses])

    def test_missing_loras_invalid_guides_ranges_duplicates_and_native_video_limit(self):
        body = {"source": "tower.jpg", "views": [{"id": "custom-1", "camera": POSE}]}
        invalid = [{"loras": [{"name": "lost.safetensors"}]}, {"loras": [{"name": "extra.safetensors", "strength": True}]},
                   {"loras": [{"name": "extra.safetensors", "triggers": "wrong"}]}, {"loras": [{}]}, {"loras": "a"},
                   {"views": [{"id": "custom-1"}]}, {"views": [*body["views"], *body["views"]]},
                   {"views": [{"id": "custom-01", "camera": POSE}]}, {"views": [{"id": "custom-100", "camera": POSE}]},
                   {"views": [{**body["views"][0], "guide": "../secret.png"}]}]
        for key, value in (("azimuth", -181), ("elevation", float("nan")), ("distance", True), ("target_x", 2)):
            invalid.append({"views": [{"id": "custom-3", "camera": {**POSE, key: value}}]})
        for change in invalid:
            with self.subTest(change=change), self.assertRaises(ValueError):
                sheet.build({**body, **change}, RUN)
        rows = [{"id": f"custom-{n}", "camera": POSE} for n in range(1, 10)]
        self.assertEqual(len(sheet.build({**body, "views": rows}, RUN)[1]["views"]), 9)
        self.assertIsNotNone(sheet.build({**body, "views": rows[:8], "final_video": True}, RUN)[1]["video_node"])
        with self.assertRaisesRegex(ValueError, "eight"):
            sheet.build({**body, "views": rows, "final_video": True}, RUN)

    def test_free_camera_translates_independently_of_aim_and_isolates_its_guide(self):
        free = {**POSE, "mode": "free", "azimuth": -40, "elevation": 31, "distance": 1,
                "offset_x": 1.5, "offset_y": -0.25, "offset_z": 0.8}
        body = {"source": "place.png", "views": [
            {"id": "custom-1", "camera": free, "guide": "aim.png [temp]"},
            {"id": "custom-2", "camera": {**free, "azimuth": 0, "elevation": 0}},
            {"id": "custom-3", "camera": {**free, "offset_x": 0, "offset_y": 0, "offset_z": 0}},
            {"id": "custom-4", "camera": {**POSE, "mode": "orbit"}}]}
        graph, _ = sheet.build(body, RUN)
        views = [n["inputs"] for n in graph.values() if n["class_type"] == sheet.still.CONDITIONING_NODE]
        self.assertIn("1.5 units right, 0.25 units down, 0.8 units forward", views[0]["prompt"])
        self.assertIn("pan 40 degrees left and tilt 31 degrees down", views[0]["prompt"])
        self.assertIn("Maintain that original viewing direction", views[1]["prompt"])
        self.assertIn("Keep the original camera position", views[2]["prompt"])
        self.assertIn("right front diagonal", views[3]["prompt"])
        self.assertEqual(["images.image_2" in v for v in views], [True, False, False, False])
        for change in ({"mode": "other"}, {"offset_x": float("nan")}, {"offset_y": None}, {"offset_z": 3},
                       {"distance": 2}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                sheet.build({**body, "views": [{"id": "custom-1", "camera": {**free, **change}}]}, RUN)

    def test_inventory_matches_character_sheet_preferences_and_preserves_model_subpaths(self):
        caps, image, video = sheet._inventory()
        self.assertEqual(image, package.sheet_image._recommended(package.sheet_image._choices()))
        self.assertTrue(caps["available"] and caps["video_available"])
        self.assertTrue(video["model"].startswith("nested\\"))
        self.catalog["diffusion_models"] = []
        caps = sheet.capabilities()
        self.assertFalse(caps["available"])
        self.assertTrue(any("minimax_h3_image_pruned" in s for s in caps["missing"]))

    def test_six_step_sheet_uses_character_sheet_official_sigmas_for_portrait(self):
        body = {"source": "tower.jpg", "views": [{"id": "side"}]}
        options = {"sheet_defaults": {"steps": 6, "megapixels": 4}}
        with patch.object(package.sheet_image.preferences, "load", return_value=options), patch.object(
                sheet, "_reference", return_value=("LoadImage", 9 / 16)):
            self.assertEqual(sheet.capabilities()["image_defaults"], options["sheet_defaults"])
            graph, _ = sheet.build(body, RUN)
        nodes = {node["class_type"]: node["inputs"] for node in graph.values()}
        self.assertEqual(tuple(map(float, nodes["ManualSigmas"]["sigmas"].split(","))), sheet.still.OFFICIAL_IMAGE_SIGMAS)
        self.assertEqual(nodes["KSamplerSelect"]["sampler_name"], sheet.still.PRESTAGE_ROW["sampler_name"])
        self.assertLess(nodes[sheet.still.CONDITIONING_NODE]["width"], nodes[sheet.still.CONDITIONING_NODE]["height"])

    def test_direct_and_preset_share_explicit_image_settings_with_independent_video(self):
        body = {"source": "place.jpg", "views": [{"id": "high"}, {"id": "custom-1", "camera": POSE}], "final_video": True}
        self.assertEqual(sheet.capabilities()["image_defaults"], {"steps": 8, "megapixels": 16})
        for mp, steps in product((4, 8, 16), (4, 6, 8)):
            with self.subTest(mp=mp, steps=steps):
                graph, plan = sheet.build({**body, "image_settings": {"megapixels": mp, "steps": steps}}, RUN)
                inputs = lambda kind: [n["inputs"] for n in graph.values() if n["class_type"] == kind]
                canvas = sheet._canvas(7 / 4, mp)
                self.assertEqual({k: plan[k] for k in canvas}, canvas)
                self.assertEqual([{k: r[k] for k in canvas} for r in inputs(sheet.still.CONDITIONING_NODE)], [canvas] * 2)
                if steps == 6:
                    self.assertEqual(len(inputs("ManualSigmas")), 2)
                    self.assertFalse(inputs("KSampler"))
                else:
                    self.assertEqual([r["steps"] for r in inputs("KSampler")], [steps] * 2)
                video = inputs("MiniMaxH3ReferenceToVideo")[0]
                self.assertEqual({k: video[k] for k in canvas}, sheet._canvas(7 / 4, 1))
                self.assertEqual(inputs("BasicScheduler")[0]["steps"], 4)
        for invalid in (None, [], {"megapixels": 12}, {"steps": 201}, {"steps": 0}, {"steps": True}, {"steps": 2.5}):
            with self.subTest(invalid=invalid), self.assertRaisesRegex(ValueError, "resolution"):
                sheet.build({**body, "image_settings": invalid}, RUN)

    def test_invalid_inputs_never_build(self):
        normal = {"source": "garden.png", "views": [{"id": "side"}]}
        for change in ({"views": []}, {"views": [{"id": "side"}] * 2}, {"views": [{"id": "other"}]},
                       {"source": ""}, {"source": "../secret.png"}, {"source": "D:/secret.png"},
                       {"final_video": "yes"}, {"views": [{"id": "side", "prompt": "x" * 4001}]}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                sheet.build({**normal, **change}, RUN)
        with self.assertRaises(ValueError):
            sheet.build(normal, "../outside")

    def test_managed_final_video_writer_and_failure_cleanup_without_encoding(self):
        with tempfile.TemporaryDirectory() as root:
            relative = f"{sheet.OUTPUT_FOLDER}/{RUN}"
            target = Path(root, relative)
            target.mkdir(parents=True)
            video = Mock()
            video.get_dimensions.return_value = (640, 384)
            hidden = types.SimpleNamespace(extra_pnginfo={"fixture": True}, prompt={"origin": "fixture"})
            modules = {"comfy_api.latest": types.SimpleNamespace(Types=types.SimpleNamespace(VideoContainer=str, VideoCodec=str)),
                       "comfy.cli_args": types.SimpleNamespace(args=types.SimpleNamespace(disable_metadata=False))}
            with patch.dict(sys.modules, modules), patch.object(package.outputs, "save_path",
                    return_value=(str(target), "video", 1, relative, "")) as route:
                def fake_write(path, **options):
                    self.assertEqual(options, {"format": "mp4", "codec": "auto",
                                     "metadata": {"fixture": True, "prompt": {"origin": "fixture"}}})
                    self.assertNotEqual(Path(path).parent, target)
                    Path(path).write_bytes(b"synthetic video")
                video.save_to.side_effect = fake_write
                file = sheet.save_video(video, RUN, hidden)
                self.assertEqual(file, {"filename": "video_00001_.mp4", "subfolder": relative, "type": "output",
                                        "continuity_output": True})
                route.assert_called_once_with(relative + "/video", 640, 384)
                video.save_to.side_effect = OSError("fixture")
                with self.assertRaises(OSError):
                    sheet.save_video(video, RUN, hidden)
                self.assertEqual(list(target.iterdir()), [target / file["filename"]])
                self.assertEqual((target / file["filename"]).read_bytes(), b"synthetic video")
                with self.assertRaises(ValueError):
                    sheet.save_video(video, "../outside", hidden)


class SourceValidation(unittest.TestCase):
    def test_portrait_exif_and_scoped_loader_and_animated_rejection(self):
        from PIL import Image

        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp, "place.jpg")
            photo = Image.new("RGB", (10, 20))
            exif = Image.Exif()
            exif[274] = 6
            photo.save(source, exif=exif)
            media = types.SimpleNamespace(resolve=lambda _: source, uses_scoped_image_loader=lambda _: True)
            with patch.dict(sys.modules, FIXTURE_MODULES), patch.object(package, "media", media, create=True):
                self.assertEqual(sheet._reference("project-ref:testing/place.jpg"), ("ContinuityLiftLoadImage", 2.0))
                source = Path(temp, "motion.gif")
                photo.save(source, save_all=True, append_images=[Image.new("RGB", (10, 20), "white")])
                with self.assertRaisesRegex(ValueError, "still"):
                    sheet._reference("motion.gif")


if __name__ == "__main__":
    unittest.main()
