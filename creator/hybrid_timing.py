"""Place timeline cards on the MiniMax H3 Hybrid/Director sampling clock."""

from bisect import bisect_left
from dataclasses import dataclass
from itertools import accumulate


CONDITION_CARD_KEY = "continuity_hybrid_card"
_VIDEO_FRAMES_PER_TOKEN = (1, 4, 4, 4, 4)


def _video_count(frames):
    return ((frames - 5) // 17) * 5 + 2


def _static_windows(count, length, overlap):
    # Mirrors create_windows_static_standard. The graph uses Comfy's own
    # function and the runtime checks that it sees the same window geometry.
    start = 0
    while start + length < count:
        yield range(start, start + length)
        start += length - overlap
    yield range(max(0, count - length), count)


def _nearest_edge(edges, value):
    after = bisect_left(edges, value)
    before = max(0, after - 1)
    return before if value - edges[before] <= edges[after] - value else after


@dataclass(frozen=True)
class Card:
    index: int
    start_frame: int
    end_frame: int
    start_video: int
    end_video: int
    start_audio: int
    end_audio: int


@dataclass(frozen=True)
class WindowSlice:
    card_index: int
    video: tuple[int, int] | None
    audio: tuple[int, int] | None


@dataclass(frozen=True)
class Window:
    start_frame: int
    end_frame: int
    start_video: int
    end_video: int
    start_audio: int
    end_audio: int
    slices: tuple[WindowSlice, ...]

    @property
    def card_indices(self):
        return tuple(span.card_index for span in self.slices)


@dataclass(frozen=True)
class Timeline:
    frame_count: int
    aligned_frames: int
    video_latents: int
    audio_latents: int
    cards: tuple[Card, ...]
    windows: tuple[Window, ...]


def _local_slice(origin, limit, start, end):
    first, last = max(origin, start), min(limit, end)
    return (first - origin, last - origin) if first < last else None


def plan_timeline(frame_counts, *, window_frames, overlap_frames, schedule=None):
    """Build local ownership spans for every real context window.

    Each authored card keeps its exact cumulative pixel time. A video boundary
    uses the nearest H3 latent token edge; audio is rounded on its own 40 Hz
    clock. H3's alignment padding belongs to the last card and is trimmed from
    the decoded result by the caller.
    """
    frame_counts = tuple(frame_counts)
    if not frame_counts or any(type(frames) is not int or frames < 5 for frames in frame_counts):
        raise ValueError("Hybrid Windows needs cards of at least five frames.")
    if (type(window_frames) is not int or type(overlap_frames) is not int
            or not 5 <= overlap_frames < window_frames
            or (window_frames - 5) % 17 or (overlap_frames - 5) % 17):
        raise ValueError("Hybrid window length and overlap must use the H3 frame grid.")

    pixel_edges = tuple(accumulate(frame_counts, initial=0))
    frame_count = pixel_edges[-1]
    aligned = frame_count + (5 - frame_count) % 17
    video_count = _video_count(aligned)
    audio_count = round(aligned * 5 / 3)
    video_pixels = tuple(accumulate(
        (_VIDEO_FRAMES_PER_TOKEN[index % 5] for index in range(video_count)), initial=0))
    video_audio = tuple(round(pixel * audio_count / aligned) for pixel in video_pixels)
    card_video = tuple(_nearest_edge(video_pixels, pixel) for pixel in pixel_edges[:-1]) + (video_count,)
    card_audio = tuple(round(pixel * audio_count / aligned) for pixel in pixel_edges[:-1]) + (audio_count,)
    cards = tuple(
        Card(index, pixel_edges[index], pixel_edges[index + 1],
             card_video[index], card_video[index + 1], card_audio[index], card_audio[index + 1])
        for index in range(len(frame_counts))
    )

    planned = []
    last_start = -1
    covered = 0
    for window in (schedule or _static_windows)(
            video_count, _video_count(window_frames), _video_count(overlap_frames)):
        indices = tuple(window)
        if not indices:
            raise ValueError("Hybrid Windows returned an empty window.")
        start, end = indices[0], indices[-1] + 1
        if (not last_start < start <= covered < end <= video_count
                or indices != tuple(range(start, end))):
            raise ValueError("Hybrid Windows returned an unsupported context schedule.")
        audio_start, audio_end = video_audio[start], video_audio[end]
        slices = []
        for card in cards:
            video = _local_slice(start, end, card.start_video, card.end_video)
            audio = _local_slice(audio_start, audio_end, card.start_audio, card.end_audio)
            if video is not None or audio is not None:
                slices.append(WindowSlice(card.index, video, audio))
        planned.append(Window(video_pixels[start], video_pixels[end], start, end,
                              audio_start, audio_end, tuple(slices)))
        last_start, covered = start, end
    if covered != video_count:
        raise ValueError("Hybrid Windows context schedule does not cover all cards.")
    return Timeline(frame_count, aligned, video_count, audio_count, cards, tuple(planned))


def _conditioning_for_card(conds, card_index):
    selected = []
    for index, group in enumerate(conds):
        if not group:
            selected.append(group)
            continue
        if index and all(CONDITION_CARD_KEY not in cond for cond in group):
            # Stock CFG may use shared unconditional conditioning.
            selected.append(group)
            continue
        matching = [cond for cond in group if cond.get(CONDITION_CARD_KEY) == card_index]
        if not matching:
            raise ValueError(f"Hybrid Windows is missing conditioning for card {card_index + 1}.")
        selected.append(matching)
    return selected


def _latent_shapes(conds):
    for group in conds:
        for cond in group or ():
            shapes = cond.get("model_conds", {}).get("latent_shapes")
            if shapes is not None:
                return shapes.cond
    raise ValueError("Hybrid Windows needs packed H3 video and audio.")


def _copy_slice(target, source, dim, span, offset):
    if span is not None:
        start, end = span
        target.narrow(dim, start + offset, end - start).copy_(
            source.narrow(dim, start + offset, end - start))


def _route_outputs(calc, model, conds, x_in, timestep, model_options, context, window, pack, unpack):
    routed = (
        (span, calc(model, _conditioning_for_card(conds, span.card_index), x_in,
                    timestep, model_options))
        for span in window.slices
    )
    if len(window.slices) == 1:
        return next(routed)[1]

    shapes = _latent_shapes(conds)
    if len(shapes) != 2:
        raise ValueError("Hybrid Windows needs packed H3 video and audio.")
    video_dim, audio_dim = model.context_window_modality_dims(shapes, context.dim)
    anchor = int(getattr(context, "causal_anchor_index", None) is not None)
    if (shapes[0][video_dim] < window.end_video - window.start_video + anchor
            or shapes[1][audio_dim] != window.end_audio - window.start_audio):
        raise ValueError("Hybrid Windows conditioning has an unexpected audio/video shape.")

    # Keep the first owner's prediction for ancillary tokens (e.g. the causal
    # anchor) and replace only real, non-overlapping video/audio spans.
    _, first = next(routed)
    result = [unpack(item, shapes) for item in first]
    for span, outputs in routed:
        for target, item in zip(result, outputs, strict=True):
            video, audio = unpack(item, shapes)
            _copy_slice(target[0], video, video_dim, span.video, anchor)
            _copy_slice(target[1], audio, audio_dim, span.audio, 0)
    return [pack(modalities)[0] for modalities in result]


def install_router(handler, plan, *, pack=None, unpack=None):
    """Route Geiru's original handler without changing its class or identity."""
    if len(plan.cards) < 2:
        return
    evaluate = getattr(handler, "evaluate_context_windows", None)
    if not callable(evaluate) or not hasattr(handler, "split_conds_to_windows"):
        raise ValueError("The installed Geiru handler does not support multi-card Hybrid Windows.")
    installed = getattr(handler, "_continuity_hybrid_timeline", None)
    if installed is not None:
        if installed != plan:
            raise ValueError("Hybrid Windows needs a fresh Geiru handler when the timeline changes.")
        return
    if pack is None or unpack is None:
        from comfy.utils import pack_latents, unpack_latents

        pack, unpack = pack_latents, unpack_latents
    windows = {(window.start_video, window.end_video): window for window in plan.windows}
    handler.split_conds_to_windows = False

    def evaluate_routed(calc_cond_batch, *args, **kwargs):
        def calc_routed(model, conds, x_in, timestep, model_options):
            context = model_options["transformer_options"]["context_window"]
            video_indices = tuple(context.index_list)
            if not video_indices:
                raise ValueError("Hybrid Windows runtime returned an empty window.")
            actual = (video_indices[0], video_indices[-1] + 1)
            window = windows.get(actual)
            if (window is None or video_indices != tuple(range(*actual))
                    or tuple(context.get_window_for_modality(1).index_list)
                    != tuple(range(window.start_audio, window.end_audio))):
                raise ValueError("Hybrid Windows runtime schedule differs from the timeline plan.")
            return _route_outputs(calc_cond_batch, model, conds, x_in, timestep, model_options,
                                  context, window, pack, unpack)

        return evaluate(calc_routed, *args, **kwargs)

    handler.evaluate_context_windows = evaluate_routed
    handler._continuity_hybrid_timeline = plan
