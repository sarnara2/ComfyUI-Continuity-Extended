"""Put independently encoded H3 cards on one Hybrid Windows AV timeline."""

import json

from comfy_api.latest import io

from .hybrid_timing import CONDITION_CARD_KEY


NODE = "ContinuityH3HybridConditioning"
_CARDS_PER_GROUP = 100  # ComfyUI limits an Autogrow to 100 inputs.


def _input_slot(card):
    group, offset = divmod(card, _CARDS_PER_GROUP)
    return f"cards_{group}", f"card{offset}"


def _placed_sound(payload, start, end):
    """Move a pass's already-trimmed soundtrack onto the full timeline."""
    for block in payload.get("sound", ()) or ():
        at, count = block["at"], block["frames"]
        if not (0 <= at < at + count <= end - start):
            raise ValueError("A Hybrid Windows soundtrack cue falls outside its card.")
        yield {**block, "at": start + at}


def emit(graph, segments, payloads, frames, fps, audio_vae, *, cards, width, height):
    """Wire the existing card encoders' positive outputs to the shared sampler."""
    if fps != 24 or not (len(segments) == len(payloads) == len(cards) and cards):
        raise ValueError("Hybrid Windows needs matching card inputs on the 24 fps H3 timeline.")
    inputs = {}
    ranges = []
    sound = []
    cursor = 0
    for index, (segment, payload, card) in enumerate(zip(segments, payloads, cards)):
        start, end = card.start_frame, card.end_frame
        if card.index != index or start != cursor or not start < end <= frames:
            raise ValueError("Hybrid Windows card ranges must be consecutive and fit the AV latent.")
        ranges.append((start, end))
        sound.extend(_placed_sound(payload, start, end))
        group, slot = _input_slot(index)
        inputs[f"{group}.{slot}"] = segment.out(1)
        cursor = end
    if sound:
        if audio_vae is None:
            raise ValueError("Hybrid Windows requires the H3 audio VAE to use supplied sound.")
        inputs["audio_vae"] = audio_vae
    plan = {"width": width, "height": height, "frames": frames, "ranges": ranges, "sound": sound}
    return graph.node(NODE, plan=json.dumps(plan, sort_keys=True), **inputs)


def _condition_on_timeline(conditioning, index, start, end, frames, fallback_key):
    if not conditioning:
        raise ValueError(f"Hybrid Windows card {index + 1} has no encoded conditioning.")
    for embedding, metadata in conditioning:
        placed = {**metadata, CONDITION_CARD_KEY: index}
        keyframes = metadata.get("minimax_keyframes")
        if keyframes:
            shifted = []
            for keyframe in keyframes:
                keyframe = keyframe.copy()
                local = keyframe.pop(fallback_key, keyframe.get("resolved_frame_index"))
                if local is None or not 0 <= local < end - start:
                    raise ValueError(f"Hybrid Windows card {index + 1} has an out-of-range frame anchor.")
                keyframe["resolved_frame_index"] = start + local
                shifted.append(keyframe)
            placed.update(minimax_keyframes=shifted, minimax_frame_count=frames)
        # The embedding and each named reference stay attached to its card.
        # Their Picture/Video/Audio numbers are local to that card's prompt.
        yield [embedding, placed]


class ContinuityH3HybridConditioning(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        from .compile import MAX_SEGMENTS

        card_inputs = [io.Autogrow.Input(
            f"cards_{group}", optional=True,
            template=io.Autogrow.TemplatePrefix(
                io.Conditioning.Input("card"), "card", min=0,
                max=min(_CARDS_PER_GROUP, MAX_SEGMENTS - first)))
            for group, first in enumerate(range(0, MAX_SEGMENTS, _CARDS_PER_GROUP))]
        return io.Schema(node_id=NODE, display_name="Continuity H3 Hybrid Conditioning",
                         category="Continuity/internal", is_dev_only=True,
                         inputs=[io.String.Input("plan"), io.Vae.Input("audio_vae", optional=True),
                                 *card_inputs],
                         outputs=[io.Conditioning.Output(), io.Latent.Output()])

    @classmethod
    def fingerprint_inputs(cls, plan, **kwargs):
        from .timeline import stamps

        return stamps({"sound": json.loads(plan)["sound"]})

    @classmethod
    def execute(cls, plan, audio_vae=None, **groups):
        from comfy_extras.nodes_minimax_h3 import _empty_av_latent

        from . import audiolatent
        from .families.h3.encode import AUDIO_LAYOUT
        from .families.h3.payload import FRAME_INDEX_KEY

        plan = json.loads(plan)
        frames = plan["frames"]
        positive = []
        for index, (start, end) in enumerate(plan["ranges"]):
            group, slot = _input_slot(index)
            conditioning = (groups.get(group) or {}).get(slot)
            positive.extend(_condition_on_timeline(conditioning, index, start, end, frames,
                                                   FRAME_INDEX_KEY))

        latent, aligned = _empty_av_latent(plan["width"], plan["height"], frames)
        if aligned != frames:
            raise ValueError("Hybrid Windows AV latent does not match the planned H3 frame grid.")
        if plan["sound"] and audio_vae is None:
            raise ValueError("Hybrid Windows requires the H3 audio VAE to use supplied sound.")
        latent = audiolatent.apply_av(latent, audio_vae, plan["sound"], frames, AUDIO_LAYOUT)
        return io.NodeOutput(positive, latent)


NODES = [ContinuityH3HybridConditioning]
