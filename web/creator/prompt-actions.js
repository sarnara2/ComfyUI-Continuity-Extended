import { rulesFor } from "./canvas.js";
import { t } from "./i18n.js";
import * as S from "./state.js";
import { preparePromptMediaActions, promptMediaFields, putPromptMediaActions } from "./prompt-media-actions.js";
import { isPromptLoRA, preparePromptLoRAActions, promptLoRAKey, putPromptLoRAAction } from "./prompt-library-actions.js";
import { addBoundFootageCard, MOTION_BRIDGE_PROMPT, motionBridgeChoice } from "./footage-edit.js";

const handoffs = ["frames", "latent", "levelled", "masked"];
const storyboards = ["inherit", "off", "previous"];
const textFields = ["prompt", "summary", "retention_analysis"];
const seamFields = ["video_join", "audio_join", "seam_handoff", "storyboard"];
const settingFields = ["duration_s", ...seamFields];
const appendFields = ["after_card_id", "inherit_seam", "inherit_references", "duration_s", "review_text", ...textFields];
const bridgeFields = ["left_card_id", "right_card_id", "duration_s"];
const cardId = /^[A-Za-z0-9_-]{1,128}$/;

function stale() {
  throw new Error(t("The prompt edit changed. Refresh the draft and compare again."));
}

function unavailable() {
  throw new Error(t("This card cannot use the requested settings."));
}

export function promptActionSettings(timeline, index) {
  const card = timeline.segments[index];
  const storyboard = S.storyboardCards(card, index);
  return {
    duration_s: card.duration_s,
    video_join: S.continues(card),
    audio_join: S.continuesAudio(card),
    seam_handoff: S.seamPreferences(card).video_handoff,
    storyboard: storyboard === null ? "inherit" : !storyboard.length ? "off"
      : storyboard.length === 1 && storyboard[0] === index - 1 ? "previous" : "custom",
  };
}

function sortedObjectKeys(_key, value) {
  // Python writes project snapshots with sorted keys. Key insertion order
  // must not turn a save and reopen into an apparent card edit.
  return value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value;
}

function actionStamp(values, legacy = false) {
  const source = JSON.stringify(values, legacy ? undefined : sortedObjectKeys);
  // A live-edit comparison stamp, never sent to the model.
  let stamp = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) stamp = Math.imul(stamp ^ source.charCodeAt(i), 0x01000193);
  const hash = (stamp >>> 0).toString(36);
  return legacy ? hash : `v2:${hash}`;
}

function stampMatches(baseline, valuesForMode) {
  if (typeof baseline !== "string") return false;
  // Existing drafts hold a raw stamp. Compare its original input and
  // algorithm exactly instead of treating an old mismatch as permission.
  const legacy = !baseline.startsWith("v2:");
  return baseline === actionStamp(valuesForMode(legacy), legacy);
}

function cardReferences(card) {
  return (card?.assets ?? []).filter(asset => asset.role === "reference");
}

function referenceStampValues(timeline, card) {
  return [cardReferences(card), card.screens ?? [], timeline.assets ?? [], timeline.subjects ?? [], timeline.screens ?? []];
}

export function promptReferenceStamp(timeline, card) {
  return actionStamp(referenceStampValues(timeline, card));
}

function continuityStampValues(timeline, index, legacy = false) {
  const card = timeline.segments[index];
  const head = S.passOf(timeline, index)?.segments[0];
  const take = S.isKept(head) ? S.takeOn(head) : S.isClip(card) ? card : null;
  // The workflow serializer fills in an empty provenance string for a
  // refinement with no source. Its content and active field bindings stay put.
  const refined = legacy || !card.refined ? card.refined : { ...card.refined, source: card.refined.source ?? "" };
  const readback = [card.prompt, card.prompt_sections, card.retention_blocks, refined, card.translations];
  return [S.pieceFamily(timeline), timeline.render, index, card.card_id, card.kind,
    head?.card_id, S.isHeld(head), take && [take.filename, take.duration_s, take.trim, take.crop],
    card.auto_duration, promptActionSettings(timeline, index),
    card.continue_from, card.storyboard, card.feather, card.feather_pin, card.seam_restore,
    S.seamPreferences(card), S.isClip(card) || S.blockedReason(card, "continue") !== null, readback, card.global_overrides];
}

export function promptActionStamp(timeline, index) {
  return actionStamp(continuityStampValues(timeline, index));
}

export function promptBridgeSourceStamp(source) {
  return {
    media: actionStamp([source.filename, source.duration_s]),
    trim: actionStamp([source.trim?.start ?? 0, source.trim?.end ?? source.duration_s]),
  };
}

