// The cast: who is in the piece, as against which files are attached to it.
//
// H3's reference guide separates the two. `<Picture N>` is a file the tokenizer
// is shown; `<Subject N>` is reusable visible content the target video contains,
// and section 2.2 says outright that an image used only to define a character
// gets no picture entry of its own. So a person is not a picture: they are
// declared here, cited in prose by name, and `@anna` becomes `<Subject 1>` at
// queue time exactly as `@ref-1` becomes `<Picture 1>`.
//
// One shelf, mounted twice — on the node's own face and in the Timeline window —
// because there is one node and a cast belongs to the piece either way. What
// differs between the two is only what the host hands it: which files are
// available to build somebody out of, and where a citation of them can be
// counted.
//
// ---- what the redesign is for ------------------------------------------------
//
// The first version of this shelf was two lines of look-alike ghost chips, and
// the one gesture the whole feature exists for — hang a reference on a person —
// was a bare "+" between them that nobody found. It also refused to open at all
// until a reference had been attached, which put the feature out of reach of
// exactly the generation that most needs it: a text-only one, where a name is
// the only thing keeping the same person in shot 1 and shot 9.
//
// So the references are the card now. Each one is a real thumbnail wearing its
// own identity hue, with a badge saying what that file lends them — their looks,
// their movement, their voice, or the place they take. One tile, one menu, four
// answers, and the "+" beside them is a tile of the same size rather than a
// character in a row of text.
//
// The card wears their hue on its left edge, and it is the same hue `@anna` wears
// as a chip in the sentence — the pack's existing "this chip is that picture"
// device, pointed at a person instead of a file.
//
// ---- and what the second pass is for -----------------------------------------
//
// That card is the right card for the person you are working on and the wrong
// one for the other five. A cast of six drew six of them, every field of every
// one, and the shelf became several screens of boxes you scroll past — on a node
// face that is 300px of scrollport holding one and a half people.
//
// So a member is a *line* until you open them: face, name, what they are made of,
// and where they walk on, which is the whole of what you check a cast for. One
// is open at a time, because editing somebody is something you do to one person,
// and the open one is the card that was always here.
//
// The other half of the same problem is that everybody was built from scratch,
// every time, on every node. Somebody worth casting is worth keeping — so the
// star on their open card writes them into the cast library, filenames rather than
// handles, and *From the library* on the shelf head brings them back into a piece
// that never had their pictures attached. Both directions are the host's to
// perform (`keep` and `library` below): a shelf does not know where a roster
// lives, and there are two hosts.

import { removeReferenceFiles } from "./delete-choice.js";
import { attachedFilenames, referenceMediaPaths } from "./reference-files.js";
import { refmodFileUrl, viewUrl } from "./api.js";
import { missingProjectReference, projectReferenceBadge, watchProjectReferenceReadout } from "./project-reference-status.js";
import { dismissable, el, icon, placeNear, closeOwnedPopovers, mountOverlay } from "./dom.js";
import { createDisclosure } from "./disclosure.js";
import { clearButton } from "./clear.js";
import { mediaCountPills, resolvedReferenceFiles } from "./media-counts.js";
import { isVisualReference, previewable, openReferencePreview } from "./reference-preview.js";
import { t } from "./i18n.js";
import { localizeDiagnostic } from "./server-messages.js";
import { loraBase, openLoras } from "./loras.js";
import { DEFAULT_SPACE, costMark, forgetMods, keepCount, looks, modIn, modRow, remakeRows, remakeMods } from "./refmod.js";
import * as S from "./state.js";
import { WearsPanel } from "./wears.js";
import { openReplacementAnnotation } from "./replacement-annotation.js";
import { openCastPresets } from "./cast-presets.js";
import { openCastVoice, isCastVoiceReference, castVoiceAssetKey } from "./cast-voice.js";
import { openReferenceFieldHelp, referencePromptRow } from "./reference-fields.js";
import { personalPromptField } from "./personal-prompt-field.js";
import { unwrapTechniques } from "./technique-syntax.js";
import { BUILTIN_CAST_PRESETS, appendCastPreset, CAST_REFERENCE_FIELD_HELP } from "./cast-preset-data.js";

/** The four things a file can lend a subject, and what tells them apart on
 *  sight. `from` takes several files; the other three take one each, which is
 *  why picking one of them off a tile moves the handle rather than adding it.
 *
 *  Exported because the library's cast editor asks the same question about the
 *  same four answers, and two lists of these words would drift into two
 *  vocabularies for one thing. */
export const ROLES = [
  {
    key: "from", glyph: "face", label: "looks",
    lead: "Their looks come from this",
    note: "Facial identity, hair and build are taken from it; its background, light and "
        + "pose are not. Several pictures of the same person are one subject.",
    fits: (asset) => asset.kind !== "audio" && asset.track !== "sound",
  },
  {
    // Stored as `motion`, the guide's word; said as an action, which is what
    // somebody hangs on a person. See `state.TAKE_WORD`.
    key: "motion", glyph: "play", label: "action",
    lead: "Their action comes from this",
    note: "Their movement is taken from it and their appearance stays their "
        + "pictures'. A clip lends the whole action; a still lends its pose. This is "
        + "how a face from one picture swings a club like somebody in another. "
        + "Several files are several actions; give each its words to wake on.",
    // A still as well as a clip: the guide counts actions and poses among what
    // a subject may denote, and a photograph of the swing is one pose of it.
    fits: (asset) => asset.kind !== "audio" && asset.track !== "sound",
  },
  {
    key: "voice", glyph: "audio", label: "voice",
    lead: "This is their voice",
    note: "Bound as their voice-timbre reference — its words and background sound "
        + "are not copied. They take a speaker ID in cast order.",
    fits: (asset) => asset.kind === "audio" || asset.track === "sound",
  },
  {
    key: "replaces", glyph: "swap", label: "their place",
    lead: "They take somebody's place in this",
    note: "Identifies who or what is replaced. A marked image can point to the "
        + "target; the original edit video still supplies the scene and action.",
    fits: (asset) => ["image", "video"].includes(asset.kind) && asset.track !== "sound" && !S.isRefMod(asset),
  },
];

const ROLE = Object.fromEntries(ROLES.map((role) => [role.key, role]));

export const CAST_REFERENCE_TAKES = {
  image: [...S.SUBJECT_TAKES, "motion"],
  video: [...S.SUBJECT_TAKES, "motion", "edit", "continue"],
  audio: ["voice"],
};

/** A pre-picked narrowing uses the matching cast slot where there is one. */
export function referenceRole(asset) {
  const wanted = asset.takes === "motion" ? "motion"
    : ["edit", "continue"].includes(asset.takes) ? "replaces"
    : asset.takes === "voice" ? "voice" : "from";
  return (ROLES.find((role) => role.key === wanted && role.fits(asset))
    ?? ROLES.find((role) => role.fits(asset)))?.key ?? "from";
}

/** Validate picker results before their host attaches or persists any files. */
export function validateCastReferenceSelection(subject, assets, { replacement = false, voiceOnly = false } = {}) {
  if (!subject || replacement) return;
  const voices = new Set(S.voiceOf(subject));
  for (const asset of assets) {
    const reference = asset.kind === "video"
      ? { ...asset, track: voiceOnly ? "sound" : S.trackFor(asset) } : asset;
    if (referenceRole(reference) === "voice") voices.add(asset.handle ?? asset);
  }
  if (voices.size > S.CAST_VOICE_LIMIT) throw new Error(t(
    "Up to {max} voice references can be registered for one cast member.", { max: S.CAST_VOICE_LIMIT }));
}

/** The roles that hold several files rather than one.
 *
 *  Their looks, obviously — several pictures of one person are one person. The
 *  place they take: the same role in a medium shot and a close-up is one
 *  vacancy filmed twice, and while this slot held a single handle the second
 *  clip could only be attached and left saying nothing. And their actions,
 *  since #72: the swing on one clip and the smoking gesture on a sheet are two
 *  things one person does, and while this held one handle hanging the second
 *  evicted the first. Several recordings may guide the same voice. */
const LIST_ROLES = new Set(["from", "motion", "replaces", "voice"]);

export const REFERENCE_FIELD_HELP = CAST_REFERENCE_FIELD_HELP;

/** What `subject` has in `role`, always as a list. */
const inRole = (subject, role) =>
  role === "from" ? [...(subject.from ?? [])]
    : role === "motion" ? S.motionOf(subject)
      : role === "replaces" ? S.replacesOf(subject)
        : role === "voice" ? S.voiceOf(subject)
        : subject[role] ? [subject[role]] : [];

/** What stands in for a face where no picture can supply one. Follows `takes`,
 *  because a person glyph over a described loft says the wrong thing. */
const BLANK_FACE = { person: "face", object: "weights", scene: "image", style: "effect" };

/** What each `takes` word means, in the words somebody casting would use. The
 *  four values themselves are `subjects.TAKES` and are shown as they are — the
 *  same four an asset's own chip wears, so the two rows agree — and this is the
 *  line under them in the menu. */
export const TAKES_NOTE = {
  person: "Keeps the likeness — facial identity, hair and build — and drops the "
        + "picture's background, palette, pose and action.",
  object: "Keeps the thing itself and drops the surroundings, lighting and "
        + "arrangement it was photographed in.",
  scene: "Keeps the place, its surfaces and its light, and drops whoever was "
       + "standing in it.",
  style: "Keeps the medium, palette, light and rendering, and drops the source's "
       + "own subject and layout.",
};

/** The relationship markers, said as what happens rather than as the output
 *  value. The value itself is the subtitle: it is what goes into the prompt,
 *  and somebody comparing against MiniMax's guide has to be able to find it. */
export const MARKER_LABEL = {
  derive: "decide for me",
  fully_preserved: "kept whole",
  partially_preserved: "partly kept",
  attribute_transfer: "moved onto them",
  weak_reference: "loosely followed",
};

export const MARKER_NOTE = {
  derive: "Kept whole, or moved onto them where they take somebody's place.",
  fully_preserved: "Everything the definition claims is carried into the video.",
  partially_preserved: "Some of it is carried over and the rest is free to change.",
  attribute_transfer: "What they are made of lands on somebody else's place in a clip.",
  weak_reference: "Only the broad look or mood is followed, not the specifics.",
};

/** A popover of rows, each of which may be a picture and two lines rather than
 *  a word. `openChoicePopover` takes strings, which is right for a sampler and
 *  wrong for "which of these four files is their voice".
 *
 *  `lead`, where given, is called with the popover's own close and answers a
 *  node drawn under the title before the rows — the one place a menu about a
 *  file can hold the words the user attaches to it. */
