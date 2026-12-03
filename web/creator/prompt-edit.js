import * as S from "./state.js";
import { t } from "./i18n.js";
import { originalTranslationSource, translationSource } from "./translation-state.js";
import { effectiveCardGlobalLayer, invalidateCardGlobalRefinements } from "./card-global-result-state.js";
import { rebaseSpeechRanges, sourceSpeechRangeRecord } from "./speech-ranges.js";
import { splitExplicitPrompt } from "./prompt-source.js";
import { preparePromptActions, promptActionSettings, promptActionStamp, promptBridgeSourceStamp,
  promptReferenceStamp, putPromptActions } from "./prompt-actions.js";
import { motionBridgeChoices } from "./footage-edit.js";
import { promptLoRAStacks } from "./prompt-library-actions.js";

const globals = ["prompt", "soundscape", "music"];
const cardFields = ["summary", "retention_analysis", "prompt"];
const labels = { prompt: "Prompt", summary: "summary", retention_analysis: "retention_analysis",
  soundscape: "overall_soundscape", music: "non_diegetic_music" };
const stampKeys = ["prompt", "soundscape", "music", "prompt_sections", "retention_blocks", "speech_ranges",
  "refined", "translations", "global_overrides"];
const cardLocked = (timeline, index) => S.isHeld(timeline.segments[index]) || S.isHeld(S.passOf(timeline, index)?.segments[0]);
export const promptFieldKey = row => JSON.stringify([row.scope, row.card_id ?? "", row.field]);
const nil = () => { throw new Error(t("The prompt edit changed. Refresh the draft and compare again.")); };

function refContext(timeline, card) {
  return [...(timeline.assets ?? []), ...(timeline.subjects ?? []), ...(timeline.screens ?? []),
    ...(card?.assets ?? []), ...(card?.screens ?? [])].map(row => [row.handle, row.filename, row.role,
    row.from, row.replaces, row.muted, row.enabled, row.panels?.map(panel => [panel.handle, panel.filename])]);
}

const retentionRows = card => card.retention_blocks.filter(row => row?.type === "text");

function retentionEditSource(card) {
  const texts = retentionRows(card).map(row => row.text).filter(text => text.trim());
  const legacy = splitExplicitPrompt(card.prompt).sections.retention_analysis;
  if (legacy && texts.every(text => text.trim() !== legacy.trim())) texts.unshift(legacy);
  return texts.join("\n\n");
}

function fieldRow(timeline, scope, field, card, number) {
  const owner = scope === "global" ? timeline : scope === "card" ? card : card.global_overrides;
  const enabled = scope === "card_global" ? owner?.enabled === true : undefined;
  const original = scope === "card_global" ? S.cardGlobalOverrides(card)[field] : originalTranslationSource(owner, field);
  const text = scope === "card" && field === "retention_analysis" && Array.isArray(card.retention_blocks)
    ? retentionEditSource(card) : original;
  const layer = scope === "card_global" ? effectiveCardGlobalLayer(owner, field) : translationSource(owner, field, text);
  const translated = owner?.translations?.[field];
  const effective = layer.text;
  const scopeLabel = scope === "global" ? t("Timeline global prompts") : scope === "card_global"
    ? t("Individual global prompts") : t("Segment");
  const inherited = card && card.global_overrides?.enabled !== true ? globals.map(key => [timeline[key], timeline.translations?.[key]]) : null;
  return { scope, ...(card ? { card_id: card.card_id } : {}), field, text,
    ...(enabled === undefined ? {} : { enabled }), effective,
    label: [number ? `${scopeLabel} ${number}` : scopeLabel,
      t(scope !== "card" && field === "prompt" ? "global_prompt" : labels[field])].join(" · "),
    stamp: JSON.stringify([text, effective, enabled, owner?.speech_ranges?.[field], translated,
      scope === "card" && field === "retention_analysis" ? card.retention_blocks : null, inherited, refContext(timeline, card)]) };
}