function requireBaseline(timeline, draft, index) {
  const card = timeline.segments[index];
  const baseline = draft.context.cards?.find(row => row.id === card?.card_id);
  if (!card || !baseline || !stampMatches(baseline.continuity_stamp, legacy => continuityStampValues(timeline, index, legacy))) stale();
}

/** A pending append can show its actual conflict before Apply is pressed. */
export function appendPromptDraftIssue(timeline, draft) {
  if (draft?.status !== "pending") return "";
  const append = draft.actions?.find(action => action.type === "append_card");
  if (!append) return "";
  const index = timeline.segments.length - 1;
  const donor = timeline.segments[index];
  const cards = draft.context?.cards;
  if (index < 0 && append.after_card_id === null && cards?.length === 0) return "";
  const baseline = donor && cards?.find(row => row.id === donor.card_id);
  if (!baseline || append.after_card_id !== donor.card_id) {
    return t("The previous card changed or moved. Review the draft with the current timeline.");
  }
  if (!stampMatches(baseline.continuity_stamp, legacy => continuityStampValues(timeline, index, legacy))) {
    const current = promptActionSettings(timeline, index);
    if (seamFields.some(key => Object.hasOwn(baseline.settings ?? {}, key) && baseline.settings[key] !== current[key])) {
      return t("The previous card's seam settings changed. Review the draft before adding the card.");
    }
    return t("The previous card's prompt, take, lock, or continuity settings changed. Review the draft before adding the card.");
  }
  if (append.inherit_references && !stampMatches(baseline.reference_stamp, () => referenceStampValues(timeline, donor))) {
    return t("The previous card's references changed. Review the draft before adding the card.");
  }
  return "";
}

function selectActions(draft, selection) {
  const ids = new Set();
  let append = false;
  return selection.map(row => {
    const media = Object.hasOwn(promptMediaFields, row.type);
    const lora = isPromptLoRA(row);
    const isAppend = row.type === "append_card";
    const isBridge = row.type === "bridge_clips";
    if (!media && !lora && !isAppend && !isBridge && row.type !== "configure_card") stale();
    const keys = media ? ["type", ...promptMediaFields[row.type]]
      : lora ? ["type", "scope", "card_id", "cast_handle", "name", "strength", "enabled"]
      : ["type", "card_id", ...(isAppend ? appendFields : isBridge ? bridgeFields : settingFields)];
    const identity = media ? [row.type, row.attachment_id, row.cast_handle].join("|") : lora ? promptLoRAKey(row) : row.card_id;
    const action = draft.actions?.find(item => item.type === row.type && (media
      ? item.attachment_id === row.attachment_id && item.cast_handle === row.cast_handle
      : lora ? promptLoRAKey(item) === identity : item.card_id === row.card_id));
    if (!action || Object.keys(action).some(key => !keys.includes(key))
        || keys.some(key => row[key] !== action[key]) || Object.keys(row).length !== Object.keys(action).length
        || (media ? typeof action.attachment_id !== "string" : !lora && (typeof action.card_id !== "string" || !cardId.test(action.card_id)))
        || ids.has(identity) || (isAppend && append)) stale();
    ids.add(identity);
    if (isAppend) append = true;
    return action;
  });
}

function setDuration(card, seconds, timeline) {
  if (seconds === undefined) return;
  const { minSeconds, maxSeconds } = rulesFor(S.pieceFamily(timeline));
  if (!Number.isFinite(seconds) || seconds < minSeconds || seconds > maxSeconds) {
    throw new Error(t("Enter a duration between {min} and {max} seconds.", { min: minSeconds, max: maxSeconds }));
  }
  card.duration_s = seconds;
  card.auto_duration = false;
}

function configureCard(timeline, index, action) {
  const card = timeline.segments[index];
  const pass = S.passOf(timeline, index);
  if (S.isClip(card) || S.isHeld(card) || S.isHeld(pass?.segments[0])) unavailable();
  const { duration_s, video_join, audio_join, seam_handoff, storyboard } = action;
  if (!settingFields.some(key => Object.hasOwn(action, key))
      || (video_join !== undefined && typeof video_join !== "boolean")
      || (audio_join !== undefined && typeof audio_join !== "boolean")
      || (seam_handoff !== undefined && !handoffs.includes(seam_handoff))
      || (storyboard !== undefined && !storyboards.includes(storyboard))) unavailable();
  const seam = video_join !== undefined || audio_join !== undefined || seam_handoff !== undefined;
  if (((seam || storyboard !== undefined) && pass?.start !== index)
      || (!index && (video_join || audio_join || seam_handoff || storyboard === "previous"))
      || (seam_handoff !== undefined && !S.canDo(timeline, "seam_options"))
      || (storyboard !== undefined && !S.canDo(timeline, "storyboard"))) unavailable();
  if (video_join === true) {
    const blocked = S.blockedReason(card, "continue");
    if (blocked) throw new Error(blocked);
  }
  setDuration(card, duration_s, timeline);
  if (video_join !== undefined) card.continue = video_join;
  if (audio_join !== undefined) card.continue_audio = audio_join;
  if (seam_handoff !== undefined) {
    if (!S.continues(card)) throw new Error(t("Turn on video continuation to change the handoff."));
    S.setSeamPreference(card, "video_handoff", seam_handoff);
  }
  if (storyboard === "inherit" || (storyboard === "off" && !index)) delete card.storyboard;
  else if (storyboard === "off") card.storyboard = false;
  else if (storyboard === "previous") card.storyboard = [index];
}

