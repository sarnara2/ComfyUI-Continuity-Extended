// Translation review data is separate from authored prompts and model inputs.
import { splitExplicitPrompt } from "./prompt-source.js";
import { speechRangeData, mergeSpeechRangeResults } from "./speech-ranges.js";

export const TRANSLATION_FIELDS = ["prompt", "summary", "retention_analysis", "soundscape", "music"];
export const TRANSLATION_PROPERTY = "continuity_translations";
const modes = new Set(["auto", "original", "refined"]);
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const wholeDraft = (draft) => object(draft) && draft.scope !== "shot" && !Array.isArray(draft.fields);
const paragraphs = (...values) => values.filter((value) => typeof value === "string" && value.trim()).join("\n\n");
const carriedBody = (parsed) => ["subject_definitions", "overall_soundscape", "non_diegetic_music"]
  .filter((key) => parsed.sections[key]).map((key) => `${key}:\n${parsed.sections[key]}`).join("\n\n");
function descriptionOf(parsed) {
  const carried = carriedBody(parsed);
  return carried && parsed.body.endsWith(carried)
    ? parsed.body.slice(0, -carried.length).replace(/\n\n$/, "") : parsed.body;
}

function legacySection(state, draft, parsed, field) {
  return paragraphs(draft.sections?.[field], parsed.sections[field], originalTranslationSource(state, field));
}

function documentBody(parsed, overrides = {}, description = descriptionOf(parsed)) {
  const parts = [];
  for (const field of ["summary", "retention_analysis"]) {
    const value = Object.hasOwn(overrides, field) ? overrides[field] : parsed.sections[field];
    if (typeof value === "string" && value.trim()) parts.push(`${field}:\n${value}`);
  }
  parts.push(`detailed_description:\n${description}`);
  const carried = carriedBody(parsed);
  if (carried) parts.push(carried);
  return parts.join("\n\n");
}

function joinedLegacySection(state, draft, parsed, field) {
  const original = splitExplicitPrompt(state.prompt ?? "");
  let value = original.sections[field] ?? "";
  if (parsed.sections[field] !== value) value = paragraphs(value, parsed.sections[field]);
  value = paragraphs(value, state.prompt_sections?.[field]);
  if (draft.sections?.[field] !== value) value = paragraphs(value, draft.sections?.[field]);
  return value;
}

function normalizeLegacyDraft(state, draft, { joined = false, retentionLayout = false } = {}) {
  const parsed = splitExplicitPrompt(draft.body ?? "");
  const normalized = { ...draft, sections: { ...(draft.sections ?? {}) }, fields: ["prompt"] };
  const overrides = {};
  for (const field of ["summary", "retention_analysis"]) {
    // Legacy draft sections precede inherited global and original field text.
    // Keep their unselected contribution in the body, where that order lives,
    // rather than declaring it a modern field override and moving it later.
    overrides[field] = joined
      ? paragraphs(parsed.sections[field], draft.sections?.[field])
      : paragraphs(draft.sections?.[field], parsed.sections[field]);
    delete normalized.sections[field];
  }
  if (joined) {
    // The group compiler reads body sections, then the card's manual summary,
    // then its legacy refined.sections. Preserve that order on the disposable
    // body and consume the now-duplicated manual summary exactly once.
    overrides.summary = joinedLegacySection(state, draft, parsed, "summary");
    normalized.sections.summary = "";
    normalized.fields.push("summary");
    if (!retentionLayout) {
      // Without a block layout, manual rules are read between body and draft
      // sections, just like summary. With a layout they are emitted later as
      // ordered/scoped blocks and must stay there instead.
      overrides.retention_analysis = joinedLegacySection(state, draft, parsed, "retention_analysis");
      normalized.sections.retention_analysis = "";
      normalized.fields.push("retention_analysis");
    }
  }
  const hasBody = typeof draft.body === "string" && draft.body.trim();
  normalized.body = documentBody(parsed, overrides, hasBody ? descriptionOf(parsed) : originalTranslationSource(state, "prompt"));
  if (!hasBody) normalized.scope = "shot";
  return normalized;
}

export function normalizeTranslations(value) {
  const out = {};
  if (!object(value)) return out;
  for (const field of TRANSLATION_FIELDS) {
    const row = value[field];
    if (!object(row) || typeof row.text !== "string" || typeof row.source !== "string"
        || !["original", "refined"].includes(row.source_kind)) continue;
    out[field] = { text: row.text, source: row.source, source_kind: row.source_kind,
      ...speechRangeData(row),
      ...(typeof row.model === "string" ? { model: row.model } : {}),
      language: typeof row.language === "string" ? row.language : "Korean",
      source_mode: modes.has(row.source_mode) ? row.source_mode : "auto",
      ...(row.enabled === true ? { enabled: true } : {}),
      ...(typeof row.collapsed === "boolean" ? { collapsed: row.collapsed } : {}) };
  }
  return out;
}

