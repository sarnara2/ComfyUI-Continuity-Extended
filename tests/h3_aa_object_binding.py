"""Receive serialized real Aa edits and intercept the installed H3 Image tokenizer call on CPU."""
import base64
import importlib
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace


def verify(base, cases):
    os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
    sys.path.insert(0, os.environ["COMFYUI_PATH"])
    import comfy.options

    sys.argv = ["aa-binding", "--cpu", "--base-directory", str(base)]
    comfy.options.enable_args_parsing()
    import folder_paths
    import nodes
    from PIL import Image
    from comfy_execution.graph_utils import GraphBuilder
    from comfy_extras.nodes_minimax_h3 import MiniMaxH3ImageConditioning
    import layout

    if root := os.environ.get("CONTINUITY_SOURCE_ROOT"):
        layout.PY_ROOT = str(Path(root) / "creator")
    pkg = layout.load("compile_image", package="aa_h3_binding")
    still = importlib.import_module(pkg.__name__ + ".families.h3image.still")
    input_dir = base / "input"
    input_dir.mkdir(exist_ok=True)
    folder_paths.set_input_directory(str(input_dir))
    colors = {"original.png":(255,0,0), "replacement.png":(0,0,255), "angled-source.png":(0,255,0),
              "projection.png":(255,255,0), "mask.png":(255,255,255)}
    assert cases["pngs"].keys() == colors.keys()
    for name, contents in cases["pngs"].items():
        (input_dir / name).write_bytes(base64.b64decode(contents, validate=True))

    def size(name):
        with Image.open(input_dir / name) as im:
            return im.size

    # In place of model weights, stop as soon as the actual conditioning
    # node hands the rendered prompt and ordered pixels to CLIP.tokenize.
    class TokenizerReached(Exception):
        pass

    class ClipProbe:
        def tokenize(self, prompt, *, images, picture_label):
            self.prompt = prompt
            self.pictures = [tuple(im[0, 0, 0, :3].mul(255).round().int().tolist()) for im in images]
            assert picture_label == "Picture %d: "
            raise TokenizerReached

        def encode_from_tokens_scheduled(self, *args):
            raise AssertionError("No text model may execute in this test.")

    reported = {}
    sampling = SimpleNamespace(seed=1, steps=8, cfg=1.0, sampler_name="lcm", scheduler="simple")
    original = "original.png"
    replacement = "replacement.png"
    angled = "angled-source.png"
    projection = "projection.png"
    fixture = {
        # setup: model-facing refs, init filename, denoise, replacement slot, output dimensions.
        "explicit-init": ([replacement], original, .65, 1, (2048,1024)),
        "edit-first": ([original,replacement], original, 1.0, 2, (2048,1024)),
        "two-refs": ([original,replacement], None, None, 2, (1024,1024)),
        "camera": ([angled,replacement], None, None, 2, (1024,1024)),
        "camera-edit": ([angled,replacement], angled, 1.0, 2, (1024,1824)),
        "camera-projection": ([projection,angled,replacement], angled, 1.0, 3, (1024,1824)),
        "camera-init": ([angled,replacement,original], angled, 1.0, 2, (1024,1824)),
        "camera-init-projected": ([projection,angled,replacement,original], projection, .65, 3, (1024,1824)),
        "masked-camera": ([original,angled], original, 1.0, 2, (2048,1024)),
    }
    for case in cases["rows"]:
        setup = case["setup"]
        expected_names, init, denoise, slot, canvas = fixture[setup]
        payload = still.compile_still(case["saved"], image_size_lookup=size)
        graph = GraphBuilder(prefix="aa.")
        still.emit_graph(graph, payload, sampling, None, ["clip", 0], ["vae", 0], ["model", 0], "test", "test")
        graph = graph.finalize()
        cond, = [node["inputs"] for node in graph.values() if node["class_type"] == "MiniMaxH3ImageConditioning"]
        slots = sorted(key for key in cond if key.startswith("images.image_"))
        names = [graph[cond[key][0]]["inputs"]["image"] for key in slots]
        assert names == expected_names, (setup, names)
        assert (case["displayed"]["width"], case["displayed"]["height"]) == canvas, case
        assert (cond["width"], cond["height"]) == canvas, (setup, cond)
        if init is None:
            assert payload.init is None
        else:
            assert payload.init["filename"] == init
            assert payload.init["denoise"] == denoise
        if denoise == .65:
            sampler, = [n["inputs"] for n in graph.values() if n["class_type"] == "KSampler"]
            encoded = graph[sampler["latent_image"][0]]
            scaled = graph[encoded["inputs"]["pixels"][0]]
            assert encoded["class_type"] == "VAEEncode" and scaled["class_type"] == "ImageScale"
            assert graph[scaled["inputs"]["image"][0]]["inputs"]["image"] == init
            assert sampler["denoise"] == denoise
        images = {key.removeprefix("images."):nodes.LoadImage().load_image(name)[0]
                  for key, name in zip(slots, names)}
        probe = ClipProbe()
        try:
            MiniMaxH3ImageConditioning.execute(clip=probe, prompt=cond["prompt"], width=cond["width"],
                                               height=cond["height"], images=images)
        except TokenizerReached:
            pass
        else:
            raise AssertionError("The H3 conditioning node did not submit the prompt to the tokenizer.")
        citation = f"<Picture {slot}>"
        replacement_prompt, _, camera_prompt = probe.prompt.partition("\n\n")
        assert replacement_prompt == case["preview"].replace(case["tag"], citation), probe.prompt
        if setup in {"camera-projection", "camera-init-projected"}:
            assert camera_prompt.startswith("Use <Picture 1> as the target camera composition of <Picture 2>.")
        elif setup.startswith("camera"):
            assert camera_prompt.startswith("Rephotograph <Picture 1> from the following camera viewpoint.")
        else:
            assert not camera_prompt
        assert probe.pictures == [colors[name] for name in expected_names], probe.pictures
        if setup in reported:
            assert reported[setup] == (probe.prompt, probe.pictures)
        reported[setup] = probe.prompt, probe.pictures
        print("PASS", setup, case["insertion"],
              case["tag"], "->", citation, "encoder files:", names, "prompt:", probe.prompt)
    assert len(cases["rows"]) == 17 and len(reported) == len(fixture)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="aa-h3-tokenizer-") as directory:
        verify(Path(directory), json.load(sys.stdin))
