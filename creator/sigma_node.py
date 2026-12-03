"""Native Comfy sampling with an explicit schedule, preserving AV masks/noise."""

import comfy.sample
import comfy.samplers
import comfy.utils
import latent_preview
import torch
from comfy_api.latest import io

from . import sigma_schedule, model_loading


def sample(model, noise, steps, cfg, sampler_name, scheduler, positive, negative,
           latent_image, *, custom_sigmas="", **kwargs):
    with model_loading.sampling_phase():
        return _sample(model, noise, steps, cfg, sampler_name, scheduler, positive,
                       negative, latent_image, custom_sigmas=custom_sigmas, **kwargs)


def _sample(model, noise, steps, cfg, sampler_name, scheduler, positive, negative,
            latent_image, *, custom_sigmas="", **kwargs):
    # The off path is exactly the previous sampler call. An explicit array is
    # already shifted; only model sampling's video/audio conversion remains.
    if custom_sigmas:
        values = sigma_schedule.tail(sigma_schedule.parse(custom_sigmas), kwargs.get("denoise", 1.0))
        sigmas = torch.tensor(values, dtype=torch.float32)
        last = kwargs.get("last_step")
        if last is not None and last < len(values) - 1:
            sigmas = sigmas[:last + 1]
            if kwargs.get("force_full_denoise", False):
                sigmas[-1] = 0
        start = kwargs.get("start_step")
        if start is not None:
            if start >= len(sigmas) - 1:
                return latent_image
            sigmas = sigmas[start:]
        # sample_custom does not construct an unused scheduler first. The
        # installed native sampler still owns all denoising/AV/mask math.
        return comfy.sample.sample_custom(model, noise, cfg,
            comfy.samplers.sampler_object(sampler_name), sigmas,
            positive, negative, latent_image,
            noise_mask=kwargs.get("noise_mask"),
            callback=latent_preview.prepare_callback(model, len(sigmas) - 1),
            disable_pbar=kwargs.get("disable_pbar", False), seed=kwargs.get("seed"))
    return comfy.sample.sample(model, noise, steps, cfg, sampler_name, scheduler,
                               positive, negative, latent_image, **kwargs)


class ContinuityH3Sampler(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id="ContinuityH3Sampler", category="Continuity/internal",
            is_dev_only=True, inputs=[
                io.Model.Input("model"), io.Conditioning.Input("positive"),
                io.Conditioning.Input("negative"), io.Latent.Input("latent_image"),
                io.Int.Input("seed", default=0, min=0, max=0xffffffffffffffff),
                io.Int.Input("steps", default=6, min=1, max=10000),
                io.Float.Input("cfg", default=1.0, min=0.0, max=100.0),
                io.Combo.Input("sampler_name", options=comfy.samplers.KSampler.SAMPLERS),
                io.Combo.Input("scheduler", options=comfy.samplers.KSampler.SCHEDULERS),
                io.String.Input("custom_sigmas", default=sigma_schedule.PIKA_TEXT),
                io.Float.Input("denoise", default=1.0, min=0.0, max=1.0),
                io.Boolean.Input("disable_noise", default=False),
                io.Int.Input("start_step", default=0, min=0, max=10000),
                io.Int.Input("last_step", default=10000, min=0, max=10000),
                io.Boolean.Input("force_full_denoise", default=True),
            ], outputs=[io.Latent.Output()])

    @classmethod
    def execute(cls, model, positive, negative, latent_image, seed, steps, cfg,
                sampler_name, scheduler, custom_sigmas, denoise=1.0,
                disable_noise=False, start_step=0, last_step=10000,
                force_full_denoise=True):
        if denoise == 0:
            return io.NodeOutput(dict(latent_image))
        latent = comfy.sample.fix_empty_latent_channels(model, latent_image["samples"],
            latent_image.get("downscale_ratio_spacial"), latent_image.get("downscale_ratio_temporal"))
        noise = (comfy.sample.prepare_empty_noise(latent) if disable_noise else
                 comfy.sample.prepare_noise(latent, seed, latent_image.get("batch_index")))
        samples = sample(model, noise, steps, cfg, sampler_name, scheduler,
            positive, negative, latent, custom_sigmas=custom_sigmas, denoise=denoise,
            disable_noise=disable_noise, start_step=start_step, last_step=last_step,
            force_full_denoise=force_full_denoise, noise_mask=latent_image.get("noise_mask"),
            callback=latent_preview.prepare_callback(model, steps),
            disable_pbar=not comfy.utils.PROGRESS_BAR_ENABLED, seed=seed)
        out = dict(latent_image)
        out.pop("downscale_ratio_spacial", None)
        out.pop("downscale_ratio_temporal", None)
        out["samples"] = samples
        return io.NodeOutput(out)


class ContinuityH3Sigmas(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id="ContinuityH3Sigmas", category="Continuity/internal",
            is_dev_only=True, inputs=[io.String.Input("values", default=sigma_schedule.PIKA_TEXT)],
            outputs=[io.Sigmas.Output()])

    @classmethod
    def execute(cls, values):
        return io.NodeOutput(torch.tensor(sigma_schedule.parse(values), dtype=torch.float32))


NODES = [ContinuityH3Sampler, ContinuityH3Sigmas]
