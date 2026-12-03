"""Optional, bounded seam correction and measurements, without a model run.

Join matching measures equal phases of H3's five-step video cycle. It only
changes newly generated video, respects protected mask entries, and leaves the
audio tensor, inherited prefix, and unrelated metadata alone. This is a modest
post-sample correction, not a replacement for conditioning or a guarantee of
better pictures. Moving shots and insufficient evidence pass through unchanged.

Audio measurements compare a known source tail with the untrimmed new head,
end-aligned at the known seam time even when the sound window is shorter.
They do not infer an overlap from file lengths, shift audio, or alter samples.
There is no dependency on another custom-node package.
"""

import math

import torch
import torch.nn.functional as F


def _streams(latent):
    packed = latent.get("samples") if isinstance(latent, dict) else latent
    if getattr(packed, "is_nested", False):
        parts = packed.unbind()
        if len(parts) != 2:
            raise ValueError("expected a video/audio latent pair")
        return packed, parts[0], parts[1]
    return packed, packed, None


def _skipped(reason, **values):
    return {"status": "skipped", "reason": reason, **values}


def encode_join_context(vae, images, latent, *, resize=None):
    """Encode only an actual delivered tail, at the incoming latent's canvas.

    Unlike the original sampler's latent, this also describes a saved/cropped
    take or the final face/motion-repaired and end-trimmed frames. It is used
    only for measurement, never substituted for a protected guide or audio.
    No source file or source tensor is written. ``resize`` is the core H3
    presentation helper; an injectable equivalent keeps CPU tests model-free.
    """
    try:
        _, target, _ = _streams(latent)
    except (TypeError, ValueError, AttributeError):
        return None
    if (not torch.is_tensor(images) or images.ndim != 4
            or not images.is_floating_point() or images.shape[-1] < 3
            or not torch.is_tensor(target) or target.ndim != 5
            or min(images.shape) < 1 or min(target.shape) < 1):
        return None
    frames = int(images.shape[0])
    if not 5 <= frames <= 73 or (frames - 5) % 17:
        return None
    if resize is None:
        from comfy_extras.nodes_minimax_h3 import _resize
        resize = _resize
    height, width = int(target.shape[-2]) * 16, int(target.shape[-1]) * 16
    encoded = vae.encode(resize(images, width, height, "center"))
    steps = (frames - 5) // 17 * 5 + 2
    if (not torch.is_tensor(encoded) or encoded.ndim != 5 or not encoded.is_floating_point()
            or encoded.shape[2] != steps
            or tuple(encoded.shape[:2] + encoded.shape[-2:])
                != tuple(target.shape[:2] + target.shape[-2:])):
        return None
    return {"samples": encoded}