function shotContext(timeline, card, index, pass) {
  if (!pass || S.isClip(card)) return null;
  const { start, end, segments } = pass;
  const context = {
    pass_cards: start === end - 1 ? [card.card_id] : [segments[0].card_id, segments.at(-1).card_id],
    active_reference_handles: S.activeReferenceAssets(card).map(row => row.handle).filter(Boolean),
    active_cast_handles: S.citedCast(card).map(row => row.handle).filter(Boolean),
  };
  const pin = S.cleanSeamPin(segments[0].seam_pin);
  if (index === start) {
    const first = (card.assets ?? []).find(row => row.role === "first_frame" && !S.muted(row));
    if (first?.handle) context.first_frame = first.handle;
    const picture = pin ? !!pin.left : index > 0 && S.continues(card);
    const sound = pin ? !!pin.left_audio : index > 0 && S.continuesAudio(card);
    if (picture || sound) {
      const id = pin?.left?.card_id ?? timeline.segments[S.continueSource(card, index) - 1]?.card_id;
      if (id) context.incoming = { card_id: id, picture, sound };
    }
    context.storyboard_cards = S.storyboardSheet(timeline, index).map(({pass}) => pass.segments[0].card_id);
  }
  if (index === end - 1) {
    const last = (card.assets ?? []).find(row => row.role === "last_frame" && !S.muted(row));
    if (last?.handle) context.last_frame = last.handle;
    const next = timeline.segments[end];
    const picture = pin ? true : S.isClip(next) && S.continues(next);
    const sound = pin ? !!pin.right_audio : S.isClip(next) && S.continuesAudio(next);
    if (picture || sound) {
      const id = pin?.right?.card_id ?? next?.card_id;
      if (id) context.outgoing = { card_id: id, picture, sound };
    }
  }
  return context;
}

export function promptContext(timeline, project, { library = false } = {}) {
  const family = S.pieceFamily(timeline);
  const passes = S.passes(timeline);
  const cards = timeline.segments.map((card, index) => ({ id: card.card_id, number: index + 1,
    label: S.cardName(card), locked: card.kind === "clip" || cardLocked(timeline, index),
    settings: promptActionSettings(timeline, index),
    ...(family === "h3" ? { shot_context: shotContext(timeline, card, index,
      passes.find(pass => index >= pass.start && index < pass.end)) } : {}),
    ...(index === timeline.segments.length - 1 ? { reference_stamp: promptReferenceStamp(timeline, card) } : {}),
    continuity_stamp: promptActionStamp(timeline, index) }));
  const fields = globals.map(key => fieldRow(timeline, "global", key));
  for (const [index, card] of timeline.segments.entries()) {
    if (cards[index].locked) continue;
    for (const key of cardFields) fields.push(fieldRow(timeline, "card", key, card, index + 1));
    if (S.cardGlobalOverrides(card).enabled) {
      for (const key of globals) fields.push(fieldRow(timeline, "card_global", key, card, index + 1));
    }
  }
  const references = [...(timeline.subjects ?? []), ...(timeline.assets ?? []), ...(timeline.screens ?? []),
    ...timeline.segments.flatMap(card => [...(card.assets ?? []), ...(card.screens ?? [])]
      .map(asset => ({ ...asset, card_id: card.card_id })))];
  const locked_readback = timeline.segments.flatMap((card, index) => {
    if (!cards[index].locked || card.kind === "clip") return [];
    return [{ card_id: card.card_id, ...Object.fromEntries(cardFields.map(key => {
      const row = fieldRow(timeline, "card", key, card, index + 1);
      return [key, row.effective || row.text];
    })) }];
  });
  const motion_bridges = motionBridgeChoices(timeline).map(pair => {
    for (const source of [pair.left, pair.right]) cards[source.index].motion_bridge_source = promptBridgeSourceStamp(source);
    return { left_card_id: pair.left.card_id, right_card_id: pair.right.card_id,
      left_end_card_id: timeline.segments[pair.index - 1]?.card_id ?? pair.left.card_id };
  });
  return { project_id: project.id, revision: project.revision, family, cards, fields, locked_readback, motion_bridges,
    ...(library ? { lora_stacks: promptLoRAStacks(timeline) } : {}),
    subjects: (timeline.subjects ?? []).map(({ handle, takes, description, usage_rules }) =>
      ({ handle, takes, description, usage_rules })),
    references: references.filter(row => row.handle).map(row => ({ handle: row.handle, kind: row.kind ?? row.content?.kind,
      role: row.role ?? (row.device ? "screen" : undefined), use: S.takes(row), enabled: !S.muted(row),
      description: row.description, usage_rules: row.usage_rules, card_id: row.card_id })) };
}

