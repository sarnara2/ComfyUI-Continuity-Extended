// The prompt box: rich text where every @reference is an atomic chip.
//
// The chip is the whole point of this UI. H3 addresses references by ordinal
// label — <Picture 2>, <Video 1> — and getting those right by hand is the real
// difficulty of prompting the model. Typing "@" and picking a file is how a
// person says "use *this* one for their face" without ever seeing a label.
//
// The DOM is kept deliberately flat: only text nodes and chip spans, never the
// <div>/<br> soup contenteditable produces on its own. Enter inserts a literal
// "\n" (the box is white-space: pre-wrap) and paste is forced to plain text, so
// getValue() is a simple walk and round-trips exactly with what compile.py
// parses.

import { el, floatAbove, icon, keepScroll, mountOverlay } from "./dom.js";
import { t, watchUiLocale } from "./i18n.js";
import { localizeDiagnostic } from "./server-messages.js";
import { castFactsLine, listPresets, loadBody } from "./presets.js";
import { listAssets, viewUrl } from "./api.js";
import { parseMediaPath } from "./output-path.js";
import { LANGUAGES, settings as refineSettings } from "./refine.js";
import { castOnly, citedSubjects, missingPromptHandles, sortByHandle, subjectFiles, tagIndex } from "./state.js";
import { layout as layoutVariations } from "./variations.js";
import { isVisualReference, previewable, openReferencePreview } from "./reference-preview.js";
import { compiledTagNodes, referenceTagNodes } from "./compiled-tags.js";
import { openCompiledTagPreview } from "./compiled-tag-preview.js";
import { DELIVERY, parseDialogue, parseSpeech, parseNonverbal, sayLine, automaticSpeechRanges, speechCandidates } from "./dialogue.js";
import { DELIVERY_GROUPS } from "./speech-presets.js";
import { dialogueNodes } from "./dialogue-view.js";
import { openSpeechRangeDialog } from "./speech-range-dialog.js";
import { readSpeechRanges, writeSpeechRanges, rebaseSpeechRanges, spliceSpeechRanges } from "./speech-ranges.js";
import { attachSpeechDrag } from "./speech-drag.js";
import { parseTechniques, unwrapTechniques } from "./technique-syntax.js";
import { techniqueNodes } from "./technique-view.js";
import { attachPromptChipLayout, PROMPT_CHIP_SELECTOR } from "./technique-chip-layout.js";
import { personalPromptButton } from "./personal-prompt-insert.js";

const PROMPT_UI_LABELS = {
  "data-placeholder": "Describe your video — @ cites what is attached, / brings in cast, files and looks",
  "data-ask": "Describe your video",
  "data-openings": "@ cites what is attached · / brings in cast, files and looks",
};

/* Where a `{day|night}` is painted: the braces and bars of every live group in
   one colour, the alternatives the seed does not take in another — see
   `paintVariations`. Highlights rather than spans, because the box's DOM is
   flat on purpose (text and chips, nothing else) and a group is text the caret
   has to be able to walk through and edit. Two registries for the whole
   document, shared by every box: the API keys highlights by name, and a box
   keeps the ranges it added so it can take exactly those away again. Absent
   where the browser has no Highlight API, and then nothing is painted — the
   readout under the box still shows the choice, which is the fact that counts. */
const HIGHLIGHTS = typeof Highlight === "function" && globalThis.CSS?.highlights
  ? { marks: new Highlight(), off: new Highlight() } : null;
if (HIGHLIGHTS) {
  CSS.highlights.set("mmc-alt-mark", HIGHLIGHTS.marks);
  CSS.highlights.set("mmc-alt-off", HIGHLIGHTS.off);
  // The word that woke a cast member's plate, underlined in the owner's hue —
  // one registry per hue, because a highlight is one style for every range
  // in it and the hue is the whole of what joins the word to the chip. Eight,
  // the same eight `state.tagIndex` deals out. See `paintVariations`.
  for (let hue = 0; hue < 8; hue += 1) {
    HIGHLIGHTS[`wake${hue}`] = new Highlight();
    CSS.highlights.set(`mmc-wake-${hue}`, HIGHLIGHTS[`wake${hue}`]);
  }
}

const TRIGGER = /@([\w-]*)$/;
/* The other opening. `@` cites what is already in this piece; `/` is the layer
   above it — where a thing comes *from*: the style atlas, the cast library, the
   input folder. Only at the start of a word, or "input/clip" and "and/or" would
   summon a menu mid-sentence. */
const COMMAND = /\/([\w-]*)$/;
/* The third opening, and the only one nobody presses a key to summon.
   `@` and `/` are questions you ask; this one answers something already
   written. H3 has two grammars for quoted words and no way to tell them apart
   by shape — §4.4's `<d>` tag is a line somebody says, §4.5's plain double
   quotes are a sign or a subtitle the camera can see — so the closing quote is
   the only honest place to ask which of the two you meant.

   Anchored to the caret and to a *closing* quote, so it fires on words that
   exist rather than on the promise of some. Curly quotes are matched because a
   keyboard may produce them; what is written back is always the straight pair
   the guide spells. */
/* The quote characters are escaped rather than typed. A bare `"` inside a
   character class reads as the start of a string literal to anything that
   scans this file without parsing it — tests/test_family_leaks.py is one —
   and the rest of the line disappears into it. */
const QUOTED = /[\u0022\u201c]([^\u0022\u201c\u201d\n]{1,400})[\u0022\u201d]$/;
const MAX_SUGGESTIONS = 40;
let dialogueEditor = null;
let nonverbalEditor = null;
let techniqueEditor = null;

export function setDialogueEditor(handler) {
  dialogueEditor = handler;
}

export function setNonverbalEditor(handler) {
  nonverbalEditor = handler;
}

export function setTechniqueEditor(handler) {
  techniqueEditor = handler;
}

