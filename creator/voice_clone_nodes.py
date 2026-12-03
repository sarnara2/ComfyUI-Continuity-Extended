"""Internal reference input and managed file output for the voice graph."""

from comfy_api.latest import io

from . import voice_clone


class ContinuityH3VoiceReference(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id=voice_clone.LOAD_NODE,
            display_name="Continuity H3 Voice Reference",
            category="Continuity/internal",
            is_dev_only=True,
            inputs=[io.String.Input("ticket")],
            outputs=[io.Audio.Output()],
        )

    @classmethod
    def execute(cls, ticket):
        return io.NodeOutput(voice_clone.load_reference(ticket))


class ContinuityH3SaveVoice(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id=voice_clone.SAVE_NODE,
            display_name="Continuity H3 Save Voice",
            category="Continuity/internal",
            is_dev_only=True,
            is_output_node=True,
            inputs=[io.Audio.Input("audio"), io.Combo.Input("format", options=list(voice_clone.FORMATS)),
                    io.String.Input("take_id"), io.String.Input("title", default="", optional=True)],
            outputs=[],
        )

    @classmethod
    def execute(cls, audio, format, take_id, title=""):
        result = voice_clone.write_audio(audio, format, title)
        return io.NodeOutput(ui={"mmc_voice": [result]})


NODES = [ContinuityH3VoiceReference, ContinuityH3SaveVoice]