export function originalTranslationSource(state, field) {
  if (Array.isArray(state?.segments) && ["prompt", "soundscape", "music"].includes(field)
      && Object.hasOwn(state?.refined?.replaced ?? {}, field)) {
    return String(state.refined.replaced[field] ?? "");
  }
  if (["soundscape", "music"].includes(field) || Array.isArray(state?.segments)) return String(state?.[field] ?? "");
  const parsed = splitExplicitPrompt(state?.prompt);
  if (field === "prompt") return parsed.body;
  const legacy = parsed.sections[field] ?? "";
  if (field === "retention_analysis" && Array.isArray(state?.retention_blocks)) {
    const texts = state.retention_blocks.filter((block) => block?.type === "text").map((block) => block.text ?? "");
    if (legacy && !texts.some((text) => text.trim() === legacy.trim())) texts.unshift(legacy);
    return texts.join("\n\n") || legacy;
  }
  const written = String(state?.prompt_sections?.[field] ?? "");
  return written === legacy ? written : [written, legacy].filter(Boolean).join("\n\n");
}

function refinedValue(state, field) {
  // Global storage keeps the effective rewrite in place and its original in
  // `replaced`. Owning that exact key, even an empty/N/A source, identifies a
  // real global result; unrelated timeline metadata is not a refinement.
  if (Array.isArray(state?.segments)) return ["prompt", "soundscape", "music"].includes(field)
    && Object.hasOwn(state?.refined?.replaced ?? {}, field) ? String(state?.[field] ?? "") : null;
  if (!["prompt", "summary", "retention_analysis"].includes(field)) return null;
  const draft = state?.refined;
  if (!object(draft) || Array.isArray(draft.fields) && !draft.fields.includes(field)) return null;
  if (!Array.isArray(draft.fields)) {
    const parsed = splitExplicitPrompt(draft.body ?? "");
    if (field === "prompt") return typeof draft.body === "string" && draft.body.trim() ? descriptionOf(parsed) : null;
    if (Object.hasOwn(draft.sections ?? {}, field) || Object.hasOwn(parsed.sections, field)) {
      return legacySection(state, draft, parsed, field);
    }
  }
  if (field === "prompt") return typeof draft.body === "string" && draft.body.trim() ? draft.body : null;
  return object(draft.sections) && Object.hasOwn(draft.sections, field) && typeof draft.sections[field] === "string"
    ? draft.sections[field] : null;
}

/** `raw` is the editor's actual original-field reader where one is available. */
export function translationSource(state, field, raw, { source = "auto" } = {}) {
  const original = typeof raw === "string" ? raw : originalTranslationSource(state, field);
  const refined = refinedValue(state, field);
  if (source === "refined") return { text: refined ?? "", kind: "refined" };
  if (source !== "original" && state?.refined?.enabled !== false && refined !== null
      && !(field === "prompt" && state.refined?.technique_source_prompt === true)) return { text: refined, kind: "refined" };
  return { text: original, kind: "original" };
}

export function translationFresh(state, field, record = state?.translations?.[field], read = null) {
  if (!record || typeof record.source !== "string" || typeof record.text !== "string") return false;
  const raw = typeof read === "function" ? read(field) : read;
  const source = translationSource(state, field, typeof raw === "string" ? raw : undefined,
    { source: modes.has(record.source_mode) ? record.source_mode : "auto" });
  return source.kind === record.source_kind && source.text === record.source;
}

export function setTranslationEnabled(state, field, enabled) {
  const record = state?.translations?.[field];
  if (!record) return false;
  if (enabled && (!record.text.trim() || !translationFresh(state, field, record))) return false;
  record.enabled = enabled === true;
  return true;
}

