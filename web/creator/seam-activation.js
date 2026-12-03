import * as S from "./state.js";

export function clownUnavailable(piece, segment, { continuing = S.continues(segment) } = {}) {
  const index = piece.segments.indexOf(segment);
  if (!continuing || index < 1) return "";
  if (piece.models?.backend === "raylight") return "Clown seams require local H3 sampling; disable Raylight for this render.";
  const pass = S.passOf(piece, index);
  if (piece.guide?.on === true && [piece, ...(pass?.segments ?? [segment])].some((state) => {
    const guide = S.guideAsset(state);
    return guide && !S.muted(guide);
  })) return "Clown seams cannot use an H3 ControlNet guide on the same sampling pass.";
  return "";
}

/** Plan only: adopted media and every authored choice remain untouched. */
export function toneActivationPlan(piece, segment, { handoff = S.seamPreferences(segment).video_handoff } = {}) {
  const index = piece.segments.indexOf(segment);
  if (!S.canDo(piece, "seam_options") || S.isClip(segment)) {
    return { problem: "This option is available only for H3 generated cards." };
  }
  if (index < 1) return { problem: "The first segment has no earlier source." };
  const pass = S.passOf(piece, index);
  if (pass?.start !== index) {
    return { problem: "This card is inside a merged generation. Set tone correction on the first card of that pass." };
  }
  const blocked = S.blockedReason(segment, "continue");
  if (blocked) return { problem: blocked };
  const donorIndex = S.continueSource(segment, index) - 1;
  const donorPass = S.passOf(piece, donorIndex);
  const donor = donorPass?.segments[0];
  if (!donor || donorPass.end > index || (S.isHeld(donor) && !S.isKept(donor))) {
    return { problem: "This card has no earlier generated source available for tone correction." };
  }
  if (S.isClip(donor)) return { problem: "Tone correction is unavailable when the source is supplied footage." };
  const clownBlocked = handoff === "clown" ? clownUnavailable(piece, segment, { continuing: true }) : "";
  if (clownBlocked) return { problem: clownBlocked };

  // A held receiver plays its existing take today. Its future generation's
  // own duration, not that take's length, pays for the proposed head blend.
  const segments = piece.segments.map((card, position) => position >= pass.start && position < pass.end
    ? { ...card, hold: false } : card);
  const preview = { ...piece, segments };
  const maximum = S.maxFeather(segments[index], preview);
  const current = S.feather(segment, piece);
  const keep = S.continues(segment) && current > 1 && current <= maximum;
  const frames = keep ? current : S.featherGridOf(piece).filter((value) => value > 1 && value <= Math.min(22, maximum)).pop();
  if (!frames) return { problem: "No legal video blend fits this source and the card's head and tail limits. Increase the available duration or reduce the other blend first." };
  const signature = JSON.stringify({
    family: S.pieceFamily(piece), handoff, guide: piece.guide, backend: piece.models?.backend,
    preferences: S.seamPreferences(segment),
    cards: piece.segments.map((card) => ({
      card_id: card.card_id, kind: card.kind, duration_s: card.duration_s, auto_duration: card.auto_duration,
      continue: card.continue, continue_from: card.continue_from, feather: card.feather,
      merge: card.merge, hold: card.hold, take: S.takeOn(card), trim: card.trim,
      assets: (card.assets ?? []).filter((asset) => ["first_frame", "last_frame", "guide"].includes(asset.role)),
    })),
  });
  return { index, donor, frames, signature, needsConfirmation: !keep };
}
