"""Geiru availability for an already routed, compiled sequence of passes."""

from . import raylight, settings


def _native(family, shot):
    return (shot is not None and family.hands_latents
            and not shot.face and not shot.refine
            and not (shot.motion_fix and family.fixes_motion)
            and shot.ends_feather <= 1)


def _fits(source, target, weights):
    return ((source.width, source.height) == (target.width, target.height)
            and weights.get(source.checkpoint) == weights.get(target.checkpoint))


def inspect(family, payloads, compiled, weights, *, default_handoff=None,
            acceleration=None, guide=None):
    """A pass-index report for requested Geiru. The graph also checks live links.

    Roots follow the picture source the queue compiled, not card order alone.
    Hard cuts start a fresh root. Missing or processed roots cannot be recreated
    from pixels by this option. Audio delivery is separate.
    """
    if not any(payload.get("geiru_keystone") is True for payload in payloads):
        return {}

    default_handoff = default_handoff or settings.seam_handoff()
    report, roots = {}, []
    for index, (payload, shot) in enumerate(zip(payloads, compiled)):
        source = payload.get("continue_from", index - 1)
        continues = bool(shot is not None and shot.continues
                         and type(source) is int and 0 <= source < index)
        root = roots[source] if continues else index if shot is not None else None
        roots.append(root)
        if payload.get("geiru_keystone") is not True:
            continue

        if family.id != "h3":
            reason = "Geiru quality hold requires MiniMax H3."
        elif not continues or shot.feather <= 1:
            reason = "Geiru quality hold requires a blended incoming picture seam."
        elif (shot.seam_handoff or default_handoff) != "masked":
            reason = "Geiru quality hold requires a masked latent handoff."
        elif guide is not None and shot.guide is not None:
            reason = "Geiru quality hold is unavailable with a ControlNet guide."
        elif acceleration is not None and (
                getattr(acceleration, "vdn", "off") != "off"
                or (getattr(acceleration, "vsa", None) or {}).get("enabled") is True):
            reason = "Geiru quality hold is unavailable with VDN or VSA."
        elif not _native(family, compiled[source]):
            reason = "The preceding shot does not have a reusable video latent."
        elif root is None or not _native(family, compiled[root]):
            reason = "The first shot of this scene does not have a reusable video latent."
        elif not all(_fits(compiled[at], shot, weights) for at in (source, root)):
            reason = "The preceding and scene-start latents must match this shot's model and canvas."
        else:
            report[index] = {
                "status": "ready", "baseline": root,
                "capstone": not (shot.ends_on or shot.ends_on_audio or shot.last_frame),
                "attention": (not raylight.enabled(weights)
                              and getattr(acceleration, "attention", "default") == "default"),
            }
            continue
        report[index] = {"status": "waiting", "reason": reason, "baseline": root,
                         "capstone": False, "attention": False}
    return report
