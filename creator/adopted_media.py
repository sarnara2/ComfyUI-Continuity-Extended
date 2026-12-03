"""CPU diagnostics and exact assembly of adopted media, independent of generation."""

from collections import deque
from contextlib import ExitStack, closing
from dataclasses import dataclass
from fractions import Fraction
import json
import math
import os
import tempfile

import numpy as np

from . import crop, mux


class MediaAssemblyError(ValueError):
    """An adopted window or assembled file is invalid."""


class MediaAssemblyCancelled(RuntimeError):
    """The caller cancelled media processing before the output was committed."""


class MediaSourceChanged(MediaAssemblyError):
    """An adopted file changed while media processing was in progress."""


class _CopyRejected(ValueError):
    """Packet compatibility was not proven. Encode the conformed timeline."""


@dataclass(frozen=True)
class _Clip:
    segment: int
    path: str
    start: float
    duration: float
    framing: crop.Crop | None
    sound: bool
    mix: tuple
    boundary: dict


@dataclass(frozen=True)
class _Video:
    signature: tuple
    frames: int
    first_dts: int
    start_frame: int


def _cancel(check):
    if check is not None and check():
        raise MediaAssemblyCancelled("media processing cancelled")


def _stamp(path):
    try:
        info = os.stat(path)
    except OSError as exc:
        raise MediaSourceChanged("an adopted source is no longer available") from exc
    return info.st_mtime_ns, info.st_size


def _prepare(sources, fps, width, height):
    frame_rate = Fraction(str(fps)).limit_denominator(100_000)
    width, height = int(width), int(height)
    if not 1 <= frame_rate <= 240 or min(width, height) < 2 or width % 2 or height % 2:
        raise MediaAssemblyError("invalid adopted assembly FPS or canvas")
    clips, stamps = [], {}
    for source in sources:
        window = source["window"]
        segment = int(source["segment"])
        start, duration = float(window["start"]), float(window["duration"])
        if not math.isfinite(start + duration) or start < 0 or round(duration * frame_rate) < 1:
            raise MediaAssemblyError(f"segment {segment}: invalid video window")
        path = os.fspath(source["path"])
        stamps[path] = source.get("stamp") or _stamp(path)
        mix = []
        for cue, media, stamp in source.get("mix", ()):
            # Adopted generated takes already contain their actual audio mix.
            # A supplied clip still needs the current authored lane overlaid.
            if source.get("clip") and media is not None:
                audio_path = os.fspath(media[0])
                stamps[audio_path] = stamp or _stamp(audio_path)
                mix.append({**cue, "path": audio_path})
        clips.append(_Clip(segment, path, start, duration, crop.parse(window.get("crop")),
                           bool(window.get("sound")), tuple(mix), source.get("boundary") or {}))
    if not clips:
        raise MediaAssemblyError("there are no adopted clips to assemble")
    return clips, stamps, frame_rate, width, height


def _verify(stamps):
    if any(_stamp(path) != stamp for path, stamp in stamps.items()):
        raise MediaSourceChanged("an adopted source changed during media processing")


def _frames(av, clip, fps, width, height, cancel):
    frames = mux.conform(av, clip.path, clip.start, clip.duration, fps, width, height, clip.framing)
    with closing(frames):
        for frame in frames:
            _cancel(cancel)
            yield frame


def _sample(frame):
    return frame.reformat(width=128, height=72, format="rgb24").to_ndarray() / np.float32(255)


def _change(left, right):
    return float(np.abs(right - left).mean())


