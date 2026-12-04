"""Compile and compare Ref2VA guide conditioning on CPU, without sampling."""

import json
import os
from dataclasses import replace
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import layout
from harness import died, passed, skip

comfy = Path(os.environ.get("COMFYUI_PATH", Path.home() / "ComfyUI"))
if not (comfy / "folder_paths.py").is_file():
    skip("set COMFYUI_PATH to a ComfyUI installation")
sys.path.insert(0, str(comfy))
sys.argv = ["test_h3_aligned_guide", "--cpu"]

import comfy.cli_args
import torch

comfy.cli_args.args.cpu = True
temporary = TemporaryDirectory(prefix="continuity-aligned-guide-")
comfy.cli_args.args.base_directory = temporary.name
comfy.cli_args.args.database_url = "sqlite:///:memory:"

import folder_paths
for kind in ("input", "output", "temp", "user"):
    target = Path(temporary.name) / kind
    target.mkdir(exist_ok=True)
    getattr(folder_paths, f"set_{kind}_directory")(str(target))

from comfy.ldm.minimax.model import PackedLayout
from comfy_extras import nodes_minimax_h3

pkg = layout.load("storage", package="aligned_guide_tests")
with patch.object(pkg.storage, "node_root", return_value=temporary.name):
    pkg = layout.load("compile", "encode", "timeline", "h3_segment", package="aligned_guide_tests")
compiler, encoder, timeline = pkg.compile, pkg.encode, pkg.timeline
from aligned_guide_tests.families.h3.repair_conditioning import repair_request
from aligned_guide_tests.families.h3.render import FAMILY
SOURCE = "continuity/guides/source.mp4"
GUIDE = {"enabled": True, "asset": {"filename": SOURCE, "kind": "video",
                                    "trim": {"start": 1, "end": 4}}}
REFERENCE = {"handle": "img-1", "kind": "image", "role": "reference", "filename": "face.png"}
SHOT = {"prompt": "A person follows the scene from @img-1", "duration_s": 3,
        "assets": [REFERENCE]}


class Clip:
    def tokenize(self, prompt, **kwargs):
        self.prompt = prompt
        self.items = kwargs.get("minimax_ref_items", [])
        return "tokens"

    def encode_from_tokens_scheduled(self, tokens):
        return [[torch.zeros(1, 7, 8), {}]]


