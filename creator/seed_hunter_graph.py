"""Construct one independent H3 candidate in the context of its authored timeline."""

from dataclasses import replace
import json
from time import monotonic

from . import compile as compiler


def prepare(data, action, authored):
    from . import seed_hunter

    started_at = monotonic()
    if not isinstance(action, dict) or action.get("stage") not in ("preview", "final"):
        raise ValueError("Invalid Seed Hunter stage.")
    project = data.get("project_id")
    if not project or compiler.piece_family(data) != "h3":
        raise ValueError("Seed Hunter needs a saved MiniMax H3 project.")
    run, slot, stage = action.get("run_id"), action.get("slot"), action["stage"]
    if type(slot) is not int or slot not in range(3):
        raise ValueError("Invalid Seed Hunter candidate.")
    record = seed_hunter.graph_slot(project, run, slot)
    if record["stage"] != stage:
        raise ValueError("This Seed Hunter reservation belongs to a different stage.")
    seed_hunter.validate_inputs(project, run, authored)
    return scoped(data, record, stage), {**record, "project_id": project,
                                         "run_id": run, "slot": slot, "stage": stage, "started_at": started_at}


def scoped(data, record, stage):
    segments = compiler.timeline_segments(data)
    matching = [i for i, card in enumerate(segments) if card.get("card_id") == record["card_id"]]
    if len(matching) != 1:
        raise ValueError("The Seed Hunter card was removed or its identity is ambiguous.")
    target = matching[0]
    if compiler.is_clip(segments[target]):
        raise ValueError("Seed Hunter requires a generated card, not an imported clip.")
    if compiler.is_held(segments[target]):
        raise ValueError("Unlock the card before using Seed Hunter.")
    if (target, target + 1) not in compiler.timeline_runs(data, segments):
        raise ValueError("Seed Hunter needs an independent generation pass; this card is merged.")
    if (data.get("hybrid_windows") or {}).get("mode", "off") != "off":
        raise ValueError("Close Hybrid Windows before running Seed Hunter.")
    # Preserve original positions for seam donors, storyboard, Clown and clip pins.
    # Only the requested card can sample. An unrelated held card cannot write a take.
    cards = [dict(card, hold=True) if not compiler.is_clip(card) else dict(card)
             for card in segments]
    cards[target] = dict(segments[target], hold=False, seed=record["comparison_seed"])
    for i, card in enumerate(cards):
        # A removed intervening card must not move a future clip's incoming
        # pin back onto the target when rendered_piece compacts held passes.
        if compiler.is_clip(card) and i != target + 1:
            card.update(continue_audio=False)
            card["continue"] = False
    rules = compiler.rules_of(data)
    target_edge = int(data.get("short_edge", rules.native_short_edge))
    if data.get("upscale") == "redetail":
        target_edge = 2 * compiler.first_pass_edge(data.get("sample_edge"), target_edge, rules)
    low_edge = min(target_edge, int(record["short_edge"]))
    if not rules.min_short_edge <= low_edge <= rules.native_short_edge:
        raise ValueError("Seed Hunter preview resolution is outside the H3 sampling range.")
    result = {**data, "segments": cards, "sample_edge": low_edge,
              "short_edge": target_edge if stage == "final" else low_edge,
              "upscale": "two_pass" if stage == "final" else "direct",
              "refine_upscaler": "trained"}
    if stage == "final":
        import folder_paths
        from . import joint_upscale

        if "final_steps" in record:
            result["refine_steps"] = record["final_steps"]
        elif data.get("refine_steps") is None:
            result["refine_steps"] = 2
        models = dict(data.get("models") or {})
        name = models.get("upscaler") or joint_upscale.DEFAULT_UPSCALER
        if not folder_paths.get_full_path("latent_upscale_models", name):
            raise ValueError("Select an installed trained H3 latent upscaler under Weights.")
        result["models"] = {**models, "upscaler": name}
    return result


def bind_settings(hunter, data, family, sampler, acceleration):
    from dataclasses import asdict
    from . import seed_hunter, settings, take_latents

    weights = family.weights_from_blob(data)
    selected = {slot: take_latents.model_stamp(spec.folder, weights.get(slot))
                for slot, spec in weights.slots.items() if weights.get(slot) and slot != "upscaler"}
    effective = asdict(sampler)
    effective.pop("seed", None)
    seed_hunter.bind_execution_settings(hunter["project_id"], hunter["run_id"], {
        "sampling": effective, "acceleration": asdict(acceleration), "models": selected,
        "seam_handoff": settings.seam_handoff(), "lora_loader": settings.lora_loader(),
        "lead_in": settings.turbo_lead_in()})