def _luma(samples):
    return samples @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def _metrics(tail, head):
    left, right = np.stack(tail), np.stack(head)
    levels_left, levels_right = [_luma(side).mean(axis=(1, 2)) for side in (left, right)]
    grade_step = float(levels_right[0] - levels_left[-1])
    left_moves = [_change(a, b) for a, b in zip(left[:-1], left[1:])]
    right_moves = [_change(a, b) for a, b in zip(right[:-1], right[1:])]
    baseline = float(np.quantile(left_moves + right_moves, 0.75)) if left_moves or right_moves else 0.0
    change = _change(left[-1], right[0])
    # Remove only the spatially uniform exposure change from this comparison.
    # Different compositions with comparable average brightness still score high.
    texture_change = _change(left[-1] - float(levels_left[-1]), right[0] - float(levels_right[0]))
    slope_steps = np.concatenate((np.diff(levels_left), np.diff(levels_right)))
    flicker_steps = np.concatenate((np.diff(levels_left, n=2), np.diff(levels_right, n=2)))
    basetrend = float(np.max(np.abs(slope_steps))) if slope_steps.size else 0.0
    flicker = float(np.max(np.abs(flicker_steps))) if flicker_steps.size else 0.0
    motion_changes = [change, *right_moves]
    motion_offset = int(np.argmax(np.abs(np.asarray(motion_changes) - baseline)))
    metrics = {"luma_step": grade_step, "frame_change": change, "background_change": baseline,
               "motion_jump": abs(motion_changes[motion_offset] - baseline), "motion_offset_frames": motion_offset,
               "exposure_motion": basetrend,
               "flicker": flicker, "texture_change": texture_change}
    return metrics, left, right


def _level_lock(previous, incoming, metrics, left, right):
    boundary = incoming.boundary
    mode = boundary.get("level_lock_mode", "auto")
    if mode == "off":
        return "disabled", None
    if boundary.get("mode") != "continuous":
        return "cut_or_unverified", None
    if boundary.get("source_segment") != previous.segment:
        return "source_is_not_previous", None
    if boundary.get("protected_start") or boundary.get("protected_previous_end"):
        return "fixed_frame", None
    if type(boundary.get("blend_frames")) is not int or boundary["blend_frames"] <= 1:
        return "short_or_unverified_blend", None
    if mode == "auto":
        if boundary.get("native_exact"):
            return "native_exact", None
        if boundary.get("tone_applied"):
            return "tone_already_applied", None
    if min(len(left), len(right)) < 4:
        return "insufficient_frames", None
    if abs(metrics["luma_step"]) < 0.025:
        return "small_difference", None
    if (abs(metrics["luma_step"]) > 0.18 or metrics["texture_change"] > 0.07
            or metrics["background_change"] > 0.05 or metrics["exposure_motion"] > 0.035):
        return "scene_or_exposure_change", None
    before = np.median(left[-4:].mean(axis=(1, 2)), axis=0)
    after = np.median(right[:4].mean(axis=(1, 2)), axis=0)
    if min(*before, *after) < 0.08 or max(*before, *after) > 0.9:
        return "limited_exposure_headroom", None
    gain = np.clip(before / after, 0.88, 1.13)
    corrected = right[0] * gain
    if float((corrected > 1).mean() - (right[0] >= 1).mean()) > 0.01:
        return "limited_exposure_headroom", None
    return "applied", gain


def _diagnose(av, clips, fps, width, height, cancel):
    """Measure exact timeline boundaries with only small downscaled frames retained."""
    window = max(4, round(float(fps) * 0.5))
    seams, gains = [], {}
    previous_tail, previous_count, position = None, 0, 0
    for index, clip in enumerate(clips):
        # The conformance reader uses the source's real timeline, FPS, rotation
        # and crop. Starting a second read near the tail could change its FPS grid.
        if len(clips) < 2:
            break
        head, tail, count = [], deque(maxlen=window), 0
        with closing(_frames(av, clip, fps, width, height, cancel)) as frames:
            for frame in frames:
                count += 1
                if index and count <= window:
                    head.append(_sample(frame))
                if index < len(clips) - 1:
                    tail.append(head[-1] if index and count <= window else _sample(frame))
                elif count >= window:
                    break
        if not count:
            raise MediaAssemblyError(f"segment {clip.segment}: no video frames in the adopted window")
        if index:
            metrics, left, right = _metrics(previous_tail, head)
            reason, gain = _level_lock(clips[index - 1], clip, metrics, left, right)
            if gain is not None:
                gains[index] = (gain, len(head) - 1)
            seams.append({"from_segment": clips[index - 1].segment, "to_segment": clip.segment,
                          "frame": position, "seconds": float(position / fps),
                          "motion_seconds": float((position + metrics["motion_offset_frames"]) / fps),
                          "before_frames": previous_count, "sample_frames": [len(left), len(right)],
                          "level_lock": reason,
                          "level_lock_mode": clip.boundary.get("level_lock_mode", "auto"),
                          "native_exact": bool(clip.boundary.get("native_exact")),
                          "tone_applied": bool(clip.boundary.get("tone_applied")), **metrics})
        previous_tail, previous_count = tail, count
        position += count
    return seams, gains


