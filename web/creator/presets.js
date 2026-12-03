// A preset is a setup you can put back: what was captured, where it is kept, and
// what happens when it is applied.
//
// **A preset is a blob and a row.** `steps`, `cfg`, `sampler_name`, `scheduler`,
// the two flow shifts and the accelerators were stock ComfyUI widgets when this
// was written, so a preset that stored only `creator_data` would have dropped
// the turbo schedule, the step count and the block cache — most of what anyone
// tunes. The row lives in the blob now (see `sampling.py`), which makes the pair
// redundant on paper and load-bearing in practice: presets already in the
// library were captured off widgets, so both halves are still read and applied.
//
// The seed is the one field still genuinely on a widget, and the one this never
// captures anyway — a preset is a setup, not a take.
//
// **Cut into sections, because "everything" is the right default and the wrong
// only option.** A preset that always replaces the whole node stops being used
// the moment you have a prompt worth keeping — you want *that look* on *this
// shot*. So a preset stores whatever was captured and applies per section, and
// the sections are not arbitrary: each is a set of fields the node already treats
// as one thing.
//
// **Nothing here is read at execute time.** `settings.py` opens by explaining
// when a server route is required — the save node reads settings while a queued
// prompt runs, and an execution has no request behind it and so no ComfyUI user.
// A preset's whole life is over before the queue button is pressed, so that
// condition does not hold and this goes through the userdata API, exactly as the
// picker's favorites do. There is no Python half of this feature.

import { userData } from "./userdata.js";
import { t } from "./i18n.js";
import { normalizeSpeechRangeMap, normalizeSpeechRangeRecord, transformSpeechRangeMap,
  sliceSpeechRanges, rebaseSpeechRanges, spliceSpeechRanges } from "./speech-ranges.js";
import * as S from "./state.js";
import { rulesFor } from "./canvas.js";
import { normalizeTranslations } from "./translation-state.js";
import { parseDialogue } from "./dialogue.js";
import { outputReference } from "./output-path.js";
import { rewriteCardGlobalLayers } from "./card-global-result-state.js";

// ---- storage ----------------------------------------------------------------
//
// Two levels, because a library has to draw before it has read everything. The
// index holds one row per preset — everything a card draws, a few hundred bytes
// — and the body holds the sections, fetched when a card is opened or applied.
//
// One file for both would mean rewriting a 24-shot timeline's worth of JSON every
// time somebody stars something, and re-downloading every preset in the library
// to draw one row of cards. The split is the picker's own lazy-grid reasoning at
// a smaller scale.
//
// Flat filenames rather than a `presets/` subfolder: the userdata API takes a
// path, but a flat prefix needs nothing from it that the picker's single file has
// not already proven works.

const INDEX_FILE = "continuity.presets.json";
const BODY_FILE = (id) => `continuity.preset.${id}.json`;
// The mirror, for a frontend whose userdata API is unavailable. Same deal the
// picker's prefs have: losing a write is recoverable in a way a blocked click is
// not.
const INDEX_KEY = "continuity-presets";
const BODY_KEY = (id) => `continuity-preset-${id}`;

// All four under the pack's old name, read as a fallback and never written.
// This is the one that mattered enough to make the rename a migration
// rather than a delete: a preset is work — a 24-shot strip somebody arranged by
// hand — and it lives in userdata rather than in the workflow, so nothing else
// would carry it across a rename. Delete these one release after it ships.
const LEGACY_INDEX_FILE = "minimax_creator.presets.json";
const LEGACY_BODY_FILE = (id) => `minimax_creator.preset.${id}.json`;
const LEGACY_INDEX_KEY = "mmc-presets";
const LEGACY_BODY_KEY = (id) => `mmc-preset-${id}`;

export const PRESET_VERSION = 1;

let indexCache = null;
let indexRevision = 0;

// One shelf has one index, even when several rooms/cards save at once.
// Keep the read/modify/write together; a failed write must not block the next.
let indexWriting = Promise.resolve();
function changeIndex(operation) {
  const pending = indexWriting.then(operation, operation);
  indexWriting = pending.catch(() => {});
  return pending;
}

/** An id that cannot collide with a builtin's and does not need a counter kept
 *  anywhere. Time-ordered so a directory listing reads chronologically. */
function newId() {
  return `p${Date.now().toString(36)}${Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0")}`;
}

async function readUserData(file, key, legacyFile = null, legacyKey = null) {
  let available = true;
  // A file that never had an old name passes none, and none is skipped.
  for (const name of [file, legacyFile].filter(Boolean)) {
    try {
      const response = await userData.getUserData(name);
      if (response.status === 200) return await response.json();
      // 404 is a library nobody has written to yet, which is not an error —
      // and the cue to look under the old name before giving up.
      if (response.status !== 404) { available = false; break; }
    } catch {
      // No userdata API on this frontend, or it is offline.
      available = false;
      break;
    }
  }
  if (available) return null;
  for (const stored of [key, legacyKey].filter(Boolean)) {
    try {
      const found = JSON.parse(localStorage.getItem(stored) ?? "null");
      if (found) return found;
    } catch { /* denied or unparseable; try the other */ }
  }
  return null;
}

async function writeUserData(file, key, value) {
  const body = JSON.stringify(value);
  try { localStorage.setItem(key, body); } catch { /* quota; userdata still tries */ }
  try {
    const response = await userData.storeUserData(file, value, { stringify: true });
    if (response && response.status >= 400) {
      throw new Error(t("the server refused it ({status})", { status: response.status }));
    }
  } catch (error) {
    // Reported rather than swallowed: a preset that looked saved and was not is
    // work the user believes they still have. The localStorage copy above is why
    // this is a warning and not a loss.
    throw new Error(t("Could not store the preset — {error}", { error: error.message ?? error }));
  }
}

async function deleteUserData(file, key) {
  try { localStorage.removeItem(key); } catch { /* nothing to remove */ }
  try { await userData.deleteUserData?.(file); } catch { /* already gone, or no API */ }
}

/** Every stored row, newest first. Cached — the library re-reads on open through
 *  `listPresets({force: true})`, and everything that writes updates the cache. */
export async function listPresets({ force = false } = {}) {
  if (indexCache && !force) return indexCache;
  const revision = indexRevision;
  const raw = await readUserData(INDEX_FILE, INDEX_KEY, LEGACY_INDEX_FILE, LEGACY_INDEX_KEY);
  const rows = (Array.isArray(raw?.presets) ? raw.presets : [])
    .filter((row) => row && typeof row.id === "string")
    .sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  // A list opened before/during a save must not replace its newer cache.
  if (revision === indexRevision) indexCache = rows;
  return rows;
}

async function writeIndex(rows) {
  const next = rows.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  // Reject unserializable patches before they can poison the shared cache.
  JSON.stringify(next);
  indexRevision += 1;
  indexCache = next;
  try {
    await writeUserData(INDEX_FILE, INDEX_KEY, { version: PRESET_VERSION, presets: next });
  } finally {
    indexRevision += 1;
    indexCache = next;
  }
}

/** The sections of one preset. Builtins carry theirs inline and never hit
 *  storage. Returns null when the body is gone — a row whose body cannot be read
 *  can still be renamed and deleted, which is the only useful thing left to do
 *  with it. */
export async function loadBody(row) {
  if (row.builtin) return row.data ?? null;
  const stored = await readUserData(BODY_FILE(row.id), BODY_KEY(row.id),
                                   LEGACY_BODY_FILE(row.id), LEGACY_BODY_KEY(row.id));
  return stored?.data ?? null;
}

/**
 * A cast member out of a RefMod, filed in the roster: named after the file,
 * in its header's words, with the file as their looks. -> `{row, body}`.
 *
 * A RefMod *is* a character — that is what the file is for — so importing
 * one makes the member wherever the file arrives: the library's Import, the
 * picker's RefMod tab. A mod that is already somebody's looks makes nobody
 * twice; their row comes back instead. `rows` is the roster where the caller
 * has it in hand, else it is listed.
 */
export async function memberFromMod(mod, rows = null) {
  const roster = (rows ?? await listPresets()).filter((row) => row.scope === "cast");
  const already = roster.find((row) => (row.facts?.mods ?? []).includes(mod.path));
  if (already) return { row: already, body: await loadBody(already) };
  const taken = new Set(roster.map((row) => row.name));
  const base = modHandle(mod.name);
  let handle = base;
  for (let n = 2; taken.has(handle); n += 1) handle = `${base}_${n}`;
  // A bundle of several arrives split (`routes/refmod.upload_refmod`), its
  // members under `parts`: one character, so one member built of all of them.
  const parts = Array.isArray(mod.parts) && mod.parts.length ? mod.parts : [mod];
  const body = { cast: {
    handle, takes: "person", description: mod.description ?? "",
    files: parts.map((part) => ({ slot: "from", filename: part.path, kind: part.kind === "video" ? "video" : "image" })),
    features: S.seedFeatures("person"), seeded: true,
  } };
  const row = await savePreset({ name: handle, scope: "cast", data: body });
  return { row, body };
}

/** A mod's name as a handle somebody can write after an `@`: lower case,
 *  underscores, and `subject` where nothing usable is left. */
export function modHandle(name) {
  const handle = String(name ?? "").toLowerCase().replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "").slice(0, 32);
  return S.SUBJECT_HANDLE_RE.test(handle) ? handle : "subject";
}

/** Store a captured preset and hand back its index row.
 *
 *  The card fields are derived here rather than passed in, so every call site
 *  files the same row and there is one description of what a card needs. */
export function savePreset(options) {
  return changeIndex(() => savePresetNow(options));
}

async function savePresetNow({ name, scope, note = "", folder = "", data, cover = null, loraFamily = null }) {
  const now = Date.now();
  const sections = Object.keys(data);
  const stackFamily = sections.length === 1 && sections[0] === "loras" && typeof loraFamily === "string"
    ? loraFamily : "";
  const row = {
    id: newId(),
    name: name.trim() || t("Untitled preset"),
    scope,
    note,
    folder,
    starred: false,
    created: now,
    updated: now,
    version: PRESET_VERSION,
    sections,
    ...(stackFamily ? { loraFamily: stackFamily } : {}),
    cover,
    ...describe(data, scope, { cover }),
  };
  await writeUserData(BODY_FILE(row.id), BODY_KEY(row.id), { version: PRESET_VERSION, id: row.id, data });
  await writeIndex([row, ...(await listPresets())]);
  return row;
}

/** Rename, star, re-shelve, re-cover. Index-only — none of it touches a body. */
export function updatePreset(id, patch) {
  return changeIndex(() => updatePresetNow(id, patch));
}

async function updatePresetNow(id, patch) {
  const rows = await listPresets();
  const next = rows.map((row) => (row.id === id
    ? { ...row, ...patch, updated: patch.updated ?? Date.now() }
    : row));
  await writeIndex(next);
  return next.find((row) => row.id === id);
}

export function deletePreset(id) {
  return changeIndex(() => deletePresetNow(id));
}

async function deletePresetNow(id) {
  const rows = await listPresets();
  await writeIndex(rows.filter((row) => row.id !== id));
  await deleteUserData(BODY_FILE(id), BODY_KEY(id));
}

/**
 * Throw away every stored preset of one scope, or all of them with no scope.
 *
 * The bodies go one at a time and the index is written once at the end, which
 * is the order that survives being interrupted: a body with no row is invisible
 * and harmless, where a row with no body is a card that opens onto nothing.
 *
 * Builtins are not touched and cannot be — they are shipped, not stored, and
 * carry their sections inline (see `loadBody`). What comes back is how many
 * rows went.
 */
export function deletePresets(scope = null) {
  return changeIndex(() => deletePresetsNow(scope));
}

async function deletePresetsNow(scope = null) {
  const rows = await listPresets({ force: true });
  const going = rows.filter((row) => !row.builtin && (!scope || row.scope === scope));
  // The stars on the catalogue go with the styles: they are what the Style
  // tab holds, and `presetCounts` reported them under it.
  const stars = !scope || scope === "style" ? await clearStyleStars() : 0;
  if (!going.length) return stars;
  for (const row of going) await deleteUserData(BODY_FILE(row.id), BODY_KEY(row.id));
  await writeIndex(rows.filter((row) => !going.includes(row)));
  return going.length + stars;
}

/** How many stored rows each scope holds, keyed by scope. Builtins are left
 *  out: they are not somebody's work and nothing can remove them. The stars on
 *  the catalogue are counted with the styles — they are the one record the
 *  Style tab keeps, and `deletePresets("style")` is what clears them. */
export async function presetCounts() {
  const counts = Object.fromEntries(SCOPES.map((scope) => [scope, 0]));
  for (const row of await listPresets({ force: true })) {
    if (!row.builtin && counts[row.scope] !== undefined) counts[row.scope] += 1;
  }
  counts.style += (await starredStyles()).size;
  return counts;
}

// ---- stars on the catalogue -------------------------------------------------
//
// A shipped style is the same row for everybody and has nowhere on it to keep a
// star, which is why the Style tab had none (#23). The star lives beside the
// catalogue instead: one small file of ids, per ComfyUI user like the index,
// read once and merged onto the rows as they are drawn. Its own file rather
// than a field in the index, because the index is rows and a starred catalogue
// entry is not a row — there is no body behind it and nothing to rename.

const STARS_FILE = "continuity.stars.json";
const STARS_KEY = "continuity-stars";
let starsCache = null;

/** The ids of the catalogue styles that are starred. Cached like the index. */
export async function starredStyles() {
  if (starsCache) return starsCache;
  const raw = await readUserData(STARS_FILE, STARS_KEY);
  starsCache = new Set(Array.isArray(raw?.styles)
    ? raw.styles.filter((id) => typeof id === "string") : []);
  return starsCache;
}

/** Star or unstar one catalogue style. Returns the set as it now stands. */
export async function setStyleStar(id, on) {
  const stars = new Set(await starredStyles());
  if (on) stars.add(id); else stars.delete(id);
  await writeUserData(STARS_FILE, STARS_KEY, { version: PRESET_VERSION, styles: [...stars] });
  starsCache = stars;
  return stars;
}

