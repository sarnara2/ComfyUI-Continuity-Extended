"""BFS picture continuity across timeline, selected renders, and held takes. No generation."""

import copy
import tempfile
import unittest
from unittest.mock import patch

import layout

pkg = layout.load("storage", "compile", package="bfs_head_tests")
c = pkg.compile


def card(identity, guided=False, **fields):
    result = {"card_id": identity, "prompt": "Slow pan.", "duration_s": 5, **fields}
    if guided:
        result["aligned_guide"] = {
            "enabled": True, "asset": {"filename": identity + ".mp4", "kind": "video"},
        }
    return result


def piece(*cards):
    return {"family": "h3", "render": "chained", "segments": list(cards)}


class GuideHead(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(pkg.storage, "node_root", return_value=root))

    def test_guided_neighbors_and_grid(self):
        for width in (0, 5, 22, 39):
            with self.subTest(width=width):
                a, b = card("A", True), card("B", True, **{"continue": True, "feather": 39})
                b["aligned_guide"]["head_frames"] = width
                timeline = piece(a, b)
                original = copy.deepcopy(timeline)
                payload = c.timeline_payloads(timeline)[1]
                left, right = c.compile_timeline(timeline)
                windows = c.timeline_windows(timeline)
                self.assertEqual(right.guide_head_frames, width)
                self.assertEqual(right.continues, bool(width))
                self.assertEqual(windows[1].frames, windows[0].frames)
                self.assertEqual(right.seconds, left.seconds)
                self.assertEqual(right.frames, left.frames + width + (12 if width else 0))
                self.assertEqual((right.frames - 5) % 17, 0)
                self.assertEqual(right.frames - width - right.guide_head_padding, windows[1].frames)
                self.assertEqual(windows[1].sampled_at, windows[1].at - width)
                self.assertNotIn("head_frames", payload["request"]["aligned_guide"])
                self.assertEqual(timeline, original)

    def test_guided_start_and_independent_audio(self):
        timeline = piece(
            card("A"),
            card("B", True, continue_audio=True, **{"continue": True}),
            card("C", True, continue_audio=True, continue_from=1),
        )
        _, first, second = c.timeline_payloads(timeline)
        self.assertFalse(first["continue"])
        self.assertTrue(first["continue_audio"])
        self.assertEqual(second["guide_head_frames"], 22)
        self.assertNotIn("continue_from", second)
        self.assertEqual(second["continue_audio_from"], 0)
        self.assertFalse(c.compile_timeline(timeline)[1].continues)

    def test_linked_ordinary_choice_and_duplication(self):
        a = card("A", True)
        b = card("B", guide_seam={"source": "A", "mode": "bfs", "head_frames": 5})
        clone = card("clone", guide_seam={"source": "B", "mode": "bfs", "head_frames": 5})
        rows = c.compile_timeline(piece(a, b, clone, card("D")))
        self.assertEqual([r.guide_head_frames for r in rows], [0, 5, 5, 0])
        self.assertIsNone(rows[1].aligned_guide)
        stale = piece(a, card("Z"), b)
        self.assertFalse(c.compile_timeline(stale)[2].continues)
        b["guide_seam"]["mode"] = "normal"
        self.assertFalse(c.compile_timeline(piece(a, b))[1].continues)

    def test_held_donor_and_missing_predecessor(self):
        kept = card("A", True, hold=True, take={"filename": "take.mp4 [output]", "duration_s": 5})
        following = card("B", True)
        data = c.rendered_piece(piece(kept, following))
        self.assertEqual(c.timeline_payloads(data)[1]["guide_head_frames"], 22)
        del kept["take"]
        with self.assertRaisesRegex(c.CompileError, "previous guided card has no take"):
            c.rendered_piece(piece(kept, following))
        following["aligned_guide"]["head_frames"] = 0
        self.assertEqual(len(c.rendered_piece(piece(kept, following))["segments"]), 1)

    def test_source_length_and_extending_normal_card(self):
        short = card("A", True, duration_s=0.2)
        target = card("B", True)
        self.assertEqual(c.timeline_payloads(piece(short, target))[1]["guide_head_frames"], 5)
        ordinary = card("B", guide_seam={"source": "A", "mode": "bfs"})
        self.assertTrue(c.compile_timeline(piece(short, ordinary))[1].continues)
        with self.assertRaisesRegex(c.CompileError, "head must use"):
            target["aligned_guide"]["head_frames"] = 7
            c.timeline_payloads(piece(short, target))

    def test_inactive_options_do_not_change_the_request(self):
        donor = card("A", True)
        ordinary = card("B")
        expected = c.timeline_payloads(piece(donor, ordinary))
        for fields in ({"source": "other", "mode": "bfs"}, {"source": "A", "mode": "normal"}):
            self.assertEqual(c.timeline_payloads(piece(donor, {**ordinary, "guide_seam": fields})), expected)

    def test_sample_padding_does_not_pick_up_audio_from_the_following_card(self):
        data = piece(card("A", True), card("B", True), card("C"))
        third_start = c.timeline_windows(data)[2].at
        data["sound"] = [{"filename": "cue.wav", "at_s": third_start / 24, "out_s": 1}]
        _, b, third = c.timeline_payloads(data)
        self.assertNotIn("sound", b)
        self.assertEqual(third["sound"][0]["filename"], "cue.wav")

    def test_outgoing_clip_trim_and_explicit_start_frame(self):
        donor = card("A", True)
        target = card("B", True, duration_s=10)
        clip = {"kind": "clip", "filename": "after.mp4", "duration_s": 5,
                "continue": True, "feather": 73}
        timeline = piece(donor, target, clip)
        shot = c.compile_segment(c.timeline_payloads(timeline)[1])
        tail = shot.ends_feather + shot.guide_head_padding
        self.assertEqual(tail, 85)
        self.assertEqual(c.timeline_windows(timeline)[1].frames, shot.frames - 22 - tail)
        target["assets"] = [{"handle": "pic-1", "role": "first_frame", "kind": "image",
                             "filename": "first.png"}]
        with self.assertRaisesRegex(c.CompileError, "separate start frame"):
            c.compile_timeline(piece(donor, target))


if __name__ == "__main__":
    unittest.main()