def inspect_seams(sources, *, fps, width, height, should_cancel=None):
    """Report adopted-media boundaries without modifying or creating a file."""
    import av

    clips, stamps, fps, width, height = _prepare(sources, fps, width, height)
    _cancel(should_cancel)
    _verify(stamps)
    seams, _ = _diagnose(av, clips, fps, width, height, should_cancel)
    _verify(stamps)
    _cancel(should_cancel)
    # Inspection predicts eligibility. Only assembly can report an applied correction.
    return [{**seam, "level_lock": "eligible" if seam["level_lock"] == "applied" else seam["level_lock"]}
            for seam in seams]


def _signature(stream):
    codec = stream.codec_context
    config = codec.extradata or b""
    if (codec.name != "h264" or codec.pix_fmt != "yuv420p" or len(config) < 7 or config[0] != 1
            or stream.sample_aspect_ratio not in (None, 0, 1)):
        raise _CopyRejected("unsupported video bitstream")
    return (config, codec.width, codec.height, codec.pix_fmt, codec.color_range,
            codec.colorspace, codec.color_trc, codec.color_primaries, codec.field_order)


def _idr(packet, length_size):
    """An MP4 sync flag alone does not establish a decoder-independent H.264 keyframe."""
    data = bytes(packet)
    offset = 0
    has_idr = False
    while offset + length_size < len(data):
        size = int.from_bytes(data[offset:offset + length_size], "big")
        offset += length_size
        if size < 1 or offset + size > len(data):
            return False
        has_idr |= (data[offset] & 31) == 5
        offset += size
    return has_idr and offset == len(data)


def _packet_positions(packet, fps):
    tick = packet.time_base
    if (packet.pts is None or packet.dts is None or not tick or packet.is_corrupt
            or packet.is_discard or packet.has_sidedata("new_extradata")):
        raise _CopyRejected("unverified packet timestamps or codec parameters")
    pts, dts, duration = (value * tick * fps for value in (packet.pts, packet.dts, packet.duration))
    if pts.denominator != 1 or dts.denominator != 1 or duration != 1:
        raise _CopyRejected("nonuniform frame clock")
    return int(pts), int(dts)


def _packets(container, stream, config, fps, cancel):
    length_size = (config[4] & 3) + 1
    pending_pts = set()
    count = next_pts = 0
    first_dts = None
    for packet in container.demux(stream):
        _cancel(cancel)
        if not packet.size:
            continue
        pts, dts = _packet_positions(packet, fps)
        if first_dts is None:
            if pts != 0 or not -16 <= dts <= 0 or not packet.is_keyframe or not _idr(packet, length_size):
                raise _CopyRejected("video span does not open on a closed IDR")
            first_dts = dts
        if dts != first_dts + count or pts < next_pts or pts in pending_pts or pts > next_pts + 32:
            raise _CopyRejected("video span has a gap or invalid reorder cadence")
        count += 1
        pending_pts.add(pts)
        while next_pts in pending_pts:
            pending_pts.remove(next_pts)
            next_pts += 1
        yield packet, pts, dts
    if not count or pending_pts or next_pts != count:
        raise _CopyRejected("incomplete video span")