def apply_join_match(latent, context_latent, context_frames, *, strength=0.5,
                     protected_tail_frames=0):
    """Return ``(latent, report)``; every no-op returns the original object.

    ``context_latent`` must describe the actual delivered source, at the same
    canvas and H3 temporal phase. Callers must not substitute a pre-repair or
    differently trimmed latent. ``context_frames`` is the *actual* pinned head.
    Strength is in [0, 1]; zero is an exact no-op. At full strength, gain is
    capped at +/-5 percent and mean correction at 0.1 source standard deviation.
    ``protected_tail_frames`` covers explicit end guides even without a mask;
    use one for a single end-image anchor, or the actual end blend's length.
    Every latent step touching that pixel interval is preserved. The correction
    tapers to zero over up to five preceding new steps to avoid a fresh jump at
    the protected end. This intentionally does not copy fine-detail processing or
    whole-clip/pinned-row correction: locked pixels remain locked here.
    """
    try:
        strength = float(strength)
        frames = int(context_frames)
        tail_frames = int(protected_tail_frames)
        if float(context_frames) != frames or float(protected_tail_frames) != tail_frames or tail_frames < 0:
            return latent, _skipped("invalid_settings")
    except (TypeError, ValueError, OverflowError):
        return latent, _skipped("invalid_settings")
    if not math.isfinite(strength) or not 0 <= strength <= 1:
        return latent, _skipped("invalid_strength")
    if strength == 0:
        return latent, _skipped("disabled")
    if frames < 5 or (frames - 5) % 17:
        return latent, _skipped("no_aligned_overlap")
    try:
        packed, video, audio = _streams(latent)
        _, source, _ = _streams(context_latent)
    except (TypeError, ValueError, AttributeError):
        return latent, _skipped("invalid_latent")
    if (not isinstance(latent, dict) or not torch.is_tensor(video)
            or not torch.is_tensor(source) or video.ndim != 5 or source.ndim != 5
            or min(video.shape) < 1 or min(source.shape) < 1
            or not video.is_floating_point() or not source.is_floating_point()):
        return latent, _skipped("invalid_latent")
    if tuple(video.shape[:2] + video.shape[-2:]) != tuple(source.shape[:2] + source.shape[-2:]):
        return latent, _skipped("different_canvas")
    steps = (frames - 5) // 17 * 5 + 2
    # Both sources must be complete H3 cycles. A tail slice can otherwise look
    # statistically different just because its token phase is different.
    if video.shape[2] % 5 != 2 or source.shape[2] % 5 != 2:
        return latent, _skipped("different_phase")
    first = steps + 4  # same phase as the source's last step, outside the pin
    # Decode tokens follow 1,4,4,4,4 pixel frames. Walk backwards because a
    # single last-frame guide still overlaps the final four-frame token.
    tail_steps, covered = 0, 0
    while covered < tail_frames and tail_steps < video.shape[2]:
        covered += (1, 4, 4, 4, 4)[(video.shape[2] - tail_steps - 1) % 5]
        tail_steps += 1
    stop = video.shape[2] - tail_steps
    if source.shape[2] < max(steps, 7) or first + 5 >= stop:
        return latent, _skipped("too_short")
    # Measure in float32, but do not copy or cast the whole source latent.
    a = source[:, :, -1].detach().to(device=video.device, dtype=torch.float32)
    a0 = source[:, :, -6].detach().to(device=video.device, dtype=torch.float32)
    b = video[:, :, first].detach().float()
    b1 = video[:, :, first + 5].detach().float()
    if not all(bool(torch.isfinite(x).all()) for x in (a0, a, b, b1)):
        return latent, _skipped("nonfinite_measurement")
    dims = (-2, -1)
    mean = lambda x: x.mean(dim=dims, keepdim=True)
    std = lambda x: x.std(dim=dims, keepdim=True, unbiased=False)
    ma, ma0, mb, mb1 = (mean(x) for x in (a, a0, b, b1))
    sa, sa0, sb, sb1 = (std(x) for x in (a, a0, b, b1))
    scale = sa.clamp(min=1e-6)
    # Remove channel means so a mere exposure step is not mistaken for motion.
    def movement(x, y):
        delta = (x - mean(x)) - (y - mean(y))
        return float((delta.square().mean(dim=dims, keepdim=True).sqrt() / scale).mean())
    motion = max(movement(a, a0), movement(b1, b))
    boundary = movement(b, a)
    report = {"context_frames": frames, "strength": strength,
              "protected_tail_frames": tail_frames, "protected_tail_steps": tail_steps,
              "motion": motion, "boundary_change": boundary}
    if motion > 0.20 or boundary > 0.35:
        return latent, _skipped("moving_or_changed_scene", **report)
    if float(sa.mean()) < 1e-5 or float(sb.mean()) < 1e-5:
        return latent, _skipped("flat_measurement", **report)
    jump = ma - mb
    normal = torch.maximum((ma - ma0).abs(), (mb1 - mb).abs())
    change_mean = jump.abs() > torch.maximum(normal * 3.0, scale * 0.015)
    offset = torch.where(change_mean, jump.clamp(min=-0.1 * scale, max=0.1 * scale), 0.0)
    ratio = sa / sb.clamp(min=1e-6)
    natural_spread = torch.maximum((sa - sa0).abs(), (sb1 - sb).abs())
    change_spread = (sa - sb).abs() > torch.maximum(natural_spread * 3.0, scale * 0.015)
    gain = torch.where(change_spread, ratio.clamp(0.95, 1.05), 1.0)
    if not bool(change_mean.any() or change_spread.any()):
        return latent, _skipped("already_matched", **report)
    offset, gain = offset * strength, 1 + (gain - 1) * strength
    # Keep hard pins, including a protected end anchor. Fractional masks remain
    # untouched too: only fully generated (mask == 1) entries are eligible.
    mask = latent.get("noise_mask")
    video_mask = None
    if mask is not None:
        try:
            video_mask = mask.unbind()[0] if getattr(mask, "is_nested", False) else mask
            video_mask = torch.broadcast_to(video_mask, video.shape).to(device=video.device)
        except (TypeError, ValueError, RuntimeError, AttributeError):
            return latent, _skipped("incompatible_mask", **report)
    tail = video[:, :, steps:stop].float()
    mb, offset, gain = (x.unsqueeze(2) for x in (mb, offset, gain))
    adjusted = (tail - mb) * gain + mb + offset
    if tail_steps:
        fade = min(5, stop - steps)
        weights = torch.ones(stop - steps, device=video.device)
        weights[-fade:] = torch.linspace(1.0, 0.0, fade, device=video.device)
        adjusted = tail + (adjusted - tail) * weights.view(1, 1, -1, 1, 1)
    adjusted = adjusted.to(dtype=video.dtype)
    if video_mask is not None:
        adjusted = torch.where(video_mask[:, :, steps:stop] == 1, adjusted, video[:, :, steps:stop])
    if not bool(torch.isfinite(adjusted).all()):
        return latent, _skipped("nonfinite_result", **report)
    if torch.equal(adjusted, video[:, :, steps:stop]):
        return latent, _skipped("protected_or_unchanged", **report)
    corrected = video.clone()
    corrected[:, :, steps:stop] = adjusted
    output = dict(latent)
    output["samples"] = type(packed)((corrected, audio)) if audio is not None else corrected
    return output, {"status": "applied", **report,
                    "max_gain_change": float((gain - 1).abs().max()),
                    "max_mean_change": float(offset.abs().max())}


