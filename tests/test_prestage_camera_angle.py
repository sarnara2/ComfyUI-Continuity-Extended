"""Inspect H3 Image camera conditioning without opening a server or sampling."""
import copy
import importlib
import unittest

import layout

pkg = layout.load("compile_image", package="prestage_angle_tests")
still = importlib.import_module(pkg.__name__ + ".families.h3image.still")
pose = {"azimuth": 45, "elevation": 0, "distance": 1, "target_x": .5, "target_y": .5}


def angle(name, projected=True):
    return {"source": name, "pose": pose, "instruction": "Frame the same subject from its right.",
            **({"projection": {"filename": "composition.png"}} if projected else {})}


class CameraAngles(unittest.TestCase):
    def test_maximum_and_explicit_edges_and_legacy_api_fallback(self):
        for aspect in ("1:1", "16:9", "9:16"):
            data = {"arch": "minimax", "prompt": "A room", "aspect": aspect}
            canvas = pkg.compile_image.canvas_of(still)
            maximum = still.compile_still({**data, "short_edge": canvas["max_short_edge"]})
            selected = still.compile_still({**data, "short_edge": 1024})
            ratio = pkg.compile_image.ASPECT_PRESETS[aspect]
            legacy = still.compile_still(data)
            self.assertEqual((legacy.width, legacy.height),
                             pkg.compile_image.resolve_canvas(ratio, canvas["default_short_edge"], canvas))
            self.assertEqual((maximum.width, maximum.height),
                             pkg.compile_image.resolve_canvas(ratio, canvas["max_short_edge"], canvas))
            self.assertEqual(min(selected.width, selected.height), 1024)
            self.assertLessEqual(maximum.width * maximum.height, canvas["max_pixels"])

    def setUp(self):
        self.rows = [{"handle": "ref-1", "filename": "one.png"}, {"handle": "ref-2", "filename": "two.png",
                     "camera_angle": angle("two.png")}]
        self.data = {"arch": "minimax", "prompt": "@ref-1 and @ref-2, literal <Picture 2>.", "refs": self.rows}

    def test_projection_first_and_saved_request_unchanged(self):
        saved = copy.deepcopy(self.data)
        result = still.compile_still(self.data)
        self.assertEqual(result.refs, ["composition.png", "two.png", "one.png"])
        self.assertIn("<Picture 3> and <Picture 2>, literal <Picture 2>.", result.prompt)
        self.assertIn("Frame the same subject from its right.", result.prompt)
        self.assertEqual(self.data, saved)
        self.data["refined"] = {"body":"Refined @ref-1."}
        result = still.compile_still(self.data)
        self.assertIn("Refined <Picture 3>.", result.prompt)
        self.assertIn("Frame the same subject from its right.", result.prompt)

    def test_reverse_and_init_only_with_no_typed_prompt(self):
        row = {"filename": "frame.png", "denoise": .65, "camera_angle": angle("frame.png", False)}
        result = still.compile_still({"arch":"minimax", "init":row, "prompt":""}, lambda _: (640, 480))
        self.assertEqual(result.refs, ["frame.png"])
        self.assertEqual(result.init["denoise"], 1)
        self.assertIn("Rephotograph <Picture 1>", result.prompt)
        row["camera_angle"] = angle("frame.png")
        result = still.compile_still({"arch":"minimax", "init":row, "prompt":"Use @init."}, lambda _: (640, 480))
        self.assertEqual(result.refs, ["composition.png", "frame.png"])
        self.assertEqual(result.init["filename"], "composition.png")
        self.assertEqual(result.init["denoise"], .65)
        self.assertIn("Use <Picture 2>.", result.prompt)

    def test_off_replaced_and_masked_use_original_conditioning(self):
        untouched = copy.deepcopy(self.data)
        del untouched["refs"][1]["camera_angle"]
        original = still.compile_still(untouched)
        self.rows[1]["camera_angle"]["source"] = "previous.png"
        self.assertEqual(still.compile_still(self.data), original)
        self.rows[1]["camera_angle"] = angle("two.png")
        mask = {"handle":"mask", "role":"guide", "guide":"matte", "filename":"mask.png"}
        self.data["refs"].append(mask)
        untouched["refs"].append(mask)
        self.assertEqual(still.compile_still(self.data), still.compile_still(untouched))
        self.assertEqual(still.compile_still(self.data).refs, ["one.png", "two.png"])

    def test_full_reference_pool_omits_only_projection(self):
        self.rows.extend({"handle":f"r{n}", "filename":f"{n}.png"} for n in range(2,100))
        result = still.compile_still(self.data)
        self.assertEqual(len(result.refs), 100)
        self.assertEqual(result.refs[:2], ["two.png", "one.png"])
        self.assertIn("<Picture 2> and <Picture 1>, literal <Picture 1>.", result.prompt)

    def test_selected_camera_source_sets_canvas_for_edit_with_or_without_projection(self):
        def compare_size(filename):
            return (900, 1600) if filename == "two.png" else (1600, 900)
        for saved_init in (None, {"filename": "old-init.png", "denoise": .65}):
            for projected in (False, True):
                with self.subTest(init=saved_init, projected=projected):
                    self.rows[1]["camera_angle"] = angle("two.png", projected)
                    result = still.compile_still({**self.data, "short_edge": 1024, "init": saved_init,
                                                 "edit_first": saved_init is None}, compare_size)
                    self.assertEqual((result.width, result.height), (1024, 1824))
                    self.assertEqual(result.init["filename"], "composition.png" if projected and saved_init else "two.png")
                    self.assertEqual(result.init["denoise"], .65 if projected and saved_init else 1.0)

    def test_mask_uses_first_picture_geometry_even_with_explicit_init_and_camera(self):
        mask = {"handle":"mask", "role":"guide", "guide":"matte", "filename":"mask.png"}
        result = still.compile_still({**self.data, "short_edge": 1024,
            "init": {"filename": "old-init.png", "denoise": .65}, "refs": [mask, *self.rows]},
            lambda file: (1600, 900) if file == "one.png" else (900, 1600))
        self.assertEqual(result.refs[0], "one.png")
        self.assertEqual((result.width, result.height), (1824, 1024))
        self.assertNotIn("Frame the same subject", result.prompt)


if __name__ == "__main__":
    unittest.main()