def _span_packets(container, stream, config, fps, start, frames, cancel):
    """Cut on closed IDRs, keeping the chosen span's independent display clock."""
    packets = _packets(container, stream, config, fps, cancel)
    if start == 0 and frames == stream.frames:
        yield from packets
        return
    length_size = (config[4] & 3) + 1
    stop = start + frames
    end_proven = stop == stream.frames
    pts_seen = set()
    count = next_pts = 0
    first_dts = None
    with closing(packets):
        for packet, pts, dts in packets:
            if first_dts is None:
                if pts != start:
                    continue
                if not -16 <= dts - start <= 0 or not packet.is_keyframe or not _idr(packet, length_size):
                    raise _CopyRejected("trim does not start on a closed IDR")
                first_dts = dts - start
            if count == frames:
                if end_proven or pts != stop or not packet.is_keyframe or not _idr(packet, length_size):
                    raise _CopyRejected("trim does not end at a closed IDR or EOF")
                end_proven = True
                break
            relative = pts - start
            if relative < next_pts or relative in pts_seen or relative >= frames or relative > next_pts + 32:
                raise _CopyRejected("trim crosses the decode order of a neighbouring GOP")
            count += 1
            pts_seen.add(relative)
            while next_pts in pts_seen:
                pts_seen.remove(next_pts)
                next_pts += 1
            yield packet, relative, dts - start
    if count != frames or next_pts != frames or pts_seen or not end_proven:
        raise _CopyRejected("trim packet boundaries could not be established")


def _copy_window(clip, stream, fps):
    if clip is None:
        return 0, stream.frames
    start = round(clip.start * fps)
    frames = round(clip.duration * fps)
    if clip.start == 0 and frames == stream.frames:
        return 0, frames
    # Container edit windows arrive as seconds. A small tolerance covers their
    # decimal serialization, without moving an authored non-frame-aligned edge.
    tolerance = 1e-6
    end = clip.start + clip.duration
    if (not 0 <= start < start + frames <= stream.frames
            or abs(float(start / fps) - clip.start) > tolerance
            or abs(float((start + frames) / fps) - end) > tolerance):
        raise _CopyRejected("trim edges do not lie on the source frame clock")
    return start, frames


def _copy_info(av, path, fps, width, height, cancel, clip=None):
    """Prove a whole or cleanly trimmed CFR video span before packet copy."""
    if clip is not None and clip.framing is not None:
        return None
    try:
        _cancel(cancel)
        with av.open(path, mode="r") as source:
            stream = next(iter(source.streams.video), None)
            if stream is None or len(source.streams.video) != 1 or (stream.width, stream.height) != (width, height):
                return None
            if stream.start_time != 0 or stream.average_rate != fps or stream.frames < 1:
                return None
            if stream.duration is None or stream.duration * stream.time_base * fps != stream.frames:
                return None
            start, requested = _copy_window(clip, stream, fps)
            signature = _signature(stream)
            # PyAV exposes the display matrix on the frame, not its stream.
            frame = next(source.decode(stream), None)
            if frame is None or frame.rotation or frame.interlaced_frame:
                return None
        with av.open(path, mode="r") as source:
            stream = source.streams.video[0]
            first_dts = None
            frames = 0
            for _, _, dts in _span_packets(source, stream, signature[0], fps, start, requested, cancel):
                if first_dts is None:
                    first_dts = dts
                frames += 1
            if frames != requested:
                return None
            return _Video(signature, frames, first_dts, start)
    except (_CopyRejected, av.error.FFmpegError, TypeError):
        return None


def _encode_video(output, fps, width, height, crf):
    video = output.add_stream("h264", rate=fps)
    video.width, video.height, video.pix_fmt = width, height, "yuv420p"
    video.options = {"crf": str(crf)}
    video.codec_context.time_base = 1 / fps
    return video


def _filtered(av, frame, index, correction):
    if correction is None or index >= correction[1]:
        return frame.reformat(format="yuv420p")
    gain, length = correction
    phase = 0.5 * (1 + math.cos(math.pi * index / length))
    pixels = frame.to_ndarray(format="rgb24")
    fixed = np.rint(np.clip(pixels * (1 + (gain - 1) * phase), 0, 255)).astype(np.uint8)
    return av.VideoFrame.from_ndarray(fixed, format="rgb24").reformat(format="yuv420p")


def _encode_clip(av, output, video, clip, fps, width, height, offset, correction, cancel):
    count = 0
    with closing(_frames(av, clip, fps, width, height, cancel)) as frames:
        for frame in frames:
            frame = _filtered(av, frame, count, correction)
            frame.time_base, frame.pts = 1 / fps, offset + count
            output.mux(video.encode(frame))
            count += 1
    if not count:
        raise MediaAssemblyError(f"segment {clip.segment}: no video frames in the adopted window")
    return count