def _audio(audio):
    if not isinstance(audio, dict):
        raise ValueError("expected AUDIO")
    rate = float(audio.get("sample_rate", 0))
    wave = audio.get("waveform")
    if (not math.isfinite(rate) or rate <= 0 or not torch.is_tensor(wave)
            or wave.ndim != 3 or min(wave.shape) < 1):
        raise ValueError("invalid AUDIO")
    return wave, rate


def _db(rms):
    return 20.0 * math.log10(max(float(rms), 1e-12))


def _windowed_delay(source, incoming, rate, max_lag, initial_lag=0):
    """Track bounded local correlation peaks without changing either signal.

    Keep channels separate: stereo signals must not cancel in a mono average.
    Multiple similarly strong peaks are reported as ambiguous, not confident
    timing. Only trustworthy windows contribute to the drift fit.
    """
    count = min(source.shape[-1], incoming.shape[-1])
    window, hop = max(8, round(rate * 0.05)), max(1, round(rate * 0.025))
    if count < window:
        return {"status": "unavailable", "reason": "insufficient_windows"}
    rows, previous = [], int(initial_lag)
    for at in range(0, count - window + 1, hop):
        lo, hi = max(0, at - max_lag), min(count, at + window + max_lag)
        ref = source[:, lo:hi].double()
        probe = incoming[:, at:at + window].double()
        probe = probe - probe.mean(-1, keepdim=True)
        energy = probe.square().sum()
        if float(energy) < 1e-12:
            rows.append({"time_s": at / rate, "reliable": False, "reason": "silent_window"})
            continue
        size = 1 << (ref.shape[-1] + window - 1).bit_length()
        numerator = torch.fft.irfft(torch.fft.rfft(ref, n=size)
            * torch.fft.rfft(probe, n=size).conj(), n=size).sum(0)
        sums = F.pad(ref.cumsum(-1), (1, 0))
        powers = F.pad(ref.square().cumsum(-1), (1, 0))
        local_sum = sums[:, window:] - sums[:, :-window]
        local_power = powers[:, window:] - powers[:, :-window]
        variance = (local_power - local_sum.square() / window).sum(0).clamp(min=0)
        valid = ref.shape[-1] - window + 1
        curve = numerator[:valid] / (variance * energy).sqrt().clamp(min=1e-12)
        curve = curve.clamp(-1, 1)
        best = float(curve.max())
        left = F.pad(curve[:-1], (1, 0), value=-float("inf"))
        right = F.pad(curve[1:], (0, 1), value=-float("inf"))
        peaks = torch.nonzero((curve >= best - 0.02) & (curve >= left) & (curve >= right)).flatten()
        expected = at - lo - previous
        picked = int(peaks[(peaks - expected).abs().argmin()])
        lag = at - lo - picked
        ambiguous = len(peaks) > 1 and int(peaks.max() - peaks.min()) > max(2, round(rate * 0.002))
        edge = max_lag > 0 and picked in (0, valid - 1)
        reliable = float(curve[picked]) >= 0.6 and not ambiguous and not edge
        rows.append({"time_s": at / rate, "lag_ms": lag * 1000.0 / rate,
                     "correlation": float(curve[picked]), "reliable": reliable,
                     "ambiguous": bool(ambiguous), "at_search_limit": bool(edge)})
        if reliable:
            previous = lag
    trusted = [row for row in rows if row["reliable"]]
    ratio = len(trusted) / max(1, len(rows))
    coverage = trusted[-1]["time_s"] - trusted[0]["time_s"] + window / rate if trusted else 0.0
    fit_ready = len(trusted) >= 3 and ratio >= 0.5 and coverage >= min(0.2, count / rate * 0.5)
    result = {"status": "ok" if fit_ready else "low_confidence",
              "window_ms": 50.0, "hop_ms": 25.0, "windows": rows,
              "window_count": len(rows), "reliable_windows": len(trusted),
              "reliable_window_ratio": ratio, "coverage_seconds": coverage,
              "ambiguous_windows": sum(bool(row.get("ambiguous")) for row in rows)}
    if fit_ready:
        times = torch.tensor([row["time_s"] for row in trusted], dtype=torch.float64)
        lags = torch.tensor([row["lag_ms"] for row in trusted], dtype=torch.float64)
        centred = times - times.mean()
        slope = float((centred * (lags - lags.mean())).sum() / centred.square().sum().clamp(min=1e-12))
        residual = lags - (lags.mean() + centred * slope)
        group = max(1, len(trusted) // 4)
        result.update(start_lag_ms=float(lags[:group].median()),
                      end_lag_ms=float(lags[-group:].median()), drift_ms_per_s=slope,
                      fit_error_ms=float(residual.abs().median()))
    return result


def audio_seam_metrics(source_audio, incoming_audio, overlap_seconds, *, max_lag_ms=25.0):
    """Measure a source tail ending at a known untrimmed incoming seam time.

    ``overlap_seconds`` is the end of the pinned head on the incoming timeline,
    not the independent audio-context length. A shorter source tail is compared
    against the equally short incoming interval *ending* there. A longer one
    only compares the interval with non-negative incoming time. The incoming
    audio must actually reach that endpoint; do not infer it from file ends.

    Positive ``lag_ms`` means incoming sound is late. Correlation measures
    waveform similarity, not perceptual quality or whether music is correct.
    ``background_delta_db`` compares 20 ms windows that were quietest in the
    source; it is a rough background-level measure, not noise separation.
    Same-rate audio is analysed at its native rate. Different-rate audio is
    converted once to the lower rate with ComfyUI's torchaudio sinc resampler;
    a missing resampler skips the diagnostic rather than aliasing the signal.
    The currently supported 73-frame head bounds the analysis to 73/24 seconds.
    ``windowed`` separately tracks local timing, ambiguity and reliable-window
    coverage. Drift is omitted unless enough trustworthy windows cover the span.
    Lag is always an estimate: weak correlation or a best value at the search
    boundary is flagged explicitly and must not be read as proven delay.
    Silence, mismatched channels/batches and insufficient overlap are reported
    as skipped, never as a successful match. Inputs are never modified.
    """
    try:
        duration, lag_limit = float(overlap_seconds), float(max_lag_ms)
        a, ar = _audio(source_audio)
        b, br = _audio(incoming_audio)
    except (TypeError, ValueError, OverflowError):
        return _skipped("invalid_audio_or_settings")
    if (not math.isfinite(duration) or not 0.05 <= duration <= 73 / 24
            or not math.isfinite(lag_limit)
            or not 0 <= lag_limit <= 100):
        return _skipped("invalid_audio_or_settings")
    if a.shape[:2] != b.shape[:2]:
        return _skipped("different_channels_or_batches")
    end_b = round(duration * br)
    if end_b > b.shape[-1]:
        return _skipped("insufficient_overlap")
    compared = min(duration, a.shape[-1] / ar)
    if compared < 0.05:
        return _skipped("insufficient_overlap")
    na, nb = round(compared * ar), round(compared * br)
    a = a[..., -na:].detach().to(device="cpu", dtype=torch.float32)
    b = b[..., end_b - nb:end_b].detach().to(device="cpu", dtype=torch.float32)
    if not bool(torch.isfinite(a).all() and torch.isfinite(b).all()):
        return _skipped("nonfinite_audio")
    rate = min(ar, br)
    count = max(2, round(compared * rate))
    if ar != br:
        try:
            from torchaudio.functional import resample
            if ar != rate:
                a = resample(a, ar, rate)
            if br != rate:
                b = resample(b, br, rate)
        except (ImportError, OSError, RuntimeError, ValueError):
            return _skipped("resample_unavailable")
    # Resampling may yield one extra sample. Preserve the common endpoint.
    count = min(count, a.shape[-1], b.shape[-1])
    a, b = a[..., -count:].flatten(0, 1), b[..., -count:].flatten(0, 1)
    if min(float(a.square().mean().sqrt()), float(b.square().mean().sqrt())) < 1e-6:
        return _skipped("silent_overlap", seam_end_seconds=duration, compared_seconds=compared)
    ac, bc = a - a.mean(-1, keepdim=True), b - b.mean(-1, keepdim=True)
    if min(float(ac.square().mean().sqrt()), float(bc.square().mean().sqrt())) < 1e-7:
        return _skipped("no_waveform_variation", seam_end_seconds=duration, compared_seconds=compared)
    max_lag = min(round(lag_limit * rate / 1000.0), count // 4)
    # FFT provides all cross-correlations in O(N log N). Per-lag means and
    # energies still use the exact intersecting samples, avoiding edge bias.
    size = 1 << (2 * count - 1).bit_length()
    cross = torch.fft.irfft(torch.fft.rfft(bc, n=size) * torch.fft.rfft(ac, n=size).conj(), n=size).sum(0)
    def prefixes(x):
        return F.pad(x.sum(0).cumsum(0), (1, 0)), F.pad(x.square().sum(0).cumsum(0), (1, 0))
    ap, a2p = prefixes(ac)
    bp, b2p = prefixes(bc)
    channels = a.shape[0]
    best = (-float("inf"), 0)
    for lag in range(-max_lag, max_lag + 1):
        alo, ahi = max(0, -lag), min(count, count - lag)
        blo, bhi = alo + lag, ahi + lag
        n = (ahi - alo) * channels
        asum, bsum = ap[ahi] - ap[alo], bp[bhi] - bp[blo]
        aa = (a2p[ahi] - a2p[alo] - asum.square() / n).clamp(min=0)
        bb = (b2p[bhi] - b2p[blo] - bsum.square() / n).clamp(min=0)
        denominator = float((aa * bb).sqrt())
        if denominator < 1e-12:
            continue
        value = float((cross[lag % size] - asum * bsum / n) / denominator)
        # Equal correlations prefer the smallest shift, useful for periodic tones.
        if value > best[0] + 1e-7 or (abs(value - best[0]) <= 1e-7 and abs(lag) < abs(best[1])):
            best = (value, lag)
    if not math.isfinite(best[0]):
        return _skipped("no_waveform_variation", seam_end_seconds=duration, compared_seconds=compared)
    correlation, lag = best
    windowed = _windowed_delay(a, b, rate, max_lag, initial_lag=lag)
    alo, ahi = max(0, -lag), min(count, count - lag)
    a, b = a[:, alo:ahi], b[:, alo + lag:ahi + lag]
    a_rms, b_rms = a.square().mean().sqrt(), b.square().mean().sqrt()
    window = max(1, round(rate * 0.02))
    windows = a.shape[-1] // window
    end = windows * window
    ae = a[:, :end].reshape(channels, windows, window).square().mean((0, 2))
    be = b[:, :end].reshape(channels, windows, window).square().mean((0, 2))
    quiet = torch.argsort(ae)[:max(1, math.ceil(windows * 0.1))]
    return {"status": "ok", "seam_end_seconds": duration, "compared_seconds": compared,
            "analysis_rate": rate,
            "lag_ms": lag * 1000.0 / rate, "correlation": max(-1.0, min(1.0, correlation)),
            "search_limit_ms": max_lag * 1000.0 / rate,
            "lag_at_search_limit": max_lag > 0 and abs(lag) == max_lag,
            "lag_is_estimate": True, "low_correlation": correlation < 0.5,
            "level_delta_db": _db(b_rms) - _db(a_rms),
            "background_delta_db": _db(be[quiet].mean().sqrt()) - _db(ae[quiet].mean().sqrt()),
            "source_rms_dbfs": _db(a_rms), "incoming_rms_dbfs": _db(b_rms),
            "windowed": windowed}