function appendCard(timeline, action, seamProfile) {
  const previous = timeline.segments.at(-1);
  if (action.after_card_id !== (previous?.card_id ?? null) || typeof action.inherit_seam !== "boolean"
      || (action.inherit_references !== undefined && typeof action.inherit_references !== "boolean")
      || (action.inherit_references && (!previous || S.isClip(previous)))
      || (action.inherit_seam && !previous) || timeline.segments.some(card => card.card_id === action.card_id)
      || textFields.some(key => typeof action[key] !== "string")) stale();
  const card = S.emptySegment();
  if (action.inherit_references) {
    card.assets = structuredClone(cardReferences(previous));
    card.screens = structuredClone(previous.screens ?? []);
  }
  const texts = textFields.map(key => action[key]);
  const assets = [...(timeline.assets ?? []), ...card.assets];
  const screens = [...(timeline.screens ?? []), ...(card.screens ?? [])];
  let missing = S.missingPromptHandles(texts, assets, timeline.subjects, screens);
  if (missing.length && timeline.segments.length === 1) {
    // Growing a lone shot promotes its cast files. New cards can cite those
    // members immediately, while a direct tag to a local file stays local.
    const castNames = new Set(timeline.subjects.map(row => row.handle));
    const localCast = (previous.assets ?? []).filter(S.castOnly);
    const missingAfterPromotion = new Set(S.missingPromptHandles(texts,
      [...assets, ...localCast], timeline.subjects, screens));
    missing = missing.filter(handle => !castNames.has(handle) || missingAfterPromotion.has(handle));
  }
  if (missing.length) {
    throw new Error(t("Unknown prompt handles: {handles}", { handles: missing.map(handle => `@${handle}`).join(", ") }));
  }
  const refusal = S.addSegmentRefusal(timeline, action.duration_s ?? card.duration_s);
  setDuration(card, action.duration_s, timeline);
  if (refusal) throw new Error(refusal);
  card.card_id = action.card_id;
  card.prompt = action.prompt;
  const sections = textFields.slice(1).filter(key => action[key].trim());
  if (sections.length) card.prompt_sections = Object.fromEntries(sections.map(key => [key, action[key]]));
  if (action.inherit_seam) {
    card.continue = S.continues(previous);
    card.continue_audio = S.continuesAudio(previous);
    if (S.canDo(timeline, "seam_options")) {
      const prefs = S.seamPreferences(previous);
      if (prefs.video_handoff === "clown") prefs.video_handoff = S.defaultSeamHandoff(prefs);
      S.applySeamDefaults(card, { ...prefs, clown_source: "" });
    }
    if (card.continue) {
      card.feather = S.feather(previous, timeline);
      if (S.featherPin(previous, timeline)) card.feather_pin = true;
      const restore = S.seamRestore(previous, timeline);
      if (restore && !S.isClip(previous)) card.seam_restore = restore;
    }
  }
  timeline.segments.push(card);
  if (!action.inherit_seam) S.applyLevelLockDefault(timeline, card, seamProfile);
  if (card.feather) {
    const allowed = S.maxFeather(card, timeline);
    const feather = S.featherGridOf(timeline).filter(width => width <= Math.min(allowed, card.feather)).at(-1);
    if (feather > 1) card.feather = feather;
    else {
      delete card.feather;
      delete card.feather_pin;
    }
  }
}