function removeOwned(owner, collection, key) {
  if (!owner?.[collection]) return;
  delete owner[collection][key];
  if (!Object.keys(owner[collection]).length) delete owner[collection];
}

function updateSpeech(owner, field, before, text, destination = owner) {
  const held = sourceSpeechRangeRecord(owner, field, before);
  if (!held) return removeOwned(destination, "speech_ranges", field);
  const rebased = rebaseSpeechRanges(before, text, held.ranges);
  if (rebased) (destination.speech_ranges ??= {})[field] = { version: 1, text, ranges: rebased };
  else removeOwned(destination, "speech_ranges", field);
}

function writeRetention(card, text) {
  const all = retentionRows(card);
  if (text === "") {
    for (const row of all) { row.text = ""; delete row.speech_ranges; }
    return;
  }
  if (!all.length) { card.retention_blocks.push({ type: "text", text }); return; }
  const rows = all.filter(row => row.text.trim());
  if (!rows.length) {
    updateSpeech(all[0], "retention_analysis", all[0].text, text);
    all[0].text = text;
    return;
  }
  // Keep per-subject anchors and the other text blocks in their original order.
  const candidate = rows.findIndex((row, index) => {
    const prefix = index ? `${rows.slice(0, index).map(item => item.text).join("\n\n")}\n\n` : "";
    const suffix = index < rows.length - 1 ? `\n\n${rows.slice(index + 1).map(item => item.text).join("\n\n")}` : "";
    return text.length >= prefix.length + suffix.length && text.startsWith(prefix) && text.endsWith(suffix);
  });
  if (candidate < 0) throw new Error(t("Edit separate retention blocks directly on the card."));
  const start = candidate ? rows.slice(0, candidate).reduce((sum, row) => sum + row.text.length + 2, 0) : 0;
  const lengthAfter = rows.slice(candidate + 1).reduce((sum, row) => sum + row.text.length + 2, 0);
  const row = rows[candidate], value = text.slice(start, text.length - lengthAfter);
  updateSpeech(row, "retention_analysis", row.text, value);
  row.text = value;
}

function writeCardOriginal(card, field, text) {
  const parsed = splitExplicitPrompt(card.prompt);
  const legacy = parsed.sections[field];
  if (parsed.explicit && (field === "prompt" || legacy)) {
    const retained = { summary: originalTranslationSource(card, "summary"),
      retention_analysis: originalTranslationSource(card, "retention_analysis") };
    if (Array.isArray(card.retention_blocks) && parsed.sections.retention_analysis) {
      throw new Error(t("Edit separate retention blocks directly on the card."));
    }
    card.prompt = parsed.body;
    card.prompt_sections = { ...card.prompt_sections, ...retained };
  }
  if (field === "prompt") card.prompt = text;
  else if (field === "retention_analysis" && Array.isArray(card.retention_blocks)) writeRetention(card, text);
  else (card.prompt_sections ??= {})[field] = text;
}

