"""Internal nodes for the Continuity sheet workspace."""

from comfy.k_diffusion import sampling as k_diffusion_sampling
from comfy.samplers import KSAMPLER
from comfy_api.latest import io

from . import sheet


class ContinuityLocationSheetVideoSave(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        from .location_sheet import VIDEO_SAVER

        return io.Schema(node_id=VIDEO_SAVER, display_name="Continuity Save Location Sheet Video",
                         category="Continuity/internal", is_dev_only=True, is_output_node=True,
                         inputs=[io.Video.Input("video"), io.String.Input("run_id")],
                         hidden=[io.Hidden.prompt, io.Hidden.extra_pnginfo],
                         outputs=[io.Boolean.Output("done")])

    @classmethod
    def execute(cls, video, run_id):
        from .location_sheet import save_video

        file = save_video(video, run_id, cls.hidden)
        return io.NodeOutput(True, ui={"mmc_video": [file]})


class ContinuitySheetPublish(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id=sheet.PUBLISH_NODE, display_name="Continuity Sheet Publish",
                         category="Continuity/internal", is_dev_only=True, is_output_node=True,
                         inputs=[io.String.Input("name"), io.String.Input("completed_folder")])

    @classmethod
    def execute(cls, name, completed_folder):
        return io.NodeOutput(ui={"mmc_sheet": sheet.publish_run(name, completed_folder)})


def _sample_lcm_grain(model, x, sigmas, extra_args=None, callback=None, disable=None,
                      cleanup_steps=3, amplitude=0.95):
    start = (len(sigmas) - 1 - cleanup_steps) // 2
    sample_noise = k_diffusion_sampling.default_noise_sampler(x, seed=(extra_args or {}).get("seed"))
    step = 0

    def track_step(progress):
        # The LCM callback runs before each step's noise draw.
        nonlocal step
        step = progress["i"]
        if callback is not None:
            callback(progress)

    def reduce_middle_noise(sigma, sigma_next):
        noise = sample_noise(sigma, sigma_next)
        return noise * amplitude if start <= step < start + cleanup_steps else noise

    return k_diffusion_sampling.sample_lcm(model, x, sigmas, extra_args=extra_args, callback=track_step,
                                           disable=disable, noise_sampler=reduce_middle_noise)


class ContinuityH3ImageSheetLCM(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id="ContinuityH3ImageSheetLCM", category="Continuity/internal", is_dev_only=True,
                         inputs=[io.Int.Input("cleanup_steps", default=3, min=2, max=3),
                                 io.Float.Input("amplitude", default=0.95, min=0.0, max=1.0)],
                         outputs=[io.Sampler.Output()])

    @classmethod
    def execute(cls, cleanup_steps, amplitude):
        return io.NodeOutput(KSAMPLER(_sample_lcm_grain, extra_options={
            "cleanup_steps": cleanup_steps, "amplitude": amplitude,
        }))