export function promptBridgeChoice(live, draft, action) {
  const { left_card_id: left, right_card_id: right, card_id: newId } = action;
  const baseline = draft.context.motion_bridges?.find(pair => pair.left_card_id === left && pair.right_card_id === right);
  if (live.segments.some(card => card.card_id === newId) || !baseline) stale();
  const choice = motionBridgeChoice(live, left, right);
  if (!choice || (baseline.left_end_card_id && live.segments[choice.index - 1]?.card_id !== baseline.left_end_card_id)) stale();
  const changes = [choice.left, choice.right].flatMap(source => {
    const card = draft.context.cards?.find(row => row.id === source.card_id);
    const saved = card?.motion_bridge_source;
    if (!saved) return [];
    const current = promptBridgeSourceStamp(source);
    const clip = S.isClip(live.segments[source.index]);
    const number = card.number;
    if (saved.media !== current.media) {
      return [t(clip ? "The imported clip on card {number} changed." : "The adopted take on card {number} changed.", { number })];
    }
    if (saved.trim !== current.trim) {
      return [t(clip ? "The imported clip on card {number} was trimmed." : "The adopted take on card {number} was trimmed.", { number })];
    }
    return [];
  });
  if (changes.length) throw new Error([...changes, t("Create a new draft using the current sources.")].join(" "));
  requireBaseline(live, draft, choice.left.index);
  requireBaseline(live, draft, choice.right.index);
  return choice;
}

export function promptBridgeDraftIssue(timeline, draft) {
  const action = draft.status === "pending" && draft.actions?.find(row => row.type === "bridge_clips");
  if (!action) return "";
  try {
    promptBridgeChoice(timeline, draft, action);
    return "";
  } catch (error) {
    return error.message;
  }
}

export function preparePromptActions(next, live, draft, selection, seamProfile, bridgePin) {
  if (!selection.length) return [];
  const actions = selectActions(draft, selection);
  const append = actions.find(row => row.type === "append_card");
  const bridge = actions.find(row => row.type === "bridge_clips");
  if (append) {
    const issue = appendPromptDraftIssue(live, draft);
    if (issue) throw new Error(issue);
  }
  preparePromptMediaActions(next, draft, actions);
  const loras = actions.filter(isPromptLoRA);
  if (loras.length) preparePromptLoRAActions(next, live, draft, loras);
  const configurations = actions.filter(row => row.type === "configure_card");
  for (const action of configurations) {
    const index = live.segments.findIndex(card => card.card_id === action.card_id);
    requireBaseline(live, draft, index);
    configureCard(next, index, action);
  }
  if (append) appendCard(next, append, seamProfile);
  if (bridge) {
    if (actions.length !== 1) stale();
    const choice = promptBridgeChoice(live, draft, bridge);
    if (bridgePin?.mode !== "bridge" || ![choice.left, choice.right].every((source, i) => {
      const side = bridgePin[i ? "right" : "left"];
      return side?.card_id === source.card_id && side.filename === source.filename && /^[0-9a-f]{64}$/.test(side.sha256);
    })) stale();
    const seconds = bridge.duration_s ?? 3;
    const refusal = S.addSegmentRefusal({ ...next, render: "chained" }, seconds);
    if (refusal) throw new Error(refusal);
    const card = addBoundFootageCard(next, choice.index, seconds, bridgePin,
      { cardId: bridge.card_id, prompt: MOTION_BRIDGE_PROMPT });
    setDuration(card, seconds, next);
  }
  const rules = rulesFor(S.pieceFamily(next));
  const after = S.timelineFrames(next);
  if (after > S.MAX_TIMELINE_MINUTES * 60 * rules.fps && after > S.timelineFrames(live)) {
    throw new Error(t("A timeline holds at most {minutes} minutes of finished video. "
      + "Shorten it, or split the piece across two Timeline nodes.", { minutes: S.MAX_TIMELINE_MINUTES }));
  }
  const problem = S.seamProblem(next);
  if (problem && problem !== S.seamProblem(live)) throw new Error(problem);
  return actions;
}

export function putPromptActions(timeline, { timeline: next, actions = [] }) {
  putPromptMediaActions(timeline, next, actions);
  for (const action of actions) {
    if (Object.hasOwn(promptMediaFields, action.type)) continue;
    if (isPromptLoRA(action)) {
      putPromptLoRAAction(timeline, next, action);
      continue;
    }
    const source = next.segments.find(card => card.card_id === action.card_id);
    if (action.type === "append_card") {
      timeline.segments.push(source);
      continue;
    }
    if (action.type === "bridge_clips") {
      const index = timeline.segments.findIndex(card => card.card_id === action.right_card_id);
      const card = addBoundFootageCard(timeline, index, source.duration_s, source.seam_pin,
        { cardId: source.card_id, prompt: source.prompt });
      card.auto_duration = false;
      continue;
    }
    const target = timeline.segments.find(card => card.card_id === action.card_id);
    for (const key of ["duration_s", "auto_duration", "continue", "continue_audio", "seam_preferences", "seam_handoff", "storyboard"]) {
      if (Object.hasOwn(source, key)) target[key] = source[key];
      else delete target[key];
    }
  }
}
