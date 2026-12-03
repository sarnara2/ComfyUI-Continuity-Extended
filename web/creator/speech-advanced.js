// Literal authoring helpers. No model calls, inferred speakers, or prose edits.
export const CUTOFF_AUTHORED = "<cutoff>";
export const CUTOFF_NATIVE = "<|cutoff|>";
export const SCENE_TRANSITION = "<scenetrans>";
export const CONTINUITY_VOICE = "audio continues seamlessly across the cut";

export const INLINE_SPEECH_EFFECTS = [
  { id: "pause", label: "Short pause", token: "<pause>" },
  { id: "long-pause", label: "Long pause", token: "<long pause>" },
  { id: "softer", label: "Softer delivery", token: "<softer>" },
  { id: "inhale", label: "Inhale", token: "<inhale>" },
  { id: "breath", label: "Breath", token: "<breath>" },
  { id: "giggles", label: "Giggles", token: "[giggles]" },
  { id: "nervous-laugh", label: "Nervous laugh", token: "[nervous laugh]" },
  { id: "wheezing", label: "Wheezing", token: "[wheezing]" },
];

export function hasExperimentalSpeechEffects(value) {
  const text = String(value ?? "");
  return /<\/?i>/.test(text) || INLINE_SPEECH_EFFECTS.some(entry => text.includes(entry.token));
}

const offset = (value, at) => Math.max(0, Math.min(value.length, Number.isInteger(at) ? at : 0));
export function insertSpeechEffect(value, start, end, effect) {
  const text = String(value ?? ""), from = offset(text, start), to = Math.max(from, offset(text, end));
  if (effect === "emphasis") {
    if (from === to) return null;
    const selected = text.slice(from, to);
    return { text: text.slice(0, from) + "<i>" + selected + "</i>" + text.slice(to),
      start: from + 3, end: to + 3 };
  }
  const token = INLINE_SPEECH_EFFECTS.find(entry => entry.id === effect)?.token;
  if (!token) return null;
  // Insertion does not consume selected spoken words. Emphasis is the only wrap.
  return { text: text.slice(0, from) + token + text.slice(from), start: from + token.length, end: from + token.length };
}

export function speechEnding(value) {
  return /(?:<cutoff>|<\|cutoff\|>)\s*$/.test(String(value ?? "")) ? "cutoff" : "normal";
}

export function setSpeechEnding(value, ending) {
  const text = String(value ?? "");
  const marker = /(?:<cutoff>|<\|cutoff\|>)(\s*)$/.exec(text);
  if (ending === "cutoff") {
    if (marker) return text; // Preserve an authored native token and spacing.
    return text + CUTOFF_AUTHORED;
  }
  return marker ? text.slice(0, marker.index) + marker[1] : text;
}

export function speechBoundaries(value) {
  const text = String(value ?? "");
  return { starts: /^\s*<scenetrans>/.test(text), ends: /<scenetrans>\s*$/.test(text) };
}

export function setSpeechBoundary(value, side, enabled) {
  const text = String(value ?? ""), state = speechBoundaries(text);
  if (side === "starts") {
    if (enabled) return state.starts ? text : SCENE_TRANSITION + text;
    return text.replace(/^(\s*)<scenetrans>/, "$1");
  }
  if (side === "ends") {
    if (enabled) return state.ends ? text : text + SCENE_TRANSITION;
    return text.replace(/<scenetrans>(\s*)$/, "$1");
  }
  return text;
}

/** The official authoring guide spells <cutoff>; the released native H3
 * tokenizer declares only <|cutoff|> (id 151671). Map complete dialogue bodies
 * at the H3 compile boundary, never the source editor or unrelated prose. */
export function mapNativeSpeechCutoff(value) {
  return String(value ?? "").replace(/<d>(?:(?!<\/?d>)[\s\S])*<\/d>/g,
    block => block.replaceAll(CUTOFF_AUTHORED, CUTOFF_NATIVE));
}

function dialoguePart(raw) {
  const text = String(raw ?? "");
  const parts = [...text.matchAll(/<d>(?:(?!<\/?d>)[\s\S])*<\/d>/g)];
  if (parts.length !== 1) throw new Error("Choose one complete dialogue in each shot.");
  const part = parts[0], inside = part[0].slice(3, -4);
  const language = /^\[[^\]\n]{1,40}\][ \t]?/.exec(inside)?.[0] ?? "";
  const marker = /^\(S(@[A-Za-z][A-Za-z0-9_-]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_-]*)*)\)[ \t]+/.exec(text);
  if (!marker) throw new Error("Choose dialogue with an existing Cast speaker binding.");
  return { text, part, language, words: inside.slice(language.length), marker,
    who: marker[1].split(",").map(handle => handle.trim()) };
}

/** Pair two existing single-dialogue chips. The caller owns the transaction
 * and must revalidate both exact fields, cards and the generation boundary. */
export function linkSpeechAcrossCut(leftRaw, rightRaw, context = {}) {
  if (context.sameGeneration !== true || context.consecutiveShots !== true)
    throw new Error("Dialogue can cross a cut only between adjacent shots in one generation.");
  const left = dialoguePart(leftRaw), right = dialoguePart(rightRaw);
  if (JSON.stringify(left.who) !== JSON.stringify(right.who))
    throw new Error("Choose the same speaker or speaker group on both sides of the cut.");
  if (speechEnding(left.words) === "cutoff")
    throw new Error("Remove the end cutoff before continuing into the next shot.");
  const one = (source, side) => {
    const body = source.language + setSpeechBoundary(source.words, side, true);
    const updated = source.text.slice(0, source.part.index) + "<d>" + body + "</d>"
      + source.text.slice(source.part.index + source.part[0].length);
    const leadStart = source.marker[0].length;
    return updated.slice(leadStart, source.part.index).includes(CONTINUITY_VOICE) ? updated
      : updated.slice(0, leadStart) + CONTINUITY_VOICE + ", " + updated.slice(leadStart);
  };
  return { left: one(left, "ends"), right: one(right, "starts") };
}