def _audio_format(av, clips, cancel):
    rate = channels = None
    seen = set()
    for clip in clips:
        paths = ([clip.path] if clip.sound else []) + [cue["path"] for cue in clip.mix]
        for path in paths:
            if path in seen:
                continue
            _cancel(cancel)
            seen.add(path)
            with av.open(path, mode="r") as source:
                stream = next(iter(source.streams.audio), None)
                if stream is not None:
                    audio = stream.codec_context
                    # Unusual layouts fall back to stereo, where the native resampler mixes.
                    supported = audio.channels if audio.channels in mux._LAYOUTS else 2
                    rate = max(rate or 0, int(audio.sample_rate or 48_000))
                    channels = max(channels or 0, supported)
    return rate, channels


def _audio_target(output, video, fps, rate, channels):
    if rate is None:
        return None
    layout = mux._LAYOUTS[channels]
    audio = output.add_stream("aac", rate=rate, layout=layout)
    audio.codec_context.open()
    return mux._Target(output, video, audio, "yuv420p", fps, 1 / fps, rate, channels,
                       layout, Fraction(1, rate), audio.codec_context.frame_size)


def _add_sound(output, cursor, blocks, pending, limits):
    """Add contiguous decoded blocks only where they overlap the output chunk."""
    start, stop = limits
    while pending[0] < min(stop, cursor + output.shape[-1]):
        if pending[1] is None:
            pending[1] = next(blocks, None)
            if pending[1] is None:
                pending[0] = stop
                return
        at, block = pending
        begin = max(0, cursor - at, start - at)
        end = min(block.shape[-1], cursor + output.shape[-1] - at, stop - at)
        if begin < end:
            output[..., at + begin - cursor:at + end - cursor] += block[..., begin:end]
        if end < block.shape[-1]:
            pending[:] = at + end, block[..., end:]
            return
        pending[:] = at + block.shape[-1], None


def _write_audio(av, target, clip, offset, frames, cancel):
    if target is None:
        return
    start_sample = round(offset * target.rate / target.frame_rate)
    samples = round((offset + frames) * target.rate / target.frame_rate) - start_sample
    tracks = [(clip.path, clip.start, 0, samples)] if clip.sound else []
    for cue in clip.mix:
        at = max(0, round(int(cue["at"]) * target.rate / target.frame_rate))
        length = min(samples - at, round(float(cue["seconds"]) * target.rate))
        if length > 0:
            tracks.append((cue["path"], float(cue["in_s"]), at, length))
    with ExitStack() as stack:
        readers = []
        for path, start, at, length in tracks:
            blocks = mux.sound_blocks(av, path, start, length / target.rate, target.rate, target.layout)
            readers.append((stack.enter_context(closing(blocks)), [at, None], (at, at + length)))
        for cursor in range(0, samples, target.rate):
            _cancel(cancel)
            chunk = np.zeros((target.channels, min(target.rate, samples - cursor)), dtype=np.float32)
            for blocks, pending, limits in readers:
                _add_sound(chunk, cursor, blocks, pending, limits)
            np.clip(chunk, -1, 1, out=chunk)
            mux._mux_sound(av, target, mux.torch.from_numpy(chunk), start_sample + cursor)


def _mp4_options(fps, *, faststart=False):
    # Keep MP4 edit-list rounding from truncating a final fractional millisecond
    # of the video. Use a movie clock that can express every frame boundary.
    timescale = math.lcm(1000, fps.numerator)
    options = {"movie_timescale": str(timescale if timescale < 2 ** 31 else fps.numerator)}
    if faststart:
        options["movflags"] = "use_metadata_tags+faststart"
    return options


def _write_span(av, path, clip, fps, width, height, crf, correction, cancel):
    with av.open(path, mode="w", format="mp4", options=_mp4_options(fps)) as output:
        video = _encode_video(output, fps, width, height, crf)
        _encode_clip(av, output, video, clip, fps, width, height, 0, correction, cancel)
        output.mux(video.encode(None))


