"""Optional local seam measurements and bounded video-latent correction."""

from comfy_api.latest import io
from comfy_extras.nodes_audio import vae_decode_audio

from .encode import levelled_join_context
from .seam_quality import apply_join_match, audio_seam_metrics, encode_join_context


class ContinuityH3SeamQuality(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ContinuityH3SeamQuality",
            display_name="Continuity H3 Seam Quality",
            category="Continuity/internal",
            is_dev_only=True,
            is_output_node=True,
            inputs=[
                io.Latent.Input("samples"),
                io.Int.Input("context_frames", default=1, min=1, max=73),
                io.Int.Input("tail_frames", default=0, min=0, max=73),
                io.Float.Input("fps", default=24.0, min=1.0, max=120.0),
                io.Boolean.Input("join_match", default=False),
                io.Boolean.Input("diagnostics", default=False),
                io.Int.Input("card", default=1, min=1, max=9999),
                io.Latent.Input("context_latent", optional=True),
                io.Latent.Input("level_source_latent", optional=True),
                io.Latent.Input("level_anchor_latent", optional=True),
                io.Image.Input("context_image", optional=True),
                io.Vae.Input("video_vae", optional=True),
                io.Audio.Input("previous_audio", optional=True),
                io.Vae.Input("audio_vae", optional=True),
                io.Boolean.Input("report", optional=True, default=True),
            ],
            outputs=[io.Latent.Output("samples")],
        )

    @classmethod
    def execute(cls, samples, context_frames=1, tail_frames=0, fps=24.0, join_match=False,
                diagnostics=False, card=1, context_latent=None,
                previous_audio=None, audio_vae=None, context_image=None, video_vae=None,
                level_source_latent=None, level_anchor_latent=None, report=True):
        result = samples
        match = {"status": "off"}
        if join_match:
            encoded_context = context_latent is None and context_image is not None and video_vae is not None
            if encoded_context:
                context_latent = encode_join_context(video_vae, context_image, samples)
            if context_latent is None:
                match = {"status": "skipped", "reason": "invalid_latent"} if encoded_context \
                    else {"status": "unavailable", "reason": "source_latent_missing"}
            else:
                context_latent = levelled_join_context(
                    context_latent, level_source_latent, level_anchor_latent,
                    int(context_frames), samples)
                result, match = apply_join_match(
                    samples, context_latent, int(context_frames),
                    protected_tail_frames=int(tail_frames))
                if match.get("status") == "applied":
                    result = {**result, "continuity_join_match_applied": True}
        audio = {"status": "off"}
        if diagnostics:
            if int(context_frames) <= 1:
                audio = {"status": "unavailable", "reason": "no_shared_audio_window"}
            elif previous_audio is None or audio_vae is None:
                audio = {"status": "unavailable", "reason": "audio_continuation_disabled"}
            else:
                try:
                    decoded = vae_decode_audio(audio_vae, result)
                    audio = audio_seam_metrics(previous_audio, decoded, int(context_frames) / float(fps))
                except (ValueError, RuntimeError, OverflowError):
                    # A measurement failure must not discard an otherwise
                    # completed sample. Do not reinterpret it as a good seam.
                    audio = {"status": "unavailable", "reason": "measurement_failed"}
        if not report:
            return io.NodeOutput(result)
        return io.NodeOutput(result, ui={"mmc_seams": [
            {"segment": int(card), "audio": audio, "join_match": match}
        ]})


NODES = [ContinuityH3SeamQuality]
