import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { revealContent } from "./content-motion.js";
import { restrictionNote } from "./option-notes.js";
// The settings page: the preferences that belong to this ComfyUI rather than to
// a workflow. Opened from the rail's Settings tool, beside the Gallery.
//
// The line it draws is `settings.py`'s: a workflow says what the piece is, and
// this says how this machine writes it. Nothing here is saved into creator_data,
// so a `.json` shared with someone else renders the same shot at whatever
// quality their own copy of ComfyUI is set to.
//
// Every control writes through the moment it is touched — the same deal the LoRA
// manager has, and for the same reason: a page with a Save button has a state
// where what you see and what is stored disagree, and Done is then two different
// promises. Done here only closes.
//
// The server is the only copy. Nothing is cached between openings: the file can
// be edited by hand, and a page that showed a remembered value would be showing
// something the next render will not use.
//
// Each category has its own page. Changing the category only changes what is
// shown; controls still write through immediately, and their notes stay with
// the selected values.

import { el, icon, mountOverlay } from "./dom.js";
import { PROMPT_ACCENTS } from "./styles.js";
import { loadSettings, saveSettings, resetSettings, restoreSettingsPreferences, noteSettings, currentSettings, loadLatentCache,
         clearLatentCache, clearPickerPrefs, pickerPrefsHeld, clearLoraPrefs,
         loraPrefsHeld, neuralStatus, neuralCheck, neuralExtract, loadStorageLocation,
         changeStorageLocation, chooseStorageLocation, revealStorageLocation, outputRootLabel } from "./api.js";
import { vsaControls, persistVsa, vsaHelp } from "./vsa-controls.js";
import * as P from "./presets.js";
import * as S from "./state.js";
import { resetSettings as resetRefiner, resetRefinerChoices, settingsStored as refinerStored, agentSettings, openSettings as openModelSettings,
         saveSettings as saveRefiner, remoteStatus, saveRemote } from "./refine.js";
import { forgetLayout, layoutPrefsHeld } from "./fullscreen.js";
import { t, UI_LOCALES } from "./i18n.js";
import { VIDEO_HANDOFF_OPTIONS, TONE_OPTIONS, AUDIO_HANDOFF_OPTIONS, AUDIO_WINDOW_OPTIONS,
         DIAGNOSTIC_OPTIONS, videoSeamHelp, audioSeamHelp } from "./seam-help.js";
import { CLOCK_TOKENS, FRAME_TOKENS, cleanPrefix, folderOf, stemOf, examplePath,
         splitTokens, tokenLabel, tokenValues } from "./outputs.js";
import { DEFAULT_STILL_ARCH, FAMILIES, STILL_ARCHES, stillFamily } from "./manifest.js";
import { trackerPicture } from "./screens.js";
import { DEFAULT_STYLE, cleanStyle, colourOf } from "./screenspec.js";
import { storageProblem } from "./userdata.js";
import { AgentSettingsData } from "./agent-settings-data.js";
import { projectOwner } from "./project-scope.js";
import { clearExactPreviewCache, loadExactPreviewCache } from "./preview-cache.js";
import { HUNTER_DEFAULTS, HUNTER_COUNTS, HUNTER_RESOLUTIONS, HUNTER_AUDIO, HUNTER_STEP_PRESETS } from "./hunter-defaults.js";
import { SYSTEM_MONITOR_DEFAULTS, SYSTEM_MONITOR_FIELDS, SYSTEM_MONITOR_INTERVALS } from "./monitor-preferences.js";

const SAMPLING_STEP_OPTIONS = Array.from({ length: 200 }, (_, index) => ({ value: index + 1 }));

// libx264's own quality scale: lower is better and bigger, and six points is
// roughly double the file size. Four points on it, because the encoder's full
// 0–51 makes forty useless values as reachable as the four good ones — the size
// claims below all come off that one rule, so the rows cannot drift apart.
//
// `settings.py` decides what is *allowed* (the whole scale, so a hand-edited
// file is honoured); this decides what is *offered*.
const QUALITY = [
  { crf: 28, label: "Draft",
    note: "Smallest files, about half of Standard. Fine for checking timing; "
        + "banding shows up in dark gradients." },
  { crf: 23, label: "Standard",
    note: "What libx264 picks on its own, and what this pack wrote before the "
        + "setting existed." },
  { crf: 18, label: "Fine",
    note: "About twice the size of Standard. Hard to tell from the frames the "
        + "sampler handed over." },
  { crf: 14, label: "Archival",
    note: "About three times the size of Standard. Keeps the grain and fine "
        + "texture H.264 usually eats first." },
];

// The turbo lead-in, in steps: how much of a distilled render's opening is
// sampled on the base weights. `settings.py` decides what is allowed (up to
// four); these are the three answers worth clicking. Four is the default and
// the measured best: on an 8-hop strip the step at each cut fell from +2.86
// with it off to +0.98, and the texture ratchet fell with it.
// The motion fix's gate, as the line a shot has to clear rather than as a
// number: the two rows either side of the default sit against the two clips
// it was measured on (`derope.GATE` says which). Peak frame-to-frame change at
// thumbnail scale, 0-255.
const MOTION_GATE = [
  { value: 0, label: "Every shot",
    note: "No line. A calm shot is re-drawn too, and comes back sharper but "
        + "moving wrongly — measured on a fern stirring in a draught. For "
        + "trying the pass out, not for a strip." },
  { value: 1.5, label: "Gentle motion",
    note: "Under the fern. A walk, a turn of the head and a slow pan all go "
        + "through the pass; none of them has been measured there." },
  { value: 2.5, label: "Fast motion",
    note: "The default, between the two measured clips: a spinning kick reads "
        + "4.4, the fern 1.9." },
  { value: 4, label: "Fastest only",
    note: "Just under the kick. A brisk gesture is left alone, and a burst "
        + "slower than that kick may be too." },
];

// The screen tracker's key colours and marker patterns, each with what it was
// seen to do on the lab on 2026-09-30 — white against magenta on one seed,
// then plain green, which came out cleanest and is the default.
const TRACKER_COLOURS = [
  { value: "white", label: "White",
    note: "Came back flat and unclipped, and lights the hand the way a lit screen "
        + "does. White walls and paper compete, and the markers are what tell the "
        + "screen apart from them — so not with no markers." },
  { value: "magenta", label: "Magenta",
    note: "Throws a pink cast on the thumb and bezel, which the pass then has to "
        + "take back out, and H3 drew faint patterns inside it that carry onto the "
        + "content. For scenes full of white." },
  { value: "green", label: "Green",
    note: "The default, with no markers: the way a screen is shot on set, and the "
        + "cleanest on the lab. The brightest cast of the four, which the pass takes "
        + "back out; plants and green clothing compete." },
  { value: "blue", label: "Blue",
    note: "The weakest cast, and a cool one reads as ordinary screen light. Skies, "
        + "denim and blue light compete." },
];

const TRACKER_PATTERNS = [
  { value: "grid", label: "Grid",
    note: "Nine squares and four upward triangles: thirteen points to check the "
        + "fit against, and the triangles say which way is up when the device "
        + "turns." },
  { value: "plus", label: "Crosses",
    note: "A cross in each corner and a large plus in the middle, which holds up "
        + "best under motion blur. The same upside down, so a screen held upside "
        + "down is read the right way up." },
  { value: "none", label: "None",
    note: "The default. Just the colour, the way a screen is shot green on set. Nothing on it "
        + "for the model to draw slightly off, so nothing to leave a sliver of; "
        + "the screen is followed by its four edges, and a frame where something "
        + "covers more than one of them is filled in from the frames around it." },
];

const SCREEN_DEBUG = [
  { value: false, label: "Finished file",
    note: "One file, as a render always writes." },
  { value: true, label: "Also raw and overlay",
    note: "Two more files beside it: the render before the screens went in, "
        + "and what the pass saw — the new content's matte in green, what stayed "
        + "on top in red, and the screen it followed." },
];

const LEAD_IN = [
  { steps: 0, label: "Off",
    note: "The whole schedule runs on the distillation, which is what a turbo "
        + "render was before the lead-in existed. Fastest, and drifts the most "
        + "down a strip." },
  { steps: 2, label: "Two steps",
    note: "A quarter of the way there at 8 steps, for about a quarter of what "
        + "the distillation saved." },
  { steps: 4, label: "Four steps",
    note: "The default. Half of an 8-step schedule on the base weights, which is "
        + "where the seam step was measured smallest and the texture cleanest. "
        + "Costs those four steps at full speed." },
];

// How large the pack draws its own text, as the multiplier `--mmc-type` carries
// (styles/base.js). Four points, because a slider over a continuum of type sizes
// is a control you tune rather than choose — and there are only about four
// answers here: a step down, the sizes as drawn, and two steps up for a screen
// you are sitting further from than the person who drew them was.
//
// `settings.py` decides what is *allowed* (0.8 to 1.6, so a hand-edited file can
// go further); this decides what is *offered*.
const TEXT_SCALE = [
  { scale: 0.92, label: "Small",
    note: "A step down: more of a node face, a longer strip of takes, and a "
        + "little more of the picker's grid before it scrolls." },
  { scale: 1, label: "Default",
    note: "Every size in the pack as it was drawn." },
  { scale: 1.12, label: "Large",
    note: "The one to try first on a 4K screen at native resolution, where this "
        + "pack is drawn a step smaller than the rest of the desk." },
  { scale: 1.25, label: "Largest",
    note: "A quarter again. Reads across a room; a node face on the canvas holds "
        + "less before it scrolls, because the face is the size the graph gives "
        + "it and only what is inside it grows." },
];

// What the pack may wear. Two answers, not three: "follow" is right for almost
// everybody and is what the stylesheet does unaided, and the case for pinning is
// specific enough to name on its own row. There is no "light" — a light editor
// over a dark graph is the one combination nobody asks for, and offering it
// would only be symmetry for its own sake.
//
// The pin reaches the fullscreen editor and nothing else, which is not a
// limitation so much as the whole of where it makes sense: a node body sits
// inside a node ComfyUI draws in its own palette, so a dark body on a light desk
// is a dark island in a white card rather than a dark editor. The shell covers
// the viewport and has no such argument to lose.
//
// `settings.py` decides what is allowed; this decides what is offered, and here
// they happen to be the same two.
const THEMES = [
  { value: "follow", label: "Follow ComfyUI",
    note: "Every colour this pack draws comes from the palette in ComfyUI's own "
        + "Appearance settings, so the pack changes when the desk does — "
        + "including palettes you made yourself." },
  { value: "dark", label: "Dark in fullscreen",
    note: "Node faces still follow the palette, but the fullscreen editor keeps "
        + "a dark ground. For judging pictures: a frame read against white is "
        + "read against the wrong thing, which is why the tools that cut and "
        + "grade are dark." },
];

// How far the surfaces step off the ground. A tuned control rather than a chosen
// one, like the text scale, and for the same reason it is offered as a handful
// of points: the useful range is narrow and the difference between neighbouring
// points is visible on screen the moment you pick one.
const SURFACE_LIFT = [
  { lift: 0.6, label: "Flat",
    note: "The cards barely leave the ground. Quietest on a palette that already "
        + "has plenty of contrast of its own." },
  { lift: 1, label: "Default",
    note: "The ladder as drawn." },
  { lift: 1.4, label: "Raised",
    note: "The one to try on Github, Nord or Solarized, where the palette's own "
        + "contrast is low enough that the four surfaces read as two." },
  { lift: 1.8, label: "Highest",
    note: "Cards clearly apart from what they sit on. The most separation this "
        + "offers before they stop looking like they belong to it." },
];

export function openSettings() {
  const owner = projectOwner();
  return new Promise((resolve) => new SettingsPage(resolve, owner).mount());
}

/** A byte count in the unit that makes it legible: "640 KB", "820 MB", "4.2 GB".
 *  Down to kilobytes for the same reason the terminal lines go there — a store
 *  holding only sound references is not holding "0 MB". */
