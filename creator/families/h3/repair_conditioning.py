"""Disposable H3 repair conditioning without whole-shot keyframe latents."""

from copy import deepcopy

from ...compile import aligned_guide_prose, aligned_guide_tag
from ...prompt_techniques import canonicalize_prompt_inputs
from . import contextir, subjects


def repair_request(source):
    """Keep keyframe prose meaningful after removing its spatial conditioning.

    A face crop or a short motion/seam repair must not inject the original
    whole-frame latent. Its citations still describe that original frame,
    however: rebind only those citations on this temporary conditioning copy.
    Ordinary references, saved source text and asset identities are untouched.
    """
    if aligned_guide_tag(source):
        source = {**aligned_guide_prose(canonicalize_prompt_inputs(source)), "_bfs_repair_prose": True}
    bindings = {}
    for asset in source.get("assets") or []:
        if not isinstance(asset, dict):
            continue
        role, handle = asset.get("role"), asset.get("handle")
        if role in ("first_frame", "last_frame") and isinstance(handle, str) and handle:
            bindings[handle] = ("the original start frame" if role == "first_frame"
                                else "the original end frame")

    # Resolve source-vs-refined technique selection before rebinding, so a later
    # compiler projection cannot put the removed citations back into the prompt.
    request = deepcopy(canonicalize_prompt_inputs(source) if bindings else source)
    request.pop("face", None)
    request.pop("aligned_guide", None)
    if "assets" in request:
        request["assets"] = [asset for asset in request.get("assets") or []
                             if isinstance(asset, dict) and asset.get("role") == "reference"]
    if not bindings:
        return request

    def text(value):
        return subjects.bound_text(value, bindings) if isinstance(value, str) else value

    def fields(owner, names):
        if isinstance(owner, dict):
            for name in names:
                if name in owner:
                    owner[name] = text(owner[name])

    def sections(owner):
        if isinstance(owner, dict):
            for name, value in owner.items():
                owner[name] = text(value)

    fields(request, ("prompt", "soundscape", "music", "prompt_override"))
    sections(request.get("prompt_sections"))
    refined = request.get("refined")
    if isinstance(refined, dict):
        fields(refined, ("body",))
        sections(refined.get("sections"))
    for block in request.get("retention_blocks") or []:
        if isinstance(block, dict) and block.get("type") == "text":
            fields(block, ("text",))
        elif isinstance(block, dict) and block.get("type") == "subject":
            fields(block, ("rules",))
    for asset in (request.get("assets") or []) + (request.get("reference_annotations") or []):
        fields(asset, ("description", "usage_rules"))
        if isinstance(asset, dict):
            for panel in asset.get("panels") or []:
                fields(panel, ("description", "usage_rules"))

    for subject in request.get("subjects") or []:
        if not isinstance(subject, dict):
            continue
        fields(subject, ("description", "usage_rules", "replaces_what"))
        sections(subject.get("notes"))
        features = subject.get("features")
        if isinstance(features, list):
            for index, feature in enumerate(features):
                if isinstance(feature, str):
                    features[index] = text(feature)
                else:
                    fields(feature, ("is", "instead", "attr"))

        replaces = subject.get("replaces") or []
        replaces = [replaces] if isinstance(replaces, str) else replaces
        targets = [bindings[handle] for handle in replaces if handle in bindings]
        if targets:
            # `subjects.here` prunes unavailable replacement sources. Preserve
            # their meaning explicitly, including subjects whose only identity
            # was a replacement in a start/end frame. Do not invent a new ref.
            kind = {"person": "person", "object": "object", "scene": "scene",
                    "style": "style"}.get(subject.get("takes"), "person")
            description = str(subject.get("description") or "").strip()
            if not description:
                description = f"the {kind} in the video being repaired"
            target = contextir.replacement_target(subject.get("replaces_what"))
            subject["description"] = (description.rstrip(". ") + ", appearing in place of "
                                      + target + ", identified in " + " and ".join(targets) + ".")
    return request