async function clearStyleStars() {
  const had = (await starredStyles()).size;
  starsCache = new Set();
  await deleteUserData(STARS_FILE, STARS_KEY);
  return had;
}

/** Re-store a body under an existing row — "Save over this preset". */
export function replaceBody(id, options) {
  return changeIndex(() => replaceBodyNow(id, options));
}

async function replaceBodyNow(id, { data, scope, cover }) {
  await writeUserData(BODY_FILE(id), BODY_KEY(id), { version: PRESET_VERSION, id, data });
  return updatePresetNow(id, {
    sections: Object.keys(data),
    ...(cover !== undefined ? { cover } : {}),
    ...describe(data, scope, { cover }),
  });
}

// ---- which sections were left unticked --------------------------------------
//
// The ticks are a habit rather than a fact about one preset: somebody who
// never wants a preset's canvas does not want to say so again on every card.
// So what is remembered is the sections that were switched *off*, for every
// preset and every node alike — a section nobody has touched stays ticked,
// which keeps "everything" the default. localStorage, like the fullscreen
// view: it is a switch thrown while working, not a setting to go and find.

const TICKS_KEY = "continuity-preset-ticks";

/** The section keys last left unticked. */
export function sectionsOff() {
  try {
    const stored = JSON.parse(localStorage.getItem(TICKS_KEY) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((key) => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

/** Remember one section as ticked or not, for the next preset opened. */
export function rememberSection(key, on) {
  const off = sectionsOff();
  if (on) off.delete(key); else off.add(key);
  try {
    if (off.size) localStorage.setItem(TICKS_KEY, JSON.stringify([...off]));
    else localStorage.removeItem(TICKS_KEY);
  } catch { /* private mode; the ticks still hold for this window */ }
}

// ---- the sections -----------------------------------------------------------
//
// Each key is a set of fields that always move together and that the node
// already treats as one thing. `hue` indexes the reference-identity colours in
// styles/base.js — the eye is already trained on them in the prompt box, so a
// chip row becomes scannable for nothing.

export const SECTIONS = [
  {
    key: "look", label: "Look", hue: 0,
    hint: "Aspect, short edge, and the two-pass refine.",
  },
  {
    key: "weights", label: "Weights", hue: 4,
    hint: "Which files load, at what precision, routed to which checkpoint.",
  },
  {
    key: "speed", label: "Speed", hue: 5,
    hint: "The turbo switch and the whole sampler row.",
  },
  {
    key: "prompt", label: "Prompt", hue: 2,
    hint: "The text, the soundscape and the score.",
  },
  {
    key: "loras", label: "LoRAs", hue: 3,
    hint: "The LoRA stack, at its strengths.",
  },
  {
    key: "refs", label: "References", hue: 6,
    hint: "The attached media, by filename.",
  },
  {
    key: "strip", label: "Strip", hue: 1,
    hint: "Every card, its seams, and how they are generated.",
  },
  {
    key: "shot", label: "Timing & seam", hue: 1,
    hint: "How long this card runs, and what happens in front of it.",
  },
  // Somebody, rather than a setting. The one section whose files are named
  // rather than handled: a cast member is kept so they can walk into a piece they
  // were never attached to, and a handle means nothing over there. See
  // `captureSubject`.
  {
    key: "cast", label: "Cast", hue: 6,
    hint: "One cast member, their references, and what they take from them.",
  },
  {
    key: "subjects", label: "Cast roster", hue: 6,
    hint: "The complete cast roster, with each member's files and rules.",
  },
  // The one section no capture produces. A style comes from the shipped atlas
  // rather than off a node, and it is the only section that *edits* the field it
  // lands on instead of replacing it — see `leadWithStyle`. Hue 7 is the one
  // reference-identity colour the other seven sections left free.
  {
    key: "style", label: "Style", hue: 7,
    hint: "Goes in front of the prompt; a style already there is swapped out.",
  },
];

export const SECTION = Object.fromEntries(SECTIONS.map((s) => [s.key, s]));

/** Which sections a scope can hold at all. A shot has no canvas and no weights —
 *  the piece owns both — and only a piece has a strip. */
export const SCOPE_SECTIONS = {
  piece: ["look", "weights", "speed", "prompt", "loras", "refs", "strip", "style", "cast", "subjects"],
  shot: ["prompt", "refs", "loras", "shot", "speed", "style"],
  // A still has a cast the way a shot has one: the same members, over the
  // pictures attached to it. See `applyToPreStage`.
  prestage: ["look", "weights", "speed", "prompt", "loras", "refs", "style", "cast", "subjects"],
  // A style is a source and never a target: you apply one to a node, and there
  // is no node a style could be captured off. It is the one scope whose tab is a
  // catalogue rather than a shelf of your own work.
  style: ["style"],
  // A cast member is a source and a target both — kept from a node's own shelf,
  // applied to any piece. What they cannot be is a *setup*: their tab holds one
  // person per row rather than one node per row, which is why they are a scope of
  // their own and not an eighth section of a piece.
  cast: ["cast"],
};

export const SCOPES = ["piece", "shot", "prestage", "cast", "style"];

/** The scopes that are a video piece, and so have a video family. A pre-stage
 *  has an *arch* instead — its own vocabulary, and the crossing `crossable`
 *  already answers for it below. */
const VIDEO_SCOPES = ["piece", "shot"];
export const SCOPE_LABEL = { piece: "Piece", shot: "Shot", prestage: "Pre-stage",
                             cast: "Cast", style: "Style" };

/**
 * Whether one section of a preset can land on a target of another scope, and why
 * not when it cannot.
 *
 * A section that cannot cross is shown and disabled with the reason on it, never
 * hidden: "this pre-stage runs Krea 2, and these are H3 checkpoints" is
 * information, where a missing row is a bug the user reports.
 *
 * `why` is a translation key and `params` what fills it, so a reason can name
 * the two things it is about without any of it being assembled from fragments
 * a translator cannot reorder.
 */
export function crossable(key, from, to, { arch = null, targetArch = null,
                                           family = null, targetFamily = null } = {}) {
  // A full roster replaces a roster, unlike the one-member library's additive
  // Cast section. Do not implicitly convert its media across node scopes.
  if (key === "subjects" && (from !== to || !["piece", "prestage"].includes(to))) {
    return { ok: false, why: "Not something this node holds." };
  }
  if (!SCOPE_SECTIONS[to]?.includes(key)) {
    if (key === "strip") return { ok: false, why: "Only a piece has a strip." };
    if (key === "shot") return { ok: false, why: "Only a card has a duration and a seam." };
    if (key === "cast") {
      return { ok: false, why: to === "shot"
        ? "A cast belongs to the piece, not to one shot — apply them from the piece's own Presets."
        : "Only a piece has a cast." };
    }
    if (key === "look" && to === "shot") return { ok: false, why: "The piece owns the canvas, not the shot." };
    if (key === "weights" && to === "shot") return { ok: false, why: "The piece owns the weights, not the shot." };
    return { ok: false, why: "Not something this node holds." };
  }
  // Two video families, and the sections that are one family's. This is the
  // crossing `from === to` cannot answer, because it is not about scope: a
  // piece is a piece either way, and what differs is what its row and its
  // weights *mean*. Both families spell `steps` and `sampler_name`, so H3's
  // twenty res_multistep steps land on a transformer distilled to want eight
  // euler ones without a single unknown key to notice; the weights are worse,
  // since the slot ids are the family's and none of one family's is any of the
  // other's. `setFamily` sets both aside per family on a piece for exactly this
  // reason — a preset is the same crossing arriving from outside.
  //
  // A pre-stage has an arch rather than a family — every arch is an image
  // family now that MiniMax's still is MiniMax H3 Image's — so it answers
  // `null`, and the weights rule below is what keeps its files off a piece.
  // (`arch` and `targetArch` are still passed by callers; nothing here needs
  // them since the H3 branch, the one arch that shared a piece's files, went.)
  const sideFamily = (scope, ownFamily) =>
    (scope === "prestage" ? null : (VIDEO_SCOPES.includes(scope) ? ownFamily : null));
  const fromFamily = sideFamily(from, family);
  const toFamily = sideFamily(to, targetFamily);
  if ((key === "speed" || key === "weights")
      && fromFamily && toFamily && fromFamily !== toFamily) {
    return {
      ok: false,
      why: key === "speed"
        ? "This row is {from}'s and this one renders on {to}. The two spell some of the same settings and mean different things by them."
        : "These are {from}'s files and this one renders on {to}, which loads a different set.",
      params: { from: t(S.FAMILY_LABEL[fromFamily] ?? fromFamily),
                to: t(S.FAMILY_LABEL[toFamily] ?? toFamily) },
    };
  }
  if (from === to) return { ok: true };
  // The one crossing that never works. The two node families name different
  // files: a piece loads a video family's checkpoints, a pre-stage an image
  // family's. The H3 still used to load the piece's own, which is the case
  // this once let through; MiniMax H3 Image has files of its own.
  if (key === "weights") {
    return { ok: false, why: "These are different model families — a pre-stage loads an image model's files and a piece a video model's." };
  }
  return { ok: true };
}

// ---- capture ----------------------------------------------------------------
//
// Always off the *serialized* blob rather than off the live state object. The
// serializers are what decide the canonical shape — which fields are omitted for
// being at their default, which are rounded, which are dropped as meaningless —
// and a capture that read the state directly would be a second opinion about all
// of it.

/**
 * The row a preset carries, off the family whose row it is.
 *
 * Derived rather than written down, for the reason the store's own field list
 * is (`state.samplingFields`): a list here is one family's, and this one was
 * H3's. It carried neither the attention list nor the two machine switches that
 * arrived after it, so three settings a user had dialled were dropped by every
 * preset that claimed to keep the row; it carried `sage`, which is not a blob
 * field at all but the retired switch `adoptSage` exists to *clear*; and on a
 * family that is not H3 it carried `steps` and `sampler_name` — the two names
 * both rows happen to spell the same — and nothing else. An LTX 2.5 piece kept
 * as a preset came back with its cfg pair, its sigma curve, its stretch and its
 * guidance gone.
 *
 * The seed is in none of them and never will be: it is the one number that has
 * to be different next time, and `control_after_generate` exists to make sure
 * of it — a preset that restored one would turn "run it again" into "run the
 * same frame again". It is not in `samplingFields` either, for the same reason
 * it is not in the blob.
 */
const speedNames = (family) => Object.keys(S.samplingFields(family));

/** The same, for a pre-stage: its row belongs to the architecture it is set to.
 *  Krea 2 declares steps, cfg, a sampler and a scheduler; Ideogram 4 declares a
 *  quality, a cfg and a sampler, and has no steps at all — so the written list
 *  dropped the one control Ideogram's row is mostly about. An unrecognised arch
 *  reads as the default, the way every other reader of a stored arch does. */
const stillSpeedNames = (arch) => Object.keys(S.stillRowFields(
  S.PRESTAGE_ARCHES.includes(arch) ? arch : S.PRESTAGE_ARCHES[0]));

function readRow(io, names) {
  const row = {};
  for (const name of names) {
    const value = io.value(name, undefined);
    if (value !== undefined && value !== null) row[name] = value;
  }
  return row;
}

const pick = (source, keys) => Object.fromEntries(
  keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));

// A setup is not a previous take. Keep authored card identity/seams, but never
// re-arm holds, replay a result or restore a per-card random seed from a preset.
const setupSegment = (segment) => {
  const out = structuredClone(segment);
  for (const key of ["take", "hold", "seed", "prompt_overrides"]) delete out[key];
  return out;
};

// Whole setups retain authored missing claims too. The one-member library's
// capture intentionally drops absent files, so it is not a roster serializer.
function captureRoster(members, assets) {
  const kept = new Set();
  const wanted = new Set();
  const mention = (value) => {
    for (const match of JSON.stringify(value ?? "").matchAll(/@([\p{L}\p{N}_-]+)/gu)) wanted.add(match[1]);
  };
  for (const member of members) {
    for (const handle of [...S.subjectFiles(member), ...S.replacesOf(member)]) wanted.add(handle);
    mention(member);
  }
  let changed = true;
  while (changed) {
    changed = false;
    assets.forEach((asset, index) => {
      if (kept.has(index) || (!wanted.has(asset.handle)
          && !(asset.panels ?? []).some((panel) => wanted.has(panel.handle)))) return;
      kept.add(index); changed = true; mention(asset);
      const origin = asset.replacement_origin;
      if (origin?.handle) wanted.add(origin.handle);
      if (origin?.filename) assets.forEach((entry) => {
        if (entry.filename === origin.filename && entry.kind === "video") wanted.add(entry.handle);
      });
    });
  }
  return { members: structuredClone(members), assets: structuredClone(assets.filter((_asset, index) => kept.has(index))) };
}

/**
 * A piece — a Creator or a Timeline — as a preset body.
 *
 * `io` is the `widgetIO` pair the body already hands the sampler row, so the row
 * is read through exactly the accessor everything else writes it through.
 */
export function capturePiece(timeline, io) {
  const blob = JSON.parse(S.serializeTimeline(timeline));
  const translations = normalizeTranslations(timeline.translations);
  const family = S.pieceFamily(blob);
  return {
    look: pick(blob, ["aspect", "aspect_source", "short_edge", "upscale", "sample_edge", "refine_denoise",
                      "refine_upscaler", "refine_steps", "face", "neural", "guide_lora", "guide", "upscale_models"]),
    weights: blob.models ?? {},
    // The family rides with the row, because the row is only meaningful under
    // it: `steps` and `sampler_name` are spelled the same on both video
    // families and mean different things, so a row that did not say whose it
    // was could be applied to the other one and quietly change the render.
    // `crossable` is what reads it.
    speed: { turbo: blob.turbo ?? null, family, row: readRow(io, speedNames(family)) },
    prompt: { ...pick(blob, ["prompt", "prompt_sections", "retention_blocks", "retention_overrides", "soundscape", "music", "refined", "speech_ranges"]),
      ...(Object.keys(translations).length ? { translations } : {}) },
    loras: blob.loras ?? [],
    refs: blob.assets ?? [],
    subjects: captureRoster(blob.subjects ?? [], [...(blob.assets ?? []),
      ...((blob.segments ?? []).length === 1 ? blob.segments[0].assets ?? [] : [])]),
    strip: {
      render: blob.render,
      audio_tail_s: blob.audio_tail_s,
      ...pick(blob, ["sound", "storyboard", "storyboard_hold", "storyboard_carries"]),
      segments: (blob.segments ?? []).map((segment, index) => {
        const translations = normalizeTranslations(timeline.segments[index]?.translations);
        const out = setupSegment(segment);
        if (out.global_overrides) {
          const local = normalizeTranslations(timeline.segments[index]?.global_overrides?.translations);
          if (Object.keys(local).length) out.global_overrides.translations = local;
        }
        return { ...out, ...(Object.keys(translations).length ? { translations } : {}) };
      }),
    },
  };
}

/**
 * One card of a strip as a preset body.
 *
 * Through the timeline's own serializer and then indexed, rather than through a
 * serializer of its own: a segment's canonical shape is whatever
 * `serializeTimeline` writes for it, seam flags and all, and there is no second
 * implementation of that to get wrong.
 */
export function captureShot(timeline, index, io) {
  const blob = JSON.parse(S.serializeTimeline(timeline));
  const segment = blob.segments?.[index] ?? {};
  const translations = normalizeTranslations(timeline.segments?.[index]?.translations);
  const globals = segment.global_overrides ?? S.cardGlobalOverrides(segment);
  const local = normalizeTranslations(timeline.segments?.[index]?.global_overrides?.translations);
  if (Object.keys(local).length) globals.translations = local;
  // The piece's, not the card's: a card has no row of its own, and the row this
  // carries is the one the whole strip runs on.
  const family = S.pieceFamily(blob);
  const shot = pick(segment, ["duration_s", "auto_duration", "checkpoint", "continue", "continue_audio", "seam_handoff",
                            "continue_from", "feather", "feather_pin", "seam_restore", "seam_audio_handoff", "seam_audio_frames",
                            "seam_join_match", "seam_diagnostics", "seam_preferences", "motion_fix", "merge", "face", "screens",
                            "kind", "filename", "sound", "width", "height", "trim", "crop"]);
  // The preceding-card rule travels between works; a fixed card id does not.
  const previous = S.seamPreferences(segment).clown_source === S.CLOWN_PREVIOUS;
  if (shot.seam_preferences && !previous) shot.seam_preferences = { ...shot.seam_preferences, clown_source: "" };
  if (previous && segment.seam_clown_source === S.CLOWN_PREVIOUS) shot.seam_clown_source = S.CLOWN_PREVIOUS;
  return {
    prompt: { ...pick(segment, ["prompt", "prompt_sections", "retention_blocks", "retention_overrides", "soundscape", "music", "refined", "speech_ranges"]),
      ...(!S.isClip(segment) ? { global_overrides: globals } : {}),
      ...(Object.keys(translations).length ? { translations } : {}) },
    refs: segment.assets ?? [],
    loras: segment.loras ?? [],
    shot,
    speed: { family, row: readRow(io, speedNames(family)) },
  };
}

/**
 * A PreStage node as a preset body. `arch` and `quality` ride with the weights
 * because they are what chooses the model, which is what that section is.
 */
export function capturePreStage(state, io) {
  const blob = JSON.parse(S.serializePreStage(state));
  const row = S.versionPreStageSampling(blob.arch, readRow(io, stillSpeedNames(blob.arch)));
  return {
    look: pick(blob, ["aspect", "short_edge", "neural"]),
    weights: { arch: blob.arch, quality: blob.quality, models: blob.models ?? {} },
    speed: { turbo: blob.turbo ?? null, row,
      ...(S.preStageSampling(blob.arch)?.exact_sigmas
        ? { exact_image_sigmas: state.exact_image_sigmas !== false } : {}) },
    prompt: pick(blob, ["prompt", "refined", "speech_ranges", "prompt_sections", "retention_blocks", "retention_overrides"]),
    loras: blob.loras ?? [],
    refs: { ...(blob.init ? { init: blob.init } : {}), refs: blob.refs ?? [],
      ...pick(blob, ["ref_method", "ref_lora", "edit_first", "guide", "edition", "screens"]) },
    subjects: captureRoster(blob.subjects ?? [], (blob.refs ?? []).map((ref) =>
      ({ ...ref, kind: "image", role: ref.role ?? "reference" }))),
  };
}

// ---- capture one cast member ------------------------------------------------
//
// The other kind of thing worth keeping. Everything above this line is a *node*
// set up a certain way; a cast member is a person, and the reason to keep them is
// that they have to be the same person in a piece you have not written yet.
//
// **Their files are named, not handled.** Everywhere else in this pack a subject
// cites `@img-2`, and that handle is a fact about one node's attachment list —
// carried into another piece it points at nothing, or worse, at somebody else's
// picture. So what is stored is the filename, and applying them is what attaches
// the file and hands out the handle. That is the whole difference between this
// section and `refs`, and it is why they are a scope of their own.
//
// The slot rides with each file because it is the half a filename cannot say: the
// same clip is their movement on one card and the place they take on the next.

/** The four slots a file can sit in behind a subject, in citation order.
 *  Mirrors `ROLES` in `cast.js` and `subjects.Subject`. */
export const SUBJECT_SLOTS = ["from", "motion", "voice", "replaces"];

/** What of an asset row travels with a cast member. The handle is deliberately
 *  not in it — see above — and neither is `role`, which is `reference` for
 *  everything a subject can be built out of. */
function storedFile(asset, slot, note = "", trigger = "") {
  return {
    slot,
    ...(asset.handle ? { source_handle: asset.handle } : {}),
    filename: asset.filename,
    kind: asset.kind ?? "image",
    ...(["cast", "project"].includes(asset.reference_owner)
      ? { reference_owner: asset.reference_owner } : {}),
    ...(asset.track ? { track: asset.track } : {}),
    ...(asset.ref_size ? { ref_size: asset.ref_size } : {}),
    ...(asset.takes ? { takes: asset.takes } : {}),
    ...(S.referenceRetentionMode(asset) ? { retention_mode: S.referenceRetentionMode(asset) } : {}),
    ...(asset.enabled === false ? { enabled: false } : {}),
    ...pick(asset, ["description", "usage_rules"]),
    // What it lends them, in the user's words — the half of a picture's
    // meaning that neither its filename nor its slot can say.
    ...(note ? { note } : {}),
    // The words it wakes on. Kept with them because it is the whole point of
    // keeping a member with thirty plates: the plates come back knowing which
    // sentence each is for.
    ...(trigger ? { trigger } : {}),
    ...(asset.trim ? { trim: asset.trim } : {}),
    ...(asset.crop ? { crop: { ...asset.crop } } : {}),
    ...(asset.replacement_origin ? { replacement_origin: { ...asset.replacement_origin } } : {}),
    ...(asset.replacement_annotation ? { replacement_annotation: structuredClone(asset.replacement_annotation) } : {}),
    // The picture's saved renditions, by latent space: a member who comes
    // back out of the library comes back with the mods their pictures had.
    ...(asset.mods && Object.keys(asset.mods).length ? { mods: { ...asset.mods } } : {}),
    // A plate's panels, in the shape a picker answer carries them (`path`,
    // not `filename`) and without their handles — handles are the piece's,
    // and `addSubjectToPiece` issues fresh ones when the member lands.
    ...(asset.panels?.length
      ? { panels: asset.panels.map((panel) => ({
          path: panel.filename,
          ...(panel.handle ? { source_handle: panel.handle } : {}),
          ...(panel.cut ? { cut: true } : {}),
          ...(panel.rect ? { rect: [...panel.rect] } : {}),
          ...(panel.points?.length
            ? { points: panel.points.map((point) => ({ ...point })) } : {}),
          ...(panel.takes ? { takes: panel.takes } : {}),
          ...(S.referenceRetentionMode(panel) ? { retention_mode: S.referenceRetentionMode(panel) } : {}),
          ...(panel.crop ? { crop: { ...panel.crop } } : {}),
          ...pick(panel, ["description", "usage_rules"]),
        })) }
      : {}),
  };
}

/**
 * One subject as a preset body, against the files they are built out of *here*.
 *
 * A handle they claim that is not attached any more is dropped rather than
 * carried: the library is where they are correct by definition, and a member who
 * arrived with a reference to a file nobody has is a card that cannot queue on
 * every machine they land on.
 */
export function captureSubject(subject, assets) {
  const byHandle = new Map((assets ?? []).map((asset) => [asset.handle, asset]));
  const notes = S.subjectNotes(subject);
  const triggers = S.subjectTriggers(subject);
  const files = [];
  const keep = (handle, slot, note = "", trigger = "") => {
    if (!handle) return;
    const direct = byHandle.get(handle);
    const asset = direct ?? (assets ?? []).find((entry) => entry.panels?.some((panel) => panel.handle === handle));
    if (!asset?.filename) return;
    const file = storedFile(asset, slot, note, trigger);
    // A panel is part of a composite file, but it is the panel the member
    // claims. Keep the whole composite and the exact claim separately.
    if (!direct) file.claim_handle = handle;
    files.push(file);
  };
  for (const handle of subject.from ?? []) {
    keep(handle, "from", notes[handle], triggers[handle]);
  }
  // Several actions, where they have them — see `state.motionOf`.
  for (const handle of S.motionOf(subject)) {
    keep(handle, "motion", notes[handle], triggers[handle]);
  }
  for (const handle of S.voiceOf(subject)) keep(handle, "voice", notes[handle], triggers[handle]);
  // Several, where somebody stands in for the same person in more than one clip.
  for (const handle of S.replacesOf(subject)) {
    keep(handle, "replaces");
  }
  const kept = new Set(files.map((file) => file.source_handle));
  for (const asset of captureRoster([subject], assets ?? []).assets) {
    if (asset?.filename && !kept.has(asset.handle)) {
      files.push(storedFile(asset, "usage")); kept.add(asset.handle);
    }
  }
  return {
    data: {
      cast: {
        handle: subject.handle || "subject",
        takes: subject.takes ?? "person",
        ...(subject.description ? { description: subject.description } : {}),
        ...(subject.usage_rules ? { usage_rules: subject.usage_rules } : {}),
        // What they are, feature by feature. Kept with them, because a member
        // who comes back out of the library without the features that made them
        // that person comes back as a name and a photograph.
        ...(S.subjectFeatures(subject).length
          ? { features: S.subjectFeatures(subject) } : {}),
        // Whether those rows are the whole account of them. Kept with them for
        // the same reason the rows are: a member who comes back with the
        // baseline they had dropped comes back as somebody else.
        ...(subject.seeded ? { seeded: true } : {}),
        ...(subject.replaces_what ? { replaces_what: subject.replaces_what } : {}),
        ...(subject.replacement_reference_only ? { replacement_reference_only: true } : {}),
        ...(subject.relationship ? { relationship: subject.relationship } : {}),
        files,
        // What they wear and what each family is sent, by family. A LoRA is
        // named by its file under models/loras already, so it travels as it
        // is — with the weight and the words, which are the part that took
        // the trying (discussion #82) — filed under the family it is for.
        ...(S.serializeWears(subject) ? { wears: S.serializeWears(subject) } : {}),
      },
    },
    cover: null,
    defaultName: subject.handle || "",
  };
}

/**
 * What a kept member is made of, in one line: what they are, then what is behind
 * them. Off the index row's `facts`, so it costs nothing to draw.
 *
 * Here rather than in the library because two surfaces read it — the roster card
 * and the `@` menu's own row, which offers them mid-sentence — and a second
 * implementation of "person · 2 pictures · voice" would drift from this one.
 */
export function castFactsLine(facts = {}, { tokens = null } = {}) {
  const mods = (facts.mods ?? []).length;
  const pictures = facts.pictures ?? 0;
  const clips = facts.clips ?? 0;
  const features = facts.features ?? 0;
  const loras = facts.loras ?? 0;
  const nothing = !pictures && !mods && !clips && !facts.motion && !facts.voice
    && !facts.replaces && !loras;
  return [
    t(facts.takes ?? "person"),
    // Saved looks before pictures: they are the cheaper and the portable kind,
    // and a roster is scanned for who is which. `tokens` is what the mods add
    // up to, where the caller has the listing to sum them from.
    mods ? t(mods === 1 ? "{count} RefMod" : "{count} RefMods", { count: mods }) : null,
    pictures
      ? t(pictures === 1 ? "{count} picture" : "{count} pictures", { count: pictures })
      : null,
    tokens ? t("{tokens} tok", { tokens: tokens.toLocaleString() }) : null,
    clips ? t(clips === 1 ? "{count} clip" : "{count} clips", { count: clips }) : null,
    facts.motion ? t("action") : null,
    facts.voice ? t("voice") : null,
    facts.replaces ? t("their place") : null,
    loras ? t(loras === 1 ? "{count} LoRA" : "{count} LoRAs", { count: loras }) : null,
    // How much of them is written down, feature by feature. Worth a card's
    // width: a member with six features is somebody who will come back the same
    // person, and one with none is a name over a photograph.
    features
      ? t(features === 1 ? "{count} feature" : "{count} features", { count: features })
      : null,
    nothing && !features && facts.described ? t("described") : null,
  ].filter(Boolean).join(" · ");
}

/**
 * Keep one subject in the roster, as they stand on this node.
 *
 * Kept *over* a member of the same name rather than beside them. The star on their
 * card is pressed twice for one reason — they have changed since the last time,
 * another picture, a voice — and a library that answered that with a second
 * @anna would make the roster useless at exactly the point it started being
 * used. A name is who somebody is here; there is one of them.
 */
export async function keepSubject(subject, assets) {
  const captured = captureSubject(subject, assets);
  const name = captured.defaultName || t("Untitled preset");
  const standing = (await listPresets()).find(
    (row) => row.scope === "cast" && !row.builtin && row.name === name);
  if (standing) return replaceBody(standing.id, { data: captured.data, scope: "cast" });
  return savePreset({ name, scope: "cast", data: captured.data });
}

// ---- capture from a render --------------------------------------------------
//
// The other way a preset is made: not off a node that is set up, but off a file
// that came out well. Both save nodes embed the workflow that produced the
// render — the MP4 in its container tags, the PNG in its text chunks — for the
// reason core's savers do, and that embedded workflow already holds the whole of
// what a preset is. Nothing had to be stored for this; it was in the files all
// along, and the only thing missing was a reader.
//
// **Off the `prompt` tag, never the `workflow` tag.** Both are there. The
// workflow is the canvas graph, whose `widgets_values` is a positional array —
// and this pack has already changed the length of that row once, when the two
// flow shifts were added. A render made before that has nine entries where the
// current node declares eleven, so reading it positionally silently assigns
// `steps` to `shift_video` and everything after it. The `prompt` tag is the API
// form: `{"2": {"class_type": …, "inputs": {"steps": 20, "cfg": 1.0, …}}}`, keyed
// by name, which is the same thing `widgetIO` is keyed by. It also survives a
// render queued over the API, where the workflow tag is a one-node stub.

/** The node ids a render can have come from, and what each calls its blob. */
export const RENDER_SOURCES = {
  "MiniMaxH3Creator": { scope: "piece", input: "creator_data" },
  "MiniMaxH3Timeline": { scope: "piece", input: "timeline_data" },
  "MiniMaxH3PreStage": { scope: "prestage", input: "prestage_data" },
};

/** A read-only `widgetIO` over an API prompt's `inputs`. A wired input arrives
 *  as a `[nodeId, slot]` pair rather than a value, and is no more a sampler
 *  setting than an empty socket is. */
function promptIO(inputs, sampling, defaults = {}) {
  return {
    value: (name, fallback) => {
      // The blob first, exactly as `sampling.resolve` reads it on the other
      // side. The widgets are still in `inputs` and still carry *a* value — the
      // node declares them and always will — but on any render made since the
      // row moved they carry whatever was on the node before it moved, which is
      // not what sampled. Reading them first would take a preset off a render
      // and quietly capture somebody else's step count.
      const stored = sampling?.[name];
      if (stored !== undefined && stored !== null) return stored;
      if (Object.hasOwn(defaults, name)) return defaults[name];
      const value = inputs?.[name];
      return value === undefined || Array.isArray(value) ? fallback : value;
    },
    set: () => { /* a file is not a node; nothing here is applied back */ },
  };
}

/**
 * Recognized node slots in node-id order. Keep missing blobs visible here:
 * silently skipping a damaged node could assign its render to its neighbour.
 */
export function renderSources(prompt) {
  const entries = Object.entries(prompt ?? {});
  const found = [];
  for (const [id, node] of entries) {
    // `hasOwn` and not a bare lookup: a class_type of "constructor" is a string
    // like any other and would otherwise find something on Object's prototype.
    const type = node?.class_type;
    if (typeof type !== "string" || !Object.hasOwn(RENDER_SOURCES, type)) continue;
    const source = RENDER_SOURCES[type];
    const blob = node?.inputs?.[source.input];
    found.push({ id, scope: source.scope, blob, inputs: node.inputs });
  }
  return found.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
}

/**
 * The recorded producer identifies the node. For older files without that tag
 * a unique node of the right media type suffices; otherwise the caller asks.
 */
export function renderCandidates(meta, asset) {
  if (meta?.joint_upscale || meta?.invalid_provenance === "joint_upscale") {
    throw new Error(t("Joint upscale combines source takes. Choose an original take to capture its generation preset."));
  }
  const producer = meta?.producer;
  const mismatch = () => new Error(t("The recorded generating node does not match this render."));
  if (meta?.invalid_provenance) throw mismatch();
  if (asset?.kind !== "image" && asset?.kind !== "video") {
    throw new Error(t("That render was not made by these nodes."));
  }
  if (producer != null) {
    const id = producer.node;
    const index = Object.hasOwn(producer, "index") ? producer.index : 0;
    if (!((typeof id === "string" && id.trim()) || (Number.isSafeInteger(id) && id >= 0))
        || !Number.isSafeInteger(index) || index < 0 || (asset?.kind === "video" && index !== 0)) throw mismatch();
  }
  const sources = renderSources(meta?.prompt);
  if (!sources.length) {
    throw new Error(meta?.prompt || meta?.workflow
      ? t("That render was not made by these nodes.")
      : t("That render carries no workflow — it was saved with metadata disabled, or written by something else."));
  }
  const wanted = asset?.kind === "image" ? "prestage" : "piece";
  const matching = sources.filter((source) => source.scope === wanted);
  if (!matching.length) {
    throw new Error(t("That render's workflow holds no node that could have made a {kind}.",
                      { kind: t(asset?.kind === "image" ? "image" : "video") }));
  }
  if (producer != null) {
    const recorded = matching.find(source => source.id === String(producer.node));
    if (!recorded) throw mismatch();
    return [recorded];
  }
  return matching;
}

/** Build a savePreset payload with the selected asset as its cover. */
export function captureFromRender(meta, asset, nodeId = null) {
  const matching = renderCandidates(meta, asset);
  const source = nodeId != null ? matching.find(row => row.id === String(nodeId))
    : matching.length === 1 ? matching[0] : null;
  if (!source) throw new Error(t("Choose the generating node"));
  let raw;
  try { if (typeof source.blob === "string") raw = JSON.parse(source.blob); } catch { /* reported below */ }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(t("This node's saved generation settings could not be read."));
  }
  let data;
  if (source.scope === "prestage") {
    const state = S.parsePreStage(source.blob);
    data = capturePreStage(state, promptIO(source.inputs, state.sampling, S.preStageSampling(state.arch)?.row));
  } else {
    // Older joint renders may carry only the action in the producing Creator's payload.
    const action = raw.joint_upscale_action;
    if (action && typeof action === "object" && !Array.isArray(action)) {
      throw new Error(t("Joint upscale combines source takes. Choose an original take to capture its generation preset."));
    }
    // Through the same normalise-then-serialise path a live node's capture goes
    // through, rather than treating the stored blob as already canonical: the
    // file may have been written by an older build, and `parseTimeline` ->
    // `syncTimeline` is what decides what this one means by it.
    const timeline = S.parseTimeline(source.blob);
    S.syncTimeline(timeline);
    data = capturePiece(timeline, promptIO(source.inputs, timeline.sampling));
  }

  const stem = String(asset?.name ?? asset?.path ?? "").split("/").pop()
    .replace(/\.[^.]+$/, "").replace(/_+$/, "");
  return {
    scope: source.scope,
    data,
    cover: asset?.path ? { path: asset.path, kind: asset.kind, mtime: asset.mtime } : null,
    defaultName: stem || t("Untitled preset"),
    ambiguous: matching.length > 1 ? matching.length : 0,
    node: source.id,
    // The one number a preset never carries and a take always has: what this
    // file was sampled on. Null where the seed arrived down a wire.
    seed: Number.isFinite(source.inputs?.seed) ? source.inputs.seed : null,
  };
}

// ---- what the card draws ----------------------------------------------------

/** The picture behind one block of the lane, first hit wins:
 *  a clip's own still, then the card's start frame, then its end frame, then the
 *  first reference image it cites — and nothing, which is the ordinary text-only
 *  shot and draws flat. */
function blockPicture(segment, pool) {
  if (segment.kind === "clip") {
    return segment.filename ? { path: segment.filename, kind: "video" } : null;
  }
  const own = segment.assets ?? [];
  const frame = own.find((a) => a.role === "first_frame")
             ?? own.find((a) => a.role === "last_frame");
  if (frame?.filename) return { path: frame.filename, kind: frame.kind };
  const reference = own.find((a) => a.role === "reference" && a.kind === "image");
  if (reference?.filename) return { path: reference.filename, kind: "image" };
  // The piece's pool, but only the handles this card's text actually cites — a
  // pool asset rides into exactly the segments that name it, and a card that
  // never mentions one is not a card that shows it.
  const text = `${segment.prompt ?? ""} ${segment.refined?.body ?? ""}`;
  const cited = (pool ?? []).find((a) => a.kind === "image" && a.handle
                                      && text.includes(`@${a.handle}`));
  return cited?.filename ? { path: cited.filename, kind: "image" } : null;
}

/** At most this many blocks get a picture. Past it they are too narrow to read
 *  and it is thirty requests to say so. */
export const MAX_FRAMES = 6;

/** The lane, as the card draws it: one entry per pass, each holding its blocks at
 *  their real relative durations, plus the pictures for the first few. */
export function laneOf(body, scope) {
  if (scope !== "piece") return null;
  const segments = body.strip?.segments ?? [];
  if (!segments.length) return null;
  const pool = body.refs ?? [];
  const runs = [];
  segments.forEach((segment, index) => {
    const seconds = segment.kind === "clip"
      ? Math.max(0.1, Number(segment.duration_s) || 0.1)
      : Math.max(0.1, Number(segment.duration_s) || S.DEFAULT_DURATION_S);
    const block = { at: index, seconds, clip: segment.kind === "clip" };
    // A card merged into the one before it shares its generation, so it shares
    // its casing — the same reading `compile.timeline_runs` gives the strip.
    if (index && segment.merge === true && runs.length) runs[runs.length - 1].blocks.push(block);
    else runs.push({ blocks: [block] });
  });
  const frames = [];
  segments.forEach((segment, index) => {
    if (frames.length >= MAX_FRAMES) return;
    const picture = blockPicture(segment, pool);
    if (picture) frames.push({ at: index, ...picture });
  });
  return { runs, frames };
}

/** A pre-stage has no strip, so its card draws the canvas at its true aspect —
 *  filled with the init if there is one, else its first reference. */
export function canvasOf(body) {
  const refs = body.refs ?? {};
  const filename = refs.init?.filename
    ?? (refs.refs ?? []).find((ref) => ref.filename)?.filename;
  return {
    aspect: body.look?.aspect ?? "16:9",
    picture: filename ? { path: filename, kind: "image" } : null,
  };
}

/** The facts line, which is instrument reading rather than prose — the library
 *  sets it in a monospace face for exactly that reason. */
export function factsOf(body, scope) {
  if (scope === "cast") {
    const member = body.cast ?? {};
    const files = member.files ?? [];
    const built = files.filter((file) => file.slot === "from");
    return {
      takes: member.takes ?? "person",
      // Counted apart, because they read apart. A clip standing in the `from`
      // slot lends its frames the way a still does, but calling it a picture put
      // "2 pictures" under a card whose second file was an mp4 — and the card's
      // own face, which only ever draws an image, then had one to draw for one
      // of those two and not the other.
      // Saved files first, whatever kind they are — a stack is a video-kind
      // mod and is a mod, not a clip. By path, so the roster's panel can read
      // who uses a file off the index, and the card counts them apart.
      // ...and the renditions their pictures carry, which are mods too.
      mods: [...built.filter((file) => S.isRefMod(file)).map((file) => file.filename),
             ...built.flatMap((file) => Object.values(file.mods ?? {}))],
      pictures: built.filter((file) => (file.kind ?? "image") === "image" && !S.isRefMod(file)).length,
      clips: built.filter((file) => (file.kind ?? "image") !== "image" && !S.isRefMod(file)).length,
      motion: files.some((file) => file.slot === "motion"),
      voice: files.some((file) => file.slot === "voice"),
      replaces: files.some((file) => file.slot === "replaces"),
      described: Boolean(String(member.description ?? "").trim()),
      loras: S.allSubjectLoras(member).length,
      // What somebody wrote about them, which is not every row: a card is
      // seeded with a row per attribute of its `takes`, and an untouched one is
      // the baseline every person reference carries rather than a fact about
      // this person. "4 features" under a member nobody has described would say
      // the card is full when it is empty.
      features: S.subjectFeatures(member)
        .filter((feature) => feature.is || feature.instead).length,
    };
  }
  if (scope === "style") {
    const style = body.style ?? {};
    return { category: style.category ?? "", clips: (style.clips ?? []).length };
  }
  if (scope === "prestage") {
    const arch = body.weights?.arch ?? S.PRESTAGE_ARCHES[0];
    return {
      arch,
      aspect: body.look?.aspect ?? "16:9",
      quality: body.weights?.quality ?? null,
    };
  }
  if (scope === "shot") {
    const shot = body.shot ?? {};
    return {
      seconds: Number(shot.duration_s) || S.DEFAULT_DURATION_S,
      clip: shot.kind === "clip",
      feather: shot.feather ?? null,
      checkpoint: shot.checkpoint ?? "auto",
      // Which family's row and weights this holds — read by `crossable` off the
      // index row, so deciding whether a section can land costs no body fetch.
      // A preset saved before the field reads as the default, which is what
      // every piece was when it was written.
      family: body.speed?.family ?? S.DEFAULT_VIDEO_FAMILY,
    };
  }
  const segments = body.strip?.segments ?? [];
  const seconds = segments.reduce((total, segment) =>
    total + (Number(segment.duration_s) || S.DEFAULT_DURATION_S), 0);
  const passes = segments.reduce((count, segment, index) =>
    count + (index && segment.merge === true ? 0 : 1), 0);
  return {
    shots: segments.length,
    passes,
    seconds,
    aspect: body.look?.aspect ?? "16:9",
    short_edge: body.look?.short_edge
      ?? rulesFor(body.speed?.family).nativeShortEdge,
    route: body.weights?.route ?? "auto",
    family: body.speed?.family ?? S.DEFAULT_VIDEO_FAMILY,
  };
}

/**
 * Everything the card draws, off the body — the index row's whole picture half.
 *
 * Derived at save time and stored, because the grid draws from the index alone:
 * a library of a hundred presets must not fetch a hundred bodies to paint one
 * screen of cards.
 *
 * `frames` is skipped entirely when there is a cover. The hero is the cover then,
 * and the lane is redrawn as a thin ruler across its foot — a ruler draws no
 * pictures, so collecting them would be six requests nothing reads.
 */
export function describe(data, scope, { cover = null } = {}) {
  const facts = factsOf(data, scope);
  // A style's pictures are files this pack ships, not renders on this machine,
  // so they are plain URLs rather than the `{path, kind}` rows `stillUrl`
  // resolves through a route. `stylelib.js` puts them on the row itself.
  // Their face is one of their own pictures, addressed as an input file — there is
  // no render behind a cast member and no output folder to look in. Where they are
  // words alone there is nothing to show, and the card draws their glyph instead.
  if (scope === "cast") {
    // A still, or a mod of either kind — a stack's picture is its first frame,
    // served by the same thumb route once the file has one beside it.
    const still = (data.cast?.files ?? []).find(
      (file) => file.slot === "from" && ((file.kind ?? "image") === "image" || S.isRefMod(file)));
    // Their own prose, on the index so the card can set it without fetching a
    // body. Capped rather than clamped in CSS alone: the index is read whole on
    // every library open, and a member described in nine hundred words would be
    // nine hundred words in every one of them.
    const words = String(data.cast?.description ?? "").trim().replace(/\s+/g, " ");
    return {
      facts,
      portrait: still?.filename ?? null,
      ...(words ? { blurb: words.slice(0, 160) } : {}),
      frames: [],
    };
  }
  if (scope === "style") return { facts, frames: [] };
  if (scope === "prestage") return { facts, canvas: canvasOf(data), frames: [] };
  if (scope === "shot") {
    const shot = data.shot ?? {};
    const picture = cover ? null : blockPicture({ ...shot, assets: data.refs ?? [] }, []);
    return { facts, frames: picture ? [{ at: 0, ...picture }] : [] };
  }
  const lane = laneOf(data, scope);
  return {
    facts,
    lane: lane ? { runs: lane.runs } : null,
    frames: cover ? [] : (lane?.frames ?? []),
  };
}

/**
 * A finished render, as a cover.
 *
 * Takes the whole of `stage.result` rather than its `saved` half, because the
 * kind is the half that is not in there: `saved` is the `{filename, subfolder,
 * type}` shape the gallery listing produces, and whether the render was a clip or
 * a still is `isImage`, which `stage.js` derives from *which* output key came
 * back — `mmc_video` or `mmc_image`.
 *
 * Stored as `{path, kind, mtime}`: an asset row exactly as the listing route
 * produces one, so `api.stillUrl` shows it with no adapter and no second opinion
 * about which route serves what. Everything in this pack that points at a media
 * file keeps it in that shape, and a cover is not special.
 */
export function coverFromResult(result) {
  const saved = result?.saved;
  if (!saved?.filename) return null;
  return {
    path: outputReference(saved),
    kind: result.isImage ? "image" : "video",
    mtime: Math.floor(Date.now() / 1000),
  };
}

// ---- the style clause -------------------------------------------------------
//
// A style is the one section that *edits* the field it lands on instead of
// replacing it. Every other section owns its fields outright — applying `look`
// puts a whole canvas back — but a style is a clause at the front of a sentence
// somebody wrote, and a style that wiped the prompt would be a style used once.
//
// So applying one **swaps the lead**: the descriptor goes in front, and where the
// prompt already opens with a descriptor from the atlas, that one comes out. Try
// six looks on the same shot and you get six prompts, not six stacked paragraphs.
//
// Knowing which openings are swappable means knowing the atlas, and the atlas is
// a sixth of a megabyte the library imports only when its tab is opened. So the
// vocabulary is *registered* here rather than imported: `stylelib.js` calls this
// as it loads, and loading it is the only way a style can reach an apply at all.

let VOCABULARY = [];

/** Teach the swap which openings belong to a style rather than to a sentence.
 *  Longest first, so "Claymation with visible fingerprint texture" is matched
 *  ahead of the bare "Claymation" that is also in the atlas. */
export function setStyleVocabulary(phrases) {
  VOCABULARY = [...new Set(phrases ?? [])]
    .map((phrase) => String(phrase).trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((phrase) => phrase.toLowerCase());
}

/** How much of `text` is a descriptor from the atlas — 0 for none. The match has
 *  to land on a clause boundary, or the bare "Claymation" would also match
 *  "Claymationist puppets" and eat a word that was never a style. */
function leadLength(text) {
  const lower = text.toLowerCase();
  for (const phrase of VOCABULARY) {
    if (!lower.startsWith(phrase)) continue;
    const after = text[phrase.length];
    if (after === undefined || /[\s,.;:—-]/.test(after)) return phrase.length;
  }
  return 0;
}

// The openings it is safe to lower-case once they are mid-sentence behind a
// descriptor: a closed list of articles and prepositions. Lower-casing whatever
// the prompt happens to start with would turn "Marcus waits at the gate" into
// "marcus waits at the gate", and mangling somebody's character is worse than a
// capital letter after a comma.
const SAFE_LEAD = /^(A|An|The|In|Inside|On|At|Across|Under|Over|Through|Along|Beside|Behind|Beneath|Outside|From|Two|Three|Four|Five|Six)\b/;

/**
 * `text`, opening with `phrase`.
 *
 * The descriptor leads and the prompt follows it after a comma, which is the
 * shape H3's own captions have — the atlas *is* the opening clause of one, and
 * the scene is what came after it.
 */
export function leadWithStyle(text, phrase) {
  const descriptor = String(phrase ?? "").trim().replace(/[,.;:\s]+$/, "");
  const body = String(text ?? "").trim();
  const rest = body.slice(leadLength(body)).replace(/^[\s,.;:—-]+/, "");
  if (!descriptor) return rest;
  if (!rest) return descriptor;
  const tail = SAFE_LEAD.test(rest) ? rest[0].toLowerCase() + rest.slice(1) : rest;
  return `${descriptor}, ${tail}`;
}

/** Style changes own the opening clause, not the selected cues in its tail.
 * Locate that retained tail from the existing style rule, never from a raw-text
 * search: the same dialogue may appear more than once in a prompt. */
function applyPromptLead(owner, value, asName = false) {
  const before = String(owner.prompt ?? ""), body = before.trim();
  const rest = asName ? body : body.slice(leadLength(body)).replace(/^[\s,.;:—-]+/, "");
  const next = asName ? leadWithName(before, value) : leadWithStyle(before, value);
  const record = normalizeSpeechRangeRecord(owner.speech_ranges?.prompt, before);
  if (record) {
    const start = before.length - before.trimStart().length + body.length - rest.length;
    const tail = rest.length ? next.slice(-rest.length) : "";
    // leadWithStyle/Name only change the retained tail's first letter, if safe.
    const selected = sliceSpeechRanges(record.ranges, start, start + rest.length);
    const ranges = rebaseSpeechRanges(rest, tail, selected)?.map(range => ({ ...range,
      start: range.start + next.length - tail.length,
      end: range.end + next.length - tail.length }));
    const mapped = ranges && normalizeSpeechRangeRecord({ version: 1, text: next, ranges });
    owner.speech_ranges = { ...owner.speech_ranges };
    if (mapped) owner.speech_ranges.prompt = mapped;
    else delete owner.speech_ranges.prompt;
  }
  owner.prompt = next;
}

/**
 * Cast somebody into a piece, and where they are a look, take the standing one
 * off first.
 *
 * One look at a time. Applying a style used to swap the descriptor that was
 * leading the sentence for the new one — try six looks on a shot and you get six
 * prompts, not six stacked paragraphs — and a look that is a subject has to keep
 * that promise, or the same six attempts leave six subjects on the piece and six
 * names in the sentence.
 *
 * Everything that casts a look goes through here: the library's Apply and the
 * `/` menu's own rows.
 */
export function castIntoPiece(stored, timeline, options = {}) {
  const cast = addSubjectToPiece(stored, timeline, options);
  if (cast?.takes !== "style") return cast;
  for (const other of [...(timeline.subjects ?? [])]) {
    if (other !== cast && other.takes === "style") dropStyle(other, timeline);
  }
  return cast;
}

/** Keep spoken words and spacing literal during preset citation edits. */
function replaceOutsideDialogue(text, expression, replacement) {
  if (typeof text !== "string" || !expression) return text;
  const dialogue = parseDialogue(text).filter(span => span.complete);
  return text.replace(expression, (match, ...args) => {
    const start = args[args.length - 2];
    return dialogue.some(span => start < span.end && span.start < start + match.length)
      ? match : replacement(match, ...args);
  });
}

/**
 * Take a look off the piece: the subject, its citations, and the picture it
 * alone was built out of.
 *
 * The same three things deleting its chip does (`editor.dropCited`), done from
 * the other end — there is no chip to delete when the swap happens inside an
 * Apply. Written here rather than reused from there because that path starts
 * from a keystroke in a box and this one starts from a preset.
 */
function dropStyle(subject, timeline) {
  const cast = timeline.subjects ?? [];
  const orphans = new Set(S.soleClaims(subject, cast));
  const pattern = S.subjectCitationRe([subject]);
  // The name, and the comma it was leading with — "@claymation, a woman waits"
  // must not become ", a woman waits".
  const scrub = (host, field) => {
    let text = String(host[field] ?? "");
    const record = normalizeSpeechRangeRecord(host.speech_ranges?.[field], text);
    let ranges = record?.ranges ?? null;
    for (const [expression, replacement] of [[pattern, ""], [/^[\s,;:—-]+/, ""],
      [/\s+,/g, ","], [/\s{2,}/g, " "], [/^\s+|\s+$/g, ""]]) {
      const edits = [];
      const next = replaceOutsideDialogue(text, expression, (match, ...args) => {
        // Citation patterns may contain captures. The penultimate callback
        // argument is the UTF-16 match offset for these unnamed regexes.
        edits.push({ start: args[args.length - 2], end: args[args.length - 2] + match.length });
        return replacement;
      });
      if (expression === pattern && !edits.length) return;
      if (ranges) for (const edit of edits.reverse()) {
        ranges = spliceSpeechRanges(text, ranges, edit, replacement);
        text = text.slice(0, edit.start) + replacement + text.slice(edit.end);
      }
      text = next;
    }
    if (record) {
      host.speech_ranges = { ...host.speech_ranges };
      const mapped = ranges && normalizeSpeechRangeRecord({ version: 1, text, ranges });
      if (mapped) host.speech_ranges[field] = mapped;
      else delete host.speech_ranges[field];
    }
    host[field] = text;
  };
  for (const host of [timeline, ...(timeline.segments ?? [])]) {
    for (const field of S.CITING_FIELDS) {
      if (host[field]) scrub(host, field);
      if (host.global_overrides?.[field]) scrub(host.global_overrides, field);
    }
  }
  // Its picture, unless something still writes the handle by hand.
  const texts = S.allTexts(timeline);
  const keep = (asset) => !orphans.has(asset.handle) || S.handleWritten(texts, asset.handle);
  timeline.assets = (timeline.assets ?? []).filter(keep);
  for (const segment of timeline.segments ?? []) {
    if (segment.assets) segment.assets = segment.assets.filter(keep);
  }
  timeline.subjects = cast.filter((s) => s !== subject);
}

/**
 * `text`, opening with `@handle`.
 *
 * The same shape `leadWithStyle` writes — a clause, a comma, then the scene —
 * with a citation in place of the words. Which is the whole difference between
 * the two ways a look can arrive: as a descriptor typed into the sentence, or as
 * a subject the sentence names. A name can be clicked open and deleted; a
 * descriptor is prose, and the only way out of it is to select it and retype.
 *
 * Already there, already leading: nothing happens. Applying the same look twice
 * should not write it twice.
 */
export function leadWithName(text, handle) {
  const name = `@${handle}`;
  const body = String(text ?? "").trim();
  if (!handle) return body;
  if (body === name || body.startsWith(`${name},`) || body.startsWith(`${name} `)) return body;
  if (!body) return name;
  const tail = SAFE_LEAD.test(body) ? body[0].toLowerCase() + body.slice(1) : body;
  return `${name}, ${tail}`;
}

// ---- apply ------------------------------------------------------------------
//
// Never straight into the widget. Everything goes `parse* -> mutate -> sync* ->
// serialize*`, because the normalisers do real work: `syncTimeline` prunes seams
// the restored durations can no longer afford, `normalizeCheckpoint` drops a pin
// the restored references make illegal, and `parseModels` is what turns a stored
// block into a full one. A preset must not be able to put a node into a state the
// editor could not have produced.

/** What a section reverts to when the preset omits a field for it being at the
 *  default. Applying a section *replaces* it — a preset whose look never left
 *  native has to put a node that did back, not leave it where it was. */
/** What a `look` section leaves behind for the fields it does not carry.
 *
 *  Taken off a fresh piece *of the target's family*, not off a default one: the
 *  canvas defaults are a family's native edge, so a starter that carries an
 *  aspect and no edge would otherwise put the default family's 768 onto a piece
 *  whose family samples at 544. `setFamily` re-clamps for the same reason, and
 *  is what this borrows rather than repeating its arithmetic. */
function lookDefaults(family) {
  const empty = S.emptyTimeline();
  S.setFamily(empty, family);
  return pick(empty, ["aspect", "aspect_source", "short_edge", "upscale", "sample_edge", "refine_denoise",
                      "refine_upscaler", "refine_steps", "face", "neural", "guide_lora", "guide", "upscale_models"]);
}

/** Re-handle a list of assets against what the target already has, so applying
 *  references into a card that has some of its own cannot collide. */
function rehandle(assets, target) {
  const out = [];
  const scratch = { assets: [...(target.assets ?? [])] };
  for (const asset of assets) {
    const entry = { ...asset };
    const taken = new Set(scratch.assets.map((a) => a.handle));
    if (!entry.handle || taken.has(entry.handle)) {
      entry.handle = S.nextHandle(scratch, entry.kind ?? "image");
    }
    scratch.assets.push(entry);
    out.push(entry);
  }
  return out;
}

/**
 * A free name for somebody arriving from the library.
 *
 * Two things can be in the way. Another subject of that name is the ordinary
 * one — cast @anna twice and the second is @anna_2, because two subjects called
 * the same thing is a piece where `@anna` means neither. A *file* of that name
 * is the rarer one and matters just as much: one @ means one thing, and
 * `subjectProblem` refuses a subject that shadows a handle.
 */
function freeSubjectHandle(wanted, timeline) {
  const taken = new Set([
    ...(timeline.subjects ?? []).map((subject) => subject.handle),
    ...(timeline.assets ?? []).map((asset) => asset.handle),
    // The shots' own attachments as well as the pool: on a piece of one shot
    // that is where their pictures just landed.
    ...(timeline.segments ?? []).flatMap((segment) => (segment.assets ?? [])
      .map((asset) => asset.handle)),
  ]);
  // Normalised rather than discarded. This used to answer an unusable handle
  // with the bare word "subject", which is how every atlas look whose name opens
  // on a number — "2D cutout-paper", "1970s educational film" — arrived as
  // `@subject` while the button that cast it promised its own name. Losing the
  // identity is worse than bending it: the handle is what the sentence writes.
  const cleaned = String(wanted ?? "").replace(/[^A-Za-z0-9_]/g, "_")
    .replace(/_+$/, "").slice(0, 32);
  // The format wants a letter in front; a name that opens on a digit gets one
  // rather than losing the digit. "2d_cutout_paper" and "d_cutout_paper" are
  // not the same name, and neither of them is "subject".
  const base = S.SUBJECT_HANDLE_RE.test(cleaned) ? cleaned
    : S.SUBJECT_HANDLE_RE.test(`s_${cleaned}`) ? `s_${cleaned}`
    : "subject";
  let handle = base;
  for (let n = 2; taken.has(handle); n += 1) handle = `${base}_${n}`;
  return handle;
}

/**
 * Walk one stored cast member into a piece, files and all.
 *
 * The one section that *adds* rather than replaces. Every other section owns its
 * fields outright — applying `look` puts a whole canvas back — but a cast is a
 * list of people and casting somebody has never meant dismissing everybody else.
 *
 * Their files stay in the shared internal catalog, with explicit ownership.
 * A new cast picture is managed on the cast shelf instead of also becoming a
 * public project-reference tag. Files explicitly shared with a project retain
 * that visibility; the compiler still sees the same references and handles.
 *
 * Which list is *the* list depends on the piece, and on nothing else:
 *
 * - **One shot.** The shot's own attachments. A piece of one shot has no pool
 *   worth the name — its face draws that shot's references and nothing else — so
 *   a file put in the pool would be attached, paid for, and invisible.
 * - **A strip.** The piece's reference pool, which is the one list several cards
 *   can cite. A subject lives on the piece; their files cannot live on one card of
 *   it and be there for the rest.
 *
 * A file already attached with the same ownership and complete media settings
 * is reused. The same filename with different crop, purpose or ownership is a
 * different use; importing a cast preset must not overwrite that other use.
 *
 * `pool` forces the shelf on a one-shot piece. The chat room casts this way:
 * its render replaces the shot's row with the conversation's card, so a file
 * on the row would be gone by the time the name is cited, and its own
 * handles (`img-N`) are minted by the room's ledger rather than the row.
 */
function castPresetOwner(file) {
  return ["cast", "project"].includes(file.reference_owner) ? file.reference_owner
    : ["replaces", "usage"].includes(file.slot) ? "project" : "cast";
}

// Ignore host-issued handles, not settings. Canonical serialization resolves
// implicit media defaults, and a stable key order also covers saved mod maps.
function castPresetSignature(asset) {
  const canonical = JSON.parse(S.serializeState({ ...S.emptyState(), assets: [asset] })).assets[0];
  delete canonical.handle;
  canonical.reference_owner = asset.reference_owner === "cast" ? "cast" : "project";
  if (canonical.replacement_origin) delete canonical.replacement_origin.handle;
  for (const panel of canonical.panels ?? []) delete panel.handle;
  const ordered = (value) => Array.isArray(value) ? value.map(ordered)
    : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort()
      .map((key) => [key, ordered(value[key])])) : value;
  return JSON.stringify(ordered(canonical));
}

export function addSubjectToPiece(stored, timeline, { pool = false } = {}) {
  if (!stored) return null;
  if (!Array.isArray(timeline.assets)) timeline.assets = [];
  if (!Array.isArray(timeline.subjects)) timeline.subjects = [];
  // No segments at all is a lone generation whose assets *are* the shot's row
  // (the pre-stage's old H3 still was one), so it takes the one-shot
  // treatment with the piece as its own host.
  const single = !pool && (timeline.segments ?? []).length <= 1;
  const host = single ? (timeline.segments?.[0] ?? timeline) : timeline;
  if (!Array.isArray(host.assets)) host.assets = [];
  const slots = { from: [], motion: [], replaces: [], voice: [] };
  const notes = {};
  const triggers = {};
  const renamed = new Map();
  const arrivals = [];
  const created = new Set();
  for (const file of stored.files ?? []) {
    if (!file?.filename) continue;
    const kind = file.kind ?? "image";
    const referenceOwner = castPresetOwner(file);
    let incoming;
    if (file.panels?.length) {
        // A file the library holds as a cutout (or a sheet) lands as the plate
        // it is: one reference whose panels carry the cut, the clicks and the
        // source pictures — the same entry a picker answer becomes. `kept` is
        // the panels themselves, so each keeps the narrowing it was stored with.
        const panels = file.panels.map((panel) => ({ ...panel,
          ...(panel.source_handle ? { handle: panel.source_handle } : {}) }));
        const picked = { path: file.filename, panels, takes: file.takes, ref_size: file.ref_size,
          reference_owner: referenceOwner };
        incoming = single
          ? S.plateEntry(picked, S.takenHandles(host), {
            kept: new Map(panels.filter((panel) => panel.handle).map((panel) => [panel.path, panel])),
          })
          : S.poolPlateEntry(picked, timeline);
        if (file.ref_size) incoming.ref_size = file.ref_size;
        file.panels.forEach((panel, index) => {
          for (const key of ["description", "usage_rules"]) {
            if (panel[key] !== undefined) incoming.panels[index][key] = String(panel[key]);
          }
        });
    } else {
        incoming = {
          handle: single ? S.nextHandle(host, kind) : S.nextPoolHandle(timeline, referenceOwner),
          kind,
          role: "reference",
          filename: file.filename,
          ref_size: file.ref_size ?? "max",
          ...(file.track ? { track: file.track } : {}),
          ...(S.takeOptions({ kind, role: "reference", track: file.track }).includes(file.takes)
            ? { takes: file.takes } : {}),
          ...(file.trim ? { trim: file.trim } : {}),
          ...(file.crop ? { crop: { ...file.crop } } : {}),
          ...(file.replacement_origin ? { replacement_origin: { ...file.replacement_origin } } : {}),
          ...(file.replacement_annotation ? { replacement_annotation: structuredClone(file.replacement_annotation) } : {}),
          ...(file.mods ? { mods: { ...file.mods } } : {}),
        };
    }
    incoming.reference_owner = referenceOwner;
    if (S.referenceRetentionMode(file)) incoming.retention_mode = S.referenceRetentionMode(file);
    for (const key of ["description", "usage_rules", "enabled", "crop", "replacement_origin", "replacement_annotation"]) {
      if (file[key] !== undefined) incoming[key] = structuredClone(file[key]);
    }
    S.inheritTake({ ...stored, takes: stored.takes ?? "person" }, file.slot, incoming);
    if (incoming.takes && incoming.panels?.length === 1 && !incoming.panels[0].takes) {
      incoming.panels[0].takes = incoming.takes;
    }
    const signature = castPresetSignature(incoming);
    let asset = [...host.assets, ...(single ? timeline.assets : [])].find((entry) =>
      entry.role === "reference" && entry.filename === file.filename && entry.kind === kind
      && castPresetSignature(entry) === signature);
    if (!asset) {
      asset = incoming;
      host.assets.push(asset);
      created.add(asset);
    }
    if (file.source_handle) renamed.set(file.source_handle, asset.handle);
    (file.panels ?? []).forEach((panel, index) => {
      if (panel.source_handle && asset.panels?.[index]?.handle) renamed.set(panel.source_handle, asset.panels[index].handle);
    });
    const claim = file.claim_handle ? renamed.get(file.claim_handle) ?? file.claim_handle : asset.handle;
    if (file.note) notes[claim] = String(file.note);
    if (file.trigger) triggers[claim] = String(file.trigger);
    arrivals.push(asset);
    // Each role can retain several files. See `cast.LIST_ROLES`.
    if (Array.isArray(slots[file.slot])) slots[file.slot].push(claim);
    else if (SUBJECT_SLOTS.includes(file.slot)) slots[file.slot] = claim;
  }
  const subject = {
    handle: freeSubjectHandle(stored.handle || "subject", timeline),
    takes: S.SUBJECT_TAKES.includes(stored.takes) ? stored.takes : "person",
    from: slots.from,
    ...(slots.motion.length ? { motion: slots.motion } : {}),
    ...(slots.voice.length ? { voice: S.voiceValue(slots.voice) } : {}),
    ...(slots.replaces.length ? { replaces: slots.replaces } : {}),
    ...(stored.description ? { description: String(stored.description) } : {}),
    ...(stored.usage_rules ? { usage_rules: String(stored.usage_rules) } : {}),
    ...(S.subjectFeatures(stored).length ? { features: S.subjectFeatures(stored) } : {}),
    ...(stored.replaces_what ? { replaces_what: String(stored.replaces_what) } : {}),
    ...(stored.replacement_reference_only ? { replacement_reference_only: true } : {}),
    ...(S.SUBJECT_MARKERS.includes(stored.relationship)
      ? { relationship: stored.relationship } : {}),
    ...(stored.seeded ? { seeded: true } : {}),
    ...(Object.keys(notes).length ? { notes } : {}),
    ...(Object.keys(triggers).length ? { triggers } : {}),
    ...(S.serializeWears(stored) ? { wears: S.serializeWears(stored) } : {}),
  };
  if (stored.handle) renamed.set(stored.handle, subject.handle);
  const rename = (text) => replaceOutsideDialogue(String(text ?? ""), /@([A-Za-z0-9_-]+)\b/g,
    (match, handle) => renamed.has(handle) ? `@${renamed.get(handle)}` : match);
  for (const key of ["description", "usage_rules", "replaces_what"]) {
    if (subject[key]) subject[key] = rename(subject[key]);
  }
  for (const key of ["notes", "triggers"]) {
    if (subject[key]) subject[key] = Object.fromEntries(Object.entries(subject[key])
      .map(([handle, text]) => [handle, rename(text)]));
  }
  for (const asset of arrivals) {
    if (!created.has(asset)) continue;
    for (const row of [asset, ...(asset.panels ?? [])]) {
      for (const key of ["description", "usage_rules"]) if (row[key]) row[key] = rename(row[key]);
    }
    const origin = asset.replacement_origin;
    if (!origin) continue;
    const available = [...host.assets, ...(single ? timeline.assets : [])];
    const source = available.find((entry) => entry.handle === renamed.get(origin.handle))
      ?? available.find((entry) => entry.filename === origin.filename && entry.kind === "video");
    asset.replacement_origin = { ...origin };
    if (source) asset.replacement_origin.handle = source.handle;
    else delete asset.replacement_origin.handle;
  }
  // A member kept before the rows existed gets them here, on the way into a
  // piece — the same repair `parseSubjects` does for a piece written then.
  S.seedSubject(subject);
  timeline.subjects.push(subject);
  S.normalizeReferenceOwners(timeline);
  return subject;
}

/** A whole roster restores exact file variants and missing-file warning state.
 * Reuse requires the complete canonical media settings, not merely a filename.
 * An unrelated existing target file is never relabelled or rewritten.
 */
function restoreRoster(snapshot, timeline) {
  const stored = structuredClone(snapshot);
  const members = stored.members ?? [], incoming = stored.assets ?? [];
  const host = (timeline.segments ?? []).length === 1 ? timeline.segments[0] : timeline;
  if (!Array.isArray(host.assets)) host.assets = [];
  const existing = S.castAssets(timeline);
  const used = new Set(), names = new Map(), imports = [];
  const taken = S.takenHandles({ assets: existing });
  const futureCast = { assets: existing, subjects: [], segments: timeline.segments ?? [] };
  const memberNames = new Map(members.map((member) => [member.handle, member.handle]));
  const targetNames = new Map();
  for (const member of members) {
    const handle = freeSubjectHandle(member.handle, futureCast);
    futureCast.subjects.push({ handle }); targetNames.set(handle, member.handle);
  }
  const reserve = (wanted) => {
    if (wanted && !taken.has(wanted)) { taken.add(wanted); return wanted; }
    for (let n = 1; ; n++) {
      const handle = `ref-${n}`;
      if (!taken.has(handle)) { taken.add(handle); return handle; }
    }
  };
  const referenceTokens = (assets) => {
    const tokens = new Map();
    for (const entry of assets) {
      const canonical = JSON.parse(S.serializeState({ ...S.emptyState(), assets: [entry] })).assets[0];
      tokens.set(entry.handle, JSON.stringify(pick(canonical, ["filename", "kind", "role", "track", "crop", "ref_size", "takes", "retention_mode"])));
      for (const panel of canonical.panels ?? []) tokens.set(panel.handle,
        JSON.stringify(pick(panel, ["filename", "crop", "rect", "points", "takes", "retention_mode"])));
    }
    return tokens;
  };
  const incomingTokens = referenceTokens(incoming);
  const signature = (asset, tokens, subjects) => {
    const canonical = JSON.parse(S.serializeState({ ...S.emptyState(), assets: [asset] })).assets[0];
    delete canonical.handle;
    if (canonical.replacement_origin) delete canonical.replacement_origin.handle;
    const rename = (text) => replaceOutsideDialogue(text, /@([\p{L}\p{N}_-]+)/gu, (word, handle) =>
      subjects.has(handle) ? `<member:${subjects.get(handle)}>` : tokens.has(handle) ? `<file:${tokens.get(handle)}>` : word);
    for (const key of ["description", "usage_rules"]) if (canonical[key]) canonical[key] = rename(canonical[key]);
    for (const panel of canonical.panels ?? []) {
      delete panel.handle;
      for (const key of ["description", "usage_rules"]) if (panel[key]) panel[key] = rename(panel[key]);
    }
    return JSON.stringify(canonical);
  };
  for (const original of incoming) {
    const tokens = referenceTokens(existing);
    let asset = existing.find((candidate) => !used.has(candidate)
      && signature(candidate, tokens, targetNames) === signature(original, incomingTokens, memberNames));
    if (!asset) {
      asset = structuredClone(original);
      asset.handle = reserve(original.handle);
      for (const panel of asset.panels ?? []) panel.handle = reserve(panel.handle);
      host.assets.push(asset);
    }
    used.add(asset); imports.push({ original, asset, reused: existing.includes(asset), seen: new Set([asset]) });
    if (original.handle) names.set(original.handle, asset.handle);
    (original.panels ?? []).forEach((panel, index) => {
      if (panel.handle && asset.panels?.[index]?.handle) names.set(panel.handle, asset.panels[index].handle);
    });
  }
  // A missing source must not bind to a different target asset of the same
  // handle. Keep it missing under a free name, and rebind only imported prose.
  const missing = new Set();
  for (const member of members) {
    for (const handle of [...S.subjectFiles(member), ...S.replacesOf(member)]) missing.add(handle);
  }
  for (const value of [...members, ...incoming]) {
    for (const token of JSON.stringify(value).matchAll(/@([\p{L}\p{N}_-]+)/gu)) {
      if (!memberNames.has(token[1])) missing.add(token[1]);
    }
  }
  for (const asset of incoming) if (asset.replacement_origin?.handle) missing.add(asset.replacement_origin.handle);
  for (const handle of missing) {
    if (!names.has(handle)) names.set(handle, taken.has(handle) ? reserve(null) : reserve(handle));
  }
  timeline.subjects = [];
  for (const member of members) {
    const handle = freeSubjectHandle(member.handle, timeline);
    names.set(member.handle, handle);
    timeline.subjects.push({ ...member, handle });
  }
  const rename = (text) => replaceOutsideDialogue(text, /@([\p{L}\p{N}_-]+)/gu,
    (token, handle) => names.has(handle) ? `@${names.get(handle)}` : token);
  // Even semantically equivalent annotations belong to the existing target.
  // If their literal text would change after rebinding, use a new copy instead.
  const reassign = (entry, copy) => {
    const { original, asset } = entry;
    used.delete(asset); used.add(copy); entry.seen.add(copy); entry.asset = copy;
    if (original.handle) names.set(original.handle, copy.handle);
    (original.panels ?? []).forEach((panel, index) => {
      if (panel.handle) names.set(panel.handle, copy.panels[index].handle);
    });
  };
  let remapped;
  do {
    remapped = false;
    const pending = [];
    for (const entry of imports) {
      if (!entry.reused) continue;
      const { original, asset } = entry;
      const unchanged = (candidate) => ![original, ...(original.panels ?? [])].some((row, index) => {
        const target = index ? candidate.panels?.[index - 1] : candidate;
        return ["description", "usage_rules"].some((key) => row[key] && rename(row[key]) !== target?.[key]);
      }) && (!original.replacement_origin?.handle
        || (names.get(original.replacement_origin.handle) ?? original.replacement_origin.handle) === candidate.replacement_origin?.handle);
      if (unchanged(asset)) continue;
      // Reapplying a roster may find its already-rebound copy after an older,
      // equivalent target variant. Prefer the exact current binding. Each
      // candidate is visited once per source, so dependency cycles terminate.
      const tokens = referenceTokens(existing);
      const equivalent = existing.find((candidate) => !used.has(candidate) && !entry.seen.has(candidate)
        && signature(candidate, tokens, targetNames) === signature(original, incomingTokens, memberNames)
        && unchanged(candidate));
      if (!equivalent) {
        // Another imported annotation may still switch to its exact existing
        // copy later in this pass. Settle those mappings before deciding this
        // dependency needs a new file, or repeated apply grows needless copies.
        pending.push(entry);
        continue;
      }
      reassign(entry, equivalent);
      remapped = true;
    }
    if (!remapped) {
      for (const entry of pending) {
        const copy = structuredClone(entry.original);
        copy.handle = reserve(entry.original.handle);
        for (const panel of copy.panels ?? []) panel.handle = reserve(panel.handle);
        host.assets.push(copy); entry.reused = false;
        reassign(entry, copy);
        remapped = true;
      }
    }
  } while (remapped);
  for (const subject of timeline.subjects) {
    for (const slot of ["from", "motion", "replaces"]) {
      if (Array.isArray(subject[slot])) subject[slot] = subject[slot].map((handle) => names.get(handle) ?? handle);
      else if (typeof subject[slot] === "string") subject[slot] = names.get(subject[slot]) ?? subject[slot];
    }
    if (S.voiceOf(subject).length) subject.voice = S.voiceValue(S.voiceOf(subject).map(handle => names.get(handle) ?? handle));
    for (const key of ["description", "usage_rules", "replaces_what"]) subject[key] = rename(subject[key]);
    for (const key of ["notes", "triggers"]) {
      if (subject[key]) subject[key] = Object.fromEntries(Object.entries(subject[key])
        .map(([handle, text]) => [names.get(handle) ?? handle, rename(text)]));
    }
  }
  for (const { original, asset } of imports) {
    for (const key of ["description", "usage_rules"]) if (original[key]) asset[key] = rename(original[key]);
    (original.panels ?? []).forEach((panel, index) => {
      for (const key of ["description", "usage_rules"]) {
        if (panel[key] && asset.panels?.[index]) asset.panels[index][key] = rename(panel[key]);
      }
    });
    if (original.replacement_origin) {
      asset.replacement_origin = { ...original.replacement_origin };
      if (names.has(original.replacement_origin.handle)) asset.replacement_origin.handle = names.get(original.replacement_origin.handle);
    }
  }
  S.normalizeReferenceOwners(timeline);
  return names;
}

// Only text imported in this apply operation is rebound. Roster-only does not
// rewrite a user's existing prompts or another segment's authored fields.
function rebindPresetText(host, names) {
  const rewrite = (text) => replaceOutsideDialogue(text, /@([\p{L}\p{N}_-]+)/gu,
    (token, handle) => names.has(handle) ? `@${names.get(handle)}` : token);
  for (const key of S.CITING_FIELDS) {
    if (typeof host[key] === "string") host[key] = rewrite(host[key]);
  }
  rewriteCardGlobalLayers(host.global_overrides, rewrite);
  for (const key of Object.keys(host.prompt_sections ?? {})) host.prompt_sections[key] = rewrite(host.prompt_sections[key]);
  for (const block of host.retention_blocks ?? []) {
    if (block.type === "text") block.text = rewrite(block.text);
    if (block.type === "subject" && names.has(block.handle)) block.handle = names.get(block.handle);
  }
  if (Array.isArray(host.retention_overrides)) host.retention_overrides = host.retention_overrides.map((name) => names.get(name) ?? name);
  transformSpeechRangeMap(host, rewrite);
  for (const block of host.retention_blocks ?? []) transformSpeechRangeMap(block, rewrite);
  const refined = host.refined;
  transformSpeechRangeMap(refined, rewrite);
  for (const key of ["body", "soundscape", "music", "source"]) {
    if (typeof refined?.[key] === "string") refined[key] = rewrite(refined[key]);
  }
  for (const row of [refined?.sections, refined?.sources, refined?.replaced]) {
    for (const key of Object.keys(row ?? {})) row[key] = rewrite(row[key]);
  }
  for (const translation of Object.values(host.translations ?? {})) {
    transformSpeechRangeMap(translation, rewrite);
    translation.source = rewrite(translation.source);
    translation.text = rewrite(translation.text);
  }
}

/** The rewrite a preset's prompt section carries, where it may land.
 *
 *  A rewrite is written in one model's form — a still's is a description of a
 *  picture, a shot's is the video family's sections — so it only follows its
 *  prompt between two nodes of the same kind. Across that line the words land
 *  alone and the old rewrite goes, because it was of a prompt that is no
 *  longer in the box. */
function carriedRewrite(text, from, to = "video") {
  const side = from === "prestage" ? "prestage" : "video";
  if (side !== to || !text.refined || typeof text.refined !== "object") return null;
  return structuredClone(text.refined);
}

/** The widget accessor skips names the target does not declare. */
function applyRow(row, io) {
  for (const [name, value] of Object.entries(row ?? {})) {
    if (name !== "prestage_row_version") io.set(name, value);
  }
}

/**
 * Apply the chosen sections of a preset body to a parsed timeline, in place.
 *
 * The caller commits — which is what runs `syncTimeline` and writes the blob.
 */
export function applyToPiece(body, keys, timeline, io, { from = "piece" } = {}) {
  const chosen = new Set(keys);
  if (chosen.has("strip") && (timeline.segments ?? []).some(S.isHeld)) {
    throw new Error(t("Unlock the cards before replacing the timeline."));
  }

  if (chosen.has("look")) {
    const look = from === "prestage" ? (body.look?.still ?? body.look ?? {}) : body.look ?? {};
    Object.assign(timeline, lookDefaults(S.pieceFamily(timeline)), structuredClone(look));
    // Older timeline and rendered-video presets omitted the source to follow the clip or keyframe.
    if (from === "piece" && !Object.hasOwn(look, "aspect_source")) delete timeline.aspect_source;
  }
  if (chosen.has("weights")) {
    // Through `parseModels` rather than assigned: a stored block omits every
    // field at its default, and the state wants a full one. Read as the
    // *target's* family: the slot ids are the family's, so a block parsed
    // through H3's table onto an LTX 2.5 piece comes back empty. A pre-stage's
    // weights never reach here — `crossable` refuses the crossing.
    timeline.models = S.parseModels(body.weights ?? {}, S.pieceFamily(timeline));
  }
  if (chosen.has("speed")) {
    timeline.turbo = S.parseTurbo(body.speed?.turbo ?? null);
    applyRow(body.speed?.row, io);
  }
  if (chosen.has("prompt")) {
    const text = from === "prestage" ? (body.prompt?.still ?? body.prompt ?? {}) : body.prompt ?? {};
    timeline.prompt = text.prompt ?? "";
    timeline.soundscape = text.soundscape ?? "";
    timeline.music = text.music ?? "";
    timeline.refined = carriedRewrite(text, from);
    timeline.translations = normalizeTranslations(text.translations);
    for (const key of ["prompt_sections", "retention_blocks", "retention_overrides", "speech_ranges"]) {
      if (text[key] !== undefined) timeline[key] = structuredClone(text[key]);
      else delete timeline[key];
    }
  }
  if (chosen.has("style")) {
    applyPromptLead(timeline, body.style?.text);
  }
  if (chosen.has("loras")) {
    timeline.loras = JSON.parse(JSON.stringify(body.loras ?? []));
  }
  if (chosen.has("refs")) {
    // A piece's pool is references only — it has no single generation for a
    // keyframe to open, which is what a pre-stage's `init` is. Crossing from one
    // drops it rather than inventing a card to hang it on.
    const incoming = from === "prestage"
      ? (body.refs?.still?.assets ?? body.refs?.refs ?? []).filter((ref) => !ref.role || ref.role === "reference")
        .map((ref) => ({ ...ref, role: "reference" }))
      : (body.refs ?? []);
    timeline.assets = structuredClone(incoming).map((asset, index) => ({
      ...asset,
      role: "reference",
      handle: asset.handle ?? `ref-${index + 1}`,
    }));
  }
  if (chosen.has("cast")) {
    // Added, never assigned — see `addSubjectToPiece`. Applied after `refs`, so
    // a preset carrying both finds the pool it is meant to look in.
    const cast = castIntoPiece(body.cast, timeline);
    // A look casts itself into the sentence. Somebody cast from the roster is
    // written in by the `@` menu at the caret, because that is where you asked
    // for them; a style applied from the library comes from a window with no
    // caret in it, and the instruction "now go and type @lego_brickfilm" was the
    // whole of what used to happen. It leads, which is where a style has always
    // gone — and it is a chip, so it opens on a click and leaves when deleted.
    // The `/` menu casts the same member and writes the name where you typed it.
    if (cast?.takes === "style") {
      // Onto the prompt that is actually on screen. `addSubjectToPiece` already
      // draws this line for the look's picture — a piece of one shot keeps its
      // files on that shot rather than in a pool — and the sentence follows it:
      // a lone shot's prompt is the node's face, while the standing prompt of a
      // strip is the one every segment inherits.
      const host = (timeline.segments ?? []).length === 1 ? timeline.segments[0] : timeline;
      applyPromptLead(host, cast.handle, true);
    }
  }
  if (chosen.has("strip")) {
    const strip = body.strip ?? {};
    timeline.render = strip.render === "single" ? "single" : "chained";
    if (strip.audio_tail_s !== undefined) timeline.audio_tail_s = strip.audio_tail_s;
    for (const key of ["sound", "storyboard", "storyboard_hold", "storyboard_carries"]) {
      if (strip[key] !== undefined) timeline[key] = structuredClone(strip[key]);
      else delete timeline[key];
    }
    // Parsed back through the timeline reader, so every segment arrives in the
    // shape the editor builds rather than the shape the blob stores.
    const parsed = S.parseTimeline(JSON.stringify({
      ...JSON.parse(S.serializeTimeline(timeline)),
      segments: (strip.segments ?? []).map(setupSegment),
    }));
    timeline.segments = parsed.segments;
    timeline.segments.forEach((segment, index) => {
      segment.translations = normalizeTranslations(strip.segments?.[index]?.translations);
    });
  }
  if (chosen.has("subjects") && from === "piece" && Array.isArray(body.subjects?.members)) {
    const names = restoreRoster(body.subjects, timeline);
    if (chosen.has("prompt")) rebindPresetText(timeline, names);
    if (chosen.has("strip")) timeline.segments.forEach((segment) => rebindPresetText(segment, names));
  }
  return timeline;
}

/** Apply to one card of a strip, in place. The caller commits. */
export function applyToShot(body, keys, segment, io, { from = "shot", piece } = {}) {
  const chosen = new Set(keys);
  if (chosen.has("shot") && S.isHeld(segment) && S.isClip(body.shot)) {
    throw new Error(t("Unlock this card before replacing it with a clip."));
  }
  // A piece of one shot keeps its sentence, its files and its LoRAs on that
  // shot — the piece's own fields are the standing ones a strip shares, and on
  // a lone shot they are empty. Landing on a card, the lone shot is what the
  // piece *was*, so its fields stand in wherever the piece's say nothing;
  // without this a render taken back onto a card blanked the card's prompt.
  const lone = from === "piece" && body.strip?.segments?.length === 1 ? body.strip.segments[0] : null;
  if (lone && !S.isClip(lone)) {
    const said = (text) => Boolean((text?.prompt ?? "").trim() || text?.refined?.body);
    body = {
      ...body,
      prompt: said(body.prompt) ? body.prompt
        : pick(lone, ["prompt", "soundscape", "music", "refined", "translations",
          "prompt_sections", "retention_blocks", "retention_overrides", "speech_ranges"]),
      refs: (body.refs ?? []).length ? body.refs : (lone.assets ?? []),
      loras: [...(body.loras ?? []), ...(lone.loras ?? [])],
    };
  }

  if (chosen.has("prompt")) {
    const text = from === "prestage" ? (body.prompt?.still ?? body.prompt ?? {}) : body.prompt ?? {};
    segment.prompt = text.prompt ?? "";
    segment.soundscape = text.soundscape ?? "";
    segment.music = text.music ?? "";
    segment.refined = carriedRewrite(text, from);
    segment.translations = normalizeTranslations(text.translations);
    if (from === "shot" && Object.hasOwn(text, "global_overrides")) {
      delete segment.global_overrides;
      S.setCardGlobalOverrides(segment, text.global_overrides);
    }
    for (const key of ["prompt_sections", "retention_blocks", "retention_overrides", "speech_ranges"]) {
      if (text[key] !== undefined) segment[key] = structuredClone(text[key]);
      else delete segment[key];
    }
  }
  if (chosen.has("style")) {
    applyPromptLead(segment, body.style?.text);
  }
  if (chosen.has("loras")) {
    segment.loras = JSON.parse(JSON.stringify(body.loras ?? []));
  }
  if (chosen.has("refs")) {
    // The useful direction: a pre-stage's init becomes this card's start frame,
    // which is the whole reason the pre-stage sits to the left of the Creator.
    const incoming = from === "prestage"
      ? (body.refs?.still?.assets ?? [
          ...(body.refs?.init ? [{ ...body.refs.init, role: "first_frame", kind: "image" }] : []),
          ...(body.refs?.refs ?? []).map((ref) => ({ ...ref, role: "reference", kind: "image" })),
        ])
      : (from === "piece" ? (body.refs ?? []) : (body.refs ?? []));
    segment.assets = rehandle(structuredClone(incoming), { assets: [] });
  }
  if (chosen.has("shot")) {
    const shot = body.shot ?? {};
    if (shot.duration_s !== undefined) segment.duration_s = shot.duration_s;
    segment.checkpoint = shot.checkpoint ?? "auto";
    for (const flag of ["continue", "continue_audio"]) {
      segment[flag] = shot[flag] === true;
    }
    for (const key of ["continue_from", "feather", "feather_pin", "seam_restore", "seam_handoff", "seam_clown_source", "seam_audio_handoff", "seam_audio_frames",
                       "seam_join_match", "seam_diagnostics", "seam_preferences", "motion_fix", "merge",
                       "auto_duration", "face", "screens", "kind", "filename", "sound", "width", "height", "trim", "crop"]) {
      if (shot[key] === undefined) delete segment[key];
      // The blend is retargeted rather than copied: a preset is family-neutral
      // and a width is not, so the run this one names has to become the nearest
      // run the target's video VAE can encode standalone. Copied verbatim onto
      // another family it falls off the grid, and `S.feather` reads anything off
      // the grid as the classic single frame — a seam that quietly stops being
      // feathered, which is the failure the grid exists to prevent.
      else if (key === "feather") segment.feather = S.nearestFeather(shot.feather, piece);
      else segment[key] = structuredClone(shot[key]);
    }
    // An explicit legacy preset owns its off/default values too. It must not
    // inherit a pending machine-default snapshot from the blank card it fills.
    if (!segment.seam_preferences && !S.isClip(segment)) {
      S.applySeamDefaults(segment, S.seamPreferences(segment));
    }
    if (!S.isClip(segment)) {
      const baseline = S.seamPreferences(segment).clown_source;
      S.setSeamPreference(segment, "clown_source", baseline === S.CLOWN_PREVIOUS ? baseline : "");
    }
  }
  if (chosen.has("speed")) {
    applyRow(body.speed?.row, io);
  }
  return segment;
}

/** Apply to a PreStage state, in place. The caller commits. */
export function applyToPreStage(body, keys, state, io, { from = "prestage", setArch } = {}) {
  const chosen = new Set(keys);
  const legacy = from === "prestage" && (
    (body.weights?.arch === "minimax" && body.weights.minimax)
    || ["prompt", "look", "refs"].some((key) => Object.hasOwn(body[key] ?? {}, "still"))
  );
  const unsupported = (rows) => rows.some((a) => a.kind && a.kind !== "image");
  const rejectMedia = () => {
    throw new Error(t("This image model cannot use every reference in this preset. Apply without References and Cast roster."));
  };
  if (legacy) {
    const activeSection = { prompt: "prompt", refs: "refs", look: "look", loras: "prompt" };
    if ([...chosen].some((key) => activeSection[key] && !body[activeSection[key]]?.still)) {
      throw new Error(t("This older H3 preset did not save its active settings. Load only Weights or Speed, or open the original workflow."));
    }
    if (chosen.has("refs") && unsupported((body.refs?.still?.assets ?? []).filter((a) => a.enabled !== false))) {
      rejectMedia();
    }
    const request = { ...(body.prompt?.still ?? {}), ...(body.look?.still ?? {}),
      assets: body.refs?.still?.assets ?? [], loras: body.loras ?? [],
      screens: body.refs?.still?.screens ?? [] };
    const migrated = S.migratePreStage({ arch: "minimax", minimax: { request } });
    body = { ...body,
      look: pick(migrated, ["aspect", "short_edge", "neural"]),
      prompt: pick(migrated, ["prompt", "refined", "speech_ranges", "prompt_sections", "retention_blocks", "retention_overrides"]),
      refs: { refs: migrated.refs ?? [], screens: migrated.screens ?? [] },
    };
  }
  // Validate before applying any section; a video or voice must never be
  // relabeled as a picture during a cross-family preset import.
  const sourceMedia = from === "prestage" ? body.refs?.refs ?? [] : (Array.isArray(body.refs) ? body.refs : []);
  if ((from === "prestage" && chosen.has("refs") && unsupported(sourceMedia))
      || (chosen.has("subjects") && unsupported(body.subjects?.assets ?? []))
      || (chosen.has("cast") && unsupported(body.cast?.files ?? []))) {
    rejectMedia();
  }
  if (chosen.has("look")) {
    if (body.look?.aspect) state.aspect = body.look.aspect;
    if (body.look?.short_edge) {
      state.short_edge = body.look.short_edge;
      state.use_max_edge = false;
    }
    if (from === "prestage") state.neural = structuredClone(body.look?.neural ?? S.emptyPreStage().neural);
  }
  if (chosen.has("weights") && from === "prestage") {
    const arch = body.weights?.arch;
    if (arch && arch !== state.arch) {
      if (setArch && (S.preStageSampling(state.arch) || S.preStageSampling(arch))) setArch(arch);
      else state.arch = arch;
    }
    if (body.weights?.quality) state.quality = body.weights.quality;
    // Old video checkpoints are intentionally not interpreted as H3 Image weights.
    const models = body.weights?.models ?? {};
    state.models = S.parsePreStage(JSON.stringify({ arch: state.arch,
      models: legacy ? { ...state.models, ...models } : models })).models;
  }
  if (chosen.has("look") || chosen.has("weights")) state.short_edge = S.preStageEdgeFor(state.arch, state.short_edge);
  if (chosen.has("speed")) {
    if (!legacy) state.turbo = S.parsePreStageTurbo(body.speed?.turbo ?? null);
    if (from === "prestage" && S.preStageSampling(state.arch)?.exact_sigmas
        && typeof body.speed?.exact_image_sigmas === "boolean") {
      state.exact_image_sigmas = body.speed.exact_image_sigmas;
    }
    applyRow(S.upgradePreStageSampling(state.arch, body.speed?.row), io);
  }
  if (chosen.has("prompt")) {
    const text = body.prompt ?? {};
    state.prompt = text.prompt ?? "";
    state.refined = carriedRewrite(text, from, "prestage");
    state.speech_ranges = normalizeSpeechRangeMap(text.speech_ranges);
    for (const key of ["prompt_sections", "retention_blocks", "retention_overrides"]) {
      if (text[key] !== undefined) state[key] = structuredClone(text[key]); else delete state[key];
    }
  }
  if (chosen.has("style")) applyPromptLead(state, body.style?.text);
  if (chosen.has("loras")) state.loras = structuredClone(body.loras ?? []);
  if (chosen.has("refs")) {
    const frame = from === "prestage" ? body.refs?.init
      : sourceMedia.find((a) => a.kind === "image" && a.role === "first_frame");
    state.init = frame ? { ...structuredClone(frame), denoise: frame.denoise ?? S.PRESTAGE_DEFAULT_DENOISE } : null;
    state.refs = [];
    for (const ref of sourceMedia) {
      // A still preset restores its own list, including guides and references
      // kept when switching model editions. The editor reports any excess.
      if (from !== "prestage") {
        if (ref.role !== "reference" || ref.kind !== "image") continue;
        if (state.refs.length >= S.preStageMaxRefs(state)) break;
      }
      state.refs.push({ ...structuredClone(ref), handle: ref.handle || S.nextPreStageHandle(state),
        kind: ref.kind ?? "image", role: ref.role ?? "reference" });
    }
    if (from === "prestage") {
      const defaults = S.emptyPreStage();
      for (const key of ["ref_method", "ref_lora", "edit_first", "guide", "edition", "screens"]) {
        if (body.refs?.[key] !== undefined) state[key] = structuredClone(body.refs[key]);
        else if (defaults[key] !== undefined) state[key] = structuredClone(defaults[key]);
        else delete state[key];
      }
    }
  }
  if (chosen.has("cast")) {
    const piece = { assets: state.refs, subjects: state.subjects, prompt: state.prompt,
      ...(state.speech_ranges ? { speech_ranges: state.speech_ranges } : {}) };
    const cast = castIntoPiece(body.cast, piece);
    state.refs = piece.assets; state.subjects = piece.subjects;
    if (cast?.takes === "style") {
      state.prompt = piece.prompt;
      if (piece.speech_ranges) state.speech_ranges = piece.speech_ranges;
      applyPromptLead(state, cast.handle, true);
    }
  }
  if (chosen.has("subjects") && from === "prestage" && Array.isArray(body.subjects?.members)) {
    const piece = { assets: state.refs, subjects: state.subjects };
    const names = restoreRoster(body.subjects, piece);
    state.refs = piece.assets; state.subjects = piece.subjects;
    if (chosen.has("prompt")) rebindPresetText(state, names);
  }
  return state;
}

// ---- export / import --------------------------------------------------------
//
// The answer to the one real weakness of userdata storage: presets do not follow
// a workflow to another machine. Browser-side both ways — a Blob download and a
// file input — because nothing here needs the server.

export function exportPresets(rows, bodies) {
  const payload = {
    kind: "continuity.presets",
    version: PRESET_VERSION,
    presets: rows.map((row, index) => ({
      ...row, builtin: undefined, data: bodies[index] ?? {},
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = rows.length === 1
    ? `${rows[0].name.replace(/[^\w -]+/g, "_")}.continuity-preset.json`
    : "continuity.presets.json";
  link.click();
  URL.revokeObjectURL(url);
}

/** Read an exported file back in. Every preset lands as a new one — importing is
 *  not merging, and a preset that arrived twice is two presets rather than a
 *  silent overwrite of whichever one happened to share an id. */
export async function importPresets(file) {
  const payload = JSON.parse(await file.text());
  const incoming = Array.isArray(payload?.presets) ? payload.presets : [];
  if (!incoming.length) throw new Error(t("That file holds no presets."));
  const saved = [];
  for (const entry of incoming) {
    // A style is shipped, never stored: the Style tab draws the vendored atlas
    // and would not show a row that landed in the user's library beside it. A
    // file claiming one is skipped rather than imported into somewhere invisible.
    if (!entry?.data || !SCOPES.includes(entry.scope) || entry.scope === "style") continue;
    saved.push(await savePreset({
      name: entry.name ?? t("Untitled preset"),
      scope: entry.scope,
      note: entry.note ?? "",
      folder: entry.folder ?? "",
      data: entry.data,
      loraFamily: entry.loraFamily,
      // The card half is re-derived from the body rather than trusted from the
      // file — an export written by an older build may describe a card this one
      // draws differently, and the body is the part that has to survive.
      cover: entry.cover ?? null,
    }));
  }
  if (!saved.length) throw new Error(t("That file holds no presets this build understands."));
  return saved;
}
