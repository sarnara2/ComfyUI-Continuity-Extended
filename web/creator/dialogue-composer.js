import { personalPromptControl, personalPromptField } from "./personal-prompt-field.js";
import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { swapText } from "./bfs-swap-preset-text.js";
import { viewUrl } from "./api.js";
import { castIntoPiece } from "./presets.js";
import { projectAssets, subjectFiles, passOf, refinedBody, referenceRetentionMode } from "./state.js";
import { projectTranslationFields, originalTranslationSource } from "./translation-state.js";
import { effectiveCardGlobalLayer } from "./card-global-result-state.js";
import { splitExplicitPrompt } from "./prompt-source.js";
import { DELIVERY, deliveryLead, sayLine, formatSoundCue, automaticSpeechRanges,
  parseDialogue, parseSpeech } from "./dialogue.js";
import { spliceSpeechRanges } from "./speech-ranges.js";
import { setDialogueEditor, setNonverbalEditor } from "./prompt.js";
import { INLINE_SPEECH_EFFECTS, CONTINUITY_VOICE, insertSpeechEffect, speechEnding,
  setSpeechEnding, speechBoundaries, setSpeechBoundary, linkSpeechAcrossCut } from "./speech-advanced.js";
import { VOICE_TYPE_GROUPS, MAX_VOICE_PREFIX, normalizeVoiceTypes, combinedVoiceDescription,
  splitVoiceDescription } from "./voice-types.js";

const STORE = "continuity-dialogue-recipes-v1";
const LANGUAGE_STORE = "continuity-dialogue-language-v1";
const NARRATOR_VOICE = "as an off-screen narrator";
const narratorDescription = (voice, narrator) => narrator ? [NARRATOR_VOICE, voice].filter(Boolean).join(", ") : voice;
const parsedVoiceDescription = speech => splitVoiceDescription(speech?.narrator
  ? String(speech.voice ?? "").replace(/^as an off-screen narrator(?:, )?/, "") : speech?.voice);
export const LANGUAGES = ["Korean", "English", "Japanese", "Chinese", "Spanish", "French",
  "German", "Portuguese", "Russian", "Italian", "Arabic"];
import { DELIVERY_GROUPS, SOUND_GROUPS, SOUNDS } from "./speech-presets.js";
export { SOUNDS } from "./speech-presets.js";

function readStore(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function localeLanguage() {
  let locale;
  try { locale = globalThis.app?.extensionManager?.setting?.get?.("Comfy.Locale"); } catch { /* browser locale below */ }
  return ({ ko: "Korean", ja: "Japanese", zh: "Chinese" })[(locale || navigator.language || "en").split("-")[0]] || "English";
}
export function dialogueRecipe(raw = {}) {
  const cues = Array.isArray(raw.cues) ? raw.cues : raw.sound || raw.soundText ? [raw] : [];
  return {
    language: LANGUAGES.includes(raw.language) ? raw.language : localeLanguage(),
    delivery: DELIVERY.some((entry) => entry.id === raw.delivery) ? raw.delivery : "says",
    voice: String(raw.voice ?? "").slice(0, 240),
    voiceTypes: normalizeVoiceTypes(raw.voiceTypes),
    speed: ["slow", "normal", "fast"].includes(raw.speed) ? raw.speed : "normal",
    cues: cues.map((cue) => ({ sound: SOUNDS.some((entry) => entry.id === cue.sound) ? cue.sound : "",
      text: String(cue.text ?? cue.soundText ?? "").slice(0, 240),
      intensity: [0, 1, 2].includes(cue.intensity) ? cue.intensity : 1,
      placement: ["before", "cursor", "after"].includes(cue.placement) ? cue.placement : "before",
      at: Math.max(0, Number.isFinite(cue.at) ? Math.floor(cue.at) : 0),
    })).filter((cue) => cue.sound || cue.text.trim()),
    experimental: raw.experimental === true,
    mode: raw.mode === "sound" ? "sound" : "speech",
  };
}
function recipes() {
  const rows = readStore(STORE, []);
  return Array.isArray(rows) ? rows.filter((row) => typeof row?.name === "string")
    .map((row) => ({ name: row.name.slice(0, 60), favorite: row.favorite === true, ...dialogueRecipe(row),
      ...(row.saveWords === true ? { saveWords: true, words: String(row.words ?? "") } : {}) })) : [];
}

/** A recipe holds choices, never a person, reference, line, or segment. */
export function composeDialogue(options, who, words) {
  const narrator = options.narrator === true && options.mode !== "sound";
  const handles = narrator ? [] : Array.isArray(who) ? who : [who];
  if (!narrator && (!handles.length || handles.some((handle) => !handle))) return "";
  const token = narrator ? "(S#narrator)" : `(S${handles.map((handle) => `@${handle}`).join(",")})`;
  const config = dialogueRecipe(options);
  const event = (cue) => {
    const sound = SOUNDS.find((entry) => entry.id === cue.sound);
    const phrase = cue.text.trim() || sound?.phrases[cue.intensity] || "";
    return phrase ? `${token} ${formatSoundCue(phrase)}` : "";
  };
  if (config.mode === "sound") return config.cues.map(event).filter(Boolean).join(" ");
  const input = String(words ?? "");
  const spoken = input.trim();
  const leading = input.length - input.trimStart().length;
  if (!spoken) return "";
  const how = DELIVERY.find((entry) => entry.id === config.delivery) ?? DELIVERY[0];
  const delivery = deliveryLead(how, handles.length > 1, config.speed);
  const description = combinedVoiceDescription(config.voiceTypes, config.voice);
  if (!options.lead && description.length > MAX_VOICE_PREFIX) return "";
  const voice = narratorDescription(description, narrator);
  const lead = options.lead || (voice ? `${voice}, ${delivery}` : delivery);
  const speak = (text) => text.trim() ? sayLine({ who: handles, narrator, language: config.language, delivery: config.delivery, lead }, text) : "";
  const cues = config.cues.map((cue) => ({ ...cue, at: cue.placement === "before" ? 0
    : cue.placement === "after" ? spoken.length : Math.max(0, Math.min(cue.at - leading, spoken.length)) }))
    .sort((a, b) => a.at - b.at);
  const parts = [];
  let at = 0, segment = "";
  for (const cue of cues) {
    segment += spoken.slice(at, cue.at);
    const sound = SOUNDS.find((entry) => entry.id === cue.sound);
    if (config.experimental && sound?.tag && !cue.text.trim()) segment += `${segment && !/\s$/.test(segment) ? " " : ""}<${sound.tag}> `;
    else { parts.push(speak(segment), event(cue)); segment = ""; }
    at = cue.at;
  }
  segment += spoken.slice(at);
  parts.push(speak(segment));
  return parts.filter(Boolean).join(" ");
}

const SPEAKER_MARKERS = /\(S(@[A-Za-z][A-Za-z0-9_-]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_-]*)*)\)/g;
function mapSpeakerProse(text, transform, keepDialogue = true) {
  const value = String(text ?? "");
  let at = 0, result = "";
  for (const span of parseDialogue(value)) {
    if (!span.complete) continue;
    result += transform(value.slice(at, span.start)) + (keepDialogue ? span.raw : "\u0000");
    at = span.end;
  }
  return result + transform(value.slice(at));
}

const speakerProse = text => mapSpeakerProse(text, prose => prose, false);
function previewDescription(text) {
  const parsed = splitExplicitPrompt(text);
  const carried = ["subject_definitions", "overall_soundscape", "non_diegetic_music"]
    .filter(field => parsed.sections[field]).map(field => `${field}:\n${parsed.sections[field]}`).join("\n\n");
  return carried && parsed.body.endsWith(carried) ? parsed.body.slice(0, -carried.length) : parsed.body;
}

/** Mirror the compiler's current cast-order rule over ONE generation's
 * effective descriptions. Previewing an edit changes disposable copies only;
 * dormant original/refined/translated speech cannot reserve a number. */
