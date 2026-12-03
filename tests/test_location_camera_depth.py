"""Offline depth-preview checks. The estimator is replaced by a known image channel."""

import importlib
import io
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import layout
import numpy as np
from PIL import Image


class CameraDepth(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(sys.modules))
        layout.stub_server()
        self.models = ["elsewhere/model.safetensors", "nested/depth_anything_3_mono_large.safetensors"]
        sys.modules["folder_paths"] = types.SimpleNamespace(get_filename_list=lambda _: self.models)
        package = layout.load("guard", "projects", "project_video_outputs", package="location_camera_depth_test")
        directory = self.enterContext(tempfile.TemporaryDirectory())
        source = Path(directory, "source.jpg")
        exif = Image.Exif()
        exif[274] = 6
        Image.new("RGB", (18, 10), (153, 0, 0)).save(source, exif=exif)
        self.resolve = Mock(return_value=str(source))
        package.media = types.SimpleNamespace(resolve=self.resolve)
        package.bench = importlib.import_module(package.__name__ + ".bench")
        self.trace = Mock(side_effect=lambda frame, _op, _settings: frame)
        package.control = types.SimpleNamespace(trace=self.trace)
        self.gate = Mock(return_value=None)
        package.jobs = types.SimpleNamespace(refuse_if_busy=self.gate)
        self.route = importlib.import_module(package.__name__ + ".routes.location_camera_depth")

    def test_source_orientation_model_and_depth_channel(self):
        response = self.route._depth_image("source.jpg")
        self.assertEqual(response.status, 200)
        with Image.open(io.BytesIO(response.body)) as result:
            self.assertEqual((result.mode, result.size), ("L", (10, 18)))
            self.assertGreater(result.getpixel((0, 0)), 140)
        self.assertEqual(self.trace.call_args.args[2]["model"], self.models[1])
        self.assertEqual(self.trace.call_args.args[0].dtype, np.uint8)

    def test_depth_matches_the_preframed_reference(self):
        response = self.route._depth_image("source.jpg", {"x": 0, "y": 0, "w": .5, "h": 1, "turn": 90})
        with Image.open(io.BytesIO(response.body)) as image:
            self.assertEqual(image.size, (9, 10))

    def test_missing_busy_and_simultaneous_requests_skip_inference(self):
        self.models.pop()
        self.assertEqual(self.route._depth_image("source.jpg").status, 204)
        self.models.append("depth_anything_3_base.safetensors")
        self.gate.return_value = self.route.web.Response(status=409)
        self.assertEqual(self.route._depth_image("source.jpg").status, 409)
        with self.route._preview_lock:
            self.assertEqual(self.route._depth_image("source.jpg").status, 409)
        self.trace.assert_not_called()

    def test_malformed_locators_and_resolver_rejection(self):
        for name in ("../source.png", "/outside.png", "C:/photo.png", 4, " ", "x\x00photo"):
            with self.assertRaises(ValueError):
                self.route._depth_image(name)
        self.resolve.assert_not_called()
        self.resolve.side_effect = ValueError("unavailable project reference")
        with self.assertRaisesRegex(ValueError, "project reference"):
            self.route._depth_image("project-ref:other/missing.png")
        self.trace.assert_not_called()


if __name__ == "__main__":
    unittest.main()