class Vae:
    def encode(self, images):
        covered = steps = 0
        while covered < images.shape[0]:
            covered += encoder.FRAME_PER_TOKEN[steps % 5]
            steps += 1
        # Carry the first pixel through so the comparison detects a shifted
        # source window even if the tensor shape still matches.
        return images[0, 0, 0, 0].expand(1, 24, steps, images.shape[1] // 16,
                                          images.shape[2] // 16).clone()


class AlignedGuide(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(pkg.storage, "node_root", return_value=temporary.name))

    def registered(self):
        asset = {"handle": "ref-2", "role": "reference", "kind": "video",
                 "filename": SOURCE, "trim": {"start": 1, "end": 4}}
        face = {**REFERENCE, "handle": "ref-20"}
        return {**SHOT, "prompt": "Replace the person in @ref-2 with @subject.",
                "assets": [asset, face], "subjects": [{"handle": "subject", "from": ["ref-20"]}],
                "aligned_guide": {"enabled": True, "asset": dict(asset)}}

    def test_registered_source_in_chain_group_and_repair(self):
        shot = self.registered()
        for body in (shot["prompt"], "At the start of @ref-2, identify the woman. Replace her with @subject.",
                     "In @ref-2, replace the object with @ref-20."):
            with self.subTest(body=body):
                card = {**shot, "prompt": body}
                piece = {"assets": shot["assets"], "subjects": shot["subjects"],
                         "segments": [{key: value for key, value in card.items() if key not in ("assets", "subjects")}]}
                for req in (card, compiler.timeline_payloads(piece)[0]["request"],
                            compiler.single_payload(piece)["request"]):
                    saved = json.dumps(req, sort_keys=True)
                    normal = compiler.compile_request(req)
                    repair = compiler.compile_request(repair_request(req))
                    for compiled in (normal, repair):
                        self.assertIn("the guide video", compiled.body)
                        self.assertNotIn("@ref-2", compiled.body)
                        self.assertIn("<Picture 1>" if "@ref-20" in body else "<Subject 1>", compiled.body)
                        self.assertEqual([a.filename for a in compiled.ref_images], ["face.png"])
                        self.assertEqual(compiled.ref_videos, [])
                    self.assertEqual(normal.aligned_guide.filename, SOURCE)
                    self.assertIsNone(repair.aligned_guide)
                    self.assertEqual(json.dumps(req, sort_keys=True), saved)

    def test_source_boundaries_and_shared_roles(self):
        shot = self.registered()
        prompt = "In @ref-2, replace the person with @ref-20. <d>say @ref-2</d> foo@ref-2.org @ref-2_extra."
        compiled = compiler.compile_request({**shot, "prompt": prompt})
        self.assertIn("In the guide video", compiled.body)
        for actual in ("<Picture 1>", "<d>say @ref-2</d>", "foo@ref-2.org", "@ref-2_extra"):
            self.assertIn(actual, compiled.body)
        self.assertEqual(compiled.ref_videos, [])
        source = shot["assets"][0]
        for extra in ({"subjects": [{"handle":"subject", "from":["ref-20"], "motion":["ref-2"]}]},
                      {"soundscape": "Use the ambience of @ref-2."},
                      {"prompt":shot["prompt"] + "\noverall_soundscape: Use the ambience of @ref-2."},
                      {"assets": [{**source, "takes":"camera"}, shot["assets"][1]]}):
            with self.subTest(extra=extra):
                for each in (lambda x: x, repair_request):
                    compiled = compiler.compile_request(each({**shot, **extra}))
                    self.assertEqual([a.filename for a in compiled.ref_videos], [SOURCE])
                    self.assertIn("the guide video", compiled.body)
                    self.assertIn("<Subject 1>", compiled.body)

    def test_source_identity_mismatch_and_disabled(self):
        shot = self.registered()
        for changed in ({"filename":"other/path/source.mp4"}, {"trim":{"start":0,"end":1}}):
            with self.subTest(changed=changed):
                source = {**shot["assets"][0], **changed}
                bad = {**shot, "assets":[source, shot["assets"][1]]}
                for operation in (compiler.compile_request, repair_request):
                    with self.assertRaises(compiler.CompileError):
                        operation(bad)
        muted = {**shot, "assets":[{**shot["assets"][0], "enabled":False}, shot["assets"][1]]}
        for req in (muted, repair_request(muted)):
            compiled = compiler.compile_request(req)
            self.assertIn("the guide video", compiled.body)
            self.assertFalse(compiled.ref_videos)
        korean = {**shot, "prompt":"@ref-2에서 @ref-20을 적용. (S)@ref-20"}
        for req in (korean, repair_request(korean)):
            self.assertIn("the guide video에서 <Picture 1>을 적용. (S)<Picture 1>", compiler.compile_request(req).body)
        native = {**shot, "prompt":shot["prompt"] + " (S@subject,@ref-20)<d>Say @ref-2.</d>"}
        spoken = compiler.compile_request(native)
        ordinary_spoken = compiler.compile_request({**shot, "prompt":native["prompt"].replace(
            "in @ref-2", "in the guide video")})
        self.assertEqual(spoken.body, ordinary_spoken.body)
        self.assertIn("<d>Say @ref-2.</d>", spoken.body)
        disabled = {**shot, "aligned_guide":{**shot["aligned_guide"], "enabled":False}}
        ordinary = compiler.compile_request(disabled)
        self.assertIn("<Video 1>", ordinary.body)
        self.assertIsNone(ordinary.aligned_guide)
        self.assertEqual([a.filename for a in ordinary.ref_videos], [SOURCE])

    def test_registered_tag_arrives_as_aligned_keyframe_only_at_encoder(self):
        compiled = replace(compiler.compile_request(self.registered()), width=64, height=64)
        references = {"ref-20":{"image":torch.zeros(1, 64, 64, 3)}}
        clip = Clip()
        with patch.object(encoder, "_ref_key", return_value=None), \
             patch.object(encoder.reference_inputs, "safe_key", return_value=None), \
             patch.object(encoder.reference_inputs, "capture"), \
             patch.object(encoder.media, "load_video", return_value=(torch.zeros(42,64,64,3),None)) as load:
            positive, _ = encoder.encode(clip, Vae(), None, compiled, references)
        load.assert_called_once()
        self.assertTrue(clip.prompt.startswith("body_swap: subject_definitions:"))
        self.assertIn("the guide video with <Subject 1>", clip.prompt)
        self.assertEqual([item["type"] for item in clip.items], ["image"])
        guide, = positive[0][1]["minimax_keyframes"]
        self.assertEqual(guide["resolved_frame_index"], 0)

    def test_disabled_request_is_identical_and_has_no_source_stamp(self):
        piece = {"segments": [SHOT]}
        off = {"segments": [{**SHOT, "aligned_guide": {**GUIDE, "enabled": False}}]}
        self.assertEqual(compiler.timeline_payloads(piece), compiler.timeline_payloads(off))
        self.assertIsNone(compiler.compile_timeline(off)[0].aligned_guide)
        with patch.object(timeline.media, "resolve", side_effect=lambda name: name), \
             patch.object(timeline, "version_for_file", side_effect=lambda name: (name, 1)):
            self.assertEqual(timeline.stamps(piece), timeline.stamps(off))

    def test_active_guide_is_card_local_and_selects_ref2va(self):
        plain = {"prompt": "A bird crosses the sky", "duration_s": 3}
        piece = {"segments": [plain, {**plain, "aligned_guide": GUIDE}]}
        ordinary, guided = compiler.compile_timeline(piece)
        self.assertEqual(ordinary.checkpoint, "fl2va")
        self.assertFalse(ordinary.encodes_video())
        self.assertEqual((guided.mode, guided.checkpoint, guided.aligned_guide.filename),
                         ("REF2VA", "ref2va", SOURCE))
        self.assertTrue(guided.encodes_video())
        self.assertEqual(guided.labels, {})
        self.assertEqual(guided.frames, ordinary.frames)
        self.assertEqual(compiler.compile_single({"segments": [piece["segments"][1]]}).aligned_guide,
                         guided.aligned_guide)

    def test_bfs_trigger_is_local_to_the_active_aligned_guide(self):
        guided = self.registered()
        disabled = {**guided, "aligned_guide": {**guided["aligned_guide"], "enabled": False}}
        ordinary = {key: value for key, value in guided.items() if key != "aligned_guide"}
        ordinary_guide = {"handle": "gde-1", "role": "guide", "kind": "video",
                          "filename": "control-guide.mp4"}
        controlled = {**ordinary, "assets": [*ordinary["assets"], ordinary_guide]}
        self.assertIsNotNone(compiler.compile_request(controlled).guide)
        for name, request in (("ordinary", ordinary), ("disabled", disabled), ("control guide", controlled)):
            with self.subTest(name=name):
                self.assertNotIn("body_swap", compiler.compile_request(request).prompt.lower())
        piece = {"assets": guided["assets"], "subjects": guided["subjects"],
                 "segments": [{key: value for key, value in card.items() if key not in ("assets", "subjects")}
                              for card in (ordinary, guided)]}
        first, second = compiler.compile_timeline(piece)
        self.assertNotIn("body_swap", first.prompt.lower())
        self.assertTrue(second.prompt.startswith("body_swap: subject_definitions:"))

    def test_bfs_trigger_deduplicates_manual_and_lora_spelling(self):
        shot = self.registered()
        style = {"name": "style.safetensors", "triggers": ["FilmicLook"], "modes": ["ref2va"]}
        for manual in ("", "BODY_SWAP: "):
            for trigger in ("body_swap", "body_swap:"):
                with self.subTest(manual=manual, trigger=trigger):
                    swap = {"name": "character-swap.safetensors", "triggers": [trigger], "modes": ["ref2va"]}
                    compiled = compiler.compile_request({**shot, "loras": [swap, style],
                                                         "prompt": manual + shot["prompt"]})
                    self.assertTrue(compiled.prompt.startswith("body_swap: subject_definitions:"))
                    self.assertEqual(compiled.prompt.lower().count("body_swap"), 1)
                    self.assertEqual(compiled.prompt.count("FilmicLook"), 1)
                    self.assertTrue(compiled.body.startswith("FilmicLook, Replace"))

        disabled = {**shot, "aligned_guide": {**shot["aligned_guide"], "enabled": False},
                    "prompt": "BODY_SWAP: " + shot["prompt"], "loras": [style]}
        compiled = compiler.compile_request(disabled)
        self.assertIn("FilmicLook, BODY_SWAP: Replace", compiled.body)
        self.assertEqual(compiled.prompt.lower().count("body_swap"), 1)

    def test_bfs_trigger_after_global_prose_preserves_multiline_dialogue(self):
        shot = self.registered()
        dialogue = "<d>Read the next line.\n\nBODY_SWAP: is the file label.</d>"
        card = {"aligned_guide": shot["aligned_guide"], "duration_s": shot["duration_s"],
                "prompt": "BODY_SWAP: " + shot["prompt"] + " " + dialogue}
        piece = {"assets": shot["assets"], "subjects": shot["subjects"],
                 "prompt": "Preserve the surrounding scene.", "segments": [card]}
        compiled = compiler.compile_timeline(piece)[0]
        self.assertTrue(compiled.prompt.startswith("body_swap: subject_definitions:"))
        self.assertIn("Preserve the surrounding scene.", compiled.body)
        self.assertIn("Replace the person in the guide video with <Subject 1>.", compiled.body)
        self.assertIn(dialogue, compiled.body)
        self.assertEqual(compiled.prompt.lower().count("body_swap:"), 2)

    def test_bfs_legacy_prompt_override_receives_only_the_active_prefix(self):
        shot = self.registered()
        guide = shot["aligned_guide"]
        piece = {"assets": shot["assets"], "subjects": shot["subjects"]}
        template = ("subject_definitions:\n<Subject 1> is the person in <Picture 1>.\n\n"
                    "detailed_description:\nReplace the guide subject with <Subject 1>.")
        for manual in ("", "BODY_SWAP: "):
            with self.subTest(manual=manual):
                legacy = manual + template
                card = {"duration_s": shot["duration_s"], "prompt": shot["prompt"], "prompt_override": legacy}
                request = {**piece, "segments": [{**card, "aligned_guide": guide}]}
                active = compiler.timeline_payloads(request)[0]["prompt_override"]
                self.assertTrue(active.startswith("body_swap: subject_definitions:"))
                self.assertEqual(active.lower().count("body_swap:"), 1)
                self.assertIn("Replace the guide subject with <Subject 1>.", active)
                off = {**piece, "segments": [{**card, "aligned_guide": {**guide, "enabled": False}}]}
                inactive = compiler.timeline_payloads(off)[0]["prompt_override"]
                self.assertEqual(inactive, compiler.contextir.normalize_model_prompt(legacy))

    def test_bfs_template_preserves_sections_in_chain_and_onepass(self):
        shot = self.registered()
        card = {"aligned_guide": shot["aligned_guide"], "duration_s": shot["duration_s"],
                "prompt": "BODY_SWAP: subject_definitions:\n<Subject 1> has a yellow scarf.\n\n"
                          "summary:\nThe subject walks away.\n\n"
                          "detailed_description:\n" + shot["prompt"]}
        refined = {**card, "refined": {"fields": ["summary"],
                                      "sections": {"summary": "The replacement walks forward."}}}
        piece = {"assets": shot["assets"], "subjects": shot["subjects"],
                 "prompt": "BODY_SWAP: subject_definitions:\n<Subject 1> wears a silver pin."}
        for segment, summary in ((card, "The subject walks away."), (refined, "The replacement walks forward.")):
            request = {**piece, "segments": [segment]}
            for mode, compiled in (("chain", compiler.compile_timeline(request)[0]),
                                   ("onepass", compiler.compile_single(request))):
                with self.subTest(summary=summary, mode=mode):
                    self.assertTrue(compiled.prompt.startswith("body_swap: subject_definitions:"))
                    self.assertEqual(compiled.prompt.lower().count("body_swap:"), 1)
                    definitions, _, after = compiled.prompt.partition("summary:")
                    self.assertIn("yellow scarf", definitions)
                    self.assertIn("silver pin", definitions)
                    self.assertIn(summary, after.partition("detailed_description:")[0])

    def test_bfs_automatic_card_prompt_compiles_with_real_guide_and_replacement_labels(self):
        script = r"""
const S = await import(process.argv[1]);
const guide = { handle: "ref-17", role: "reference", kind: "video", filename: "guide.mp4" };
const photo = { handle: "ref-20", role: "reference", kind: "image", filename: "portrait.png" };
const cast = { handle: "subject_2", takes: "person", from: [photo.handle], description: "wearing a gray coat" };
const appended = "Keep the bicycle stationary in the background.";
const cases = [{ subjects: [cast] }, { subjects: [] }, { subjects: [cast], appended }].map(({ subjects, appended }) => {
  const piece = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", assets: [guide, photo],
    subjects, segments: [{ card_id: "guided", prompt: "", duration_s: 3 }] }));
  if (!S.setAlignedGuide(piece.segments[0], true, guide, piece)) throw Error("Failed to activate the guide");
  if (appended) piece.segments[0].prompt += "\n\n" + appended;
  return { data: JSON.parse(S.serializeTimelineForGeneration(piece)), appended };
});
console.log(JSON.stringify(cases));
"""
        cases = layout.run(script, Path(layout.js("state.js")).as_uri())
        labels = (("@subject_2", "<Subject 1>"), ("@ref-20", "<Picture 1>"), ("@subject_2", "<Subject 1>"))
        for case, (tag, model_label) in zip(cases, labels, strict=True):
            data, appended = case["data"], case.get("appended")
            with self.subTest(tag=tag, appended=bool(appended)):
                saved_card, = data["segments"]
                self.assertTrue(saved_card["prompt"].startswith(f"Replace the main person in @ref-17 with {tag}."))
                self.assertNotIn("bfs_swap_preset", saved_card)
                compiled = compiler.compile_timeline(data)[0]
                self.assertEqual(compiled.aligned_guide.filename, "guide.mp4")
                self.assertEqual([asset.filename for asset in compiled.ref_images], ["portrait.png"])
                self.assertFalse(compiled.ref_videos)
                self.assertTrue(compiled.prompt.startswith("body_swap: subject_definitions:"))
                self.assertEqual(compiled.prompt.count("body_swap:"), 1)
                self.assertNotIn("@ref-17", compiled.prompt)
                self.assertNotIn(tag, compiled.prompt)
                self.assertNotIn("<Video 1>", compiled.prompt)
                definitions, _, following = compiled.prompt.partition("summary:")
                summary = following.partition("retention_analysis:")[0]
                self.assertIn("<Picture 1>", definitions)
                self.assertIn(model_label, definitions)
                if tag == "@subject_2":
                    self.assertIn("wearing a gray coat", definitions)
                self.assertIn(f"Replace the main person in the guide video with {model_label}.", summary)
                self.assertIn(f"Replace the main person in the guide video with {model_label}.", compiled.body)
                self.assertIn("replacement references for the new person's identity, face", compiled.body)
                self.assertIn("source timing, pose, gestures", compiled.body)
                for term in ("hair", "clothing", "camera", "expressions", "flicker"):
                    self.assertIn(term, compiled.body.lower())
                if appended:
                    self.assertIn(appended, compiled.body)
                    self.assertNotIn(appended, definitions)

    def test_compiler_refuses_invalid_same_frame_and_shared_pass_inputs(self):
        guided = {**SHOT, "aligned_guide": GUIDE}
        with self.assertRaisesRegex(compiler.CompileError, "requires Ref2VA"):
            compiler.compile_request({**guided, "checkpoint": "fl2va"})
        with self.assertRaisesRegex(compiler.CompileError, "incoming video seam"):
            compiler.compile_request(guided, continues=True)
        first = {**REFERENCE, "role": "first_frame"}
        with self.assertRaisesRegex(compiler.CompileError, "separate start frame"):
            compiler.compile_request({**guided, "assets": [first]})
        with self.assertRaisesRegex(compiler.CompileError, "Choose a video"):
            compiler.compile_request({**SHOT, "aligned_guide": {"enabled": True}})
        with self.assertRaisesRegex(compiler.CompileError, "own generation pass"):
            compiler.compile_timeline({"segments": [SHOT, {**guided, "merge": True}]})
        with self.assertRaisesRegex(compiler.CompileError, "own generation pass"):
            compiler.compile_timeline({"segments": [guided, SHOT], "render": "single"})

    def test_refmod_requires_source_video_and_leaves_ordinary_refmod_usable(self):
        locator = "refmod:fixtures/saved-video"
        guide = {"enabled": True, "asset": {"kind": "video", "filename": locator}}
        with self.assertRaisesRegex(compiler.CompileError, "Choose the original video for BFS"):
            compiler.compile_request({**SHOT, "aligned_guide": guide})
        ordinary = {**SHOT, "prompt": "Follow @vid-1.", "assets": [
            {"kind": "video", "role": "reference", "filename": locator, "handle": "vid-1"},
        ], "aligned_guide": {**guide, "enabled": False}}
        self.assertEqual(compiler.compile_request(ordinary).ref_videos[0].filename, locator)

    def test_missing_guide_is_reported_before_graph_and_at_decode(self):
        guide = {"enabled": True, "asset": {"kind": "video", "filename": "missing-guide.mp4"}}
        payload = compiler.timeline_payloads({"segments": [{**SHOT, "aligned_guide": guide}]})[0]
        compiled = compiler.compile_segment(payload)
        with self.assertRaisesRegex(compiler.CompileError, "BFS guide video is unavailable"):
            FAMILY.compile(payload, None)
        with self.assertRaisesRegex(encoder.media.MediaError, "not in the input folder"):
            encoder._aligned_guide_keyframe(None, compiled, compiled.frames)
        # The source can disappear after graph expansion, including after
        # resolve() has returned a path to the video decoder.
        with patch.object(encoder.media, "_frames_at", side_effect=FileNotFoundError):
            with self.assertRaisesRegex(encoder.media.MediaError, "could not be found"):
                encoder._aligned_guide_keyframe(None, compiled, compiled.frames)
        with patch.object(encoder.media, "_frames_at", side_effect=ValueError("no video stream")):
            with self.assertRaisesRegex(encoder.media.MediaError, "has no video frames"):
                encoder._aligned_guide_keyframe(None, compiled, compiled.frames)
        self.assertIsNone(FAMILY.compile(compiler.timeline_payloads({"segments": [SHOT]})[0], None).aligned_guide)

    def test_new_source_version_invalidates_outer_and_segment_fingerprints(self):
        piece = {"segments": [{**SHOT, "aligned_guide": GUIDE}]}
        data = json.dumps(compiler.timeline_payloads(piece)[0], sort_keys=True)
        version = {SOURCE: 1}
        with patch.object(timeline.media, "resolve", side_effect=lambda name: name), \
             patch.object(timeline, "version_for_file", side_effect=lambda name: (name, version.get(name))):
            old = timeline.stamps(piece)
            old_segment = pkg.h3_segment.MiniMaxH3TimelineSegment.fingerprint_inputs(data)
            version[SOURCE] = 2
            self.assertIn((SOURCE, 2), timeline.stamps(piece))
            self.assertNotEqual(old, timeline.stamps(piece))
            self.assertNotEqual(old_segment, pkg.h3_segment.MiniMaxH3TimelineSegment.fingerprint_inputs(data))

    def test_full_canvas_guide_is_not_used_for_small_repair_passes(self):
        source = {**SHOT, "aligned_guide": GUIDE}
        self.assertEqual(repair_request(source), SHOT)
        self.assertIs(source["aligned_guide"], GUIDE)

    def test_native_first_frame_and_reference_order_in_local_and_ray_paths(self):
        native_guide = getattr(nodes_minimax_h3, "MiniMaxH3AddGuide", None)
        if not encoder.CORE_ANCHORS_ANYWHERE or native_guide is None:
            self.skipTest("native anchors are required for the Raylight comparison")
        active = replace(compiler.compile_request({**SHOT, "aligned_guide": GUIDE}), width=64, height=64)
        plain = replace(active, aligned_guide=None)
        references = {"img-1": {"image": torch.zeros(1, 64, 64, 3)}}
        frames = torch.linspace(0.2, 0.8, 42)[:, None, None, None].expand(42, 64, 64, 3)
        vae = Vae()
        for raylight in (False, True):
            with self.subTest(raylight=raylight), \
                 patch.object(encoder, "_ref_key", return_value=None), \
                 patch.object(encoder.reference_inputs, "safe_key", return_value=None), \
                 patch.object(encoder.reference_inputs, "capture"), \
                 patch.object(encoder.media, "load_video", return_value=(frames, None)) as load:
                ordinary, latent = encoder.encode(Clip(), vae, None, plain, references,
                                                  native_audio_seams=raylight)
                load.assert_not_called()
                self.assertNotIn("minimax_keyframes", ordinary[0][1])
                clip = Clip()
                guided, _ = encoder.encode(clip, vae, None, active, references,
                                           native_audio_seams=raylight)
                load.assert_called_once_with(SOURCE, want_audio=False, trim=(1, 4), crop=None,
                                             max_seconds=active.frames / encoder.FPS)
                self.assertEqual([item["type"] for item in clip.items], ["image"])
                self.assertEqual(active.labels, {"img-1": "<Picture 1>"})
                values = guided[0][1]
                self.assertEqual([ref["kind"] for ref in values["minimax_refs"]], ["image"])
                guide, = values["minimax_keyframes"]
                self.assertEqual(guide["resolved_frame_index"], 0)
                self.assertNotIn("audio_latent", guide)
                native = native_guide.execute(ordinary, latent, 0, vae=vae, image=frames)[0]
                torch.testing.assert_close(guide["latent"], native[0][1]["minimax_keyframes"][0]["latent"])
                video, audio = latent["samples"].tensors
                packing = PackedLayout(7, *video.shape[2:], audio.shape[-1],
                                       keyframes=values["minimax_keyframes"], refs=values["minimax_refs"])
                starts = {kind: packing.position_ids[start, 0].item()
                          for start, _, kind in packing.segments}
                self.assertEqual(starts["cond"], starts["video"])
                self.assertLess(starts["ref_img"], starts["cond"])

    def test_long_source_fits_card_and_end_frame_conflict_is_explicit(self):
        active = replace(compiler.compile_request({**SHOT, "aligned_guide": GUIDE}), width=64, height=64)
        frames = torch.zeros(active.frames + 20, 8, 8, 3)
        with patch.object(encoder.media, "load_video", return_value=(frames, None)):
            guide = encoder._aligned_guide_keyframe(Vae(), active, active.frames)
            self.assertEqual(encoder._frames_covered(guide["latent"].shape[2]), active.frames)
            with self.assertRaisesRegex(ValueError, "overlaps the end frame"):
                encoder._aligned_guide_keyframe(Vae(), replace(active, last_frame=active.ref_images[0]),
                                               active.frames)

    def test_previous_take_is_masked_and_current_guide_starts_at_delivered_frame_zero(self):
        vae = Vae()
        for count in (5, 22, 39):
            with self.subTest(count=count):
                compiled = compiler.compile_request({**SHOT, "aligned_guide": GUIDE}, continues=True,
                    feather=count, guide_head_frames=count)
                active = replace(compiled, width=64, height=64)
                visible = active.frames - count - active.guide_head_padding
                previous = torch.linspace(0.04, 0.15, count + 2)[:, None, None, None].expand(-1, 64, 64, 3)
                guide = torch.full((visible, 64, 64, 3), 0.8)
                previous_latent = torch.ones(1, 24, 30, 4, 4)
                refs = {"img-1": {"image": guide[:1]}, encoder.PREV_FRAME: {"image": previous},
                        encoder.PREV_LATENT: {"latent": previous_latent}}
                with patch.object(encoder, "_ref_key", return_value=None), \
                     patch.object(encoder.reference_inputs, "safe_key", return_value=None), \
                     patch.object(encoder.reference_inputs, "capture"), \
                     patch.object(encoder.media, "load_video", return_value=(guide, None)) as load:
                    cond, latent = encoder.encode(Clip(), vae, None, active, refs)
                    load.assert_called_once_with(SOURCE, want_audio=False, trim=(1, 4), crop=None,
                                                 max_seconds=visible / encoder.FPS)
                    kf, = cond[0][1]["minimax_keyframes"]
                    self.assertEqual(kf.get(encoder.FRAME_INDEX_KEY, kf["resolved_frame_index"]), count)
                    self.assertTrue(torch.allclose(kf["latent"], vae.encode(guide)))
                    frozen, audio_mask = latent["noise_mask"].unbind()
                    v, _ = latent["samples"].unbind()
                    inherited = vae.encode(previous[-count:])
                    steps = inherited.shape[2]
                    self.assertTrue(torch.equal(v[:, :, :steps], inherited))
                    self.assertTrue(frozen[:, :, :steps].eq(0).all() and frozen[:, :, steps:].eq(1).all())
                    self.assertTrue(audio_mask.eq(1).all())
                    if encoder.CORE_ANCHORS_ANYWHERE:
                        ray, target = encoder.encode(Clip(), vae, None, active, refs, native_audio_seams=True)
                        ray_key, = ray[0][1]["minimax_keyframes"]
                        self.assertEqual(ray_key["resolved_frame_index"], count)
                        self.assertTrue(torch.equal(target["noise_mask"].unbind()[0], frozen))
                    load.reset_mock()
                    normal = compiler.compile_request({"prompt": "The camera pans.", "duration_s": 3},
                        continues=True, feather=count, guide_head_frames=count)
                    normal = replace(normal, width=64, height=64)
                    cond, plain = encoder.encode(Clip(), vae, None, normal, refs)
                    self.assertNotIn("minimax_keyframes", cond[0][1])
                    load.assert_not_called()
                    self.assertTrue(torch.equal(plain["samples"].unbind()[0][:, :, :steps], inherited))

    def test_guide_window_does_not_cover_tail_anchor_or_grid_padding(self):
        active = compiler.compile_request({**SHOT, "aligned_guide": GUIDE}, continues=True, feather=22, guide_head_frames=22)
        active = replace(active, width=64, height=64, last_frame=active.ref_images[0])
        visible = active.frames - 22 - active.guide_head_padding
        with patch.object(encoder.media, "load_video", return_value=(torch.zeros(visible, 8, 8, 3), None)):
            with self.assertRaisesRegex(ValueError, "overlaps the end frame"):
                encoder._aligned_guide_keyframe(Vae(), active, active.frames)
        with patch.object(encoder.media, "load_video", return_value=(torch.zeros(1, 8, 8, 3), None)):
            guide = encoder._aligned_guide_keyframe(Vae(), active, active.frames)
            self.assertEqual(guide.get(encoder.FRAME_INDEX_KEY, guide["resolved_frame_index"]), 22)


if __name__ == "__main__":
    result = unittest.main(argv=[sys.argv[0]], exit=False).result
    if result.wasSuccessful():
        passed(f"{result.testsRun} aligned guide cases")
    else:
        died("aligned guide verification failed")
