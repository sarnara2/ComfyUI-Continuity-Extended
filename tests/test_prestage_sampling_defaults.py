"""Follow a PreStage queue request through sampler resolution without running any graph."""
import importlib
import json
import sys
import types
import unittest
from unittest.mock import patch

from test_h3_image_sheet_graph import fixture, MODULES, FIXTURE_MODULES


class SamplerResolved(Exception):
    pass


class PreStageDefaults(unittest.TestCase):
    def test_native_fallback_saved_rows_and_official_sigmas(self):
        # Stop before any media access or graph construction.
        unused = {name: types.ModuleType(name) for name in (
            fixture.__name__ + ".media", fixture.__name__ + ".core.emit")}
        with patch.dict(sys.modules, {**MODULES, **FIXTURE_MODULES, **unused}):
            ps = importlib.import_module(fixture.__name__ + ".prestage")
            resolve = ps.sampling.resolve
            def inspect(data, widgets, *, video_sigmas):
                sampler, _ = resolve(data, widgets, video_sigmas=video_sigmas)
                exact = ps.h3image.exact_sigma_sampler(sampler, data.get("exact_image_sigmas"))
                raise SamplerResolved(sampler.steps, sampler.seed, exact)

            previous = ps.h3image.PRESTAGE_ROW_UPGRADE["previous"]
            cases = [
                ("minimax", {}, 8, None),
                ("minimax", {"steps": 6}, 6, "lcm"),
                ("minimax", {"steps": 11}, 11, None),
                ("minimax", previous, 6, "lcm"),
                ("minimax", {**previous, "prestage_row_version": 1}, 20, None),
                ("krea2", {}, 52, None),
            ]
            with patch.object(ps.sampling, "resolve", side_effect=inspect), patch.object(
                    ps.settings, "load", return_value=ps.settings.DEFAULTS):
                for arch, row, steps, exact in cases:
                    with self.subTest(arch=arch, steps=steps), self.assertRaises(SamplerResolved) as actual:
                        ps.MiniMaxH3PreStage.execute(json.dumps({"arch": arch, "sampling": row}),
                                                   0, 52, 3.5, "euler", "simple")
                    self.assertEqual(actual.exception.args, (steps, 0, exact))


if __name__ == "__main__":
    unittest.main()