def _packet_plan(av, clips, fps, width, height, crf, corrections, cancel, scratch):
    if not hasattr(av.container.OutputContainer, "add_stream_from_template"):
        return None
    known = [None if index in corrections else _copy_info(av, clip.path, fps, width, height, cancel, clip)
             for index, clip in enumerate(clips)]
    usable = [info for info in known if info is not None]
    if not usable or any(info.signature != usable[0].signature or info.first_dts != usable[0].first_dts
                         for info in usable):
        return None
    plan = []
    for index, (clip, info) in enumerate(zip(clips, known)):
        if info is not None:
            plan.append((clip.path, info, "copied"))
            continue
        span = os.path.join(scratch, f"span-{index}.mp4")
        _write_span(av, span, clip, fps, width, height, crf, corrections.get(index), cancel)
        info = _copy_info(av, span, fps, width, height, cancel)
        if info is None or info.signature != usable[0].signature or info.first_dts != usable[0].first_dts:
            return None
        plan.append((span, info, "encoded"))
    return plan


def _copy_span(av, output, video, path, info, fps, offset, cancel):
    count = 0
    with av.open(path, mode="r") as source:
        stream = source.streams.video[0]
        if _signature(stream) != info.signature:
            raise _CopyRejected("video format changed after validation")
        for packet, pts, dts in _span_packets(source, stream, info.signature[0], fps,
                                             info.start_frame, info.frames, cancel):
            if not count and dts != info.first_dts:
                raise _CopyRejected("video cadence changed after validation")
            packet.stream = video
            packet.pts, packet.dts, packet.duration = pts + offset, dts + offset, 1
            packet.time_base = 1 / fps
            output.mux(packet)
            count += 1
    if count != info.frames:
        raise _CopyRejected("video span length changed after validation")
    return count


def _check_reel(av, path, fps, width, height, frames, audio):
    with av.open(path, mode="r") as result:
        video = next(iter(result.streams.video), None)
        if (video is None or video.frames != frames or video.average_rate != fps
                or video.start_time != 0 or (video.width, video.height) != (width, height)
                or video.duration * video.time_base * fps != frames):
            raise _CopyRejected("written video does not match the adopted timeline clock")
        track = next(iter(result.streams.audio), None)
        if (track is None) != (audio is None):
            raise MediaAssemblyError("written audio track does not match the adopted timeline")
        if track is not None:
            duration = track.duration * track.time_base
            # AAC has a priming frame. The MP4 edit list should compensate.
            # Some muxers round the final partial frame to a whole AAC packet.
            if abs((duration - frames / fps) * track.sample_rate) > 1024:
                raise MediaAssemblyError("written audio does not match the adopted timeline clock")


def _write_reel(av, path, clips, fps, width, height, crf, corrections, rate, channels,
                metadata, cancel, packet_plan=None):
    spans, offset = [], 0
    with ExitStack() as stack:
        template = stack.enter_context(av.open(packet_plan[0][0], mode="r")) if packet_plan else None
        output = stack.enter_context(av.open(path, mode="w", format="mp4", options=_mp4_options(fps, faststart=True)))
        for key, value in (metadata or {}).items():
            output.metadata[key] = value if isinstance(value, str) else json.dumps(value)
        if packet_plan:
            video = output.add_stream_from_template(template.streams.video[0])
        else:
            video = _encode_video(output, fps, width, height, crf)
        audio = _audio_target(output, video, fps, rate, channels)
        for index, clip in enumerate(clips):
            _cancel(cancel)
            if packet_plan:
                span, info, method = packet_plan[index]
                frames = _copy_span(av, output, video, span, info, fps, offset, cancel)
            else:
                method = "encoded"
                frames = _encode_clip(av, output, video, clip, fps, width, height, offset,
                                      corrections.get(index), cancel)
            _write_audio(av, audio, clip, offset, frames, cancel)
            spans.append({"segment": clip.segment, "start_frame": offset, "frames": frames, "video": method})
            offset += frames
        if not packet_plan:
            output.mux(video.encode(None))
        if audio is not None:
            mux._flush_sound(av, audio)
            output.mux(audio.audio.encode(None))
    _check_reel(av, path, fps, width, height, offset, audio)
    return spans


