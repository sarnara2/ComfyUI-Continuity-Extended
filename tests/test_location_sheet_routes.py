"""Location sheet requests with a fake Comfy queue. No image or video generation."""
import asyncio
import importlib
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

import layout


class Request:
    def __init__(self, body, **headers):
        self.body = body
        self.headers = {"Host": "localhost:8188", "Content-Type": "application/json", **headers}

    async def json(self):
        return self.body


class LocationRoutes(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(sys.modules))
        self.handlers = layout.stub_server()
        self.server = sys.modules["server"].PromptServer.instance
        self.server.prompt_queue = Mock()
        self.server.number = 0
        self.directory = self.enterContext(tempfile.TemporaryDirectory())
        self.managed = self.enterContext(tempfile.TemporaryDirectory())
        sys.modules["folder_paths"] = types.SimpleNamespace(get_output_directory=lambda: self.directory)
        self.validation = AsyncMock(return_value=(True, None, ["save-high", "save-video"], {}))
        sys.modules["execution"] = types.SimpleNamespace(validate_prompt=self.validation)
        sys.modules["comfy.cli_args"] = types.SimpleNamespace(args=types.SimpleNamespace(multi_user=True))
        pkg = layout.load("jobs", "guard", "storage", "projects", "project_video_outputs",
                          package="location_sheet_route_test")
        sheet = importlib.import_module(f"{pkg.__name__}.location_sheet")
        self.plan = {"views": [{"id": "high", "node_id": "save-high"}], "video_node": "save-video"}
        self.graph = {"save-high": {}, "save-video": {}}
        self.graph_module = types.SimpleNamespace(
            OUTPUT_FOLDER=sheet.OUTPUT_FOLDER, LEGACY_OUTPUT_FOLDER=sheet.LEGACY_OUTPUT_FOLDER, view_order=sheet.view_order,
            build=Mock(return_value=(self.graph, self.plan)),
            capabilities=Mock(return_value={"available": True, "missing": [], "video_available": False, "video_missing": ["H3"]}))
        pkg.location_sheet = self.graph_module
        self.route = importlib.import_module(f"{pkg.__name__}.routes.location_sheet")
        self.enterContext(patch.object(self.route.outputs, "directory", return_value=self.managed))
        self.data = {"source": "source.png", "views": [{"id": "high", "prompt": ""}], "final_video": True}

    def call(self, handler, body, **headers):
        response = asyncio.run(self.handlers["/continuity/location_sheet/" + handler](Request(body, **headers)))
        return response.status, json.loads(response.text)

    def test_run_returns_real_prompt_id_and_separate_output_folder(self):
        first, second = [self.call("run", self.data)[1] for _ in range(2)]
        self.assertRegex(first["name"], r"^[a-f0-9]{32}$")
        self.assertNotEqual(first["name"], second["name"])
        queued, = self.server.prompt_queue.put.call_args.args
        self.assertEqual(queued[1], second["prompt_id"])
        self.assertEqual(queued[5], {})
        self.assertEqual(queued[2], self.graph)
        self.assertEqual(second["views"], self.plan["views"])
        self.assertEqual(second["video_node"], self.plan["video_node"])
        self.graph_module.build.assert_called_with(self.data, second["name"])

    def test_partial_validation_aborts_before_queueing_any_view(self):
        self.validation.return_value = (True, None, ["save-high"], {"sampler": {"errors": ["missing H3 weights"]}})
        status, body = self.call("run", self.data)
        self.assertEqual(status, 400)
        self.assertIn("save-video", body["error"])
        self.server.prompt_queue.put.assert_not_called()

    def test_capabilities_and_only_this_runs_recognized_files(self):
        self.assertEqual(self.call("capabilities", None)[1]["video_missing"], ["H3"])
        name = "f" * 32
        subfolder = "continuity/location_sheets/" + name
        folder = Path(self.directory, subfolder)
        self.assertEqual(self.call("results", {"name": name}), (200, {"files": []}))
        other = folder.with_name("a" * 32)
        other.mkdir(parents=True)
        (other / "side_00001_.png").touch()
        folder.mkdir()
        for filename in ("high_00001_.png", "video_00001_.mp4", "reverse_00001_.png", "custom-12_00001_.png",
                         "custom-2_00001_.png", "custom-100_00001_.png", "custom-01_00001_.png", "custom-1_00001_.mp4",
                         "rear-right_00003_.png", "eye-level_00001_.png", "unknown-left_00001_.png",
                         "source.png", "bad_00001_.png", "high_00002_.mp4", "video_00002_.png"):
            (folder / filename).touch()
        (folder / "side_00001_.png").mkdir()
        status, body = self.call("results", {"name": name})
        self.assertEqual(status, 200)
        self.assertEqual([row["view"] for row in body["files"]],
                         ["rear-right", "reverse", "eye-level", "high", "custom-2", "custom-12", "video"])
        self.assertEqual(body["files"][-1], {"kind": "video", "view": "video", "type": "output",
                                            "subfolder": subfolder, "filename": "video_00001_.mp4"})
        # Old receipts keep their original paths. New jobs under the managed
        # shelf stream both frame PNGs and the optional film with the same marker.
        current = "b" * 32
        shelf = self.graph_module.OUTPUT_FOLDER + "/" + current
        managed = Path(self.managed, shelf)
        managed.mkdir(parents=True)
        for filename in ("custom-1_00001_.png", "video_00001_.mp4"):
            (managed / filename).touch()
        status, current_rows = self.call("results", {"name": current})
        self.assertEqual(status, 200)
        self.assertEqual([r["view"] for r in current_rows["files"]], ["custom-1", "video"])
        for row in current_rows["files"]:
            self.assertEqual(row["subfolder"], shelf)
            self.assertIs(row["continuity_output"], True)
            self.assertEqual(Path(self.route.outputs.locate(shelf + "/" + row["filename"], managed=True)),
                             managed / row["filename"])
        self.server.prompt_queue.put.assert_not_called()

    def test_selected_capabilities_use_current_file_names(self):
        names = {"clip": "h3/selected.safetensors"}
        response = asyncio.run(self.route.selected_capabilities(Request({"models": names})))
        self.assertEqual(response.status, 200)
        self.graph_module.capabilities.assert_called_once_with(names)
        for payload in ([], {}, {"models": "wrong"}):
            self.assertEqual(asyncio.run(self.route.selected_capabilities(Request(payload))).status, 400)
        self.server.prompt_queue.put.assert_not_called()

    def test_gallery_reads_disk_across_shelves_pages_and_reopens_both_kinds(self):
        def page(cursor=None):
            request = types.SimpleNamespace(query={} if cursor is None else {"cursor": cursor})
            response = asyncio.run(self.handlers["/continuity/location_sheet/library"](request))
            return response.status, json.loads(response.text)

        self.assertEqual(page(), (200, {"files": [], "next_cursor": None}))
        self.assertEqual(page("../invalid")[0], 400)
        managed = Path(self.managed, self.graph_module.OUTPUT_FOLDER)
        legacy = Path(self.directory, self.graph_module.LEGACY_OUTPUT_FOLDER)
        first, second, empty = ("b" * 32, "a" * 32, "c" * 32)
        for shelf, name, filenames in [
            (managed, first, ["high_00001_.png"]),
            (legacy, first, ["high_00001_.png", "video_00001_.mp4"]),
            (legacy, second, ["reverse_00003_.png"]),
            (managed, empty, ["notes.txt", "video_00001_.png"]),
            (legacy, "unrelated", ["reverse_00003_.png"]),
        ]:
            run = shelf / name
            run.mkdir(parents=True)
            for filename in filenames:
                (run / filename).write_bytes(filename.encode())
            # Identical timestamps exercise the run-ID tiebreak on every page.
            os.utime(run, (10, 10))
        with patch.object(self.route, "_PAGE_RUNS", 1):
            status, one = page()
            self.assertEqual(status, 200)
            self.assertEqual([(row["run"], row["view"], row.get("continuity_output")) for row in one["files"]],
                             [(first, "high", True), (first, "video", None)])
            status, two = page(one["next_cursor"])
            self.assertEqual(status, 200)
            self.assertEqual([(row["run"], row["view"]) for row in two["files"]], [(second, "reverse")])
            self.assertIsNone(two["next_cursor"])
            current = self.call("results", {"name": first})[1]["files"]
            self.assertEqual(current, [{k: v for k, v in row.items() if k not in ("run", "run_mtime")}
                                       for row in one["files"]])
            self.assertTrue(all(r["run_mtime"] == 10 for r in one["files"]))
            for item in [*one["files"], *two["files"]]:
                root = self.managed if item.get("continuity_output") else self.directory
                saved = Path(root, item["subfolder"], item["filename"])
                self.assertEqual(saved.read_bytes(), item["filename"].encode())
        self.graph_module.build.assert_not_called()
        self.server.prompt_queue.put.assert_not_called()

    def test_request_errors_do_not_build_or_queue(self):
        self.assertEqual(self.call("run", self.data, Origin="https://unrelated.invalid")[0], 403)
        self.assertEqual(self.call("results", {}, **{"Content-Type": "text/plain"})[0], 415)
        self.assertEqual(self.call("run", [self.data])[0], 400)
        self.assertEqual(self.call("run", {**self.data, "client_id": {}})[0], 400)
        for name in ("../", "/etc", "a/b", None):
            self.assertEqual(self.call("results", {"name": name})[0], 400)
        self.graph_module.build.assert_not_called()
        self.server.prompt_queue.put.assert_not_called()

    def test_project_source_uses_authenticated_owner_during_build_and_execution(self):
        store = types.SimpleNamespace(owner="authenticated")
        auth = self.enterContext(patch.object(self.route.projects, "for_request", return_value=store))
        stores = self.route.project_video_outputs

        def build(body, name):
            self.assertIs(stores.store(), store)
            return self.graph, self.plan

        self.graph_module.build.side_effect = build
        data = {**self.data, "source": "project-ref:example", "owner": "spoofed", "client_id": "tab"}
        status, body = self.call("run", data)
        self.assertEqual(status, 200)
        self.assertTrue(auth.called)
        queued, = self.server.prompt_queue.put.call_args.args
        self.assertEqual(queued[3], {"client_id": "tab"})
        self.assertEqual(queued[5], {stores.QUEUE_OWNER: "authenticated"})
        runtime = self.enterContext(patch.object(self.route.projects, "runtime_store"))
        self.enterContext(patch.object(stores, "_queue_id", return_value=body["prompt_id"]))
        self.server.prompt_queue.get_current_queue_volatile.return_value = ([queued], [])
        stores.store()
        runtime.assert_called_with("authenticated", migrate=False)
        public = (*queued[:3], {stores.QUEUE_OWNER: "spoofed"}, queued[4], {})
        self.server.prompt_queue.get_current_queue_volatile.return_value = ([public], [])
        stores.store()
        runtime.assert_called_with(None, migrate=False)

    def test_only_guide_project_reference_uses_authenticated_owner(self):
        store = types.SimpleNamespace(owner="authenticated")
        auth = self.enterContext(patch.object(self.route.projects, "for_request", return_value=store))
        data = {**self.data, "owner": "untrusted", "views": [{"id": "custom-1", "guide": "project-ref:guide"}]}
        self.assertEqual(self.call("run", data)[0], 200)
        self.assertTrue(auth.called)
        queued, = self.server.prompt_queue.put.call_args.args
        self.assertEqual(queued[5], {self.route.project_video_outputs.QUEUE_OWNER: "authenticated"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