/** Mutate only a disposable serialized model-input copy, never authored state. */
export function projectTranslationFields(state, output, {
  joined = false, retentionLayout = false, fieldOrder = TRANSLATION_FIELDS,
} = {}) {
  const cardGlobals = state?.global_overrides?.enabled === true;
  const legacyWhole = cardGlobals && wholeDraft(state.refined);
  // Reopening restores records in this order. Use it before saving too so
  // identical selections yield identical submitted card signatures.
  for (const field of fieldOrder) {
    const record = state?.translations?.[field];
    if (record?.enabled !== true || !record.text?.trim()
        || !translationFresh(state, field, record)) continue;
    if (Array.isArray(state?.segments) && !["prompt", "soundscape", "music"].includes(field)) continue;
    if (["soundscape", "music"].includes(field) || Array.isArray(state?.segments)) {
      output[field] = record.text;
      output.speech_ranges = mergeSpeechRangeResults(output.speech_ranges, record.speech_ranges, [field]);
      if (field === "prompt" && output.refined?.technique_source_prompt === true) {
        // Explicitly choosing a translation wins on this disposable model copy.
        // The saved original/refined draft and its source flag remain intact.
        output.refined = { ...output.refined };
        delete output.refined.technique_source_prompt;
      }
      continue;
    }
    // A translation of a legacy whole rewrite can still contain the shared
    // context. A translation of the authored card field is safe on its own.
    if (legacyWhole && record.source_kind === "refined") continue;
    const previous = output.refined?.enabled !== false && !(legacyWhole && wholeDraft(output.refined))
      ? output.refined : null;
    const legacyParsed = previous && state.refined?.enabled !== false && !Array.isArray(state.refined?.fields)
      ? splitExplicitPrompt(state.refined?.body ?? "") : null;
    const legacy = legacyParsed && (legacyParsed.explicit || ["summary", "retention_analysis"]
      .some((name) => Object.hasOwn(state.refined?.sections ?? {}, name))) ? legacyParsed : null;
    const draft = previous ? legacy && !Array.isArray(previous.fields) ? normalizeLegacyDraft(state, previous, { joined, retentionLayout })
      : { ...previous, sections: { ...(previous.sections ?? {}) } } : { scope: "shot", source: "" };
    const prior = previous ? (Array.isArray(draft.fields) ? draft.fields : [
      ...(previous.body?.trim() ? ["prompt"] : []),
      ...Object.keys(previous.sections ?? {}).filter((key) => ["summary", "retention_analysis"].includes(key)),
    ]) : [];
    draft.fields = [...new Set([...prior, field])];
    delete draft.enabled;
    if (field === "prompt") {
      delete draft.technique_source_prompt;
      if (cardGlobals && record.source_kind === "original") {
        draft.scope = "shot";
        draft.body = record.text.trim();
      } else {
        draft.body = legacy ? documentBody(splitExplicitPrompt(draft.body ?? ""), {}, record.text.trim()) : record.text.trim();
      }
    }
    else {
      const parsed = splitExplicitPrompt(draft.body ?? "");
      if (Object.hasOwn(parsed.sections, field)) draft.body = documentBody(parsed, { [field]: "" });
      draft.sections ??= {}; draft.sections[field] = record.text;
    }
    draft.speech_ranges = mergeSpeechRangeResults(draft.speech_ranges, record.speech_ranges, [field]);
    output.refined = draft;
  }
  return output;
}

/** Small, explicit sidecar: stable card identities rather than card positions. */
export function captureTranslationData(piece) {
  const global = normalizeTranslations(piece?.translations), cards = {}, cardGlobals = {};
  for (const card of piece?.segments ?? []) {
    const rows = normalizeTranslations(card?.translations);
    if (card?.card_id && Object.keys(rows).length) cards[card.card_id] = rows;
    const local = normalizeTranslations(card?.global_overrides?.translations);
    if (card?.card_id && Object.keys(local).length) cardGlobals[card.card_id] = local;
  }
  return Object.keys(global).length || Object.keys(cards).length || Object.keys(cardGlobals).length
    ? { version: 1, global, cards, ...(Object.keys(cardGlobals).length ? { card_globals: cardGlobals } : {}) } : null;
}

export function restoreTranslationData(piece, data) {
  if (!piece) return piece;
  const global = normalizeTranslations(data?.global ?? data?.translations);
  if (Object.keys(global).length) piece.translations = global;
  else delete piece.translations;
  for (const card of piece.segments ?? []) {
    const rows = normalizeTranslations(data?.cards?.[card.card_id]);
    if (Object.keys(rows).length) card.translations = rows;
    else delete card.translations;
    const local = normalizeTranslations(data?.card_globals?.[card.card_id]);
    if (Object.keys(local).length && card.kind !== "clip") {
      card.global_overrides ??= { enabled: false, prompt: "", soundscape: "", music: "" };
      card.global_overrides.translations = local;
    } else if (card.global_overrides) delete card.global_overrides.translations;
  }
  return piece;
}