function handlePattern(handle) {
  const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:(?<![\\w@])|(?<=\\(S))@${escaped}(?![A-Za-z0-9_-])`, "g");
}

/** Replace an exact citation, retaining any :scope suffix. */
export function replacePromptHandle(text, from, to, at, all = false) {
  const pattern = handlePattern(from);
  if (all) return text.replace(pattern, () => `@${to}`);
  pattern.lastIndex = at;
  const match = pattern.exec(text);
  if (!match || match.index !== at) return text;
  return `${text.slice(0, at)}@${to}${text.slice(at + from.length + 1)}`;
}

const SAYS = DELIVERY[0];

/* The lead-in somebody has already written in front of their own quote.
 *
 * "@vera is saying" and then the words is how a person actually types this, and
 * the line the menu writes says who is speaking all over again — so without
 * this the result is `<Subject 1> is saying <Subject 1> (S1) says:`. The
 * citation and the verb are the two halves of what the chip is about to write,
 * so where they are already there they are what it replaces.
 *
 * Only a name the cast declares, and only a verb that is one of these. Anything
 * else in front of a quote is a sentence, and a sentence is not this tool's to
 * eat — "@vera looks at the sign reading" keeps every word of itself. */
const VERBS = {
  say: "says", says: "says", saying: "says", said: "says",
  ask: "asks", asks: "asks", asking: "asks", asked: "asks",
  reply: "replies", replies: "replies", replying: "replies", replied: "replies",
  answer: "replies", answers: "replies", answering: "replies", answered: "replies",
  whisper: "whispers", whispers: "whispers", whispering: "whispers", whispered: "whispers",
  shout: "shouts", shouts: "shouts", shouting: "shouts", shouted: "shouts",
  yell: "shouts", yells: "shouts", yelling: "shouts", yelled: "shouts",
  sing: "sings", sings: "sings", singing: "sings", sang: "sings",
};
const LEAD = /@([A-Za-z][A-Za-z0-9_]*)(?:\s+(?:is\s+|are\s+|then\s+)*([a-z]+))?[\s,:]*$/;

/* The quote menu's own row kinds. `branch` is not among them — the `/` menu's
   source rows are branches too, and they are drawn by the chain that has always
   drawn them; a quote-menu branch is told apart by the mode it is in. */
const SAY_ROWS = new Set(["say", "onscreen", "pick", "saycast", "newvoice", "words"]);

/* A caret needs a text node to sit in.
 *
 * Every chip in here is contenteditable="false", and Gecko will not put a
 * writing position at a spot that has no text node on either side of it. So a
 * box whose last child is a chip has no position after that chip at all: click
 * past a spoken line and the caret parks visibly after the closing quote, and
 * then every key goes nowhere — not a letter, not Backspace, not the arrow that
 * would get you out. On Linux that is where a dialogue line ends the sentence,
 * which is most of them. Blink is more forgiving about the same DOM, which is
 * why it took a Firefox to find it.
 *
 * So `build` pads: a zero-width space wherever two chips touch, and at either
 * end a chip would otherwise be. It is a place to put the caret and nothing
 * else — `getValue` strips it, so no pad ever reaches the state, the compiler
 * or a `.json` somebody shares.
 */
const PAD = "\u200B";

/** A string as `getValue` reports it: the pads are not part of the text. */
const bare = (value) => value.split(PAD).join("");

/** Where offset `n` of a node's bare value sits in the raw one. Lands *after* a
 *  leading pad, which is the position the pad was inserted to provide. */
function rawOffset(value, n) {
  let seen = 0;
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === PAD) continue;
    if (seen === n) return i;
    seen += 1;
  }
  return value.length;
}

/** A built list with a caret position wherever the chips would leave none. */
function padded(nodes) {
  const out = [];
  let previous = null;
  for (const node of nodes) {
    const chip = node.nodeType !== Node.TEXT_NODE;
    if (chip && (previous === null || previous.nodeType !== Node.TEXT_NODE)) {
      out.push(document.createTextNode(PAD));
    } else if (chip && previous.nodeValue.endsWith("\n")) {
      // A newline before an atomic node needs a text position on the new line.
      previous.nodeValue += PAD;
    }
    out.push(node);
    previous = node;
  }
  if (previous && previous.nodeType !== Node.TEXT_NODE) out.push(document.createTextNode(PAD));
  return out;
}

/** A voice description -> a handle for the member it becomes. `styleHandle`'s
 *  twin, and the same three-word rule: enough of what was typed to recognise
 *  them in the sentence, and nothing that is not a name. */
function voiceHandle(description) {
  const words = String(description ?? "").toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/).filter(Boolean).slice(0, 3);
  const handle = words.join("_") || "voice";
  return (/^[a-z]/.test(handle) ? handle : `voice_${handle}`).slice(0, 32)
    .replace(/_+$/, "") || "voice";
}

/* The two fields a description lands in — `contextir.BODY_FIELDS`. Whichever of
   them a compiled prompt carries is the block holding what you actually wrote,
   which is the one thing the panel marks. */
const BODY_FIELDS = new Set(["integrated_multimodal_description", "detailed_description"]);

/**
 * A compiled prompt -> the blocks it is made of.
 *
 * `contextir.compose` joins its sections with a blank line and writes each one
 * as `field: prose`; the instruction line is the exception and carries no
 * field, because it is not a section. Pulling them apart again is presentation
 * and nothing else — the compiler stays the only thing that decides what goes
 * in, and this only decides how it is set.
 */
export function compiledBlocks(text) {
  const source = String(text || "");
  const protectedSpans = [
    ...parseDialogue(source).filter(span => span.complete),
    ...parseTechniques(source),
  ];
  const blocks = [];
  let at = 0;
  for (const match of source.matchAll(/\n\s*\n/g)) {
    if (protectedSpans.some(span => match.index > span.start && match.index < span.end)) continue;
    blocks.push(source.slice(at, match.index));
    at = match.index + match[0].length;
  }
  blocks.push(source.slice(at));
  return blocks
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const named = /^([a-z][a-z_]*):\s*([\s\S]*)$/.exec(block);
      if (!named) return { key: "", value: block, mine: false };
      return { key: named[1], value: named[2].trim(), mine: BODY_FIELDS.has(named[1]) };
    });
}

/* The three sources `/` offers, in the order a shot is usually built: the look
   it is in, who is in it, then what it points at. `door` is the row that opens
   the window this source really lives in — a catalogue of 941 stills has no
   honest 300px version, so the Style branch is that row and nothing else. */
const SOURCES = [
  { branch: "style", label: "Style", sub: "941 shipped looks — type to search them",
    iconName: "effect" },
  { branch: "cast", label: "Cast", sub: "somebody from the cast library", iconName: "face" },
  { branch: "refs", label: "References", sub: "a picture, a clip or a sound to point at",
    iconName: "image" },
];

// What counts as a line of its own when the browser has put one in the box.
// Nothing here is ever built by this class — see `getValue`, which is where
// they are read back out as the newlines they stand for.
const BLOCK = new Set(["DIV", "P", "LI", "TR", "BLOCKQUOTE", "PRE", "H1", "H2", "H3", "H4", "H5", "H6"]);

/**
 * The window a node face opens: one overlay, whatever the caller puts in it.
 *
 * It holds a whole node body — `CreatorEditor.openEditor` and
 * `PreStageEditor.openEditor` both build a second editor over the same state
 * and hand it here. So this knows nothing about prompts: it is a titled
 * overlay with a close, and the body inside it is the same body the face is.
 *
 * @returns {() => void} close it from outside
 */
export function openEditorSheet({ title, subtitle = "", headerTools = [], content, onClose, locked = false }) {
  let closed = false, stopLocaleWatch = () => {};
  const read = value => typeof value === "function" ? value() : value;
  const caption = el("span", { class: "mmc-tab", "aria-selected": "true", text: read(title) });
  const detail = subtitle ? el("span", { class: "mmc-editor-sheet-sub", text: read(subtitle), hidden: !read(subtitle) }) : null;
  const close = () => {
    if (closed) return;
    closed = true; stopLocaleWatch(); lockObserver?.disconnect();
    unmount();
    onClose?.();
  };
  const closeButton = el("button", { class: "mmc-close", text: "✕", title: t("Close"), onclick: close });
  const notice = locked ? el("p", { class: "mmc-card-lock-notice", role: "status",
    text: t("This card is locked and cannot be edited.") }) : null;
  const overlay = el("div", {
    class: "mmc-overlay",
    onpointerdown: (event) => { if (event.target === overlay) close(); },
  }, [
    el("div", { class: `mmc-modal mmc-editor-sheet${headerTools.length ? " mmc-editor-sheet-structured" : ""}` }, [
      el("div", { class: "mmc-modal-head" }, [
        ...(headerTools.length ? [el("div", { class: "mmc-editor-sheet-caption" }, [
          caption, ...(detail ? [detail] : []),
        ])] : [caption, ...(detail ? [detail] : [])]),
        ...headerTools,
        closeButton,
      ]),
      ...(notice ? [notice] : []),
      el("div", { class: "mmc-editor-sheet-body" }, content),
    ]),
  ]);
  const lockObserver = locked ? lockEditorControls(overlay) : null;
  const unmount = mountOverlay(overlay, close);
  const localeView = { refreshLocale() {
    if (closed) return;
    caption.textContent = read(title);
    if (detail) { detail.textContent = read(subtitle); detail.hidden = !detail.textContent; }
    if (notice) notice.textContent = t("This card is locked and cannot be edited.");
    closeButton.title = t("Close");
  } };
  overlay.mmcLocaleView = localeView;
  stopLocaleWatch = watchUiLocale(localeView);
  return close;
}

function lockEditorControls(sheet) {
  const viewAction = ".mmc-close, .mmc-tl-section-toggle, .mmc-compiled-rail, .mmc-tool-compiled, .mmc-summary-task-help, summary";
  const disable = () => {
    for (const control of sheet.querySelectorAll("button, select, input")) {
      if (!control.matches(viewAction) && !control.disabled) control.disabled = true;
    }
    for (const field of sheet.querySelectorAll("textarea")) field.readOnly = true;
    for (const field of sheet.querySelectorAll('[contenteditable="true"]')) {
      field.setAttribute("contenteditable", "false");
      field.setAttribute("aria-readonly", "true");
    }
  };
  // The editor repaints controls when reference probes or locale updates land.
  const observer = typeof MutationObserver === "function" ? new MutationObserver(disable) : null;
  observer?.observe(sheet, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "contenteditable"] });
  disable();
  for (const name of ["beforeinput", "input", "cut", "paste", "dragstart", "drop"]) {
    sheet.addEventListener(name, event => { event.preventDefault(); event.stopImmediatePropagation(); }, true);
  }
  sheet.addEventListener("click", event => {
    if (event.target.closest?.(viewAction)) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  return observer;
}

/** Focus a box and put the caret after everything in it — where the writing
 *  was when the face handed it over. */
export function focusEnd(element) {
  element.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

// What a click belongs to instead of to the prompt: a control that answers for
// itself, and the two regions of the panel that are not the writing area — the
// pill row and the rewrite below it, which has boxes of its own.
const NOT_THE_PROMPT =
  "button, input, select, textarea, a, summary, [contenteditable], .mmc-pills, .mmc-refined,"
  + " .mmc-compiled";

export class PromptBox {
  /**
   * @param {object} hooks
   * @param {()=>object} hooks.getState      current creator state
   * @param {(text:string)=>void} hooks.onInput   prompt text changed
   * @param {boolean} [hooks.replaceHandles] click a citation to replace it
   *   in this prompt, optionally replacing all exact matches in this prompt
   * @param {(row:object)=>string|null} hooks.onAttach  attach an input-folder file, -> handle
   * @param {(kind:string)=>string|null} hooks.attachBlocked  why attaching is impossible, or null
   * @param {()=>object[]} [hooks.getPool]   the piece's reference pool, for a
   *   timeline segment: citable by handle, never attached — writing the chip is
   *   what attaches it at queue time
   * @param {()=>Array<{handle:string, label:string, file:string}>} [hooks.getScreens]
   *   the screens this state replaces (`screens.js`). Cited by handle like an
   *   attachment — the chip is where the screen is in the shot — and never
   *   attached by citing: a screen exists because it was set up on the card
   * @param {()=>object[]} [hooks.getCast]   the piece's cast. Cited exactly as a
   *   pool asset is, and recognised differently: a subject's name is only a
   *   citation because somebody declared it, so the chips are built from this
   *   list rather than from a shape
   * @param {(member:object)=>string|null} [hooks.castFromLibrary]  cast one
   *   kept member into the piece and answer with the name they landed under.
   *   Absent where there is no piece to cast them into — a card's editor is one
   *   shot of a piece whose cast is owned a level up — and the roster is left
   *   out of the menu with it.
   * @param {()=>string} [hooks.attachedLabel]  what to call `getState().assets`
   *   in the menu. The timeline's global prompt is written against the piece's
   *   own pool rather than a card's attachments, and "Attached" would name it
   *   as something it is not.
   * @param {()=>string} [hooks.referenceCategoryLabel]  a references-only @ menu label.
   * @param {(over:boolean)=>void} [hooks.onOverflow]  the text stopped fitting
   *   the box, or started fitting it again. What a node face does about that is
   *   its own business — see `CreatorEditor.onPromptOverflow`.
   * @param {(handle:string, chip:HTMLElement)=>void} [hooks.onRefChip]  a file's
   *   chip was clicked. Where a host offers it, the chip is a control — the
   *   chat's composer opens a menu of what the file is for (a start frame, an
   *   end frame, its look) and writes the answer back with `setScope`.
   * @param {(handle:string)=>void} [hooks.onCastChip]  a subject's name in the
   *   sentence was clicked. The name is where a subject is used, so it
   *   is also the obvious place to ask what they are made of — see
   *   `CreatorEditor.openCastMember`, which summons the shelf onto them.
   * @param {(row:object)=>string|null} [hooks.castStyle]  cast one atlas
   *   look into the piece and answer with the handle it landed under. Absent
   *   where there is no piece to cast it into — the same rule `castFromLibrary`
   *   follows — and the Style rows are left out of the `/` menu with it.
   * @param {(scope:string)=>void} [hooks.openLibrary]  open the preset library
   *   on a scope — the `/` menu's door onto the style atlas and the cast
   *   library. Absent where there is no node for a preset to land on, and the
   *   rows are left out of the menu with it.
   * @param {()=>void} [hooks.onBrowse]  open the file picker — the `/` menu's
   *   door onto the input folder, for a file whose name you do not know.
   * @param {()=>Array<{words:string[], hue:number}>} [hooks.wakes]  for each
   *   cast file that is awake in this shot on its words, the words and the
   *   owner's hue — underlined where the sentence says them. See
   *   `paintVariations`; nothing without `pick`.
   * @param {(handles:string[])=>void} [hooks.onUncited]  chips that were in the
   *   box a keystroke ago and are not in it now. Deleting a chip is how this
   *   redesign takes a reference or a cast member out of a shot, so the host has
   *   to hear about it — see `CreatorEditor.dropCited`.
   * @param {()=>void} [hooks.onSubmit]  Enter sends rather than breaking the
   *   line, and Shift+Enter breaks it — the chat composer's contract.
   * @param {(handles:string[])=>void} [hooks.onCited]  chips that are in the box
   *   now and were not a keystroke ago — typed, pasted, undone or picked from
   *   the menu. The other half of `onUncited`: deleting a mention mutes the
   *   reference, so writing one back has to bring it live again — see
   *   `CreatorEditor.liveCited`. A name already in the box is not reported
   *   again: its file muted while it stands written is the row's own mute
   *   button, and a second mention is not a request to undo that.
   */
  constructor(hooks) {
    // A library preview edits a draft, not the node that supplied its names.
    // Keep this an explicit capability: spreading a live editor's hooks must
    // never allow preview typing to attach/mute files or open another editor.
    if (hooks.citationOnly) hooks = {
      citationOnly: true, readOnly: hooks.readOnly, personalPrompts: hooks.personalPrompts, singleLine: hooks.singleLine,
      getState: hooks.getState, getCast: hooks.getCast, getPool: hooks.getPool,
      personalPromptMode: hooks.personalPromptMode, personalPromptPiece: hooks.personalPromptPiece,
      getScreens: hooks.getScreens, attachedLabel: hooks.attachedLabel,
      referenceCategoryLabel: hooks.referenceCategoryLabel,
      finalCatalog: hooks.finalCatalog,
      attachBlocked: hooks.attachBlocked ?? (() => null),
      onInput: hooks.onInput, placeholder: hooks.placeholder,
      techniqueOwner: hooks.techniqueOwner, techniqueLayer: hooks.techniqueLayer,
      techniqueField: hooks.techniqueField, chipSlot: hooks.chipSlot,
      editableChips: hooks.editableChips, onTechniqueEdit: hooks.onTechniqueEdit,
      onDialogueEdit: hooks.onDialogueEdit, onNonverbalEdit: hooks.onNonverbalEdit,
    };
    this.hooks = hooks;
    this.speechText = "";
    this.speechRangeClose = null;
    const input = this.hooks.onInput;
    this.hooks.onInput = text => { if (!hooks.readOnly) { this.syncSpeechMetadata(text); input(text); } };
    this.menu = null;
    // Where the typed "@query" that opened the menu sits, as a character offset
    // into `getValue`. `dismissMenu` erases it; `onEdit` keeps it current.
    this.typed = null;
    // The handles the box is showing as chips, as of the last time anything
    // wrote to it. `onEdit` diffs against this to find the ones a keystroke just
    // deleted — see `censusChips`.
    this.chipped = new Set();

    this.root = el("div", {
      // The second class is the affordance: a cast chip is only worth a pointer
      // where clicking it opens somebody, and that is the host's answer
      // rather than the box's.
      class: `mmc-prompt${!hooks.readOnly && hooks.onCastChip ? " mmc-prompt-castable" : ""}${
        !hooks.readOnly && hooks.replaceHandles ? " mmc-prompt-replaceable" : ""}`,
      contenteditable: hooks.readOnly ? "false" : "true",
      ...(hooks.readOnly ? { tabindex: 0, "aria-readonly": "true" } : {}),
      spellcheck: "false",
      role: "textbox",
      "aria-multiline": "true",
      // Both openings, because the second one was invisible: the box answers
      // "/" with the cast library, the input folder and the style atlas, and
      // nothing on screen said so — a placeholder that named only "@" read as
      // the complete list of what the box does.
      "data-placeholder": hooks.placeholder
        ?? t(PROMPT_UI_LABELS["data-placeholder"]),
      // The same line in two halves for the fullscreen shell's simple view,
      // which draws the ask as the placeholder and the two openings as a
      // helper line under it — see styles/fullscreen.js.
      "data-ask": t(PROMPT_UI_LABELS["data-ask"]),
      "data-openings": t(PROMPT_UI_LABELS["data-openings"]),
    });
    this.defaultLabels = Object.fromEntries(Object.entries(PROMPT_UI_LABELS)
      .filter(([name]) => name !== "data-placeholder" || hooks.placeholder == null)
      .map(([name, key]) => [name, { key, value: this.root.getAttribute(name) }]));

    // Text dragged in, held to the same rule as text pasted in. Left to the
    // browser this is the one editing route into the box that arrives as
    // markup — a drop carries `text/html` and the default handler inserts it
    // whole, wrappers and all, into a box whose every other route is plain
    // text. See `onPaste`, which this is the same handler as.
    if (!hooks.readOnly) {
      this.root.addEventListener("input", event => this.onEdit(event));
      this.root.addEventListener("keydown", event => this.onKeyDown(event), true);
      this.root.addEventListener("paste", event => this.onPaste(event));
      this.root.addEventListener("drop", event => this.onPaste(event));
    }
    for (const name of ["copy", "cut"]) this.root.addEventListener(name, (event) => {
      const spot = this.captureInsertion();
      if (spot.end <= spot.start || !event.clipboardData) return;
      event.preventDefault();
      event.clipboardData.setData("text/plain", this.getValue().slice(spot.start, spot.end));
      if (name === "cut" && !hooks.readOnly) this.replaceRange(spot, "");
    });
    // The grace period is for the click that is landing on a menu row: that
    // closes the menu itself, and a dismissal arriving after it would erase the
    // name it just wrote. `dismissMenu` no-ops once the menu is gone.
    //
    // Focus landing *inside* the menu is not the box being left: the quote
    // menu's "describe a voice" is a text field, and focusing it blurs the box,
    // so without this exception the field was torn down 120ms after it appeared
    // and there was no way to type a word into it.
    this.root.addEventListener("blur", () => setTimeout(() => {
      if (hooks.readOnly) return;
      if (this.replacing?.previewing) return;
      if (this.menu?.contains(document.activeElement)) return;
      this.finishTyping();
    }, 120));
    // A subject's name, opened on. The chip is contenteditable="false", so a
    // click on it had nowhere to put a caret and did nothing — which makes the
    // gesture free, and it is the right one besides: the name in the sentence is
    // where somebody is *used*, so it is the shortest way to ask what they are
    // made of. One click rather than two, because the chip already wears the
    // pointer and a pointer that wants two presses is a pointer that lies.
    //
    // A reference may also open a preview or a menu if its editor supplies one.
    // The caret and Backspace still remove chips as usual.
    this.root.addEventListener("click", (event) => {
      if (hooks.readOnly) return;
      const remove = event.target?.closest?.(".mmc-chip-remove");
      if (remove && this.root.contains(remove)) {
        event.preventDefault(); event.stopPropagation();
        this.removeChip(remove.closest("[data-say]")); return;
      }
      // A spoken line first: it is a chip that holds a name, so the cast test
      // below would answer for the name inside it and open somebody instead of
      // the line they are saying.
      if (this.caretPress) { this.caretPress = false; return; }
      const technique = event.target?.closest?.(".mmc-technique-chip[data-say]");
      if (technique && this.root.contains(technique)) {
        event.preventDefault(); this.editTechnique(technique); return;
      }
      const sound = event.target?.closest?.(".mmc-say.mmc-nonverbal[data-say]");
      if (sound && this.root.contains(sound)) {
        event.preventDefault(); this.editNonverbal(sound); return;
      }
      const said = event.target?.closest?.(".mmc-say.mmc-dialogue")
        ?? event.target?.closest?.("[data-say]:not(.mmc-speaker-token)");
      if (said && this.root.contains(said)) {
        event.preventDefault();
        this.editSaid(said);
        return;
      }
      const replace = this.replaceChip(event);
      if (replace) {
        event.preventDefault();
        this.editHandle(replace);
        return;
      }
      const chip = this.castChip(event);
      if (chip) {
        event.preventDefault();
        this.hooks.onCastChip?.(chip.dataset.handle);
        return;
      }
      const ref = this.refChip(event);
      if (!ref) return;
      event.preventDefault();
      this.closeMenu();
      this.hooks.onRefChip(ref.dataset.handle, ref);
    });
    // A press on a name is a command, and a command is not a selection. Left to
    // the browser, a click on a contenteditable="false" chip selects the whole
    // node — the name turns into a blue block and stays one until you click
    // somewhere else, which is a lot of noise for a press whose whole visible
    // result is a panel opening under it.
    //
    // Cancelled at mousedown, because that is where the selection is made.
    // Cancelling it there does not cancel the click, which is what carries the
    // gesture — see the listener above. It does mean a press on a name no
    // longer puts the caret beside it; that is the right trade for a chip you
    // are pressing on purpose, and the text either side of it is a character
    // away.
    //
    // Only the names, and only where they open somebody. A file's chip is not a
    // control, so selecting it is the ordinary thing to be doing with it.
    this.root.addEventListener("mousedown", (event) => {
      if (hooks.readOnly) return;
      if (event.button !== 0 || event.shiftKey) return;
      const before = this.caretBeforeChip(event);
      if (before !== null) {
        event.preventDefault();
        this.caretPress = true;
        this.placeCaret(before);
        return;
      }
      this.caretPress = false;
      if (this.replaceChip(event) || this.castChip(event) || this.refChip(event)
          || event.target?.closest?.("[data-say]")) event.preventDefault();
    });

    // The graph canvas swallows keys and drags otherwise, and answers a copy
    // or a cut in here by taking one of the graph — the same document listener
    // and the same blind spot as the paste one; see `onPaste`. Today a text
    // selection talks it out of that, and a selection is what a copy is, but
    // that is their guard holding rather than ours.
    for (const name of ["keyup", "pointerdown", "pointerup", "copy", "cut"]) {
      this.root.addEventListener(name, (event) => event.stopPropagation());
    }
    // The wheel is not just swallowed: a box that has overflowed has to scroll
    // on it, and stopping the event alone left the text where it was while the
    // canvas zoomed anyway. See `keepScroll` — it hands the gesture back at
    // either end of the text, so zooming over a short prompt still works.
    keepScroll(this.root);

    // The box's own disclosure, shown only while a rewrite stands in for it.
    // `frame` is what a caller mounts; `root` stays the editable, because
    // everything else in here — the caret, the chips, the @ menu — is about
    // the editable and nothing about the wrapper.
    this.superseded = false;
    this.excerpt = el("span", { class: "mmc-prompt-excerpt" });
    // The highlight ranges this box has painted, so a repaint removes its own
    // and nobody else's.
    this.painted = [];

    // ---- what the model reads -----------------------------------------------
    //
    // The sentence you write is not the prompt that is queued. The compiler
    // wraps it in the guide's sections, defines every reference the tokenizer
    // will be shown, states what becomes of each one and summarises the job —
    // and none of that was visible anywhere, so the way to find out what had
    // been sent was to read the console or guess.
    //
    // It is shown *under* the sentence rather than in place of it. The first
    // attempt was a pair of tabs that swapped the two, and swapping was the
    // mistake: the compiled prompt contains your sentence, so putting them in
    // the same rectangle one at a time asks you to hold the first in your head
    // to see what the second added — and for a shot with nothing to declare the
    // two look near enough identical that the feature reads as broken. Stacked,
    // the difference is the thing on screen.
    //
    // Read-only, and derived: a caret in here would be a caret in something the
    // next keystroke rewrites. The way to change it is to change the sentence.
    this.compiledOpen = false;
    // One request at a time per box. `refreshCompiled` is called on every edit
    // and on every render, and the first version fired a fetch for each of them
    // and dropped every answer but the newest — which, while renders kept
    // arriving, was never any of them, so the panel stayed empty forever. In
    // flight, a new ask sets `dirty` and is served by one more fetch when the
    // current one lands.
    this.compiledBusy = false;
    this.compiledDirty = false;

    this.compiledStatus = el("span", { class: "mmc-compiled-status" });
    this.compiledDoc = el("div", { class: "mmc-compiled-doc" });
    keepScroll(this.compiledDoc);
    this.compiledRail = el("button", {
      class: "mmc-compiled-rail", type: "button", "aria-expanded": false,
      onclick: (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.setCompiledOpen(!this.compiledOpen);
      },
    }, [
      icon("chevron", 12),
      el("span", { class: "mmc-compiled-title", text: t("What the model reads") }),
      this.compiledStatus,
    ]);
    // Only where somebody can answer for the finished prompt. A host that
    // cannot compile the piece gets the box it always had rather than a rail
    // that opens onto an apology. Empty, the CSS takes it out of the layout.
    this.compiled = el("div", { class: "mmc-compiled" },
                       hooks.compiled ? [this.compiledRail, this.compiledDoc] : []);
    this.compiled.addEventListener("pointerdown", (event) => event.stopPropagation());

    this.head = el("summary", { class: "mmc-prompt-head" }, [
      icon("chevron", 12),
      el("span", { class: "mmc-prompt-head-name", text: t("your prompt") }),
      this.excerpt,
    ]);
    this.libraryButton = (hooks.personalPrompts || !hooks.citationOnly && hooks.techniqueField)
      ? personalPromptButton(() => this, { disabled: !!hooks.readOnly }) : null;
    this.frame = el("details", { class: "mmc-prompt-fold" }, [this.head,
      this.libraryButton && el("div", { class: "mmc-personal-prompt-field-tools" }, [this.libraryButton]),
      this.root, this.compiled]);
    this.frame.open = true;
    this.frame.addEventListener("toggle", () => this.syncExcerpt());
    this.frame.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.speechDrag = hooks.readOnly || hooks.citationOnly && !hooks.editableChips ? null : attachSpeechDrag(this);
  }

  /** Release only an isolated library draft; live editors keep their normal
   * lifecycle. Pending blur callbacks cannot recreate a detached draft menu. */
  disposeDraft() {
    if (this.hooks.citationOnly) this.dispose();
  }

  /** Release an editor that its owning panel has permanently retired. */
  dispose() {
    if (this.draftDisposed) return;
    this.draftDisposed = true;
    this.speechRangeClose?.(); this.speechRangeClose = null;
    this.speechDrag?.destroy();
    this.techniqueLayout?.destroy();
    this.compiledChipLayout?.destroy();
    this.setCompiledOpen(false);
    this.closeMenu();
    this.paintWhenShown?.disconnect();
    this.paintWhenShown = null;
    if (HIGHLIGHTS) for (const [which, range] of this.painted) HIGHLIGHTS[which].delete(range);
    this.painted = [];
    this.hooks.onInput = () => {};
  }

  /**
   * Open or close the compiled prompt.
   *
   * Opening draws the waiting state first and asks second, so the rail never
   * expands onto nothing: whatever the fetch does, there is already a shape
   * under it saying that a shape is coming.
   */
  setCompiledOpen(open) {
    this.compiledRevision = (this.compiledRevision ?? 0) + 1;
    this.compiledChildClose?.(); this.compiledChildClose = null;
    this.compiledOpen = !!open && !!this.hooks.compiled;
    this.compiled.classList.toggle("open", this.compiledOpen);
    this.compiledRail.setAttribute("aria-expanded", String(this.compiledOpen));
    if (!this.compiledOpen) {
      this.compiledDoc.replaceChildren();
      this.compiledStatus.textContent = "";
      this.compiled.classList.remove("problem");
      return;
    }
    this.drawWaiting();
    this.refreshCompiled();
  }

  /**
   * Re-read the finished prompt, if it is open.
   *
   * Called by the host whenever the piece changes — a chip attached, somebody
   * cast, a word typed — because all of those change the prompt without going
   * anywhere near the box. A no-op while the rail is closed, so the host can
   * call it on every edit without thinking about it.
   */
  async refreshCompiled() {
    if (!this.compiledOpen || !this.hooks.compiled) return;
    this.compiledRevision = (this.compiledRevision ?? 0) + 1;
    this.compiledChildClose?.(); this.compiledChildClose = null;
    if (this.compiledBusy) { this.compiledDirty = true; return; }
    this.compiledBusy = true;
    this.compiledDirty = false;
    this.compiled.classList.add("loading");

    let answer;
    try {
      answer = await this.hooks.compiled();
    } catch (problem) {
      // A host that throws is a fact about this pack, not about the prompt, so
      // it is reported in the panel rather than left as an unhandled rejection
      // with an empty box under it — which is what the first version did.
      answer = { problem: String(problem?.message || problem) };
    }
    this.compiledBusy = false;
    this.compiled.classList.remove("loading");
    if (!this.compiledOpen) return;
    if (this.compiledDirty) return this.refreshCompiled();
    this.drawCompiled(answer || {});
  }

  /** Three bars where the sections will be. Shown while the first answer is
   *  outstanding, and again for nothing else — a re-read of an open panel
   *  keeps the text that is on screen and dims it, because replacing prose you
   *  are reading with bars on every keystroke is worse than a stale word. */
  drawWaiting() {
    this.compiled.classList.remove("problem");
    this.compiledStatus.textContent = t("compiling…");
    this.compiledDoc.replaceChildren(...[76, 92, 58].map((width) =>
      el("div", { class: "mmc-compiled-bar", style: { width: `${width}%` } })));
  }

  /**
   * Draw one compiled prompt.
   *
   * The text arrives as the compiler wrote it — blank-line separated blocks,
   * each one `field: prose` bar the instruction line, which has no field
   * because it is not a section. Splitting it back apart is presentation and
   * nothing else: the keys are shown as keys and the prose as prose, so a
   * document is legible as a document instead of as one long paragraph in the
   * same face and size as the box above it.
   *
   * The block holding your own sentence is marked, and it is the only thing in
   * here that is marked. That is the question the panel exists to answer — what
   * did the compiler add — and one accent answers it without a legend.
   */
  drawCompiled({ problem = "", note = "", text = "", message = "", tags = [] } = {}) {
    this.compiledChildClose?.(); this.compiledChildClose = null;
    const current = this.compiledRevision;
    const openTag = (binding, span) => {
      if (!this.compiledOpen || this.compiledBusy || current !== this.compiledRevision || !span.isConnected) return;
      this.compiledChildClose?.();
      this.compiledChildClose = openCompiledTagPreview(binding, { returnFocus: span,
        onClose: () => { this.compiledChildClose = null; } });
    };
    this.compiled.classList.toggle("problem", !!problem);

    if (problem) {
      this.compiledStatus.textContent = t("could not compile");
      this.compiledDoc.replaceChildren(el("p", { class: "mmc-compiled-problem", text: localizeDiagnostic(problem) }));
      return;
    }

    this.compiledStatus.textContent = localizeDiagnostic(note);
    // The panel talking rather than a prompt to show: a clip that generates
    // nothing has no wire keys, and dressing our sentence in one would be
    // inventing a field the model is never handed.
    if (message) {
      this.compiledDoc.replaceChildren(el("p", { class: "mmc-compiled-note", text: localizeDiagnostic(message) }));
      return;
    }

    const blocks = compiledBlocks(text);
    if (!blocks.length) {
      this.compiledDoc.replaceChildren(el("p", {
        class: "mmc-compiled-empty",
        text: t("Nothing is queued for this shot yet. Write a sentence above."),
      }));
      return;
    }

    const declared = blocks.filter((block) => block.key && !block.mine).length;
    this.compiledDoc.replaceChildren(
      ...blocks.map(({ key, value, mine }) => el("div", {
        class: `mmc-compiled-block${mine ? " mine" : ""}`,
      }, [
        el("div", { class: "mmc-compiled-key" }, [
          // The blocks with no field are the guide's alignment statements —
          // `contextir.instruction` and the preamble `ref_frame_alignment`
          // writes. They carry no wire key because they are not sections, so
          // the panel names them for what they say.
          el("span", { text: key || t("frame alignment") }),
          ...(mine ? [el("span", { class: "mmc-compiled-mine", text: t("yours") })] : []),
        ]),
        el("p", { class: "mmc-compiled-value" }, compiledTagNodes(value, tags, openTag)),
      ])),
      // Said plainly, because "it looks the same as what I typed" is the right
      // reading of this case and not a bug: a shot with no cast and no
      // references has nothing to define, so the compiler wraps the sentence
      // and adds nothing to it.
      ...(declared ? [] : [el("p", {
        class: "mmc-compiled-note",
        text: t("Nothing else is added — this shot has nothing to define, so your "
              + "sentence is the whole prompt."),
      })]),
    );
    this.compiledChipLayout ??= attachPromptChipLayout(this.compiledDoc);
    this.compiledChipLayout.schedule();
  }

  /**
   * Treat an element's dead space as part of the box.
   *
   * A contenteditable is only clickable where its box is, and its box is the
   * text's slot rather than the panel it sits in — so the panel's own padding
   * and the gaps between its rows look like the writing area and are not. A
   * click landing on one of them did nothing at all, which reads as a dead
   * node rather than as a near miss.
   *
   * The box itself is not involved: it stops its own pointerdown, so anything
   * arriving here is outside it and the caret goes to the end, which is where
   * someone clicking past the text is asking to write. Controls and the panel's
   * other regions are left alone — see `NOT_THE_PROMPT`.
   *
   * This is also the belt to the layout's braces. The box fills its slot again
   * (see the `::details-content` rule in styles/editor.js) and it should; this
   * is what means a future engine getting that wrong costs a few pixels of
   * padding rather than the whole panel.
   */
  claim(element) {
    if (this.hooks.readOnly) return;
    element.addEventListener("pointerdown", (event) => {
      // Nothing to focus while a rewrite stands in for the box: it is folded
      // away, and pulling the caret into a hidden box would be a click that
      // scrolls the panel for no reason.
      if (!this.frame.open) return;
      if (event.target.closest(NOT_THE_PROMPT)) return;
      event.preventDefault();
      focusEnd(this.root);
    });
  }

  // ---- value <-> DOM -------------------------------------------------------

  /**
   * The box, as the text `compile.py` parses.
   *
   * The DOM in here is meant to be flat — text nodes and chips, nothing else —
   * and everything this class does keeps it that way: Enter inserts a literal
   * "\n" rather than letting the browser wrap a line in a <div>, paste and drop
   * are forced to plain text. But "meant to be" is not "guaranteed": undo
   * restores the engine's own snapshot rather than ours, and Ctrl+B and friends
   * are the browser's commands on a contenteditable and wrap what is selected.
   *
   * So this reads whatever is actually there rather than what should be. It
   * used to walk the top level only, which was fine for the text — a wrapper's
   * `textContent` still carries it — and quietly wrong for everything that is
   * not text: a chip inside a wrapper came out as its label, and the *line
   * break a block wrapper is* came out as nothing at all. That is a paragraph
   * boundary disappearing from a prompt on a keystroke nobody would connect to
   * it, and the state is written from here on every one of them, so the loss is
   * saved as soon as it happens.
   */
  getValue() {
    let text = "";
    const walk = (parent) => {
      for (const node of parent.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          text += bare(node.nodeValue);
        } else if (node.dataset?.say !== undefined) {
          // Before the handle branch and before the walk: a spoken line holds
          // names inside it, and descending would come back with the speaker
          // twice and the tag not at all.
          text += node.dataset.say;
        } else if (node.dataset?.handle) {
          text += `@${node.dataset.handle}${node.dataset.scope ? `:${node.dataset.scope}` : ""}`;
        } else if (node.tagName === "BR") {
          // Enter writes a literal newline (see the header), so a <br> is the
          // browser's: the one it leaves after the last character is deleted,
          // or appends after a trailing newline. At the end it stands for
          // nothing — reading it as a line made a cleared box serialize as
          // "\n", and that is a prompt that never shows its placeholder.
          if (node !== this.root.lastChild) text += "\n";
        } else {
          // A block the engine put there is a line, and the newline it stands
          // for is the thing that would otherwise vanish. Not before the first
          // one: the browser wraps the *whole* content as readily as the tail
          // of it, and that must not grow a leading blank line.
          if (BLOCK.has(node.tagName) && text && !text.endsWith("\n")) text += "\n";
          walk(node);
        }
      }
    };
    walk(this.root);
    return text;
  }

  setValue(text) {
    const before = this.getValue();
    this.rememberSpeechRanges(before);
    if (before !== text && readSpeechRanges(this, text) === null) {
      const ranges = readSpeechRanges(this, before);
      if (ranges !== null) writeSpeechRanges(this, text, rebaseSpeechRanges(before, text, ranges));
    }
    this.speechText = text;
    this.rememberSpeechRanges(text);
    if (before === text) return;
    this.root.replaceChildren(...this.build(text));
    this.censusChips();
    this.syncExcerpt();
    this.reportOverflow();
    this.paintVariations();
  }

  syncSpeechMetadata(text) {
    this.rememberSpeechRanges(this.speechText);
    if (this.speechText !== text && readSpeechRanges(this, text) === null) {
      const ranges = readSpeechRanges(this, this.speechText);
      const positioned = text === this.getValue() ? this.speechRangesFromDOM(text) : null;
      if (ranges !== null) writeSpeechRanges(this, text,
        positioned ?? rebaseSpeechRanges(this.speechText, text, ranges));
    }
    this.speechText = text;
    this.rememberSpeechRanges(text);
  }

  rememberSpeechRanges(text) {
    const owner = this.hooks.techniqueOwner?.(), slot = this.hooks.chipSlot?.();
    const layer = this.hooks.techniqueLayer, field = this.hooks.techniqueField;
    const record = layer === "refined" ? owner?.refined : layer === "translation" ? owner?.translations?.[field] : owner;
    const context = [owner, slot, layer, field, record];
    if (!this.speechHistoryContext?.every((value, i) => value === context[i])) {
      this.speechHistory = new Map();
      this.speechHistoryContext = context;
    }
    const ranges = readSpeechRanges(this, text);
    if (ranges === null || text.length > 262144) return;
    this.speechHistory.delete(text);
    this.speechHistory.set(text, ranges.map(range => ({ ...range })));
    let size = [...this.speechHistory.keys()].reduce((sum, key) => sum + key.length, 0);
    while (size > 1048576 || this.speechHistory.size > 24) {
      const key = this.speechHistory.keys().next().value;
      size -= key.length;
      this.speechHistory.delete(key);
    }
  }

  restoreSpeechRanges(text) {
    this.rememberSpeechRanges(this.speechText);
    const ranges = this.speechHistory?.get(text);
    return ranges !== undefined && writeSpeechRanges(this, text, ranges);
  }

  speechRangesFromDOM(text) {
    if (!this.root.querySelectorAll) return null;
    const ranges = [];
    for (const chip of this.root.querySelectorAll(".mmc-say.mmc-dialogue[data-say], .mmc-say.mmc-nonverbal[data-say]")) {
      const index = [...chip.parentNode.childNodes].indexOf(chip);
      const start = this.offsetOf(chip.parentNode, index), raw = chip.dataset.say;
      if (start === null || start === undefined || text.slice(start, start + raw.length) !== raw) return null;
      ranges.push({ start, end: start + raw.length, raw,
        kind: chip.classList.contains("mmc-dialogue") ? "dialogue" : "sound" });
    }
    return ranges;
  }

  /** Whether the text has outgrown the box it is in. Measured rather than
   *  counted: how much fits is the node's height, the font and the wrapping,
   *  and none of those is a number this could hold. */
  overflowing() {
    return this.root.scrollHeight - this.root.clientHeight > 4;
  }

  reportOverflow() {
    this.hooks.onOverflow?.(this.overflowing());
  }

  /** Syntax identifies a tag; attachment state only decides its presentation.
   *  An unconnected tag is still a tag, never an attachment to recreate. */
  build(text) {
    // Technique bodies are authored atoms. Parse them before dialogue and
    // references so their saved syntax never becomes nested editable chips.
    const finalCatalog = this.hooks.citationOnly ? this.hooks.finalCatalog?.() : null;
    const references = part => !finalCatalog ? this.buildRefs(part)
      : referenceTagNodes(part, finalCatalog.tags).flatMap(node => {
        if (node.nodeType === Node.TEXT_NODE) return this.buildRefs(node.nodeValue);
        const label = node.dataset?.modelTag;
        if (label?.startsWith("@")) return this.buildRefs(label);
        // Clone presentation only: compiled-tag click handlers open another
        // viewer, and an isolated draft must never bring that behavior along.
        const atom = node.cloneNode(true);
        if (label) { atom.dataset.say = label; atom.contentEditable = "false"; }
        for (const name of ["role", "tabindex", "aria-haspopup"]) atom.removeAttribute(name);
        return [atom];
      });
    const ranges = readSpeechRanges(this, text);
    const out = techniqueNodes(text, (plain, start) => dialogueNodes(plain, references, null,
      ranges === null ? {} : { ranges: ranges.filter(range => range.start >= start && range.end <= start + plain.length)
        .map(range => ({ ...range, start: range.start - start, end: range.end - start })) }));
    if (!this.draftDisposed && out.some(node => node.matches?.(PROMPT_CHIP_SELECTOR))) {
      this.techniqueLayout ??= attachPromptChipLayout(this.root);
      this.techniqueLayout.schedule();
    }
    for (const chip of out) {
      if (this.hooks.readOnly || this.hooks.citationOnly && !this.hooks.editableChips) {
        // Preserve and paint pasted authored atoms, without offering another
        // composer whose actions would belong to the source editor's scope.
        chip.removeAttribute?.("role");
        chip.removeAttribute?.("tabindex");
        if (chip.classList?.contains("mmc-say")) chip.removeAttribute("title");
        continue;
      }
      if (chip.classList?.contains("mmc-technique-chip")) {
        chip.setAttribute("role", "button");
        chip.tabIndex = 0;
      } else if (chip.classList?.contains("mmc-dialogue") || chip.classList?.contains("mmc-nonverbal")) {
        chip.setAttribute("role", "button");
        chip.tabIndex = 0;
        chip.title = chip.classList.contains("mmc-nonverbal") ? t("Edit nonverbal sound")
          : t("Edit dialogue — {language}", { language: t(chip.dataset.language || "Language not set") });
      }
      if (chip.matches?.(".mmc-technique-chip, .mmc-dialogue, .mmc-nonverbal")) {
        chip.classList.add("mmc-chip-removable");
        chip.append(el("button", { class: "mmc-chip-remove", type: "button", contenteditable: "false",
          title: t("Remove chip"), "aria-label": t("Remove chip"),
        }, [icon("close", 10)]));
      }
    }
    return padded(out);
  }

  /** The half of `build` that was all of it: text -> [text nodes, ref chips]. */
  buildRefs(text) {
    const pattern = /\(S(@[A-Za-z][A-Za-z0-9_]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_]*)*)\)/g;
    const out = [];
    let at = 0;
    let match;
    while ((match = pattern.exec(text))) {
      if (match.index > at) out.push(...this.buildHandleRefs(text.slice(at, match.index)));
      const who = match[1].split(",").map((handle) => handle.trim().slice(1));
      const { cast, off, missing } = this.referenceStatus(text);
      out.push(el("span", { class: "mmc-speaker-token", contenteditable: "false",
        "data-say": match[0], "data-speakers": who.join(","),
        title: t("Speaker numbers are assigned when the prompt is compiled.") },
      who.flatMap((handle, index) => [
        ...(index ? [document.createTextNode(", ")] : []),
        this.chip(handle, cast.has(handle), off.has(handle), null, missing.has(handle)),
      ])));
      at = pattern.lastIndex;
    }
    if (at < text.length) out.push(...this.buildHandleRefs(text.slice(at)));
    return out;
  }

  buildHandleRefs(text) {
    const { cast, off, missing } = this.referenceStatus(text);
    const out = [];
    let at = 0;
    // A file's handle may wear what it is cited as (`@pic-2:start`); a name
    // never does, so the suffix is only read after a handle-shaped citation.
    const pattern = /(?:(?<![\w@])|(?<=\(S))@(?:([A-Za-z]+-\d+)(?::([a-z]+))?|([A-Za-z][A-Za-z0-9_]*))(?![A-Za-z0-9_-])/g;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const handle = match[1] ?? match[3];
      const scope = match[1] ? (match[2] ?? null) : null;
      if (match.index > at) out.push(document.createTextNode(text.slice(at, match.index)));
      out.push(this.chip(handle, cast.has(handle), off.has(handle), scope, missing.has(handle)));
      at = match.index + match[0].length;
    }
    if (at < text.length) out.push(document.createTextNode(text.slice(at)));
    return out;
  }

  referenceStatus(text) {
    const assets = [...(this.hooks.getState().assets ?? []), ...(this.hooks.getPool?.() ?? [])];
    const cast = this.hooks.getCast?.() ?? [];
    return {
      cast: new Set(cast.map(subject => subject.handle)),
      off: new Set(assets.filter(asset => asset.enabled === false).map(asset => asset.handle)),
      missing: new Set(missingPromptHandles([text], assets, cast, this.hooks.getScreens?.() ?? [])),
    };
  }

  /** The cast chip an event landed on, if it landed on one that opens somebody.
   *  One answer for the two listeners that ask, so a press and the selection it
   *  must not make can never disagree about what was pressed. */
  castChip(event) {
    if (!this.hooks.onCastChip) return null;
    const chip = event.target?.closest?.(".mmc-ref-cast[data-handle]");
    return chip && this.root.contains(chip) ? chip : null;
  }

  chip(handle, subject = false, muted = false, scope = null, missing = null) {
    if (missing === null) missing = this.referenceStatus(`@${handle}`).missing.has(handle);
    const referenceAction = !subject && !missing && !this.hooks.readOnly && this.hooks.onRefChip;
    return el("span", {
      class: `mmc-ref${subject ? " mmc-ref-cast" : ""}${muted ? " mmc-ref-off" : ""}${missing ? " mmc-ref-missing" : ""}${referenceAction ? " mmc-ref-action" : ""} mmc-tag-${tagIndex(handle)}`,
      contenteditable: "false",
      "data-handle": handle,
      // What the file is cited as — `@pic-2:start`, `@pic-2:style` — kept on
      // the chip and written back into the text by `getValue`. A host that
      // offers a menu on the chip (`onRefChip`) is what sets it.
      ...(scope ? { "data-scope": scope } : {}),
      // Said on the chip, because a gesture nobody can see is a gesture nobody
      // finds. The pointer is the other half of it — see .mmc-prompt-castable.
      title: missing ? t("Unconnected tag @{handle}. Attach a reference or cast member with the same handle.", { handle })
        : this.hooks.replaceHandles
        ? t("Replace @{handle}", { handle })
        : subject && this.hooks.onCastChip
        ? t("Edit @{handle}", { handle })
        : referenceAction
          ? this.hooks.referenceCategoryLabel ? t("Reference preview") : t("What @{handle} is for", { handle })
          : undefined,
      text: `@${handle}${scope ? `:${scope}` : ""}`,
    });
  }

  /** Change what a file's chip is cited as, in place. `null` clears it. */
  setScope(chip, scope) {
    const handle = chip.dataset.handle;
    if (scope) chip.dataset.scope = scope; else delete chip.dataset.scope;
    chip.textContent = `@${handle}${scope ? `:${scope}` : ""}`;
    this.hooks.onInput(this.getValue());
  }

  /** The file chip an event landed on, where the host offers a menu on one. */
  refChip(event) {
    if (!this.hooks.onRefChip) return null;
    const chip = event.target?.closest?.(".mmc-ref-action[data-handle]");
    return chip && this.root.contains(chip) ? chip : null;
  }

  replaceChip(event) {
    if (!this.hooks.replaceHandles) return null;
    const chip = event.target?.closest?.(".mmc-ref[data-handle]");
    return chip && this.root.contains(chip) ? chip : null;
  }

  /** Read offsets as getValue does, including browser-created wrappers. */
  handleOffset(chip) {
    let text = "";
    const walk = (parent) => {
      for (const node of parent.childNodes) {
        if (node === chip) return true;
        if (node.nodeType === Node.TEXT_NODE) text += bare(node.nodeValue);
        else if (node.dataset?.say !== undefined && node.contains(chip)) {
          text += node.dataset.say.slice(0, node.dataset.say.indexOf(`@${chip.dataset.handle}`));
          return true;
        }
        else if (node.dataset?.say !== undefined) text += node.dataset.say;
        else if (node.dataset?.handle) {
          text += `@${node.dataset.handle}${node.dataset.scope ? `:${node.dataset.scope}` : ""}`;
        } else if (node.tagName === "BR") text += "\n";
        else {
          if (BLOCK.has(node.tagName) && text && !text.endsWith("\n")) text += "\n";
          if (walk(node)) return true;
        }
      }
      return false;
    };
    return walk(this.root) ? text.length : null;
  }

  editHandle(chip) {
    const at = this.handleOffset(chip);
    if (at === null) return;
    this.closeMenu();
    const handle = chip.dataset.handle;
    const cast = (this.hooks.getCast?.() ?? []).some((s) => s.handle === handle);
    const screen = (this.hooks.getScreens?.() ?? []).some((s) => s.handle === handle);
    this.replacing = {
      handle, at, before: this.getValue(), all: false,
      kind: cast ? "cast" : screen ? "screen" : "reference",
    };
    this.query = "";
    this.mode = "replace";
    this.anchor = chip.getBoundingClientRect();
    this.menu = el("div", {
      class: "mmc-mention mmc-pop mmc-handle-replace", role: "dialog",
      "aria-label": t("Replace @{handle}", { handle }),
    });
    const field = el("input", {
      class: "mmc-say-field", type: "text", spellcheck: "false",
      placeholder: t("Name or number — no @ needed"),
      "aria-label": t("Replacement handle"),
    });
    const scope = (all, label) => el("button", {
      class: "mmc-say-dial", type: "button", text: label,
      "aria-pressed": all === false,
      onclick: () => { this.replacing.all = all; this.updateReplacement(); },
    });
    const one = scope(false, t("This occurrence"));
    const every = scope(true, t("All matching in this segment"));
    const note = el("div", { class: "mmc-mention-sub mmc-handle-note", role: "status" });
    const list = el("div", { class: "mmc-handle-list" });
    const apply = el("button", {
      class: "mmc-say-dial mmc-handle-apply", type: "button", text: t("Replace"),
      onclick: () => this.applyReplacement(),
    });
    Object.assign(this.replacing, { field, one, every, note, list, apply });
    const actions = el("div", { class: "mmc-handle-actions" }, [
      el("button", {
        class: "mmc-say-dial", type: "button", text: t("Cancel"),
        onclick: () => { this.closeMenu(); this.root.focus(); },
      }), apply,
    ]);
    this.menu.append(
      el("div", { class: "mmc-mention-head", text: t("Replace @{handle}", { handle }) }),
      el("div", { class: "mmc-handle-search" }, [
        el("span", { class: "mmc-handle-prefix", text: "@", "aria-hidden": "true" }), field,
      ]),
      el("div", { class: "mmc-handle-scope", role: "group", "aria-label": t("Replacement scope") }, [one, every]),
      note, list, actions,
    );
    // Keep the old cast-editor shortcut available without replacing any text.
    if (cast && this.hooks.onCastChip) {
      actions.insertBefore(el("button", {
        class: "mmc-say-dial mmc-handle-edit", type: "button", text: t("Edit cast member"),
        onclick: () => { this.closeMenu(); this.hooks.onCastChip(handle); },
      }), actions.firstChild);
    }
    field.addEventListener("input", () => {
      this.query = field.value.trim().replace(/^@/, "").toLowerCase();
      this.active = 0;
      this.renderMenu();
      this.updateReplacement();
    });
    this.menu.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); this.closeMenu(); this.root.focus(); }
      if (event.target !== field) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault(); this.move(event.key === "ArrowDown" ? 1 : -1);
      }
      if (event.key === "Enter") {
        event.preventDefault();
        if (!this.replacementHandle()) this.choose(this.active);
        this.applyReplacement();
      }
    });
    floatAbove(this.menu);
    document.body.appendChild(this.menu);
    this.watchAway();
    this.renderMenu();
    this.updateReplacement();
    field.focus();
  }

  replacementHandle() {
    const value = this.replacing.field.value.trim().replace(/^@/, "").toLowerCase();
    const exact = this.flat.find((option) => option.handle.toLowerCase() === value);
    if (exact) return exact.handle;
    // Prefer the clicked handle's numbering family; do not invent a new name.
    const prefix = this.replacing.handle.match(/^(.*(?:_|-))\d+$/)?.[1]
      ?? `${this.replacing.handle}_`;
    const sibling = /^\d+$/.test(value)
      ? this.flat.find((option) => option.handle.toLowerCase() === `${prefix}${value}`.toLowerCase())
      : null;
    if (sibling) return sibling.handle;
    // Otherwise a number alone must identify one available handle unambiguously.
    const numbered = /^\d+$/.test(value)
      ? this.flat.filter((option) => option.handle.match(/(?:_|-)(\d+)$/)?.[1] === value)
      : [];
    return numbered.length === 1 ? numbered[0].handle : null;
  }

  updateReplacement() {
    const change = this.replacing;
    if (!change) return;
    const count = [...change.before.matchAll(handlePattern(change.handle))].length;
    change.one.setAttribute("aria-pressed", String(!change.all));
    change.every.setAttribute("aria-pressed", String(change.all));
    change.note.textContent = change.all
      ? t("{count} exact matches in this segment. Other prompts stay unchanged.", { count })
      : t("Only the clicked citation changes.");
    const target = this.replacementHandle();
    change.apply.disabled = !target || target === change.handle;
    change.apply.textContent = change.all ? t("Replace {count} matches", { count }) : t("Replace");
  }

  applyReplacement() {
    const change = this.replacing;
    if (!change) return;
    const handle = this.replacementHandle();
    if (!handle || handle === change.handle) return;
    if (this.getValue() !== change.before) {
      change.note.textContent = t("The prompt changed. Close and reopen the replacement picker.");
      return;
    }
    // Resolve again against today's state; a listed asset can be removed while open.
    if (!this.groups().some((group) => group.options.some((option) => option.handle === handle))) return;
    const text = replacePromptHandle(change.before, change.handle, handle, change.at, change.all);
    const before = this.chipped;
    const at = change.all
      ? replacePromptHandle(change.before.slice(0, change.at), change.handle, handle, 0, true).length
      : change.at;
    this.closeMenu();
    this.setValue(text);
    // The normal editing path owns waking and muting this shot's references.
    this.chipped = before;
    this.placeCaret(at + handle.length + 1);
    this.onEdit();
  }

  /** Resolve at the gesture, not at row creation: a file can be replaced while
   *  this read-only picker is open. Cast files already live in the current pool. */
  replacementPreviewFiles(option) {
    const state = this.hooks.getState();
    const assets = [...(state.assets ?? []), ...(this.hooks.getPool?.() ?? [])];
    const available = (asset) => isVisualReference(asset)
      || Boolean(asset?.filename) && (asset.kind === "audio" || asset.kind === "video" && asset.track === "sound");
    if (option.kind === "cast") {
      const subject = (this.hooks.getCast?.() ?? []).find((row) => row.handle === option.handle);
      return subject ? subjectFiles(subject)
        .map((handle) => assets.find((asset) => asset.handle === handle)).filter(available) : [];
    }
    if (option.kind === "screen") {
      const screen = (this.hooks.getScreens?.() ?? []).find((row) => row.handle === option.handle);
      if (!screen?.file) return [];
      const content = state.screens?.find((row) => row.handle === option.handle)?.content;
      const known = assets.find((asset) => asset.filename === screen.file);
      const path = parseMediaPath(screen.file).path;
      const kind = content?.filename === screen.file ? content.kind : known?.kind
        ?? (/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(path) ? "image"
          : /\.(mp4|webm|mov|mkv)$/i.test(path) ? "video" : null);
      return kind ? [{ filename: screen.file, kind, handle: screen.handle }] : [];
    }
    const source = option.kind === "attached" ? state.assets : this.hooks.getPool?.();
    const asset = (source ?? []).find((row) => row.handle === option.handle);
    return available(asset) ? [asset] : [];
  }

  previewReplacement(option, change) {
    if (this.replacing !== change || !this.menu?.isConnected || change.previewing) return;
    const files = this.replacementPreviewFiles(option);
    if (!files.length) return;
    const menu = this.menu;
    change.previewing = true;
    // Keep the input, scope and selection mounted, but below the isolated viewer.
    menu.style.display = "none";
    change.closePreview = openReferencePreview(files, {
      includeAudio: true, returnFocus: change.field,
      onClose: () => {
        if (this.replacing !== change || this.menu !== menu) return;
        change.previewing = false;
        change.closePreview = null;
        menu.style.display = "";
        this.place();
      },
    });
  }

  /**
   * Dim the box while a rewrite stands in for it — and fold it away.
   *
   * `compile.refined_body` replaces this text outright rather than adding to it,
   * so with a rewrite switched on the sentence in here is not queued at all —
   * it is only what the rewrite was written from. Nothing on screen said so, and
   * a full-brightness box in the middle of the panel reads as the thing being
   * sent.
   *
   * Dimming said it but did not make room for the rewrite that *is* queued: two
   * full descriptions of the same shot, stacked, doubled the node's height and
   * pushed the one that matters below the fold. So the box now folds into its
   * own first line the moment a rewrite takes over, and the chevron opens it
   * again — it is still editable, because editing it is how you ask for a new
   * rewrite. Only the transition folds it: a second refine leaves a box you
   * deliberately opened open.
   */
  setSuperseded(on) {
    on = !!on;
    const changed = on !== this.superseded;
    this.superseded = on;
    this.frame.classList.toggle("superseded", on);
    // Never folded while this is the prompt being queued: there would be
    // nothing standing in for it and no way back to the thing you are writing.
    if (changed || !on) this.frame.open = !on;
    this.root.classList.toggle("superseded", on);
    const why = t("Not queued while the rewrite below is on — that is what the model reads. "
                + "Edit this and refine again, or revert the rewrite, to send it.");
    this.root.title = on ? why : "";
    this.head.title = on ? why : "";
    this.syncExcerpt();
  }

  /** The folded row shows the sentence's own first line, so the box can be
   *  recognised without opening it. Newlines collapse: it is one line of room. */
  syncExcerpt() {
    if (!this.excerpt) return;
    // From the state rather than by walking the box: `onInput` has already put
    // the typed text there, and the state is what a rewrite is compared against.
    const text = unwrapTechniques(this.hooks.getState().prompt ?? "").replace(/\s+/g, " ").trim();
    this.excerpt.textContent = text || t("No prompt yet");
    this.excerpt.classList.toggle("empty", !text);
  }

  /** Update connection status in place, even while editing. Only an unfocused
   *  box is rebuilt, so half-typed names and the live selection stay untouched. */
  refresh() {
    const compiledTitle = this.compiledRail?.querySelector(".mmc-compiled-title");
    if (compiledTitle) compiledTitle.textContent = t("What the model reads");
    const headName = this.head?.querySelector(".mmc-prompt-head-name");
    if (headName) headName.textContent = t("your prompt");
    // Preferences can land after a node has mounted. Relabel only defaults
    // still owned by this box; section/pre-stage placeholders set by a caller
    // and the typed text/DOM selection remain untouched.
    for (const [name, label] of Object.entries(this.defaultLabels)) {
      const value = t(label.key);
      if (value !== label.value && this.root.getAttribute(name) === label.value) this.root.setAttribute(name, value);
      label.value = value;
    }
    const status = this.referenceStatus(this.getValue());
    for (const chip of this.root.querySelectorAll("[data-handle]")) {
      const handle = chip.dataset.handle;
      const next = this.chip(handle, status.cast.has(handle), status.off.has(handle),
        chip.dataset.scope ?? null, status.missing.has(handle));
      const speaker = chip.classList.contains("mmc-say-speaker");
      chip.className = speaker ? `mmc-say-speaker${status.missing.has(handle) ? " mmc-ref-missing" : ""}`
        : next.className;
      const title = speaker && !status.missing.has(handle) ? null : next.title;
      if (title) chip.title = title; else chip.removeAttribute("title");
    }
    for (const chip of this.root.querySelectorAll(".mmc-technique-chip[data-say]")) {
      const technique = parseTechniques(chip.dataset.say)[0];
      if (!technique) continue;
      const name = technique.recipe?.kind === "expression" ? t("Expression") : technique.title;
      if (technique.recipe?.kind === "expression") chip.querySelector(".mmc-technique-chip-title").textContent = name;
      chip.title = `${t("Edit technique — {name}", { name })}\n${technique.text}`;
      chip.setAttribute("aria-label", t("Technique — {name}", { name }));
    }
    for (const button of this.root.querySelectorAll(".mmc-chip-remove")) {
      button.title = t("Remove chip"); button.setAttribute("aria-label", t("Remove chip"));
    }
    this.censusChips();
    if (document.activeElement === this.root) return;
    const text = this.hooks.getState().prompt ?? "";
    const built = this.build(text);
    // Nothing to do where nothing changed, and this is not an optimisation.
    //
    // A press is a pointerdown and a click on *the same element*. The host
    // re-renders for its own reasons — a pill moved, a probe answered, a commit
    // landed — and every one of those used to replace the box's children, so the
    // chip a press had started on was detached before the browser could finish
    // the click on it. No click event, no error, nothing in the console: a name
    // in the sentence that simply does not open, broken by an edit nowhere near
    // this file. That is why the gesture has kept coming back broken.
    //
    // Compared as the finished nodes rather than as the source text, because
    // what makes a handle a chip is not in the text: the cast and the pool
    // decide it, and either can change while the sentence does not.
    if (!this.sameAs(built)) this.root.replaceChildren(...built);
    // An external connection change is not a citation edit made in this box.
    this.censusChips();
    this.syncExcerpt();
    // Whatever moved the host — a seed re-rolled, a card retaken — may have
    // moved the choice, and painting never touches the caret.
    this.paintVariations();
  }

  /**
   * Light the alternative the seed will take, and dim the ones it will not.
   *
   * A `{day|night}` is one sentence that is several videos, and the number on
   * the node decides which. Showing that decision *in the sentence* is what
   * makes the syntax usable without a second panel: the braces and bars are
   * marked so the group reads as a group, the alternatives the seed passes
   * over fade, and what is left at full strength is the shot this render makes.
   * Roll the seed and a different one lights up.
   *
   * Made by the same hash the compiler uses (`variations.js` mirrors
   * `variations.py`), on the seed and card the host names through `pick` — a
   * host with no answer, like a box in a window with no node under it, gets no
   * paint and nothing else changes. The piece's standing prompt chooses once,
   * as the piece; a card chooses on its own seed or the piece's, by its number.
   *
   * Offsets are those of the bare text — what `getValue` returns and what the
   * compiler chooses on — walked back into the flat DOM the way `placeCaret`
   * walks them. A block the engine has put in the box would throw that walk
   * off, so a box holding one is left unpainted rather than painted wrong.
   *
   * Not before the box is in the document. The Timeline window fills its
   * standing prompt and then mounts, and a range added to a highlight while
   * its text is detached is one Chromium never paints: it builds the markers
   * when the range is added, and the node landing in the document later is
   * not a change to the range, so nothing asks it to look again — the group
   * sat as plain text until the next keystroke re-added the ranges (#74).
   * Firefox paints it either way. So a detached box waits for its first
   * layout, which is the moment it is on screen, and paints then.
   */
  paintVariations() {
    if (this.hooks.citationOnly) return;
    if (!HIGHLIGHTS) return;
    for (const [which, range] of this.painted) HIGHLIGHTS[which].delete(range);
    this.painted = [];
    if (!this.root.isConnected) {
      this.paintWhenShown ??= new ResizeObserver(() => {
        if (!this.root.isConnected) return;
        this.paintWhenShown.disconnect();
        this.paintWhenShown = null;
        this.paintVariations();
      });
      this.paintWhenShown.observe(this.root);
      return;
    }
    const pick = this.hooks.pick?.();
    if (!pick) return;
    const text = this.getValue();
    const wakes = this.hooks.wakes?.() ?? [];
    if (!text.includes("{") && !wakes.length) return;
    const flat = [...this.root.childNodes].every((node) =>
      node.nodeType === Node.TEXT_NODE || node.dataset?.handle
      || node.dataset?.say !== undefined || node.tagName === "BR");
    if (!flat) return;
    const { marks, off } = text.includes("{")
      ? layoutVariations(text, pick.seed, pick.card) : { marks: [], off: [] };
    const paint = (which, start, end) => {
      const range = this.rangeOf(start, end);
      if (!range) return;
      HIGHLIGHTS[which].add(range);
      this.painted.push([which, range]);
    };
    for (const [which, spans] of [["marks", marks], ["off", off]]) {
      for (const [start, end] of spans) paint(which, start, end);
    }
    // The words that woke a plate, underlined where they stand — every
    // occurrence, since each is a reason the file is in — except inside an
    // alternative the seed passes over, which is text the render never reads
    // and a word there woke nothing. The same substring rule as the cut:
    // `state.subjectAsleep` lowercases and matches anywhere in a word.
    const lower = text.toLowerCase();
    const dimmed = (start, end) => off.some(([a, b]) => start < b && end > a);
    for (const { words, hue } of wakes) {
      for (const word of words) {
        for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
          // Only where it starts a word — the rule `state.says` wakes on, so
          // "what" is never underlined for a plate set to "hat".
          if (at && /[\p{L}\p{N}_]/u.test(lower[at - 1])) continue;
          if (!dimmed(at, at + word.length)) paint(`wake${hue}`, at, at + word.length);
        }
      }
    }
  }

  /** A DOM range over bare offsets `[start, end)`, or null for an empty one.
   *  A chip is atomic: a boundary inside one lands on its outer edge. */
  rangeOf(start, end) {
    if (end <= start) return null;
    const range = document.createRange();
    let at = 0;
    let opened = false;
    for (const node of this.root.childNodes) {
      const text = node.nodeType === Node.TEXT_NODE;
      const length = text ? bare(node.nodeValue).length
        : node.dataset?.say !== undefined ? node.dataset.say.length
        : node.dataset?.handle ? node.dataset.handle.length + 1
          + (node.dataset.scope ? node.dataset.scope.length + 1 : 0) : 1;
      if (!opened && start < at + length) {
        if (text) range.setStart(node, rawOffset(node.nodeValue, start - at));
        else range.setStartBefore(node);
        opened = true;
      }
      if (opened && end <= at + length) {
        if (text) range.setEnd(node, rawOffset(node.nodeValue, end - at));
        else range.setEndAfter(node);
        return range;
      }
      at += length;
    }
    if (!opened) return null;
    range.setEndAfter(this.root.lastChild);
    return range;
  }

  /** Whether the box already holds exactly what `built` would put in it: the
   *  same run of text and chips, in the same order, with the same handles. */
  sameAs(built) {
    const have = [...this.root.childNodes];
    if (have.length !== built.length) return false;
    return built.every((want, index) => {
      const got = have[index];
      if (got.nodeType !== want.nodeType) return false;
      if (want.nodeType === 3) return got.textContent === want.textContent;
      return got.className === want.className
          && got.dataset?.handle === want.dataset?.handle
          && got.dataset?.scope === want.dataset?.scope
          && got.dataset?.say === want.dataset?.say;
    });
  }

  /**
   * Note which handles the box is currently showing as chips.
   *
   * Chips rather than text, and the DOM rather than the string, because a chip
   * is the only thing in here that is deleted whole: it is contenteditable=false,
   * so the caret cannot get inside one and a Backspace against it takes the name
   * with it. Diffing the *text* instead would have called every keystroke in the
   * middle of a hand-typed "@ref-1" a deletion, and detached the file on the way
   * past.
   */
  censusChips() {
    const missing = this.referenceStatus(this.getValue()).missing;
    const seen = [...this.root.querySelectorAll("[data-handle]")]
      .filter(node => !node.classList.contains("mmc-ref-missing"))
      .map((node) => node.dataset.handle);
    // The speakers inside a spoken line count as cited, and have to: a line is
    // the *only* place @vera appears once the menu has absorbed the lead-in
    // they were written in, so without this converting a quote read as that
    // name being deleted — their pictures were detached and they were left on
    // the piece standing for nothing. The chip carries the handles separately
    // because its own `data-say` is the source text, which is what `getValue`
    // reads back.
    for (const chip of this.root.querySelectorAll("[data-speakers]")) {
      for (const handle of chip.dataset.speakers.split(",")) {
        if (!missing.has(handle)) seen.push(handle);
      }
    }
    // A collapsed technique still cites every handle in its literal body.
    // Its title/preview are presentation and must not add or remove references.
    for (const chip of this.root.querySelectorAll("[data-technique-handles]")) {
      for (const handle of chip.dataset.techniqueHandles.split(",").filter(Boolean)) {
        if (!missing.has(handle)) seen.push(handle);
      }
    }
    this.chipped = new Set(seen);
  }

  // ---- editing -------------------------------------------------------------

  onEdit(event) {
    if (this.draftDisposed) return;
    // Deleting the last character leaves the browser's <br> behind — which
    // reads as a newline above, and which keeps the box from being :empty, so
    // the placeholder stayed gone until the node was rebuilt. A box holding
    // nothing but that is a box holding nothing.
    if (this.root.hasChildNodes() && [...this.root.childNodes].every((node) =>
          node.tagName === "BR" || (node.nodeType === Node.TEXT_NODE && !bare(node.nodeValue)))) {
      this.root.replaceChildren();
    }
    const before = this.chipped;
    this.censusChips();
    const text = this.getValue();
    if (/^history(?:Undo|Redo)$/.test(event?.inputType ?? "") && this.restoreSpeechRanges(text)) {
      const caret = this.caretOffset();
      this.root.replaceChildren(...this.build(text));
      this.censusChips();
      if (caret !== null) this.placeCaret(caret);
    }
    this.rememberSpeechRanges(this.speechText);
    if (this.speechText !== text && readSpeechRanges(this, text) === null) {
      const ranges = readSpeechRanges(this, this.speechText);
      // Native edits can delete one of several identical strings. The surviving
      // DOM atoms identify their exact positions; a prefix/suffix diff cannot.
      if (ranges !== null) writeSpeechRanges(this, text,
        this.speechRangesFromDOM(text) ?? rebaseSpeechRanges(this.speechText, text, ranges));
    }
    this.speechText = text;
    this.rememberSpeechRanges(text);
    this.hooks.onInput(text);
    this.paintVariations();
    // After `onInput`, so the host is asked "is this handle still written
    // anywhere" about the text as it now stands rather than as it was.
    const gone = [...before].filter((handle) => !this.chipped.has(handle));
    if (gone.length) this.hooks.onUncited?.(gone);
    // Both directions off the same census, because both are the same gesture:
    // the mention is what puts a picture in the shot, so a chip that reappears
    // — retyped, pasted, undone back into place — is the reference asking to be
    // sent again.
    const back = [...this.chipped].filter((handle) => !before.has(handle));
    if (back.length) this.hooks.onCited?.(back);
    this.syncExcerpt();
    this.reportOverflow();
    const trigger = this.triggerRange();
    if (trigger) {
      // Measured every keystroke, because dismissal has to erase it and by then
      // there may be no live selection to measure from — see `dismissMenu`.
      const spot = this.triggerSpot();
      // `typed` is what an explicit dismissal erases. A `@` or a `/` is a key
      // pressed to summon a list, so taking it back with the list is right; a
      // quote is the words themselves, and eating those would be answering
      // "none of these" by deleting the sentence.
      this.typed = trigger.mode === '"' ? null
        : spot && { ...spot, text: trigger.mode + trigger.query };
      this.openMenu(trigger.query, trigger.mode);
    } else this.closeMenu();
  }

  /** Text in from outside the box, always plain. Serves both `paste` and
   *  `drop` — the same event shape under two names, `dataTransfer` for the one
   *  and `clipboardData` for the other. */
  onPaste(event) {
    event.preventDefault();
    // And kept off the canvas. ComfyUI pastes nodes from a `document` listener
    // that decides the event is "on the graph" by asking whether the target is
    // an <input> or a <textarea>; a contenteditable is neither, and preventing
    // the default is not enough either — unlike its drop handler, the paste one
    // never looks at `defaultPrevented`. So every Ctrl+V at a collapsed caret
    // in here also dealt out whatever is in `litegrapheditor_clipboard`, which
    // is localStorage and remembers the last copied nodes across restarts and
    // workflows forever. That is the pile of duplicates found stacked on the
    // node after a session of writing prompts. Stopping here is enough: their
    // listener is on `document` and does not capture.
    event.stopPropagation();
    const source = event.clipboardData ?? event.dataTransfer;
    if (this.hooks.citationOnly && event.dataTransfer?.files?.length) return;
    const text = (source?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n");
    // A drop lands where it was dropped, not where the caret was: the selection
    // at that moment is still the text being dragged, so inserting at it would
    // put the text back where it came from. Best effort — an engine without
    // `caretRangeFromPoint` falls through to the caret, which is where a paste
    // goes anyway.
    if (event.dataTransfer) this.caretAt(event);
    const spot = this.captureInsertion(), original = this.getValue();
    const previous = readSpeechRanges(this, original) ?? automaticSpeechRanges(original);
    const candidates = speechCandidates(text);
    const next = original.slice(0, spot.start) + text + original.slice(spot.end);
    if (candidates.length) {
      // Until the user confirms, pasted speech stays plain and selectable.
      // Other existing chips keep their exact ranges.
      const unchanged = spliceSpeechRanges(original, previous, spot, text, []);
      this.replaceRange(spot, text, { speechRanges: unchanged });
      this.speechRangeClose?.();
      const owner = this.hooks.techniqueOwner?.(), slot = this.hooks.chipSlot?.();
      this.speechRangeClose = openSpeechRangeDialog({ text, candidates, returnFocus: this.root,
        onApply: selected => {
          this.speechRangeClose = null;
          if (selected === null || this.draftDisposed || this.getValue() !== next
              || this.hooks.techniqueOwner?.() !== owner || this.hooks.chipSlot?.() !== slot) return;
          const ranges = spliceSpeechRanges(original, previous, spot, text, selected);
          this.applySpeechRanges(ranges);
          this.placeCaret(spot.start + text.length);
        } });
      return;
    }
    this.insertText(text);
    // A chip is drawn by `build`, and a keystroke never asks for one: the menu
    // writes the chip itself, and hand-typing "@anna" is left as text so the
    // half-typed name is not swallowed. A paste is neither — it lands a whole
    // `@anna` or a whole spoken line at once — so the box is rebuilt the way
    // reopening it would, and the caret put back where the text ended (#79).
    // Nothing is replaced when nothing changed, for the reason `refresh` gives.
    const at = this.caretOffset();
    const built = this.build(this.getValue());
    if (!this.sameAs(built)) {
      this.root.replaceChildren(...built);
      if (at !== null) this.placeCaret(at);
    }
    this.onEdit();
  }

  /** The collapsed caret as an offset into the bare text, or null with no
   *  caret in the box. The caret sits in a text node while typing, but between
   *  two children of an element right after `insertText` — `setStartAfter`
   *  leaves it there — and both are read. */
  caretOffset() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const node = range.startContainer;
    if (!this.root.contains(node)) return null;
    return this.offsetOf(node, node.nodeType === Node.TEXT_NODE
      ? bare(node.nodeValue.slice(0, range.startOffset)).length
      : range.startOffset);
  }

  captureInsertion() {
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (range && this.root.contains(range.startContainer) && this.root.contains(range.endContainer)) {
      const length = this.getValue().length;
      const position = (node, offset, end) => {
        let atomic = null;
        for (let parent = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
          parent && parent !== this.root; parent = parent.parentElement) {
          if (parent.dataset?.say !== undefined || parent.dataset?.handle) atomic = parent;
        }
        if (atomic) {
          const index = [...atomic.parentNode.childNodes].indexOf(atomic);
          const start = this.offsetOf(atomic.parentNode, index) ?? 0;
          const size = atomic.dataset.say?.length ?? (atomic.dataset.handle.length + 1
            + (atomic.dataset.scope ? atomic.dataset.scope.length + 1 : 0));
          return start + (end ? size : 0);
        }
        return this.offsetOf(node, node.nodeType === Node.TEXT_NODE
          ? bare(node.nodeValue.slice(0, offset)).length : offset) ?? length;
      };
      const start = position(range.startContainer, range.startOffset, false);
      return { start, end: range.collapsed ? start : position(range.endContainer, range.endOffset, true) };
    }
    const end = this.getValue().length;
    return { start: end, end };
  }

  replaceRange(spot, value, options = {}) {
    const text = this.getValue();
    this.rememberSpeechRanges(text);
    const start = Math.max(0, Math.min(text.length, spot?.start ?? text.length));
    const end = Math.max(start, Math.min(text.length, spot?.end ?? start));
    const before = this.chipped;
    const next = text.slice(0, start) + value + text.slice(end);
    const previous = readSpeechRanges(this, text) ?? automaticSpeechRanges(text);
    const containing = previous.find(range => range.start <= start && range.end >= end);
    const added = containing && (start > containing.start || end < containing.end) ? []
      : containing && value && start === containing.start && end === containing.end
        ? [{ start: 0, end: value.length, kind: containing.kind, raw: value }] : automaticSpeechRanges(value);
    const ranges = options.speechRanges ?? spliceSpeechRanges(text, previous, { start, end }, value, added);
    writeSpeechRanges(this, next, ranges);
    this.setValue(next);
    this.chipped = before;
    this.onEdit();
    this.placeCaret(start + value.length);
  }

  speechSnapshot() {
    const text = this.getValue();
    return readSpeechRanges(this, text) ?? automaticSpeechRanges(text);
  }

  applySpeechRanges(ranges) {
    const text = this.getValue(), caret = this.caretOffset();
    writeSpeechRanges(this, text, ranges);
    this.root.replaceChildren(...this.build(text));
    this.speechText = text;
    this.onEdit();
    if (caret !== null) this.placeCaret(caret);
  }

  /** The visible margin belongs to the caret, not to the chip's click action. */
  caretBeforeChip(event) {
    let at = 0;
    for (const node of this.root.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) { at += bare(node.nodeValue).length; continue; }
      const rect = node.getClientRects?.()[0];
      if (rect && event.clientX >= rect.left - 10 && event.clientX < rect.left + 1
          && event.clientY >= rect.top && event.clientY <= rect.bottom) return at;
      at += node.dataset?.say?.length ?? (node.dataset?.handle
        ? node.dataset.handle.length + 1 + (node.dataset.scope ? node.dataset.scope.length + 1 : 0) : 1);
    }
    return null;
  }

  /** Where a DOM position sits in the bare text — the offsets `getValue` and
   *  the compiler count in. `within` is a bare character offset into a text
   *  node `target`, or a child index into an element one, as a Range spells
   *  the two. A spoken line counts as the text it stands for, a chip as its
   *  `@handle`, and a block the engine put in as the newline it means. Null
   *  if `target` is not in the box. */
  offsetOf(target, within) {
    let at = 0;
    let found = null;
    const walk = (parent) => {
      let index = 0;
      for (const node of parent.childNodes) {
        if (found !== null) return;
        if (parent === target && index === within) { found = at; return; }
        index += 1;
        if (node === target) { found = at + within; return; }
        if (node.nodeType === Node.TEXT_NODE) at += bare(node.nodeValue).length;
        else if (node.dataset?.say !== undefined) at += node.dataset.say.length;
        else if (node.dataset?.handle) at += node.dataset.handle.length + 1
          + (node.dataset.scope ? node.dataset.scope.length + 1 : 0);
        else if (node.tagName === "BR") at += 1;
        else {
          if (BLOCK.has(node.tagName) && at) at += 1;
          walk(node);
        }
      }
      // After the last child, which is where `setStartAfter` puts it.
      if (found === null && parent === target && index === within) found = at;
    };
    walk(this.root);
    return found;
  }

  /** Put the caret where a pointer event landed. */
  caretAt(event) {
    const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
    if (!range || !this.root.contains(range.startContainer)) return;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  onKeyDown(event) {
    if (event.isComposing) return;
    const remove = event.target.closest?.(".mmc-chip-remove");
    if (remove && ["Enter", " "].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      this.removeChip(remove.closest("[data-say]")); return;
    }
    const technique = event.target.closest?.(".mmc-technique-chip[data-say]");
    if (technique && ["Enter", " "].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); this.editTechnique(technique); return;
    }
    const spoken = event.target.closest?.(".mmc-say.mmc-nonverbal")
      ?? event.target.closest?.(".mmc-say.mmc-dialogue")
      ?? event.target.closest?.("[data-say]:not(.mmc-speaker-token)");
    if (spoken && ["Enter", " "].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      if (spoken.classList.contains("mmc-nonverbal")) this.editNonverbal(spoken);
      else this.editSaid(spoken);
      return;
    }
    // Out of a branch and back to the sources — the arrow that put you in it,
    // reversed. Only while one is open and only in the `/` menu; everywhere
    // else the left arrow is the caret's, which is what it must stay.
    if (this.menu && this.mode !== "@" && this.branch && event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopPropagation();
      this.branch = null;
      this.active = 0;
      this.signature = null;
      this.renderMenu();
      return;
    }
    // The right arrow is the other half of it, on a source row. A leaf row has
    // nothing to go into, so there it stays the caret's.
    // Who says it is the one dial worth a key of its own: it is the only one
    // with no sensible default in a piece that has no cast, and the only one
    // anybody changes line to line.
    if (this.menu && this.mode === '"' && !this.branch && event.key === "ArrowRight"
        && this.flat?.[this.active]?.kind === "say") {
      event.preventDefault();
      event.stopPropagation();
      this.branch = "speaker";
      this.active = 0;
      this.signature = null;
      this.renderMenu();
      return;
    }
    if (this.menu && this.mode !== "@" && event.key === "ArrowRight"
        && this.flat?.[this.active]?.kind === "branch") {
      event.preventDefault();
      event.stopPropagation();
      this.choose(this.active);
      return;
    }
    if (this.menu && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") this.dismissMenu();
      else if (event.key === "Enter" || event.key === "Tab") this.choose(this.active);
      else this.move(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    event.stopPropagation();

    if (event.key === "Enter") {
      event.preventDefault();
      // A host that sends on Enter — the chat's composer — takes the plain
      // press; Shift+Enter is the line break there, as on any chat surface.
      if (this.hooks.onSubmit && !event.shiftKey) {
        this.hooks.onSubmit();
        return;
      }
      if (this.hooks.singleLine) return;
      // Keep the DOM flat: no <div> wrappers from the browser's own handling.
      this.insertText("\n");
      this.onEdit();
    }
  }

  /** The "@query" or "/query" immediately before the caret, or null. `mode` is
   *  which of the two it was — everything downstream of here (the menu, the
   *  chip that replaces the typed text) is the same machinery either way. */
  triggerRange() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE || !this.root.contains(node)) return null;
    // Bare, and the offsets below with it: a pad sitting between a chip and the
    // caret is not a character anybody typed, and `COMMAND`'s "only at the start
    // of a word" guard would read one as the word carrying on.
    const text = bare(node.nodeValue.slice(0, range.startOffset));
    let mode = "@";
    let match = TRIGGER.exec(text);
    if (!match && this.hooks.citationOnly) return null;
    if (!match) {
      match = COMMAND.exec(text);
      // A slash inside a word is a path or a conjunction, not an opening. The
      // `@` above needs no such guard: nothing in prose writes one mid-word.
      if (match && match.index > 0 && !/\s/.test(text[match.index - 1])) match = null;
      mode = "/";
    }
    if (!match) {
      match = QUOTED.exec(text);
      mode = '"';
    }
    if (!match) return null;
    return { node, start: text.length - match[0].length, end: text.length,
             query: match[1], mode };
  }

  /**
   * The `@name` — and the speech verb after it, if there is one — that the text
   * before a quote already ends with. Null where there is none.
   *
   * A name only, because a name is the only thing here that means something:
   * `@vera` is a citation because somebody declared Vera, and the same promise
   * that keeps prose from being reinterpreted keeps this from reaching into a
   * sentence it was not invited into. A bare pronoun and a verb is not enough
   * to act on — it says how, but the whole question is who.
   */
  leadIn(before) {
    const match = LEAD.exec(before);
    if (!match) return null;
    const cast = new Set((this.hooks.getCast?.() ?? []).map((subject) => subject.handle));
    if (!cast.has(match[1])) return null;
    // A word after the name that is not one of the verbs is a sentence carrying
    // on, and the name in it is being used for something else.
    if (match[2] && !VERBS[match[2]]) return null;
    return { start: match.index, who: match[1], delivery: match[2] ? VERBS[match[2]] : null };
  }

  /**
   * Where the typed `@query` sits in the *string* `getValue` produces, rather
   * than in the DOM.
   *
   * `insertChip` works off the live selection, which is right for everything
   * that happens in one turn of the event loop — attaching a file from this
   * menu is a synchronous call and the caret is exactly where it was left. It is
   * wrong for anything that has to wait: casting somebody out of the library
   * reads their definition off disk first, and by the time that answers, the box
   * has been rebuilt underneath — `render` calls `refresh`, `refresh` calls
   * `build`, and every text node the caret pointed into is gone. The range then
   * points at a detached node, the chip is inserted into nothing, and what is
   * left on screen is the bare "@" that was typed.
   *
   * So the spot is measured now, as a character offset, and the name is written
   * into the text afterwards. An offset survives a rebuild; a node does not.
   *
   * The walk mirrors `getValue`'s, because it is the same string being counted.
   */
  triggerSpot() {
    const trigger = this.triggerRange();
    if (!trigger) return null;
    const found = this.offsetOf(trigger.node, trigger.start);
    if (found === null) return null;
    let spot = found;
    let length = trigger.end - trigger.start;
    // A quote reaches back over the lead-in somebody already wrote in front of
    // it, because that is what the line is about to say again. Measured here
    // and not in `triggerRange`: `@vera` in front of a quote is a *chip*, so
    // the text node the caret is in does not contain it, and the only place the
    // sentence exists whole is the string this is already counting in.
    if (trigger.mode === '"') {
      const lead = this.leadIn(this.getValue().slice(0, spot));
      if (lead) {
        length += spot - lead.start;
        return { at: lead.start, length, lead };
      }
    }
    return { at: spot, length };
  }

  /** Put `@handle ` where `spot` was, in the text. With no spot — the box was
   *  rebuilt out from under the measurement — the name goes on the end, which is
   *  what every other "write their name in for me" in this pack does. */
  writeName(before, spot, handle) {
    // `setValue` takes a census for a restored document and reports nothing,
    // so the citation is reported here — the same "was not chipped a keystroke
    // ago" rule `onEdit` applies, read before the box is rebuilt.
    const fresh = !this.chipped.has(handle);
    const text = spot
      ? `${before.slice(0, spot.at)}@${handle} ${before.slice(spot.at + spot.length)}`
      : `${before}${before && !/\s$/.test(before) ? " " : ""}@${handle} `;
    this.setValue(text);
    this.hooks.onInput(text);
    if (fresh) this.hooks.onCited?.([handle]);
    this.placeCaret((spot ? spot.at : text.length - handle.length - 2) + handle.length + 2);
  }

  /** The caret at a character offset into the box. `setValue` builds a flat
   *  list of text nodes and chips, so one pass over the top level finds it. */
  placeCaret(index) {
    let at = 0;
    for (const node of this.root.childNodes) {
      const length = node.nodeType === Node.TEXT_NODE
        ? bare(node.nodeValue).length
        : node.dataset?.say !== undefined ? node.dataset.say.length
        : node.dataset?.handle ? node.dataset.handle.length + 1
          + (node.dataset.scope ? node.dataset.scope.length + 1 : 0) : 1;
      if (node.nodeType === Node.TEXT_NODE && index <= at + length) {
        const range = document.createRange();
        range.setStart(node, rawOffset(node.nodeValue, Math.max(0, index - at)));
        range.collapse(true);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        this.root.focus();
        return;
      }
      at += length;
    }
    focusEnd(this.root);
  }

  insertText(text) {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  /** Swap the typed "@query" for a chip, followed by a space. */
  insertChip(handle, scope = null) {
    // Reported to the host below by the same rule as `onEdit`: a chip the box
    // did not hold a moment ago is the reference asking to be sent again.
    const fresh = !this.chipped.has(handle);
    const trigger = this.triggerRange();
    const selection = window.getSelection();
    const range = document.createRange();
    if (trigger) {
      range.setStart(trigger.node, trigger.start);
      range.setEnd(trigger.node, trigger.end);
      range.deleteContents();
    } else if (selection?.rangeCount) {
      range.setStart(selection.getRangeAt(0).startContainer, selection.getRangeAt(0).startOffset);
      range.collapse(true);
    } else {
      this.root.appendChild(this.chip(handle, false, false, scope));
      this.root.appendChild(document.createTextNode(" "));
      this.censusChips();
      this.hooks.onInput(this.getValue());
      if (fresh) this.hooks.onCited?.([handle]);
      return;
    }
    const chip = this.chip(handle, false, false, scope);
    const space = document.createTextNode(" ");
    range.insertNode(space);
    range.insertNode(chip);
    const after = document.createRange();
    after.setStart(space, 1);
    after.collapse(true);
    selection.removeAllRanges();
    selection.addRange(after);
    this.censusChips();
    this.hooks.onInput(this.getValue());
    if (fresh) this.hooks.onCited?.([handle]);
  }

  // ---- suggestion menu -----------------------------------------------------

  /**
   * The style catalogue, read once and shared by every box on the page.
   *
   * A sixth of a megabyte of descriptors, so it is not read at boot and not read
   * on `@` — only when a `/` is actually asking about looks. The module cache
   * makes every read after the first free, which is why this can be called from
   * a keystroke.
   */
  async readStyles() {
    if (PromptBox.styles) return PromptBox.styles;
    PromptBox.styles ??= (async () => {
      try {
        const module = await import("./presets/stylelib.js");
        return module.styleRows();
      } catch {
        // The catalogue is vendored, so this is a broken install rather than a
        // network away. The branch draws its door and nothing else, which is
        // what it did before the rows existed.
        return [];
      }
    })();
    const rows = await PromptBox.styles;
    // Kept where every box can read it without awaiting: `commandOptions` runs
    // inside a render, and a render cannot wait for a module.
    PromptBox.loadedStyles = rows;
    if (this.menu) { this.signature = null; this.renderMenu(); }
    return rows;
  }

  /** The looks, if they have arrived. `readStyles` re-renders when they do. */
  styles() {
    return PromptBox.loadedStyles;
  }

  async openMenu(query, mode = "@") {
    if (this.draftDisposed) return;
    if (this.hooks.citationOnly && mode !== "@") { this.closeMenu(); return; }
    this.query = query.toLowerCase();
    // Switching openings is switching menus: the branch you had drilled into
    // belongs to the `/` you have just deleted, and the highlight belongs to a
    // list that no longer exists.
    if (this.mode !== mode) {
      this.mode = mode;
      this.branch = null;
      this.active = 0;
      this.signature = null;
      this.say = null;
      this.mentionCategory = null;
      this.mentionQuery = null;
    }
    if (mode === '"') {
      // The words are the trigger, so editing them inside the quotes is
      // editing what the line will say — read every keystroke. The choices
      // around them are read once and then kept, because they are answers.
      this.said = query;
      this.say ??= this.defaultSay(this.triggerSpot()?.lead);
    }
    if (!this.menu) {
      this.menu = el("div", { class: "mmc-mention" });
      // Above whatever is open: the same prompt box is the node's body and a
      // timeline segment's editor, and in the second case it is inside a modal.
      floatAbove(this.menu);
      document.body.appendChild(this.menu);
      this.active = 0;
      this.watchAway();
    }
    this.place();
    this.renderMenu();          // attached assets are known immediately
    // Two reads, both started at once and each painted as it lands. The roster
    // is a small file in this user's own data and usually cached, so it is
    // waited for first; the input folder is a walk of a directory and can take
    // as long as it takes.
    // The looks, as soon as a slash is asking about them: inside the branch, or
    // against any query at all, since a query searches every source at once.
    if (mode === "/" && (this.branch === "style" || this.query)) this.readStyles();
    // @ cites only what this work already holds. New files and kept cast
    // members are brought in through / or the timeline shelves first.
    if (mode === "@") return;
    // Nothing in the quote menu is a file. The roster below still is — casting
    // somebody is how a line gets a speaker in a piece that has none.
    const files = mode === '"' ? Promise.resolve(this.library ?? [])
      : listAssets().catch(() => []);
    const roster = this.hooks.castFromLibrary
      ? listPresets().then((rows) => rows.filter((row) => row.scope === "cast"))
          .catch(() => [])
      : Promise.resolve([]);
    this.roster = await roster;
    if (this.menu) this.renderMenu();
    this.library = await files;
    if (this.menu) this.renderMenu();
  }

  /**
   * Close the menu and take the typed "@query" or "/query" with it.
   *
   * Dismissing is the answer "none of these": the trigger was the way to ask,
   * and nothing was cast, so what is left of it is a stray "/" in a sentence
   * that has to queue as prose. The door option has always erased it for the
   * same reason — see `choose`. Only an *explicit* dismissal does this. Editing
   * the trigger away yourself also closes the menu, through `onEdit`, and that
   * path calls `closeMenu` directly: there is nothing left to erase, and the
   * text either side of where it was is yours.
   *
   * The spot is the offset cached each keystroke rather than a live range: on
   * blur the selection has already gone, and a DOM range would not survive
   * `setValue` anyway. Stale offsets are refused by re-reading what sits there.
   */
  dismissMenu(refocus = true) {
    if (!this.menu) return;
    const spot = this.typed;
    this.closeMenu();
    if (!spot) return;
    const text = this.getValue();
    if (text.slice(spot.at, spot.at + spot.length) !== spot.text) return;
    const next = text.slice(0, spot.at) + text.slice(spot.at + spot.length);
    this.setValue(next);
    this.hooks.onInput(next);
    // Not on the blur path: `placeCaret` focuses the box, and pulling focus back
    // out of whatever the click just went to is worse than a lost caret.
    if (refocus) this.placeCaret(spot.at);
  }

  /** Leaving a typed tag must not erase it just because no file matches yet.
   *  Blur also recognizes completed manual input without interrupting typing. */
  finishTyping() {
    if (this.draftDisposed) return;
    if (this.mode === "@" && /^@[A-Za-z][A-Za-z0-9_]*(?:-\d+)?$/.test(this.typed?.text ?? "")) {
      this.closeMenu();
    } else this.dismissMenu(false);
    this.refresh();
  }

  /**
   * A press anywhere else is "not this", and Escape is the same answer typed.
   *
   * The `blur` path in the constructor only fires while the box has focus, and
   * a menu reopened on a written line never gives it any — the chip is
   * `contenteditable="false"` and its press is cancelled, on purpose, so that
   * pressing a line does not select it. That left the menu with no way out
   * except answering it, which is the one thing a menu must not be.
   *
   * A press in the sentence closes it too, but without taking anything with it.
   * The two are different answers: leaving the box is "never mind", and the
   * half-typed `@an` that was the way to ask goes with the asking — which is
   * what blurring has always done. Clicking somewhere else in the same sentence
   * is not leaving, it is writing; the caret is going where you put it and the
   * words you typed are still yours.
   *
   * `onEdit` cannot be the one to notice: it runs on input, and a click is not
   * input, so a menu left standing over a caret three words away had no way to
   * find out it had been abandoned.
   */
  watchAway() {
    this.away = (event) => {
      if (this.replacing?.previewing) return;
      if (this.menu?.contains(event.target)) return;
      if (this.root.contains(event.target)) this.closeMenu();
      else this.finishTyping();
    };
    this.awayKey = (event) => {
      if (event.key !== "Escape" || !this.menu) return;
      // A field in the menu answers its own Escape and knows not to write what
      // is in it. Closing over its head would leave that to the blur.
      if (this.menu.querySelector("input")) return;
      event.stopPropagation();
      this.dismissMenu(false);
    };
    // Deferred, or the press that opened the menu closes it again.
    setTimeout(() => {
      if (!this.menu) return;
      document.addEventListener("pointerdown", this.away, true);
      document.addEventListener("keydown", this.awayKey, true);
    }, 0);
  }

  closeMenu() {
    const closePreview = this.replacing?.closePreview;
    if (this.away) {
      document.removeEventListener("pointerdown", this.away, true);
      document.removeEventListener("keydown", this.awayKey, true);
      this.away = null;
      this.awayKey = null;
    }
    this.menu?.remove();
    this.menu = null;
    this.active = 0;
    this.rows = null;
    this.signature = null;
    this.branch = null;
    this.mode = null;
    this.mentionCategory = null;
    this.mentionQuery = null;
    this.typed = null;
    this.say = null;
    this.said = "";
    this.editing = null;
    this.anchor = null;
    this.asking = false;
    this.replacing = null;
    closePreview?.();
  }

  place() {
    if (!this.menu) return;
    const selection = window.getSelection();
    // Editing a written line has no caret to measure from — the chip it is
    // about is the anchor, and it is where the eye already is.
    const rect = this.anchor ?? (selection?.rangeCount
      ? selection.getRangeAt(0).getBoundingClientRect() : null);
    if (!rect) return;
    const anchor = rect.width || rect.height ? rect : this.root.getBoundingClientRect();
    const box = this.menu.getBoundingClientRect();
    const height = box.height || 260;
    const top = anchor.top - height - 8 > 8 ? anchor.top - height - 8 : anchor.bottom + 8;
    this.menu.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - (box.width || 330) - 8))}px`;
    this.menu.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
  }

  /** Registered names and files, shared by citations and handle replacement. */
  options() {
    const state = this.hooks.getState();
    const cast = (this.hooks.getCast?.() ?? [])
      .filter((subject) => subject.handle)
      .filter((subject) => !this.query
        || subject.handle.toLowerCase().includes(this.query)
        || String(subject.description ?? "").toLowerCase().includes(this.query))
      .map((subject) => ({ kind: "cast", handle: subject.handle, subject }));
    const attached = state.assets
      .filter((asset) => !asset.frame_source)
      .filter((asset) => !this.query || asset.handle.toLowerCase().includes(this.query)
        || asset.filename.toLowerCase().includes(this.query))
      .map((asset) => ({ kind: "attached", handle: asset.handle, path: asset.filename, mediaKind: asset.kind,
        reference_owner: asset.reference_owner, role: asset.role }));

    // The pool is citable, never attached: choosing one only writes the chip,
    // and the citation is what carries the file into this generation at queue
    // time. Hidden while references are blocked here (a start/end frame is
    // set), because the chip would queue a checkpoint clash.
    const own = new Set(state.assets.map((a) => a.handle));
    const pool = this.hooks.attachBlocked("reference") ? []
      : (this.hooks.getPool?.() ?? [])
        .filter((asset) => !own.has(asset.handle))
        .filter((asset) => !this.query || asset.handle.toLowerCase().includes(this.query)
          || asset.filename.toLowerCase().includes(this.query))
        .map((asset) => ({ kind: "pool", handle: asset.handle, path: asset.filename, mediaKind: asset.kind,
          reference_owner: asset.reference_owner, role: asset.role }));

    // A screen is set up on the card, so it is only ever cited from here —
    // found by its handle, by what it is ("smart" finds `@phone-1`) or by the
    // file that goes on it.
    const screens = (this.hooks.getScreens?.() ?? [])
      .filter((screen) => !this.query || screen.handle.toLowerCase().includes(this.query)
        || screen.label.toLowerCase().includes(this.query)
        || screen.file.toLowerCase().includes(this.query))
      .map((screen) => ({ kind: "screen", handle: screen.handle, path: screen.file,
                          label: screen.label }));

    return { cast, attached, screens, pool };
  }

  /**
   * What `/` offers: the sources, and then one source's contents.
   *
   * `@` answers "cite something this piece already has". `/` is the question
   * before it — where does a thing come from — which is why it is a layer over
   * the same rows rather than a second menu of its own. The roster and input
   * folder belong here, before a name or file has been registered in the work.
   *
   * Typing filters across every source at once, so `/cla` finds Clara and
   * clay-turntable.png without choosing a branch first — the branches are a
   * lens, not a gate, and picking the wrong one costs nothing.
   *
   * Every branch ends in a chip or in a door. Style is only a door: it is 941
   * stills, chosen by looking at them, and a list of descriptors in a dropdown
   * would be the catalogue with its pictures taken away.
   */
  commandOptions() {
    const groups = [];
    const asked = this.query;
    const branch = this.branch;

    const sources = SOURCES
      .filter((source) => !branch)
      .filter((source) => !asked || source.label.toLowerCase().includes(asked)
        || source.branch.includes(asked))
      .map((source) => ({ kind: "branch", ...source }));
    if (sources.length) groups.push({ head: t("Bring in"), options: sources });

    // Bare `/` is the three sources and nothing else: the question has not been
    // asked yet, and forty filenames under it would answer one nobody put. A
    // query searches every source at once — the branches are a lens, not a gate
    // — and drilling into one narrows to it.
    const wants = (name) => branch === name || (!branch && !!asked);

    if (wants("cast") && this.hooks.castFromLibrary) {
      const here = new Set((this.hooks.getCast?.() ?? []).map((subject) => subject.handle));
      const rows = (this.roster ?? [])
        .filter((row) => !here.has(row.name))
        .filter((row) => !asked || row.name.toLowerCase().includes(asked)
          || (row.note ?? "").toLowerCase().includes(asked))
        .map((row) => ({ kind: "roster", handle: row.name, row }));
      const doors = this.hooks.openLibrary
        ? [{ kind: "door", door: "cast", label: t("Open the cast library"),
             sub: t("build somebody, or edit who is kept") }]
        : [];
      if (rows.length || (branch && doors.length)) {
        groups.push({ head: t("Cast library — cast them with their files"),
                      options: [...rows, ...doors] });
      }
    }

    if (wants("refs")) {
      const used = new Set(this.hooks.getState().assets.map((a) => a.filename));
      const rows = this.hooks.attachBlocked("reference") ? [] : (this.library ?? [])
        .filter((row) => !used.has(row.path))
        .filter((row) => !asked || row.path.toLowerCase().includes(asked))
        .slice(0, MAX_SUGGESTIONS)
        .map((row) => ({ kind: "library", path: row.path, mediaKind: row.kind, row }));
      const blocked = this.hooks.attachBlocked("reference");
      const doors = this.hooks.onBrowse
        ? [{ kind: "door", door: "browse", label: t("Browse files"),
             sub: t("the picker, with previews and trimming") }]
        : [];
      if (rows.length || (branch && doors.length)) {
        groups.push({
          head: blocked ? t("Input folder — unavailable while a start/end frame is set")
                        : t("Input folder"),
          options: [...rows, ...doors],
        });
      }
    }

    if (wants("style") && this.hooks.castStyle) {
      // The whole descriptor is searched, not just the lead: "grindhouse",
      // "needle-felted" and "anamorphic" are all in the middle of one, and the
      // library's own search reads the same field for the same reason.
      const looks = (this.styles() ?? [])
        .filter((row) => !asked
          || row.name.toLowerCase().includes(asked)
          || String(row.note ?? "").toLowerCase().includes(asked)
          || String(row.folder ?? "").toLowerCase().includes(asked))
        .slice(0, MAX_SUGGESTIONS)
        .map((row) => ({ kind: "style", handle: null, row }));
      // The door stays, at the foot of the looks rather than in place of them:
      // a row here is the descriptor and one frame, and choosing between six
      // needle-felted entries is still a thing you do by looking at all of them.
      const doors = this.hooks.openLibrary
        ? [{ kind: "door", door: "style", label: t("Open the style atlas"),
             sub: t("all 941, with every frame each one was cut from") }]
        : [];
      if (looks.length || branch) {
        groups.push({ head: t("Style"), options: [...looks, ...doors] });
      }
    }

    return groups;
  }

  // ---- the quote menu ------------------------------------------------------

  /**
   * What a quote defaults to: the first person in the cast, saying it plainly,
   * in whatever language the piece is being written in.
   *
   * The first person rather than none, because a piece with one member in it
   * has already answered the question, and a menu that asks it again is a menu
   * you have to dismiss. Where nobody is cast there is no answer to guess, and
   * the Spoken row says so instead of pretending.
   *
   * The language follows the refiner's setting — that is where this piece
   * already said which language it is written in, and asking twice would let
   * the two disagree.
   */
  defaultSay(lead = null) {
    const cast = (this.hooks.getCast?.() ?? []).filter((subject) => subject.handle);
    return {
      // What the sentence already says, where it says it. Anybody who wrote
      // "@vera is saying" has answered both of these questions once, and being
      // asked them again is the menu not having read what it is standing over.
      who: lead ? [lead.who] : cast.length ? [cast[0].handle] : [],
      language: refineSettings().language || "English",
      delivery: lead?.delivery ?? SAYS.id,
    };
  }

  /** The chosen delivery, as an entry of `DELIVERY`. */
  sayHow() {
    return DELIVERY.find((d) => d.id === this.say?.delivery) ?? SAYS;
  }

  /**
   * The two things quoted words can be, and the three dials behind the first.
   *
   * Both rows are the guide's, which is the whole reason the second one exists:
   * §4.5 reserves plain double quotes for text the camera can actually see — a
   * sign, a banner, a subtitle — so a menu that silently turned every quote
   * into speech would be overwriting one grammar with the other. On screen is
   * therefore a real answer and not a way out, and choosing it writes nothing,
   * because the quotes already are the syntax.
   */
  sayOptions() {
    const say = this.say;
    if (this.branch === "speaker") return this.speakerOptions();
    if (this.branch === "language") {
      // No glyph and no second line. Eleven identical globes over eleven words
      // that already say what they are is decoration, and the tag each one
      // writes is the word itself: `<d>[French] …`.
      return [{ head: t("The language these words are in"), options: LANGUAGES.map((name) => ({
        kind: "pick", pick: { language: name }, label: t(name),
        on: name === say.language,
      })) }];
    }
    if (this.branch === "delivery" || this.branch?.startsWith("delivery:")) {
      // A second line only where there is something the first does not say.
      // `says` under "says" is a row telling you twice and teaching you nothing;
      // the two that differ from their own label are the two worth the space.
      const plural = say.who.length > 1;
      // A lead-in this menu did not write is the one in force, so it is in the
      // list — at the top, marked, and left exactly as it was typed. Leaving it
      // out would have made the list say the line is delivered some way it is
      // not, and picking anything would have thrown the words away silently.
      const own = say.lead
        ? [{ kind: "pick", pick: { lead: say.lead }, label: say.lead.replace(/[:,]\s*$/, ""),
             on: true, sub: t("as you wrote it") }]
        : [];
      // Keep the quote shortcut compact too: the composer catalog is much
      // larger than one popover, so first choose its existing category.
      if (this.branch === "delivery") {
        return [{ head: t("How the line is delivered"), options: own.concat(
          DELIVERY_GROUPS.filter(([group]) => DELIVERY.some(how => (how.group ?? "basic") === group))
            .map(([group, label]) => ({ kind: "branch", branch: `delivery:${group}`, label, sub: "" }))) }];
      }
      const group = this.branch.slice("delivery:".length);
      const label = DELIVERY_GROUPS.find(([id]) => id === group)?.[1] ?? "How the line is delivered";
      return [{ head: t(label), options: own.concat(DELIVERY
        .filter(how => (how.group ?? "basic") === group).map((how) => ({
        kind: "pick", pick: { delivery: how.id, lead: null }, label: t(how.label),
        on: !say.lead && how.id === say.delivery,
        sub: how.id === "voiceover"
          ? t("off-screen, and the lips stay closed — both halves are written for you")
          : plural ? how.together : "",
      }))) }];
    }
    const named = say.who.map((handle) => "@" + handle).join(" and ");
    // Only over a line that is already written. While a quote is being typed
    // the words are still in the box under the caret, and a field standing in
    // front of them would be a second place to type the same thing.
    const line = this.editing
      ? [{ head: t("The line"), options: [
          { kind: "words", iconName: "pen", label: `“${this.said}”`,
            sub: t("change what is said") },
        ] }]
      : [];
    return line.concat([{ head: t("What these words are"), options: [
      { kind: "say", iconName: "speech",
        label: say.who.length ? t("Spoken by {who}", { who: named }) : t("Spoken"),
        sub: say.who.length
          ? this.sayHow().tail
            ? t("an off-screen voiceover, in {language}", { language: say.language })
            : t("{how}, in {language}", { how: t(this.sayHow().label), language: say.language })
          : t("nobody is cast here yet — pick who says it") },
      { kind: "onscreen", iconName: "placard", label: t("Written in the picture"),
        // Over a written line the row is not a statement about syntax any
        // more, it is an undo: it takes the line out of the audio and leaves
        // the words on screen, which is the other thing §4.5 says quotes are.
        sub: this.editing
          ? t("take it out of the audio and leave the words on screen")
          : t("a sign, a banner, a subtitle — the quotes are already the syntax") },
    ] }]);
  }

  /**
   * Who says it: the cast first, then the library, then somebody new.
   *
   * The same three sources the `@` menu offers, for the same reason and in the
   * same order — but a speaker is not a citation, so picking one sets the line
   * rather than writing a name into the sentence. The last row is the one this
   * menu needs that no other does: a voice can be somebody the piece has never
   * seen, and §4.4 asks for their age, timbre and pace anyway, so describing
   * them *is* casting them. They land as a member with no files, which is a
   * subject the compiler has always been able to define.
   */
  speakerOptions() {
    const say = this.say;
    const cast = (this.hooks.getCast?.() ?? []).filter((subject) => subject.handle)
      .map((subject) => ({
        kind: "pick", pick: { who: [subject.handle] }, subject,
        label: `@${subject.handle}`, on: say.who.includes(subject.handle),
        sub: subject.description || t("in the cast"),
      }));
    // Everybody at once is one compound `(S1,S2)`, which is 4.4's own form for
    // a line two people say together. Only worth offering once there are two.
    const together = cast.length > 1 && say.who.length === 1
      ? [{ kind: "pick", pick: { who: cast.map((row) => row.subject.handle) }, iconName: "speech",
           label: t("All of them, together"),
           sub: t("one compound ID over every name — (S1,S2)") }]
      : [];
    const here = new Set((this.hooks.getCast?.() ?? []).map((subject) => subject.handle));
    const roster = !this.hooks.castFromLibrary ? [] : (this.roster ?? [])
      .filter((row) => !here.has(row.name))
      .slice(0, MAX_SUGGESTIONS)
      .map((row) => ({ kind: "saycast", row, label: `@${row.name}`,
                       sub: castFactsLine(row.facts) }));
    const groups = [];
    if (cast.length || together.length) {
      groups.push({ head: t("In this piece"), options: [...cast, ...together] });
    }
    if (roster.length) groups.push({ head: t("Cast library"), options: roster });
    groups.push({ head: t("Somebody new"), options: [
      { kind: "newvoice", iconName: "face", label: t("Describe a voice"),
        sub: t("age, timbre, pace — they join the cast with no files") },
    ] });
    return groups;
  }

  mentionCategories() {
    const { cast, attached, screens, pool } = this.options();
    const seen = new Set();
    const files = [...attached, ...pool].filter((option) => {
      if (castOnly(option) || seen.has(option.handle)) return false;
      seen.add(option.handle);
      return true;
    });
    const refs = { id: "refs", label: this.hooks.referenceCategoryLabel?.() ?? t("Piece references"),
      options: sortByHandle([...files, ...screens]) };
    return this.hooks.referenceCategoryLabel ? [refs]
      : [{ id: "cast", label: t("Cast"), options: sortByHandle(cast) }, refs];
  }

  /** @ cites registered material; / and quotes retain their own source menus. */
  groups() {
    if (this.replacing) {
      const { cast, attached, screens, pool } = this.options();
      if (this.replacing.kind === "cast") return [{ head: t("In this piece"), options: cast }];
      if (this.replacing.kind === "screen") return [{ head: t("Screens"), options: screens }];
      return [
        { head: this.hooks.attachedLabel?.() ?? t("Attached"), options: attached },
        { head: t("Piece references"), options: pool },
      ];
    }
    if (this.mode === '"') return this.sayOptions();
    if (this.mode === "/") return this.commandOptions();
    const categories = this.mentionCategories();
    let category = categories.find((item) => item.id === this.mentionCategory);
    if (!category || (this.mentionQuery !== this.query && !category.options.length)) {
      category = categories.find((item) => item.options.length) ?? categories[0];
    }
    this.mentionCategory = category.id;
    this.mentionQuery = this.query;
    return [{ options: category.options }];
  }

  renderMenu() {
    if (!this.menu) return;
    // The menu has become a field and is no longer a list. `openMenu` renders
    // once immediately and again as the roster and the input folder land, so
    // without this a field opened before those answered was replaced by rows
    // mid-sentence — and what had been typed into it went with them.
    if (this.asking) return;
    const groups = this.groups();
    this.flat = groups.flatMap((group) => group.options);
    if (this.active >= this.flat.length) this.active = Math.max(0, this.flat.length - 1);

    // openMenu() renders once immediately and again when the library resolves,
    // and every keystroke re-renders too. Rebuilding identical rows would throw
    // away the highlight and re-fire mouseenter under a stationary pointer, so
    // only rebuild when the list actually differs.
    const categorized = this.mode === "@" && !this.replacing;
    this.menu.classList.toggle("mmc-mention-catalog", categorized);
    // The containing editor must leave Escape to this transient menu.
    this.menu.classList.toggle("mmc-pop", categorized || !!this.replacing);
    const signature = (categorized ? `${this.mentionCategory}:${this.query}:` : "") + this.flat
      .map((option) => `${option.kind}:${
        option.handle ?? option.path ?? option.branch ?? option.door ?? option.row?.id}`)
      .join("\u0000");
    if (this.rows?.length && signature === this.signature) return;
    this.signature = signature;

    const menu = this.replacing?.list ?? this.menu;
    menu.replaceChildren();
    this.rows = [];
    let list = menu;
    if (categorized) {
      menu.appendChild(el("div", { class: "mmc-mention-categories" },
        this.mentionCategories().map((category) => this.hooks.referenceCategoryLabel
          ? el("span", { class: "mmc-mention-head", text: category.label }) : el("button", {
          type: "button", class: "mmc-mention-category",
          "data-mention-category": category.id,
          text: category.label, "aria-pressed": category.id === this.mentionCategory,
          onpointerdown: (event) => event.preventDefault(),
          onclick: (event) => {
            event.preventDefault();
            this.mentionCategory = category.id;
            this.active = 0;
            this.signature = null;
            this.renderMenu();
          },
        }))));
      list = el("div", { class: "mmc-mention-items" });
      menu.appendChild(list);
    }
    if (!this.flat.length) {
      list.appendChild(el("div", { class: "mmc-mention-empty", text: t("Nothing matches.") }));
      this.place();
      return;
    }

    // A subject's thumbnail is the first picture they are made of — the point of
    // the row is to recognise them, and their own face does that where a glyph
    // cannot. Looked up through the pool because that is where a cast's files
    // live; a subject built only out of a clip or a vacancy keeps the glyph.
    const faceOf = (subject) => {
      const pool = [...(this.hooks.getPool?.() ?? []),
                    ...(this.hooks.getState().assets ?? [])];
      for (const handle of subject.from ?? []) {
        const asset = pool.find((a) => a.handle === handle);
        if (asset?.kind === "image") return asset.filename;
      }
      return null;
    };

    let index = 0;
    const row = (option) => {
      const here = index++;
      // The quote menu's rows answer a different question from every other row
      // in here — they are choices, not results — so they are drawn by their
      // own hand rather than by six more branches of the chain below.
      if (SAY_ROWS.has(option.kind)) return this.sayRow(option, here);
      // A kept member's face is in their index row: it is one of their own
      // pictures, named at the moment they were kept, so the menu draws them
      // without reading a body it does not otherwise need.
      const face = option.kind === "cast" ? faceOf(option.subject)
        : option.kind === "roster" ? option.row.portrait : null;
      // The two `/` rows draw a rail glyph rather than a picture: a source is
      // not a thing with a thumbnail, and a blank tile beside it would read as
      // a file whose preview failed.
      const thumb = option.kind === "branch" || option.kind === "door"
        ? el("span", { class: "mmc-mention-thumb mmc-mention-glyph" },
             [icon(option.iconName ?? "star", 15)])
        // A screen is the placeholder the model draws, not the file that goes
        // on it — the rail tool's glyph, not a thumbnail of the content.
        : option.kind === "screen"
        ? el("span", { class: "mmc-mention-thumb mmc-mention-glyph" }, [icon("res", 15)])
        // A look's frame is a file this pack ships out of its own web folder —
        // there is no output behind it and no thumb route to resolve it
        // through, so the URL stylelib built is the src.
        : option.kind === "style"
        ? el("img", { class: "mmc-mention-thumb", src: option.row.thumbs?.[0] ?? "", alt: "" })
        : option.mediaKind === "image" || face
        ? el("img", {
            class: "mmc-mention-thumb",
            src: viewUrl(face ?? option.path, { preview: true }), alt: "",
          })
        : el("span", {
            class: "mmc-mention-thumb",
            text: option.kind === "cast" || option.kind === "roster" ? "☺"
              : option.mediaKind === "video" ? "▶" : "♪",
          });

      // Attached assets are known by their handle; a library file is known by
      // its name, and only earns a second line when it lives in a subfolder —
      // repeating the same string twice told the user nothing. A subject's
      // second line is what they are, which is the whole of what the cast knows
      // about them that their name does not say.
      const made = option.kind === "cast"
        ? (option.subject.description
           || subjectFiles(option.subject).map((h) => "@" + h).join(", "))
        : null;
      // Whether this sentence writes them yet. A member whose chip was deleted
      // stays in the piece (#52) and comes back here rather than in the roster
      // — so the row has to say it is the same person, not somebody new.
      const written = option.kind === "cast"
        && citedSubjects([this.getValue()], [option.subject]).has(option.handle);
      const title = option.kind === "branch" || option.kind === "door"
        ? t(option.label)
        // The lead names the medium — "Claymation", "2D cutout-paper stop-motion
        // animation" — and is what somebody typing "clay" is looking for. The
        // rest of the descriptor is the second line.
        : option.kind === "style" ? option.row.lead
        : option.handle ? `@${option.handle}` : option.path.split("/").pop();
      const subtitle = option.kind === "branch" || option.kind === "door" ? t(option.sub)
        : option.kind === "style" ? (option.row.rest || option.row.folder)
        : option.kind === "cast"
        ? (written ? made : [t("cast, not in this prompt yet"), made].filter(Boolean).join(" · "))
        : option.kind === "roster" ? castFactsLine(option.row.facts)
        : option.kind === "screen"
        ? [option.label, option.path.split("/").pop()].filter(Boolean).join(" · ")
        : option.handle ? option.path : (option.row?.subfolder || "");

      const replacing = this.replacing;
      const text = el(replacing ? "button" : "span", {
        class: `mmc-mention-text${replacing ? " mmc-handle-choice" : ""}`,
        ...(replacing ? { type: "button" } : {}),
      }, [
        el("span", {
          class: `mmc-mention-handle${option.handle ? ` mmc-tag-${tagIndex(option.handle)}` : ""}`,
          text: title,
        }),
        ...(subtitle ? [el("span", { class: "mmc-mention-sub", text: subtitle })] : []),
      ]);
      const item = el(replacing ? "div" : "button", {
        class: `mmc-mention-row${option.kind === "branch" ? " mmc-mention-branch" : ""}${
          option.kind === "style" ? " mmc-mention-style" : ""}`,
        "aria-selected": here === this.active,
        title: option.kind === "branch"
          ? t("Show what is in {label}", { label: t(option.label) })
          : option.kind === "style"
          ? t("Cast this look — its frame is attached and its name written here. "
            + "Replaces whatever look the piece already had.")
          : option.kind === "door" ? t(option.sub)
          : option.kind === "roster"
          ? t("Cast @{handle} here — their references are attached as they land.",
              { handle: option.handle })
          : option.kind === "cast" ? `@${option.handle}` : option.path,
        onmouseenter: () => this.highlight(here),
        onclick: (event) => { event.preventDefault(); this.choose(here); },
      }, [
        thumb, text,
        // A branch goes deeper; a door leaves. Said with the glyph rather than
        // with words, because the row already has two lines of them.
        ...(option.kind === "branch" ? [el("span", { class: "mmc-mention-more", text: "›" })] : []),
      ]);
      if (replacing && this.replacementPreviewFiles(option).length) {
        previewable(thumb, {
          title: t("Click to select; double-click to preview @{handle}.", { handle: option.handle }),
          click: () => {
            if (this.replacing !== replacing || !thumb.isConnected || replacing.previewing) return;
            const current = this.flat.findIndex((row) => row.kind === option.kind && row.handle === option.handle);
            if (current !== -1) this.choose(current);
          },
          open: () => this.previewReplacement(option, replacing),
        });
      }
      // Keep focus in the box: a blurred contenteditable loses its caret, and
      // without a caret there is nowhere to insert the chip.
      item.addEventListener("pointerdown", (event) => event.preventDefault());
      this.rows.push(item);
      return item;
    };

    // The way back out of a branch, at the top where the thing it undoes is.
    // Left arrow does it too — see `onKeyDown` — but a menu opened with the
    // mouse has to be closable with it.
    if (this.mode !== "@" && this.branch) {
      menu.appendChild(el("button", {
        class: "mmc-mention-back",
        onmouseenter: () => this.highlight(this.active),
        // As above, and this one has always needed it: the way back out of a
        // `/` branch could only ever be taken with the left arrow, because
        // pressing it blurred the box and dismissed the menu under the press.
        onpointerdown: (event) => event.preventDefault(),
        onclick: (event) => {
          event.preventDefault();
          this.branch = null;
          this.active = 0;
          this.signature = null;
          this.renderMenu();
        },
      }, [el("span", { text: "‹" }),
          el("span", { text: this.mode === '"' ? t("back to the line") : t("everything") })]));
    }
    for (const group of groups) {
      if (!group.options.length) continue;
      if (group.head) list.appendChild(el("div", { class: "mmc-mention-head", text: group.head }));
      for (const option of group.options) list.appendChild(row(option));
    }
    if (this.mode === '"' && !this.branch) this.menu.appendChild(this.sayBar());
    this.place();
  }

  /**
   * One row of the quote menu: a glyph, a name, and what it means.
   *
   * The same skeleton every other row in this menu has — that is the point, it
   * is one menu — with one thing added that no other row needs. A choice can
   * already be the one in force, and saying so is the difference between a list
   * of options and a list of settings: `on` draws the mark, so drilling in to
   * change the language shows which language you are changing it from.
   */
  sayRow(option, here) {
    const face = option.subject && this.subjectFace(option.subject);
    const item = el("button", {
      class: `mmc-mention-row mmc-say-row${option.kind === "branch" ? " mmc-mention-branch" : ""}${
        !face && !option.iconName && !option.subject && !option.row ? " mmc-say-bare" : ""}`,
      "aria-selected": here === this.active,
      "aria-checked": option.on === undefined ? undefined : !!option.on,
      onmouseenter: () => this.highlight(here),
      onclick: (event) => { event.preventDefault(); this.choose(here); },
    }, [
      // No tile where there is nothing to put in it. A list of eleven languages
      // is a list of words, and a column of placeholders beside them would be
      // saying that each one is a thing with a picture.
      face
        ? el("img", { class: "mmc-mention-thumb", src: viewUrl(face, { preview: true }), alt: "" })
        : option.iconName
        ? el("span", { class: "mmc-mention-thumb mmc-mention-glyph" }, [icon(option.iconName, 15)])
        : option.subject || option.row
        ? el("span", { class: "mmc-mention-thumb", text: "☺" })
        : option.kind === "pick" ? null
        : el("span", { class: "mmc-mention-thumb", text: "☺" }),
      el("span", { class: "mmc-mention-text" }, [
        el("span", {
          class: `mmc-mention-handle${
            option.label?.startsWith("@") ? ` mmc-tag-${tagIndex(option.label.slice(1))}` : ""}`,
          text: option.label,
        }),
        ...(option.sub ? [el("span", { class: "mmc-mention-sub", text: option.sub })] : []),
      ]),
      ...(option.kind === "branch" ? [el("span", { class: "mmc-mention-more", text: "›" })] : []),
    ]);
    item.addEventListener("pointerdown", (event) => event.preventDefault());
    this.rows.push(item);
    return item;
  }

  /** A cast member's own first picture, for the row that offers them. */
  subjectFace(subject) {
    const pool = [...(this.hooks.getPool?.() ?? []), ...(this.hooks.getState().assets ?? [])];
    for (const handle of subject.from ?? []) {
      const asset = pool.find((a) => a.handle === handle);
      if (asset?.kind === "image") return asset.filename;
    }
    return null;
  }

  /**
   * The three dials, under the two answers, showing what Enter would write.
   *
   * Not rows. Rows are things you choose between, and these are not
   * alternatives to Spoken — they are what Spoken currently means, which makes
   * them a readout that happens to be pressable. Keeping them off the arrow
   * keys is what leaves Enter as the whole gesture in the ordinary case: one
   * cast member, saying it plainly, in the language the piece is written in.
   */
  sayBar() {
    const say = this.say;
    const dial = (branch, text, wide = false) => el("button", {
      class: `mmc-say-dial${wide ? " wide" : ""}`,
      title: t("Change this"),
      onmouseenter: () => this.highlight(this.active),
      // The same guard every row in this menu carries, and for a harder reason
      // than the caret: leaving the box blurs it, and a blurred box dismisses
      // the menu (see the `blur` listener in the constructor). Without this the
      // press tears the menu down 120ms before the click would have landed on
      // it, and pressing any of these three does nothing at all.
      onpointerdown: (event) => event.preventDefault(),
      onclick: (event) => {
        event.preventDefault();
        this.branch = branch;
        this.active = 0;
        this.signature = null;
        this.renderMenu();
      },
    }, [el("span", { text })]);
    const named = say.who.map((handle) => "@" + handle).join(" ");
    return el("div", { class: "mmc-say-bar" }, [
      dial("speaker", named || t("nobody yet"), true),
      dial("language", say.language),
      dial("delivery", t(this.sayHow().label)),
      el("span", { class: "mmc-say-more", text: "›" }),
    ]);
  }

  /** Delete the outer atom, including its saved syntax, from only this field. */
  removeChip(chip) {
    if (!chip || !this.root.contains(chip) || this.hooks.citationOnly && !this.hooks.editableChips
        || this.root.getAttribute("contenteditable") !== "true"
        || this.root.getAttribute("aria-disabled") === "true" || this.root.closest("[inert]")) return;
    const index = [...chip.parentNode.childNodes].indexOf(chip);
    const start = this.offsetOf(chip.parentNode, index), raw = chip.dataset.say;
    if (start == null || !raw || this.getValue().slice(start, start + raw.length) !== raw) return;
    this.closeMenu();
    this.replaceRange({ start, end: start + raw.length }, "");
  }

  /** Click edits only this literal Technique instance in this field/layer. */
  editTechnique(chip) {
    if (this.hooks.citationOnly && !this.hooks.editableChips) return;
    if (this.root.getAttribute("contenteditable") !== "true"
        || this.root.getAttribute("aria-disabled") === "true" || this.root.closest("[inert]")) return;
    const text = this.getValue();
    const index = [...chip.parentNode.childNodes].indexOf(chip);
    const start = this.offsetOf(chip.parentNode, index);
    const technique = parseTechniques(text).find(span => span.start === start && span.raw === chip.dataset.say);
    if (!technique) return;
    const edit = this.hooks.onTechniqueEdit ?? techniqueEditor;
    if (!edit) return;
    this.closeMenu();
    edit({ box: this, technique });
  }

  /** A reopened library cannot overwrite text edited while it was open. */
  replaceTechnique(span, nextRaw) {
    if (!this.root.isConnected || this.root.getAttribute("contenteditable") !== "true"
        || this.root.getAttribute("aria-disabled") === "true" || this.root.closest("[inert]")) return false;
    const text = this.getValue();
    const current = parseTechniques(text).find(item => item.start === span?.start
      && item.end === span?.end && item.raw === span?.raw);
    if (!current || typeof nextRaw !== "string") return false;
    if (nextRaw) {
      const replacement = parseTechniques(nextRaw);
      if (replacement.length !== 1 || replacement[0].raw !== nextRaw) return false;
    }
    this.replaceRange(current, nextRaw);
    return true;
  }

  editNonverbal(chip) {
    if (this.hooks.citationOnly && !this.hooks.editableChips) return;
    const text = this.getValue();
    const index = [...chip.parentNode.childNodes].indexOf(chip);
    const start = this.offsetOf(chip.parentNode, index);
    const explicit = readSpeechRanges(this, text)?.find(span => span.kind === "sound" && span.start === start && span.raw === chip.dataset.say);
    const sound = parseNonverbal(text).find(span => span.start === start && span.raw === chip.dataset.say)
      ?? (explicit ? { ...explicit, complete: true, who: [], compiled: true, bounded: false,
      markerStart: start, markerEnd: start, phraseStart: start, phraseEnd: explicit.end, phrase: explicit.raw }
      : null);
    if (!sound) return;
    this.closeMenu();
    const edit = this.hooks.onNonverbalEdit ?? nonverbalEditor;
    if (edit) { edit({ ...sound, box: this, nonverbal: sound }); return; }
    this.ask({ head: t("Nonverbal sound"), value: sound.phrase,
      hint: t("Only the selected nonverbal sound is replaced."),
      done: phrase => this.replaceRange(sound, text.slice(sound.start, sound.phraseStart) + phrase) });
  }

  /**
   * Reopen the quote menu on a line that is already written.
   *
   * The chip is `contenteditable="false"`, so a click on it had nowhere to put
   * a caret and did nothing — the same free gesture a cast chip took, and the
   * right one for the same reason: the line in the sentence is where the
   * choices *are*, so it is the shortest way to change one. Without it a
   * finished line could only be changed by deleting it whole and typing the
   * quote again.
   *
   * Everything the menu needs comes back out of the text the chip stands for,
   * because that text is the only thing that was ever stored.
   */
  editSaid(chip) {
    if (this.hooks.citationOnly && !this.hooks.editableChips) return;
    const text = this.getValue();
    const index = [...this.root.childNodes].indexOf(chip);
    const start = this.offsetOf(this.root, index);
    const end = start + chip.dataset.say.length;
    const span = parseDialogue(text).find((item) => item.complete && item.start >= start && item.end <= end);
    if (!span) return;
    const explicit = readSpeechRanges(this, text)?.find(range => range.kind === "dialogue" && range.start === start && range.end === end);
    const candidate = parseSpeech(text, span);
    const speech = explicit ? candidate && candidate.start === start && candidate.end === end
      ? candidate : null : candidate;
    const edit = this.hooks.onDialogueEdit ?? dialogueEditor;
    if (edit) {
      this.closeMenu();
      edit({ ...span, box: this, speech });
      return;
    }
    if (!speech) {
      this.closeMenu();
      this.ask({ head: t("Dialogue"), value: span.words,
        hint: t("Only the spoken words are replaced. The surrounding prompt stays as written."),
        done: (words) => this.replaceRange(span, `<d>${span.language ? `[${span.language}] ` : ""}${words}</d>`) });
      return;
    }
    // Whatever was open belongs to a different question. Closed first, and the
    // mode set by hand afterwards, because `openMenu` clears the choice on a
    // change of mode — which is right when a quote is being typed and wrong
    // here, where the choice is the thing being carried in.
    this.closeMenu();
    const { who, language, words, delivery, lead } = speech;
    this.say = {
      who, language, delivery, lead,
    };
    // Where the chip sits in the text, so choosing rewrites it in place rather
    // than adding a second line beside it.
    this.editing = { at: speech.start, length: speech.end - speech.start };
    // The menu opens over the line rather than over the caret: there is no
    // caret, and the line is what is being changed.
    this.anchor = chip.getBoundingClientRect?.() ?? null;
    this.mode = '"';
    this.branch = null;
    this.active = 0;
    this.signature = null;
    this.openMenu(words, '"');
  }

  /**
   * Where a chosen line goes: the quote that summoned the menu, or the line
   * being edited. One answer, because every path that writes needs the same
   * one and the two are the same kind of thing — a span of text to replace.
   */
  sayTarget() {
    return this.editing ?? this.triggerSpot();
  }

  /**
   * Put a finished line where the quote was.
   *
   * Through the text and an offset rather than through the live selection, for
   * the reason `writeName` is: casting somebody reads a body off disk and
   * redraws the box, and by the time that answers the node the caret pointed
   * into is gone.
   */
  writeSaid(before, spot, line) {
    const start = spot ? spot.at : before.length, end = spot ? spot.at + spot.length : start;
    this.replaceRange({ start, end }, `${!spot && before && !/\s$/.test(before) ? " " : ""}${line}`);
  }

  /**
   * Describe a voice, and be describing somebody: the menu becomes one field.
   *
   * §4.4 asks for the age, timbre, pace or accent of a speaker the first time
   * they are heard, so the words that answer "who is this" are the same words
   * the cast wants as a description. They land as a member with no files — a
   * subject the compiler has always been able to define, and the only shape a
   * voice with no picture could have.
   */
  askVoice() {
    // Held now, because casting closes this menu and the choice goes with it.
    const before = this.getValue();
    const spot = this.sayTarget();
    const say = this.say;
    const said = this.said;
    this.ask({
      head: t("Who is speaking"),
      placeholder: t("a young woman, quiet and breathy"),
      hint: t("They join the cast with no files, and the line is written to them."),
      done: (description) => {
        const handle = this.hooks.castVoice?.({ takes: "person", description,
                                                handle: voiceHandle(description) });
        if (!handle) return;
        this.writeSaid(before, spot, sayLine({ ...say, who: [handle] }, said));
      },
    });
  }

  /**
   * The words themselves, in a field, with the line rewritten around them.
   *
   * The chip is `contenteditable="false"` — it has to be, or a caret inside it
   * would be a caret inside `<d>[English]` — so the one thing the sentence
   * cannot do is let you fix a typo in what somebody says. This is that, and it
   * is why the row exists at the top of the menu rather than as a fourth dial:
   * the words are not a setting, they are the line.
   */
  askWords() {
    const before = this.getValue();
    const spot = this.sayTarget();
    const say = this.say;
    this.ask({
      head: t("What is said"),
      value: this.said,
      hint: t("Only the words. Who says them, and how, stay as they are."),
      done: (words) => this.writeSaid(before, spot, sayLine(say, words)),
    });
  }

  /**
   * The menu, become the one field that asks a question it cannot answer with
   * a list. Everything else in it is gone: there is no list any more.
   *
   * `done` is called with the trimmed text and never with nothing — a field
   * left empty is a question not answered, and answering it with an empty line
   * would write `<d>[English] </d>` into the prompt.
   */
  ask({ head, hint, value = "", placeholder = "", done }) {
    if (!this.menu) return;
    this.asking = true;
    const field = el("input", {
      class: "mmc-say-field", type: "text", spellcheck: "false", placeholder,
    });
    field.value = value;
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      const text = field.value.trim();
      this.closeMenu();
      if (text) done(text);
    };
    this.menu.replaceChildren(
      el("div", { class: "mmc-mention-head", text: head }),
      el("div", { class: "mmc-say-ask" }, [
        field,
        el("div", { class: "mmc-mention-sub", text: hint }),
      ]));
    this.rows = [];
    this.flat = [];
    field.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") { event.preventDefault(); finish(); }
      // Escape is "leave it as it was", so it closes without writing.
      if (event.key === "Escape") { event.preventDefault(); closed = true; this.closeMenu(); }
    });
    field.addEventListener("blur", finish);
    field.focus();
    // Selected, so the first keystroke replaces a line you came here to redo
    // rather than appending to it. The caret is one arrow key away.
    field.select?.();
    this.place();
  }

  /**
   * Move the highlight without rebuilding the rows.
   *
   * Re-rendering here is what broke both arrow keys and clicks: the rebuilt row
   * under the pointer immediately fired mouseenter and stole the selection
   * back, and a row replaced between pointerdown and click never fired click at
   * all.
   */
  highlight(index, { scroll = false } = {}) {
    if (!this.rows?.length) return;
    this.active = index;
    this.rows.forEach((row, at) => row.setAttribute("aria-selected", String(at === index)));
    if (scroll) this.rows[index]?.scrollIntoView({ block: "nearest" });
  }

  move(delta) {
    if (!this.flat?.length) return;
    this.highlight((this.active + delta + this.flat.length) % this.flat.length, { scroll: true });
  }

  async choose(index) {
    const option = this.flat?.[index];
    if (!option) return;
    if (this.hooks.citationOnly && !["cast", "attached", "pool", "screen"].includes(option.kind)) return;
    if (this.replacing) {
      this.replacing.field.value = option.handle;
      this.highlight(index);
      this.updateReplacement();
      return;
    }
    // On screen writes nothing, and that is the answer rather than a way out of
    // one: §4.5's syntax for a sign, a banner or a subtitle is plain double
    // quotes, so the words are already in the form the model reads. The row
    // exists to say so — otherwise the only way to learn it is to wonder why
    // the quote did not become speech.
    if (option.kind === "onscreen") {
      // Over a written line it is an undo, and has to write: the words go back
      // to being a plain quoted string, which is what §4.5 asks for and what
      // they were before the menu wrapped them. Under a quote being typed
      // there is nothing to write — they are already in that form.
      if (this.editing) {
        const before = this.getValue();
        const spot = this.editing;
        const words = this.said;
        this.closeMenu();
        this.writeSaid(before, spot, `"${words}"`);
        return;
      }
      this.closeMenu();
      this.root.focus();
      return;
    }
    if (option.kind === "words") {
      this.askWords();
      return;
    }
    if (option.kind === "newvoice") {
      this.askVoice();
      return;
    }
    // A dial, answered. The branch closes behind it: it was opened to ask one
    // question, and it has been answered.
    if (option.kind === "pick") {
      this.say = { ...this.say, ...option.pick };
      this.branch = null;
      this.active = 0;
      this.signature = null;
      this.renderMenu();
      return;
    }
    // Somebody off the shelf, cast so they can speak. Their files come with
    // them, as they do everywhere else casting happens — the difference is only
    // that their name goes into the line rather than into the sentence.
    if (option.kind === "saycast") {
      const spot = this.sayTarget();
      const before = this.getValue();
      const say = this.say;
      const said = this.said;
      this.closeMenu();
      try {
        const body = await loadBody(option.row);
        const member = body?.cast;
        if (!member) return;
        const handle = await this.hooks.castFromLibrary(member);
        if (handle) this.writeSaid(before, spot, sayLine({ ...say, who: [handle] }, said));
      } catch {
        // Their body could not be read. The quoted words are left exactly as
        // they were typed, which is prose and queues as prose.
      }
      return;
    }
    if (option.kind === "say") {
      // Nobody to say it. The question the row could not answer is the branch
      // behind it, so pressing it opens that instead of writing a line with an
      // empty speaker token in it.
      if (!this.say.who.length) {
        this.branch = "speaker";
        this.active = 0;
        this.signature = null;
        this.renderMenu();
        return;
      }
      const spot = this.sayTarget();
      const before = this.getValue();
      const line = sayLine(this.say, this.said);
      this.closeMenu();
      this.writeSaid(before, spot, line);
      return;
    }
    // Drilling in, not picking: the typed text stays exactly as it is, because
    // it is still the query — this only narrows what is being searched.
    if (option.kind === "branch") {
      this.branch = option.branch;
      this.active = 0;
      this.signature = null;
      // Entering the Style branch is the other way to ask for the catalogue —
      // `openMenu` only sees the ones that arrive with a query typed after the
      // slash, and drilling in with an empty one is the commoner gesture.
      if (this.branch === "style") this.readStyles();
      this.renderMenu();
      return;
    }
    // A door leaves the box for the window the source really lives in. The
    // typed "/" goes with it: it was the way to ask, and the asking is done.
    if (option.kind === "door") {
      const trigger = this.triggerRange();
      if (trigger) {
        const range = document.createRange();
        range.setStart(trigger.node, trigger.start);
        range.setEnd(trigger.node, trigger.end);
        range.deleteContents();
        this.hooks.onInput(this.getValue());
      }
      this.closeMenu();
      if (option.door === "browse") this.hooks.onBrowse?.();
      else this.hooks.openLibrary?.(option.door);
      return;
    }
    // A look, cast where you asked for it. The same member the library's own
    // "Cast this frame as a look" builds — the frame is cited and the subject
    // lands on the piece — but the name goes where the caret is instead of at
    // the front of the sentence, because here you said where you wanted it.
    //
    // Measured before anything else, for the reason the roster is: casting
    // redraws the body, and the box is rebuilt with it.
    if (option.kind === "style") {
      const spot = this.triggerSpot();
      const before = this.getValue();
      this.closeMenu();
      try {
        const handle = await this.hooks.castStyle(option.row);
        if (handle) this.writeName(before, spot, handle);
      } catch {
        // That style names no frame. The typed "/claymation" is left as it was
        // typed, which is prose and queues as prose.
      }
      return;
    }
    if (option.kind === "roster") {
      // Measured before anything else happens — see `triggerSpot`. Casting them
      // attaches files and redraws the body they were cast into, and the box is
      // rebuilt with it; a caret would not survive that and an offset does.
      const spot = this.triggerSpot();
      const before = this.getValue();
      // The menu goes second: what happens next is a read and a write, and a
      // list still standing over a sentence that is being changed reads as a
      // list that did not take the click.
      this.closeMenu();
      try {
        const body = await loadBody(option.row);
        const member = body?.cast;
        if (!member) return;
        const handle = await this.hooks.castFromLibrary(member);
        if (handle) this.writeName(before, spot, handle);
      } catch {
        // Their body could not be read, or the host refused them. The typed "@ann"
        // is left exactly as it was typed, which is prose and queues as prose —
        // nothing has been half-cast.
      }
      return;
    }
    if (option.kind === "cast" || option.kind === "attached" || option.kind === "pool"
        || option.kind === "screen") {
      // Both already have a handle; for a pool asset the chip *is* the
      // attachment — the citation carries it into this generation at queue time.
      this.closeMenu();
      this.insertChip(option.handle);
      return;
    }
    // A library file has no handle yet: attaching it is what creates one.
    const handle = this.hooks.onAttach(option.row);
    this.closeMenu();
    if (handle) this.insertChip(handle);
  }
}
