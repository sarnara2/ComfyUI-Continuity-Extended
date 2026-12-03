// Catalogue guidance is ordinary prompt prose. Draft adaptation is pure:
// source documents, references and the destination prompt are never mutated.
import * as speechSyntax from "./dialogue.js";

export const TECHNIQUE_WARNINGS = Object.freeze({
  original: "The original example may specify its own people, places and timing. Review it before applying.",
  guidance: "This is the source's prompt guidance, not a scene-specific rewrite. Edit the preview to fit your shot.",
  missing: "No prompt guidance is available for this technique. Use the original example or write your own instruction.",
  placeholders: "Some source placeholders are still present. Fill them in before applying.",
  duration: "This text contains a duration. Check that it matches your segment; applying it does not change segment length.",
  transition: "This technique may need two shots or editing. Applying text does not change segment boundaries or seam settings.",
  subject: "Choose a valid existing @handle before replacing the subject placeholder.",
});

const PLACEHOLDER_KEYS = Object.freeze({
  subject: "subject", duration: "duration", "named prop": "named_prop",
  "object of the look": "object_of_the_look",
});
const PLACEHOLDER_NAMES = "subject|duration|named\\s+prop|object\\s+of\\s+the\\s+look";
const placeholderPattern = () => new RegExp(
  `(?<![\\[{])(?:\\[\\s*(${PLACEHOLDER_NAMES})\\s*\\]|\\{\\{\\s*(${PLACEHOLDER_NAMES})\\s*\\}\\}|\\{\\s*(${PLACEHOLDER_NAMES})\\s*\\})(?![\\]}])`, "gi");
const textOf = value => typeof value === "string" ? value : "";
const keyOf = value => Object.values(PLACEHOLDER_KEYS).includes(value) ? value
  : PLACEHOLDER_KEYS[textOf(value).trim().toLowerCase().replace(/\s+/g, " ")];

function protectedRanges(text) {
  const ranges = speechSyntax.parseDialogue(text).map(span => speechSyntax.parseSpeech(text, span)
    ?? speechSyntax.compiledSpeechSpan?.(text, span) ?? span);
  ranges.push(...(speechSyntax.parseNonverbal?.(text) ?? []));
  // Even malformed/nested pasted technique markup is not a template slot.
  // Preserve it for the existing chip serializer to reject at Apply time.
  let depth = 0, opening = null;
  for (const tag of text.matchAll(/<(\/?)mmc-technique\b[^<>]*>/g)) {
    if (!tag[1]) { if (!depth) opening = tag.index; depth += 1; }
    else if (depth && --depth === 0) ranges.push({ start: opening, end: tag.index + tag[0].length });
  }
  if (depth) ranges.push({ start: opening, end: text.length });
  return ranges;
}

const overlaps = (slot, range) => slot.start < range.end && slot.end > range.start;

/** Recognize source-template slots, not arbitrary prompt syntax. Task tags,
 * dialogue language tags and model tokens must never become placeholders. */
export function listTechniquePlaceholders(text) {
  const source = textOf(text), protectedSpans = protectedRanges(source);
  return [...source.matchAll(placeholderPattern())].map(match => ({
    start: match.index, end: match.index + match[0].length, raw: match[0],
    key: keyOf(match[1] ?? match[2] ?? match[3]),
  })).filter(slot => !protectedSpans.some(range => overlaps(slot, range)));
}

/** Replace only literal, recognized placeholders. A target may be an exact
 * existing @handle or a user-written object/place/subject description. */
export function replaceTechniquePlaceholder(text, key, value) {
  const source = textOf(text), wanted = keyOf(key), replacement = String(value ?? "").trim();
  if (!wanted || !replacement) return source;
  let result = source;
  for (const slot of listTechniquePlaceholders(source).filter(slot => slot.key === wanted).reverse()) {
    // Slicing treats $, backslashes and tag syntax in manual text literally.
    result = result.slice(0, slot.start) + replacement + result.slice(slot.end);
  }
  return result;
}

function intactSlots(state) {
  const text = textOf(state?.text), protectedSpans = protectedRanges(text);
  const slots = (Array.isArray(state?.slots) ? state.slots : []).filter(slot =>
    keyOf(slot?.key) && Number.isInteger(slot.start) && Number.isInteger(slot.end)
    && slot.start >= 0 && slot.end > slot.start && slot.end <= text.length
    && typeof slot.raw === "string" && slot.raw.length > 0
    && typeof slot.value === "string" && text.slice(slot.start, slot.end) === slot.value
    && !protectedSpans.some(range => overlaps(slot, range)))
    .map(slot => ({ ...slot, key: keyOf(slot.key) }));
  for (const slot of listTechniquePlaceholders(text)) {
    if (!slots.some(existing => slot.start < existing.end && slot.end > existing.start)) {
      slots.push({ ...slot, value: slot.raw });
    }
  }
  const ordered = slots.sort((a, b) => a.start - b.start || a.end - b.end), result = [];
  for (const slot of ordered) {
    if (!result.length || slot.start >= result[result.length - 1].end) result.push(slot);
  }
  return result;
}