def emit_candidate(graph, hunter, family, links, segment, payload, shot, weights,
                   sampling, acceleration, seams, run, card, unique_id, *,
                   quality_seams, guide, face_payload, face_shot):
    from . import card_take_metadata, joint_takes, lora, pika, settings
    from . import media

    for node in graph.nodes.values():
        if node.class_type in ("MiniMaxH3ClipFrames", "MiniMaxH3ClipAudio", "ContinuityClownSource"):
            clip_data = node.inputs.get("clip_data")
            if isinstance(clip_data, str):
                media.resolve(json.loads(clip_data)["filename"])

    seed = hunter["seed"]
    stage = hunter["stage"]
    if stage == "preview":
        latent = family.emit_sampler(graph, links, segment, payload, shot, sampling,
                                     acceleration, weights, seed, run, scoped_preview=True,
                                     step_override=hunter.get("candidate_steps"))
        positive = segment.out(1)
        negative = graph.node("ConditioningZeroOut", conditioning=positive).out(0)
    else:
        source = graph.node("ContinuitySeedHunterLoad", project_id=hunter["project_id"],
                            run_id=hunter["run_id"], slot=hunter["slot"])
        refine = shot.refine or compiler.Refine(shot.width, shot.height,
                                                compiler.refine_denoise(payload["request"].get("refine_denoise")),
                                                "trained", compiler.refine_steps(payload["request"].get("refine_steps")))
        seed = hunter["final_seed"]
        latent, positive, negative = family.emit_refine(
            graph, links, segment, payload, replace(shot, refine=refine), weights, seams,
            source.out(0), sampling, acceleration, seed, run, capture_conditioning=True, guide=guide,
            resample_audio=hunter.get("final_audio_mode", "original") == "refine", scoped_preview=True,
            step_override=hunter.get("final_steps"))
        shot = replace(shot, width=refine.width, height=refine.height)

    latent = family.emit_seam_quality(graph, links, shot, quality_seams, None, latent,
                                     card, unique_id, report=False)
    head = shot.feather if shot.feather > 1 else 0
    tail = (shot.ends_feather if shot.ends_feather > 1 else 0) + shot.guide_head_padding
    footage = graph.node("MiniMaxH3Reel", samples=latent, vae=links.vae, audio_vae=links.audio_vae,
                         head=head, tail=tail, fps=float(family.rules.fps))
    if shot.motion_fix:
        footage = family.emit_motion_fix(graph, links, payload, shot, footage, latent, head,
                                         weights, sampling, acceleration, seed, scoped_preview=True)
    if shot.face:
        footage = family.emit_face(graph, links, face_payload, face_shot, shot.face, footage,
                                   weights, sampling, acceleration, seed, scoped_preview=True)
    clean = pika.without_duplicate_adapter(payload, shot.checkpoint, weights)
    adapters = compiler.active_loras(clean["request"].get("loras"), shot.checkpoint, family.id)
    loras = [(entry["name"], float(entry.get("strength", 1.0))) for entry in adapters]
    capture = joint_takes.capture_data(weights, shot, family.rules.fps, head=head, tail=tail,
                                       loras=loras, seed=seed)
    eligible = not (any(lora.modality(entry) for entry in adapters) or shot.face or shot.motion_fix
                    or shot.seam_join_match or (guide is not None and shot.guide is not None)
                    or payload.get("pin_lineage") or payload.get("keystone")
                    or payload.get("seam_road") == "clown")
    output = graph.node("ContinuitySeedHunterSave", source=footage.out(1), samples=latent,
                        positive=positive, negative=negative, capture=capture, card=card,
                        joint_eligible=eligible, project_id=hunter["project_id"],
                        run_id=hunter["run_id"], slot=hunter["slot"], stage=stage,
                        crf=settings.video_crf(), lineage=json.dumps(payload.get("pin_lineage")),
                        started_at=hunter["started_at"],
                        model_prompt=card_take_metadata.readable_prompt(payload, shot, family.id))
    output.set_override_display_id(unique_id)
    return graph