def repeat_cycle(path, cycle, *, frames, fps, width, height, repeat_count, metadata, should_cancel=None):
    """Repeat one exact assembly into the caller's staging file and sample clock."""
    import av

    window = {"start": 0, "duration": float(frames / fps), "sound": True}
    clips, stamps, fps, width, height = _prepare(
        [{"segment": 1, "path": cycle, "window": window}], fps, width, height)
    _cancel(should_cancel)
    _verify(stamps)
    if os.path.normcase(os.path.realpath(path)) == os.path.normcase(os.path.realpath(cycle)):
        raise MediaAssemblyError("assembly may not overwrite an adopted source")
    rate, channels = _audio_format(av, clips, should_cancel)
    plan = None
    if hasattr(av.container.OutputContainer, "add_stream_from_template"):
        info = _copy_info(av, cycle, fps, width, height, should_cancel, clips[0])
        if info is not None:
            plan = [(cycle, info, "copied")] * repeat_count

    clips *= repeat_count
    spans = None
    if plan is not None:
        try:
            spans = _write_reel(av, path, clips, fps, width, height, 23, {}, rate, channels,
                                metadata, should_cancel, plan)
        except (av.error.FFmpegError, _CopyRejected):
            pass
    if spans is None:
        try:
            spans = _write_reel(av, path, clips, fps, width, height, 23, {}, rate, channels,
                                metadata, should_cancel)
        except _CopyRejected as exc:
            raise MediaAssemblyError(str(exc)) from exc
    _verify(stamps)
    _cancel(should_cancel)
    return {"width": width, "height": height, "fps": float(fps),
            "frames": sum(span["frames"] for span in spans), "assembly": spans[0]["video"]}


def assemble(path, sources, *, fps, width, height, crf=23, level_lock=False, metadata=None, should_cancel=None):
    """Assemble adopted media exactly once, publishing only a complete MP4.

    Video may use proven packet-copy spans. Audio follows the conformed picture
    on one continuous sample clock, including mutes and authored clip cues.
    The source takes and any associated generation artifacts are read only.
    """
    import av

    clips, stamps, fps, width, height = _prepare(sources, fps, width, height)
    crf = int(crf)
    _cancel(should_cancel)
    _verify(stamps)
    path = os.path.abspath(os.fspath(path))
    canonical = os.path.normcase(os.path.realpath(path))
    if any(os.path.normcase(os.path.realpath(source)) == canonical for source in stamps):
        raise MediaAssemblyError("assembly may not overwrite an adopted source")
    rate, channels = _audio_format(av, clips, should_cancel)
    seams, corrections = _diagnose(av, clips, fps, width, height, should_cancel) if level_lock else ([], {})
    with tempfile.TemporaryDirectory(prefix=".continuity-assemble-", dir=os.path.dirname(path)) as scratch:
        partial = os.path.join(scratch, "assembled.mp4")
        try:
            plan = _packet_plan(av, clips, fps, width, height, crf, corrections, should_cancel, scratch)
        except (_CopyRejected, av.error.FFmpegError):
            plan = None
        spans = None
        if plan is not None:
            try:
                spans = _write_reel(av, partial, clips, fps, width, height, crf, corrections,
                                    rate, channels, metadata, should_cancel, plan)
            except (av.error.FFmpegError, _CopyRejected):
                # A codec signature, pacing test or final mux can still refuse
                # this combination. The full conformance path starts from zero.
                pass
        if spans is None:
            try:
                spans = _write_reel(av, partial, clips, fps, width, height, crf, corrections,
                                    rate, channels, metadata, should_cancel)
            except _CopyRejected as exc:
                raise MediaAssemblyError(str(exc)) from exc
        _verify(stamps)
        _cancel(should_cancel)
        os.replace(partial, path)
    methods = {span["video"] for span in spans}
    strategy = "mixed" if len(methods) > 1 else next(iter(methods))
    return {"width": width, "height": height, "fps": float(fps), "frames": sum(s["frames"] for s in spans),
            "spans": spans, "seams": seams, "assembly": strategy}