export function openMenu(anchor, { title, lead = null, sections, sizes = [], onClose = null, preview = null }) {
  const pop = el("div", { class: `mmc-pop mmc-cast-menu mmc-cast-fit-menu${preview ? " mmc-cast-preview-menu" : ""}` });
  let close = () => {};
  pop.appendChild(el("div", { class: "mmc-cast-menu-top" }, [
    ...(title ? [el("div", { class: "mmc-pop-title", text: title })] : []),
    ...(sizes.length ? [el("div", { class: "mmc-cast-menu-sizes", role: "group", "aria-label": t("Encoded at") },
      sizes.map((row) => el("button", {
        class: "mmc-cast-size-pill", type: "button", text: row.label,
        title: row.note, "aria-pressed": Boolean(row.checked),
        onclick: () => { close(); row.onPick(); },
      })))] : []),
  ]));
  const context = preview || lead ? el("div", { class: "mmc-cast-menu-context" }) : null;
  if (preview) context.appendChild(preview(pop));
  if (lead) context.appendChild(lead(() => close()));
  const body = el("div", { class: "mmc-cast-menu-sections" });
  pop.appendChild(el("div", { class: "mmc-cast-menu-layout" }, [context, body]));
  const groups = [];
  for (const section of sections) {
    if (!section.rows.length) continue;
    const rows = el("div", { class: "mmc-cast-menu-rows" });
    const group = { items: [], page: 0, count: section.rows.length };
    const box = el("div", { class: "mmc-cast-menu-section" }, [
      ...(section.head ? [el("div", { class: "mmc-cast-menu-head", text: section.head })] : []), rows,
    ]);
    body.appendChild(box);
    groups.push(group);
    for (const row of section.rows) {
      // A row that cannot be taken stays in the menu with the reason in its
      // note — a mode that vanished would leave "why can't I" unanswered.
      const option = el("button", {
        class: "mmc-opt",
        "aria-checked": Boolean(row.checked),
        ...(row.disabled ? { disabled: "" } : {}),
        onclick: () => { if (row.disabled) return; close(); row.onPick(); },
      }, [
        el("span", { class: "mmc-opt-label" }, [
          ...(row.lead ? [row.lead] : []),
          el("span", { class: "mmc-cast-menu-text" }, [
            el("span", { text: row.label }),
            ...(row.note ? [el("span", {
              class: `mmc-cast-menu-note${row.path ? " mmc-cast-menu-path" : ""}`,
              text: row.note, ...(row.path ? { title: row.note } : {}),
            })] : []),
          ]),
        ]),
        el("span", { class: "mmc-radio" }),
      ]);
      const item = el("div", { class: "mmc-cast-menu-item" });
      if (row.preview) {
        pop.classList.add("mmc-cast-clip-menu");
        const thumb = row.preview(pop, () => {
          if (pop.isConnected && pop.dataset.previewing !== "1") option.click();
        });
        item.appendChild(el("div", { class: "mmc-cast-clip-option" }, [thumb, option]));
      } else item.appendChild(option);
      if (row.actions) {
        item.appendChild(el("div", { class: "mmc-cast-menu-actions" }, row.actions(() => close())));
      }
      rows.appendChild(item);
      group.items.push(item);
    }
    const previous = el("button", { class: "mmc-btn", type: "button", text: t("Previous"),
      onclick: () => { group.page -= 1; showPage(group); } });
    const next = el("button", { class: "mmc-btn", type: "button", text: t("Next"),
      onclick: () => { group.page += 1; showPage(group); } });
    group.range = el("span");
    group.previous = previous;
    group.next = next;
    group.pager = el("div", { class: "mmc-cast-menu-pages", hidden: true }, [group.range, previous, next]);
    box.appendChild(group.pager);
  }
  function showPage(group) {
    const pages = Math.ceil(group.items.length / group.count);
    group.page = Math.max(0, Math.min(group.page, pages - 1));
    const start = group.page * group.count;
    const end = Math.min(start + group.count, group.items.length);
    group.items.forEach((item, index) => { item.hidden = index < start || index >= end; });
    group.pager.hidden = pages === 1;
    group.range.textContent = `${start + 1}–${end} / ${group.items.length}`;
    group.previous.disabled = group.page === 0;
    group.next.disabled = group.page === pages - 1;
  }
  let fitting = 0;
  let fittedHeight = 0;
  let firstFit = true;
  function fit() {
    const width = Math.min(1100, window.innerWidth - 16);
    const height = window.innerHeight - 16;
    const fits = () => {
      fittedHeight = pop.getBoundingClientRect().height;
      return fittedHeight <= height + 1;
    };
    const starts = new Map(groups.map((group) => [group, firstFit
      ? Math.max(0, group.items.findIndex((item) => item.querySelector('[aria-checked="true"]')))
      : group.page * group.count]));
    firstFit = false;
    pop.classList.remove("compact");
    for (const group of groups) { group.count = group.items.length; showPage(group); }
    for (const candidate of [420, 640, 900, width]) {
      const available = Math.min(candidate, width);
      pop.style.width = `${available}px`;
      const wide = Boolean(context) && available >= 760;
      pop.classList.toggle("wide", wide);
      pop.style.setProperty("--mmc-cast-menu-cols", wide ? "1" : String(Math.min(3, Math.max(1, Math.floor(available / 300)))));
      if (fits()) return;
    }
    pop.classList.add("compact");
    if (fits()) return;
    // Only an overfull viewport needs pages. Keep each option, its preview and
    // its actions together, rather than hiding overflow or losing a file.
    const resizePage = (group, count) => {
      group.count = count;
      group.page = Math.floor(starts.get(group) / count);
      showPage(group);
    };
    while (!fits()) {
      const largest = groups.reduce((held, group) => group.count > (held?.count ?? 1) ? group : held, null);
      if (!largest) break;
      let high = largest.count - 1;
      resizePage(largest, Math.max(1, Math.floor(largest.count / 2)));
      if (!fits()) continue;
      let low = largest.count;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        resizePage(largest, middle);
        if (fits()) low = middle;
        else high = middle - 1;
      }
      resizePage(largest, low);
    }
  }
  function scheduleFit() {
    cancelAnimationFrame(fitting);
    fitting = requestAnimationFrame(() => {
      fitting = 0;
      if (!pop.isConnected) return;
      fit();
      const box = pop.getBoundingClientRect();
      pop.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - box.width - 8))}px`;
      pop.style.top = `${Math.max(8, Math.min(box.top, window.innerHeight - box.height - 8))}px`;
    });
  }
  document.body.appendChild(pop);
  fit();
  placeNear(pop, anchor);
  const observer = new ResizeObserver(() => {
    const height = pop.getBoundingClientRect().height;
    if (height > window.innerHeight - 15 && Math.abs(height - fittedHeight) > 1) scheduleFit();
  });
  observer.observe(pop);
  window.addEventListener("resize", scheduleFit);
  close = dismissable(pop, () => {
    cancelAnimationFrame(fitting);
    observer.disconnect();
    window.removeEventListener("resize", scheduleFit);
    const closePreview = pop.closePreview;
    pop.closePreview = null;
    closePreview?.();
    onClose?.();
  }, { suspended: () => pop.dataset.previewing === "1"
    || Boolean(pop.querySelector('.mmc-personal-prompt-launch[aria-expanded="true"]')) });
}

/** Report unmentioned cast and muted cast files while the shelf is folded. */
export function castLook(cast, named, assets) {
  if (!cast.length) return "";
  const away = cast.filter((subject) => !named.has(subject.handle)).length;
  const theirs = new Set(cast.flatMap((subject) => S.subjectFiles(subject)));
  const muted = assets.filter((asset) => theirs.has(asset.handle) && S.muted(asset)).length;
  return [
    away ? t("{count} not in the prompt", { count: away }) : "",
    muted ? t("{count} of their files muted", { count: muted }) : "",
  ].filter(Boolean).join(", ");
}

/** Hand a mod's file to the browser without buffering its bytes on the page. */
export function downloadMod(path) {
  const anchor = el("a", { href: refmodFileUrl(path), download: "" });
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** A file's thumbnail at whatever size the caller draws it, wearing the file's
 *  own identity hue. The same ring the asset row and the prompt chip wear, which
 *  is the whole point of it being here. */
function assetThumb(asset, className = "mmc-asset-thumb") {
  if (!asset) return el("span", { class: `${className} mmc-cast-missing`, text: "?" });
  // A mod of either kind has a picture beside it — a stack's is its first frame.
  if (asset.kind === "image" || S.isRefMod(asset)) {
    return el("img", {
      class: `${className} mmc-tag-${S.tagIndex(asset.handle)}`,
      src: viewUrl(asset.filename, { preview: true, crop: S.thumbCrop(asset) }), alt: "",
    });
  }
  return el("span", { class: `${className} mmc-tag-${S.tagIndex(asset.handle)}` },
            [icon(asset.kind === "video" ? "video" : "audio", 15)]);
}

function sizeMode(asset, space = DEFAULT_SPACE) {
  // A saved reference wears what it is rather than a size: it was encoded
  // when it was made, and the mark says the tile is a latent, not a picture.
  // A picture carrying its rendition for this family wears the same mark —
  // that is what the render reads it from.
  if (asset && modIn(asset, space)) return "mod";
  return asset && S.sizeable(asset) ? S.refSize(asset) : "";
}

/** The actual size/latent mode, shared by ordinary and replacement tiles. */
export function sizeMark(asset, space = DEFAULT_SPACE) {
  const mode = sizeMode(asset, space);
  return mode ? [el("span", { class: "mmc-cast-size", text: mode })] : [];
}

/** The two sizes a reference can be encoded at, as menu rows. The words are
 *  the reference card's own, shortened to the difference that matters here. */
export function sizeRows(file, pick) {
  const current = file.ref_size || S.DEFAULT_REF_SIZE[file.kind ?? "image"];
  const video = file.kind === "video";
  return [
    { label: t("match"), checked: current === "match",
      note: t("Scaled to the generation's own pixel area. The quick one."),
      onPick: () => pick("match") },
    { label: t("max"), checked: current === "max",
      note: video
        ? t("The 768 reference canvas — more detail, and much the slower of the two.")
        : t("2048 short edge — better identity, several times slower."),
      onPick: () => pick("max") },
  ];
}

/** The words attached to one file, as the field at the head of its menu.
 *  `write` is called on every keystroke and `done` on Enter, so the words are
 *  on the blob before the menu goes and the tile can wear its dot. */
export function noteField({ value, write, done, placeholder = null, title = null,
                            className = "", modelText = false, plainValue = false, available = () => true }) {
  if (modelText) {
    const hint = placeholder ?? t("what it shows of them — her face, front-lit; the golf swing");
    const field = personalPromptField(value, text => { if (available()) write(text.trim()); }, {
      className: "mmc-cast-menu-field", rows: 1, singleLine: true, plainValue,
      disabled: !available(), placeholder: hint, ariaLabel: hint,
    });
    field.title = title ?? t("Written after this file's label in their definition, so the model "
      + "knows which picture is the face and which is the coat, and what the clip is of.");
    field.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing && available()) {
        event.preventDefault(); event.stopPropagation(); done();
      }
    });
    return el("div", { class: `mmc-cast-menu-lead ${className}` }, [referencePromptRow(field)]);
  }
  const field = el("input", {
    class: "mmc-cast-menu-field",
    value,
    spellcheck: "false",
    placeholder: placeholder ?? t("what it shows of them — her face, front-lit; the golf swing"),
    title: title ?? t("Written after this file's label in their definition, so the model "
                    + "knows which picture is the face and which is the coat, and what the "
                    + "clip is of."),
    oninput: (event) => write(event.target.value.trim()),
    onkeydown: (event) => {
      // The canvas's own shortcuts must not fire off a sentence about a coat.
      event.stopPropagation();
      if (event.key === "Enter") { event.preventDefault(); done(); }
    },
  });
  field.addEventListener("pointerdown", (event) => event.stopPropagation());
  return el("div", { class: `mmc-cast-menu-lead${className ? ` ${className}` : ""}` }, [field]);
}

/** The words a file wakes on, under the words that say what it shows. The
 *  same input with its own placeholder and its own sentence, and a mark that
 *  says it is a rule rather than a caption — see the stylesheet. */
export function triggerField({ value, write, done }) {
  return noteField({
    value, write, done,
    className: "mmc-cast-menu-wake",
    placeholder: t("wakes on — hat, cap  (blank: in every shot they are in)"),
    title: t("Words, separated by commas. The file is in a shot only while the sentence "
           + "says one of them — at the start of a word, so “smok” wakes on smoking and "
           + "smokes, and “hat” on hats but not on what. Leave it blank and the file "
           + "comes with them everywhere."),
  });
}

/** The two fields together, for the menus that hold both. */
export function wordsLead({ subject, handle, touch, done, available }) {
  return (close) => el("div", { class: "mmc-cast-menu-words" }, [
    noteField({
      modelText: true, available,
      value: S.subjectNotes(subject)[handle] ?? "",
      write: (text) => {
        subject.notes = { ...S.subjectNotes(subject), [handle]: text };
        if (!text) delete subject.notes[handle];
        if (!Object.keys(subject.notes).length) delete subject.notes;
        touch();
      },
      done: () => { close(); done(); },
    }),
    triggerField({
      value: S.subjectTriggers(subject)[handle] ?? "",
      write: (text) => {
        subject.triggers = { ...S.subjectTriggers(subject), [handle]: text };
        if (!S.splitTriggers(text).length) delete subject.triggers[handle];
        if (!Object.keys(subject.triggers).length) delete subject.triggers;
        touch();
      },
      done: () => { close(); done(); },
    }),
  ]);
}

/**
 * The menu behind a LoRA somebody wears: the words and the weight at its head,
 * then the three things to do with it. One menu for the shelf's chip and the
 * library sheet's row, since they are the same entry asked the same things.
 *
 * `touch` is called on every keystroke and drag, `done` when the menu is left
 * by Enter or a row — the shelf's own two-speed persistence — and `settle`
 * when it is dismissed, for whatever redraws the chip.
 */
export function openLoraMenu(anchor, { handle, entry, family, touch, done, settle = null,
                                       onManage, onRemove }) {
  const off = entry.enabled === false;
  openMenu(anchor, {
    title: t("@{handle} wears {name}", { handle, name: loraBase(entry) }),
    // Dismissed rather than left by a row: the words and the weight are on
    // the entry already, and the chip has to be redrawn to say so.
    onClose: settle,
    lead: (close) => el("div", { class: "mmc-cast-menu-words" }, [
      wordsField({ handle, entry, touch, done: () => { close(); done(); } }),
      weightField({ entry, touch, done: () => { close(); done(); } }),
    ]),
    sections: [{
      rows: [
        {
          label: off ? t("Unmute") : t("Mute"),
          note: off
            ? t("Back on the model, as it was set up.")
            : t("Off the model and out of the prompt, with its weight and words kept."),
          onPick: () => { if (off) delete entry.enabled; else entry.enabled = false; done(); },
        },
        ...(onManage ? [{
          label: t("Set up in the LoRA manager"),
          note: S.routing(family)
            ? t("The full weight range, which checkpoint it claims, and the words its file suggests.")
            : t("The full weight range and the words its file suggests."),
          onPick: onManage,
        }] : []),
        {
          label: t("Take it off @{handle}", { handle }),
          note: t("Out of their shots. The file stays in your folder."),
          onPick: onRemove,
        },
      ],
    }],
  });
}

/** The trigger words, in the same field the wake words take, wearing the
 *  LoRA's glyph inside its edge where that one wears the ring. */
function wordsField({ handle, entry, touch, done }) {
  const field = noteField({
    modelText: true, plainValue: true,
    value: (entry.triggers ?? []).join(", "),
    write: (text) => {
      entry.triggers = text.split(",").map((w) => w.trim()).filter(Boolean);
      touch();
    },
    done,
    className: "mmc-cast-menu-wear",
    placeholder: t("trigger words — ohwx anna"),
    title: t("Words, separated by commas, put in front of the prompt of every "
           + "shot @{handle} is in — the token this LoRA was trained on, in the "
           + "casing it was trained with.", { handle }),
  });
  // Appended, and placed by the stylesheet: the field is the whole row and
  // the glyph sits inside its left edge whichever child it is.
  field.appendChild(icon("effect", 12));
  return field;
}

/** The weight, as a slider with the number beside it. The span is the
 *  manager's first notch — ±2 at 0.05 — widened to hold a weight the manager
 *  already set past it, so a slider LoRA driven to 6 opens at 6. */
function weightField({ entry, touch, done }) {
  const span = Math.abs(Number(entry.strength ?? 1)) > 2 ? 10 : 2;
  const readout = el("span", {
    class: "mmc-cast-menu-weight-n",
    text: Number(entry.strength ?? 1).toFixed(2),
  });
  const slider = el("input", {
    type: "range", class: "mmc-cast-menu-weight",
    min: String(-span), max: String(span), step: span > 2 ? "0.25" : "0.05",
    value: String(entry.strength ?? 1),
    title: t("How strongly it is applied. 1.00 is as trained; most character "
           + "LoRAs sit between 0.6 and 1.0."),
    oninput: (event) => {
      entry.strength = Number(event.target.value);
      readout.textContent = entry.strength.toFixed(2);
      touch();
    },
    onkeydown: (event) => {
      event.stopPropagation();
      if (event.key === "Enter") { event.preventDefault(); done(); }
    },
  });
  slider.addEventListener("pointerdown", (event) => event.stopPropagation());
  return el("div", { class: "mmc-cast-menu-lead mmc-cast-menu-weightrow" }, [
    el("span", { class: "mmc-cast-of", text: t("weight") }), slider, readout,
  ]);
}

/** One LoRA somebody wears, as a chip: the file, its weight, and the words
 *  that wake it in the prompt. The weight is set in the marker's monospace —
 *  it is a number the model is handed — and a muted entry is struck rather
 *  than hidden, since muting is the way to ask whether it was the LoRA.
 *  Exported for the library sheet's row, which says the same things. */
/**
 * The shelf itself. Built once, redrawn in place, and told nothing about where
 * it is mounted beyond the six things it cannot work out for itself.
 *
 * `getCast`/`setCast`   the piece's subject list. Live, so an edit in one
 *                       surface is visible in the other without a round trip.
 * `getAssets`           the files a subject may be built out of, here. On the
 *                       node face that is the shot's own attachments; in the
 *                       Timeline window it is the piece's pool.
 * `addAsset`            open the picker and attach what comes back, returning
 *                       new entries. Call options.onAttach before committing
 *                       so their cast bindings are saved at the same time.
 * `whereCited`          `{ text, cited }` — where this subject walks on. Only
 *                       the host knows whether there are shots to count.
 * `cite`                write `@name` into the prompt. The one-click answer to
 *                       "I cast them and nothing happened".
 * `touch`               persist a keystroke and nothing else. The card holds
 *                       the caret while somebody types a name into it, so this
 *                       must not redraw anything.
 * `commit`              persist a structural change — somebody added, removed,
 *                       or a file moved between slots — and let the host redraw
 *                       whatever else was reading the cast.
 * `dropAssets`          take the files a departing member leaves behind off the
 *                       node, given their handles. The host's, because only it
 *                       knows which of its collections a handle is in and
 *                       whether a prompt still writes it. Absent where there is
 *                       nothing to detach from, and nothing is dropped.
 * `keep`                 write one subject into the cast library, given them and
 *                       the files they are built out of here. Absent where there
 *                       is nowhere to keep them, and the star is absent with it.
 * `library`              open the roster so somebody can be taken out of it.
 *                       Takes `{reveal}` — a mod's path — to open on that file
 *                       in the roster's Saved references panel instead.
 * `mod`                  save one subject's pictures as RefMods
 *                       (`refmod.keepAsMod`), given them, the assets, a mode
 *                       and a progress callback; null where the host has no VAE
 *                       to encode with. The host owns this because casting them
 *                       lands files on a node, which is the host's node and not
 *                       the shelf's.
 * `vae`                  the H3 video VAE the piece is set to, by filename, as a
 *                       getter. What a re-encode of their saved looks needs
 *                       (`refmod.remakeMods`); null where the host has none,
 *                       and the ledger offers no re-encode.
 * `canvas`               the generation's `{width, height}`, for the ledger's
 *                       estimate of what a `match` picture costs. Optional.
 * `rename`               rewrite `@from` as `@to` in every text the host holds.
 *                       Recasting is the only thing that asks for it — see
 *                       `recast` — and only the host knows which prose there is.
 *                       Absent where there is nothing to rewrite, and the swap
 *                       is offered without it.
 * `onNameChange`         refresh other name readouts without rebuilding this
 *                       shelf or disturbing its active field.
 * `family`               the piece's video family, as a getter — what the LoRA
 *                       manager needs to say which checkpoint a LoRA on
 *                       somebody claims. Defaults to the pack's default family.
 */
export class CastShelf {
  constructor({ getCast, setCast, getAssets, addAsset, whereCited, cite, touch, commit,
                keep = null, library = null, mod = null, vae = null, families = null, rename = null,
                dropAssets = null, canvas = null, family = null, disclosure = false,
                initialOpen = true, onOpenChange, actionsBeforeHint = false,
                addReplacementAsset = null, onNameChange = null, canEdit = null, voiceFileIntake = true }) {
    this.getCast = getCast;
    this.family = family ?? (() => S.DEFAULT_VIDEO_FAMILY);
    this.dropAssets = dropAssets;
    this.setCast = setCast;
    this.getAssets = getAssets;
    this.addAsset = addAsset;
    this.voiceFileIntake = voiceFileIntake;
    this.destroyed = false;
    this.canEdit = () => !this.destroyed && canEdit?.() !== false;
    this.addReplacementAsset = addReplacementAsset;
    this.whereCited = whereCited;
    this.cite = cite;
    this.touch = touch ?? commit;
    this.commit = commit;
    this.keep = keep;
    this.library = library;
    this.mod = mod;
    this.families = families;
    this.vae = vae;
    this.canvas = canvas;
    // Whose pictures are on the queue being encoded — `{subject, mode, count,
    // progress}` — so their ledger can say so and a second press cannot queue
    // the same pictures twice. And what went wrong the last time, on the
    // ledger of the member it happened to.
    this.encoding = null;
    this.modNote = null;
    this.rename = rename;
    this.onNameChange = onNameChange;
    // Set while the library is open for a swap, so the card can say which of
    // its two buttons is waiting and a second press cannot start a second one.
    this.swapping = null;
    this.referenceRequests = new WeakMap();
    this.referenceSession = 0;
    this.voiceClose = null;
    // Which member is open, by reference rather than by name: a name is the one
    // field being typed into while the card is open, and a shelf that tracked it
    // by name would close them on the first keystroke.
    this.opened = null;
    // The last member kept, so their star can say so, and whatever went wrong the
    // last time somebody was kept, said on their card rather than swallowed.
    this.kept = null;
    this.note = null;
    this.root = el("div", { class: "mmc-cast" });
    // A Timeline-only visibility choice, never part of creator_data. The
    // node-face shelf keeps its existing layout and member-level disclosure.
    this.disclosureEnabled = disclosure;
    this.actionsBeforeHint = actionsBeforeHint;
    this.initialOpen = initialOpen;
    this.onOpenChange = onOpenChange;
    this.section = null;
    // What each family gets when it renders them — the derived half of a
    // member, drawn per family. The panel owns which tab is open; everything
    // it does lands through these callbacks, because where a member's files
    // live and where an encode lands are the host's business.
    this.wears = new WearsPanel({
      families: () => this.modFamilies(),
      looks: (subject) => this.looks(subject),
      canvas: () => this.canvas?.() ?? null,
      busy: () => this.encoding,
      note: (subject) => (this.modNote?.subject === subject ? localizeDiagnostic(this.modNote.text) : null),
      canSave: () => Boolean(this.mod && this.vae),
      save: (subject, mode, family) => this.keepAsMod(subject, mode, family),
      remake: (subject, mode, mods, family) => this.remake(subject, mode, mods, family),
      clear: (subject, family, paths) => {
        if (this.encoding) return;
        if (forgetMods(this.looks(subject), family.space, paths)) this.save();
        this.renderSoon();
      },
      library: this.library ? (path) => this.library({ reveal: path }) : null,
      hangLora: (subject, family, reveal) => this.addLora(subject, family, reveal),
      loraMenu: (anchor, subject, family, entry) => this.pickLora(anchor, subject, family, entry),
      touch: () => this.touch?.(),
      commit: () => this.save(),
      redraw: () => this.renderSoon(),
    });
  }

  /**
   * Open somebody's card, or shut it where it is the card already open.
   *
   * The gesture that summons this is a press on their name in the sentence, and
   * a press that only ever opens is a press with no way back: the way out of a
   * card you opened by clicking a name was to find the chevron on it. Pressing
   * the same name again is the obvious undo, so it is the undo.
   *
   * @returns {"opened"|"shut"|false} what happened, or false for a name nobody
   *   answers to — a subject deleted out from under a sentence that still writes
   *   them, which must leave the shelf exactly as it was.
   */
  openMember(handle, { forceOpen = false } = {}) {
    const subject = (this.getCast() ?? []).find((s) => s.handle === handle);
    if (!subject) return false;
    const shutting = !forceOpen && this.opened === subject;
    this.opened = shutting ? null : subject;
    // `changing` is card-local: a row waiting for an "instead" nobody typed is
    // not a change, and it must not still be waiting on the next card opened.
    if (shutting) this.changing = null;
    this.render();
    return shutting ? "shut" : "opened";
  }

  isExpanded() { return this.section?.isOpen() ?? true; }

  reveal() { this.section?.setOpen(true); }

  /** A structural change: somebody joined or left, or a file moved between their
   *  slots. The host redraws what else was reading the cast, and the shelf
   *  redraws itself — nothing here is holding a caret. */
  save() {
    this.commit?.();
    this.render();
  }

  referenceRequest(subject) {
    const request = {};
    this.referenceRequests.set(subject, request);
    const value = () => JSON.stringify(ROLES.map(({ key }) => inRole(subject, key)).map((handles) =>
      handles.map((handle) => [handle, this.getAssets().find((asset) => asset.handle === handle)?.filename])));
    const before = value();
    return () => !this.destroyed && this.getCast().includes(subject) && this.referenceRequests.get(subject) === request
      && value() === before;
  }

  closeReferences() {
    this.referenceSession += 1;
    this.referenceRequests = new WeakMap();
    this.voiceClose?.(false);
    this.voiceClose = null;
    clearTimeout(this.pending);
    closeOwnedPopovers(this.root);
  }

  destroy() {
    this.destroyed = true;
    this.closeReferences();
  }

  /**
   * Whether somebody is typing inside this shelf right now.
   *
   * A name written into a card is written straight through to the blob, and
   * writing to the blob is what redraws the node — so a shelf that rebuilt
   * itself whenever it was asked to would rebuild the field under the caret
   * between one letter and the next, and the focus would go with it. You could
   * type exactly one character.
   *
   * The `touch`/`commit` split above is half the answer and is not enough on its
   * own: the host's *own* redraw arrives through a chain this shelf never sees.
   * So the shelf refuses to redraw while it holds the caret, and redraws on the
   * way out instead. That is the same bargain the prompt box and the refine
   * panel already make — the state is always current, and what is on screen
   * catches up the moment the field is left.
   */
  typing() {
    if (this.root.querySelector('.mmc-personal-prompt-launch[aria-expanded="true"]')) return true;
    const active = this.root.ownerDocument?.activeElement
                ?? globalThis.document?.activeElement;
    if (!active || !this.root.contains?.(active)) return false;
    // A *field*, not merely something focused. A pressed button is inside the
    // shelf too — browsers focus one on the way down — and treating that as
    // typing would mean every ✕, every chevron and every menu pick left the card
    // it just changed sitting on screen unchanged. What this guard exists for is
    // a caret, and a caret lives in one of these three.
    return active.tagName === "INPUT" || active.tagName === "TEXTAREA"
        || active.isContentEditable === true;
  }

  /**
   * Redraw once the field being left has finished being left.
   *
   * Not straight from `blur`: a pointer press inside the shelf blurs the field
   * before the click it is part of lands, so redrawing there would detach the
   * button under the pointer and the click would land on nothing — which is
   * every ✕, every tile and every menu on the card whenever a field happened to
   * have the caret. A turn of the event loop is enough for the click to finish
   * first, and if the focus only moved to another field in the same shelf the
   * check below leaves the DOM alone.
   */
  renderSoon() {
    clearTimeout(this.pending);
    this.pending = setTimeout(() => { if (!this.typing()) this.render(); }, 0);
  }

  /** What is wrong with this subject, in one sentence, or "". `state`'s own
   *  check, handed the files that exist *here* — a subject built out of a card's
   *  attachment is fine on that card and dangling on the next one, and this is
   *  the surface that can say so. */
  problem(subject) {
    return S.subjectProblem({ subjects: this.getCast(), assets: this.getAssets() }, subject);
  }

  refreshHeaderActions() {
    if (!this.headerActions) return;
    const add = this.headerActions[0];
    add.children[add.children.length - 1].textContent = t("Add someone");
    add.title = t("Cast somebody — a person, an object, a place or a look. Give them "
      + "pictures to be built out of, or just describe them: a name with a "
      + "description behind it is what keeps them the same person in shot 1 "
      + "and in shot 9.");
    if (this.library) {
      const library = this.headerActions[1];
      library.children[library.children.length - 1].textContent = t("Library");
      library.title = t("Take somebody out of the cast library — they arrive with their "
        + "pictures, and they are attached as they land.");
    }
  }

  render() {
    if (this.destroyed) return;
    // These cached targets can relabel even while a cast input owns the caret.
    this.refreshHeaderActions();
    // Never under the caret — see `typing`. The state is already current; the
    // card catches up when the field is left.
    if (this.typing()) return;
    const cast = this.getCast();
    // A member removed elsewhere must not keep the shelf open on nobody.
    if (this.opened && !cast.includes(this.opened)) this.opened = null;
    const title = t("Cast");
    const hint = "";
    const files = resolvedReferenceFiles(cast.flatMap((subject) =>
      [...S.subjectFiles(subject), ...S.replacesOf(subject)]), this.getAssets());
    const counts = mediaCountPills(files, { supportingImages: true });
    counts.prepend(el("span", { class: "mmc-media-count mmc-media-count-cast",
      text: t("Cast {count}", { count: cast.length }) }));
    // Keep action targets mounted too: a refresh while a header has focus must
    // not lose the pending press or turn an Add into a section toggle.
    this.headerActions ??= [
      el("button", {
        type: "button", class: "mmc-ghost mmc-cast-new",
        title: t("Cast somebody — a person, an object, a place or a look. Give them "
               + "pictures to be built out of, or just describe them: a name with a "
               + "description behind it is what keeps them the same person in shot 1 "
               + "and in shot 9."),
        onclick: () => this.addSubject(),
      }, [el("span", { text: "+" }), el("span", { text: t("Add someone") })]),
      ...(this.library ? [el("button", {
        type: "button", class: "mmc-ghost mmc-cast-new",
        title: t("Take somebody out of the cast library — they arrive with their "
               + "pictures, and they are attached as they land."),
        onclick: async () => {
          const before = new Set(this.getCast());
          await this.library();
          if (this.getCast().some((subject) => !before.has(subject))) this.reveal();
        },
      }, [icon("star", 13), el("span", { text: t("Library") })])] : []),
      this.clearCastButton(),
    ];
    const clear = this.headerActions.at(-1);
    clear.disabled = !cast.length;
    clear.title = cast.length
      ? t("Clear the cast and its appearance, motion and voice files. Written prompt tags remain and show missing connections.")
      : t("Nothing written yet.");
    if (!cast.length) clear.cancelClear?.();
    const content = cast.length
        ? el("div", { class: "mmc-cast-list" }, cast.map((s) => this.card(s)))
        : el("button", {
            class: "mmc-cast-empty",
            onclick: () => this.addSubject(),
          }, [
            el("span", { class: "mmc-cast-empty-title", text: t("Nobody cast yet") }),
            el("span", {
              class: "mmc-cast-empty-note",
              text: t("A person, an object, a place or a look that comes back shot "
                    + "after shot. Cast them once and write @anna."),
            }),
          ]);
    if (this.disclosureEnabled) {
      if (!this.section) {
        this.section = createDisclosure({ title, hint, content, actions: this.headerActions,
          actionsBeforeHint: this.actionsBeforeHint,
          initialOpen: this.initialOpen, onOpenChange: this.onOpenChange,
          onBeforeCollapse: () => closeOwnedPopovers(this.section.body) });
        this.sectionWarning = el("div", { class: "mmc-tl-pool-bad mmc-cast-section-warning", role: "status" });
        this.section.root.append(this.sectionWarning);
        this.root.replaceChildren(this.section.root);
      } else {
        this.section.setText(title, hint);
        this.section.body.replaceChildren(content);
      }
      this.section.setHintNodes(counts);
      // Folding should not hide why the piece cannot queue. Keep diagnostics
      // outside the folded list; all validation still comes from the same state.
      const problems = cast.map((subject) => {
        const message = this.problem(subject);
        return message ? `@${subject.handle || t("unnamed")}: ${localizeDiagnostic(message)}` : "";
      }).filter(Boolean);
      this.sectionWarning.textContent = problems.join("\n");
      this.sectionWarning.hidden = !problems.length;
    } else {
      this.root.replaceChildren(
        el("div", { class: "mmc-cast-head" }, [
          el("span", { class: "mmc-tl-field-name", text: title }),
          el("span", { class: "mmc-cast-hint" }, [counts]),
          ...this.headerActions,
        ]), content,
      );
    }
  }

  // ---- one card --------------------------------------------------------------

  /**
   * One member, open or shut.
   *
   * Shut is the ordinary state and it is one line: their face, their name, what they
   * are made of, and where they walk on. Open is the whole editor — the card the
   * shelf used to draw for everybody at once.
   *
   * That is the change this pass is for. A cast of one reads fine as a stack of
   * tall cards; a cast of six is 900 pixels of fields, of which five sets are
   * being scrolled past rather than read. What you do with a cast most of the
   * time is *check* it — are they in this shot, is their voice still hanging on them —
   * and a line answers that where a card buries it. One at a time is open,
   * because editing somebody is a thing you are doing to one person.
   */
  card(subject) {
    const problem = this.problem(subject);
    const where = this.whereCited(subject);
    const open = this.opened === subject;
    const hue = `mmc-tag-${S.tagIndex(subject.handle || "x")}`;
    const state = problem ? " bad" : where.cited ? "" : " idle";

    return el("div", {
      class: `mmc-cast-card ${hue}${state}${open ? " open" : ""}`,
    }, open ? this.openCard(subject, problem, where) : [this.shutRow(subject, problem, where)]);
  }

  /** Their line opens the member for editing. The representative face keeps
   *  its own preview gesture; the other details on the line are readouts. */
  shutRow(subject, problem, where) {
    const files = resolvedReferenceFiles([...S.subjectFiles(subject), ...S.replacesOf(subject)], this.getAssets());
    const worn = this.wearsMark(subject);
    const cost = this.costMark(subject);
    return el("div", { class: "mmc-cast-row" }, [
      // A keyboard-accessible preview is a sibling of the edit button, not
      // an interactive element nested inside another button.
      this.face(subject),
      el("button", {
        class: "mmc-cast-grip",
        "aria-expanded": "false",
        title: t("Open @{handle}", { handle: subject.handle }),
        onclick: () => { this.opened = subject; this.render(); },
      }, [
        el("span", { class: "mmc-cast-line-ident" }, [
          el("span", { class: "mmc-cast-line-name" }, [
            el("span", { class: "mmc-asset-handle", text: "@" }),
            el("span", { text: subject.handle || t("unnamed") }),
          ]),
        ]),
        el("span", { class: "mmc-cast-line-group mmc-cast-line-kind" }, [
          el("span", { class: "mmc-cast-line-takes", text: t(subject.takes ?? "person") }),
        ]),
        el("span", { class: "mmc-cast-line-group mmc-cast-line-references" }, [
          ...(files.length ? [mediaCountPills(files, { supportingImages: true })] : []),
          this.miniRefs(subject),
        ]),
        ...(worn.length ? [el("span", { class: "mmc-cast-line-group" }, worn)] : []),
        ...(cost.length ? [el("span", { class: "mmc-cast-line-group" }, cost)] : []),
        // What is wrong with them outranks where they walk on: a card that
        // cannot queue is the thing to deal with first, and it is the reason
        // this line is not the same colour as the others.
        el("span", { class: "mmc-cast-line-group mmc-cast-line-status" }, [
          projectReferenceBadge(...files.map(file => file.filename)),
          el("span", {
            class: `mmc-cast-line-state${problem ? " bad" : ""}`,
            // Titled as well as printed: a refusal is a sentence and the line has
            // room for about half of one.
            title: problem ? localizeDiagnostic(problem) : "",
            // A host may answer "not cited" with a reason of its own — named
            // only inside an alternative the seed passes over — and then the
            // reason is the line, not the standing invitation to write them in.
            text: problem ? localizeDiagnostic(problem) : where.cited || where.text ? where.text
                : t("not in the prompt yet"),
          }),
          el("span", { class: "mmc-cast-chev" }, [icon("chevron", 14)]),
        ]),
      ]),
      el("button", {
        class: "mmc-asset-x", text: "✕",
        title: where.cited
          ? t("Remove @{handle} — written tags stay and show a missing connection until this handle is reattached.", { handle: subject.handle })
          : t("Remove @{handle}", { handle: subject.handle }),
        onclick: () => this.requestMemberRemoval(subject),
      }),
    ]);
  }

  /** Additional files at a glance. The first appearance is already the face;
   *  files lending another role remain visible even when it is the same file. */
  miniRefs(subject) {
    const assets = this.getAssets();
    const primary = this.primaryReference(subject);
    const tiles = [];
    for (const role of ROLES) {
      for (const handle of inRole(subject, role.key)) {
        if (role.key === "from" && handle === primary?.handle) continue;
        tiles.push([handle, role.key]);
      }
    }
    if (!tiles.length) {
      // Their first appearance already has the larger face on this same line.
      if (primary) return el("span", { class: "mmc-cast-minis" });
      return el("span", {
        class: "mmc-cast-line-words",
        text: String(subject.description ?? "").trim()
          ? t("in words") : t("nothing behind them"),
      });
    }
    return el("span", { class: "mmc-cast-minis" }, tiles.slice(0, 5).map(([handle, role]) => {
      const asset = assets.find((a) => a.handle === handle);
      const tile = el("span", {
        class: `mmc-cast-mini${asset ? "" : " missing"} mmc-cast-mini-${role}`,
      }, [assetThumb(asset, "mmc-cast-mini-thumb")]);
      return tile;
    }));
  }

  /** The editor, which is the card this shelf always drew — with the way out of
   *  it, and the way to keep them, on the end of its own top line. */
  openCard(subject, problem, where) {
    const hue = `mmc-tag-${S.tagIndex(subject.handle || "x")}`;
    const files = resolvedReferenceFiles([...S.subjectFiles(subject), ...S.replacesOf(subject)], this.getAssets());
    const closeTitle = t("Close @{handle}", { handle: subject.handle });
    const close = () => {
      this.opened = null;
      // A row waiting for an "instead" nobody typed is not a change.
      this.changing = null;
      this.renderSoon();
    };
    return [
      el("div", { class: "mmc-cast-top" }, [
        this.face(subject),
        el("div", { class: "mmc-cast-ident" }, [
          el("div", { class: "mmc-cast-namerow" }, [
            el("span", { class: `mmc-asset-handle ${hue}`, text: "@" }),
            this.nameField(subject),
            el("button", {
              class: "mmc-cast-takes",
              title: t("What of their references is the reference, and what the label "
                     + "means where there are none. Same four an attached file takes."),
              text: t(subject.takes ?? "person"),
              onclick: (event) => this.pickTakes(event.currentTarget, subject),
            }),
            this.primarySizeButton(subject),
            this.markerButton(subject),
            projectReferenceBadge(...files.map(file => file.filename)),
            // Only the unused first-line space is a second way out. Keeping
            // this a sibling button leaves inputs, pictures and menus alone.
            el("button", {
              class: "mmc-cast-collapse-area", type: "button",
              title: closeTitle, "aria-label": closeTitle, "aria-expanded": "true",
              onclick: close,
            }),
          ]),
          this.refStrip(subject),
          this.voiceReferenceRow(subject),
          el("div", { class: "mmc-cast-field-group mmc-cast-reference-group" }, [
            this.descriptionField(subject),
            this.usageRulesField(subject),
          ]),
          ...this.placeRow(subject),
        ]),
        el("div", { class: "mmc-cast-side" }, [
          this.whereButton(subject, where),
          el("button", {
            class: "mmc-cast-shut",
            title: closeTitle,
            "aria-expanded": "true",
            onclick: close,
          }, [icon("chevron", 14)]),
          el("button", {
            class: "mmc-asset-x", text: "✕",
            title: where.cited
              ? t("Remove @{handle} — written tags stay and show a missing connection until this handle is reattached.", { handle: subject.handle })
              : t("Remove @{handle}", { handle: subject.handle }),
            onclick: () => this.requestMemberRemoval(subject),
          }),
        ]),
      ]),
      // What each family gets when it renders them: the saved reference or
      // the pictures, and the LoRA they wear there. Under the tiles it is
      // about, before the words — it is still the "what they are made of"
      // half of the card, and the half of it that is one family's.
      ...[this.wears.render(subject)].filter(Boolean),
      this.featureBlock(subject),
      ...(problem ? [el("div", { class: "mmc-cast-bad", text: localizeDiagnostic(problem) })] : []),
      ...(this.note?.subject === subject
        ? [el("div", { class: "mmc-cast-bad", text: localizeDiagnostic(this.note.text) })] : []),
      ...this.footRow(subject),
    ];
  }

  /** Their looks as the ledger reads them: every still in `from`, mod or not. */
  looks(subject) { return looks(subject, this.getAssets()); }

  /** Every family a member can be sent to (`refmod.castFamilies`), the
   *  piece's own first — or none where the host names none, and the card
   *  draws no family tabs at all. */
  modFamilies() { return this.families?.() ?? []; }
  /** The family the shut line and the tiles count for: the piece's. */
  ownFamily() { return this.modFamilies()[0] ?? null; }

  /** What they cost, on their shut line. Amber once every look is a mod. */
  costMark(subject) {
    const mark = costMark(this.looks(subject), this.canvas?.(), () => this.renderSoon(),
                          this.ownFamily()?.space ?? DEFAULT_SPACE);
    if (!mark) return [];
    return [el("span", {
      class: `mmc-cast-line-cost${mark.saved ? " saved" : ""}`,
      title: t("Reference tokens their looks add to every sampling step, ≈ where "
             + "it is a picture and exact where it is a RefMod."),
      text: mark.text,
    })];
  }

  /** The two things a finished member is for, said in words: keeping them in
   *  the library, and putting somebody else in their place. These were a star
   *  and a pair of arrows at 13px in the header, which nobody read. */
  footRow(subject) {
    const acts = [];
    if (this.keep) {
      const kept = this.kept === subject;
      acts.push(el("button", {
        class: `mmc-cast-foot-act${kept ? " on" : ""}`,
        title: kept
          ? t("@{handle} is in the cast library.", { handle: subject.handle })
          : t("Keep @{handle} in the cast library — they come back with their "
            + "pictures, into any piece.", { handle: subject.handle }),
        disabled: subject.handle ? undefined : true,
        onclick: () => this.keepSubject(subject),
      }, [icon("star", 12), el("span", { text: kept ? t("In the library") : t("Keep in library") })]));
    }
    if (this.library) {
      acts.push(el("button", {
        class: `mmc-cast-foot-act${this.swapping === subject ? " on" : ""}`,
        title: t("Recast @{handle} — somebody else out of the library takes their "
               + "place. The clips they stand in stay, and the prompt is "
               + "rewritten to the new name.", { handle: subject.handle }),
        disabled: this.swapping ? true : undefined,
        onclick: () => this.recast(subject),
      }, [icon("swap", 12), el("span", { text: t("Recast from library") })]));
    }
    return acts.length ? [el("div", { class: "mmc-cast-foot" }, acts)] : [];
  }

  /**
   * Take somebody out of the cast, and their pictures with them.
   *
   * Casting somebody *attaches* files — the `+` on their card does it, and so
   * does taking them out of the library — so removing them and leaving the
   * files was a node that grew a picture every time you changed your mind, each
   * one needing its own ✕ on the asset row to find and undo.
   *
   * Only what they alone claimed, and only what the host agrees is loose: a
   * picture two members are built out of stays for the other one. A written
   * tag does not keep a departing member's sole file attached: the sentence
   * keeps that tag, and the host reports the missing connection. Scope and
   * ownership are answered outside this method — see `state.soleClaims` and
   * the host's own `dropAssets`.
   */
  chooseFilesRemoval(handles, label, detach) {
    const selectedFiles = () => {
      const assets = this.getAssets();
      return attachedFilenames(handles.flatMap(handle => {
        const row = assets.find(asset => asset.handle === handle)
          ?? assets.flatMap(asset => asset.panels ?? []).find(panel => panel.handle === handle);
        return row ? [row] : [];
      }));
    };
    const files = selectedFiles();
    return removeReferenceFiles({
      files, label, scope: this.root, isCurrent: () => this.canEdit()
        && JSON.stringify(selectedFiles()) === JSON.stringify(files),
      keepPaths: () => referenceMediaPaths(this.getAssets()),
      detach,
    });
  }

  requestMemberRemoval(subject) {
    return this.chooseFilesRemoval(S.subjectFiles(subject), subject.name || `@${subject.handle}`, () => {
      if (!this.getCast().includes(subject)) return false;
      this.remove(subject);
    });
  }

  requestRoleRemoval(subject, handle, role) {
    return this.chooseFilesRemoval([handle], `@${handle}`, () => {
      if (!this.getCast().includes(subject) || !inRole(subject, role).includes(handle)) return false;
      this.clearRole(subject, handle, role);
      this.save();
    });
  }

  remove(subject) {
    if (!this.getCast().includes(subject)) return;
    closeOwnedPopovers(this.root);
    this.referenceRequests.delete(subject);
    if (this.opened === subject) this.opened = null;
    const loose = S.soleClaims(subject, this.getCast());
    this.setCast(this.getCast().filter((s) => s !== subject));
    if (loose.length) this.dropAssets?.(loose);
    this.save();
  }

  clearCastButton() {
    const button = clearButton({
      compact: true, opensDialog: true,
      written: this.getCast().length > 0,
      what: () => t("Clear the cast and its appearance, motion and voice files. Written prompt tags remain and show missing connections."),
      getOwner: () => this.getCast(),
      getValue: () => ({ cast: this.getCast(), assets: this.getAssets() }),
      run: () => {
        const cast = this.getCast();
        const sources = new Set(cast.flatMap(S.replacesOf));
        const handles = [...new Set(cast.flatMap(S.subjectFiles))].filter((handle) => !sources.has(handle));
        const before = JSON.stringify([cast, this.getAssets()]);
        return this.chooseFilesRemoval(handles, t("Cast"), () => {
          const current = this.getCast();
          if (before !== JSON.stringify([current, this.getAssets()])) return false;
          closeOwnedPopovers(this.root);
          for (const subject of cast) this.referenceRequests.delete(subject);
          this.setCast([]);
          this.opened = null;
          this.kept = null;
          this.note = null;
          if (handles.length) this.dropAssets?.(handles);
          this.save();
        });
      },
    });
    button.classList.add("mmc-cast-clear");
    return button;
  }

  /**
   * Put somebody else in their place: the swap, done in one gesture.
   *
   * The thing this replaces was four: delete the member, which took the clip
   * they stood in with them (it no longer does — see `state.soleClaims`), cut
   * the source video again, cast the newcomer, and hang the clip back on them
   * by hand. Every one of those steps was undoing damage the first one did.
   *
   * What the outgoing member leaves behind is *their place* — the clips they
   * stood in and the sentence about what is being changed in them. That is a
   * fact about the shot, not about the person: the footage is the shot, and who
   * is swapped into it is the decision being changed. So it is handed straight
   * to the newcomer, along with the slot in the cast order, because cast order
   * is subject order and ordinal order and a newcomer appended to the end
   * renumbers everybody after them.
   *
   * And the prose is rewritten, because the prose is where somebody is actually
   * cast — compile reads the citations. A swap that left every sentence writing
   * the departed name would be a piece that refuses to queue until each one is
   * edited by hand, which is the whole cost this is here to remove.
   *
   * A name freed by the departure is taken back: swapping one Anna for another
   * gives the newcomer `ana_2` while `ana` is still standing, and once that name
   * is free, `ana_2` is a name nobody chose. Taking it back also means the
   * sentences never had to move.
   *
   * The library is a window the user is in charge of. They may close it having
   * cast nobody, or three people, or gone off and applied a look instead — so
   * anything but exactly one arrival leaves the piece as the library left it and
   * the swap simply does not happen.
   */
  async recast(subject) {
    if (!this.library || this.swapping || !this.getCast().includes(subject)) return;
    const isCurrent = this.referenceRequest(subject);
    const before = new Set(this.getCast());
    this.swapping = subject;
    this.render();
    try {
      await this.library();
    } finally {
      this.swapping = null;
    }
    const arrived = this.getCast().filter((s) => !before.has(s));
    if (arrived.length !== 1 || !isCurrent()) { this.render(); return; }
    const [newcomer] = arrived;

    const place = S.replacesOf(subject);
    if (place.length) {
      newcomer.replaces = [...place];
      if (subject.replacement_reference_only) newcomer.replacement_reference_only = true;
      else delete newcomer.replacement_reference_only;
    }
    if (place.length || subject.replaces_what !== undefined) {
      newcomer.replaces_what = subject.replaces_what ?? "";
    }
    // The clips they now stand in are narrowed to "edit" for them, over the
    // default only — a take somebody chose is theirs. The rest of their files
    // were narrowed on the way in by `addSubjectToPiece`.
    S.inheritTakes(newcomer, this.getAssets());

    // Their slot in the order, and the outgoing member out of it.
    const list = this.getCast().filter((s) => s !== newcomer);
    list.splice(list.indexOf(subject), 1, newcomer);
    const loose = S.soleClaims(subject, list);
    this.setCast(list);
    if (loose.length) this.dropAssets?.(loose);

    // The name the departure just freed, where the library only added a digit to
    // avoid the member who has now gone.
    const suffixed = new RegExp(`^${subject.handle}_\\d+$`);
    if (subject.handle && suffixed.test(newcomer.handle ?? "")) {
      newcomer.handle = subject.handle;
    }
    if (newcomer.handle !== subject.handle) {
      this.rename?.(subject.handle, newcomer.handle);
    }
    if (this.opened === subject) this.opened = newcomer;
    this.save();
  }

  /** Keep them in the library, as they stand on this node. The host owns the
   *  writing — a shelf does not know where a roster is kept — and what comes
   *  back is either nothing or a sentence about why not. */
  async keepSubject(subject) {
    const problem = this.problem(subject);
    if (problem) {
      this.note = { subject, text: problem };
      this.render();
      return;
    }
    try {
      await this.keep(subject, this.getAssets());
      this.kept = subject;
      this.note = null;
    } catch (error) {
      this.note = { subject, text: t("Could not keep them — {error}",
                                     { error: localizeDiagnostic(error) }) };
    }
    this.render();
  }

  /** Write their mods again, for one family. In place — nothing to attach,
   *  nothing to move — so the shelf only has to say how it is going and then
   *  draw the new cost. */
  async remake(subject, mode, mods, family = null) {
    if (!this.vae || this.encoding) return;
    this.encoding = { subject, mode, count: mods.length, progress: 0, remake: true, family };
    this.modNote = null;
    this.render();
    try {
      await remakeMods(mods, mode, {
        vae: family?.vae ?? this.vae(),
        onProgress: (fraction) => {
          if (this.encoding?.subject !== subject) return;
          this.encoding.progress = fraction;
          this.renderSoon();
        },
      });
      this.touch?.();
    } catch (error) {
      this.modNote = { subject, text: t("Could not re-encode @{handle} — {error}",
                                        { handle: subject.handle, error: localizeDiagnostic(error) }) };
    }
    this.encoding = null;
    this.render();
  }

  /** Encode them for one family — or, handed a list, for each in turn: the
   *  "every family" row, the bar walking through them, the note naming the
   *  first that failed. The host does the work and the attaching; the panel
   *  says how it is going, and afterwards what it became. */
  async keepAsMod(subject, mode, family = null) {
    if (!this.mod || this.encoding) return;
    const families = Array.isArray(family) ? family : [family];
    const count = families.reduce((sum, one) =>
      sum + keepCount(subject, this.getAssets(), mode, one), 0);
    if (!count) return;
    this.encoding = { subject, mode, count, progress: 0, family: families.length > 1 ? null : family };
    this.modNote = null;
    this.render();
    try {
      for (const [index, one] of families.entries()) {
        if (!keepCount(subject, this.getAssets(), mode, one)) continue;
        await this.mod(subject, this.getAssets(), mode, (fraction) => {
          if (this.encoding?.subject !== subject) return;
          this.encoding.progress = (index + fraction) / families.length;
          this.renderSoon();
        }, one);
      }
    } catch (error) {
      this.modNote = { subject, text: t("Could not save @{handle} — {error}",
                                        { handle: subject.handle, error: localizeDiagnostic(error) }) };
    }
    this.encoding = null;
    this.render();
  }

  /** All visual sources, resolved afresh so previews never keep replaced files.
   *  Voice-only sources are not visual references, even if backed by a video. */
  visualReferences(subject) {
    const assets = this.getAssets();
    const handles = new Set([...(subject.from ?? []), ...S.motionOf(subject), ...S.replacesOf(subject)]);
    return [...handles].map((handle) => assets.find((asset) => asset.handle === handle))
      .filter(isVisualReference);
  }

  /** The first available appearance source is the representative, in the same
   *  order as the definition. Motion/voice/target donors cannot become it. */
  primaryReference(subject) {
    const assets = this.getAssets();
    return (subject.from ?? [])
      .map((handle) => assets.find((asset) => asset.handle === handle)).find(isVisualReference);
  }

  /** The same live max/match control as the reference shelf, limited to this
   *  representative. Encoded renditions keep their own mod semantics. */
  primarySizeButton(subject) {
    const primary = this.primaryReference(subject);
    const space = this.ownFamily()?.space ?? DEFAULT_SPACE;
    if (!primary || !S.sizeable(primary) || modIn(primary, space)) return null;
    return el("button", {
      type: "button", class: "mmc-cast-primary-size",
      text: t(S.refSize(primary)), "aria-pressed": String(S.refSize(primary) === "max"),
      title: primary.kind === "video"
        ? t("match: scale to the generation's pixel area. max: core's 768 reference canvas — "
          + "more detail, and much the slower of the two. A video's reference tokens are its "
          + "whole grid once per latent frame, so at full length one clip is about as long as "
          + "the target video itself, and all of it rides through every sampling step.")
        : t("match: scale to the generation's pixel area. max: 2048 short edge — better identity, "
          + "several times slower, because reference tokens ride through every sampling step."),
      onclick: (event) => {
        event.stopPropagation();
        // A detached card must not change a former representative after a
        // picker or another surface has already replaced the live asset.
        const current = this.primaryReference(subject);
        if (!this.getCast().includes(subject) || current !== primary
          || !S.sizeable(current) || modIn(current, this.ownFamily()?.space ?? DEFAULT_SPACE)) return;
        current.ref_size = S.refSize(current) === "max" ? "match" : "max";
        event.currentTarget.textContent = t(S.refSize(current));
        event.currentTarget.setAttribute("aria-pressed", String(S.refSize(current) === "max"));
        this.save();
      },
    });
  }

  /** The first appearance reference, still or clip. Its single click retains
   *  the settings/detach menu that used to live on the duplicate lower tile. */
  face(subject) {
    const face = this.primaryReference(subject);
    const sources = this.visualReferences(subject);
    const off = face && S.muted(face);
    const note = face ? S.subjectNotes(subject)[face.handle] ?? "" : "";
    const wake = face ? S.subjectTriggers(subject)[face.handle] ?? "" : "";
    const thumb = face?.filename
      ? el("span", { class: `mmc-cast-face${off ? " off" : ""}` }, [
        el("img", {
          class: "mmc-cast-face-image", alt: "",
          src: viewUrl(face.filename, { preview: true, crop: S.thumbCrop(face) }),
        }),
        ...sizeMark(face, this.ownFamily()?.space ?? DEFAULT_SPACE),
        ...(off ? [el("span", { class: "mmc-cast-badge mmc-cast-muted", title: t("muted") }, [icon("mute", 11)])] : []),
        ...(note || wake ? [el("span", { class: `mmc-cast-noted${wake ? " wake" : ""}` })] : []),
      ])
      : el("span", { class: "mmc-cast-face mmc-cast-face-blank" },
          [icon(BLANK_FACE[subject.takes ?? "person"] ?? "face", 22)]);
    if (sources.length) {
      previewable(thumb, {
        title: face ? (off ? t("{name} — muted, and kept as it was set up.\n", { name: `@${face.handle}` }) : "")
          + (note ? `@${face.handle} — ${note}\n` : "")
          + (wake ? t("Wakes on {words}\n", { words: wake }) : "")
          + t("@{handle} — {what}. Click to say what it shows of them, change what it "
          + "lends them, or take it off.", { handle: face.handle, what: t(ROLE.from.lead).toLowerCase() })
          + "\n" + t("{path} — double-click to view", { path: face.filename })
          : t("{path} — double-click to view", { path: `@${subject.handle}` }),
        open: () => this.viewFace(subject, face, thumb),
        click: face ? () => {
          const current = this.primaryReference(subject);
          if (current === face && thumb.isConnected && this.getCast().includes(subject)) {
            this.pickRole(thumb, subject, current.handle, "from");
          }
        } : null,
      });
    }
    return thumb;
  }

  /** Same read-only viewer as segment references, including mixed stills/clips. */
  viewFace(subject, asset, returnFocus = null) {
    const sources = this.visualReferences(subject);
    if (!sources.length) return;
    return openReferencePreview(sources, {
      initial: Math.max(0, sources.findIndex((one) => one.handle === asset?.handle)),
      caption: `@${subject.handle || t("unnamed")}`, returnFocus,
    });
  }

  nameField(subject) {
    // What they were called when the field was opened. A name selected and
    // typed over passes through "" on the way, and a member left with no name
    // is one the @ menu cannot list and the queue refuses — invisible on every
    // surface but this one. Leaving the field empty puts the old name back.
    const was = subject.handle;
    const field = el("input", {
      class: "mmc-cast-name",
      value: subject.handle ?? "",
      spellcheck: "false",
      placeholder: t("name"),
      title: t("The name you write in the prompt. Letters, digits and underscores — "
             + "no hyphen, which is what tells a name from a file's handle."),
      oninput: (event) => {
        subject.handle = event.target.value.trim();
        this.touch?.();
        this.onNameChange?.(subject);
      },
      // Redrawn on blur rather than on every keystroke: the field holds the
      // caret, and rebuilding the card mid-word would take it away.
      onblur: () => {
        if (!subject.handle && was) {
          subject.handle = was;
          this.touch?.();
          this.onNameChange?.(subject);
        }
        this.renderSoon();
      },
    });
    field.addEventListener("pointerdown", (event) => event.stopPropagation());
    return field;
  }

  descriptionField(subject) {
    const bare = !S.subjectFiles(subject).length && !S.replacesOf(subject).length;
    const field = this.castText(subject, subject.description, text => { subject.description = text; }, {
      className: "mmc-cast-desc",
      // Two placeholders, because the field is doing two different jobs. With
      // pictures behind them it fills in what a picture cannot say; with nothing
      // behind them it *is* the definition, and the box has to ask for enough.
      placeholder: bare
        ? t("describe them — this is all the model will know")
        : t("Who or what this reference represents"),
      title: bare
        ? t("Nothing else is behind them, so this is their whole definition. Written "
          + "into the prompt as what @{handle} is.", { handle: subject.handle })
        : t("Describe the identity, source or visible features shown by the reference. "
          + "This defines the subject; put requests to keep or change features in Reference usage rules."),
    });
    return el("div", { class: "mmc-cast-description" }, [
      this.referenceFieldLabel("description", field, subject),
      referencePromptRow(field),
      this.referenceFieldDestination("description"),
    ]);
  }

  usageRulesField(subject) {
    const field = this.castText(subject, subject.usage_rules, text => { subject.usage_rules = text; }, {
      className: "mmc-cast-desc mmc-cast-usage",
      placeholder: t("What to keep, change or transfer from this reference"),
      title: t("State what the generated result should keep, change or borrow. Written into retention_analysis."),
    });
    return el("div", { class: "mmc-cast-description mmc-cast-usage-row" }, [
      this.referenceFieldLabel("usage_rules", field, subject), referencePromptRow(field),
      this.referenceFieldDestination("usage_rules"),
    ]);
  }

  castText(subject, value, write, { title, onBlur = () => this.renderSoon(), ...options }) {
    const available = () => this.canEdit() && this.getCast().includes(subject);
    const field = personalPromptField(value ?? "", text => {
      if (available()) { write(text); this.touch?.(); }
    }, { rows: 1, disabled: !available(), ariaLabel: options.placeholder, ...options });
    field.title = title;
    field.addEventListener("blur", event => {
      if (event.relatedTarget === field.libraryButton || field.libraryButton.getAttribute("aria-expanded") === "true") return;
      if (available()) onBlur();
    });
    return field;
  }

  referenceFieldLabel(key, field, subject) {
    const help = REFERENCE_FIELD_HELP[key];
    field.setAttribute("aria-label", t(help.title));
    return el("div", { class: "mmc-cast-description-label" }, [
      el("button", {
        class: "mmc-cast-preset-label", type: "button", text: t(help.title), "data-field": key,
        "aria-label": t("{field} presets", { field: t(help.title) }),
        onclick: (event) => {
          event.stopPropagation();
          this.openFieldPresets(subject, key, event.currentTarget);
        },
      }),
      el("button", {
        class: "mmc-cast-help", type: "button", text: "?", "data-field": key,
        "aria-label": t("About {field}", { field: t(help.title) }),
        onclick: (event) => {
          event.stopPropagation();
          this.openReferenceHelp(key, event.currentTarget);
        },
      }),
      el("span", { class: "mmc-cast-field-colon", text: ":", "aria-hidden": true }),
    ]);
  }

  referenceFieldDestination(key) {
    const hints = {
      description: "Who or what this is → subject_definitions",
      usage_rules: "What to keep, change or borrow → retention_analysis",
      replaces_what: "Who or what to replace in the source → retention_analysis",
      replaces: "Locates the source target; the new identity comes from the supporting references.",
    };
    return el("span", { class: "mmc-cast-field-destination", text: t(hints[key]) });
  }

  openFieldPresets(subject, key, anchor) {
    openCastPresets({
      field: key, title: t(REFERENCE_FIELD_HELP[key].title), returnFocus: anchor,
      restoreFocus: () => this.root.querySelector(`.mmc-cast-preset-label[data-field="${key}"]`)?.focus(),
      getValue: () => key === "replaces" ? S.replacesOf(subject).map((handle) => `@${handle}`).join(", ") : subject[key] ?? "",
      onApply: (preset, force = false) => this.applyFieldPreset(subject, key, preset, force),
      onAction: (action) => this.referencePresetAction(subject, action),
    });
  }

  applyFieldPreset(subject, key, preset, force) {
    if (!this.getCast().includes(subject) || preset.field !== key || !preset.text || key === "replaces") {
      return { ok: false, blocked: true, message: t("This cast member is no longer available.") };
    }
    if (preset.safety === "remove") {
      return { ok: false, blocked: true, message: t("Removal belongs in the segment's editing instructions, not this cast replacement. Check automatic replacement and preservation rules before using it.") };
    }
    const value = subject[key] ?? "";
    const folded = (text) => String(text).normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
    const current = folded(unwrapTechniques(value));
    if (current.includes(folded(preset.text).trim())) {
      return { ok: false, blocked: true, message: t("This phrase is already in the field.") };
    }
    const previous = BUILTIN_CAST_PRESETS.filter((item) => item.field === key && item.text && current.includes(folded(item.text)));
    const conflict = previous.some((item) => key === "replaces_what" ||
      (preset.rule && item.rule?.group === preset.rule.group && item.rule.value !== preset.rule.value));
    const fullPreservation = key === "usage_rules" && S.subjectMarker(subject) === "fully_preserved"
      && ((preset.rule?.group === "wardrobe" && preset.rule.value !== "reference") || preset.rule?.group === "transfer");
    if (!force && (conflict || fullPreservation)) {
      return { ok: false, message: t("This may conflict with an existing target or preservation rule. Review the English text before appending; nothing will be removed automatically.") };
    }
    subject[key] = appendCastPreset(value, preset.text);
    this.touch?.();
    this.save();
    return { ok: true };
  }

  openReferenceHelp(key, returnFocus) {
    return openReferenceFieldHelp(REFERENCE_FIELD_HELP[key], returnFocus,
      () => this.root.querySelector(`.mmc-cast-help[data-field="${key}"]`)?.focus());
  }

  // ---- feature by feature -----------------------------------------------------
  //
  // The guide writes a subject as a named list of features and then names the
  // same features again in `retention_analysis` — section 6's worked example is
  // four subjects in a row built that way. So this is not a form we invented for
  // the shelf: it is the shape of the thing being edited, and the two sections
  // are two views of this list.
  //
  // What it replaces is a menu with four words in it whose prose never moved.
  // Picking "partly kept" wrote `partially_preserved` over a sentence that said
  // everything was retained, so the one question a person actually has — what if
  // the clothing should be different — had no answer anywhere in the node. Here
  // it is a row with an arrow in it.

  /** The features, one row each. Their marker is beside the type above. */
  featureBlock(subject) {
    const features = subject.features ?? [];
    const fromFiles = !!S.subjectFiles(subject).length;
    return el("div", { class: "mmc-cast-features" }, [
      el("div", { class: "mmc-cast-features-head" }, [
        el("span", {
          class: "mmc-cast-features-title",
          text: fromFiles ? t("What the reference shows") : t("What they look like"),
        }),
        el("button", {
          class: "mmc-cast-feature-add",
          title: t("One thing about them — their hair, what they are wearing, the "
                 + "sign above the door. Named here, named again in the retention "
                 + "line, and each one can be changed on its own."),
          text: t("+ add a feature"),
          onclick: () => this.addFeature(subject),
        }),
      ]),
      ...features.map((feature, index) => this.featureRow(subject, feature, index)),
    ]);
  }

  /** The existing preservation override, beside the identity's type. */
  markerButton(subject) {
    const marker = S.subjectMarker(subject);
    const overridden = S.SUBJECT_MARKERS.includes(subject.relationship);
    // The value itself, in the same monospace the compiled prompt sets its
    // wire keys in: across both surfaces that face means "this is what the
    // model is handed". Derived from the features unless somebody overrode
    // it, and it is a button because the override is the only way to reach
    // `weak_reference`, which no rule can infer.
    return el("button", {
      class: `mmc-cast-marker${overridden ? " forced" : ""}`,
      title: overridden
        ? t("Set by hand. Click to go back to deciding it from the features above.")
        : t("The reference guide's own relationship marker, worked out from the "
          + "features above and written into the retention line. Click to set it "
          + "by hand instead."),
      onclick: (event) => this.pickMarker(event.currentTarget, subject),
    }, [
      el("span", { class: "mmc-cast-marker-value", text: marker }),
      el("span", { class: "mmc-cast-marker-say", text: t(MARKER_LABEL[marker]) }),
      ...(overridden ? [el("span", { class: "mmc-cast-marker-forced", text: t("set by hand") })] : []),
    ]);
  }

  /**
   * One feature: what the reference shows, and what the target video gives them
   * instead of it.
   *
   * Kept is the quiet state and has no control in it at all — a word you can
   * click, and nothing else. A changed feature is the only row on the card with
   * an arrow in it, so the eye lands on the ones that move without anything
   * being highlighted, boxed or coloured to make it.
   */
  featureRow(subject, feature, index) {
    const changing = feature.instead || this.changing?.has(feature);
    const field = (key, placeholder, title) => {
      const box = this.castText(subject, feature[key], text => { feature[key] = text; }, {
        className: `mmc-cast-feature-${key}`, singleLine: true, placeholder: t(placeholder), title: t(title),
        // An empty `is` is a row nobody filled in — dropped on the way out, the
        // same as `subjects._parse_features` drops it on the way in. An empty
        // `instead` is a change somebody thought better of, so the row goes back
        // to being kept rather than disappearing.
        onBlur: () => {
          // An emptied box is a row nobody filled in — except on a seeded one,
          // where the attribute's own name is still what it says. Clearing the
          // words on "hair" leaves "hair"; dropping it is the ✕.
          if (key === "is" && !feature.attr && !String(feature.is ?? "").trim()) {
            return this.dropFeature(subject, feature);
          }
          if (key === "instead" && !String(feature.instead ?? "").trim()) {
            this.changing?.delete(feature);
          }
          // `renderSoon`, not `save`: the words are already on the blob — that is
          // what `touch` on every keystroke is for — and this is the same bargain
          // the description field beside it makes. See `renderSoon`.
          this.renderSoon();
        },
      });
      return referencePromptRow(box);
    };
    return el("div", { class: `mmc-cast-feature${changing ? " changed" : ""}`
                              + (feature.attr ? " attr" : "") }, [
      ...(feature.attr ? [el("span", {
        class: "mmc-cast-feature-attr",
        text: t(feature.attr),
        title: t("What a {takes} reference carries. Retained as it is unless you "
               + "describe it, change it, or drop it with the ✕.",
                { takes: t(subject.takes ?? "person") }),
      })] : []),
      field("is", feature.attr ? "describe it" : "one thing about them",
            feature.attr
              ? "Optional. Their own words for it — “long dark hair” rather than "
                + "“hair” — written into the definition and the retention line."
              : "Written into their definition, and named "
                + "again in the retention line as something that is retained."),
      ...(changing ? [
        el("span", { class: "mmc-cast-feature-arrow", text: "→" }),
        field("instead", "what it is instead", "What the target video gives them in "
              + "place of it. This is what makes the marker partially_preserved."),
      ] : [
        el("button", {
          class: "mmc-cast-feature-kept",
          title: t("Carried over as the reference has it. Click to change it instead."),
          text: t("kept"),
          onclick: (event) => {
            this.changing ??= new Set();
            this.changing.add(feature);
            this.render();
            // The row has just grown a box; the press was the intent to type in it.
            event.currentTarget.closest(".mmc-cast-feature")
              ?.querySelector(".mmc-cast-feature-instead")?.focus();
          },
        }),
      ]),
      el("button", {
        class: "mmc-asset-x mmc-cast-feature-x", text: "✕",
        title: t("Drop this feature"),
        onclick: () => this.dropFeature(subject, feature),
      }),
    ]);
  }

  addFeature(subject) {
    subject.features = [...(subject.features ?? []), { is: "", instead: "" }];
    this.save();
    // Focused after the render the save triggers, because the box does not exist
    // until then. Pressing "add a feature" and then having to click the row it
    // made is the whole of what makes a list like this tiring to fill in.
    requestAnimationFrame(() => {
      const rows = this.root?.querySelectorAll?.(".mmc-cast-feature-is") ?? [];
      rows[rows.length - 1]?.focus?.();
    });
  }

  /**
   * Swap the seeded rows for the ones the new `takes` is made of.
   *
   * A face is not something a place has, so the old baseline goes. What does not
   * go is anything somebody typed: a described or changed row keeps its words
   * and simply stops being an attribute, which is the difference between
   * changing your mind about what they are and losing the sentence you wrote.
   * Untouched rows are the baseline itself and are replaced by the new one.
   */
  reseed(subject, takes) {
    const kept = S.subjectFeatures(subject)
      .filter((feature) => feature.is || feature.instead)
      .map(({ attr, ...rest }) => rest);
    subject.features = [...S.seedFeatures(takes), ...kept];
    subject.seeded = true;
  }

  dropFeature(subject, feature) {
    this.changing?.delete(feature);
    subject.features = (subject.features ?? []).filter((other) => other !== feature);
    if (!subject.features.length) delete subject.features;
    this.save();
  }

  // ---- the place they take ----------------------------------------------------

  /**
   * "Takes the place of ⟨who⟩ in ⟨clip⟩" — offered, not hidden.
   *
   * This is the one relationship the model cannot infer and the one people most
   * want: @vera should replace the bench in @vid-1. Writing that sentence in the
   * prompt does nothing structural — it lands in `detailed_description` and the
   * retention line still says @vera is preserved whole and the clip is preserved
   * whole, with nothing saying the two have anything to do with each other. What
   * says it is the pair of retention lines the compiler writes — @vera appearing
   * in the occupant's place, the clip `partially_preserved` around the swap —
   * and reaching it used to mean finding a menu item called "their place"
   * behind a thumbnail.
   *
   * So the row is on the card whenever the piece holds a clip that could be
   * edited or continued. Empty and silent where nobody takes anyone's place,
   * which is most cards — an offer, not a warning.
   */
  // ---- what they wear --------------------------------------------------------
  //
  // A LoRA hung on a person (discussion #82) is one family's weights, so it
  // is filed under the family it was hung for (`state.wearOn`) and drawn on
  // that family's tab of the wears panel. The entries are the stack's own
  // shape and the LoRA manager edits them in place, the way it edits the
  // piece's — one editor for strength, checkpoint and words, wherever a LoRA
  // is. The chip's menu holds the two things worth changing without leaving
  // the card: the words, and the weight.

  /** The one mark a shut line makes about this: they wear something, on any
   *  family. */
  wearsMark(subject) {
    const worn = S.allSubjectLoras(subject);
    if (!worn.length) return [];
    return [el("span", {
      class: "mmc-cast-line-wears",
      title: worn.map((entry) => `${loraBase(entry)} ${Number(entry.strength ?? 1).toFixed(2)}`).join("\n"),
    }, [icon("effect", 11), ...(worn.length > 1 ? [el("span", { text: String(worn.length) })] : [])])];
  }

  /** Hang one on them for `family`: the manager, opened on their row for it
   *  — and on `reveal`, where there is an entry to open on. It writes
   *  straight through to the row, so the card only has to redraw. */
  async addLora(subject, family, reveal = null) {
    const row = S.wearOn(subject, family.id);
    await openLoras({
      state: row,
      family: family.id,
      // A member with pictures behind them puts a shot on the reference
      // checkpoint; one made of words alone can land on either. A family
      // that routes between none has nothing to claim.
      targets: S.subjectFiles(subject).length && S.routing(family.id)
        ? [S.routesOf(family.id).reference] : [...S.checkpointsOf(family.id)],
      scope: "piece",
      reveal,
      // Only touched while the window is up: the manager pushes onto the
      // array it was handed, so the key stays until it shuts.
      onChange: () => this.touch?.(),
    });
    S.tidyWears(subject);
    this.save();
  }

  /** The chip's menu — shared with the library's sheet, see `openLoraMenu`. */
  pickLora(anchor, subject, family, entry) {
    openLoraMenu(anchor, {
      handle: subject.handle, entry, family: family.id,
      touch: () => this.touch?.(),
      done: () => this.save(),
      settle: () => this.renderSoon(),
      onManage: () => this.addLora(subject, family, entry.name),
      onRemove: () => {
        const row = S.wearOn(subject, family.id);
        row.loras = row.loras.filter((worn) => worn.name !== entry.name);
        S.tidyWears(subject);
        this.save();
      },
    });
  }

  placeRow(subject) {
    const held = S.replacesOf(subject);
    const clips = this.getAssets().filter((asset) => ROLE.replaces.fits(asset));
    if (!held.length && !clips.length && !this.addAsset) return [];

    const field = this.castText(subject, subject.replaces_what, text => { subject.replaces_what = text; }, {
      className: "mmc-cast-desc mmc-cast-replaces", singleLine: true,
      placeholder: t("who or what they replace — the person at the counter"),
      title: t("Written into the retention line, so the model knows who is going."),
    });

    const choose = el("button", {
      class: "mmc-cast-place-clip",
      title: t("Choose a video or image that identifies the replacement target."),
      text: held.length ? held.map((handle) => `@${handle}`).join(", ") : t("Choose reference"),
      onclick: (event) => this.pickPlace(event.currentTarget, subject, clips),
    });
    return [el("div", { class: `mmc-cast-field-group mmc-cast-replacement-group${held.length ? " on" : ""}` }, [
      el("div", { class: "mmc-cast-description mmc-cast-place" }, [
        this.referenceFieldLabel("replaces_what", field, subject),
        referencePromptRow(field),
        this.referenceFieldDestination("replaces_what"),
      ]),
      el("div", { class: "mmc-cast-place-controls" }, [
        this.referenceFieldLabel("replaces", choose, subject), choose,
        this.referenceFieldDestination("replaces"),
      ]),
      el("div", { class: "mmc-cast-replacement-thumbs" }, held.map((handle) =>
        this.refTile(subject, handle, "replaces", this.getAssets()))),
    ])];
  }

  /** Which clips they stand in for somebody in. Several, because the same role
   *  in a medium shot and a close-up is one vacancy filmed twice. */
  pickPlace(anchor, subject, clips) {
    const held = new Set(S.replacesOf(subject));
    openMenu(anchor, {
      title: t("Where @{handle} takes somebody's place", { handle: subject.handle }),
      sections: [{
        rows: clips.map((asset) => ({
          preview: (pop, pick) => previewable(assetThumb(asset, "mmc-cast-menu-thumb"), {
            title: t("{path} — double-click to view", { path: asset.filename }),
            click: pick,
            open: (returnFocus) => this.viewRolePreview(asset, pop, returnFocus),
          }),
          label: `@${asset.handle}`,
          note: asset.filename,
          path: true,
          checked: held.has(asset.handle),
          actions: this.addReplacementAsset ? (close) => [el("button", {
            class: "mmc-btn mmc-cast-mark", text: t(asset.kind === "video" ? "Capture and mark frame" : "Mark target on image"),
            onclick: () => { close(); this.markReplacement(subject, asset); },
          })] : null,
          onPick: () => {
            if (held.has(asset.handle)) return this.requestRoleRemoval(subject, asset.handle, "replaces");
            else {
              subject.replacement_reference_only = true;
              this.addRole(subject, asset.handle, "replaces");
            }
            this.save();
          },
        })),
      }, ...(this.addAsset ? [{ rows: [{
        label: t("Attach replacement reference…"),
        note: t("Use an image or video to identify the target; the original edit video stays unchanged."),
        onPick: () => this.referenceActionGuard(subject, () => this.attachReplacement(subject)),
      }] }] : [])],
    });
  }

  async referenceActionGuard(subject, run) {
    try { await run(); }
    catch (error) {
      if (!this.getCast().includes(subject)) return;
      this.note = { subject, text: String(error?.message || t("Could not open the reference action.")) };
      this.renderSoon();
    }
  }

  async attachReplacement(subject) {
    return this.attachReference(subject, { replacement: true });
  }

  async attachReference(subject, { replacement = false, voiceOnly = false, voicePick = null, isAllowed = () => true } = {}) {
    if (!this.addAsset) throw new Error(t("Reference import is unavailable in this view."));
    if (this.canEdit() === false || !isAllowed()) return;
    const referenceCurrent = this.referenceRequest(subject);
    const isCurrent = () => referenceCurrent() && this.canEdit() !== false && isAllowed();
    if (!isCurrent()) return;
    let bound = false;
    // Hosts bind before their first commit; later video probes may outlive this view.
    const onAttach = (picked) => {
      if (!isCurrent()) return false;
      const assets = Array.isArray(picked) ? picked : picked ? [picked] : [];
      if (!assets.length) return false;
      if (voiceOnly) return bound = this.addVoiceReferences(subject, assets, { commit: false });
      validateCastReferenceSelection(subject, assets, { replacement });
      for (const asset of assets) {
        if (replacement && !ROLE.replaces.fits(asset)) continue;
        if (replacement) subject.replacement_reference_only = true;
        const key = replacement ? "replaces" : referenceRole(asset);
        this.addRole(subject, asset.handle, key);
        S.inheritTake(subject, key, asset);
      }
      return bound = true;
    };
    const picked = await this.addAsset(subject, { replacement, voiceOnly, voicePick, isCurrent, onAttach });
    if (!bound && onAttach(picked)) this.save();
  }

  referencePresetAction(subject, action) {
    return this.referenceActionGuard(subject, async () => {
      if (!this.getCast().includes(subject)) return;
      const anchor = this.root.querySelector(".mmc-cast-place-clip")
        ?? this.root.querySelector('.mmc-cast-preset-label[data-field="replaces"]');
      if (!anchor) return;
      const assets = this.getAssets().filter(ROLE.replaces.fits);
      const held = new Set(S.replacesOf(subject));
      if (action === "choose") { this.pickPlace(anchor, subject, assets); return; }
      if (action === "attach") { await this.attachReplacement(subject); return; }
      if (action === "preview") {
        const references = assets.filter(asset => held.has(asset.handle));
        if (!references.length) throw new Error(t("Choose a replacement reference first."));
        openReferencePreview(references, { returnFocus: anchor });
        return;
      }
      if (!["mark-video", "mark-image", "remark"].includes(action)) return;
      if (!this.addReplacementAsset) throw new Error(t("Reference marking is unavailable in this view."));
      const candidates = assets.filter(asset => action === "remark" ? held.has(asset.handle)
        : asset.kind === (action === "mark-video" ? "video" : "image"));
      const sections = [{ rows: candidates.map(asset => ({
        label: `@${asset.handle}`, note: asset.filename, path: true,
        preview: (pop, pick) => previewable(assetThumb(asset, "mmc-cast-menu-thumb"), {
          title: t("{path} — double-click to view", { path: asset.filename }), click: pick,
          open: returnFocus => this.viewRolePreview(asset, pop, returnFocus),
        }),
        onPick: () => this.referenceActionGuard(subject, () => this.markReplacement(subject, asset)),
      })) }];
      if (action !== "remark" && this.addAsset) sections.push({ rows: [{
        label: t("Import reference file"),
        onPick: () => this.referenceActionGuard(subject, async () => {
          const isCurrent = this.referenceRequest(subject);
          if (!isCurrent()) return;
          const picked = await this.addAsset(subject, { replacement: true, isCurrent });
          if (!isCurrent()) return;
          const kind = action === "mark-video" ? "video" : "image";
          const candidate = (Array.isArray(picked) ? picked : picked ? [picked] : []).find(asset => asset.kind === kind && ROLE.replaces.fits(asset));
          if (!candidate) return;
          await this.markReplacement(subject, candidate);
        }),
      }] });
      if (!candidates.length && (action === "remark" || !this.addAsset)) {
        throw new Error(t("No matching replacement reference is available."));
      }
      openMenu(anchor, { title: t(action === "mark-video" ? "Capture and mark frame" : "Mark target on image"), sections });
    });
  }

  async markReplacement(subject, asset) {
    const isCurrent = this.referenceRequest(subject);
    const file = asset.filename;
    const sourceCurrent = () => isCurrent()
      && this.getAssets().some((current) => current === asset && current.filename === file);
    if (!sourceCurrent()) return;
    closeOwnedPopovers(this.root);
    const saved = await openReplacementAnnotation(asset);
    if (!saved || !sourceCurrent()) return;
    const added = await this.addReplacementAsset(saved, { isCurrent: sourceCurrent });
    if (!added || !sourceCurrent()) return;
    subject.replacement_reference_only = true;
    this.addRole(subject, added.handle, "replaces");
    this.save();
  }

  /** Where they walk on. A button rather than a readout when they walk on
   *  nowhere: the commonest way to lose an afternoon with this feature is to
   *  cast somebody and never write their name, so the thing that says so is also
   *  the thing that fixes it. */
  whereButton(subject, where) {
    if (where.cited || where.text || !this.cite) {
      return el("span", { class: "mmc-cast-where", text: where.text });
    }
    return el("button", {
      class: "mmc-cast-where mmc-cast-where-idle",
      text: t("not in the prompt yet"),
      title: t("Nothing cites @{handle}, so they are in no shot. Click to write their "
             + "name into the prompt.", { handle: subject.handle }),
      disabled: subject.handle ? undefined : true,
      onclick: () => { this.cite(subject); this.render(); },
    });
  }

  // ---- the references --------------------------------------------------------

  /** Supplementary looks and motion. Voice has its own compact reference row.
   *  The first appearance lives in
   *  the representative above, with its full menu. A handle in another role is
   *  still shown because it lends a different thing. Replacement has its own row. */
  refStrip(subject) {
    const assets = this.getAssets();
    const primary = this.primaryReference(subject);
    const tiles = [];
    for (const role of ROLES.filter((row) => !["replaces", "voice"].includes(row.key))) {
      for (const handle of inRole(subject, role.key)) {
        if (role.key === "from" && handle === primary?.handle) continue;
        tiles.push(this.refTile(subject, handle, role.key, assets));
      }
    }
    return el("div", { class: "mmc-cast-refs" }, [
      ...tiles,
      el("button", {
        class: "mmc-cast-add",
        title: t("Hang a file on @{handle} — a picture they look like, a clip they "
               + "move like, a sound that is their voice, or a clip they take "
               + "somebody's place in.", { handle: subject.handle }),
        onclick: (event) => this.pickReference(event.currentTarget, subject),
      }, [el("span", { text: "+" })]),
      ...(tiles.length || primary || subject.voice ? [] : [el("span", {
        class: "mmc-cast-refs-none",
        text: t("no files — described in words alone"),
      })]),
    ]);
  }

  voiceReferenceRow(subject) {
    const voices = S.voiceOf(subject);
    const asset = this.getAssets().find((row) => row.handle === voices[0]);
    const valid = isCastVoiceReference(asset);
    return el("div", { class: "mmc-cast-voice-row" }, [
      el("button", {
        type: "button", class: `mmc-cast-voice-pill${subject.voice ? " has-reference" : ""}`,
        onclick: (event) => this.openVoiceReference(subject, event.currentTarget),
      }, [icon("audio", 14), el("span", { text: t("Voice reference") })]),
      el("span", {
        class: "mmc-cast-voice-summary", title: valid ? asset.filename : "",
        text: voices.length > 1 ? t("{count} voice references", { count: voices.length })
          : valid ? asset.filename.split(/[\\/]/).at(-1)
          : subject.voice ? t("Voice reference unavailable") : t("No voice reference"),
      }),
    ]);
  }

  forgetVoiceExclusions(subject, assets) {
    if (!subject.voice_hidden?.length) return;
    const keys = new Set(assets.map(castVoiceAssetKey));
    const remaining = subject.voice_hidden.filter(key => !keys.has(key));
    if (remaining.length) subject.voice_hidden = remaining;
    else delete subject.voice_hidden;
  }

  requestVoiceRemoval(subject, asset, isAllowed, signal) {
    const { filename, handle } = asset;
    const key = castVoiceAssetKey(asset);
    const findAsset = () => key ? this.getAssets().find(row => castVoiceAssetKey(row) === key) : null;
    const hasVoice = () => Boolean(handle && S.voiceOf(subject).includes(handle));
    const hasCandidate = () => Boolean(filename && subject.voice_candidates?.some(row => row.filename === filename));
    const wasAttached = Boolean(findAsset()), wasVoice = hasVoice(), wasCandidate = hasCandidate();
    const isCurrent = () => isAllowed() && this.canEdit() && this.getCast().includes(subject)
      && (wasAttached || wasVoice || wasCandidate) && Boolean(findAsset()) === wasAttached
      && hasVoice() === wasVoice && hasCandidate() === wasCandidate;
    return removeReferenceFiles({
      files: filename ? [filename] : [],
      label: `@${subject.handle} · ${filename?.split(/[\\/]/).at(-1) || `@${handle}`}`,
      scope: this.root, signal, isCurrent,
      detail: t("Remove this voice reference from the current cast member. Other cast references are kept."),
      keepPaths: () => referenceMediaPaths(this.getAssets(), this.getCast()),
      detach: () => {
        if (!isCurrent()) return false;
        if (wasVoice) this.clearRole(subject, handle, "voice");
        if (wasCandidate) {
          const remaining = subject.voice_candidates.filter(row => row.filename !== filename);
          if (remaining.length) subject.voice_candidates = remaining;
          else delete subject.voice_candidates;
        }
        // Shared and explicitly registered assets remain in the project pool.
        // Hide only this member's row while its exact handle/file still exists.
        if (findAsset()) subject.voice_hidden = [...new Set([...(subject.voice_hidden ?? []), key])];
        this.save();
        return true;
      },
    });
  }

  setVoiceReference(subject, asset) {
    if (this.canEdit() === false || !this.getCast().includes(subject)
        || !this.getAssets().includes(asset) || !isCastVoiceReference(asset)) return false;
    const old = S.voiceOf(subject);
    this.referenceRequests.delete(subject);
    this.forgetVoiceExclusions(subject, [asset]);
    subject.voice = asset.handle;
    S.inheritTake(subject, "voice", asset);
    // Bind first; releasing the old claim cannot remove the new voice. The
    // host preserves explicit project files and other cast members' claims.
    for (const handle of old) if (handle !== asset.handle) this.clearRole(subject, handle, "voice");
    subject.voice = asset.handle;
    this.save();
    return true;
  }

  addVoiceReferences(subject, assets, { commit = true } = {}) {
    if (this.canEdit() === false || !this.getCast().includes(subject)) return false;
    const usable = assets.filter((asset) => this.getAssets().includes(asset) && isCastVoiceReference(asset));
    if (!usable.length) return false;
    const held = new Set([...S.voiceOf(subject), ...usable.map((asset) => asset.handle)]);
    if (held.size > S.CAST_VOICE_LIMIT) throw new Error(t(
      "Up to {max} voice references can be registered for one cast member.", { max: S.CAST_VOICE_LIMIT }));
    for (const asset of usable) {
      this.addRole(subject, asset.handle, "voice");
      S.inheritTake(subject, "voice", asset);
    }
    subject.voice = S.voiceValue(S.voiceOf(subject));
    if (commit) this.save();
    return true;
  }

  openVoiceReference(subject, anchor) {
    if (this.destroyed || !this.getCast().includes(subject)) return;
    this.voiceClose?.(false);
    const session = this.referenceSession;
    this.voiceClose = openCastVoice({
      subject, getAssets: () => this.getAssets(), returnFocus: anchor,
      isCurrent: () => !this.destroyed && this.referenceSession === session && this.getCast().includes(subject),
      canEdit: () => this.canEdit() !== false,
      onClose: () => { this.voiceClose = null; },
      canApplyCandidate: Boolean(this.addAsset && this.voiceFileIntake),
      onSelect: (asset, isAllowed) => asset.handle ? this.addVoiceReferences(subject, [asset])
        : this.voiceFileIntake && this.attachReference(subject, {
          voiceOnly: true, voicePick: { ...asset, path: asset.filename }, isAllowed }),
      onRemove: (handle) => {
        if (this.canEdit() === false || !this.getCast().includes(subject)) return;
        if (!S.voiceOf(subject).includes(handle)) return;
        const asset = this.getAssets().find(row => row.handle === handle);
        if (isCastVoiceReference(asset)) {
          subject.voice_candidates = S.voiceCandidates([...(subject.voice_candidates ?? []), asset]);
        }
        this.clearRole(subject, handle, "voice");
        this.save();
      },
      onDelete: (asset, isAllowed, signal) => this.requestVoiceRemoval(subject, asset, isAllowed, signal),
      onImport: this.addAsset && this.voiceFileIntake ? async (isAllowed, signal) => {
        const request = this.referenceRequest(subject);
        const isCurrent = () => isAllowed() && this.canEdit() && request();
        const files = await this.addAsset(subject, { voiceOnly: true, voiceCandidatesOnly: true, isCurrent, signal });
        if (!files?.length || !isCurrent()) return;
        const imported = new Set(files.map(file => file.filename ?? file.path));
        this.forgetVoiceExclusions(subject, this.getAssets().filter(asset => imported.has(asset.filename)));
        subject.voice_candidates = S.voiceCandidates([...(subject.voice_candidates ?? []), ...files]);
        this.save();
      } : null,
    });
  }

  refTile(subject, handle, role, assets) {
    const asset = assets.find((a) => a.handle === handle);
    const off = asset && S.muted(asset);
    const note = S.subjectNotes(subject)[handle] ?? "";
    const wake = S.subjectTriggers(subject)[handle] ?? "";
    const tile = el("button", {
      class: `mmc-cast-ref${asset ? "" : " missing"}${off ? " off" : ""}${wake ? " wakes" : ""}`,
      title: asset
        ? (off ? t("{name} — muted, and kept as it was set up.\n", { name: `@${handle}` }) : "")
          + (note ? `@${handle} — ${note}\n` : "")
          + (wake ? t("Wakes on {words}\n", { words: wake }) : "")
          + t("@{handle} — {what}. Click to say what it shows of them, change what it "
              + "lends them, or take it off.",
              { handle, what: t(ROLE[role].lead).toLowerCase() })
        : t("@{handle} is not attached here any more, so this card cannot queue "
          + "until it is put back or taken off them.", { handle }),
      onclick: (event) => this.pickRole(event.currentTarget, subject, handle, role),
    }, [
      assetThumb(asset, "mmc-cast-ref-thumb"),
      ...sizeMark(asset, this.ownFamily?.()?.space ?? DEFAULT_SPACE),
      // The shelf shares these files with the reference row, including mute.
      // Keep the role/wake marks and the menu usable; waking a file still goes
      // through the host's reference-cap checks in the reference row.
      ...(off ? [el("span", {
        class: "mmc-cast-badge mmc-cast-muted", title: t("muted"),
      }, [icon("mute", 11)])] : []),
      // Words attached to this file: a dot, because the words themselves are a
      // sentence and the tile is 38 pixels. The tooltip carries them. A file
      // with words to wake on wears the dot hollow — a rule, not a caption.
      ...(note || wake ? [el("span", { class: `mmc-cast-noted${wake ? " wake" : ""}` })] : []),
      // No badge on a picture that only says what they look like. That is what
      // four out of five tiles are, and a badge on every one of them is a badge
      // that means nothing — where a badge on the fifth means "this one is not
      // their looks", which is the only thing worth reading off the row at a
      // glance. The tooltip says it either way.
      ...(role === "from" ? [] : [el("span", {
        class: `mmc-cast-badge mmc-cast-badge-${role}`,
      }, [icon(ROLE[role].glyph, 11)])]),
    ]);
    const title = tile.title;
    return watchProjectReferenceReadout(tile, [asset?.filename], () => {
      const pending = missingProjectReference(asset?.filename);
      tile.classList.toggle("missing", !asset || pending);
      tile.title = pending ? `${t("Missing file · awaiting reconnection")} — ${title}` : title;
    });
  }

  /** The menu behind a tile: the roles this file can play, and the way off them.
   *  Roles are filtered by what the file actually is — a still cannot be a
   *  voice, and offering it as one would be offering a queue-time error. */
  pickRole(anchor, subject, handle, current) {
    const asset = this.getAssets().find((a) => a.handle === handle);
    const rows = ROLES
      .filter((role) => !asset || role.fits(asset) || role.key === current)
      .map((role) => ({
        label: t(role.lead),
        note: t(role.note),
        checked: role.key === current,
        onPick: () => this.referenceActionGuard(subject, () => this.setRole(subject, handle, current, role.key)),
      }));
    rows.push({
      label: t("Take it off @{handle}", { handle: subject.handle }),
      onPick: () => this.requestRoleRemoval(subject, handle, current),
    });
    if (current === "replaces" && asset && ROLE.replaces.fits(asset) && this.addReplacementAsset) {
      rows.unshift({
        label: t(asset.kind === "video" ? "Capture and mark frame" : "Mark target on image"),
        note: t("The original file is never changed; Save creates a separate image."),
        onPick: () => this.markReplacement(subject, asset),
      });
    }
    // The size, on the tile's own menu rather than on the reference row: the
    // person is where you decide that picture 1 is the face at full detail
    // and picture 2 is the coat at match, and the library keeps it with them.
    const sizes = asset && S.sizeable(asset) ? sizeRows(asset, (key) => {
      asset.ref_size = key;
      this.save();
    }) : [];
    // A mod is a file somebody may want to carry off, so its tile says where
    // the file is and hands it out; a picture's file is the input folder's.
    const file = asset && S.isRefMod(asset) ? [
      { label: t("Download .safetensors"),
        note: asset.filename.replace(/^refmod:/, "models/refmods/") + ".safetensors",
        path: true,
        onPick: () => downloadMod(asset.filename) },
      ...(this.library ? [{ label: t("Show in library"),
                            note: t("The Cast tab's Saved references panel, on this file."),
                            onPick: () => this.library({ reveal: asset.filename }) }] : []),
    ] : [];
    // The other mode, on the tile itself: this file, from its picture.
    const modes = asset && S.isRefMod(asset) && this.vae && !this.encoding
      ? remakeRows([modRow(asset.filename)].filter(Boolean),
                   (mode, mods) => this.remake(subject, mode, mods))
      : [];
    openMenu(anchor, {
      title: `@${handle}`,
      sizes,
      preview: asset?.filename && (isVisualReference(asset) || asset.kind === "audio"
        || asset.kind === "video" && asset.track === "sound") ? (pop) => this.rolePreview(asset, pop) : null,
      lead: wordsLead({ subject, handle, touch: () => this.touch?.(),
                        available: () => this.canEdit() && this.getCast().includes(subject),
                        done: () => this.save() }),
      sections: [{ rows },
                 ...(modes.length ? [{ head: t("Encoded as"), rows: modes }] : []),
                 ...(file.length ? [{ head: t("The file"), rows: file }] : [])],
      // Words typed and then clicked away from are on the blob already; the
      // tile has to catch up and wear its dot.
      onClose: () => this.renderSoon(),
    });
  }

  /** A bounded, read-only picture above the file's role and words. Videos use
   *  a still here; playback stays in the existing larger reference viewer. */
  rolePreview(asset, pop) {
    const title = t("{path} — double-click to view", { path: asset.filename });
    const audio = asset.kind === "audio" || asset.track === "sound";
    const status = el("span", { class: "mmc-cast-preview-error", role: "status", hidden: true });
    const content = audio
      ? el("span", { class: "mmc-cast-preview-audio" }, [
          icon("audio", 32), el("span", { class: "mmc-cast-menu-path", text: asset.filename, title: asset.filename }),
        ])
      : el("img", {
          src: viewUrl(asset.filename, { preview: asset.kind === "video" && !S.isRefMod(asset), crop: S.thumbCrop(asset) }),
          alt: `@${asset.handle}`,
          onerror: () => {
            status.textContent = t("Preview unavailable. The file may be missing, or this browser may not support its format.");
            status.hidden = false;
          },
        });
    const thumb = el("div", { class: "mmc-cast-role-preview" }, [content, status]);
    return previewable(thumb, {
      title, open: (returnFocus) => this.viewRolePreview(asset, pop, returnFocus),
    });
  }

  /** Temporarily give outside-click and Escape to the larger viewer, without
   *  losing typed file notes, trigger words, the selected page or role settings. */
  viewRolePreview(asset, pop, returnFocus) {
    if (!pop.isConnected || pop.dataset.previewing === "1") return;
    pop.dataset.previewing = "1";
    pop.closePreview = openReferencePreview([asset], {
      includeAudio: true, returnFocus,
      onClose: () => {
        delete pop.dataset.previewing;
        pop.closePreview = null;
      },
    });
  }

  /** Move a handle between slots without dropping the member's other files. */
  setRole(subject, handle, current, next) {
    if (this.canEdit() === false || current === next || !this.getCast().includes(subject)) return;
    // Into the new slot before out of the old: `clearRole` drops the words on a
    // file the moment it is on none of their slots, and a file changing slots
    // is never off them (issue #70 — the note vanished with every switch).
    this.addRole(subject, handle, next);
    if (next === "replaces") subject.replacement_reference_only = true;
    this.clearRole(subject, handle, current);
    // The file is a different kind of reference now — a clip that was their looks
    // and is now their movement is a motion reference — so the narrowing follows
    // it across, unless somebody set that themselves. See `state.inheritTake`.
    S.inheritTake(subject, next, this.getAssets().find((a) => a.handle === handle));
    this.save();
  }

  /** Put a handle in a slot, joining whatever is there where the slot is a list. */
  addRole(subject, handle, role) {
    if (!this.getCast().includes(subject)) return;
    if (role === "voice" && !S.voiceOf(subject).includes(handle)
        && S.voiceOf(subject).length >= S.CAST_VOICE_LIMIT) throw new Error(t(
      "Up to {max} voice references can be registered for one cast member.", { max: S.CAST_VOICE_LIMIT }));
    this.referenceRequests.delete(subject);
    if (role === "voice") this.forgetVoiceExclusions(subject, this.getAssets().filter(asset => asset.handle === handle));
    if (!LIST_ROLES.has(role)) { subject[role] = handle; return; }
    const held = inRole(subject, role);
    if (!held.includes(handle)) held.push(handle);
    subject[role] = held;
  }

  /** Off one slot — a file that is also on them elsewhere keeps its words.
   *  `state.releaseClaim` is the rule; the face's asset ✕ and the pool's use
   *  the same one, which is what keeps a removed file from dangling. */
  clearRole(subject, handle, role) {
    if (!this.getCast().includes(subject)) return;
    this.referenceRequests.delete(subject);
    S.releaseClaim(subject, handle, role);
    if (!this.getCast().some((member) =>
      [...S.subjectFiles(member), ...S.replacesOf(member)].includes(handle))) {
      this.dropAssets?.([handle]);
    }
  }

  /** The "+" tile: everything attached that is not already on them, then the way
   *  to attach something that is not. A pick lands in the slot its kind fits —
   *  a sound is a voice, anything else is their looks — and the tile's own menu is
   *  where that is changed, so the common case is one click. */
  pickReference(anchor, subject) {
    const used = new Set(ROLES.flatMap((role) => inRole(subject, role.key)));
    const rows = this.getAssets()
      .filter((asset) => !used.has(asset.handle))
      .map((asset) => ({
        lead: assetThumb(asset, "mmc-cast-menu-thumb"),
        label: `@${asset.handle}`,
        note: asset.filename,
        path: true,
        onPick: () => this.referenceActionGuard(subject, () => {
          const key = referenceRole(asset);
          this.addRole(subject, asset.handle, key);
          // Hung on somebody, so narrowed to what they are — a picture of @anna is
          // a person reference, and the row that says so is the same row the
          // model is handed. See `state.inheritTake`.
          S.inheritTake(subject, key, asset);
          this.save();
        }),
      }));
    const sections = [{ head: rows.length ? t("Attached here") : "", rows }];
    if (this.addAsset) {
      sections.push({
        rows: [{
          lead: el("span", { class: "mmc-cast-menu-thumb mmc-cast-menu-plus", text: "+" }),
          label: t("Attach a file…"),
          note: t("Adds it to this shot and hangs it on them"),
          onPick: () => this.referenceActionGuard(subject, () => this.attachReference(subject)),
        }],
      });
    }
    openMenu(anchor, {
      title: t("What does @{handle} get?", { handle: subject.handle }),
      sections,
    });
  }

  // ---- the two small menus ---------------------------------------------------

  pickTakes(anchor, subject) {
    openMenu(anchor, {
      title: t("@{handle} is a", { handle: subject.handle }),
      sections: [{
        rows: S.SUBJECT_TAKES.map((key) => ({
          label: t(key),
          note: t(TAKES_NOTE[key]),
          checked: key === (subject.takes ?? "person"),
          onPick: () => {
            const before = subject.takes ?? "person";
            if (before === key) return;
            subject.takes = key;
            // Their pictures were person references because they were a person. They
            // are a place now, so they are scene references — and a file
            // somebody narrowed to something else themselves is left alone.
            S.inheritTakes(subject, this.getAssets(), { over: before });
            this.reseed(subject, key);
            this.save();
          },
        })),
      }],
    });
  }

  pickMarker(anchor, subject) {
    openMenu(anchor, {
      title: t("What becomes of @{handle}", { handle: subject.handle }),
      sections: [{
        rows: ["derive", ...S.SUBJECT_MARKERS].map((key) => ({
          label: t(MARKER_LABEL[key]),
          // The output value itself, because it is what goes into the prompt and
          // is the word to search MiniMax's guide for.
          note: key === "derive" ? t(MARKER_NOTE[key]) : `${key} — ${t(MARKER_NOTE[key])}`,
          checked: key === (subject.relationship ?? "derive"),
          onPick: () => {
            if (key === "derive") delete subject.relationship;
            else subject.relationship = key;
            this.save();
          },
        })),
      }],
    });
  }

  /** Cast somebody new. Named for the first free `subject`, `subject_2`… — a
   *  placeholder rather than a guess, because the name is the thing the user
   *  will type and only they know what it should be. */
  addSubject() {
    this.reveal();
    const cast = this.getCast();
    const taken = new Set(cast.map((s) => s.handle));
    let handle = "subject";
    for (let n = 2; taken.has(handle); n += 1) handle = `subject_${n}`;
    // Seeded with what a person reference carries, because that is what it
    // carries whether or not anybody lists it — the rows are the list said out
    // loud, and the point of saying it is that each one can now be described,
    // changed or dropped on its own. See `S.SUBJECT_ATTRIBUTES`.
    const subject = { handle, from: [], takes: "person",
                      features: S.seedFeatures("person"), seeded: true };
    this.setCast([...cast, subject]);
    // Open, because somebody just cast is somebody about to be described. They are
    // the only one open — see `card`.
    this.opened = subject;
    this.save();
    // Straight into the name, which is the first thing to change about them.
    const fields = this.root.querySelectorAll(".mmc-cast-name");
    const last = fields[fields.length - 1];
    last?.focus();
    last?.select();
  }
}