function said(bytes) {
  const kb = Number(bytes) / 1024;
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(1)} GB`;
  if (kb >= 1024) return `${Math.round(kb / 1024)} MB`;
  return `${Math.round(kb)} KB`;
}

// The two numbers the reference cache is bounded by. Both are magnitudes, and
// both are magnitudes nobody wants to the unit: the difference between keeping
// a reference 30 days and 31 is not a decision, and neither is 8 GB against 9.
// So the rails travel a list of stops rather than a range — a week, a month, a
// year; 8 GB, 16, 32 — and a value typed into the settings file by hand is
// sorted into the list rather than rounded away, which is the rule the quality
// tiers and the text scale already live by.
//
// Labels on some stops only. A rail carrying nine of them is a rail nobody
// reads; the unlabelled ones keep their tick, so the grid is still visible and
// still clickable.
const KEEP_STOPS = [
  { value: 1, label: "1 day" },
  { value: 7, label: "1 week" },
  { value: 30, label: "1 month" },
  { value: 90, label: "3 months" },
  { value: 365, label: "1 year" },
  // Last, not first: it is the largest answer to "how long", whatever the
  // number storing it happens to be.
  { value: 0, label: "Forever" },
];

const SIZE_STOPS = [
  { value: 0, label: "Off" },
  { value: 1 }, { value: 2, label: "2" }, { value: 4 },
  { value: 8, label: "8" }, { value: 16 }, { value: 32, label: "32" },
  { value: 64 }, { value: 128, label: "128" },
];

// What the step preview may be sized and squeezed to. The long edge in pixels,
// and the encoder's own quality scale. Both are the override node's numbers, so
// the ends of these rails are the ends of what it accepts.
const PREVIEW_PX_STOPS = [
  { value: 128, label: "128" }, { value: 256 }, { value: 384, label: "384" },
  { value: 512 }, { value: 640, label: "640" }, { value: 768 },
  { value: 1024, label: "1024" },
];
const PREVIEW_Q_STOPS = [
  { value: 40, label: "40" }, { value: 50 }, { value: 60, label: "60" },
  { value: 70 }, { value: 80, label: "80" }, { value: 90 }, { value: 100, label: "100" },
];

/** How long a retention reads. The offered stops have names; a hand-typed
 *  number is simply a number of days. */
function keepFor(days) {
  const named = { 0: "Forever", 1: "1 day", 7: "1 week", 30: "1 month",
                  90: "3 months", 365: "1 year" };
  return named[days] ? t(named[days]) : t("{days} days", { days: Number(days) });
}


/** What each preset scope is, in the words somebody deciding whether to keep it
 *  needs. Beside `SCOPE_LABEL` rather than in it: that one names a tab, and a
 *  tab is not a warning. */
const PRESET_ROW = {
  piece: { name: "Pieces",
           note: "Whole timelines you saved: the strip, the cast, the weights and "
               + "the settings that rendered them." },
  shot: { name: "Shots",
          note: "One card's worth — its prompt, its duration and its seam." },
  prestage: { name: "Pre-stages",
              note: "A still and the arch that made it." },
  cast: { name: "Cast",
          note: "People you kept, with the files they are built out of and every "
              + "feature written down about them." },
  style: { name: "Styles",
           note: "A look on its own, without the piece it came off — and the stars "
               + "on the shipped atlas." },
};

/** What each group is and who else it belongs to. The heading has to answer
 *  "where does this live" before a press can be an informed one. */
const GROUP_TITLE = {
  "The library": {
    title: "Preset library",
    note: "Everything you starred into the preset library. It is stored against "
        + "your ComfyUI user rather than in a workflow, so it follows you across "
        + "browsers — and nothing else carries it, which is why it is the half of "
        + "this page worth reading twice.",
  },
  "This browser": {
    title: "This browser",
    note: "Fullscreen panel and preview sizes saved in this browser.",
  },
  "User preferences": {
    title: "User preferences",
    note: "Saved per ComfyUI user in the selected data folder. A browser copy is kept for offline use.",
  },
  "This machine": {
    title: "This machine",
    note: "Files on this disk and settings this install renders by. Shared by "
        + "every workflow that opens here, and by nobody else.",
  },
};

/**
 * Everything this pack has written down, one row each.
 *
 * The list is the whole design. A settings page can only be honest about what
 * it is holding if it says so item by item — so each row reports what is
 * actually there before it offers to remove it, and a row with nothing behind
 * it is visibly inert rather than a button that would silently do nothing.
 *
 * `held` reads the inventory the page loaded; `remove` is the one that acts.
 * "Remove everything" below is nothing but this list run in order, which is why
 * there is no second description of what everything means.
 *
 * `group` is where it lives, because where a thing lives is what you need to
 * know before throwing it away: the library follows the ComfyUI user across
 * browsers, the browser rows are this machine's browser alone, and the machine
 * rows are files on this disk that a render reads.
 */
const STORED = [
  ...P.SCOPES.map((scope) => ({
    id: `preset:${scope}`,
    group: "The library",
    name: PRESET_ROW[scope].name,
    note: PRESET_ROW[scope].note,
    held: (kept) => kept.presets?.[scope] ?? 0,
    remove: () => P.deletePresets(scope),
  })),
  {
    id: "picker",
    group: "User preferences",
    name: "Picker stars and folders",
    note: "Starred files and the folder each picker tab opens on. Original files are unchanged.",
    held: (kept) => kept.picker ?? 0,
    remove: () => clearPickerPrefs(),
  },
  {
    id: "loras",
    group: "User preferences",
    name: "LoRA notes",
    note: "Stars, pinned versions, and the strength and trigger words each file "
        + "was last used at. The LoRAs themselves stay on the disk.",
    held: (kept) => kept.loras ?? 0,
    remove: () => clearLoraPrefs(),
  },
  {
    id: "layout",
    group: "This browser",
    name: "Workspace panel sizes",
    note: "Fullscreen, file browser and Agent panel sizes saved in this browser.",
    held: (kept) => kept.layout ?? 0,
    remove: () => forgetLayout(),
  },
  {
    id: "refiner",
    group: "This machine",
    name: "Refiner choices",
    note: "Which model rewrites a prompt and answers the chat room, at what "
        + "temperature, and any template or skill pinned to a family. The "
        + "server's address and key are their own row.",
    held: (kept) => (kept.refiner ? "set" : 0),
    remove: async () => resetRefiner(),
  },
  {
    id: "cache",
    group: "This machine",
    name: "Reference cache",
    note: "Encoded references kept between renders. Deleting them costs the next "
        + "render one encode each and changes nothing about what it produces.",
    held: (kept) => (kept.cacheBytes ? said(kept.cacheBytes) : 0),
    remove: () => clearLatentCache(),
  },
  {
    id: "remote",
    group: "This machine",
    name: "Remote refiner",
    note: "The endpoint the remote refiner calls and the key it calls with. The "
        + "key never leaves this machine, and this is how it goes.",
    held: (kept) => (kept.remote ? "set" : 0),
    remove: () => saveRemote("", ""),
  },
  {
    id: "settings",
    group: "This machine",
    name: "Settings",
    press: "Reset",
    note: "Quality, output folders, previews and appearance, back to what the "
        + "pack ships with.",
    // Always offered: there is no count of "how default" a settings file is,
    // and a page cannot honestly report one.
    held: () => true,
    remove: () => resetSettings(),
  },
];

// The two-answer settings, as the same shape the tables above have: a value,
// the word on the button, and the note the row shows while that answer is the
// one in force. The notes are the long form — a segment button carries a word,
// and the word alone ("Kept") never said what it was keeping or why.
const LORA_LOADERS = [
  { value: "vendored", label: "This pack",
    note: "Keeps the quantized checkpoint exactly as baked and runs each file as an "
        + "exact branch beside it. Ports adaLN between dense and curve checkpoints, "
        + "fuses a stack into one branch, and carries the per-file audio dial." },
  { value: "core", label: "ComfyUI",
    note: "What every published workflow runs on: each layer a file touches is "
        + "dequantized, patched and requantized with fresh rounding, so the base "
        + "under a LoRA is not quite the one you loaded and the same seed can land "
        + "on a different shot. Pick this to match a result made outside this pack." },
];

const LORA_CARD_METADATA = [
  { value: false, label: "Off",
    note: "Use model metadata for card titles and subtitles." },
  { value: true, label: "On",
    note: "Use same-stem .cm-info.json labels when available; otherwise show the file name and path." },
];

export const SEAM_HANDOFFS = VIDEO_HANDOFF_OPTIONS;

export function seamExplanation(kind, { title, lines, restrictions = [] }) {
  return el("aside", { class: "mmc-seam-explanation", "data-seam-help": kind,
    role: "note", "aria-live": "polite", "aria-atomic": "true" }, [
    el("div", { class: "mmc-seam-explanation-title", text: title }),
    ...lines.map((text) => el("p", { class: "mmc-seam-explanation-line", text })),
    ...restrictions.map((text) => restrictionNote(text)),
  ]);
}

const PLAYBACK = [
  { value: true, label: "Plays itself",
    note: "The finished clip starts playing and loops. Preview audio is controlled separately." },
  { value: false, label: "Waits for play",
    note: "The finished clip holds its first frame, still, with the browser's "
        + "controls to start it. For crowded canvases, where every looping clip is "
        + "a decoder running for nobody. The step preview keeps moving either way." },
];

const PREVIEW_AUDIO = [
  { value: "muted", label: "Muted by default",
    note: "Finished previews start muted. Use their video controls to enable sound. Moving the pointer does not change audio." },
  { value: "hover", label: "Sound on hover",
    note: "Finished previews play sound while the pointer is over the video. Moving away mutes them." },
];

const ADVANCED = [
  { value: false, label: "Standard",
    note: "The sampler row as most renders use it: the seed, the recipe, the step "
        + "count and the strengths. A control you have already set still shows its "
        + "pill — it is in force, so it stays visible." },
  { value: true, label: "Everything",
    note: "Adds each family's own last few controls — H3's low VRAM, fast math and "
        + "turbo lead-in, LTX's sampler pick and its noise curve — and the turbo "
        + "lead-in to this page. For the rows where the last few percent of speed, "
        + "of VRAM or of curve is worth a decision." },
];

const SHIFT_PILLS = [
  { value: false, label: "Hidden",
    note: "The row before the shifts arrived. A value away from the checkpoints' "
        + "own schedule — a turbo preset, a loaded workflow — still shows its "
        + "pill: it is in force, so it stays visible." },
  { value: true, label: "Shown",
    note: "Two stepper pills after the scheduler, for dialling the two schedules "
        + "by hand. A turbo LoRA's card may name the values it was distilled against." },
];

const REF_CACHE = [
  { value: true, label: "Keep",
    note: "A reference is encoded once and reused until its file, the canvas it "
        + "was encoded at, or the VAE changes. Editing the prompt, the seed, the "
        + "sampler or the other references reuses it." },
  { value: false, label: "Re-encode",
    note: "What every render did before this existed. For a box with no room "
        + "to spare." },
];

// A value the settings file holds that no button offers. It takes its own
// button rather than being rounded onto a neighbour: it is in force, so it has
// to be visible, and pressing another is how you leave it.
const CUSTOM_NOTE = "Set by hand in the settings file. Pick one of the others to leave it.";

// The index down the side, in page order. The keys are what `show()` and the
// tests address a group by.
const GROUPS = [
  { key: "output", label: "Output" },
  { key: "rendering", label: "Rendering" },
  { key: "nodes", label: "Nodes" },
  { key: "interface", label: "Interface" },
  { key: "agent", label: "Agent and Refiner" },
  // Last, and named for what it holds rather than for how it feels about it.
  // "Danger" would be a warning with nothing behind it yet — the gravity
  // belongs on the press, where the thing actually happens.
  { key: "data", label: "Stored data" },
];
// Match the server's editable sections. Storage inventories only expose their
// own file actions and never participate in a preferences reset.
const RESETTABLE_SECTIONS = new Set([
  "Video", "Renders", "Stills", "Seams", "New segment defaults", "Joint upscale",
  "Seed Hunter", "Character sheets", "New loop cards",
  "H3 sampling schedule", "H3 sparse video attention", "Passes", "Screens", "Node controls", "Preview",
  "System monitor", "New pre-stage", "Language", "Appearance", "Workspace", "Models and instructions", "Reference cache",
]);
let settingsPageId = 0;

function moveSettingsTab(event, index, tabs) {
  let next;
  const length = tabs.length;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % length;
  else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index + length - 1) % length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = length - 1;
  else return;
  event.preventDefault();
  event.stopPropagation();
  tabs[next].click();
  tabs[next].focus();
}

class SettingsPage {
  constructor(resolve, owner) {
    this.resolve = resolve;
    this.owner = owner;
    this.settings = null;   // until the server answers
    this.cache = null;      // what the reference cache is holding, once asked
    // What is stored, by row id, once the page has been read down to the
    // inventory. Null until then: the count reads every preset index on disk,
    // and a page opened to change the video quality has no business doing that.
    this.kept = null;
    this.sweeping = false;  // the "remove everything" pass, while it runs
    this.storage = null;
    this.storageLoading = false;
    this.storageBusy = false;
    this.storageNote = null;
    this.closed = false;
    // The DLSS 5 refiner's standing on this machine. Null until asked — the
    // answer hashes nothing, but it is a route, so it is asked once the page
    // has its settings and not before. `neuralBusy` names the press in flight
    // — "check" or "extract" — and `neuralNote` is what the last press said.
    this.neural = null;
    this.neuralBusy = null;
    this.neuralNote = null;
    this.problem = null;
    this.group = GROUPS[0].key;
    this.activeSections = new Map();
    this.sections = [];
    this.sectionLinks = [];
    this.id = `mmc-settings-${++settingsPageId}`;
  }

  mount() {
    this.page = el("div", { class: "mmc-set-page", id: `${this.id}-panel`,
      role: "tabpanel", tabindex: 0 });
    this.links = GROUPS.map((group, index) => el("button", {
      class: "mmc-set-ix", type: "button", id: `${this.id}-${group.key}`, role: "tab",
      "aria-controls": `${this.id}-category`,
      "aria-selected": group.key === this.group,
      tabindex: group.key === this.group ? 0 : -1,
      text: t(group.label),
      onclick: () => this.show(group.key),
      onkeydown: event => moveSettingsTab(event, index, this.links),
    }));
    this.sectionIndex = el("div", { class: "mmc-set-section-index", role: "tablist", "aria-orientation": "vertical" });
    this.sectionSelect = el("select", { class: "mmc-set-section-select", onchange: event => this.showSection(event.currentTarget.value) });
    this.category = el("div", { class: "mmc-set-category", id: `${this.id}-category`, role: "tabpanel" }, [
      el("div", { class: "mmc-set-section-rail" }, [this.sectionIndex, this.sectionSelect]),
      this.page,
    ]);
    // The problem line lives in the head: a page this long can have the
    // control that failed scrolled out of view, and a refusal that lands off
    // screen is a refusal nobody reads. The head is always there.
    this.said = el("div", { class: "mmc-set-problem", role: "status" });
    this.defaultsButton = el("button", { class: "mmc-pill mmc-set-all-defaults", type: "button",
      onclick: () => void this.restoreDefaults("all"),
    }, [icon("rewind", 14), el("span")]);
    // No Done: every control has already written through by the time it is
    // released, so there is nothing for a press to finish — the ✕ closes.
    this.modal = el("div", { class: "mmc-modal mmc-settings", role: "dialog", "aria-modal": "true",
      "aria-labelledby": `${this.id}-title` }, [
      el("div", { class: "mmc-modal-head" }, [
        el("span", { class: "mmc-set-title", id: `${this.id}-title`, text: t("Settings") }),
        this.said,
        el("button", { class: "mmc-close", type: "button", text: "✕", title: t("Close"),
          "aria-label": t("Close"), onclick: () => this.close() }),
      ]),
      el("div", { class: "mmc-set-body" }, [
        el("div", { class: "mmc-set-rail" }, [
          el("div", { class: "mmc-set-index", role: "tablist", "aria-orientation": "vertical",
            "aria-label": t("Settings categories") }, this.links),
          this.defaultsButton,
        ]),
        this.category,
      ]),
    ]);
    this.modal.style.position = "relative";

    this.overlay = el("div", {
      class: "mmc-overlay",
      onpointerdown: (event) => { if (event.target === this.overlay) this.close(); },
    }, [this.modal]);

    this.unmount = mountOverlay(this.overlay, () => this.close());
    this.onSharedSettings = (event) => {
      if (!this.settings || !event.detail) return;
      if (this.settings === event.detail) return;
      this.settings = event.detail;
      if (!this.modelSettingsClose) this.render();
    };
    document.addEventListener("continuity-settings-changed", this.onSharedSettings);
    this.render();
    this.load();
  }

  async load() {
    try {
      noteSettings(await loadSettings());
      this.settings = currentSettings();
    } catch (error) {
      this.problem = error;
    }
    this.render();
    // Separately, and never fatally: how much disk the reference cache is
    // holding is a thing the page reports, not a thing it needs to draw. An
    // older build with no such route leaves the line off rather than the page.
    try {
      this.cache = await loadLatentCache();
      this.render();
    } catch { /* the line stays absent */ }
  }

  /** Empty the reference cache, and say what that freed. */
  async clearCache() {
    this.problem = null;
    try {
      this.cache = await clearLatentCache();
    } catch (error) {
      this.problem = { error, action: "Could not clear the cache." };
    }
    this.render();
  }

  /**
   * Write one setting through, and take the server's answer over the click.
   *
   * Painted first so the button moves under the pointer, then corrected if the
   * reply disagrees. The correction is the point: a value the server refused
   * must not be left on screen looking chosen.
   */
  async set(patch) {
    this.problem = null;
    const request = saveSettings(patch);
    if (this.settings !== currentSettings()) {
      this.settings = currentSettings();
      this.render();
    }
    try {
      await request;
    } catch (error) {
      this.problem = error;
    }
    this.settings = currentSettings();
    this.render();
  }

  async restoreDefaults(section) {
    if (!this.settings || this.restoringDefaults || this.sweeping || this.storageBusy) return;
    this.restoringDefaults = true;
    this.problem = null;
    this.render();
    try {
      this.settings = await restoreSettingsPreferences(section);
      if (section === "all" || section === "Workspace") {
        forgetLayout();
        if (this.kept) this.kept.layout = layoutPrefsHeld();
      }
      if (section === "all" || section === "Passes") {
        this.neural = null;
        this.neuralNote = null;
      }
    } catch (error) {
      this.problem = error;
    } finally {
      this.restoringDefaults = false;
      if (!this.closed) {
        this.render();
        if (section === "all") this.defaultsButton.focus();
        else if (this.page.contains(document.activeElement) || document.activeElement === document.body) {
          Array.from(this.page.querySelectorAll(".mmc-set-section-defaults"))
            .find(button => button.dataset.section === section)?.focus();
        }
      }
    }
  }

  /** Show only the selected category; inventory counts are read on first entry. */
  show(key) {
    if (!GROUPS.some((group) => group.key === key)) return;
    const changed = this.group !== key;
    if (changed) {
      this.disarm();
      this.modelSettingsClose?.();
    }
    this.group = key;
    if (key === "data" && this.kept === null) this.takeStock();
    if (key === "data" && !this.storage && !this.storageLoading) this.loadStorage();
    if (key === "data" && !this.exactCache && !this.exactCacheLoading) void this.refreshExactCache();
    this.render();
    if (changed) {
      this.page.scrollTop = 0;
      if (this.settings) revealContent(this.page);
    }
  }

  /**
   * Count everything the inventory is about to offer to remove.
   *
   * Every reader is allowed to fail on its own: an install with no preset index
   * yet, a frontend with no userdata API, a server too old to answer for the
   * remote refiner. A row whose count could not be read says so and stays
   * pressable — the remove call is the one that decides, and it is idempotent.
   */
  async takeStock() {
    // Marked before the await so a second arrival does not count twice.
    this.kept = this.kept ?? false;
    const [presets, picker, loras, remote] = await Promise.all([
      P.presetCounts().catch(() => ({})),
      pickerPrefsHeld().catch(() => 0),
      loraPrefsHeld().catch(() => 0),
      remoteStatus({ force: true }).catch(() => ({ url: "", key_set: false })),
    ]);
    this.kept = {
      presets,
      picker,
      layout: layoutPrefsHeld(),
      loras,
      refiner: refinerStored(),
      cacheBytes: Number(this.cache?.bytes ?? 0),
      remote: !!(remote.url || remote.key_set),
    };
    this.render();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.modelSettingsClose?.();
    this.agentData?.close();
    this.closeCacheConfirm?.();
    clearTimeout(this.armTimer);
    document.removeEventListener("continuity-settings-changed", this.onSharedSettings);
    this.unmount();
    this.resolve();
  }

  // ---- render ---------------------------------------------------------------

  render() {
    // The inventory can be counted off an unmounted page (the tests do), and
    // there is nothing to draw it on then.
    if (!this.page) return;
    this.modal.querySelector(".mmc-set-title").textContent = t("Settings");
    const close = this.modal.querySelector(".mmc-close");
    close.setAttribute("title", t("Close"));
    close.setAttribute("aria-label", t("Close"));
    this.modal.querySelector(".mmc-set-index").setAttribute("aria-label", t("Settings categories"));
    this.sectionIndex.setAttribute("aria-label", t("Settings sections"));
    this.sectionSelect.setAttribute("aria-label", t("Settings sections"));
    if (this.problem && typeof this.problem === "object") {
      renderDiagnostic(this.said, this.problem.error ?? this.problem, {
        action: this.problem.action ?? (this.settings ? "Could not save settings." : "Could not read settings."),
      });
    } else this.said.textContent = localizeDiagnostic(this.problem);
    this.defaultsButton.lastElementChild.textContent = t("Defaults");
    this.defaultsButton.title = t("Restore all settings defaults");
    this.defaultsButton.disabled = !this.settings || Boolean(this.restoringDefaults || this.sweeping || this.storageBusy);
    this.category.setAttribute("aria-labelledby", `${this.id}-${this.group}`);
    this.modal.dataset.page = this.group;
    for (const [index, group] of GROUPS.entries()) {
      const selected = group.key === this.group;
      this.links[index].textContent = t(group.label);
      this.links[index].setAttribute("aria-selected", String(selected));
      this.links[index].tabIndex = selected ? 0 : -1;
    }
    if (!this.settings) {
      this.category.classList.add("is-loading");
      this.page.replaceChildren(el("div", { class: "mmc-set-wait", text: this.problem == null ? t("Reading settings…") : this.said.textContent }));
      return;
    }
    this.category.classList.remove("is-loading");
    if (this.neural === null && !this.neuralBusy) this.loadNeural();
    const cards = {
      output: () => [this.qualityCard(), ...this.folderCards()],
      rendering: () => [this.seamsCard(), this.seamDefaultsCard(), this.loopDefaultsCard(), this.hunterDefaultsCard(),
        this.jointUpscaleCard(), this.sheetDefaultsCard(), this.manualSigmasCard(), this.vsaCard(), this.passesCard(), this.screensCard()],
      nodes: () => [this.nodesCard(), this.previewCard(), this.systemMonitorCard(), this.prestageDefaultsCard()],
      interface: () => [this.languageCard(), this.interfaceCard(), this.workspaceCard()],
      agent: () => this.agentCards(),
      data: () => this.storedCards(),
    };
    const available = cards[this.group]();
    const sections = available.map(card => card.dataset.settingsSection);
    const remembered = this.activeSections.get(this.group);
    const current = sections.includes(remembered) ? remembered : sections[0];
    this.activeSections.set(this.group, current);
    this.paintSections(sections, current);
    const top = this.page.scrollTop;
    this.page.replaceChildren(this.groupBlock(this.group, [available[sections.indexOf(current)]]));
    this.page.scrollTop = top;
  }

  paintSections(sections, current) {
    if (sections.length !== this.sections.length || sections.some((title, index) => title !== this.sections[index])) {
      this.sections = sections;
      this.sectionLinks = sections.map((title, index) => el("button", {
        class: "mmc-set-section-link", type: "button", role: "tab", id: `${this.id}-section-${index}`,
        "aria-controls": this.page.id, onclick: () => this.showSection(title),
        onkeydown: event => moveSettingsTab(event, index, this.sectionLinks),
      }));
      this.sectionIndex.replaceChildren(...this.sectionLinks);
      this.sectionOptions = sections.map(title => el("option", { value: title }));
      this.sectionSelect.replaceChildren(...this.sectionOptions);
    }
    this.sectionLinks.forEach((link, index) => {
      const title = sections[index];
      const selected = title === current;
      const label = t(title);
      if (link.textContent !== label) {
        link.textContent = label;
        this.sectionOptions[index].textContent = label;
      }
      link.setAttribute("aria-selected", String(selected));
      link.tabIndex = selected ? 0 : -1;
    });
    this.sectionSelect.value = current;
    this.page.setAttribute("aria-labelledby", this.sectionLinks[sections.indexOf(current)].id);
  }

  showSection(title) {
    if (!this.sections.includes(title) || title === this.activeSections.get(this.group)) return;
    this.disarm();
    this.modelSettingsClose?.();
    this.activeSections.set(this.group, title);
    this.page.scrollTop = 0;
    this.render();
    revealContent(this.page);
  }

  // ---- output ---------------------------------------------------------------

  qualityCard() {
    const crf = this.settings.video_crf;
    return this.card("Video", [this.row({
      key: "video_crf",
      name: "Video quality",
            ...this.segment({
        options: QUALITY.map((tier) => ({ value: tier.crf, label: tier.label, note: tier.note })),
        value: crf,
        // The real encoder value, on every button. The rest of this pack shows
        // the exact filename and the exact pixel size under the friendly word;
        // a quality control that said only "Fine" would be the one place in it
        // that asks you to take an adjective on trust.
        shown: (value) => t("crf {crf}", { crf: value }),
        also: "MP4, H.264, 8-bit 4:2:0, whatever workflow made it. Six crf points is "
            + "roughly double the size. Needs ComfyUI 0.29 or newer.",
        apply: (value) => this.set({ video_crf: value }),
      }),
    })]);
  }

  /**
   * Where each family files what it makes: a card per shelf, a row per family.
   *
   * It was one row per *kind* until families arrived, and that was the bug: an
   * LTX 2.5 piece wrote `minimax/renders/H3_00021_.mp4` — the wrong shelf and
   * somebody else's name on the file. A render lands somewhere because of what
   * rendered it, so the question is asked once per family, and the families
   * come off the catalog rather than a list here: a new one gets its row by
   * existing, and gets it filled with the default the save node will use,
   * because that default is served in its manifest.
   *
   * This used to be a pill on every node, which meant every node was a place
   * the answer could differ and a shared workflow arrived carrying somebody
   * else's folder names. It is one answer per family per machine now.
   *
   * `kind` is which half of the family's `output` block holds its default —
   * H3 is in both cards and its two defaults are different folders, so the
   * fallback has to be read per card and not per family.
   */
  folderCards() {
    const shelf = (title, key, kind, extension) => {
      const families = FAMILIES.filter((family) => family.produces.includes(kind));
      return this.card(title, families.map((family) => this.folderRow(
        key, family.id, family.label, family.output?.[kind] ?? "", extension)));
    };
    return [
      shelf("Renders", "video_prefix", "video", "mp4"),
      shelf("Stills", "image_prefix", "still", "png"),
    ];
  }

  // ---- rendering ------------------------------------------------------------

  hunterDefaultsCard() {
    const settings = { ...HUNTER_DEFAULTS, ...this.settings.hunter_defaults };
    const steps = (key, name) => this.row({ key: "hunter_defaults." + key, name,
      ...this.stepper({ options: SAMPLING_STEP_OPTIONS, value: settings[key],
        apply: value => this.set({ hunter_defaults: { [key]: value } }) }),
    });
    const choice = (key, name, values) => this.row({ key: "hunter_defaults." + key, name,
      ...this.segment({ options: values.map(([value, label]) => ({ value, label })), value: settings[key],
        apply: value => this.set({ hunter_defaults: { [key]: value } }) }),
    });
    const subhead = name => el("h3", { class: "mmc-set-subhead", text: t(name) });
    return this.card("Seed Hunter", [
      this.row({ key: "hunter_defaults.recommended", name: "Recommended steps",
        control: el("div", { class: "mmc-set-seg-row", role: "group", "aria-label": t("Recommended steps") },
          HUNTER_STEP_PRESETS.map(([name, preview, final]) =>
            el("button", { type: "button", class: "mmc-set-seg-opt",
              "aria-pressed": settings.candidate_steps === preview && settings.final_steps === final,
              text: t("{name} · {preview} / {final}", { name: t(name), preview, final }),
              onclick: () => this.set({ hunter_defaults: { candidate_steps: preview, final_steps: final } }),
            }))),
      }),
      subhead("Candidate generation"),
      choice("count", "Candidates", HUNTER_COUNTS.map(value => [value, String(value)])),
      choice("short_edge", "Preview resolution", HUNTER_RESOLUTIONS),
      steps("candidate_steps", "Steps per candidate"),
      subhead("Finalization"),
      steps("final_steps", "Finalization steps"),
      choice("final_audio_mode", "Final audio", HUNTER_AUDIO),
    ], "These defaults start new hunts. Each card can override the values before it queues work.");
  }

  sheetDefaultsCard() {
    const settings = this.settings.sheet_defaults ?? {};
    return this.card("Character sheets", [
      this.row({ key: "sheet_defaults.megapixels", name: "Sheet resolution",
        ...this.segment({ value: settings.megapixels ?? 16,
          options: [4, 8, 16].map(value => ({ value, label: value + " MP" })),
          apply: value => this.set({ sheet_defaults: { megapixels: value } }) }),
      }),
      this.row({ key: "sheet_defaults.steps", name: "Sampling steps",
        ...this.stepper({ options: SAMPLING_STEP_OPTIONS, value: settings.steps ?? 8,
          apply: value => this.set({ sheet_defaults: { steps: value } }) }),
      }),
    ], "These settings apply the first time you open a new character sheet.");
  }

  loopDefaultsCard() {
    const settings = this.settings.loop_defaults ?? {};
    return this.card("New loop cards", [
      this.row({ key: "loop_defaults.prompt_mode", name: "Loop prompt mode",
        ...this.segment({ value: settings.prompt_mode ?? "manual", options: [
          { value: "manual", label: "Direct input" }, { value: "auto", label: "Auto" },
        ], apply: value => this.set({ loop_defaults: { prompt_mode: value } }) }),
      }),
      this.row({ key: "loop_defaults.duration_s", name: "Direct input duration",
        ...this.stepper({ value: settings.duration_s ?? 3, options: [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15].map(value => ({ value })),
          shown: value => t("{seconds} s", { seconds: value }),
          apply: value => this.set({ loop_defaults: { duration_s: value } }) }),
      }),
    ], "New loop cards start with these settings. Auto uses the timing calculated from the source clips.");
  }

  jointUpscaleCard() {
    const config = this.settings.joint_upscale ?? {};
    const adjust = (key, name, fallback, values, unit = "") => this.row({ key: "joint_upscale." + key, name,
      ...this.stepper({ value: config[key] ?? fallback, options: values.map(value => ({ value })),
        shown: value => String(value) + unit, apply: value => this.set({ joint_upscale: { [key]: value } }) }),
    });
    return this.card("Joint upscale", [
      this.row({ key: "joint_capture", name: "Keep full latents for new H3 takes",
        ...this.segment({ value: this.settings.joint_capture ?? true,
          options: [{ value: false, label: "Off" }, { value: true, label: "On" }],
          apply: value => this.set({ joint_capture: value }) }) }),
      this.row({ key: "joint_upscale.scale", name: "Upscale factor",
        ...this.segment({ value: config.scale ?? 2, options: [1.5, 2].map(value => ({ value, label: value + "×" })),
          apply: value => this.set({ joint_upscale: { scale: value } }) }) }),
      adjust("steps", "Upscale sampling steps", 6, [2, 4, 6, 8, 12, 16, 24, 32]),
      adjust("denoise", "Upscale denoise strength", 0.2, [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75]),
      adjust("window_seconds", "Sampling window length", 5,
        [3, 5, 8, 10, 15, 30, 60].filter(value => value > (config.overlap_seconds ?? 1.25)), " s"),
      adjust("overlap_seconds", "Window overlap length", 1.25,
        [0.5, 1, 1.25, 2, 3, 5, 8].filter(value => value < (config.window_seconds ?? 5)), " s"),
    ], "The entire video is upscaled in successive windows. A 5-second window processes the whole video from start to finish.");
  }

  manualSigmasCard() {
    const enabled = this.settings.h3_manual_sigmas_enabled === true;
    const fallback = "1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0";
    const read = (text) => {
      const input = String(text).trim().replace(/^\[([\s\S]*)\]$/, "$1");
      const values = input.split(/[\s,;]+/).filter(Boolean).map(Number);
      const valid = values.length >= 2 && values.length <= 10001 && values.every((n, i) => Number.isFinite(n) && n >= 0
        && (i === 0 || n < values[i - 1])) && values.at(-1) === 0;
      return { values, valid };
    };
    const text = this.settings.h3_manual_sigmas ?? fallback;
    const count = el("div", { class: "mmc-set-card-foot", role: "status" });
    const showCount = (text) => {
      const { values, valid } = read(text);
      count.replaceChildren(valid
        ? document.createTextNode(t("{count} steps · {values} sigma values", { count: values.length - 1, values: values.length }))
        : restrictionNote(t("Enter decreasing nonnegative numbers, separated by commas, ending in 0.")));
    };
    const field = el("textarea", { class: "mmc-set-sigma-input", rows: 2, value: text,
      "aria-label": t("Manual sigma values"), spellcheck: false,
      style: { width: "100%", boxSizing: "border-box", resize: "vertical", minHeight: "64px", padding: "10px 12px" },
      oninput: (event) => showCount(event.target.value),
      onchange: (event) => this.set({ h3_manual_sigmas: event.target.value }),
    });
    showCount(text);
    return this.card("H3 sampling schedule", [this.row({ key: "h3_manual_sigmas_enabled", name: "Manual sigmas",
      ...this.segment({ options: [{ value: false, label: "Off" }, { value: true, label: "On" }], value: enabled,
        apply: (value) => this.set({ h3_manual_sigmas_enabled: value }),
      }), more: [field, count],
    })], "On: this list replaces the scheduler and sets the step count to the number of intervals. Off: your list is kept and the scheduler is used again. Pika uses its own 6-step list when manual sigmas are off.");
  }

  vsaCard() {
    return this.card("H3 sparse video attention", [vsaControls({
      config: this.settings.h3_vsa,
      details: this.settings.h3_vsa?.enabled || this.settings.advanced === true,
      onChange: (next, change) => {
        this.problem = null;
        const update = persistVsa(next, change);
        this.render();
        return update;
      },
      onError: (error) => { this.problem = localizeDiagnostic(error); this.render(); },
    }), vsaHelp()]);
  }

  /** New-card snapshots. Existing cards change only through their own controls. */
  seamsCard() {
    const profile = S.seamPreferences({ seam_preferences: this.settings.seam_defaults });
    const handoff = S.defaultSeamHandoff(profile, this.settings.seam_handoff);
    const leadIn = Number(this.settings.turbo_lead_in) || 0;
    const rows = [this.row({
      key: "seam_defaults.video_handoff", name: "Default video handoff",
      hint: "Copied only to new blank segments. Existing cards keep their own setting.",
      ...this.segment({ options: SEAM_HANDOFFS.filter(row => row.value !== "clown"), value: handoff,
        apply: (value) => this.set({ seam_defaults: { video_handoff: value } }),
      }),
    }), this.row({
      key: "seam_defaults.join_match", name: "Boundary tone correction · beta",
      ...this.segment({ options: TONE_OPTIONS, value: profile.join_match,
        apply: (value) => this.set({ seam_defaults: { join_match: value } }),
      }),
    }), this.row({
      key: "seam_defaults.level_lock", name: "Level Lock for new joins",
      ...this.segment({ options: [{ value: "auto", label: "Auto" }, { value: "off", label: "Off" }],
        value: this.settings.seam_defaults?.level_lock ?? "auto",
        apply: value => this.set({ seam_defaults: { level_lock: value } }),
      }),
    })];
    if (this.settings.advanced === true || leadIn > 0) {
      rows.push(this.row({ key: "turbo_lead_in", name: "Turbo lead-in",
        hint: "Opening steps with the turbo LoRA held off.",
        ...this.segment({
          options: LEAD_IN.map((row) => ({ value: row.steps, label: row.label, note: row.note })),
          value: leadIn,
          also: "Not extra steps: they come out of the count on the node. Only where "
              + "the turbo switch has engaged a LoRA — a checkpoint with the "
              + "distillation merged into its weights has none to hold off.",
          apply: (value) => this.set({ turbo_lead_in: value }),
        }),
        restriction: leadIn > 0 ? t("Turbo lead-in needs an active turbo adapter and more sampling steps than the lead-in. Pika sampling does not use it.") : null,
      }));
    }
    rows.push(seamExplanation("video", videoSeamHelp(handoff, profile.join_match)));
    const card = this.card("Seams", rows, "Copied only to new blank segments. Existing cards keep their own setting.");
    card.dataset.seamGroup = "video";
    return card;
  }

  seamDefaultsCard() {
    const profile = S.seamPreferences({ seam_preferences: this.settings.seam_defaults });
    const write = (key, value) => this.set({ seam_defaults: { [key]: value } });
    const help = seamExplanation("audio", audioSeamHelp(profile.audio_handoff,
      profile.audio_frames, profile.diagnostics));
    const duration = this.segment({ options: AUDIO_WINDOW_OPTIONS,
      value: profile.audio_frames > 0,
      apply: (value) => write("audio_frames", value ? 18 : 0),
    });
    const output = el("output", { text: profile.audio_frames
      ? t("{frames} frames", { frames: profile.audio_frames }) : t("Follow video blend") });
    const slider = el("input", { type: "range", min: 1, max: 96, step: 1,
      value: profile.audio_frames || 18, disabled: !profile.audio_frames,
      "aria-label": t("Default audio context length"),
      oninput: (event) => {
        const frames = Number(event.target.value);
        output.textContent = t("{frames} frames", { frames });
        help.replaceChildren(...seamExplanation("audio", audioSeamHelp(profile.audio_handoff,
          frames, profile.diagnostics)).childNodes);
      },
      onchange: (event) => write("audio_frames", Number(event.target.value)),
    });
    const card = this.card("New segment defaults", [
      this.row({ key: "seam_defaults.audio_handoff", name: "Audio handoff",
        ...this.segment({ options: AUDIO_HANDOFF_OPTIONS, value: profile.audio_handoff,
          apply: (value) => write("audio_handoff", value),
        }),
      }),
      this.row({ key: "seam_defaults.audio_frames", name: "Audio context length",
        control: el("div", { class: "mmc-set-seam-window" }, [duration.control,
          el("label", { class: "mmc-set-seam-window-slider" }, [slider, output])]),
        aside: "A separate audio window changes the amount of referenced sound without changing the video blend or its aligned end time.",
      }),
      this.row({ key: "seam_defaults.diagnostics", name: "Seam diagnostics",
        ...this.segment({ options: DIAGNOSTIC_OPTIONS, value: profile.diagnostics,
          apply: (value) => write("diagnostics", value),
        }),
      }), help,
    ], "Only new blank segments copy these values. Existing cards keep their settings until you choose Apply defaults in that card's seam settings.");
    card.dataset.seamGroup = "audio";
    return card;
  }

  /**
   * What a screen's tracker looks like: the placeholder the model is shown in
   * place of the content a screen should carry (`creator/screens`).
   *
   * Per machine rather than per card, because it says how this machine renders
   * a screen and not what the screen shows — and it still reaches the render:
   * the tracker is a reference picture and the prompt describes it, so a change
   * re-renders every shot with a screen in it. The picture in front of the
   * choices is the tracker exactly as the model will be handed it.
   */
  screensCard() {
    const style = cleanStyle(this.settings.screen_tracker ?? DEFAULT_STYLE);
    const set = (patch) => this.set({ screen_tracker: { ...style, ...patch } });
    // The colour buttons wear a swatch of what they pick.
    const swatch = (value) => {
      const [r, g, b] = colourOf(value).fill;
      return el("span", { class: "mmc-set-swatch", style: { background: `rgb(${r}, ${g}, ${b})` } });
    };
    // And above both rows, the tracker in force at a size it can be read at,
    // on a phone and on a laptop: what the model will be handed, which is the
    // thing the two rows are choosing.
    const specimen = el("div", { class: "mmc-set-trackers" }, [
      ...[["Smartphone", { width: 1080, height: 2340 }, 150],
          ["Laptop", { width: 1920, height: 1200 }, 184]].map(([label, size, long]) =>
        el("figure", { class: "mmc-set-tracker" }, [
          trackerPicture(style, size, long),
          el("figcaption", { text: t(label) }),
        ])),
      el("p", { class: "mmc-set-tracker-note",
                text: t("What the model is shown on a screen you are replacing. Your picture "
                      + "or clip goes on after the render, so its text stays sharp.") }),
    ]);
    return this.card("Screens", [
      specimen,
      this.row({
        key: "screen_tracker.colour",
        name: "Tracker colour",
        hint: "What the model draws on a screen you are replacing.",
        ...this.segment({
          options: TRACKER_COLOURS,
          value: style.colour,
          mark: swatch,
          also: "A second screen on the same shot takes the next colour along. Read "
              + "when a render is queued.",
          apply: (value) => set({ colour: value }),
        }),
      }),
      this.row({
        key: "screen_tracker.pattern",
        name: "Tracker markers",
        ...this.segment({
          options: TRACKER_PATTERNS,
          value: style.pattern,
          apply: (value) => set({ pattern: value }),
        }),
      }),
      this.row({
        key: "screen_debug",
        name: "Screen files",
        hint: "What a render with a screen in it writes.",
        ...this.segment({
          options: SCREEN_DEBUG,
          value: this.settings.screen_debug === true,
          also: "For finding out why a screen came out wrong. Read when a render is queued.",
          apply: (value) => this.set({ screen_debug: value }),
        }),
      }),
    ]);
  }

  /**
   * The passes a render may take on the way out: the motion fix's gate, which
   * loader puts an H3 piece's LoRAs on, and the DLSS 5 refiner's standing.
   *
   * The gate is a calibration — the two clips it was measured on are named in
   * the notes — and never hidden behind the advanced switch, since a card can
   * be asking for the pass while the number that decides whether it runs has
   * nowhere to be changed. The loader was measured 2026-09-13 on int8 ConvRot:
   * ComfyUI's requantizes every layer a file touches, so the same seed lands
   * on a different shot; the vendored stack keeps the bake.
   */
  passesCard() {
    const gate = Number(this.settings.motion_fix_abstain ?? 2.5);
    const loader = this.settings.lora_loader || "vendored";
    return this.card("Passes", [
      this.row({
        key: "motion_fix_abstain",
        name: "Motion fix",
        hint: "The motion a shot needs before the pass runs.",
        ...this.segment({
          options: MOTION_GATE,
          value: gate,
          shown: (value) => t("gate {value}", { value }),
          also: "Peak frame-to-frame change at thumbnail scale. Either way the pass "
              + "writes what it saw into the render history, so a card whose fix did "
              + "nothing says why.",
          apply: (value) => this.set({ motion_fix_abstain: value }),
        }),
      }),
      this.row({
        key: "lora_loader",
        name: "LoRA loader",
        ...this.segment({
          options: LORA_LOADERS,
          value: loader,
          also: "Read when a render is queued. The guide LoRA pass always uses "
              + "ComfyUI's loader, the one its files were published against.",
          apply: (value) => this.set({ lora_loader: value }),
        }),
      }),
      this.neuralRow(),
    ]);
  }

  /**
   * The DLSS 5 neural refiner: where it stands on this machine, and the two
   * presses that set it up.
   *
   * This row exists because of the support tail the refiner brings with it.
   * The weights live inside NVIDIA's own DLL and this pack ships none of it —
   * not the DLL, not the weights, not the extraction tool — so every install
   * goes: install the package, find the DLL, check it is the right build,
   * extract. Each of those can go wrong in a way nobody here can fix over an
   * issue, which is why every state of it is written on this page: what is
   * installed, what is not, whether the file at that path is the build the
   * decoder was verified against, and where the weights landed.
   */
  neuralRow() {
    const state = this.neural;
    const dll = this.settings.neural_dll ?? "";
    const busy = Boolean(this.neuralBusy);
    const checked = state?.dll ?? null;

    // The standing in two words beside the field, the whole of it on hover.
    const standing = state === null
      ? el("span", { class: "mmc-neural-line", text: t("Asking…") })
      : state.weights
        ? el("span", { class: "mmc-neural-line ok", text: t("Weights extracted, in {folder}/{file}.",
            { folder: state.folder, file: state.weights_file }) })
        : restrictionNote(t("Not extracted yet. They come out of your own {dll} (file version {version}) below.",
            { dll: state.dll_name, version: state.dll_version }));

    // The box is not re-rendered while it is typed in — that would drop the
    // caret — so the Check button's readiness is flipped by hand on input
    // rather than read off the render. The first version computed `disabled`
    // once from the empty box and nothing pasted in afterwards could enable it.
    let checkButton = null;
    const field = el("input", {
      type: "text", class: "mmc-neural-path", value: dll, spellcheck: "false",
      placeholder: t("…/Streamline/bin/x64/nvngx_dlssnr.dll"),
      "aria-label": t("Path to your nvngx_dlssnr.dll"),
      disabled: busy || null,
      oninput: (event) => {
        this.settings = { ...this.settings, neural_dll: event.target.value };
        if (checkButton) checkButton.disabled = busy || !event.target.value.trim();
      },
      onkeydown: (event) => {
        event.stopPropagation();
        if (event.key === "Enter") { event.preventDefault(); this.checkNeural(); }
      },
      onpaste: (event) => event.stopPropagation(),
    });

    const verdict = checked
      ? checked.supported
        ? el("div", { class: "mmc-neural-verdict ok", text: checked.verified
            ? t("This is the build upstream verified ({version}).", { version: state.dll_version })
            : t("Usable: {reason}", { reason: localizeDiagnostic(checked.reason) }) })
        : restrictionNote(localizeDiagnostic(checked.reason ?? "Not the supported build."))
      : null;

    const note = this.neuralNote
      ? this.neuralNote.ok
        ? el("div", { class: "mmc-neural-verdict ok", text: this.neuralNote.text })
        : restrictionNote(localizeDiagnostic(this.neuralNote.text))
      : null;

    // One press: Check until the file at the path is known to be the right
    // build, then Extract. Two buttons of which one is always disabled is a
    // row with a dead control on it.
    const extractable = Boolean(checked?.supported) && !busy;
    const action = extractable
      ? el("button", {
          class: "mmc-set-reset mmc-neural-extract",
          text: this.neuralBusy === "extract" ? t("Extracting…") : t("Extract weights"),
          title: t("Run the port's extraction over the DLL, locally, into {folder}.",
                   { folder: state?.folder ?? "models/dlss" }),
          onclick: () => this.extractNeural(),
        })
      : (checkButton = el("button", {
          class: "mmc-set-reset", text: this.neuralBusy === "check" ? t("Checking…") : t("Check"),
          disabled: busy || !dll.trim() || null,
          title: t("Hash the file and say whether it is the build the weights come out of."),
          onclick: () => this.checkNeural(),
        }));
    return this.row({
      key: "neural_dll",
      name: "Neural refiner (DLSS 5)",
      control: el("div", { class: "mmc-neural-field" }, [
          // The standing rides in the box after the path, the way the folder
          // fields carry their suffix: one box to the column's edge.
          el("div", { class: "mmc-neural-row" }, [field, action]),
          standing,
          verdict,
          note,
        ]),
      aside: t("Nothing of NVIDIA's ships with this pack: the weights are extracted "
            + "here from the DLL, which is never read again, and nothing is "
            + "downloaded. The code is the open-source port {upstream} "
            + "(Apache-2.0), carried in this pack at commit {commit}. Its figures — "
            + "within 0.005 of the driver on game renders — are its own, not this "
            + "pack's. Trained on game frames: expect strong results on figures and "
            + "faces, and odd ones on flat or abstract work.",
            { upstream: state?.upstream ?? "iamwavecut/MLX-DLSS",
              commit: (state?.commit ?? "").slice(0, 7) }),
    });
  }

  async loadNeural() {
    this.neuralBusy = "load";
    try {
      this.neural = await neuralStatus();
      if (this.neural.dll_path && !("neural_dll" in (this.settings ?? {}))) {
        this.settings = { ...this.settings, neural_dll: this.neural.dll_path };
      }
    } catch (error) {
      this.neural = { installed: false, weights: null, needs: String(error?.message ?? error) };
    } finally {
      this.neuralBusy = null;
      this.render();
    }
  }

  async checkNeural() {
    const path = (this.settings.neural_dll ?? "").trim();
    if (!path || this.neuralBusy) return;
    this.neuralBusy = "check";
    this.neuralNote = null;
    this.render();
    try {
      const checked = await neuralCheck(path);
      this.neural = { ...(this.neural ?? {}), dll: checked };
    } catch (error) {
      this.neuralNote = { ok: false, text: String(error?.message ?? error) };
    } finally {
      this.neuralBusy = null;
      this.render();
    }
  }

  async extractNeural() {
    const path = (this.settings.neural_dll ?? "").trim();
    if (!path || this.neuralBusy) return;
    this.neuralBusy = "extract";
    this.neuralNote = null;
    this.render();
    try {
      this.neural = await neuralExtract(path);
      this.neuralNote = { ok: true, text: t("Extracted. The refiner is ready; pills and the upscale bench "
                                           + "pick it up on their next open.") };
    } catch (error) {
      this.neuralNote = { ok: false, text: String(error?.message ?? error) };
    } finally {
      this.neuralBusy = null;
      this.render();
    }
  }

  /**
   * Whether a reference's latents are kept between renders, and the two
   * limits on the store.
   *
   * A generation caches on its whole request, so editing one word of the prompt
   * re-decodes and re-encodes every reference the shot cites — and a reference
   * does not know the prompt exists. Kept, they are encoded once per (file,
   * canvas, VAE) and the prompt is free to move. It cannot change what a render
   * produces, only how long it takes: the encoder rounds a reference's
   * presentation to 8 bits whether this is on or off, so a cached reference
   * and a freshly encoded one are the same tensors.
   *
   * The size row carries a gauge of what the store is *actually* holding,
   * which is the one thing on this page that is a reading rather than a
   * choice: a ceiling is a decision about a real number, and asking for it
   * without showing that number is asking somebody to guess.
   */
  cacheCard() {
    const on = this.settings.latent_cache !== false;
    const gb = Number(this.settings.latent_cache_gb ?? 8);
    const days = Number(this.settings.latent_cache_days ?? 30);
    const held = Number(this.cache?.bytes ?? 0);
    const rows = [this.row({
      key: "latent_cache",
      name: "Encoded references",
      hint: "Kept between renders.",
      ...this.segment({
        options: REF_CACHE,
        value: on,
        also: "Attaching a video or a cast member means pushing it through the VAE, "
            + "and on a large source that is most of the wait before sampling. Kept "
            + "beside your settings across restarts; only this page and the two "
            + "limits below ever remove one.",
        apply: (value) => this.set({ latent_cache: value }),
      }),
    })];
    if (on) {
      // Off, there is nothing on disk to age, and a live retention row beside
      // a store that holds nothing would be a control with no effect. It stays
      // on the page — it is still what would happen once there is — and goes
      // quiet.
      rows.push(this.row({
        key: "latent_cache_days",
        name: "Expire unread after",
        ...this.segment({
          options: KEEP_STOPS,
          value: days,
          disabled: gb <= 0,
          report: true,
          custom: (value) => keepFor(value),
          said: () => gb <= 0
            ? t("Nothing is written to disk to keep.")
            : days <= 0
              ? t("Only the size limit below ever drops one.")
              : null,
          apply: (value) => this.set({ latent_cache_days: value }),
        }),
        restriction: gb <= 0 ? t("Disk caching is off; the expiration period has no effect.") : null,
      }));
      const over = gb > 0 ? held - gb * 1024 * 1024 * 1024 : 0;
      const bound = this.stepper({
          options: SIZE_STOPS.map((stop) => ({ ...stop, label: stop.label ?? String(stop.value) })),
          value: gb,
          shown: (value) => (value ? t("{n} GB", { n: value }) : t("Off")),
          custom: (value) => String(value),
          warn: over > 0,
          said: () => gb <= 0
            ? t("Nothing is written to disk — this session only.")
            : over > 0
              ? t("Over by {size}; the next render drops that much.", { size: said(over) })
              : t("Nothing stored yet."),
          apply: (value) => this.set({ latent_cache_gb: value }),
      });
      // What the store is holding under that ceiling, beside the stepper.
      // Emptying it is the inventory's press, not a second one here.
      if (held > 0 && gb > 0) bound.reading = t("{held} held", { held: said(held) });
      rows.push(this.row({
        key: "latent_cache_gb",
        name: "Cache limit",
        ...bound,
      }));
    }
    return this.card("Reference cache", rows);
  }

  // ---- nodes ----------------------------------------------------------------

  /**
   * What the node faces offer, as opposed to what a render writes.
   *
   * The advanced switch is a length control, not a permission: nothing is
   * disabled and nothing is locked. And it never hides something that is on —
   * a lead-in that is set, a card already running low VRAM, keeps its pill
   * whatever this says. In force means visible, which is the same rule the
   * custom quality button and the shift pills live by, and it is what makes
   * turning this off a safe thing to do without checking what you had
   * switched on.
   *
   * The step preview is the only thing here that is not purely cosmetic — not
   * because it changes a render (it cannot; this is the picture you watch
   * while one happens) but because the frame has to *arrive*. It is a full-clip
   * animated WebP, re-encoded and sent on every sampling step, and a websocket
   * behind a reverse proxy has a frame cap: aiohttp's is 4 MiB and nothing
   * raises it by default. A frame over that does not arrive late — it takes
   * the socket down mid-render. So the default is the size a preview is
   * actually looked at rather than the override node's 1024.
   */
  nodesCard() {
    return this.card("Node controls", [
      this.row({
        key: "advanced",
        name: "Advanced controls",
        ...this.segment({
          options: ADVANCED,
          value: this.settings.advanced === true,
          also: "Nothing is locked either way. Open nodes pick the change up the next "
              + "time they redraw — closing this page is enough.",
          apply: (value) => this.set({ advanced: value }),
        }),
      }),
      this.row({
        key: "show_shift_pills",
        name: "Flow shift pills",
        hint: "H3's schedule clocks on the sampler row.",
        ...this.segment({
          options: SHIFT_PILLS,
          value: this.settings.show_shift_pills === true,
          also: "The values apply either way; this only decides who has to look at them.",
          apply: (value) => this.set({ show_shift_pills: value }),
        }),
      }),
    ]);
  }

  previewCard() {
    const px = Number(this.settings.preview_max_px ?? 640);
    const quality = Number(this.settings.preview_quality ?? 80);
    return this.card("Preview", [
      this.row({
        key: "autoplay_previews",
        name: "Preview playback",
        ...this.segment({
          options: PLAYBACK,
          value: this.settings.autoplay_previews !== false,
          apply: (value) => this.set({ autoplay_previews: value }),
        }),
      }),
      this.row({
        key: "preview_audio",
        name: "Preview audio",
        ...this.segment({
          options: PREVIEW_AUDIO,
          value: this.settings.preview_audio === "hover" ? "hover" : "muted",
          also: "For the node preview and fullscreen take review. Timeline card volume is set separately.",
          apply: (value) => this.set({ preview_audio: value }),
        }),
      }),
      this.row({
        key: "timeline_card_density",
        name: "Timeline card size",
        ...this.segment({
          options: [
            { value: "full", label: "Always large" },
            { value: "hover", label: "Expand on hover" },
            { value: "manual", label: "Expand with button" },
          ],
          value: this.settings.timeline_card_density ?? "full",
          apply: value => this.set({ timeline_card_density: value }),
        }),
      }),
      this.row({
        key: "timeline_header_visibility",
        name: "Timeline header visibility",
        ...this.segment({
          options: [
            { value: "always", label: "Always expanded" },
            { value: "hover", label: "Expand on pointer approach" },
          ],
          value: this.settings.timeline_header_visibility ?? "hover",
          apply: value => this.set({ timeline_header_visibility: value }),
        }),
      }),
      this.row({
        key: "preview_max_px",
        name: "Step preview size",
        hint: "Long edge of the frame sent each step.",
        ...this.stepper({
          options: PREVIEW_PX_STOPS.map((stop) => ({ value: stop.value, label: String(stop.value) })),
          value: px,
          shown: (value) => t("{n} px", { n: value }),
          custom: (value) => String(value),
          warn: px > 768,
          also: "It is a whole clip, re-encoded and sent every step, and a websocket "
              + "behind a proxy has a frame limit: a frame past it takes the "
              + "connection down mid-render rather than arriving late. Read when a "
              + "render is queued, by KJNodes' preview override or by the pack's own.",
          said: () => px > 768
            ? t("Larger than any box that shows it. Costs an encode and the bytes every step.")
            : px < 384
              ? t("Small and cheap. For a wire that drops long renders at anything larger.")
              : t("The long edge. The box that shows it is a node face, or the fullscreen dock."),
          apply: (value) => this.set({ preview_max_px: value }),
        }),
        restriction: px > 768 ? t("A step preview that exceeds the proxy's message limit can disconnect the live preview. Lower the size if this happens.") : null,
      }),
      this.row({
        key: "preview_quality",
        name: "Step preview quality",
        ...this.stepper({
          options: PREVIEW_Q_STOPS.map((stop) => ({ value: stop.value, label: String(stop.value) })),
          value: quality,
          custom: (value) => String(value),
          warn: quality >= 90,
          said: () => quality >= 90
            ? t("Near-lossless, and several times the bytes of 80 for a decode of a "
                + "half-finished latent.")
            : t("The encoder's own scale. 80 is what the override node picks unasked."),
          apply: (value) => this.set({ preview_quality: value }),
        }),
      }),
    ]);
  }

  systemMonitorCard() {
    const monitor = { ...SYSTEM_MONITOR_DEFAULTS, ...this.settings.system_monitor };
    const choice = (key, name, options) => this.row({
      key: "system_monitor." + key, name,
      ...this.segment({
        options, value: monitor[key],
        apply: value => this.set({ system_monitor: { [key]: value } }),
      }),
    });
    const toggles = [{ value: false, label: "Off" }, { value: true, label: "On" }];
    return this.card("System monitor", [
      choice("enabled", "Show system monitor", toggles),
      choice("style", "System monitor style", [
        { value: "bars", label: "Bars and numbers" },
        { value: "numbers", label: "Numbers only" },
      ]),
      choice("interval", "Refresh interval", SYSTEM_MONITOR_INTERVALS.map(value => ({
        value, label: t("{seconds} sec", { seconds: value }),
      }))),
      ...SYSTEM_MONITOR_FIELDS.map(([key, label]) => choice(key, label, toggles)),
    ], "Refreshes while the fullscreen preview is visible.");
  }

  // ---- interface ------------------------------------------------------------

  languageCard() {
    const language = UI_LOCALES.some((entry) => entry.id === this.settings.ui_locale)
      ? this.settings.ui_locale : "auto";
    const card = this.card("Language", [this.row({
      key: "ui_locale", name: "UI language",
      aside: "Follow system uses ComfyUI's locale or the browser language. Reopen other views to refresh their labels.",
      control: el("div", { class: "mmc-set-seg" }, [
        el("div", { class: "mmc-set-seg-row", role: "group", "aria-label": t("UI language") },
          UI_LOCALES.map((entry) => el("button", {
            type: "button", class: "mmc-set-seg-opt", "data-ui-locale": entry.id,
            "aria-pressed": entry.id === language,
            onclick: () => entry.id !== language && this.set({ ui_locale: entry.id }),
          }, [el("span", { class: "mmc-set-seg-in", text: entry.id === "auto" ? t(entry.label) : entry.label })]))),
      ]),
    })], "This node only. Prompt text and generation languages stay unchanged.");
    card.classList.add("mmc-set-language");
    return card;
  }

  /**
   * How the pack is drawn: how large its text is, which palette it wears, and
   * how far its surfaces step off the ground.
   *
   * The text size is one multiplier over every size in styles/ — see
   * `--mmc-type` in styles/base.js for why it is a multiplier and not a set of
   * named sizes. It is written onto the document out of `noteSettings`, so the
   * page you are setting it on resizes under the pointer. What moves with it is
   * the text and what holds text; what does not is the room around them and
   * the picture. That is the line between a text size and a magnifier, and the
   * browser already has a magnifier on Cmd +.
   *
   * The whole of this pack's colour derives from two of ComfyUI's own
   * variables — `--mmc-ground` and `--mmc-ink` — so following the desk costs
   * nothing and happens by itself. The colour row only exists for the case
   * following gets wrong: a light desk under a pack whose job is showing you a
   * picture. There is no "light" — a light editor over a dark graph is the one
   * combination nobody asks for.
   *
   * The separation is one multiplier over all four rungs of the surface ramp
   * (`--mmc-lift`). It is a setting rather than a constant because the ramp is
   * proportional to a palette's own contrast and some palettes have very
   * little: there is no one set of percentages right for a ground of #ffffff
   * and one of #073642.
   */
  interfaceCard() {
    const scale = Number(this.settings.text_scale) || 1;
    const theme = this.settings.theme === "dark" ? "dark" : "follow";
    const lift = Number(this.settings.surface_lift) || 1;
    const percent = (value) => `${Math.round(value * 100)}%`;
    return this.card("Appearance", [
      this.row({
        key: "lora_skip_metadata",
        name: "Skip model metadata in LoRA cards",
        ...this.segment({
          options: LORA_CARD_METADATA,
          value: this.settings.lora_skip_metadata === true,
          also: "Card labels only. LoRA loading, trigger words, detail metadata and local "
              + "thumbnails stay unchanged. Reopen the LoRA manager to apply changes.",
          apply: (value) => this.set({ lora_skip_metadata: value }),
        }),
      }),
      this.row({
        key: "text_scale",
        name: "Text size",
        ...this.segment({
          options: TEXT_SCALE.map((row) => ({ value: row.scale, label: row.label, note: row.note })),
          value: scale,
          // The number in force, on every button — the same promise the quality
          // row's crf makes. A percentage rather than the stored 1.12, because
          // "112%" is the one reading of a multiplier nobody has to be told how
          // to read.
          shown: percent,
          also: "Nothing of ComfyUI's moves with it, and this page moves as you "
              + "choose. For everything at once, including ComfyUI's chrome, use the "
              + "browser's zoom.",
          apply: (value) => this.set({ text_scale: value }),
        }),
      }),
      this.row({
        key: "theme",
        name: "Colour",
        hint: "This pack only.",
        ...this.segment({
          options: THEMES,
          value: theme,
          apply: (value) => this.set({ theme: value }),
        }),
      }),
      this.row({
        key: "surface_lift",
        name: "Surface separation",
        ...this.segment({
          options: SURFACE_LIFT.map((row) => ({ value: row.lift, label: row.label, note: row.note })),
          value: lift,
          shown: percent,
          apply: (value) => this.set({ surface_lift: value }),
        }),
      }),
      this.row({
        key: "prompt_accent", name: "Prompt section colour",
        aside: "Only prompt headers and their outer outlines, including What the model reads. Input borders and inner dividers stay unchanged.",
        control: this.promptAccentControl(),
      }),
    ]);
  }

  workspaceCard() {
    return this.card("Workspace", [
      this.row({ key: "whole_preview_initial", name: "Open whole preview with",
        ...this.segment({ options: [{ value: "saved", label: "Matching saved video" }, { value: "quick", label: "Ready clips in sequence" }],
          value: this.settings.whole_preview_initial ?? "saved", apply: value => this.set({ whole_preview_initial: value }),
        }),
      }),
      this.row({ key: "panel_layout", name: "Workspace panel sizes",
        hint: "Applies when you reopen a panel.",
        control: el("button", { class: "mmc-pill", type: "button", text: t("Reset"), disabled: !layoutPrefsHeld(),
          onclick: () => {
            forgetLayout();
            if (this.kept) this.kept.layout = layoutPrefsHeld();
            this.render();
          } }),
      }),
    ]);
  }

  prestageDefaultsCard() {
    const current = this.settings.prestage_default_arch;
    const arches = Object.keys(STILL_ARCHES);
    const select = el("select", { class: "mmc-project-field", "aria-label": t("Starting model"),
      onchange: event => this.set({ prestage_default_arch: event.target.value || null }),
    }, [el("option", { value: "", text: t("Default · {model}", { model: stillFamily(DEFAULT_STILL_ARCH).label }) }),
      ...arches.filter(arch => arch !== DEFAULT_STILL_ARCH).map(arch => el("option", { value: arch, text: stillFamily(arch).label }))]);
    select.value = arches.includes(current) && current !== DEFAULT_STILL_ARCH ? current : "";
    return this.card("New pre-stage", [this.row({ key: "prestage_default_arch", name: "Starting model", control: select })]);
  }

  agentCards() {
    this.agentData ??= new AgentSettingsData({ initialProjectId: this.owner?.session?.current?.id,
      settleProject: id => this.owner?.session?.current?.id === id ? this.owner.settle() : undefined,
    });
    const modelButton = (label, editor) => el("button", { type: "button", class: "mmc-pill", text: t(label),
      onclick: event => {
        this.modelSettingsClose?.();
        this.modelSettingsClose = openModelSettings(event.currentTarget, () => {}, undefined, () => {
          this.modelSettingsClose = null;
          if (!this.closed) this.render();
        }, { promptEditor: editor });
      } });
    const profile = agentSettings();
    const reset = el("button", { type: "button", class: "mmc-pill", text: t("Reset Refiner choices"),
      onclick: async () => {
        if (!reset.classList.contains("armed")) {
          this.disarm();
          reset.classList.add("armed");
          reset.textContent = t("Confirm reset");
          this.armTimer = setTimeout(() => this.render(), 5000);
          return;
        }
        this.disarm();
        reset.disabled = true;
        try { await resetRefinerChoices(); }
        catch (error) { this.problem = t("Not saved — {error}", { error: localizeDiagnostic(error) }); }
        if (!this.closed) this.render();
      } });
    const models = this.card("Models and instructions", [
      this.row({ key: "agent_model", name: "Agent", hint: "Uses the built-in Agent instructions.",
        control: modelButton("Agent model settings", true) }),
      this.row({ key: "refiner_model", name: "Refiner", hint: "Choose the refiner model, templates and skills.",
        control: el("div", { class: "mmc-storage-actions" }, [modelButton("Refiner settings", false), reset]) }),
      ...(profile.backend !== "chatgpt" ? [this.row({ key: "refiner.promptReplyTokens", name: "Agent reply limit",
        hint: "Maximum reply tokens for local and server models.",
        ...this.segment({ options: [2048, 4096, 6144, 8192].map(value => ({ value, label: String(value) })),
          value: profile.replyTokens, apply: promptReplyTokens => saveRefiner({ promptReplyTokens }),
        }),
      })] : []),
    ]);
    return [models, this.agentData.render("agent"), this.agentData.render("refine")];
  }

  promptAccentControl() {
    const selected = PROMPT_ACCENTS.find((entry) => entry.id === this.settings.prompt_accent) ?? PROMPT_ACCENTS[0];
    return el("div", { class: "mmc-set-prompt-colours" }, [
      el("div", { class: "mmc-set-prompt-swatches", role: "group", "aria-label": t("Prompt section colour") },
        PROMPT_ACCENTS.map((entry) => el("button", {
          type: "button", class: "mmc-set-prompt-swatch", "data-prompt-accent": entry.id,
          "aria-label": t(entry.label), title: t(entry.label), "aria-pressed": entry.id === selected.id,
          style: { "--swatch": entry.colour }, onclick: () => this.set({ prompt_accent: entry.id }),
        }, [el("span", { class: "mmc-set-prompt-check", "aria-hidden": true, text: "✓" })]))),
      el("span", { class: "mmc-set-prompt-colour-name", text: t(selected.label) }),
    ]);
  }

  // ---- folders --------------------------------------------------------------

  /**
   * One family's destination: its name, the field, and the line it resolves to.
   *
   * Written through on Enter or on leaving the field rather than on every
   * keystroke — the rest of the page writes on a click, and a click is finished
   * where a half-typed path is not. What is live is the *reading*: the line
   * under the field moves as you type, folder half dim and filename bright,
   * because a prefix is two things at once and "renders/H3" being a file called
   * H3 rather than a folder called H3 is the one surprise this page holds.
   *
   * The field is a token field, not a text box. `%year%` is core's spelling of
   * a token and it is a fine thing to *store*; it was a terrible thing to edit,
   * because eight loose characters in a text box can be typed into, split, and
   * half-deleted — which is how a field ends up reading `minima%sssyear%%month%x`
   * with no way to tell the typo from the token. Here each one is a single tile
   * wearing its plain word: the caret can sit either side of it and there is no
   * position inside it, so one Backspace takes the whole thing. What is stored
   * is unchanged, so `outputs.py` never learns about any of this.
   *
   * The token chips only exist while the field has focus — CSS, off
   * :focus-within — so the page at rest is a field per family and not eight
   * buttons per family.
   */
  folderRow(key, family, title, fallback, extension) {
    // The server fills a row for every family it knows, so the fallback is for
    // the one case it cannot: a settings file that predates this family. It is
    // the manifest's own default, which is what the save node would use.
    const stored = this.settings[key]?.[family] ?? fallback;
    const field = el("div", {
      class: "mmc-out-field",
      contenteditable: "true",
      role: "textbox",
      "aria-multiline": "false",
      spellcheck: "false",
      "aria-label": t("{title} — folder and filename prefix", { title }),
      onkeydown: (event) => {
        event.stopPropagation();
        // The box is one line. Enter finishes it rather than growing it a
        // second one the path could never hold.
        if (event.key === "Enter") { event.preventDefault(); field.blur(); }
        if (event.key === "Escape") { write(stored); field.blur(); }
      },
      onpaste: (event) => {
        // Plain text, and not the graph's. ComfyUI's own paste listener decides
        // an event is "on the canvas" by asking whether the target is an input
        // or a textarea — a contenteditable is neither — and it never looks at
        // defaultPrevented, so a Ctrl+V in here would also deal out the last
        // copied nodes. The prompt box carries the long version of this note.
        event.preventDefault();
        event.stopPropagation();
        // A path is one line: whatever shape the clipboard's newlines were in,
        // they arrive here as the spaces `cleanPrefix` will then refuse out loud.
        const text = (event.clipboardData?.getData("text/plain") ?? "").replace(/\s+/g, " ");
        insert(text);
      },
      // A contenteditable has no `change`; leaving it is the whole commit.
      onblur: () => commit(),
    });
    const problem = el("div", { class: "mmc-out-problem" });
    const example = el("span", { class: "mmc-out-ghost" });
    const root = el("span", { class: "mmc-out-ghost mmc-out-root", text: outputRootLabel() });
    /**
     * Back to the folder this family ships with.
     *
     * On the row rather than on the tab, because the default is per family and
     * per shelf — H3 files into two of them and they are two different folders,
     * so there is no one path a single button could mean. It says which one it
     * means anyway: the path is in the title, since "default" names nothing on
     * its own and this is the last chance to read it before it lands.
     *
     * Only up while the row is off its default. A control that does nothing is
     * worse than no control, and five rows sitting at their defaults would
     * otherwise carry five buttons that all decline to do anything.
     */
    const reset = el("button", {
      class: "mmc-set-reset",
      text: t("Reset"),
      title: t("Back to {path}", { path: fallback }),
      onclick: () => { write(fallback); commit(); },
    });

    /** The stored string the field currently spells. Walks rather than reading
     *  textContent: a tile's text is the plain word, and the token is what has
     *  to come out. Anything the browser wrapped the content in on the way past
     *  is walked through — a wrapper's text belongs to the path too. */
    const read = (parent = field) => {
      let text = "";
      for (const node of parent.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) text += node.nodeValue;
        else if (node.dataset?.token) text += node.dataset.token;
        else if (node.tagName !== "BR") text += read(node);
      }
      return text;
    };

    /** Draw a stored string: literal text as text, every token as one tile. */
    const write = (text) => {
      field.replaceChildren(...splitTokens(text).map((part) => (part.token
        ? el("span", {
            class: "mmc-out-tile",
            contenteditable: "false",
            "data-token": part.token,
            text: tokenLabel(part.token),
          })
        : document.createTextNode(part.text))));
    };

    /**
     * Where the caret is as an offset into `read()`, or null if it is not in
     * here. An offset survives the rebuild a node does not — which is the only
     * reason the field can be redrawn from its string under someone's fingers.
     *
     * The walk mirrors `read`'s, because it is the same string being counted,
     * and it has to be a walk for the same reason: the browser is free to wrap
     * what is in here, and a caret inside a wrapper is still a caret in the
     * path. The container is the *parent* when the caret sits between two
     * nodes rather than inside one — then the offset is a child index.
     */
    const caret = () => {
      const selection = window.getSelection?.();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      if (!range || !field.contains(range.endContainer)) return null;
      let at = 0;
      let found = null;
      const walk = (parent) => {
        const kids = [...parent.childNodes];
        for (let index = 0; index < kids.length; index += 1) {
          if (found !== null) return;
          if (range.endContainer === parent && range.endOffset === index) { found = at; return; }
          const node = kids[index];
          if (node === range.endContainer) { found = at + range.endOffset; return; }
          if (node.nodeType === Node.TEXT_NODE) at += node.nodeValue.length;
          else if (node.dataset?.token) at += node.dataset.token.length;
          else if (node.tagName !== "BR") walk(node);
        }
        if (found === null && range.endContainer === parent) found = at;
      };
      walk(field);
      return found ?? at;
    };

    /** The caret at an offset into the stored string. A tile is passed over
     *  whole — there is no offset inside one to land on. */
    const place = (index) => {
      let at = 0;
      for (const node of field.childNodes) {
        const length = node.nodeType === Node.TEXT_NODE
          ? node.nodeValue.length : (node.dataset?.token?.length ?? 0);
        if (node.nodeType === Node.TEXT_NODE && index <= at + length) {
          const range = document.createRange();
          range.setStart(node, Math.max(0, index - at));
          range.collapse(true);
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
          field.focus();
          return;
        }
        at += length;
      }
      // Past everything, or the last thing in here is a tile: the caret goes
      // after the lot, which is where the next keystroke belongs anyway.
      field.focus();
      const range = document.createRange();
      range.selectNodeContents(field);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    };

    /** Text into the path where the caret is, then redrawn — which is what
     *  turns a pasted or chip-written `%year%` into its tile. Typing, not
     *  finishing: the write is still Enter's or blur's. */
    const insert = (text) => {
      const before = read();
      const at = caret() ?? before.length;
      write(before.slice(0, at) + text + before.slice(at));
      place(at + text.length);
      paint();
    };

    const paint = () => {
      const { prefix, error } = cleanPrefix(read(), stored);
      field.classList.toggle("bad", Boolean(error));
      // A path that does not parse is off its default too, and that is exactly
      // when the way back matters most.
      reset.style.display = !error && prefix === fallback ? "none" : "";
      problem.textContent = error ?? "";
      problem.style.display = error ? "" : "none";
      // The counter and the extension, ghosted straight after what is typed:
      // "renders/H3" followed by "_00001_.mp4" says, in the field itself, that
      // the last part names the files and core numbers them apart.
      example.textContent = error ? "" : examplePath("", { extension });
      return { prefix, error };
    };

    const commit = () => {
      const { prefix, error } = paint();
      // A path that does not parse is left on screen to be fixed rather than
      // stored or silently reverted — nothing has changed on disk yet, and the
      // line under it says what is wrong.
      if (error || prefix === this.settings[key]?.[family]) return;
      this.set({ [key]: { [family]: prefix } });
    };

    /**
     * Whether the DOM has stopped spelling the string the way `write` would.
     *
     * Two ways it can: a token typed or pasted as bare text — someone who knows
     * core's syntax should see the tile appear under their fingers rather than
     * be told they have typed it wrong — and a wrapper the browser put around
     * the content on its way past, which is the engine's own doing and would
     * otherwise accumulate. Both are answered the same way, by redrawing from
     * the string, so neither has to be detected precisely.
     */
    const strayed = (parent = field) => [...parent.childNodes].some((node) => (
      node.nodeType === Node.TEXT_NODE
        ? splitTokens(node.nodeValue).some((part) => part.token)
        : !node.dataset?.token || strayed(node)));

    field.addEventListener("input", () => {
      if (strayed()) {
        const at = caret();
        write(read());
        if (at !== null) place(at);
      }
      paint();
    });
    write(stored);
    paint();

    const values = tokenValues();
    /** One inserter. Says the word it writes and what that word is worth right
     *  now, because "month" alone never said whether it meant 08 or August —
     *  and the answer is the folder name. */
    const chip = (token) => el("button", {
      class: "mmc-out-token",
      title: t("Inserts {name}, filled in when the file is written", { name: tokenLabel(token) }),
      // pointerdown is swallowed so the click does not blur the field first —
      // and inserting is typing, not finishing: it repaints the reading and
      // leaves the write to Enter or blur, the same deal the keyboard has. A
      // commit here would re-render the page and yank the field, row and caret
      // both, out from under the second click.
      onpointerdown: (event) => event.preventDefault(),
      onclick: () => insert(token),
    }, [
      el("span", { class: "mmc-out-token-name", text: tokenLabel(token) }),
      el("span", { class: "mmc-out-token-now", text: values[token] }),
    ]);

    return el("div", { class: "mmc-set-dest" }, [
      // The family's own name, untranslated: "MiniMax H3" and "LTX 2.5" are
      // what the checkpoints are called, and the card above already says in
      // this reader's language whether these are renders or stills.
      el("div", { class: "mmc-set-dest-head" }, [
        el("span", { class: "mmc-set-dest-name", text: title }),
        reset,
      ]),
      // One line: The output folder ghosted before the path, the counter
      // and extension ghosted after it. Clicking the ghosts puts the caret in
      // the field, since they read as part of it.
      el("div", { class: "mmc-set-path", onclick: (event) => { if (event.target !== field) field.focus(); } },
         [root, field, example]),
      problem,
      // Clock first, then frame — the order they are useful in, since a folder
      // per shoot is what this field is mostly for. Nothing marks the boundary:
      // the row wraps at this width, and a rule between the groups spends most
      // of its life stranded at the end of a line saying nothing.
      el("div", { class: "mmc-out-tokens" }, [
        el("span", { class: "mmc-out-tokens-key", text: t("insert") }),
        ...CLOCK_TOKENS.map(chip),
        ...FRAME_TOKENS.map(chip),
      ]),
    ]);
  }

  // ---- stored data ----------------------------------------------------------

  /**
   * What this pack is holding, and how to take any of it back.
   *
   * An inventory rather than a row of red buttons. Everything here is
   * irreversible and most of it is invisible from anywhere else — a preset
   * library lives in ComfyUI's user directory, the LoRA notes and the refiner's
   * choices in this browser — so the question the page has to answer first is
   * not "are you sure" but "what is there". Each row says what it holds before
   * it offers to remove it, and a row holding nothing is plainly inert.
   *
   * Grouped by where the thing lives, because that is what decides who else
   * loses it: the library follows the ComfyUI user, the browser rows are this
   * browser's alone, and the machine rows are files on this disk.
   */
  async loadStorage() {
    if (this.storageLoading || this.closed) return;
    this.storageLoading = true;
    this.render();
    try {
      this.storage = await loadStorageLocation();
      if (this.storage.error_code) this.storageNote = storageProblem({ code: this.storage.error_code });
    } catch (error) {
      this.problem = t("Could not read saved data location — {error}", { error: localizeDiagnostic(error) });
    }
    this.storageLoading = false;
    if (!this.closed) this.render();
  }

  async storageAction(action) {
    if (this.storageBusy || this.sweeping || this.closed) return;
    this.storageBusy = true;
    this.storageNote = null;
    this.problem = null;
    this.render();
    try {
      if (["node", "data", "projects"].includes(action)) {
        await revealStorageLocation(action);
      } else {
        const chosen = action === "default" ? { root: null } : await chooseStorageLocation();
        if (action !== "default" && !chosen.root) return;
        this.storageNote = t("Moving saved data…");
        if (!this.closed) this.render();
        this.storage = await changeStorageLocation(chosen.root);
        // The files were copied, not replaced with an empty library. Keep the
        // active workflow and its editors; refresh only the storage inventory.
        this.settings = await loadSettings();
        noteSettings(this.settings);
        this.cache = await loadLatentCache();
        this.kept = null;
        await this.takeStock();
        this.storageNote = t("Saved data location updated.");
      }
    } catch (error) {
      this.storageNote = null;
      this.problem = ["node", "data", "projects"].includes(action)
        ? t("Could not open the folder — {error}", { error: localizeDiagnostic(error) })
        : t("Could not update saved data location — {error}", { error: localizeDiagnostic(error) });
    } finally {
      this.storageBusy = false;
      if (!this.closed) this.render();
    }
  }

  storageCard() {
    const disabled = !this.storage || this.storageBusy || this.sweeping;
    const button = (label, action, extra = false) => el("button", {
      class: "mmc-pill", text: t(label), disabled: disabled || extra,
      onclick: () => this.storageAction(action),
    });
    return this.card("Saved data location", [
      el("div", { class: "mmc-storage-location" }, [
        el("span", { class: "mmc-storage-caption", text: t("Current folder") }),
        el("code", { class: "mmc-storage-path", text: this.storage?.root
          ?? (this.storageLoading ? t("Reading storage location…") : "—") }),
        el("div", { class: "mmc-storage-actions" }, [
          button("Choose folder", "choose"),
          button("Use default folder", "default", this.storage?.is_default),
          button("Open data folder", "data"),
          !this.storage && !this.storageLoading ? el("button", {
            class: "mmc-pill", text: t("Retry"), onclick: () => this.loadStorage(),
          }) : null,
        ]),
        el("div", { class: "mmc-storage-status", role: "status", "aria-live": "polite",
          text: this.storageNote ?? "" }),
      ]),
      el("div", { class: "mmc-storage-location" }, [
        el("span", { class: "mmc-storage-caption", text: t("Default projects folder") }),
        el("code", { class: "mmc-storage-path", text: this.storage?.projects_root ?? "—" }),
        el("div", { class: "mmc-storage-actions" }, [button("Open projects folder", "projects", !this.storage?.projects_available)]),
      ]),
    ], null, "Presets, chats, preferences and caches are stored here. Changing the folder copies and verifies existing data before switching. Original files are kept.",
      null, button("Open node folder", "node"));
  }

  async refreshExactCache() {
    if (this.closed || this.exactCacheLoading) return;
    this.exactCacheLoading = true;
    if (this.group === "data") this.render();
    try { this.exactCache = await loadExactPreviewCache(); }
    catch (error) { this.exactCache = null; this.exactCacheError = t(error.message); }
    finally {
      this.exactCacheLoading = false;
      if (!this.closed && this.group === "data") this.render();
    }
  }

  confirmExactCache() {
    if (!this.exactCache?.count || this.closeCacheConfirm) return;
    const { count, bytes, revision } = this.exactCache;
    const title = t("Clear exact preview cache?");
    const note = el("p", { class: "mmc-project-note", role: "status" });
    let busy = false;
    const close = () => {
      if (busy) return;
      this.closeCacheConfirm = null;
      unmount();
    };
    const cancel = el("button", { type: "button", class: "mmc-pill", text: t("Cancel"), onclick: close });
    const remove = el("button", { type: "button", class: "mmc-pill danger", text: t("Delete"), onclick: async () => {
      if (busy) return;
      busy = remove.disabled = cancel.disabled = true;
      this.exactCacheError = null;
      try { this.exactCache = await clearExactPreviewCache(revision); }
      catch (error) {
        this.exactCacheError = t(error.message);
        await this.refreshExactCache();
      } finally {
        busy = false;
        close();
        if (!this.closed) this.render();
      }
    } });
    note.textContent = t("Exported videos and take files are kept.");
    const dialog = el("div", { class: "mmc-modal mmc-project-dialog", role: "alertdialog", "aria-label": title }, [
      el("header", { class: "mmc-modal-head" }, [el("strong", { text: title })]),
      el("div", { class: "mmc-project-dialog-content" }, [
        el("p", { text: t("{count} files · {size}", { count, size: said(bytes) }) }), note,
        el("div", { class: "mmc-project-actions" }, [cancel, remove]),
      ]),
    ]);
    const overlay = el("div", { class: "mmc-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);
    const unmount = mountOverlay(overlay, close);
    this.closeCacheConfirm = close;
    cancel.focus();
  }

  exactCacheCard() {
    const count = this.exactCache?.count ?? 0;
    const inventory = this.exactCache && t("{count} files · {size}", { count, size: said(this.exactCache.bytes) });
    return this.card("Exact preview cache", [
      this.row({ key: "exact_preview_cache", name: "Temporary assembled previews",
        hint: inventory ?? t(this.exactCacheLoading ? "Counting…" : "Could not read exact preview files."),
        control: el("button", { type: "button", class: "mmc-pill", text: t("Clear cache"), disabled: !count || this.exactCacheLoading,
          onclick: () => this.confirmExactCache() }),
      }),
      this.exactCacheError ? el("p", { class: "mmc-project-note", role: "status", text: this.exactCacheError }) : null,
    ].filter(Boolean), null, "Exported videos and take files are kept.");
  }

  storedCards() {
    const groups = [];
    for (const row of STORED) {
      const last = groups[groups.length - 1];
      if (last && last.name === row.group) last.rows.push(row);
      else groups.push({ name: row.group, rows: [row] });
    }
    return [
      this.storageCard(),
      this.cacheCard(),
      this.exactCacheCard(),
      ...groups.map(({ name, rows }) => this.card(GROUP_TITLE[name].title,
        rows.map((row) => this.storedRow(row)), null, GROUP_TITLE[name].note)),
      this.card("Start over", [this.sweepButton()], null,
        "Clear the listed saved values and cached references. Workflows, source media and rendered videos stay unchanged."),
    ];
  }

  /** One row: what it is, what is behind it, and the press. */
  storedRow(row) {
    const kept = this.kept ? row.held(this.kept) : null;
    const empty = kept === 0;
    const held = !this.kept ? t("Counting…")
      : empty ? t("none")
      : typeof kept === "number" ? String(kept) : kept === true ? "" : t(kept);
    const press = el("button", {
      class: "mmc-zone-go",
      disabled: !this.kept || empty || this.sweeping || this.storageBusy ? true : undefined,
      text: t(row.press ?? "Remove"),
      onclick: () => this.armRow(row, press),
    });
    return el("div", { class: "mmc-zone-row", "data-empty": String(empty) }, [
      el("div", { class: "mmc-zone-what", title: t(row.note) }, [
        el("span", { class: "mmc-zone-name", text: t(row.name) }),
      ]),
      el("span", { class: "mmc-zone-held", text: held }),
      press,
    ]);
  }

  /** The press asks once. Same bargain the picker's Delete and the rail's Clear
   *  strike, and for the same reason: there is no undo, and a row of them is a
   *  row you can slip on. Anything but a second press puts it back. */
  armRow(row, press) {
    if (press.classList.contains("armed")) { this.runStored([row]); return; }
    // Only ever one armed at a time, so a stray press cannot fire the row above
    // the one being read.
    this.disarm();
    press.classList.add("armed");
    press.textContent = t("Really remove?");
    this.armTimer = setTimeout(() => this.render(), 5000);
  }

  disarm() {
    clearTimeout(this.armTimer);
    for (const press of this.page.querySelectorAll(".armed")) {
      press.classList.remove("armed");
    }
  }

  /** The whole list, armed the same way. Says how many rows it is about to
   *  empty rather than "everything", which is a word and not a number. */
  sweepButton() {
    const standing = this.kept
      ? STORED.filter((row) => row.held(this.kept) !== 0).length
      : 0;
    const press = el("button", {
      class: "mmc-zone-go mmc-zone-all",
      disabled: !this.kept || !standing || this.sweeping || this.storageBusy ? true : undefined,
      text: this.sweeping ? t("Removing…")
        : !this.kept ? t("Counting…")
        : standing ? t("Remove everything")
        : t("Nothing stored"),
      onclick: () => {
        if (press.classList.contains("armed")) {
          this.runStored(STORED.filter((row) => row.held(this.kept) !== 0));
          return;
        }
        this.disarm();
        press.classList.add("armed");
        press.textContent = t("Really remove all {count}?", { count: standing });
        this.armTimer = setTimeout(() => this.render(), 5000);
      },
    });
    return press;
  }

  /**
   * Do it, then re-count.
   *
   * Row by row, and a row that fails does not stop the ones after it: these are
   * separate stores in separate places, and stopping at the first refusal would
   * leave a "remove everything" that removed some of it and said nothing about
   * which. What went wrong comes back named, so the row that survived is the
   * row you can see.
   */
  async runStored(rows) {
    this.disarm();
    this.problem = null;
    this.sweeping = true;
    this.render();
    const failures = [];
    for (const row of rows) {
      try {
        await row.remove();
      } catch (error) {
        failures.push(t("{name}: {error}", { name: t(row.name), error: localizeDiagnostic(error) }));
      }
    }
    this.sweeping = false;
    // The settings row rewrites the page's own subject, so what is now in force
    // is read back rather than assumed — and the stylesheet is told, since the
    // text scale and the palette are drawn from it.
    try {
      this.settings = await loadSettings();
      noteSettings(this.settings);
    } catch { /* the page keeps what it had; the row's own failure says why */ }
    try {
      this.cache = await loadLatentCache();
    } catch { /* the line stays absent */ }
    if (failures.length) {
      this.problem = failures.length === 1 ? failures[0]
        : t("{count} did not go — {first}", { count: failures.length, first: failures[0] });
    }
    await this.takeStock();
  }

  // ---- the shapes -----------------------------------------------------------

  /** One group of the index: its heading, then its cards. */
  groupBlock(key, cards) {
    // No heading of its own: the index already says the word, and every card
    // carries a head — a group of one card takes the group's name for it.
    const group = GROUPS.find((entry) => entry.key === key);
    return el("section", { class: "mmc-set-group", "data-group": key, "aria-label": t(group.label) }, cards);
  }

  /**
   * One card: rows that belong together, under a name when the group holds
   * more than one card. `foot` is the line under the rows that is about all of
   * them — read when a render is queued, relative to the output folder — and
   * `desc` the line above them, which only the inventory uses: where a store
   * lives is what you need to know before throwing it away, and it is one fact
   * per card rather than one per row.
   */
  card(title, rows, foot = null, desc = null, under = null, headingAction = null) {
    // `under` is the folder every path in the card sits below — said once in
    // the head rather than once per field.
    // Where a store lives waits on the pointer, over the head: at rest the
    // inventory is a table, and a paragraph over every third of it is not.
    return el("div", { class: "mmc-set-card", "data-settings-section": title }, [
      ...(title ? [el("div", { class: "mmc-set-card-name", title: desc ? t(desc) : null }, [
        el("span", { text: t(title) }),
        RESETTABLE_SECTIONS.has(title) ? el("button", {
          class: "mmc-pill mmc-set-section-defaults", type: "button", "data-section": title,
          title: t("Restore defaults for {section}", { section: t(title) }),
          "aria-label": t("Restore defaults for {section}", { section: t(title) }),
          disabled: Boolean(this.restoringDefaults || this.sweeping || this.storageBusy),
          onclick: () => void this.restoreDefaults(title),
        }, [icon("rewind", 13)]) : null,
        ...(under ? [el("span", { class: "mmc-set-card-under", text: under })] : []),
        headingAction ? el("span", { class: "mmc-set-card-action" }, [headingAction]) : null,
      ])] : []),
      ...rows,
      ...(foot ? [el("div", { class: "mmc-set-card-foot", text: t(foot) })] : []),
    ]);
  }

  /**
   * One setting: its name and what it is for on the left, the control on the
   * right, and under both the note for the answer in force. `lead` sits in
   * front of the control — the cache's gauge — and `more` is whatever a row
   * needs the full width for, which is the refiner's path field and nothing
   * else. `key` is the setting's own name in the file, which is how the tests
   * find a row and how a reader of the DOM can tell which one it is.
   */
  row({ key, name, hint = null, control, note = null, aside = null, reading = null, lead = null, more = [], restriction = null }) {
    // Under the name: the number in force where there is one — crf 23, 112%
    // — and otherwise nothing. What a setting is for waits on the pointer.
    if (reading) { aside = [hint, aside].filter(Boolean).map((text) => t(text)).join(" "); hint = reading; }
    else if (hint) { aside = [hint, aside].filter(Boolean).map((text) => t(text)).join(" "); hint = null; }
    const hintBox = typeof hint === "string" ? el("span", { class: "mmc-set-hint", text: hint }) : hint;
    // At rest a row is its name, one line on what it is for, and the answer.
    // The reasoning waits on the pointer: every button carries its option's
    // note as a title, and the hint carries what is true of the row whichever
    // is pressed. `note` is drawn only where it is a reading — the cache's
    // "holding 2.3 GB" — not an explanation.
    const noteBox = note
      ? (typeof note === "string"
        ? el("div", { class: "mmc-set-note", text: note })
        : el("div", { class: "mmc-set-note" }, [note]))
      : null;
    return el("div", { class: "mmc-set-row", "data-key": key }, [
      el("div", { class: "mmc-set-what", title: aside ? t(aside) : null }, [
        el("span", { class: "mmc-set-name", text: t(name) }),
      ]),
      el("div", { class: "mmc-set-ctl" }, [lead, control, hintBox]),
      noteBox,
      restriction ? el("div", { class: "mmc-set-note" }, [restrictionNote(restriction)]) : null,
      ...more.map((extra) => el("div", { class: "mmc-set-more" }, [extra])),
    ]);
  }

  /**
   * A row of buttons, one pressed. -> `{ control, note }` for `row`.
   *
   * `options` are `{ value, label, note? }`; `shown` puts the real number
   * beside the word on every button, and `unit` after the row of them. The
   * note under the row is the pressed option's own, or `said()` where the
   * consequence depends on more than the choice — the cache's rows read the
   * store as well as the setting. The other options' notes wait on the
   * pointer, as titles.
   *
   * A value the settings file holds that no button offers takes its own button
   * rather than being rounded onto a neighbour: it is in force, so it has to be
   * visible, and pressing another is how you leave it. `custom` names it —
   * "Custom" for a tier, the number itself for a stop — and a stop list keeps
   * its order, with the hand-typed value sorted in among the numbers.
   */
  /**
   * A number walked along a scale: the value in force between a step down and
   * a step up. -> `{ control, note }` for `row`, the same shape `segment` hands
   * over. `options` are the stops, in order; a value the file holds that is
   * not one of them is shown as it is, and a step moves to the nearest stop
   * past it. `shown` spells the value with its unit — "8 GB", "640 px".
   */
  stepper({ options, value, apply, shown = (v) => String(v), said = null, also = null,
            warn = false, report = false }) {
    const stops = options.map((option) => option.value);
    const at = stops.indexOf(value);
    const down = at >= 0 ? stops[at - 1] : [...stops].reverse().find((stop) => stop < value);
    const up = at >= 0 ? stops[at + 1] : stops.find((stop) => stop > value);
    const step = (to, glyph, title) => el("button", {
      class: "mmc-set-step", text: glyph, title,
      disabled: to === undefined ? true : null,
      onclick: () => to !== undefined && apply(to),
    });
    const control = el("div", { class: "mmc-set-stepper", "data-stops": String(stops.length) }, [
      step(down, "−", down === undefined ? null : shown(down)),
      el("span", { class: "mmc-set-step-val", text: shown(value) }),
      step(up, "+", up === undefined ? null : shown(up)),
    ]);
    const note = said && (warn || report) ? el("span", { class: warn ? "over" : null, text: said() }) : null;
    const said_ = said && !(warn || report) ? said() : null;
    return { control, note, aside: [also ? t(also) : null, said_].filter(Boolean).join(" "), reading: null };
  }

  segment({ options, value, apply, shown = null, unit = null, custom = () => t("Custom"),
            said = null, also = null, warn = false, disabled = false, report = false,
            mark = null }) {
    let offered = options;
    if (!options.some((option) => option.value === value)) {
      const own = { value, label: custom(value), note: CUSTOM_NOTE, custom: true };
      // Sorted in where the stops are numbers in order; ahead of everything
      // where they are words. A zero stop is "Off" or "Forever" and stays put.
      const numeric = options.length > 2 && options.every((option) => typeof option.value === "number");
      if (numeric) {
        const stops = options.filter((option) => option.value > 0).map((option) => option.value);
        const ascending = stops[stops.length - 1] >= stops[0];
        const at = options.findIndex((option) => option.value > 0
          && (ascending ? option.value > value : option.value < value));
        offered = at < 0 ? [...options, own] : [...options.slice(0, at), own, ...options.slice(at)];
      } else {
        offered = [own, ...options];
      }
    }
    const chosen = offered.find((option) => option.value === value);
    const buttons = offered.map((option) => {
      const on = option.value === value;
      const title = [shown ? shown(option.value) : null, option.note ? t(option.note) : null]
        .filter(Boolean).join(" — ");
      return el("button", {
        class: "mmc-set-seg-opt",
        "aria-pressed": on,
        disabled: disabled || null,
        title: title || null,
        onclick: () => !on && apply(option.value),
      }, [mark && !option.custom
        // `mark` draws a small picture of the option in front of its word —
        // the screen tracker's colours — where a word alone names a thing you
        // have to imagine.
        ? el("span", { class: "mmc-set-seg-in mmc-set-seg-marked" },
             [mark(option.value), el("span", { text: t(option.label) })])
        : el("span", { class: "mmc-set-seg-in", text: option.custom ? option.label : t(option.label) })]);
    });
    const control = el("div", { class: `mmc-set-seg${disabled ? " off" : ""}` }, [
      el("div", { class: "mmc-set-seg-row", role: "group" }, buttons),
      ...(unit ? [el("span", { class: "mmc-set-unit", text: unit })] : []),
    ]);
    // A reading — what the store holds, what a preview this size costs — is
    // drawn under the row; an explanation is not.
    const note = said && (warn || report) ? el("span", { class: warn ? "over" : null, text: said() }) : null;
    const said_ = said && !(warn || report) ? said() : null;
    return { control, note, aside: [also ? t(also) : null, said_].filter(Boolean).join(" "), reading: shown ? shown(value) : null };
  }
}