function write(timeline, edit, refine) {
  const card = timeline.segments.find(row => row.card_id === edit.card_id);
  const { field, scope, text } = edit;
  const owner = scope === "global" ? timeline : scope === "card" ? card : card.global_overrides;
  const original = scope === "card_global" ? owner[field] : originalTranslationSource(owner, field);
  if (scope === "card" && owner.refined && !Array.isArray(owner.refined.fields)) {
    throw new Error(t("Review the older refinement on this card before applying a draft."));
  }
  if (scope === "global") {
    if (refine) {
      const derived = owner.refined ??= {};
      (derived.replaced ??= {})[field] = original;
      updateSpeech(owner, field, original, text, derived);
    } else {
      updateSpeech(owner, field, original, text);
      removeOwned(owner.refined, "replaced", field);
      removeOwned(owner.refined, "speech_ranges", field);
    }
    owner[field] = text;
  } else if (scope === "card_global") {
    if (refine) {
      const derived = (owner.refined ??= {})[field] = { text };
      updateSpeech(owner, field, original, text, derived);
    } else {
      updateSpeech(owner, field, original, text);
      removeOwned(owner, "refined", field);
      owner[field] = text;
    }
  } else if (refine) {
    if (owner.refined?.enabled === false) delete owner.refined;
    const derived = owner.refined ??= { scope: "shot", fields: [] };
    derived.fields = [...new Set([...derived.fields, field])];
    derived.enabled = true;
    derived.source = owner.prompt;
    (derived.sources ??= {})[field] = original;
    if (field === "prompt") {
      delete derived.technique_source_prompt;
      derived.body = text;
    } else (derived.sections ??= {})[field] = text;
    updateSpeech(owner, field, original, text, derived);
  } else {
    updateSpeech(owner, field, original, text);
    if (owner.refined) {
      owner.refined.fields = owner.refined.fields.filter(key => key !== field);
      if (field === "prompt") delete owner.refined.body;
      removeOwned(owner.refined, "sections", field);
      removeOwned(owner.refined, "sources", field);
      removeOwned(owner.refined, "speech_ranges", field);
      if (!owner.refined.fields.length) delete owner.refined;
    }
    writeCardOriginal(owner, field, text);
  }
  // Keep the previous translation for review, but stop a stale result from winning.
  if (owner.translations?.[field]) delete owner.translations[field].enabled;
}

export function preparePromptEdit(timeline, project, draft, selection, seamProfile, bridgePin) {
  if (!project?.revision || draft?.context?.project_id !== project.id || draft.status !== "pending"
      || !Array.isArray(selection) || !selection.length) nil();
  if (selection.some(row => !row.type) && !draft.context.fields.some(row => row.stamp)
      && draft.context.revision !== project.revision) nil();
  const originals = new Map(draft.context.fields.map(row => [promptFieldKey(row), row]));
  const proposed = new Map((draft.edits ?? []).map(row => [promptFieldKey(row), row]));
  const current = new Map(promptContext(timeline, project).fields.map(row => [promptFieldKey(row), row]));
  const selected = new Map();
  const next = structuredClone(timeline);
  const refine = draft.source === "refine";
  const actions = preparePromptActions(next, timeline, draft, selection.filter(item => item.type), seamProfile, bridgePin);
  for (const row of selection.filter(item => !item.type)) {
    const key = promptFieldKey(row), before = originals.get(key), live = current.get(key), edit = proposed.get(key);
    if (!before || !live || !edit || selected.has(key) || typeof row.text !== "string" || edit.text !== row.text
        || before.text !== live.text || (before.stamp && before.stamp !== live.stamp)) nil();
    if (edit.text === (refine ? live.effective : live.text)) continue;
    const card = next.segments.find(item => item.card_id === edit.card_id);
    const assets = [...(next.assets ?? []), ...(card?.assets ?? [])];
    const missing = S.missingPromptHandles([edit.text], assets, next.subjects,
      [...(next.screens ?? []), ...(card?.screens ?? [])]);
    if (missing.length) throw new Error(t("Unknown prompt handles: {handles}", { handles: missing.map(handle => `@${handle}`).join(", ") }));
    write(next, edit, refine);
    selected.set(key, edit);
  }
  return { timeline: next, edits: [...selected.values()], actions };
}

export function putPromptEdits(timeline, prepared) {
  const changed = new Set(prepared.edits.map(edit => edit.card_id ?? null));
  const cardGlobals = new Set(prepared.edits.filter(edit => edit.scope === "card_global").map(edit => edit.card_id));
  for (const id of changed) {
    const owner = id ? timeline.segments.find(card => card.card_id === id) : timeline;
    const next = id ? prepared.timeline.segments.find(card => card.card_id === id) : prepared.timeline;
    for (const key of stampKeys) {
      if (Object.hasOwn(next, key)) owner[key] = next[key];
      else delete owner[key];
    }
    if (cardGlobals.has(id)) invalidateCardGlobalRefinements(owner);
  }
  putPromptActions(timeline, prepared);
}

export { cardLocked as promptCardLocked, fieldRow as promptFieldRow, write as writePromptEdit };
