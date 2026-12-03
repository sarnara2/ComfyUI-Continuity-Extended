import { normalizeSpeechRangeRecord, transformSpeechRangeMap } from "./speech-ranges.js";

export const CARD_GLOBAL_FIELDS = ["prompt", "soundscape", "music"];
const refinementsEpoch = new WeakMap();

export function cardGlobalRefinementEpoch(card) {
  return refinementsEpoch.get(card) ?? 0;
}

export function invalidateCardGlobalRefinements(card) {
  refinementsEpoch.set(card, cardGlobalRefinementEpoch(card) + 1);
}

export function clearCardGlobalRefinements(card) {
  invalidateCardGlobalRefinements(card);
  if (card.global_overrides) delete card.global_overrides.refined;
}

export function cardGlobalSpeechRanges(owner, fields = owner) {
  const out = {};
  for (const key of CARD_GLOBAL_FIELDS) {
    if (typeof fields?.[key] !== "string") continue;
    const range = normalizeSpeechRangeRecord(owner?.speech_ranges?.[key], fields?.[key]);
    if (range) out[key] = range;
  }
  return out;
}

export function cardGlobalRefinements(owner) {
  const out = {};
  for (const key of CARD_GLOBAL_FIELDS) {
    const row = owner?.refined?.[key];
    if (typeof row?.text !== "string") continue;
    const ranges = cardGlobalSpeechRanges(row, { [key]: row.text });
    out[key] = { text: row.text, ...(ranges[key] ? { speech_ranges: { [key]: ranges[key] } } : {}) };
  }
  return out;
}

export function cardGlobalLayer(owner, field, source = "auto") {
  const result = owner?.refined?.[field];
  if (source !== "original" && typeof result?.text === "string") {
    return { text: result.text, kind: "refined", owner: result };
  }
  if (source === "refined") return null;
  return { text: typeof owner?.[field] === "string" ? owner[field] : "", kind: "original", owner };
}

export function effectiveCardGlobalLayer(owner, field) {
  const translation = owner?.translations?.[field];
  if (translation?.enabled === true && translation.text?.trim()) {
    const source = cardGlobalLayer(owner, field, translation.source_mode);
    if (source?.text === translation.source && source.kind === translation.source_kind) {
      return { text: translation.text, kind: "translation", owner: translation };
    }
  }
  return cardGlobalLayer(owner, field);
}

/** Rebind the same field and its protected ranges together after a tag rename. */
export function rewriteCardGlobalLayers(owner, rewrite) {
  if (!owner) return false;
  let changed = false;
  const write = (holder, fields) => {
    let edited = false;
    for (const field of fields) {
      if (typeof holder?.[field] !== "string") continue;
      const value = rewrite(holder[field]);
      if (value !== holder[field]) { holder[field] = value; edited = true; }
    }
    if (edited) { transformSpeechRangeMap(holder, rewrite); changed = true; }
  };
  write(owner, CARD_GLOBAL_FIELDS);
  for (const field of CARD_GLOBAL_FIELDS) {
    write(owner.refined?.[field], ["text"]);
    write(owner.translations?.[field], ["text", "source"]);
  }
  return changed;
}