/** Binding spans belong to one draft, never a globally named @handle. Keep
 * this state per destination owner, technique and preview mode. */
export function createTechniqueDraft(text) {
  const source = textOf(text);
  return { text: source, slots: listTechniquePlaceholders(source).map(slot => ({ ...slot, value: slot.raw })) };
}

/** Keep bindings outside the user's edited range. If they edit a replacement
 * itself, it becomes ordinary manual text and later target choices leave it
 * alone. Using one conservative range also covers paste/undo safely. */
export function updateTechniqueDraft(state, newText) {
  const before = textOf(state?.text), after = textOf(newText), slots = intactSlots(state);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let suffix = 0;
  while (suffix < before.length - start && suffix < after.length - start
    && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
  const oldEnd = before.length - suffix, delta = after.length - before.length;
  const inserted = after.slice(start, after.length - suffix);
  const extendsWord = char => /[\p{L}\p{N}_@-]/u.test(char ?? "");
  const retained = [];
  for (const slot of slots) {
    // Appending `_2` to a tracked @subject is a manual target edit, not prose
    // after the target. Do not later turn it into e.g. @other_2 by accident.
    if (start === oldEnd && inserted && (slot.end === start && extendsWord(inserted[0])
      || slot.start === start && extendsWord(inserted[inserted.length - 1]))) continue;
    if (slot.end <= start) retained.push({ ...slot });
    else if (slot.start >= oldEnd) retained.push({ ...slot, start: slot.start + delta, end: slot.end + delta });
  }
  const draft = { text: after, slots: retained };
  return { text: after, slots: intactSlots(draft) };
}

/** Update only the tracked slots for a selected target. Empty input restores
 * its source placeholder, allowing the user to choose a different target.
 * No text search for old replacement values is used: equal prose elsewhere
 * (including repeated @handles) is not part of the binding. */
export function setTechniqueDraftValue(state, key, value) {
  const source = textOf(state?.text), wanted = keyOf(key), replacement = String(value ?? "").trim();
  const slots = intactSlots(state);
  if (!wanted) return { text: source, slots };
  let text = "", cursor = 0;
  const nextSlots = [];
  for (const slot of slots) {
    text += source.slice(cursor, slot.start);
    const next = slot.key === wanted ? replacement || slot.raw : slot.value;
    const start = text.length;
    text += next;
    nextSlots.push({ ...slot, start, end: text.length, value: next });
    cursor = slot.end;
  }
  text += source.slice(cursor);
  return { text, slots: nextSlots };
}

/** Recompute advice from the actual editable draft, including saved chips and
 * Original example mode. Source-guidance-only checks miss edited examples. */
export function techniqueTextWarnings(detail, text, { mode = "technique" } = {}) {
  const source = textOf(text), warnings = [];
  if (mode === "original") {
    if (source.trim()) warnings.push(TECHNIQUE_WARNINGS.original);
  } else if (mode !== "saved") warnings.push(source.trim() ? TECHNIQUE_WARNINGS.guidance : TECHNIQUE_WARNINGS.missing);
  if (listTechniquePlaceholders(source).length) warnings.push(TECHNIQUE_WARNINGS.placeholders);
  if (/\b\d+(?:\.\d+)?\s*(?:s\b|sec(?:ond)?s?\b)|\b\d+(?:\.\d+)?-seconds?\b/i.test(source)) {
    warnings.push(TECHNIQUE_WARNINGS.duration);
  }
  if (/edit|transition/i.test(`${detail?.categoryId ?? ""} ${detail?.categoryTitle ?? ""}`)) {
    warnings.push(TECHNIQUE_WARNINGS.transition);
  }
  return [...new Set(warnings)];
}

/** Build a fresh preview only. Manual drafts must use the span helpers above
 * instead of rebuilding from the source when a target selection changes. */
export function buildTechniqueText(detail, { mode = "technique", subject = "", duration = null } = {}) {
  const prompt = detail?.prompt ?? {};
  let text = mode === "original" ? textOf(prompt.example)
    : (Array.isArray(prompt.guidance) ? prompt.guidance : [])
      .filter(part => typeof part === "string" && part.trim()).join("\n\n");
  if (subject) text = replaceTechniquePlaceholder(text, "subject", subject);
  if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
    text = replaceTechniquePlaceholder(text, "duration", String(duration));
  }
  return { text, warnings: techniqueTextWarnings(detail, text, { mode }) };
}
