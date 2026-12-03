"""Build API graphs and inspect their links without loading a model or server."""

from collections import defaultdict
from itertools import product
import sys
import unittest
from unittest.mock import patch

import layout
from test_h3_image_sheet_output import module, io


MODEL = "H3/minimax_h3_image_pruned_int8_convrot.safetensors"
LOW_MODEL = "H3/minimax_h3_image_pruned_w4a8.safetensors"
CUSTOM_MODEL = "minimax_h3_image_custom.safetensors"
CLIP = "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
VAE = "minimax_h3_image_vae_fp16.safetensors"
FAST = "H3/minimax_h3_pdmd_2nfe_comfyui.safetensors"
EXTRA_LORA = "extra.safetensors"
REFERENCE = "fixture.png [input]"
CATALOG = {
    "diffusion_models": (MODEL, LOW_MODEL, CUSTOM_MODEL, "minimax_h3_ref2va_pruned_int8.safetensors"),
    "text_encoders": (CLIP, "qwen2.safetensors"),
    "vae": (VAE, "minimax_h3_video_vae_fp16.safetensors"),
    "loras": (FAST, EXTRA_LORA),
}


class GraphBuilder:
    def __init__(self, prefix):
        self.prefix = prefix
        self.nodes = {}

    def node(self, class_type, **inputs):
        key = f"{self.prefix}{len(self.nodes) + 1}"
        self.nodes[key] = {"class_type": class_type, "inputs": inputs}
        return GraphLink(key)

    def finalize(self):
        return self.nodes


class GraphLink:
    def __init__(self, key):
        self.key = key

    def out(self, index):
        return [self.key, index]


MODULES = {
    "folder_paths": module("folder_paths", get_filename_list=lambda key: list(CATALOG[key])),
    "nodes": module("nodes", NODE_CLASS_MAPPINGS={"MiniMaxH3ImageConditioning": object}),
    "comfy_api": module("comfy_api"),
    "comfy_api.latest": module("comfy_api.latest", io=io),
    "comfy": module("comfy"),
    "comfy.samplers": module("comfy.samplers", KSampler=type("KSampler", (), {
        "SAMPLERS": ["euler", "lcm", "dpmpp_2m"], "SCHEDULERS": ["simple", "normal", "karras"],
    })),
    "comfy_execution": module("comfy_execution"),
    "comfy_execution.graph_utils": module("comfy_execution.graph_utils", GraphBuilder=GraphBuilder),
}
with patch.dict(sys.modules, MODULES):
    fixture = layout.load("sheet", "sheet_image_output", "sheet_image", "render_image", package="h3_image_sheet_graph_test")
    sheet = fixture.sheet_image
    output = fixture.sheet_image_output
    render = fixture.render_image
    FIXTURE_MODULES = {key: value for key, value in sys.modules.items() if key.startswith(fixture.__name__)}


def node_types(graph):
    found = defaultdict(list)
    for key, node in graph.items():
        found[node["class_type"]].append((key, node["inputs"]))
    return found


class SheetGraphTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(sys.modules, {**MODULES, **FIXTURE_MODULES}))
        self.reference = self.enterContext(patch.object(sheet, "_reference", return_value=(REFERENCE, "LoadImage", (640, 480))))
        self.weights_check = self.enterContext(patch.object(render, "check"))
        self.vision_check = self.enterContext(patch.object(render, "check_vision"))

    def build(self, settings=None, models=None, **reference_edit):
        body = {"reference": REFERENCE, "settings": settings or {}, "models": models or {}, **reference_edit}
        graph, plan = sheet.build(body)
        return graph, plan, node_types(graph)

    def test_dimensions_and_prompts_match_the_nine_native_layouts(self):
        expected = {
            4: [(3072, 1312, 768), (2688, 1472, 672), (2560, 1600, 640)],
            8: [(4352, 1856, 1088), (3840, 2112, 960), (3584, 2240, 896)],
            16: [(6272, 2656, 1568), (5504, 3040, 1376), (5120, 3200, 1280)],
        }
        for megapixels, faces in product(expected, ("none", "angles", "expressions")):
            for (body, (width, height, face_height)) in zip(("short", "regular", "tall"), expected[megapixels]):
                with self.subTest(megapixels=megapixels, faces=faces, body=body):
                    plan = sheet.plan({"settings": {"megapixels": megapixels, "body": body, "faces": faces}})
                    self.assertEqual((plan["width"], plan["height"], plan["face_height"]),
                                     (width, height, face_height if faces != "none" else 0))
                    prompt = plan["prompt"]
                    directions = ("front view", "three-quarter view", "90-degree left-facing profile", "rear view")
                    indexes = [prompt.index(direction) for direction in directions]
                    self.assertEqual(indexes, sorted(indexes))
                    self.assertIn("Match the framing of <Picture 1>", prompt)
                    if faces == "none":
                        self.assertIsNone(plan["face_prompt"])
                    elif faces == "angles":
                        self.assertTrue(all(direction in plan["face_prompt"] for direction in directions))
                    else:
                        self.assertIn("Each portrait faces the camera", plan["face_prompt"])
                        self.assertIn("big, warm smile", plan["face_prompt"])
        customized = sheet.plan({"settings": {
            "framing": "full", "background": "an evenly lit grey studio.", "details": "Blue running shoes.",
            "faces": "expressions", "expressions": ["relaxed", "smiling", "squinting", "anxious"],
        }})
        self.assertIn("an evenly lit grey studio", customized["prompt"])
        self.assertIn("Blue running shoes", customized["prompt"])
        self.assertIn("whole body", customized["prompt"])
        self.assertIn("Far right: anxious.", customized["face_prompt"])
        self.assertIn("<Picture 1>", customized["face_prompt"])
        self.assertIn("<Picture 2>", customized["face_prompt"])

    def test_appearance_changes_match_the_prompts_fed_to_each_view_group(self):
        changes = "검정 원피스 수영복을 입히고 어깨를 조금 넓게.\nKeep the original face and haircut."
        for name, side, faces, speed in product(sheet.LAYOUTS, ("left", "right"),
                                                ("none", "angles", "expressions"), ("standard", "fast")):
            with self.subTest(layout=name, side=side, faces=faces, speed=speed):
                settings = {"layout": name, "portrait_side": side, "faces": faces, "speed": speed,
                            "background": "a grey studio", "details": "neutral shoes", "changes": changes}
                preview = sheet.plan({"settings": settings})
                _, actual, nodes = self.build(settings)
                self.assertEqual({key: actual[key] for key in preview}, preview)
                prompts = [entry["prompt"] for _, entry in nodes[sheet.still.CONDITIONING_NODE]]
                self.assertEqual(prompts, [preview[key] for key in ("prompt", "face_prompt") if preview[key]])
                for prompt in prompts:
                    self.assertEqual(prompt.count(changes), 1)
                    self.assertIn("consistently in every view", prompt)
                    self.assertIn("even where the original photo differs", prompt)
                    self.assertIn("only where consistent with those changes", prompt)
                    self.assertNotIn("Fully preserve the same", prompt)
                    self.assertIn("a grey studio", prompt)
                if preview["face_prompt"]:
                    self.assertIn("follow the changed appearance in <Picture 2>", prompts[1])

    def test_personal_prompt_chips_supply_only_their_authored_text(self):
        def chip(text):
            return ('<mmc-technique id="personal-prompt/example" instance="tc_example" '
                    'title="V29yZGluZw">' + text + '</mmc-technique>')
        description = "Dim background. " + "a" * 784
        settings = {"background": chip(description), "details": chip("Light boots"),
                    "changes": chip("Use a blue jacket"), "faces": "expressions",
                    "expressions": [chip("smiles"), "", "", ""],
                    "change_refs": {"pose": {"prompt": chip("Hands at sides")}}}
        plan = sheet.plan({"settings": settings})
        self.assertIn(description, plan["prompt"])
        self.assertIn("Light boots", plan["prompt"])
        self.assertIn("Use a blue jacket", plan["prompt"])
        self.assertIn("Hands at sides", plan["prompt"])
        self.assertIn("smiles", plan["face_prompt"])
        self.assertNotIn("mmc-technique", plan["prompt"] + plan["face_prompt"])
        self.assertNotIn("Wording", plan["prompt"] + plan["face_prompt"])

    def test_expression_change_uses_only_expression_and_overrides_main_expression_setting(self):
        settings = {"faces": "angles", "sheet_expression": "old preset",
                    "expression_refs": {"main": {"path": "old-expression.png"}},
                    "change_refs": {"outfit": {"path": "jacket.png"}, "body": {"prompt": "Broad shoulders"},
                                    "expression": {"path": "expression-edited.png", "prompt": "Subtle smile",
                                                   "crop": {"x": .1, "y": .2, "w": .8, "h": .7}}}}
        for photo in (True, False):
            if not photo:
                settings["change_refs"]["expression"].pop("path")
            preview = sheet.plan({"settings": settings})
            _, plan, nodes = self.build(settings)
            self.assertEqual(preview, {key: plan[key] for key in preview})
            fragment = preview["change_refs"][-1]
            self.assertEqual(fragment["picture"], 3 if photo else None)
            self.assertIn("Subtle smile", fragment["prompt"])
            self.assertIn("identity", fragment["prompt"])
            self.assertEqual(preview["prompt"].count(fragment["prompt"]), 1)
            self.assertNotIn("old preset", preview["prompt"])
            self.assertIsNone(preview["expression_refs"]["main"])
            self.assertIn("Keep the expression shown in the completed sheet", preview["face_prompt"])
            prompts = [entry["prompt"] for _, entry in nodes[sheet.still.CONDITIONING_NODE]]
            self.assertEqual(prompts, [preview["prompt"], preview["face_prompt"]])
            self.assertEqual([call.args[0]["reference"] for call in self.reference.call_args_list],
                             [REFERENCE, "jacket.png", *(["expression-edited.png"] if photo else [])])
            self.reference.reset_mock()
        self.assertIn("expression", sheet.capabilities()["change_reference_roles"])

    def test_blank_appearance_changes_keep_the_original_prompt_and_validate_limits(self):
        previous = sheet.plan({"settings": {"faces": "angles", "details": "Blue shoes"}})
        self.assertIn("Fully preserve the same", previous["prompt"])
        self.assertEqual(previous, sheet.plan({"settings": {"faces": "angles", "details": "Blue shoes", "changes": " \n "}}))
        for invalid in (None, 4, "x" * 2001, "null\x00byte"):
            with self.subTest(invalid=invalid), self.assertRaises(sheet.SheetError):
                sheet.plan({"settings": {"changes": invalid}})

    def test_only_active_sheet_lora_triggers_are_in_both_prompts(self):
        loras = [{"name": EXTRA_LORA, "strength": .65, "triggers": ["StudioLight", "studiolight", " Tailor "]},
                 {"name": "disabled.safetensors", "enabled": False, "triggers": ["DisabledWord"]},
                 {"name": "zero.safetensors", "strength": 0, "triggers": ["ZeroWord"]}]
        settings = {"faces": "angles", "loras": loras, "changes": "Change to a green jacket."}
        preview = sheet.plan({"settings": settings})
        _, actual, nodes = self.build(settings)
        for name in ("prompt", "face_prompt"):
            self.assertEqual(preview[name], actual[name])
            self.assertTrue(actual[name].startswith("StudioLight, Tailor, "))
            self.assertNotIn("DisabledWord", actual[name])
            self.assertNotIn("ZeroWord", actual[name])
        self.assertEqual([entry["lora_name"] for _, entry in nodes["ContinuityH3ImageLoRA"]], [EXTRA_LORA])

    def test_native_nodes_share_model_and_take_the_entire_clean_sheet_reference(self):
        for faces in ("none", "angles", "expressions"):
            with self.subTest(faces=faces):
                graph, plan, nodes = self.build({"faces": faces, "seed": 9, "save_views": True, "include_photo": True})
                self.assertEqual(len(nodes["UNETLoader"]), 1)
                self.assertEqual(len(nodes["CLIPLoader"]), 1)
                self.assertEqual(len(nodes["VAELoader"]), 1)
                self.assertEqual(nodes["UNETLoader"][0][1]["unet_name"], MODEL)
                self.assertEqual(nodes["CLIPLoader"][0][1]["clip_name"], CLIP)
                self.assertEqual(nodes["VAELoader"][0][1]["vae_name"], VAE)
                has_faces = faces != "none"
                save, = [inputs for _, inputs in nodes[output.OUTPUT_NODE]]
                self.assertEqual(save["run_name"], plan["name"])
                self.assertTrue(save["save_views"])
                self.assertTrue(save["include_photo"])
                self.assertEqual("faces" in save, has_faces)
                conditions = [inputs for _, inputs in nodes[sheet.still.CONDITIONING_NODE]]
                self.assertEqual(len(conditions), 1 + has_faces)
                self.assertEqual(conditions[0]["images.image_1"], save["source"])
                self.assertEqual(conditions[0]["height"], plan["height"])
                self.assertEqual(graph[save["sheet"][0]]["class_type"], "VAEDecode")
                if has_faces:
                    self.assertEqual(conditions[1]["images.image_1"], save["source"])
                    self.assertEqual(conditions[1]["images.image_2"], save["sheet"])
                    self.assertEqual(conditions[1]["height"], plan["face_height"])
                    self.assertEqual(graph[save["faces"][0]]["class_type"], "VAEDecode")
                for source in conditions:
                    self.assertEqual(source["width"], plan["width"])
                self.assertEqual([entry["noise_seed"] for _, entry in nodes["RandomNoise"]], [9] * len(conditions))
                self.assertFalse(any("MinimaxH3CharacterSheet" in item["class_type"] or "Video" in item["class_type"]
                                     or "Ref2VA" in item["class_type"] or item["class_type"].startswith("AUSBOSS")
                                     for item in graph.values()))
        self.assertEqual(self.weights_check.call_count, 3)
        self.assertEqual(self.vision_check.call_count, 3)

    def test_presets_represent_the_same_geometry_and_order_in_capabilities_and_graph(self):
        expected = {
            "turnaround": (("front", "three-quarter-left", "profile-left", "back"),),
            "both-sides": (("front", "profile-left", "profile-right", "back"),),
            "front-angles": (("front", "three-quarter-left", "three-quarter-right"),),
            "six-views": (("front", "three-quarter-left", "profile-left"),
                          ("back", "three-quarter-right", "profile-right")),
        }
        capabilities = sheet.capabilities()
        self.assertEqual(capabilities["defaults"]["layout"], "turnaround")
        self.assertEqual({name: capabilities["layouts"][name]["view_rows"] for name in expected}, expected)
        for (layout, rows), megapixels, body, faces in product(
                expected.items(), (4, 8, 16), ("short", "regular", "tall"), ("none", "angles", "expressions")):
            with self.subTest(layout=layout, megapixels=megapixels, body=body, faces=faces):
                _, plan, nodes = self.build({"layout": layout, "body": body, "megapixels": megapixels, "faces": faces,
                                             "save_views": True})
                self.assertEqual(plan["layout"], layout)
                self.assertEqual(plan["view_rows"], rows)
                self.assertEqual(capabilities["render_sizes"][layout][body][megapixels],
                                 (plan["width"], plan["height"]))
                self.assertEqual(plan["width"] % (32 * len(rows[0])), 0)
                self.assertEqual(plan["height"] % (32 * len(rows)), 0)
                self.assertLessEqual(max(plan["width"], plan["height"]), 6272)
                self.assertAlmostEqual(plan["width"] * plan["height"] / 1048576, megapixels, delta=0.7)
                prompt = plan["prompt"]
                order = [prompt.index(sheet._VIEW_PROMPTS[view]) for row in rows for view in row]
                self.assertEqual(order, sorted(order))
                if len(rows) == 2:
                    self.assertIn("two rows of three with a clear horizontal gap", prompt)
                    self.assertLess(prompt.index("Top row"), prompt.index("Bottom row"))
                else:
                    self.assertIn("in a single row", prompt)
                save, = [inputs for _, inputs in nodes[output.OUTPUT_NODE]]
                self.assertEqual(save["layout"], layout)
                self.assertNotIn("portrait_side", save)
                self.assertNotIn("portrait_side", plan)
                conditions = [inputs for _, inputs in nodes[sheet.still.CONDITIONING_NODE]]
                self.assertEqual((conditions[0]["width"], conditions[0]["height"]), (plan["width"], plan["height"]))
                if faces == "none":
                    self.assertEqual((plan["face_width"], plan["face_height"]), (0, 0))
                    self.assertEqual(len(conditions), 1)
                else:
                    self.assertIn("Create four", plan["face_prompt"])
                    self.assertEqual(len(conditions), 2)
                    self.assertEqual(conditions[1]["width"], plan["face_width"])
                    self.assertEqual(conditions[1]["height"], plan["face_height"])
                    self.assertEqual(plan["face_width"], plan["width"])
                    self.assertLessEqual(abs(plan["face_width"] / 4 - plan["face_height"]), 16)

    def test_single_frontal_portrait_uses_one_pass_and_one_output_with_saved_multi_panel_options(self):
        layout = "front-face-portrait"
        self.assertEqual(sheet.capabilities()["layouts"][layout]["view_rows"], (("front",),))
        for mp, mode in product((4, 8, 16), ("angles", "expressions")):
            settings = {"layout": layout, "megapixels": mp, "faces": mode, "portrait_side": "right",
                        "framing": "full", "save_views": True, "include_photo": True,
                        "sheet_expression": "lips gently closed", "change_refs": {"pose": {"prompt": "relaxed"}},
                        "expression_refs": {"faces": [{"path": "unused.png"}, None, None, None]}}
            preview = sheet.plan({"settings": settings})
            _, result, nodes = self.build(settings)
            self.assertEqual(preview, {key: result[key] for key in preview})
            self.assertEqual((preview["view_rows"], preview["aspect_ratio"]), ((("front",),), "2:3"))
            width, height = preview["width"], preview["height"]
            self.assertEqual((width % 32, height % 32, width * 3 - height * 2), (0, 0, 0))
            self.assertAlmostEqual(width * height / 1048576, mp, delta=.7)
            self.assertEqual((preview["face_prompt"], preview["face_height"], preview["expression_refs"]["faces"]),
                             (None, 0, []))
            (_, condition), = nodes[sheet.still.CONDITIONING_NODE]
            self.assertEqual((condition["width"], condition["height"], condition["prompt"]),
                             (width, height, preview["prompt"]))
            self.assertIn("exactly one frontal face close-up", condition["prompt"])
            self.assertIn("lips gently closed", condition["prompt"])
            self.assertNotIn("rotating the viewpoint", condition["prompt"])
            (_, save), = nodes[output.OUTPUT_NODE]
            self.assertEqual((save["layout"], save["save_views"], save["include_photo"]), (layout, False, False))
            self.assertNotIn("faces", save)
            self.assertNotIn("portrait_side", save)
            self.assertEqual(settings["faces"], mode)

    def test_wide_presets_have_fixed_canvas_and_ordered_full_body_views_on_either_side(self):
        wide_layouts = {
            "wide-turnaround": ("Wide turnaround", "16:9", 1.3, ("front", "profile-right", "back")),
            "wide-front-angles": ("Wide front angles", "3:2", 2.5, ("front", "three-quarter-left", "profile-left")),
        }
        capabilities = sheet.capabilities()
        self.assertEqual(capabilities["defaults"]["portrait_side"], "left")
        self.assertEqual(capabilities["view_labels"]["portrait"], "Face close-up")
        for layout, (label, aspect, weight, views) in wide_layouts.items():
            self.assertEqual(capabilities["layouts"][layout], {
                "label": label, "aspect_ratio": aspect, "portrait_weight": weight, "view_rows": (views,),
            })
            default = sheet.plan({"settings": {"layout": layout}})
            self.assertEqual(default["portrait_side"], "left")
            aspect_width, aspect_height = map(int, aspect.split(":"))
            for side, megapixels, framing, faces in product(("left", "right"), (4, 8, 16), ("source", "full"),
                                                          ("none", "angles", "expressions")):
                with self.subTest(layout=layout, side=side, megapixels=megapixels, framing=framing, faces=faces):
                    settings = {"layout": layout, "portrait_side": side, "megapixels": megapixels,
                                "framing": framing, "faces": faces, "save_views": True}
                    graph, plan, nodes = self.build(settings)
                    narrow = sheet.plan({"settings": {**settings, "body": "short"}})
                    tall = sheet.plan({"settings": {**settings, "body": "tall"}})
                    self.assertEqual(plan["view_rows"], (views,))
                    self.assertEqual(plan["portrait_side"], side)
                    self.assertEqual(plan["aspect_ratio"], aspect)
                    self.assertEqual(plan["portrait_weight"], weight)
                    self.assertEqual(plan["width"] % 32, 0)
                    self.assertEqual(plan["height"] % 32, 0)
                    self.assertEqual(plan["width"] * aspect_height, plan["height"] * aspect_width)
                    self.assertLessEqual(plan["width"] * plan["height"], megapixels * 1048576)
                    self.assertGreater((plan["width"] + aspect_width * 32) * (plan["height"] + aspect_height * 32),
                                       megapixels * 1048576)
                    self.assertEqual((narrow["width"], narrow["height"]), (plan["width"], plan["height"]))
                    self.assertEqual((tall["width"], tall["height"]), (plan["width"], plan["height"]))
                    prompt = plan["prompt"]
                    portrait = prompt.index(f"On the far {side}, one large full-height frontal head-and-shoulders close-up")
                    order = [prompt.index(sheet._VIEW_PROMPTS[view]) for view in views]
                    self.assertEqual(order, sorted(order))
                    if side == "left":
                        self.assertLess(portrait, order[0])
                    else:
                        self.assertGreater(portrait, order[-1])
                    for content in ("exactly four separate full-height panels", "from head to shoes",
                                    "ordered from left to right", "without stretching", "No overlapping subjects",
                                    f"{weight:g} times as wide"):
                        self.assertIn(content, prompt)
                    self.assertNotIn("Match the framing", prompt)
                    save, = [inputs for _, inputs in nodes[output.OUTPUT_NODE]]
                    self.assertEqual(save["portrait_side"], side)
                    self.assertEqual(save["layout"], layout)
                    self.assertTrue(save["save_views"])
                    conditions = [inputs for _, inputs in nodes[sheet.still.CONDITIONING_NODE]]
                    self.assertEqual(conditions[0]["prompt"], prompt)
                    self.assertEqual((conditions[0]["width"], conditions[0]["height"]), (plan["width"], plan["height"]))
                    if faces == "none":
                        self.assertEqual(len(conditions), 1)
                        self.assertNotIn("faces", save)
                    else:
                        self.assertEqual(conditions[1]["images.image_1"], save["source"])
                        self.assertEqual(conditions[1]["images.image_2"], save["sheet"])
                        self.assertEqual(conditions[1]["width"], plan["width"])
                        self.assertAlmostEqual(conditions[1]["height"], plan["width"] / 4, delta=16)
                        self.assertEqual(graph[save["faces"][0]]["class_type"], "VAEDecode")
                        self.assertIn("Create four square", conditions[1]["prompt"])

    def test_portrait_side_does_not_change_an_existing_nonwide_preset(self):
        for layout in ("turnaround", "both-sides", "front-angles", "six-views"):
            with self.subTest(layout=layout):
                left = sheet.plan({"settings": {"layout": layout, "portrait_side": "left"}})
                right = sheet.plan({"settings": {"layout": layout, "portrait_side": "right"}})
                self.assertEqual(left, right)
                self.assertNotIn("portrait_side", right)

    def test_sampler_speed_cleanup_and_faces_cross_matrix(self):
        for speed, grain, faces in product(("standard", "fast"), ("off", "light", "medium", "strong"),
                                            ("none", "angles", "expressions")):
            with self.subTest(speed=speed, grain=grain, faces=faces):
                _, _, nodes = self.build({"speed": speed, "grain": grain, "faces": faces})
                passes = 1 if faces == "none" else 2
                cleanup_steps = {"off": 0, "light": 2, "medium": 3, "strong": 3}[grain]
                cleanup = speed == "standard" and bool(cleanup_steps)
                sigmas = ((1.0, 0.923077, 0.0) if speed == "fast" else sheet.still.OFFICIAL_IMAGE_SIGMAS)
                self.assertEqual([tuple(map(float, node["sigmas"].split(","))) for _, node in nodes["ManualSigmas"]],
                                 [sigmas] * passes)
                self.assertEqual([node["sampler_name"] for _, node in nodes["KSamplerSelect"]], ["euler"] * passes)
                self.assertEqual(len(nodes["SamplerCustomAdvanced"]), passes * (2 if cleanup else 1))
                self.assertEqual(len(nodes["DisableNoise"]), passes if cleanup else 0)
                self.assertEqual(len(nodes["SamplerCustom"]), passes if cleanup else 0)
                self.assertEqual([entry["step"] for _, entry in nodes["SplitSigmas"]],
                                 [5 - cleanup_steps, cleanup_steps] * passes if cleanup else [])
                self.assertEqual([entry["s_noise"] for _, entry in nodes["SamplerLCM"]],
                                 [0.8 if grain == "strong" else 0.95] * passes if cleanup else [])
                self.assertTrue(all(node["cfg"] == 1 and node["add_noise"] is False
                                    for _, node in nodes["SamplerCustom"]))
                self.assertEqual([node["lora_name"] for _, node in nodes["ContinuityH3ImageLoRA"]],
                                 [FAST] if speed == "fast" else [])

    def test_sampling_previews_and_graph_match_official_custom_and_fast_paths(self):
        capability = sheet.capabilities()["sampling"]
        self.assertEqual(capability["step_presets"], [6, 8])
        self.assertEqual(capability["row"], sheet.still.PRESTAGE_ROW)
        self.assertEqual(capability["legacy_row"], sheet.still.H3IMAGE_ROW)
        self.assertTrue(capability["grain_custom_sigmas"])
        self.assertEqual(capability["grain_lcm_steps"], 8)
        self.assertEqual(capability["exact_sigmas"], sheet.still.prestage_sampling()["exact_sigmas"])
        self.assertEqual(capability["choices"]["sampler_name"], ["euler", "lcm", "dpmpp_2m"])
        source = sheet.still.OFFICIAL_IMAGE_SIGMAS
        for (steps, exact_enabled, sampler, cfg, grain, speed, faces, scheduler) in product(
                (4, 6, 8), (True, False), ("lcm", "euler", "dpmpp_2m"), (1, 2.5),
                ("off", "light", "medium", "strong"), ("standard", "fast"), ("none", "angles"),
                ("simple", "normal", "karras")):
            with self.subTest(steps=steps, exact=exact_enabled, sampler=sampler, cfg=cfg,
                              grain=grain, speed=speed, faces=faces, scheduler=scheduler):
                settings = {"sampling": {"steps": steps, "cfg": cfg, "sampler_name": sampler, "scheduler": scheduler,
                                         "exact_image_sigmas": exact_enabled},
                            "grain": grain, "speed": speed, "faces": faces, "seed": 9}
                graph, dimensions, nodes = self.build(settings)
                report = sheet.plan({"settings": settings})["sampling"]
                self.assertEqual(dimensions["sampling"], report)
                passes = 1 if faces == "none" else 2
                if speed == "fast":
                    self.assertEqual(report, {"steps": 2, "cfg": 1, "sampler_name": "euler", "scheduler": None,
                                              "official_sigmas": False, "grain": "off"})
                    self.assertEqual(len(nodes["SamplerCustomAdvanced"]), passes)
                    self.assertEqual([tuple(map(float, node["sigmas"].split(","))) for _, node in nodes["ManualSigmas"]],
                                     [(1.0, 0.923077, 0.0)] * passes)
                    continue

                exact = steps == 6 and exact_enabled
                chosen = "euler" if exact and sampler == "dpmpp_2m" else sampler
                cleanup = steps == 6 and chosen == "euler" and cfg == 1 and grain != "off"
                lcm_cleanup = steps == 8 and chosen == "lcm" and grain != "off"
                self.assertEqual(report, {"steps": steps, "cfg": cfg, "sampler_name": chosen,
                                          "scheduler": None if exact else scheduler, "official_sigmas": exact,
                                          "grain": grain if cleanup or lcm_cleanup else "off"})
                if lcm_cleanup:
                    for kind in ("ManualSigmas", "KSampler", "KSamplerSelect", "SamplerLCM", "SplitSigmas",
                                 "SamplerCustomAdvanced", "DisableNoise"):
                        self.assertFalse(nodes[kind])
                    for kind in ("BasicScheduler", "ContinuityH3ImageSheetLCM", "SamplerCustom", "VAEDecode"):
                        self.assertEqual(len(nodes[kind]), passes)
                    cleanup_steps, amplitude = {"light": (2, 0.95), "medium": (3, 0.95), "strong": (3, 0.8)}[grain]
                    for index, (sampler_id, sampler_node) in enumerate(nodes["ContinuityH3ImageSheetLCM"]):
                        self.assertEqual(sampler_node, {"cleanup_steps": cleanup_steps, "amplitude": amplitude})
                        scheduler_id, scheduler_node = nodes["BasicScheduler"][index]
                        self.assertEqual((scheduler_node["scheduler"], scheduler_node["steps"],
                                          scheduler_node["denoise"]), (scheduler, 8, 1.0))
                        pass_id, pass_node = nodes["SamplerCustom"][index]
                        self.assertEqual(pass_node["model"], scheduler_node["model"])
                        self.assertEqual(pass_node["sampler"], [sampler_id, 0])
                        self.assertEqual(pass_node["sigmas"], [scheduler_id, 0])
                        self.assertEqual((pass_node["cfg"], pass_node["noise_seed"], pass_node["add_noise"]),
                                         (cfg, 9, True))
                        self.assertEqual(graph[pass_node["negative"][0]]["class_type"], "ConditioningZeroOut")
                        self.assertEqual(nodes["VAEDecode"][index][1]["samples"], [pass_id, 0])
                elif cleanup and not exact:
                    self.assertFalse(nodes["ManualSigmas"])
                    self.assertFalse(nodes["KSampler"])
                    self.assertEqual(len(nodes["BasicScheduler"]), passes)
                    self.assertEqual(len(nodes["SamplerLCM"]), passes)
                    self.assertEqual(len(nodes["SamplerCustomAdvanced"]), 2 * passes)
                    for index, (scheduler_id, scheduler_node) in enumerate(nodes["BasicScheduler"]):
                        self.assertEqual((scheduler_node["scheduler"], scheduler_node["steps"],
                                          scheduler_node["denoise"]), (scheduler, 6, 1.0))
                        (early_id, early), (middle_id, middle) = nodes["SplitSigmas"][2 * index:2 * index + 2]
                        (head_id, head), (_, tail) = nodes["SamplerCustomAdvanced"][2 * index:2 * index + 2]
                        cleanup_id, cleanup_node = nodes["SamplerCustom"][index]
                        self.assertEqual(early["sigmas"], [scheduler_id, 0])
                        self.assertEqual(middle["sigmas"], [early_id, 1])
                        self.assertEqual(head["sigmas"], [early_id, 0])
                        self.assertEqual(cleanup_node["sigmas"], [middle_id, 0])
                        self.assertEqual(cleanup_node["latent_image"], [head_id, 0])
                        self.assertEqual(tail["sigmas"], [middle_id, 1])
                        self.assertEqual(tail["latent_image"], [cleanup_id, 0])
                elif exact:
                    self.assertEqual([tuple(map(float, node["sigmas"].split(","))) for _, node in nodes["ManualSigmas"]],
                                     [source] * passes)
                    self.assertEqual([node["sampler_name"] for _, node in nodes["KSamplerSelect"]], [chosen] * passes)
                    if cleanup:
                        self.assertEqual(len(nodes["SamplerLCM"]), passes)
                        self.assertEqual(len(nodes["SamplerCustomAdvanced"]), 2 * passes)
                    else:
                        self.assertEqual(len(nodes["SamplerCustom"]), passes)
                        for _, node in nodes["SamplerCustom"]:
                            self.assertEqual((node["cfg"], node["noise_seed"]), (cfg, 9))
                            self.assertEqual(graph[node["negative"][0]]["class_type"], "ConditioningZeroOut")
                else:
                    self.assertEqual(len(nodes["KSampler"]), passes)
                    self.assertFalse(nodes["ManualSigmas"])
                    for _, node in nodes["KSampler"]:
                        self.assertEqual((node["sampler_name"], node["scheduler"], node["steps"], node["cfg"],
                                          node["seed"], node["denoise"]),
                                         (sampler, scheduler, steps, cfg, 9, 1.0))
                        self.assertEqual(graph[node["negative"][0]]["class_type"], "ConditioningZeroOut")

    def test_invalid_sheet_sampling_is_refused_before_graph_construction(self):
        for sampling in ([], "standard", {"steps": 0}, {"steps": 201}, {"steps": True}, {"cfg": None}, {"cfg": 31},
                         {"cfg": float("nan")}, {"sampler_name": "missing"}, {"scheduler": "missing"},
                         {"exact_image_sigmas": "yes"}):
            with self.subTest(sampling=sampling):
                with self.assertRaises(sheet.SheetError):
                    sheet.plan({"settings": {"sampling": sampling}})
                with self.assertRaises(sheet.SheetError):
                    self.build({"sampling": sampling})
        self.reference.assert_not_called()

    def test_reference_rotation_crop_and_scale_preserve_picture_proportions(self):
        self.reference.return_value = ("fixture.png [continuity-output]", "ContinuityLiftLoadImage", (640, 480))
        graph, _, nodes = self.build({"include_photo": True},
                                      crop={"x": 0.1, "y": 0.2, "w": 0.5, "h": 0.5, "turn": 90}, padding=16)
        self.assertEqual(nodes["ContinuityLiftLoadImage"][0][1]["image"], "fixture.png [continuity-output]")
        framed, = [link for _, link in nodes["ImageScale"]]
        width, height = framed["width"], framed["height"]
        self.assertAlmostEqual(width / height, 240 / 320, delta=0.002)
        canvas, = [link for _, link in nodes["EmptyImage"]]
        composition, = [link for _, link in nodes["ImageCompositeMasked"]]
        self.assertEqual(canvas["width"], width + 2 * composition["x"])
        self.assertEqual(canvas["height"], height + 2 * composition["y"])
        self.assertFalse(composition["resize_source"])
        save, = [link for _, link in nodes[output.OUTPUT_NODE]]
        self.assertEqual(graph[save["source"][0]]["class_type"], "ImageCompositeMasked")

    def test_prestage_weights_reach_each_loader_and_missing_paths_do_not_switch_to_a_namesake(self):
        slots = [("model", "diffusion_models", "UNETLoader", "unet_name"),
                 ("clip", "text_encoders", "CLIPLoader", "clip_name"), ("vae", "vae", "VAELoader", "vae_name")]
        catalog = {**CATALOG}
        selected = {}
        for field, folder, _, _ in slots:
            catalog[folder] = [*catalog[folder], rf"first\{field}.safetensors", rf"chosen\{field}.safetensors"]
            selected[field] = f"chosen/{field}.safetensors"
        with patch.object(MODULES["folder_paths"], "get_filename_list", side_effect=catalog.__getitem__):
            _, _, nodes = self.build({"loras": [{"name": EXTRA_LORA, "strength": .7}]}, selected, model_source="prestage")
            for field, _, node_type, argument in slots:
                self.assertEqual(nodes[node_type][0][1][argument], rf"chosen\{field}.safetensors")
            self.assertEqual(nodes["ContinuityH3ImageLoRA"][0][1]["strength_model"], .7)
            with self.assertRaisesRegex(sheet.SheetError, "installed MiniMax H3 Image clip"):
                self.build(models={**selected, "clip": "removed/clip.safetensors"}, model_source="prestage")

    def test_sheet_loras_use_native_catalog_entries_in_the_graph(self):
        windows = r"캐릭터\스타일\shared.safetensors"
        posix = "outfit/shared.safetensors"
        variants = [windows, posix, "other/shared.safetensors", FAST, EXTRA_LORA]
        catalog = {**CATALOG, "loras": variants}
        entries = [{"name": windows.replace("\\", "/"), "strength": .65, "triggers": ["wardrobe"]},
                   {"name": r"outfit\shared.safetensors", "strength": -.3},
                   {"name": EXTRA_LORA}, {"name": "missing.safetensors", "strength": 0},
                   {"name": "disabled.safetensors", "strength": .8, "enabled": False}]
        with patch.object(MODULES["folder_paths"], "get_filename_list", side_effect=lambda key: catalog[key]):
            graph, plan, nodes = self.build({"loras": entries, "faces": "angles"})
            self.assertEqual([(node["lora_name"], node["strength_model"])
                              for _, node in nodes["ContinuityH3ImageLoRA"]],
                             [(windows, .65), (posix, -.3), (EXTRA_LORA, 1)])
            patched = [nodes["ContinuityH3ImageLoRA"][-1][0], 0]
            for _, guider in nodes["BasicGuider"]:
                preview = graph[guider["model"][0]]
                self.assertEqual(preview["inputs"]["model"], patched)
            self.assertTrue(plan["prompt"].startswith("wardrobe, "))
            self.assertTrue(plan["face_prompt"].startswith("wardrobe, "))
            for row in [{"name": "shared.safetensors"},
                        {"name": "outfit/../other/shared.safetensors"},
                        {"name": posix, "strength": 100.1},
                        {"name": posix, "strength": "NaN"}]:
                with self.subTest(row=row), self.assertRaisesRegex(sheet.SheetError, "installed sheet LoRAs"):
                    self.build({"loras": [row]})

    def test_new_sheet_defaults_reach_the_plan_and_sampler(self):
        capabilities = sheet.capabilities()
        settings = capabilities["new_sheet_defaults"]
        self.assertEqual(settings["layout"], "wide-turnaround")
        self.assertEqual(settings["megapixels"], 16)
        self.assertEqual(settings["seed_mode"], "random")
        self.assertIsNone(settings["seed"])
        expected_sampling = {"steps": 8, "cfg": 1.0, "sampler_name": "lcm", "scheduler": "simple",
                             "official_sigmas": False, "grain": "off"}
        self.assertEqual(sheet.plan({"settings": settings})["sampling"], expected_sampling)
        with patch.object(sheet, "randbits", return_value=123456789):
            _, plan, nodes = self.build(settings)
        self.assertEqual((plan["width"], plan["height"], plan["seed"]), (5120, 2880, 123456789))
        self.assertEqual(plan["portrait_side"], "left")
        self.assertFalse(nodes["ManualSigmas"])
        _, sample = nodes["KSampler"][0]
        self.assertEqual([sample[key] for key in ("steps", "cfg", "sampler_name", "scheduler", "seed")],
                         [8, 1.0, "lcm", "simple", 123456789])
        legacy = sheet.plan({"settings": {}})
        self.assertEqual(legacy["layout"], "turnaround")
        self.assertTrue(legacy["sampling"]["official_sigmas"])

    def test_machine_defaults_apply_to_first_open_payload_only(self):
        existing = sheet.plan({"settings": {"megapixels": 4}})
        payload = sheet.capabilities({"megapixels": 8, "steps": 10})["new_sheet_defaults"]
        self.assertEqual((payload["megapixels"], payload["sampling"]["steps"]), (8, 10))
        graph, plan, nodes = self.build(payload)
        self.assertEqual(plan["sampling"]["steps"], 10)
        self.assertEqual(nodes["KSampler"][0][1]["steps"], 10)
        self.assertNotEqual((plan["width"], plan["height"]), (existing["width"], existing["height"]))
        self.assertEqual(sheet.capabilities()["new_sheet_defaults"]["megapixels"], 16)

    def test_model_candidates_and_lora_order_are_validated(self):
        catalog = sheet.capabilities()
        self.assertEqual(catalog["models"]["model"], [MODEL, LOW_MODEL, CUSTOM_MODEL])
        self.assertEqual(catalog["models"]["vae"], [VAE])
        self.assertEqual(catalog["models"]["clip"], [CLIP])
        self.assertEqual(catalog["models"]["fast_lora"], [FAST])
        _, _, nodes = self.build({"speed": "fast", "loras": [
            {"name": "ignored", "strength": 0.5, "enabled": False},
            {"name": EXTRA_LORA, "strength": 0.75},
        ]}, models={"model": LOW_MODEL})
        p_dmd, custom = nodes["ContinuityH3ImageLoRA"]
        self.assertEqual(p_dmd[1]["lora_name"], FAST)
        self.assertEqual(p_dmd[1]["strength_model"], 1.0)
        self.assertEqual(custom[1]["lora_name"], EXTRA_LORA)
        self.assertEqual(custom[1]["model"], [p_dmd[0], 0])
        for settings, models, hint in (
            ({"speed": "fast"}, {"fast_lora": "unknown.safetensors"}, "pDMD"),
            ({"speed": "fast"}, {"model": CUSTOM_MODEL}, "pDMD"),
            ({}, {"model": "minimax_h3_ref2va_pruned_int8.safetensors"}, "MiniMax H3 Image model"),
            ({}, {"vae": "minimax_h3_video_vae_fp16.safetensors"}, "MiniMax H3 Image vae"),
            ({"loras": [{"name": FAST}]}, {}, "Fast"),
            ({"loras": [{"name": "unknown.safetensors"}]}, {}, "installed sheet LoRAs"),
        ):
            with self.subTest(settings=settings, models=models), self.assertRaisesRegex(sheet.SheetError, hint):
                self.build(settings, models)
        with patch.object(sheet.still, "require_support", side_effect=ValueError("image graph unavailable")):
            self.assertFalse(sheet.capabilities()["available"])
            with self.assertRaisesRegex(ValueError, "image graph unavailable"):
                self.build()

    def test_invalid_dimensions_branch_flags_and_crop_are_rejected(self):
        for field, value in (
            ("megapixels", 12), ("body", "tiny"), ("faces", "both"), ("expressions", ["one"]),
            ("save_views", 1), ("seed", -1), ("speed", ""), ("grain", "sharp"), ("layout", "unknown"),
            ("portrait_side", "center"), ("portrait_side", None),
        ):
            with self.subTest(field=field), self.assertRaises(sheet.SheetError):
                sheet.plan({"settings": {field: value}})
        with self.assertRaises(ValueError):
            sheet.plan({"crop": {"w": 0}})
        with self.assertRaises(ValueError):
            sheet.plan({"padding": 1024})


if __name__ == "__main__":
    unittest.main()