export function dialoguePreviewSpeakerIds({ piece, owner, cast = [], original = "", draft = "", range,
  field = "prompt", layer = "original", cardGlobal = false }) {
  const replace = range && Number.isInteger(range.start) && Number.isInteger(range.end)
    ? original.slice(0, range.start) + draft + original.slice(range.end) : original;
  const changed = { ...owner };
  if (!cardGlobal && field === "prompt") {
    if (layer === "translation" || layer === "translated") changed.translations = {
      ...(owner.translations ?? {}), prompt: { ...owner.translations?.prompt, text: replace },
    };
    else if (layer === "refined") changed.refined = { ...(owner.refined ?? {}), body: replace };
    else {
      changed.prompt = replace;
      // Applying the source-field composer clears this field's active rewrite.
      if (owner.refined) changed.refined = { ...owner.refined, body: "", fields:
        (owner.refined.fields ?? ["prompt", ...Object.keys(owner.refined.sections ?? {})]).filter(name => name !== "prompt") };
    }
  } else if (!cardGlobal && ["soundscape", "music"].includes(field)) {
    if (layer === "translation" || layer === "translated") changed.translations = {
      ...(owner.translations ?? {}), [field]: { ...owner.translations?.[field], text: replace },
    };
    else changed[field] = replace;
  }
  const index = piece?.segments?.indexOf(owner) ?? -1;
  const pass = index >= 0 ? passOf(piece, index) : null;
  const cards = pass?.segments ?? [owner];
  const joined = cards.length > 1;
  const projected = cards.map(card => {
    const source = card === owner ? changed : card;
    return projectTranslationFields(source, { ...source }, { joined,
      retentionLayout: Array.isArray(piece?.retention_blocks) || Boolean(piece?.prompt_sections?.retention_analysis)
        || Array.isArray(card.retention_blocks) });
  });
  const entries = projected.map(card => [card, previewDescription(refinedBody(card) || card.prompt || "")]);
  const local = cards.length === 1 && (cardGlobal || owner.global_overrides?.enabled === true);
  const global = local ? Object.fromEntries(["prompt", "soundscape", "music"].map(key =>
    [key, cardGlobal && key === field ? replace : effectiveCardGlobalLayer(owner.global_overrides, key).text]))
    : pass ? projectTranslationFields(piece, { ...piece }) : null;
  const headRewrite = refinedBody(projected[0]);
  const includeGlobalDescription = global && (local || !headRewrite || projected[0].refined?.scope === "shot");
  const pool = piece?.assets ?? [];
  const filesFor = card => [...(card?.assets ?? []), ...pool];
  // The same local handle on two cards can name two different pictures. Use
  // the reference's rendition and panel to count the corresponding vocal IDs.
  const ordered = object => Object.entries(object ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const identity = file => [file.filename, file.ref_size ?? "match", file.takes ?? "full",
    file.cut === true, file.rect ?? null, ordered(file.crop), ordered(file.mods),
    ordered(file.replacement_origin), (file.panels ?? []).map(identity)];
  const picture = (card, handle) => {
    for (const asset of filesFor(card)) {
      const panels = asset.panels ?? [];
      const panel = panels.findIndex(part => part.handle === handle);
      if (asset.handle !== handle && panel < 0) continue;
      if (asset.kind !== "image" || (asset.role ?? "reference") !== "reference" || asset.enabled === false) return null;
      return JSON.stringify([pool.includes(asset) ? asset.handle : "", identity(asset), panels.length > 1 ? panel : -1]);
    }
    return null;
  };
  const first = projected[0];
  const active = projected[cards.indexOf(owner)] ?? first;
  const globalCard = joined ? null : first;
  if (includeGlobalDescription) entries.unshift([globalCard, previewDescription(global.prompt ?? "")]);
  for (const key of ["soundscape", "music"]) {
    if (local) entries.push([first, global[key]]);
    else if (joined) entries.push([null, global?.[key]], ...projected.map(card => [card, card[key]]));
    else entries.push([first, first[key] || global?.[key]]);
  }
  for (const card of [...(global ? [global] : []), ...projected]) {
    const host = card === global ? globalCard : card;
    const explicit = splitExplicitPrompt(card.prompt).sections;
    for (const name of ["summary", "retention_analysis", "subject_definitions", "overall_soundscape", "non_diegetic_music"]) {
      const selected = card.refined?.enabled !== false && (!Array.isArray(card.refined?.fields) || card.refined.fields.includes(name));
      const text = (selected ? card.refined?.sections?.[name] : undefined) ?? originalTranslationSource(card, name);
      entries.push([host, text || explicit[name]]);
    }
    for (const block of card.retention_blocks ?? []) if (block.type === "text") entries.push([host, block.text]);
  }
  const prose = entries.map(([, text]) => speakerProse(text)).filter(Boolean);
  const cited = new Set([...prose.join("\n").matchAll(/@([A-Za-z][A-Za-z0-9_-]*)/g)].map(match => match[1]));
  const memberNames = new Set(cast.map(member => member.handle));
  for (const member of cast) if (cited.has(member.handle)) {
    entries.push([active, member.usage_rules]);
    for (const card of projected) for (const block of card.retention_blocks ?? []) {
      if (block.type === "subject" && block.handle === member.handle && !block.override) entries.push([card, block.rules]);
    }
  }
  const castSpeakers = new Set();
  const directSpeakers = new Map();
  const directHandles = new Set();
  for (const [card, text] of entries) for (const match of speakerProse(text).matchAll(SPEAKER_MARKERS)) {
    for (const name of match[1].split(",")) {
      const handle = name.trim().slice(1);
      if (memberNames.has(handle)) castSpeakers.add(handle);
      else {
        directHandles.add(handle);
        const reference = picture(card, handle);
        if (reference && !directSpeakers.has(reference)) directSpeakers.set(reference, directSpeakers.size);
      }
    }
  }
  const ids = new Map(cast.filter(member => castSpeakers.has(member.handle) || member.voice && cited.has(member.handle))
    .map((member, at) => [member.handle, `S${at + 1}`]));
  const castCount = ids.size;
  for (const handle of directHandles) {
    const reference = picture(active, handle);
    if (directSpeakers.has(reference)) ids.set(handle, `S${castCount + directSpeakers.get(reference) + 1}`);
  }
  if (entries.some(([, text]) => speakerProse(text).includes("(S#narrator)"))) {
    // Numeric IDs in imported prompts are also real vocal identities. Match
    // compiler allocation while ignoring speaker-like words inside <d>.
    const reserved = new Set(entries.flatMap(([, text]) =>
      [...speakerProse(text).matchAll(/\(S\d+(?:\s*,\s*S?\d+)*\)/g)]
        .flatMap(match => match[0].match(/\d+/g).map(Number))));
    let next = castCount + directSpeakers.size + 1;
    while (reserved.has(next)) next++;
    ids.set("#narrator", `S${next}`);
  }
  return ids;
}

function assetsFor(editor, box) {
  const state = box.hooks.getState();
  const all = [...(editor.castPiece?.assets ?? []), ...(box.hooks.getPool?.() ?? []), ...(state.pool ?? []), ...(state.assets ?? [])];
  return all.filter((asset, index) => asset?.handle && all.findIndex((other) => other.handle === asset.handle) === index);
}
const button = (text, action, props = {}) => el("button", {
  class: "mmc-pill", type: "button", text: t(text), onclick: action, ...props,
});
const note = (text) => el("p", { class: "mmc-dialogue-note", text: t(text) });
const betaWarning = (text) => el("p", { class: "mmc-dialogue-beta-warning", text: t(text) });

export function openDialogueComposer(anchor, editor, detail = null, { soundOnly = false } = {}) {
  const standalone = !editor;
  const box = detail?.box ?? editor.prompt;
  editor ??= { state: box.hooks.getState(), root: box.root };
  const owner = editor.state;
  let original = box.getValue();
  let insertion = box.captureInsertion();
  const speech = soundOnly ? detail?.nonverbal : detail?.speech;
  const lockedSpeaker = Boolean(detail && (!speech || soundOnly && !speech.who?.length));
  let editing = detail ? { start: speech?.start ?? detail.start, end: speech?.end ?? detail.end } : null;
  const valid = () => (standalone || editor.state === owner) && box.root.isConnected && box.getValue() === original;
  let config = dialogueRecipe({ language: readStore(LANGUAGE_STORE, localeLanguage()),
    ...(detail ? { language: detail.language, delivery: speech?.delivery, speed: speech?.speed,
      ...parsedVoiceDescription(speech) } : {}) });
  // Imported language names and literal inline instructions belong to the user.
  if (!soundOnly && detail?.language) config.language = detail.language;
  if (soundOnly) config.mode = "sound";
  let who = speech?.who?.[0] ?? "";
  let together = speech?.who?.length > 1 ? [...speech.who] : null;
  let speakerMode = speech?.narrator ? "narrator" : together ? "together" : "single";
  let words = detail?.words ?? "";
  // Unknown authored delivery stays verbatim until a delivery control changes it.
  let authoredLead = speech?.lead ?? null;
  let page = "line", source = "cast", recipePage = 0;
  let voiceTypeGroup = "age";
  let position = "cursor", favoriteOnly = false, saved = recipes(), previewPage = 0;
  const emptyCue = () => ({ sound: "", text: "", intensity: 1, placement: "before", at: 0 });
  let cueDraft = emptyCue(), cueIndex = -1, cuePage = 0, repaintSoundChoices = null;
  let soundChoicesChanged = false;
  const palettes = { delivery: { group: null, query: "" }, sound: { group: null, query: "" } };
  if (soundOnly && speech) {
    config.cues = [{ ...emptyCue(), text: speech.phrase }];
    cueDraft = { ...config.cues[0] }; cueIndex = 0;
  }
  let wordsCursor = 0, wordsSelectionEnd = 0, saveWords = false;
  let advancedPage = "inline", pendingCutLink = null, applying = false;
  let closed = false;
  const status = el("div", { class: "mmc-dialogue-status", role: "status", "aria-live": "polite" });
  const currentCast = () => box.hooks.getCast?.() ?? [];
  const people = () => currentCast().filter((member) => (member.takes ?? "person") === "person");
  if (!who) who = people()[0]?.handle ?? "";
  const authoredSpeakers = speech?.who ?? [];
  const castAtOpen = currentCast();
  const unregisteredSpeakers = new Set(authoredSpeakers.filter(handle => !castAtOpen.some(member => member.handle === handle)));
  const keepsAuthoredSpeakers = () => {
    const selected = together ?? [who];
    return selected.length === authoredSpeakers.length && selected.every((handle, index) => handle === authoredSpeakers[index]);
  };
  const speechSettings = () => JSON.stringify({ who: together ?? [who],
    language: config.language, delivery: config.delivery, speed: config.speed, voice: config.voice,
    voiceTypes: config.voiceTypes, narrator: speakerMode === "narrator", lead: authoredLead });
  const initialSpeechSettings = speechSettings();
  const initialWords = words;
  const close = () => {
    if (closed) return;
    closed = true; unmount();
    if (anchor?.isConnected) anchor.focus();
  };
  const title = soundOnly ? detail ? "Edit nonverbal sound" : "Nonverbal sounds"
    : detail ? "Edit dialogue" : "Dialogue & sounds";
  const closeButton = button("Close", close, { class: "mmc-close", "aria-label": t("Close"), text: "✕" });
  const tabs = el("div", { class: "mmc-dialogue-tabs", role: "tablist", "aria-label": t(soundOnly ? "Nonverbal sounds" : "Dialogue & sounds") });
  const panel = el("div", { class: "mmc-dialogue-panel", role: "tabpanel" });
  const previewText = el("pre", { class: "mmc-dialogue-preview-text", "aria-label": t("Prompt preview") });
  const previewPager = el("div");
  const speakerInfo = el("div", { class: "mmc-dialogue-speaker-info" });
  const preview = el("aside", { class: "mmc-dialogue-preview" }, [
    el("strong", { text: t("Prompt preview") }), speakerInfo, previewText, previewPager,
    note("Speaker numbers are assigned automatically when the prompt is compiled."),
  ]);
  const dialog = el("div", { class: "mmc-modal mmc-dialogue-dialog", role: "dialog", "aria-modal": true,
    "data-dialogue-kind": soundOnly ? "sound" : "speech",
    "aria-label": t(title), onkeydown: (event) => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key !== "Tab") return;
      const controls = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [contenteditable='true'], [tabindex]:not([tabindex=\"-1\"])")]
        .filter((node) => node.getClientRects().length);
      if (!controls.length) return;
      const at = controls.indexOf(document.activeElement);
      if (event.shiftKey && at <= 0) { event.preventDefault(); controls.at(-1).focus(); }
      else if (!event.shiftKey && (at < 0 || at === controls.length - 1)) { event.preventDefault(); controls[0].focus(); }
    } }, [
    el("div", { class: "mmc-modal-head mmc-dialogue-head" }, [el("strong", { text: t(title) }), closeButton]), tabs,
    el("div", { class: "mmc-dialogue-content" }, [panel, preview]), status,
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-dialogue-overlay", onpointerdown: (event) => {
    if (event.target === overlay) { event.preventDefault(); close(); }
  } }, [dialog]);

  const selectPage = (next) => { page = next; status.textContent = ""; render(); };
  const selection = (label, values, chosen, change) => el("div", { class: "mmc-dialogue-control" }, [
    el("span", { class: "mmc-dialogue-label", text: t(label) }),
    el("div", { class: "mmc-dialogue-choices" }, values.map(([value, name]) => button(name, () => change(value), {
      "aria-pressed": String(chosen === value), "data-dialogue-value": value,
    }))),
  ]);
  const line = () => {
    if (!soundOnly && (/<\/?d>/.test(words) || /<\/?d>/.test(config.voice))
        || soundOnly && config.cues.some((cue) => /<\/?d>/.test(cue.text))) return "";
    if (!lockedSpeaker && speakerMode === "together" && (together?.length ?? 0) < 2) return "";
    if (soundOnly) {
      if (!lockedSpeaker && !(together ?? [who]).every(Boolean)) return "";
      const originalEvent = () => {
        if (lockedSpeaker || keepsAuthoredSpeakers()) return speech.raw;
        const marker = `(S${(together ?? [who]).map(handle => `@${handle}`).join(",")})`;
        return original.slice(speech.start, speech.markerStart) + marker + original.slice(speech.markerEnd, speech.end);
      };
      if (speech && !soundChoicesChanged) return originalEvent();
      const prefix = speech && (lockedSpeaker || keepsAuthoredSpeakers()) ? original.slice(speech.start, speech.markerEnd) + " "
        : `(S${(together ?? [who]).map(handle => `@${handle}`).join(",")}) `;
      return config.cues.map(cue => {
        // An unchanged bounded cue can keep its exact authored syntax. Legacy
        // line cues gain an explicit end when combined with another inline cue.
        if (speech?.bounded && !cue.sound && cue.text === speech.phrase) return originalEvent();
        const sound = SOUNDS.find(entry => entry.id === cue.sound);
        const phrase = cue.text.trim() || sound?.phrases[cue.intensity] || "";
        return phrase ? prefix + formatSoundCue(phrase) : "";
      }).filter(Boolean).join(" ");
    }
    if (detail && speechSettings() === initialSpeechSettings) {
      if (words === initialWords) return original.slice(editing.start, editing.end);
      if (unregisteredSpeakers.size && words.trim()) {
        // A words-only edit in an imported cue keeps its authored speaker and lead.
        const wordsEnd = detail.end - "</d>".length;
        return original.slice(editing.start, wordsEnd - initialWords.length)
          + words + original.slice(wordsEnd, editing.end);
      }
    }
    if (lockedSpeaker) {
      if (!words.trim()) return "";
      return `<d>[${config.language}] ${words.trim()}</d>`;
    }
    // Old mixed recipes retain their metadata; the dialogue editor does not
    // silently reinsert sound choices after its sound controls were separated.
    return composeDialogue({ ...config, narrator: speakerMode === "narrator", mode: "speech",
      cues: [], experimental: false, lead: authoredLead }, together ?? who, words);
  };
  const repaintPreview = () => {
    const raw = line();
    const previewRange = editing ?? (position === "front" ? { start: 0, end: 0 }
      : position === "end" || !insertion ? { start: original.length, end: original.length } : insertion);
    const ids = dialoguePreviewSpeakerIds({ piece: editor.castPiece, owner: editor.speakerOwner ?? owner,
      cardGlobal: editor.cardGlobal === true, cast: currentCast(), original, draft: raw,
      range: previewRange, field: box.hooks.techniqueField ?? detail?.field ?? "prompt",
      layer: box.hooks.techniqueLayer ?? "original" });
    const readable = mapSpeakerProse(raw, prose => prose.replace(SPEAKER_MARKERS, (_, names) => {
      const handles = names.split(",").map((name) => name.trim().slice(1));
      return `${handles.map((name) => `@${name}`).join(" and ")} (${handles.map((name) => ids.get(name) ?? "S?").join(",")})`;
    }).replaceAll("(S#narrator)", `${t("Narration · Beta")} (${ids.get("#narrator") ?? "S?"})`));
    // Explicit pages keep long user text readable without growing or clipping the dialog.
    const chunks = readable.match(/[\s\S]{1,300}/g) ?? [t(soundOnly
      ? "Choose a speaker and a sound, or type a sound description."
      : "Choose a speaker and write a line.")];
    previewPage = Math.min(previewPage, chunks.length - 1);
    previewText.textContent = !soundOnly && /<\/?d>/.test(words) ? t("Enter spoken words without <d> or </d>; the dialog adds those tags.")
      : !soundOnly && !authoredLead && combinedVoiceDescription(config.voiceTypes, config.voice).length > MAX_VOICE_PREFIX
        ? t("Shorten the custom voice description or remove a voice choice to keep this dialogue editable.") : chunks[previewPage];
    previewPager.replaceChildren(...(chunks.length > 1 ? [pager(previewPage, chunks.length, (value) => {
      previewPage = value; repaintPreview();
    })] : []));
    speakerInfo.textContent = lockedSpeaker ? t("The existing speaker wording stays in place.")
      : speakerMode === "narrator" ? t("Narration · Beta")
      : (together ?? [who]).filter(Boolean).map(handle => `@${handle}`).join(" + ") || t("Choose a speaker");
    applyButton.disabled = !line();
  };
  const apply = async (atEnd = false) => {
    if (applying) return;
    if (!valid()) { status.textContent = t("This segment changed while the dialog was open. Reopen the dialog before applying."); return; }
    const selected = together ?? [who];
    const cast = currentCast();
    if (!lockedSpeaker && speakerMode !== "narrator" && !selected.every(handle =>
      cast.some(member => member.handle === handle) || (unregisteredSpeakers.has(handle) && keepsAuthoredSpeakers()))) {
      status.textContent = t("This speaker is no longer in Cast. Choose a speaker again."); return;
    }
    const value = line();
    if (!value) return;
    let range = editing;
    if (!range) {
      const chosen = atEnd ? "end" : position;
      range = chosen === "front" ? { start: 0, end: 0 }
        : chosen === "end" || !insertion ? { start: original.length, end: original.length } : insertion;
    }
    const before = original.slice(0, range.start), after = original.slice(range.end);
    const existing = box.speechSnapshot();
    const insideChosen = detail && existing.some(item => item.start <= range.start && item.end >= range.end
      && (item.start < range.start || item.end > range.end));
    if (soundOnly && detail && value === original.slice(range.start, range.end)) { close(); return; }
    // Tags and bounded sound directions already delimit their own contents.
    // Add only missing word spacing; existing user line breaks stay verbatim.
    const lead = !insideChosen && before && !/\s$/.test(before);
    const tail = !insideChosen && after && !/^\s/.test(after);
    const text = `${lead ? " " : ""}${value}${tail ? " " : ""}`;
    const authored = soundOnly ? automaticSpeechRanges(value)
      : [{ start: 0, end: value.length, kind: "dialogue", raw: value }];
    if (soundOnly && !authored.length) authored.push({ start: 0, end: value.length, kind: "sound", raw: value });
    const ranges = spliceSpeechRanges(original, existing, range, text, insideChosen ? []
      : authored.map(item => ({ ...item, start: item.start + Number(lead), end: item.end + Number(lead) })));
    // The old body draft must not keep replacing the line we just authored.
    const field = box === editor.prompt ? "prompt" : detail?.field;
    const applyCurrent = () => {
      if (field && owner.refined) editor.refinePanel?.clearField(field);
      box.replaceRange(range, text, { speechRanges: ranges });
    };
    if (pendingCutLink) {
      const hook = box.hooks.applySpeechCutLink;
      if (!hook) { status.textContent = t("Reopen this dialogue from its shot to link both sides of the cut."); return; }
      try {
        // Recompute from the final draft: edits after selecting the pair remain
        // part of this apply; the neighbor's snapshot remains immutable.
        const linked = pendingCutLink.direction === "next"
          ? linkSpeechAcrossCut(value, pendingCutLink.neighbor.raw, pendingCutLink.context)
          : linkSpeechAcrossCut(pendingCutLink.neighbor.raw, value, pendingCutLink.context);
        if ((pendingCutLink.direction === "next" ? linked.left : linked.right) !== value) {
          status.textContent = t("The linked dialogue markers changed. Link the shots again before applying."); return;
        }
        applying = true; applyButton.disabled = true;
        const applied = await hook({ ...pendingCutLink, linked,
          current: { box, owner, original, range, text, speechRanges: ranges, field }, valid, applyCurrent });
        if (applied !== true) { status.textContent = t("The linked shot changed. Reopen the dialogue before applying."); return; }
      } catch (error) { status.textContent = t(error?.message || "The linked shot changed. Reopen the dialogue before applying."); return; }
      finally { applying = false; applyButton.disabled = !line(); }
    } else applyCurrent();
    if (!soundOnly) writeStore(LANGUAGE_STORE, config.language);
    close();
  };
  const applyButton = button(soundOnly ? detail ? "Replace this sound" : "Insert sound"
    : detail ? "Replace this dialogue" : "Insert dialogue", () => apply(), { class: "mmc-pill active", "data-dialogue-apply": "" });
  const copyButton = button("Copy", async () => {
    try { await navigator.clipboard.writeText(line()); status.textContent = t("Copied."); }
    catch { status.textContent = t("Copy failed. Select and copy the preview text."); }
  });
  const footer = el("div", { class: "mmc-dialogue-footer" }, [
    copyButton,
    ...(!detail ? [button("Add to end", () => apply(true))] : []),
    applyButton,
  ]);
  dialog.append(footer);

  function wordsField(label = "Words to speak") {
    const remember = () => {
      const { start, end } = field.promptSelection();
      wordsCursor = start;
      wordsSelectionEnd = end;
    };
    const field = personalPromptField(words, text => { words = text; repaintPreview(); queueMicrotask(remember); },
      { plainValue: true, rows: 4, className: "mmc-dialogue-words", ariaLabel: t(label),
        placeholder: t("Type only the words that should be heard.") });
    field.addEventListener("keyup", remember);
    field.addEventListener("pointerup", remember);
    return field;
  }

  function linePage() {
    const selected = lockedSpeaker || speakerMode === "narrator" ? [] : together ?? (who ? [who] : []);
    const selectedName = lockedSpeaker ? t("The existing speaker wording stays in place.")
      : speakerMode === "narrator" ? t("Narration · Beta")
      : selected.length ? selected.map((handle) => `@${handle}`).join(" + ") : t("Choose a speaker");
    const assets = assetsFor(editor, box);
    const speaker = el("button", { type: "button", class: "mmc-dialogue-open-speakers",
      "aria-label": `${t("Speaker")}: ${selectedName}`, "data-speakers": selected.join(","),
      title: t("Choose from Cast or references"), disabled: lockedSpeaker,
      onclick: () => selectPage("speaker"),
    }, [el("span", { class: "mmc-dialogue-selected-pictures", "aria-hidden": "true" },
      selected.map((handle) => {
        const member = people().find((row) => row.handle === handle);
        const image = member && assets.find((asset) => subjectFiles(member).includes(asset.handle) && asset.kind === "image");
        return image ? el("img", { src: viewUrl(image.filename, { preview: true }), alt: "", loading: "lazy" }) : icon("face");
      })), el("span", { class: "mmc-dialogue-selected-name", text: selectedName }), icon("chevron", 12)]);
    const language = el("select", { "aria-label": t("Spoken language"), onchange: (event) => {
      config.language = event.target.value; repaintPreview();
    } }, [...new Set([config.language, ...LANGUAGES])].map((value) => el("option", { value, text: t(value) })));
    language.value = config.language;
    const field = wordsField();
    const location = selection("Insert position", [["cursor", "Cursor"], ["front", "Start"], ["end", "End"]], position,
      (value) => { position = value; render(); });
    if (soundOnly) return soundsPage(
      el("label", { class: "mmc-dialogue-control" }, [t("Speaker"), speaker]),
      !detail ? location : note("Only the selected nonverbal sound is replaced."));
    const examples = el("select", { "aria-label": t("Line presets"), onchange: (event) => {
      const selected = examples.selectedOptions[0];
      if (!selected.dataset.words) return;
      words = selected.dataset.words; config.language = selected.dataset.language; render();
    } }, [el("option", { value: "", text: t("Line presets — or write your own") }),
      ...[["Korean greeting", "Korean", "안녕하세요. 만나서 반가워요."], ["Korean reply", "Korean", "저도 반갑습니다."],
        ["English greeting", "English", "Hello. It is nice to meet you."], ["Japanese greeting", "Japanese", "こんにちは。お会いできてうれしいです。"]]
        .map(([name, language, text]) => el("option", { value: name, text: t(name), "data-language": language, "data-words": text }))]);
    let languageControl = el("label", {}, [t("Spoken language"), language]);
    if (box === editor.prompt && editor.sectionEditor?.canUseSwapPreset()) {
      const swap = el("button", { type: "button", class: "mmc-pill", text: swapText("Swap preset"),
        "data-bfs-dialogue-swap": "", "aria-haspopup": "dialog", onclick: event => {
          if (!valid()) {
            status.textContent = t("This segment changed while the dialog was open. Reopen the dialog before applying.");
            return;
          }
          editor.sectionEditor.openSwapPreset(event.currentTarget, () => {
            const next = box.getValue(), range = editing ?? insertion;
            // Keep a draft attached to the same dialogue or caret across a preset edit.
            let offset = 0;
            if (range && !next.startsWith(original.slice(0, range.end))) {
              if (next.endsWith(original.slice(range.start))) offset = next.length - original.length;
              else if (editing) {
                status.textContent = t("This segment changed while the dialog was open. Reopen the dialog before applying.");
                return;
              } else insertion = null;
            }
            if (editing) {
              editing = { start: editing.start + offset, end: editing.end + offset };
              detail = { ...detail, start: detail.start + offset, end: detail.end + offset };
            } else if (insertion) insertion = { start: insertion.start + offset, end: insertion.end + offset };
            original = next;
            repaintPreview();
          });
        } });
      languageControl = el("div", { class: "mmc-dialogue-swap-language" }, [languageControl, swap]);
    }
    return [
      el("div", { class: "mmc-dialogue-two" }, [el("label", {}, [t("Speaker"), speaker]), languageControl]),
      ...(speakerMode === "narrator" ? [
        note("An independent off-screen voice. No Cast member or reference image is added."),
        betaWarning("Narration may make visible characters move their lips. Results are imperfect; try different wording and seeds."),
      ] : []),
      voiceTypeControls(),
      el("div", { class: "mmc-dialogue-control" }, [t("Words to speak"), personalPromptControl(field)]),
      examples,
      note("Only these words are spoken. The rest is a description."),
      ...(!detail ? [location] : [note("Only the selected dialogue is replaced.")]),
    ];
  }

  function voiceTypeControls() {
    const group = VOICE_TYPE_GROUPS.find(entry => entry.id === voiceTypeGroup) ?? VOICE_TYPE_GROUPS[0];
    const selected = VOICE_TYPE_GROUPS.flatMap(entry => {
      const option = entry.options.find(value => value.id === config.voiceTypes[entry.id]);
      return option ? [{ ...option, group: entry.id, groupLabel: entry.label }] : [];
    });
    const change = (key, value) => {
      config.voiceTypes = { ...config.voiceTypes, [key]: value }; authoredLead = null; render();
    };
    return el("section", { class: "mmc-dialogue-voice-types", "aria-label": t("Voice type") }, [
      el("div", { class: "mmc-dialogue-voice-heading" }, [
        el("strong", { text: t("Voice type") }),
        el("span", { class: "mmc-dialogue-experimental", text: t("Beta") }),
        button("Clear voice types", () => { config.voiceTypes = normalizeVoiceTypes(); authoredLead = null; render(); },
          { disabled: lockedSpeaker || !selected.length, "data-clear-voice-types": "true" }),
      ]),
      el("div", { class: "mmc-dialogue-choices mmc-dialogue-voice-categories", role: "group", "aria-label": t("Voice dimensions") },
        VOICE_TYPE_GROUPS.map(entry => button(entry.label, () => { voiceTypeGroup = entry.id; render(); }, {
          "aria-pressed": String(group.id === entry.id), "data-voice-group": entry.id,
        }))),
      el("div", { class: "mmc-dialogue-choices", role: "group", "aria-label": t(group.label) }, [
        button("Unspecified voice", () => change(group.id, ""), { disabled: lockedSpeaker,
          "aria-pressed": String(!config.voiceTypes[group.id]), "data-voice-choice": "" }),
        ...group.options.map(option => button(option.label, () => change(group.id, option.id), {
          disabled: lockedSpeaker, "aria-pressed": String(config.voiceTypes[group.id] === option.id),
          "data-voice-choice": option.id,
        })),
      ]),
      el("div", { class: "mmc-dialogue-voice-selected", "aria-label": t("Selected voice types") }, selected.length
        ? selected.map(option => button(option.label, () => change(option.group, ""), {
          disabled: lockedSpeaker, "aria-label": `${t("Remove")}: ${t(option.groupLabel)} · ${t(option.label)}`,
          class: "mmc-pill mmc-dialogue-voice-selection", "data-selected-voice": option.group,
        })) : [el("span", { text: t("No voice types selected") })]),
      note(lockedSpeaker ? "The existing speaker wording stays in place."
        : "Choose one per dimension. These describe this line's voice; they do not edit the reference audio or guarantee its sound."),
      ...(!lockedSpeaker && (selected.length || config.voice.trim()) ? [betaWarning("Voice traits are prompt guidance, not precise pitch or timbre controls. Results vary; try different combinations and seeds.")] : []),
      ...((together?.length ?? 0) > 1 ? [note("These voice choices apply to everyone speaking this line together. Use separate dialogue chips for different voices.")] : []),
    ]);
  }

  function speakerPage() {
    const assets = assetsFor(editor, box);
    const rows = source === "cast" ? people()
      : projectAssets(assets).filter((asset) => asset.role === "reference" && asset.kind === "image");
    const cards = rows.map((row) => {
      const cast = source === "cast";
      const image = cast ? assets.find((asset) => subjectFiles(row).includes(asset.handle) && asset.kind === "image") : row;
      const linked = cast ? row : people().find(member => subjectFiles(member).includes(row.handle));
      const selected = speakerMode !== "narrator" && linked && (together ?? [who]).includes(linked.handle);
      const choose = () => {
        if (!valid()) { status.textContent = t("This segment changed while the dialog was open. Reopen the dialog before applying."); return; }
        let chosen = "";
        if (cast) chosen = row.handle;
        else {
          // Choosing an existing project image as a speaker is explicit reuse,
          // not an automatic cast import. Keep its project reference available.
          row.reference_owner = "project";
          const existing = people().find((member) => subjectFiles(member).includes(row.handle));
          if (existing) chosen = existing.handle;
          else {
            // Explicit action: references are not people until the user chooses this button.
            if (editor.castPiece) {
              const subject = castIntoPiece({ handle: "subject", takes: "person", description: "" }, editor.castPiece);
              subject.from = [row.handle]; chosen = subject.handle;
              editor.commit();
            } else if (box.hooks.castVoice) {
              chosen = box.hooks.castVoice({ handle: "subject", takes: "person", files: [{
                filename: row.filename, kind: row.kind, slot: "from", ref_size: row.ref_size,
                ...(referenceRetentionMode(row) ? { retention_mode: referenceRetentionMode(row) } : {}),
              }] }) || "";
            }
          }
        }
        if (!chosen) return;
        if (speakerMode === "together") {
          const members = together ?? (who ? [who] : []);
          together = members.includes(chosen) ? members.filter(handle => handle !== chosen) : [...members, chosen];
          who = together[0] ?? "";
          authoredLead = null; render();
        } else {
          who = chosen; together = null; speakerMode = "single";
          authoredLead = null; selectPage("line");
        }
      };
      return el("div", { class: "mmc-dialogue-speaker-card", role: "listitem" }, [
        el("button", { class: "mmc-dialogue-speaker-picture", type: "button", onclick: choose,
          "aria-label": `${t("Choose a speaker")}: @${row.handle}`,
          disabled: !cast && !editor.castPiece && !box.hooks.castVoice }, [
          image ? el("img", { src: viewUrl(image.filename, { preview: true }), alt: "", loading: "lazy" }) : icon("face", 48),
        ]),
        el("div", { class: "mmc-dialogue-speaker-caption" }, [el("strong", { text: `@${row.handle}` }),
          el("span", { text: cast ? row.description || t("In Cast") : row.description || t("Project image reference") })]),
        button(speakerMode === "together" ? selected ? "Remove speaker" : cast || linked ? "Add speaker" : "Use as a person speaker"
          : cast ? "Choose" : "Use as a person speaker", choose, { "data-dialogue-speaker": row.handle,
          "aria-pressed": String(Boolean(selected)),
          disabled: !cast && !editor.castPiece && !box.hooks.castVoice }),
      ]);
    });
    const sourceControl = selection("Speaker source", [["cast", "Cast"], ["references", "Project references"]], source,
      (value) => { source = value; render(); });
    sourceControl.lastElementChild.append(button(soundOnly ? "Sounds" : "Dialogue", () => selectPage("line"), {
      class: "mmc-pill mmc-dialogue-speaker-back", text: `← ${t(soundOnly ? "Sounds" : "Dialogue")}`,
    }));
    return [
      selection("Speaker mode", [["single", "One speaker"], ["together", "Speak or sing together"],
        ...(!soundOnly ? [["narrator", "Narration · Beta"]] : [])], speakerMode,
        value => {
          speakerMode = value;
          if (value === "together") together = together ?? (who ? [who] : []);
          else { who = together?.[0] ?? who; together = null; }
          authoredLead = null;
          if (value === "narrator") selectPage("line"); else render();
        }),
      sourceControl,
      note(source === "cast" ? "Choose the person who makes the sound. A speaker number is not a Subject number."
        : "Use this only for an image containing the intended person. This explicitly adds that person to Cast; scene and style images are not speakers."),
      el("div", { class: "mmc-dialogue-speakers", role: "list", tabindex: "0", "aria-label": t("Choose a speaker") },
        cards.length ? cards : [note("No matching speakers or image references here yet.")]),
      ...(speakerMode === "together" ? [
        note("Select at least two people. They share the same words or lyrics; separate lines are used for different parts."),
        button("Use selected speakers", () => selectPage("line"), { disabled: (together?.length ?? 0) < 2 }),
      ] : []),
    ];
  }

  const matchesPreset = (entry, query) => `${t(entry.label)} ${entry.label} ${entry.id}`
    .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  function revealPreset(kind, entries, selected) {
    const entry = entries.find(preset => preset.id === selected);
    if (!entry) return;
    const state = palettes[kind];
    state.group = entry.group ?? "basic";
    if (!matchesPreset(entry, state.query)) state.query = "";
  }

  function presetPalette(kind, groups, entries, chosen, change) {
    const state = palettes[kind];
    const picker = el("section", { class: "mmc-dialogue-preset-picker", "data-speech-picker": kind });
    const search = el("input", { type: "search", "data-speech-search": kind,
      "aria-label": t(kind === "delivery" ? "Search deliveries" : "Search nonverbal sounds"),
      placeholder: t(kind === "delivery" ? "Search deliveries" : "Search nonverbal sounds"),
      oninput: (event) => { state.query = event.target.value; paint(); } });
    search.value = state.query;
    const categories = el("div", { class: "mmc-dialogue-choices mmc-dialogue-preset-categories",
      role: "group", "aria-label": t("Preset category") });
    const choices = el("div", { class: "mmc-dialogue-choices mmc-dialogue-preset-items",
      role: "group", "aria-label": t(kind === "delivery" ? "Delivery" : "Nonverbal sound") });
    const caption = el("div", { class: "mmc-dialogue-preset-caption", role: "status", "aria-live": "polite" });
    function paint() {
      const matches = state.query.trim() ? entries.filter(entry => matchesPreset(entry, state.query)) : entries;
      const available = groups.filter(group => matches.some(entry => (entry.group ?? "basic") === group.id));
      if (!available.some(group => group.id === state.group)) {
        const selected = matches.find(entry => entry.id === chosen);
        state.group = available.find(group => group.id === (selected?.group ?? "basic"))?.id ?? available[0]?.id ?? null;
      }
      categories.replaceChildren(...available.map(group => button(group.label, () => { state.group = group.id; paint(); }, {
        "data-speech-category": group.id, "aria-pressed": String(state.group === group.id),
      })));
      const visible = matches.filter(entry => (entry.group ?? "basic") === state.group);
      choices.replaceChildren(...visible.map(entry => button(entry.label, () => change(entry.id), {
        "data-speech-preset": entry.id, "aria-pressed": String(chosen === entry.id),
      })));
      caption.textContent = visible.length ? t("{shown} presets in this category · {total} total", { shown: visible.length, total: entries.length })
        : t("No matching presets.");
    }
    picker.append(search, categories, choices, caption); paint();
    return picker;
  }

  function voicePage() {
    const voice = personalPromptField(config.voice, value => {
      config.voice = value; authoredLead = null; repaintPreview();
    }, { plainValue: true, singleLine: true, limit: 240, ariaLabel: t("Voice and emotion"),
      placeholder: t("e.g. in a calm, low voice") });
    return [
      presetPalette("delivery", DELIVERY_GROUPS.map(([id, label]) => ({ id, label })), DELIVERY, config.delivery,
        (value) => { config.delivery = value; authoredLead = null; render(); }),
      selection("Speaking speed", [["slow", "Slow speaking pace"], ["normal", "Normal speaking pace"], ["fast", "Fast speaking pace"]], config.speed,
        value => { config.speed = value; authoredLead = null; render(); }),
      el("div", { class: "mmc-dialogue-control" }, [t("Voice and emotion"), personalPromptControl(voice)]),
      note("Voice and emotion are ordinary prompt text outside the dialogue tags. You can type your own description."),
    ];
  }

  function advancedEffectsPage() {
    const field = wordsField("Dialogue text with inline instructions");
    const editorField = el("div", { class: "mmc-dialogue-control" }, [t("Dialogue text with inline instructions"), personalPromptControl(field)]);
    const updateWords = (value, selection = null) => {
      words = value; field.value = words;
      if (selection) { wordsCursor = selection.start; wordsSelectionEnd = selection.end; }
      repaintPreview();
    };
    const effect = id => {
      const inserted = insertSpeechEffect(words, wordsCursor, wordsSelectionEnd, id);
      if (!inserted) { status.textContent = t("Select spoken words before applying emphasis."); return; }
      status.textContent = ""; updateWords(inserted.text, inserted);
      field.promptBox.placeCaret(inserted.start);
      const selection = window.getSelection();
      const anchor = selection?.anchorNode, offset = selection?.anchorOffset;
      field.promptBox.placeCaret(inserted.end);
      if (anchor && selection.focusNode) selection.setBaseAndExtent(anchor, offset, selection.focusNode, selection.focusOffset);
    };
    const subpages = selection("Advanced section", [["inline", "Inline effects"], ["boundaries", "Cuts and ending"]], advancedPage,
      value => { advancedPage = value; render(); });
    if (advancedPage === "inline") return [subpages,
      el("div", { class: "mmc-dialogue-effects-heading" }, [
        el("strong", { text: t("Effects inside this dialogue") }),
        el("span", { class: "mmc-dialogue-experimental", text: t("Experimental") }),
      ]), editorField,
      el("div", { class: "mmc-dialogue-effect-tools" }, [
        button("Emphasize selection", () => effect("emphasis"), { "data-speech-effect": "emphasis",
          onpointerdown: event => event.preventDefault(), title: "<i>…</i>" }),
        ...INLINE_SPEECH_EFFECTS.map(entry => button(entry.label, () => effect(entry.id), {
          "data-speech-effect": entry.id, onpointerdown: event => event.preventDefault(), title: entry.token,
        })),
      ]),
      note("Select words for <i> emphasis. Other effects insert their literal instruction at the cursor without replacing spoken words."),
      note("These are experimental in-dialogue cues. Timing, loudness and voice behavior are not guaranteed. You can edit their exact text here."),
      note("Independent nonverbal sounds are created with the separate Nonverbal sounds button outside this dialogue."),
    ];
    let context = null;
    try { context = box.hooks.getSpeechCutContext?.({ box, owner, range: editing, detail }); } catch { /* unavailable */ }
    const canLink = !lockedSpeaker && detail && context?.sameGeneration === true
      && typeof box.hooks.applySpeechCutLink === "function";
    const pair = direction => {
      const neighbor = context?.[direction];
      if (!canLink || !neighbor?.raw) return;
      try {
        const before = { boundaries: speechBoundaries(words), continuityVoice: config.voice.includes(CONTINUITY_VOICE) };
        const verified = { ...context, sameGeneration: true, consecutiveShots: true };
        const current = line();
        const linked = direction === "next" ? linkSpeechAcrossCut(current, neighbor.raw, verified)
          : linkSpeechAcrossCut(neighbor.raw, current, verified);
        const currentRaw = direction === "next" ? linked.left : linked.right;
        const span = parseDialogue(currentRaw).find(part => part.complete);
        const parsed = span && parseSpeech(currentRaw, span);
        if (!parsed) return;
        words = parsed.words;
        Object.assign(config, parsedVoiceDescription(parsed)); authoredLead = parsed.lead;
        pendingCutLink = { direction, context: verified, neighbor, before };
        status.textContent = t("Both existing dialogue chips will be updated when you apply. Their shot structure stays in place.");
        render();
      } catch (error) { status.textContent = t(error.message); }
    };
    const boundary = speechBoundaries(words);
    const cancelPair = () => {
      const side = pendingCutLink.direction === "next" ? "ends" : "starts";
      if (!pendingCutLink.before.boundaries[side]) words = setSpeechBoundary(words, side, false);
      if (!pendingCutLink.before.continuityVoice) {
        const removePrefix = text => text === CONTINUITY_VOICE ? ""
          : text?.startsWith(CONTINUITY_VOICE + ", ") ? text.slice(CONTINUITY_VOICE.length + 2) : text;
        config.voice = removePrefix(config.voice); authoredLead = removePrefix(authoredLead);
      }
      pendingCutLink = null; status.textContent = ""; render();
    };
    const toggle = (side, enabled) => {
      words = setSpeechBoundary(words, side, enabled);
      if (enabled && !lockedSpeaker && !config.voice.includes(CONTINUITY_VOICE)) {
        config.voice = [CONTINUITY_VOICE, config.voice.trim()].filter(Boolean).join(", "); authoredLead = null;
      }
      // Removing a paired marker deliberately cancels the two-card transaction.
      if (!enabled) pendingCutLink = null;
      render();
    };
    return [subpages, editorField,
      selection("Video ending", [["normal", "Finish normally"], ["cutoff", "Cut off at video end"]], speechEnding(words),
        value => { words = setSpeechEnding(words, value); if (value === "cutoff") pendingCutLink = null; render(); }),
      note("The guide writes <cutoff>. H3 generation converts it to the native <|cutoff|> token; your editable text keeps the guide spelling."),
      el("div", { class: "mmc-dialogue-two" }, [
        selection("Start of this line", [[false, "New line"], [true, "Continues from previous shot"]], boundary.starts,
          value => toggle("starts", value)),
        selection("End of this line", [[false, "Ends in this shot"], [true, "Continues into next shot"]], boundary.ends,
          value => toggle("ends", value)),
      ]),
      el("div", { class: "mmc-dialogue-cut-links" }, [
        button("Link previous shot dialogue", () => pair("previous"), { "data-speech-link": "previous",
          disabled: !canLink || !context?.previous?.raw, title: context?.previous?.label ?? "" }),
        button("Link next shot dialogue", () => pair("next"), { "data-speech-link": "next",
          disabled: !canLink || !context?.next?.raw || speechEnding(words) === "cutoff", title: context?.next?.label ?? "" }),
      ]),
      note("Use matching <scenetrans> markers on the two existing dialogue pieces around a cut in one generation. Separate generations do not share a continuous voice track."),
      ...(pendingCutLink ? [button("Cancel linked update", cancelPair)]
        : !canLink ? [note("Automatic pairing is available when editing existing dialogue beside another shot in the same generation. Manual markers affect only this dialogue.")] : []),
    ];
  }

  const cuesPerPage = () => window.innerHeight < 720 ? 1 : 3;
  function editCue(index) {
    cueIndex = index >= 0 && index < config.cues.length ? index : -1;
    cueDraft = cueIndex >= 0 ? { ...config.cues[cueIndex] } : emptyCue();
    if (cueIndex >= 0) cuePage = Math.floor(cueIndex / cuesPerPage());
    if (soundOnly && cueDraft.sound) revealPreset("sound", SOUNDS, cueDraft.sound);
  }
  function updateCue(change) {
    soundChoicesChanged = true;
    const newCursor = change.placement === "cursor";
    cueDraft = { ...cueDraft, ...change };
    if (newCursor || (cueIndex < 0 && cueDraft.placement === "cursor")) cueDraft.at = wordsCursor;
    if (cueDraft.sound || cueDraft.text.trim()) {
      if (cueIndex < 0) {
        cueIndex = config.cues.length;
        config.cues.push({ ...cueDraft });
        cuePage = Math.floor(cueIndex / cuesPerPage());
      } else config.cues[cueIndex] = { ...cueDraft };
    } else if (cueIndex >= 0) {
      config.cues.splice(cueIndex, 1); cueIndex = -1;
    }
    // In particular, do not replace the custom input on every keystroke.
    repaintSoundChoices?.(); repaintPreview();
  }

  function soundsPage(speaker, location) {
    const clearSounds = button("None", () => {
      soundChoicesChanged = true; config.cues = []; editCue(-1); cuePage = 0; render();
    }, { "data-speech-clear": "", "aria-pressed": String(!config.cues.length) });
    const choose = presetPalette("sound", SOUND_GROUPS, SOUNDS, cueDraft.sound,
      sound => { updateCue({ sound, text: "" }); render(); });
    const custom = personalPromptField(cueDraft.text, text => updateCue({ text }),
      { plainValue: true, singleLine: true, limit: 240, ariaLabel: t("Custom sound instruction"),
        placeholder: t("Or describe a sound, e.g. clears their throat quietly") });
    const list = el("div", { class: "mmc-dialogue-cues" }), pages = el("div");
    const addAnother = button("Add another sound", () => { editCue(-1); render(); }, { disabled: cueIndex < 0 });
    repaintSoundChoices = () => {
      addAnother.disabled = cueIndex < 0;
      const perPage = cuesPerPage(), total = Math.max(1, Math.ceil(config.cues.length / perPage));
      cuePage = Math.min(cuePage, total - 1);
      list.replaceChildren(...config.cues.slice(cuePage * perPage, cuePage * perPage + perPage).map((cue, offset) => {
        const index = cuePage * perPage + offset;
        const sound = SOUNDS.find((entry) => entry.id === cue.sound);
        const swap = (next) => {
          soundChoicesChanged = true;
          [config.cues[index], config.cues[next]] = [config.cues[next], config.cues[index]];
          if (cueIndex === index) cueIndex = next; else if (cueIndex === next) cueIndex = index;
          cuePage = Math.floor(next / cuesPerPage()); render();
        };
        return el("div", { class: "mmc-dialogue-cue" }, [
          button((cue.text || t(sound?.label || "Sound")) + (soundOnly ? "" : ` · ${t({ before: "Before the line", cursor: "Cursor in the line", after: "After the line" }[cue.placement])}`),
            () => { editCue(index); render(); }, { class: "mmc-pill mmc-dialogue-cue-name",
              "data-dialogue-cue-index": index, "aria-pressed": String(index === cueIndex) }),
          button("Move earlier", () => swap(index - 1), { text: "↑", disabled: index === 0, "aria-label": t("Move earlier") }),
          button("Move later", () => swap(index + 1), { text: "↓", disabled: index === config.cues.length - 1, "aria-label": t("Move later") }),
          button("Remove sound", () => {
            soundChoicesChanged = true;
            config.cues.splice(index, 1);
            if (cueIndex === index) editCue(-1); else if (cueIndex > index) cueIndex -= 1;
            render();
          }, { text: "✕", "aria-label": t("Remove sound") }),
        ]);
      }));
      pages.replaceChildren(...(total > 1 ? [pager(cuePage, total, (value) => { cuePage = value; render(); })] : []));
    };
    repaintSoundChoices();
    return [el("div", { class: "mmc-dialogue-sound-layout" }, [
      el("section", { class: "mmc-dialogue-sound-library" }, [
        el("div", { class: "mmc-dialogue-preset-heading" }, [el("span", { text: t("Nonverbal sound") }), clearSounds]),
        choose,
        note("Choose a sound or type your own description. None clears this sound selection. Dialogue and delivery are managed separately."),
      ]),
      el("section", { class: "mmc-dialogue-sound-options" }, [
        speaker,
        el("div", { class: "mmc-dialogue-control" }, [t("Custom sound instruction"), personalPromptControl(custom)]),
        selection("Sound intensity", [[0, "Soft"], [1, "Normal"], [2, "Strong"]], cueDraft.intensity,
          (value) => { updateCue({ intensity: value }); render(); }),
        el("div", { class: "mmc-dialogue-cue-tools" }, [addAnother]), list, pages, location,
        note("Sound actions are written as ordinary descriptions outside <d>. Strength changes the description, not a guaranteed audio volume."),
      ]),
    ])];
  }

  function pager(at, total, change) {
    return el("div", { class: "mmc-dialogue-pager" }, [button("Previous", () => change(at - 1), { disabled: at <= 0 }),
      el("span", { text: `${at + 1} / ${total}` }), button("Next", () => change(at + 1), { disabled: at >= total - 1 })]);
  }

  function recipePageContent() {
    const matching = saved.filter((row) => !favoriteOnly || row.favorite)
      .sort((a, b) => Number(b.favorite) - Number(a.favorite));
    const count = Math.max(1, Math.ceil(matching.length / 4));
    recipePage = Math.min(recipePage, count - 1);
    const name = el("input", { type: "text", maxLength: 60, placeholder: t("Combination name"), "aria-label": t("Combination name") });
    const persist = () => {
      if (!writeStore(STORE, saved)) status.textContent = t("Browser storage is unavailable. Choices remain available in this dialog only.");
    };
    const include = el("input", { type: "checkbox", "aria-label": t("Include these spoken words"), onchange: (event) => { saveWords = event.target.checked; } });
    include.checked = saveWords;
    return [note(soundOnly ? "Save sound choices without saving a speaker or reference file. Existing dialogue recipe settings are preserved."
      : "Save language, delivery, speaking speed and voice types. A speaker or reference audio is never saved in this combination."),
      ...(!soundOnly ? [el("label", { class: "mmc-dialogue-save-words" }, [include, t("Include these spoken words")])] : []),
      el("div", { class: "mmc-dialogue-save" }, [name, button("Save combination", () => {
        if (!name.value.trim()) { status.textContent = t("Enter a combination name."); return; }
        const recipe = dialogueRecipe(config);
        if (!saveWords) for (const cue of recipe.cues) if (cue.placement === "cursor") cue.at = 0;
        saved = [{ name: name.value.trim(), favorite: false, ...recipe,
          ...(saveWords ? { saveWords: true, words } : {}) }, ...saved.filter((row) => row.name !== name.value.trim())];
        persist(); recipePage = 0; render();
      })]),
      button("Favorites only", () => { favoriteOnly = !favoriteOnly; recipePage = 0; render(); }, { "aria-pressed": String(favoriteOnly) }),
      el("div", { class: "mmc-dialogue-recipes" }, matching.slice(recipePage * 4, recipePage * 4 + 4).map((row) =>
        el("div", { class: "mmc-dialogue-recipe" }, [button(row.name, () => {
          config = dialogueRecipe(row); if (row.saveWords) words = row.words;
          else for (const cue of config.cues) if (cue.placement === "cursor") cue.at = wordsCursor;
          soundChoicesChanged = true; editCue(0);
          if (!soundOnly) revealPreset("delivery", DELIVERY, config.delivery);
          authoredLead = null; selectPage("line");
        }, { text: row.name, class: "mmc-pill mmc-dialogue-recipe-name" }),
        button("Favorite", () => { row.favorite = !row.favorite; persist(); render(); }, { text: row.favorite ? "★" : "☆", "aria-pressed": String(row.favorite), "aria-label": t("Favorite") }),
        button("Delete", () => { saved = saved.filter((item) => item !== row); persist(); render(); }, { text: "✕", "aria-label": `${t("Delete")} ${row.name}` })]))),
      ...(!matching.length ? [note("No saved combinations yet.")] : []), pager(recipePage, count, (value) => { recipePage = value; render(); }),
    ];
  }

  function helpPage() {
    if (soundOnly) return [
      el("strong", { text: t("Nonverbal sounds") }),
      el("code", { class: "mmc-dialogue-example", text: "@subject (S1) sighs softly." }),
      note("Choose a sound or type your own description. None clears this sound selection. Dialogue and delivery are managed separately."),
      note("Sound actions are written as ordinary descriptions outside <d>. Strength changes the description, not a guaranteed audio volume."),
      note("@subject identifies a person. S1 identifies a vocal source. The node stores the person handle and assigns the number when compiling."),
    ];
    return [
      el("strong", { text: t("Dialogue syntax") }),
      // A readable protocol example, not the node's stable storage token.
      el("code", { class: "mmc-dialogue-example", text: sayLine({ who: ["subject"],
        language: "Korean", delivery: "says" }, "안녕하세요.").replace("(S@subject)", "@subject (S1)") }),
      note("<d> and </d> enclose the words to speak. [Korean] sets the spoken language, not nationality."),
      note("@subject identifies a person. S1 identifies a vocal source. The node stores the person handle and assigns the number when compiling."),
      note("Describe voice, emotion and audible actions outside <d>. Sound-only lines do not need dialogue tags."),
      note("Experimental inline tags are community experiments, not guaranteed model controls. Natural descriptions are the default."),
      el("div", { class: "mmc-dialogue-links" }, [
        el("a", { href: "https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/docs/VIDEO_PROMPT_WRITING_GUIDE_base_en.md#44-speakers-dialogue-and-singing", target: "_blank", rel: "noopener noreferrer", text: t("Official speech guide") }),
        el("a", { href: "https://www.reddit.com/r/StableDiffusion/comments/1vosqqw/psa_try_experimenting_with_tags_in_minimax_h3/", target: "_blank", rel: "noopener noreferrer", text: t("Community sound-tag experiment") }),
      ]),
    ];
  }

  function render() {
    repaintSoundChoices = null;
    dialog.dataset.page = page;
    const pages = [["line", soundOnly ? "Sounds" : "Dialogue"], ...(!lockedSpeaker || soundOnly
      ? [...(!soundOnly ? [["voice", "Delivery"]] : []), ["recipes", "Saved combinations"]] : []),
      ...(!soundOnly ? [["advanced", "Advanced effects"]] : []), ["preview", "Preview"], ["help", "Help"]];
    tabs.replaceChildren(...pages.map(([id, name]) => button(name,
      () => selectPage(id), { role: "tab", "aria-selected": String(page === id || (page === "speaker" && id === "line")), "data-dialogue-page": id })));
    panel.replaceChildren(...(page === "line" ? linePage() : page === "speaker" ? speakerPage()
      : page === "voice" && !soundOnly ? voicePage() : page === "advanced" && !soundOnly ? advancedEffectsPage()
      : page === "recipes" ? recipePageContent() : page === "help" ? helpPage() : []));
    if (page === "preview") panel.append(preview);
    else if (preview.parentElement !== panel.parentElement) panel.parentElement.append(preview);
    repaintPreview();
  }
  const unmount = mountOverlay(overlay, close);
  render();
  closeButton.focus();
  return close;
}

export function openPromptDialogue(anchor, box, detail) {
  return openDialogueComposer(anchor, null, { ...detail, box });
}

export function openNonverbalComposer(anchor, editor = null, detail = null) {
  return openDialogueComposer(anchor, editor, detail, { soundOnly: true });
}

setDialogueEditor((detail) => openPromptDialogue(detail.box.root, detail.box, detail));
setNonverbalEditor((detail) => openNonverbalComposer(detail.box.root, null, detail));
