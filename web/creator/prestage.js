import { removeReferenceFiles } from "./delete-choice.js";
import { attachedFilenames, referenceMediaPaths } from "./reference-files.js";
import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { revealContent } from "./content-motion.js";
// The PreStage node: stills for the pipeline, made on the left.
//
// Two classes. `PreStageEditor` is the body for every architecture — Krea 2,
// Ideogram 4, the Qwen and Flux edit models, MiniMax H3 Image — same skeleton
// as CreatorEditor
// (rail, chips, panel, pills, sampler row) because it is driven the same way,
// and the same prompt box for the same reason.
//
// It was a plain textarea, on the reasoning that an image prompt references
// nothing by handle — that the Qwen-edit encoder labels the style references
// itself, so a mention menu would be empty. The first half is true and it is
// exactly why the second half is not: the encoder writes `Picture 1:` in front
// of each image, so `Picture N` is a name the prompt can use, and the ordinal
// is the payload's to decide rather than the user's to count. The chips said as
// much all along — they have worn `@ref-1` since they existed — and there was
// no way to write what they were offering.
//
// `PreStageBody` below owns the node. It used to mount `CreatorEditor` for
// MiniMax, whose still was a video generation with one latent frame decoded;
// MiniMax H3 Image is an image model like the rest, so there is one editor.
//
// The model pill is the one control the video nodes do not have, and it belongs
// to the body rather than to either editor: it is the control that swaps them.
// The architectures want different sampler rows — Krea RAW runs 52 steps at cfg
// 3.5, Qwen Image Edit 20 at cfg 4, Ideogram its preset's steps at cfg 7 on its
// own schedule — so switching the arch rewrites the row from the arriving
// family's own widget defaults, and the turbo pill means a different thing on
// each (a checkpoint on Krea, a distillation LoRA on the other two).

import { el, icon, ICONS, svg, dismissable, keepScroll, placeNear, swappable } from "./dom.js";
import { DEFAULT_STILL_ARCH, stillFamily } from "./manifest.js";
import { openPicker } from "./picker.js";
import { screenChips, screenTool, screenMentions, uncitedScreens } from "./screens.js";
import { openLoras, loraBlock, loraBase, settlePins, watchPins } from "./loras.js";
import { openFrameGrab } from "./framegrab.js";
import { openVoiceClone } from "./voice-clone.js";
import { projectOwner } from "./project-scope.js";
import { openContactSheet } from "./contact.js";
import { openChoicePopover, stepperPill, aspectGlyph, aspectGrid, edgeSlider, PILL_GLYPH,
         neuralPill } from "./pills.js";
import { revealPreStage, trackPreStageSubmission } from "./fullscreen.js";
import { isVisualReference, openReferencePreview } from "./reference-preview.js";
import { CastShelf, castLook, validateCastReferenceSelection } from "./cast.js";
import { castFamilies, keepAsMod } from "./refmod.js";
import { openPresetLibrary } from "./presetlib.js";
import * as P from "./presets.js";
import { PromptBox, focusEnd, openEditorSheet } from "./prompt.js";
import { RefinePanel, refineButton, refine, withRefineOwner, refineActivity } from "./refine.js";
import { blobIO, samplingBar, SEED_CONTROL, seedPill } from "./sampling.js";
import { preStageSheetModels } from "./sheet-support.js";
import { preStageAngleControls } from "./prestage-angle.js";
import { clearButton } from "./clear.js";
import { loadLoraNames, loraNames, refreshLoraNames, NO_LORA } from "./turbo.js";
import { STOP_TITLE } from "./guide.js";
import { openControl } from "./control.js";
import { Stage, stageSource } from "./stage.js";
import { queueNode } from "./queue.js";
import { loadCatalog, refreshCatalog, catalogByFolder, rememberedWeights,
         rememberStillWeights, weightDevicePill, deviceSpread, catalogDevices } from "./models.js";
import { viewUrl, primeSettings } from "./api.js";
import { outputReference } from "./output-path.js";
import { projectReferenceBadge } from "./project-reference-status.js";
import { editPicture, asPick, applyPick, cropLabel } from "./picture.js";
import { t } from "./i18n.js";
import { st } from "./sheet-locales.js";
import { settingsHome } from "./slate.js";
import * as S from "./state.js";
import { imageResolutionLabel } from "./image-resolution-label.js";

const QUALITY_TITLE = {
  quality: "48 steps on the tight schedule — the hosted service's 'Quality' tier.",
  default: "20 steps — the hosted service's default tier.",
  turbo: "12 steps on the shifted schedule — the hosted service's 'Turbo' tier.",
};

// Keyed by arch, because the same three words mean different step counts on
// each side — Krea's ladder is the distilled checkpoint's, Ideogram's is what a
// distillation LoRA over an undistilled checkpoint will hold up at.
const TURBO_TITLE = {
  krea2: {
    draft: "4 steps — the fast look. Softer detail.",
    medium: "6 steps — quick and usable.",
    good: "8 steps — what the Turbo checkpoint was distilled for.",
  },
  ideogram4: {
    draft: "2 steps — as short as the distillation goes. For framing, not for finals.",
    medium: "4 steps — quick and usable.",
    good: "8 steps — where a distilled Ideogram stops gaining.",
  },
  qwenedit: {
    draft: "4 steps — what the 4-step Lightning LoRA was distilled for.",
    medium: "6 steps — a little more than the short LoRA's own number.",
    good: "8 steps — what the 8-step Lightning LoRA was distilled for.",
  },
  flux2klein: {
    draft: "2 steps — below the distillation's own number. For framing, not for finals.",
    medium: "4 steps — what the Klein distillation was trained for.",
    good: "6 steps — a little headroom over the distillation's own number.",
  },
  qwen21: {
    draft: "4 steps — what the 4-step Lightning LoRA was distilled for.",
    medium: "6 steps — a little more than the short LoRA's own number.",
    good: "8 steps — what the 8-step Lightning LoRA was distilled for.",
  },
};

/** The distilled-checkpoint answer in the turbo source picker: not a file, and
 *  only offered by an arch that ships one. */
const TURBO_CHECKPOINT = "— distilled checkpoint —";

/** A filename as the pill wears it: no folder, no extension. Forty characters
 *  of `..._turbo_v4_step600_ema_pruned` is not a label. */
const shortLora = (name) => name.split("/").pop().replace(/\.[^.]+$/, "");

function stageWidgetIO(host) {
  const io = blobIO(
    () => host.samplingWidgets,
    () => host.state.sampling,
    (block) => { host.state.sampling = block; host.onCommit?.(); },
    () => host.onWidgetChange?.());
  const defaults = S.preStageSampling(host.state.arch)?.row;
  return { ...io, value: (name, fallback) => io.value(name, defaults?.[name] ?? fallback) };
}

export class PreStageEditor {
  /**
   * @param {object} options
   * @param {object} options.state    a parsePreStage state, mutated in place
   * @param {() => void} options.onCommit
   * @param {object} options.samplingWidgets  the node's hidden sampler widgets
   * @param {() => void} options.onWidgetChange
   * @param {() => string|number} options.nodeId
   */
  constructor({ state, onCommit, samplingWidgets, onWidgetChange, nodeId,
                stage = null, archPill = null, presetTarget = null, clearTool = null,
                sheetTool = null, refineTarget = null }) {
    this.refineTarget = refineTarget;
    // The body's, like the preset target: what Clear empties is the pre-stage
    // on both branches, and only the body knows both.
    this.clearTool = clearTool;
    this.sheetTool = sheetTool;
    // Supplied by `PreStageBody` for the same reason the arch pill is: a preset
    // can change the architecture, and remounting the body is not something the
    // body being remounted can do.
    this.presetTarget = presetTarget;
    this.state = state;
    this.refineEpoch = 0;
    this.onCommit = onCommit;
    this.samplingWidgets = samplingWidgets;
    this.onWidgetChange = onWidgetChange;
    this.nodeId = nodeId;
    // The turbo switch and the weights pill, over this editor's state.
    this.row = new PreStageRow(this);
    // Both supplied by `PreStageBody`, which outlives this editor: it rebuilds
    // the body when the architecture changes, and the stage was floated beside
    // the node once. The arch pill is the control that does the rebuilding, so
    // it cannot belong to the thing being rebuilt.
    this.stage = stage;
    this.archPill = archPill;
    this.sizes = new Map();   // filename -> {width,height}, for the adaptive canvas readout

    // The Creator's box, over this state. `assets` is what it reads its chips
    // and its menu from, and here that is the style references — the same
    // `{handle, filename}` rows under a name this state does not use, so it is
    // handed a view rather than being made to carry a second list.
    this.prompt = new PromptBox({
      techniqueOwner: () => this.state,
      techniqueLayer: "original", techniqueField: "prompt",
      // A guide a branch reads is not citable, so it is not offered after @.
      getState: () => ({ ...this.state, assets: this.promptReferences() }),
      referenceCategoryLabel: () => t("Reference materials"),
      onRefChip: (handle, chip) => this.openPromptReference(handle, chip),
      onInput: (text) => {
        this.state.prompt = text;
        // The whole commit, not just the write-out: the rail's Clear reads
        // whether anything is written, and the shot face redraws on every
        // keystroke for the same reason.
        this.commit();
      },
      onAttach: (row) => this.attachFromMention(row),
      attachBlocked: () => this.refBlocked(),
      // The cast, exactly as a shot's box wires it: the names it declares
      // are chips, typing `@ann` offers the roster, and picking somebody
      // casts them here with their pictures — onto this still's own lists.
      getCast: () => this.state.subjects ?? [],
      // The still's screens, cited where the prompt says the screen is.
      getScreens: () => screenMentions(this.state),
      castFromLibrary: (member) => {
        const subject = P.addSubjectToPiece(member, this.castPiece());
        if (!subject) return null;
        this.castOpen = true;
        this.commit();
        return subject.handle;
      },
      onCastChip: (handle) => this.openCastMember(handle),
      onOverflow: (over) => this.onPromptOverflow(over),
      // A `{day|night}` chooses on the node's seed, as card 1 — the same
      // choice `prestage.py` makes before it compiles, so the alternative the
      // box lights is the one the render reads.
      pick: () => ({ seed: this.seed(), card: 1 }),
      // The `/` menu's doors. No cast branch here and none offered — an image
      // node has no piece to cast anybody into, which `commandOptions` reads off
      // the missing `castFromLibrary` above. A style is another matter: the
      // atlas applies to a pre-stage, and this is where its look is set.
      openLibrary: this.presetTarget
        ? (scope) => openPresetLibrary({ target: this.presetTarget(), scope })
            .then(() => this.render())
        : null,
      onBrowse: () => this.addRefs(false),
    });
    this.prompt.root.dataset.placeholder = this.placeholder();
    // Leaving the box arms the escalation again: the waiver is about the
    // sentence being written, not about the text. See
    // `CreatorEditor.onPromptOverflow`.
    this.prompt.root.addEventListener("blur", () => { this.overflowWaived = false; });
    // What the rest of this class still calls it. The box is the editable; the
    // frame is what gets mounted, because the box brings its own disclosure.
    this.promptBox = this.prompt.root;

    // The Creator's panel, over this state: the rewrite is a draft under the
    // box, switched off or reverted the same way. No audio fields — a picture
    // has no sound — so a reply's empty soundscape writes nothing anywhere.
    this.refinePanel = new RefinePanel({
      getState: () => this.state,
      onCommit: () => this.commitPrompt(),
      audioFields: false,
      promptOnly: true,
      createPromptBox: (options) => new PromptBox({ ...this.prompt.hooks,
        compiled: null, onOverflow: null, ...options, techniqueLayer: "refined",
        getState: () => ({ ...options.getState(), assets: this.promptReferences() }),
        onUncited: () => {} }),
    });

    this.railHost = el("div");
    this.assetsHost = el("div");
    // The cast shelf, mounted once and folded like the shot's — see
    // `CreatorEditor.renderCastShelf`.
    this.castHost = el("div", { class: "mmc-cast-host" });
    this.castOpen = null;
    this.loraHost = el("div");
    watchPins(this, "pinsMoved");
    this.pillsHost = el("div");
    this.noticeHost = el("div");
    // Classed, because the fullscreen shell folds the sampler away in its simple
    // view by this name — see styles/fullscreen.js. The Creator body carries the
    // same class for the same reason.
    this.samplingHost = el("div", { class: "mmc-sampling-host" });

    // The box is typed into here, on the face, and the window takes over only
    // once the text outgrows it. `onFace` tells the face from the window: the
    // same body is inside that window, and there nothing escalates.
    this.onFace = !!nodeId;
    this.expandHost = el("div", { class: "mmc-panel-corner" });
    this.root = el("div", { class: "mmc-root mmc-prestage" }, [
      this.railHost,
      this.assetsHost,
      this.castHost,
      this.loraHost,
      this.panel = el("div", { class: "mmc-panel" }, [
        ...(this.onFace ? [this.expandHost] : []),
        keepScroll(el("div", { class: "mmc-well" }, [this.prompt.frame, this.refinePanel.root])),
        this.pillsHost,
      ]),
      this.noticeHost,
      this.samplingHost,
    ]);
    if (this.onFace) keepScroll(this.root);

    // The whole panel is the writing area — see `PromptBox.claim`.
    this.prompt.claim(this.panel);

    loadCatalog(() => this.adoptWeights());
    primeSettings(() => this.adoptWeights());
    this.prompt.setValue(this.state.prompt ?? "");
    this.render();
    this.probeInit();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cameraSession?.abort();
    this.closeVoiceClone?.();
    this.castShelf?.destroy();
    this.refineEpoch += 1;
    this.sheet?.();
    this.sheet = null;
    this.sheetEditor?.destroy();
    this.sheetEditor = null;
    this.closePromptReference?.();
    this.prompt.closeMenu();
    this.prompt.paintWhenShown?.disconnect();
    this.refinePanel.destroy();
  }

  /** Fill empty weight rows: what this machine last picked for the family
   *  first, then an unambiguous filename match. Both only ever fill an empty
   *  row — see `models.adoptWeights`, which is the same two steps for a piece. */
  adoptWeights() {
    const remembered = S.adoptRememberedPreStage(this.state.models, rememberedWeights());
    const guessed = S.guessPreStageModels(this.state.models, catalogByFolder());
    if (remembered || guessed) this.commit();
    else this.render();
  }

  /** The sampler row's `{value, set}` pair, over the pre-stage's own blob.
   *
   *  Same move as the piece's — see `sampling.blobIO`. This node is the one that
   *  wanted it most: its three architectures want three different rows and there
   *  is one static widget schema underneath them, wearing Krea's numbers. */
  widgetIO() {
    return stageWidgetIO(this);
  }

  /** The seed this render samples on — a widget, never the blob's. */
  seed() {
    return Number(this.widgetIO().value("seed", 0)) || 0;
  }

  /** A pin's record changed on another face — a mute in the chat, a strength
   *  on another node: bring this stack's copy in line and write it out. */
  pinsMoved() {
    if (this.destroyed || !this.loraHost?.isConnected) return;
    if (settlePins(this.state, S.preStageFamilyId(this.state.arch))) this.commit();
    else this.render();
  }

  commit() {
    this.refineEpoch += 1;
    for (const picture of [this.state.init, ...this.state.refs]) {
      if (picture?.camera_angle && !S.preStageAngle(picture)) delete picture.camera_angle;
    }
    // Before anything is drawn or written out: the adapter that reads the
    // references and the Qwen edition are both fields the blob has to carry,
    // and both have exactly one thing that can be guessed at. See
    // `S.syncPreStageGuesses` for what is and is not guessed.
    S.syncPreStageGuesses(this.state);
    this.onCommit?.();
    this.render();
    // Cheap after the first time — `probeInit` returns at once for a picture
    // already measured — and here rather than only behind the init picker
    // because on an edit family attaching a *reference* moves the canvas too.
    this.probeInit();
  }

  setState(state) {
    if (state !== this.state) this.cameraSession?.abort();
    this.refineEpoch += 1;
    if (state !== this.state && this.sheetEditor) {
      this.sheetEditor.destroy();
      this.sheetEditor = null;
      this.sheet?.();
      this.sheet = null;
    }
    this.state = state;
    this.sizes.clear();
    this.prompt.setValue(this.state.prompt ?? "");
    this.refinePanel.problems = [];
    this.render();
    this.probeInit();
  }

  /** Ask the refiner to rewrite this still's prompt. See `CreatorEditor.refine`
   *  — the same reply, minus the audio a picture has nowhere to put. */
  async refine(options) {
    const owner = this.state;
    const epoch = this.refineEpoch;
    const target = this.refineTarget();
    const snapshot = JSON.stringify(target);
    const attached = !!this.root?.isConnected;
    const retained = this.mmcRetainRefineWhileHidden === true;
    try {
      await withRefineOwner(owner, async () => {
        const result = await refine(target, options);
        if (this.destroyed || this.state !== owner || this.refineEpoch !== epoch
            || (attached && !this.root?.isConnected && !retained)
            || JSON.stringify(this.refineTarget()) !== snapshot) {
          if (!this.destroyed && this.state === owner && (retained || !attached || this.root?.isConnected)) {
            this.refinePanel.fail(t("The prompt changed while refining. No fields were changed."));
          }
          return;
        }
        if (result.unchanged) return;
        const shot = result.shots?.[0];
        if (typeof shot?.body !== "string" || !shot.body.trim()) {
          throw new Error(t("the refiner returned nothing for this prompt"));
        }
        this.refinePanel.apply(result, shot);
        this.commitPrompt();
      });
    } catch (error) {
      if (error.cancelled || error.cancelFailed) throw error;
      if (!this.destroyed && this.state === owner && this.refineEpoch === epoch
          && (retained || !attached || this.root?.isConnected)) {
        this.refinePanel.fail(String(error.message || error));
      }
    }
  }

  commitPrompt() {
    this.refineEpoch += 1;
    this.syncPrompt();
    this.refinePanel.render();
    this.onCommit?.();
    this.sheetEditor?.render();
  }

  /** Dim the box while a rewrite stands in for it. See `CreatorEditor.syncPrompt`. */
  syncPrompt() {
    const refined = this.state.refined;
    this.prompt.setSuperseded(!!refined?.body?.trim() && refined.enabled !== false);
  }

  /** Why another style reference cannot be attached, or null. The menu asks
   *  before it offers the input folder, and `attachFromMention` asks again
   *  before it takes one. */
  refBlocked() {
    const refs = S.PRESTAGE_REFS[this.state.arch];
    if (!refs?.reads) {
      return t("{arch} has no local reference conditioning — switch the model pill to "
             + "one that reads pictures.", { arch: S.PRESTAGE_ARCH_LABEL[this.state.arch] });
    }
    const max = S.preStageMaxRefs(this.state);
    if (S.preStageCountedRefs(this.state).length >= max) {
      // Two different caps wearing one number. The encoder has three image
      // slots on every family; what a checkpoint was post-trained to *read* is
      // its own answer, and the first Qwen-Image-Edit weights read one picture.
      return max === 1
        ? t("The {edition} weights were post-trained on a single picture. Move the "
          + "edition pill to 2509 or 2511 for three.", { edition: this.state.edition })
        : t("At most {max} {noun} — the Qwen edit encoder the model reads them "
          + "through has exactly three image slots.",
          { max, noun: t(refs.noun?.[1] ?? "style references") });
    }
    return null;
  }

  /** A file picked from the @ menu, attached as a style reference. Returns its
   *  handle so the box can write the chip, or null when it was refused — the
   *  same contract the Creator's box has. */
  attachFromMention(row) {
    if (this.refBlocked()) return null;
    // Images only. The encoder's three slots are pictures, and a clip has to be
    // grabbed to a frame first — which the rail's own tool does.
    if (row.kind && row.kind !== "image") return null;
    const handle = S.nextPreStageHandle(this.state);
    this.state.refs.push({ handle, filename: row.path, kind: "image", role: "reference" });
    this.commit();
    return handle;
  }

  // ---- the cast --------------------------------------------------------------
  //
  // The same cast a shot has, over the pictures attached here: a member's
  // pictures are refs like any other, their name in the prompt is the
  // citation, and `compile_image.cast_into_still` writes them into the still
  // — the picture where the name stood, what they wear on this family onto
  // the stack. The shelf is `cast.js`'s, handed this still's two lists.

  /** This still as the piece a member is cast into: its refs are the assets. */
  castPiece() {
    return { assets: this.state.refs, subjects: (this.state.subjects ??= []) };
  }

  /** The VAE this arch's family encodes saved references through, or "". */
  stillVae() {
    return this.state.models?.[this.state.arch]?.vae ?? "";
  }

  shelfShown() {
    if (this.castOpen != null) return this.castOpen;
    return this.castDefaultOpen !== false && (this.state.subjects ?? []).length > 0;
  }

  toggleCast() {
    this.castOpen = !this.shelfShown();
    this.render();
    if (this.castOpen) revealContent(this.castHost);
  }

  renderCastShelf() {
    if (!this.shelfShown()) { this.castHost.replaceChildren(); return; }
    this.castShelf ??= new CastShelf({
      canEdit: () => !this.destroyed,
      getCast: () => this.state.subjects ?? [],
      setCast: (list) => { this.state.subjects = list; },
      family: () => S.preStageFamilyId(this.state.arch),
      getAssets: () => this.state.refs,
      addAsset: (subject, options) => this.attachOneRef(subject, options),
      voiceFileIntake: false, // This still-image host accepts only image references.
      whereCited: (subject) => {
        const cited = S.citedCast(this.state).some((s) => s.handle === subject.handle);
        return { cited, text: cited ? t("in the prompt") : "" };
      },
      cite: (subject) => this.citeName(subject.handle),
      keep: (subject, assets) => P.keepSubject(subject, assets),
      library: this.presetTarget
        ? (options = {}) => openPresetLibrary({ target: this.presetTarget(), scope: "cast", ...options })
            .then(() => this.render())
        : null,
      // Their pictures as saved latents, landing where the pictures are.
      mod: (subject, assets, mode, onProgress, family = null) => keepAsMod(subject, assets, mode, {
        vae: this.stillVae(),
        family,
        onProgress,
        list: () => this.state.refs,
        nextHandle: () => S.nextPreStageHandle(this.state),
        texts: () => [this.state.prompt ?? ""],
        cast: () => this.state.subjects ?? [],
        drop: (handles) => {
          this.state.refs = this.state.refs.filter((ref) => !handles.includes(ref.handle));
        },
      }).then((rows) => { this.commit(); return rows; }),
      vae: () => this.stillVae(),
      families: () => castFamilies(S.preStageFamilyId(this.state.arch), this.stillVae(), rememberedWeights()),
      canvas: () => {
        const geometry = S.resolvedPreStage(this.state, this.sourceSize());
        return { width: geometry.width, height: geometry.height };
      },
      rename: (from, to) => {
        S.renameSubjectCitations([this.state], from, to);
        this.prompt.setValue(this.state.prompt ?? "");
      },
      dropAssets: (handles) => {
        this.state.refs = this.state.refs.filter(
          (ref) => !handles.includes(ref.handle) || S.handleWritten([this.state.prompt ?? ""], ref.handle));
      },
      touch: () => this.onCommit?.(),
      commit: () => this.commit(),
    });
    if (this.castHost.firstChild !== this.castShelf.root) {
      this.castHost.replaceChildren(this.castShelf.root);
    }
    this.castShelf.render();
  }

  /** Somebody's name in the sentence was clicked: show what they are made of. */
  openCastMember(handle) {
    const before = this.castOpen;
    this.castOpen = true;
    this.render();
    if (!this.castShelf?.openMember(handle)) {
      this.castOpen = before;
      this.render();
    }
  }

  promptReferences() {
    const refs = S.preStageCountedRefs(this.state);
    const init = this.state.init;
    if (!init?.filename || refs.some((ref) => ref.handle === "init")
        || this.state.subjects?.some((subject) => subject.handle === "init")
        || this.state.screens?.some((screen) => screen.handle === "init")) return refs;
    return [{ ...init, handle: "init", kind: "image" }, ...refs];
  }

  openPromptReference(handle, chip) {
    const ref = this.promptReferences().find((item) => item.handle === handle);
    const content = this.state.screens?.find((screen) => screen.handle === handle)?.content;
    const asset = ref ? { ...ref, kind: "image" } : content && { ...content, handle };
    if (!isVisualReference(asset)) return;
    this.closePromptReference?.();
    this.closePromptReference = openReferencePreview([asset], {
      caption: t("Reference materials"), returnFocus: chip.closest(".mmc-prompt"),
      onClose: () => { this.closePromptReference = null; },
    });
  }

  /** Write a member's name into the prompt — see `CreatorEditor.citeName`. */
  citeName(handle) {
    if (!handle) return;
    const current = this.state.prompt ?? "";
    if (new RegExp(`@${handle}\\b`).test(current)) return;
    const joiner = current && !/\s$/.test(current) ? " " : "";
    this.state.prompt = `${current}${joiner}@${handle} `;
    this.prompt.setValue(this.state.prompt);
    this.commit();
  }

  /** One picture for the shelf's "+": attached as a reference, handed back
   *  so the shelf can hang it on somebody — or null where refused. */
  async attachOneRef(subject = null, options = {}) {
    if (this.destroyed || options.isCurrent?.() === false) return null;
    const owner = this.state;
    const blocked = this.refBlocked();
    if (blocked) { this.notice = blocked; this.render(); return null; }
    const room = S.preStageMaxRefs(this.state) - S.preStageCountedRefs(this.state).length;
    const chosen = await openPicker({
      selectionPurpose: "prestage-cast-reference",
      rememberSelection: false,
      kinds: ["image", "renders", "refmods"], kind: "image",
      aspect: this.pickerAspect(),
      plate: this.plateSpec(),
      capacity: () => ({ used: S.preStageCountedRefs(this.state).length, max: S.preStageMaxRefs(this.state), filesLeft: room }),
    });
    if (!chosen?.length || this.destroyed || this.state !== owner || options.isCurrent?.() === false) return null;
    validateCastReferenceSelection(subject, chosen.slice(0, room), options);
    const added = [];
    for (const picked of chosen.slice(0, room)) {
      const ref = applyPick({ handle: S.nextPreStageHandle(this.state), kind: "image", role: "reference" }, picked);
      this.state.refs.push(ref);
      added.push(ref);
    }
    if (options.onAttach?.(added) === false) {
      this.state.refs = this.state.refs.filter(ref => !added.includes(ref));
      return null;
    }
    this.commit();
    return subject ? added : added[0] ?? null;
  }

  // ---- init image and style references --------------------------------------

  /** Pick the init image — the still this render restyles rather than starts
   *  from nothing. From the picker, or grabbed off a video's playhead. */
  async setInit(fromVideo = false) {
    const owner = this.state;
    const arch = owner.arch;
    if (arch === "h3still") {
      if (!fromVideo) return this.flash(t("Use a reference picture with MiniMax H3 Still."));
      const blocked = this.refBlocked();
      if (blocked) return this.flash(blocked);
    }
    let pick = null;
    if (fromVideo) {
      const clip = await openPicker({
        selectionPurpose: "prestage-init-video-frame",
        kinds: ["video", "renders"], kind: "video", single: true,
        aspect: this.pickerAspect(),
        plate: this.plateSpec(),
        capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
      });
      if (!clip) return;
      const grabbed = await openFrameGrab({ path: clip[0].path });
      if (!grabbed) return;
      pick = { path: grabbed.path };
    } else {
      const chosen = await openPicker({
        selectionPurpose: "prestage-init-image",
        kinds: ["image", "renders"], kind: "image", single: true,
        aspect: this.pickerAspect(),
        plate: this.plateSpec(),
        capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
      });
      if (!chosen) return;
      pick = chosen[0];
    }
    if (this.destroyed || this.state !== owner || owner.arch !== arch) return;
    if (arch === "h3still") {
      const blocked = this.refBlocked();
      if (blocked) return this.flash(blocked);
      const ref = applyPick({
        handle: S.nextPreStageHandle(owner), kind: "image", role: "reference",
      }, pick);
      owner.refs.unshift(ref);
      owner.edit_first = true;
      this.commit();
      this.probeInit();
      return;
    }
    this.state.init = applyPick(
      { denoise: this.state.init?.denoise ?? S.PRESTAGE_DEFAULT_DENOISE }, pick);
    this.commit();
    this.probeInit();
  }

  /**
   * The contact-sheet tool, over a clip or over a sheet.
   *
   * Which half opens is decided by the file, not by a switch here — see
   * `contact.js`. What comes back is either one sheet or the frames cut out of
   * one, and only the first has anywhere to go: a sheet is the picture this
   * render is about, so it takes the first reference slot on a family that
   * reads references and the init slot on one that does not. Cut frames are
   * left in the input folder, which is where a start frame is picked from.
   */
  async contactSheet() {
    const chosen = await openPicker({
      selectionPurpose: "prestage-contact-sheet",
      kinds: ["video", "image", "renders"], kind: "video", single: true,
      aspect: this.pickerAspect(),
      plate: this.plateSpec(),
      capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
    });
    if (!chosen) return;
    const source = chosen[0];
    const result = await openContactSheet({
      path: source.path, video: source.kind === "video",
    });
    if (!result?.paths?.length) return;
    if (result.paths.length > 1) {
      return this.flash(t("{count} frames cut into the input folder — attach them from "
                        + "the picker, or send one to a shot as its start frame.",
                        { count: result.paths.length }));
    }
    const [sheet] = result.paths;
    const blocked = this.refBlocked();
    if (!blocked) {
      this.state.refs.unshift({ handle: S.nextPreStageHandle(this.state), filename: sheet, kind: "image", role: "reference" });
    } else if (this.state.arch === "h3still") {
      return this.flash(blocked);
    } else {
      this.state.init = { filename: sheet, denoise: this.state.init?.denoise ?? S.PRESTAGE_DEFAULT_DENOISE };
    }
    this.commit();
  }

  /** A file for a screen to show — see `CreatorEditor.pickScreenContent`. */
  async pickScreenContent(kind = null) {
    const chosen = await openPicker({
      selectionPurpose: "prestage-screen-content",
      kinds: ["image", "video", "renders"],
      kind: kind ?? "image",
      capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
      single: true,
    });
    const row = chosen?.[0];
    return row ? { path: row.path, kind: row.kind === "video" ? "video" : "image" } : null;
  }

  /**
   * The gallery: the picker on the renders tab, as on the shot's rail.
   *
   * A pick is a picture attached, where this arch reads pictures and has room
   * for one; where it does not, the gallery is for looking — and for turning
   * a still over, which needs no slot at all.
   */
  async openGallery() {
    const blocked = this.refBlocked();
    const room = () => S.preStageMaxRefs(this.state) - S.preStageCountedRefs(this.state).length;
    const chosen = await openPicker({
      kinds: ["renders", "image"], kind: "renders", rendersBucket: "image",
      viewOnly: Boolean(blocked),
      aspect: this.pickerAspect(),
      plate: blocked ? null : this.plateSpec(),
      capacity: (kind) => (blocked || (kind && kind !== "image")
        ? { used: 0, max: 0, filesLeft: 0 }
        : { used: S.preStageCountedRefs(this.state).length,
            max: S.preStageMaxRefs(this.state), filesLeft: Math.max(0, room()) }),
      home: settingsHome({
        kind: "still",
        nodeId: () => this.nodeId?.() ?? null,
        target: () => this.presetTarget?.() ?? null,
        io: () => this.widgetIO(),
      }),
    });
    if (!chosen?.length || blocked) return;
    for (const asset of chosen.filter((entry) => entry.kind === "image").slice(0, Math.max(0, room()))) {
      this.state.refs.push(applyPick(
        { handle: S.nextPreStageHandle(this.state), kind: "image", role: "reference" }, asset));
    }
    this.commit();
  }

  async addRefs(fromVideo = false) {
    // The same two refusals the `@` menu asks for, said out loud here because
    // this door was pressed rather than typed into.
    const blocked = this.refBlocked();
    if (blocked) return this.flash(blocked);
    const room = S.preStageMaxRefs(this.state) - S.preStageCountedRefs(this.state).length;
    if (fromVideo) {
      const clip = await openPicker({
        selectionPurpose: "prestage-reference-video-frame",
        kinds: ["video", "renders"], kind: "video", single: true,
        aspect: this.pickerAspect(),
        plate: this.plateSpec(),
        capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
      });
      if (!clip) return;
      const grabbed = await openFrameGrab({ path: clip[0].path });
      if (!grabbed) return;
      this.state.refs.push({ handle: S.nextPreStageHandle(this.state), filename: grabbed.path, kind: "image", role: "reference" });
      return this.commit();
    }
    const chosen = await openPicker({
      selectionPurpose: "prestage-references",
      kinds: ["image", "renders"], kind: "image",
      aspect: this.pickerAspect(),
      plate: this.plateSpec(),
      capacity: () => ({ used: S.preStageCountedRefs(this.state).length, max: S.preStageMaxRefs(this.state), filesLeft: room }),
    });
    if (!chosen) return;
    for (const asset of chosen.slice(0, room)) {
      this.state.refs.push(applyPick({ handle: S.nextPreStageHandle(this.state), kind: "image", role: "reference" }, asset));
    }
    this.commit();
  }

  /**
   * A guide off the ControlNet bench, taken as the picture this still is built on.
   *
   * The init image rather than a style reference, and the difference is what the
   * two slots mean: a reference is *what this should look like*, and an edge map
   * or a depth pass is not a look — it is where things are. The init slot is the
   * one that says "start from this arrangement", which is the whole reason
   * somebody traced a frame.
   *
   * The denoise it lands with is whatever the pre-stage already had, so a still
   * that has been dialled in does not have its strength reset by a new guide.
   */
  takeGuide({ path, opId = null }) {
    if (this.state.arch === "h3still") {
      return this.flash(t("MiniMax H3 Still cannot use a ControlNet guide. Remove the guide or switch the image model."));
    }
    // Where a guide goes is what the weights in front of it can read.
    //
    // On 2509 and 2511 the ControlNet is built in: a depth pass, an edge map or
    // a pose skeleton arriving in an ordinary image slot is followed, and there
    // is no node to load and no strength to set. So the guide is a *picture*,
    // and the render is aimed at it. Sent to the init slot instead — where
    // every guide went before these weights existed — an edge map is a picture
    // being restyled at denoise 0.65, and what comes back is a tidied edge map.
    //
    // Everywhere else that is still the right slot, because the init image is
    // the only thing those families have that means "start from this
    // arrangement".
    // And on Qwen Image 2.1 the guide is a picture *slot* without being a
    // picture: the chip and the framing are the same, the compile hands it to
    // the Fun ControlNet the weights pill loads instead of to the encoder. On
    // MiniMax H3 Image it is the same slot read as an inpaint mask.
    if (S.preStageReadsGuides(this.state) || S.preStageLoadsBranch(this.state)
        || S.preStageMasks(this.state)) {
      return this.takeGuideAsPicture(path, opId);
    }
    this.state.init = {
      filename: path,
      denoise: this.state.init?.denoise ?? S.PRESTAGE_DEFAULT_DENOISE,
    };
    this.commit();
    this.probeInit();
  }

  /** The guide as the picture the render is aimed at.
   *
   *  It replaces a guide already in the pool rather than joining it: re-tracing
   *  a frame at a different threshold is the loop the bench exists for, and
   *  three presses of it would otherwise fill every slot with the same picture
   *  at three settings. A guide the pool has no room for is refused out loud,
   *  the way a fourth picture is. */
  takeGuideAsPicture(path, opId = null) {
    const standing = this.state.refs.find((ref) => ref.role === "guide");
    if (standing) {
      applyPick(standing, { path });
      S.dropMods(standing);
      standing.guide = opId;
    } else {
      // A branch's guide or a mask takes no picture slot, so no cap refuses it.
      const lifted = S.preStageLoadsBranch(this.state) || S.preStageMasks(this.state);
      const blocked = !lifted && this.refBlocked();
      if (blocked) return this.flash(blocked);
      this.state.refs.push({
        handle: S.nextPreStageHandle(this.state), filename: path,
        role: "guide", guide: opId,
      });
    }
    this.commit();
    this.probeInit();
  }

  /** The Guide tool: a tracing already made, or a picture to trace now. On a
   *  family that inpaints it is the Mask tool, and the tracing is a matte. */
  addGuide(anchor) {
    const masks = S.preStageMasks(this.state);
    const PICK = t(masks ? "Pick a matte" : "Pick a tracing");
    const TRACE = t(masks ? "Mask a picture" : "Trace a picture");
    openChoicePopover(anchor, {
      title: t(masks ? "Mask" : "Guide"),
      options: [PICK, TRACE],
      sub: (option) => (option === PICK
        ? t("One the ControlNet bench already wrote")
        : masks
          ? t("Choose the picture to change, then matte what changes")
          : t("Choose any picture, then its edges, lines, depth or pose")),
      onPick: (option) => (option === PICK ? this.pickGuide() : this.traceGuide()),
    });
  }

  /** The picker on its Guides tab, stills only — a still is aimed at one
   *  drawing, and a traced clip would be a question this render cannot ask. */
  async pickGuide() {
    const chosen = await openPicker({
      selectionPurpose: "prestage-guide",
      kinds: ["guides", "image"], kind: "guides", only: "image", single: true,
      aspect: this.pickerAspect(),
      capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
    });
    const row = chosen?.[0];
    if (row) this.takeGuideAsPicture(row.path, S.tracingOf(row.path));
  }

  /** A picture, then the bench on it; the bench's send puts the tracing here.
   *  The same door the bench offers when it is opened from the dashboard, so
   *  a tracing arrives by one path whichever way the errand started. */
  async traceGuide() {
    const chosen = await openPicker({
      selectionPurpose: "prestage-trace-guide",
      kinds: ["image", "renders"], kind: "image", only: "image", single: true,
      aspect: this.pickerAspect(),
      capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
    });
    const row = chosen?.[0];
    if (!row) return;
    const masks = S.preStageMasks(this.state);
    openControl({
      source: { path: row.path, kind: "image" },
      // A mask is a matte, so the bench opens on the one tracing that makes one.
      ...(masks ? { op: "matte" } : {}),
      targets: [{
        id: "pre", kinds: ["image"],
        label: t(masks ? "Inpaint under it" : "Aim the still at it"),
        does: masks
          ? t("Repaints the white of the matte over Picture 1 and keeps the rest.")
          : t("Loads the ControlNet branch that reads it."),
        closeOnSend: true,
        take: (result) => this.takeGuideAsPicture(result.path, result.opId ?? null),
      }],
    });
  }

  /** The guide a loaded branch reads, drawn as what it is: not a picture.
   *
   *  No `@handle` — the prompt cannot cite it, and a handle on the chip would
   *  invite exactly the sentence the compile refuses. It says which tracing it
   *  is instead, and where the branch file has not been picked it says that,
   *  with the weights popover one click away rather than a refusal at Render. */
  requestReferenceRemoval(ref, init = false) {
    const state = this.state;
    return removeReferenceFiles({
      label: ref.filename, files: [ref.filename],
      isCurrent: () => !this.destroyed && this.state === state,
      keepPaths: () => referenceMediaPaths(state),
      detach: () => {
        if (init ? state.init !== ref : !state.refs.includes(ref)) return false;
        if (init) state.init = null;
        else state.refs = state.refs.filter(item => item !== ref);
        this.commit();
      },
    });
  }

  renderGuideChip(ref) {
    const control = S.PRESTAGE_REFS[this.state.arch]?.control ?? {};
    const tracing = ref.guide ?? S.tracingOf(ref.filename);
    const untrained = tracing && !(control.tracings ?? []).includes(tracing);
    // A mask loads nothing, so there is no file to be missing — and what it
    // is drawn over is Picture 1, which the chip says rather than "aimed".
    const masks = S.preStageMasks(this.state);
    const unloaded = !masks && !this.state.models[this.state.arch]?.control;
    return el("div", {
      class: `mmc-asset${unloaded || untrained ? " mmc-asset-offshape" : ""}`,
      title: masks
        ? (untrained
          ? t("This is not a matte. The white of it is repainted over Picture 1 all "
            + "the same, whatever it is a picture of.")
          : t("Picture 1 is repainted under the white of this matte; the rest of it "
            + "is kept. The prompt says what goes there."))
        : unloaded
        ? t("No ControlNet file is picked, so this guide cannot load. Click the label "
          + "to choose it in the weights.")
        : untrained
          ? t("The ControlNet was trained on {list} — this tracing is none of them, "
            + "so the render will follow it loosely if at all.",
            { list: (control.tracings ?? []).join(", ") })
          : t("The render is aimed at this drawing. The prompt says what things are; "
            + "the guide says where they go."),
    }, [
      swappable(
        el("img", { class: "mmc-asset-thumb", alt: ref.filename,
                    src: viewUrl(ref.filename, { preview: true, crop: ref.crop ?? null }) }),
        { title: t(masks ? "Pick a different matte" : "Pick a different tracing"),
          onclick: () => this.pickGuide() },
      ),
      el("span", { class: "mmc-asset-handle", text: t(masks ? "mask" : "guide") }),
      projectReferenceBadge(ref.filename),
      this.cropMark(ref),
      unloaded
        ? el("button", {
            class: "mmc-asset-role mmc-asset-role-pick",
            text: t("pick ControlNet"),
            onclick: (event) => this.row.openWeights(event.currentTarget),
          })
        : el("span", { class: "mmc-asset-role", text: tracing ? t(tracing) : t("drawing") }),
      el("button", {
        class: "mmc-asset-x", text: "✕", title: t(masks ? "Remove the mask" : "Remove the guide"),
        onclick: () => this.requestReferenceRemoval(ref),
      }),
    ]);
  }

  /** Point a style reference at a different image, keeping its handle — the
   *  prompt cites it by handle, and a re-add would renumber. */
  async replaceRef(ref) {
    const chosen = await openPicker({
      selectionPurpose: "prestage-replace-reference",
      kinds: ["image", "renders"], kind: "image", only: "image", single: true,
      aspect: this.pickerAspect(),
      plate: this.plateSpec(),
      capacity: () => ({ used: 0, max: 1, filesLeft: 1 }),
    });
    const picked = chosen?.[0];
    if (!picked || picked.path === ref.filename) return;
    applyPick(ref, picked);
    S.dropMods(ref);
    this.commit();
  }

  /** The canvas's shape, for the picker's framing editor to offer as a lock. */
  pickerAspect() {
    const { width, height } = S.resolvedPreStage(this.state, this.sourceSize());
    return width && height ? { ratio: width / height, label: t("canvas") } : null;
  }

  /** The picture editor on a chip — the init's or a reference's: the same
   *  `picture.editPicture` the Creator's chips open, folded the same way. The
   *  canvas is offered as the lock, unless this picture is what sets it. */
  async cropChip(chip) {
    const canvas = S.resolvedPreStage(this.state, this.sourceSize());
    const donor = S.preStageSourceAsset(this.state);
    let answer;
    try {
      answer = await editPicture({ ...chip, kind: "image" }, {
        plate: this.plateSpec(),
        aspect: donor === chip ? null
          : { ratio: canvas.width / canvas.height, label: t("canvas") },
      });
    } catch (error) {
      return this.flash(error);
    }
    if (!answer) return;
    applyPick(chip, asPick(answer));
    S.dropMods(chip);
    this.commit();
  }

  /** The plate spec the pre-stage's pictures are cut against: the family's
   *  own where it declares one, the plain one otherwise — see `S.plateSpec`. */
  plateSpec() {
    const { width, height } = S.resolvedPreStage(this.state, this.sourceSize());
    return S.plateSpec(this.state, { width, height });
  }

  /** The crop mark a chip wears: faint until a framing is set, blue after —
   *  the scissors' idiom on the Creator's chips. */
  cropMark(chip) {
    const label = [chip.panels?.[0]?.cut ? t("cut out") : "", cropLabel(S.cropOf(chip))]
      .filter(Boolean).join(" · ");
    return el("button", {
      class: `mmc-pl-cut mmc-asset-scissors mmc-asset-edit${label ? " on" : ""}`,
      "aria-pressed": String(Boolean(label)),
      title: label
        ? t("{framing} — press to change the framing", { framing: label })
        : t("Used whole — press to crop, turn or mirror it, or cut the subject out"),
      onclick: (event) => { event.stopPropagation(); this.cropChip(chip); },
    }, [icon("edit", 12)]);
  }

  async manageLoras(entry = null) {
    await openLoras({ state: this.state, checkpointModes: false, scope: "prestage",
                      family: S.preStageFamilyId(this.state.arch),
                      unified: true, viewContext: "loras:prestage",
                      reveal: entry?.name ?? null, onChange: () => this.commit() });
    this.commit();
  }

  /** Try another file in this LoRA's slot. See `state.replaceLora`. */
  async swapLora(entry) {
    await openLoras({
      state: this.state, checkpointModes: false, scope: "prestage",
      family: S.preStageFamilyId(this.state.arch),
      swapping: entry.name, onChange: () => this.commit(),
    });
    this.commit();
  }

  /** Measure the picture the canvas follows, so the aspect pill can show its
   *  shape. Not always the init image — on an edit family it is the first
   *  reference; see `S.preStageSource`. */
  probeInit() {
    for (const name of this.measurable()) {
      if (!name || this.sizes.has(name)) continue;
      const probe = new Image();
      probe.onload = () => {
        this.sizes.set(name, { width: probe.naturalWidth, height: probe.naturalHeight });
        this.render();
      };
      probe.src = viewUrl(name);
    }
  }

  /** Which pictures this editor needs the shape of: the one the canvas
   *  follows. The references used to be measured too, to warn when one's shape
   *  disagreed with the canvas — Krea 2's adapters were trained on pairs that
   *  agreed — but the Krea 2 Edit V2 path fits each picture to the output's grid
   *  the way its training did, so a mismatch is no longer worth a word. */
  measurable() {
    return [S.preStageSource(this.state)];
  }

  /** The measured size of that picture, or null while it is still loading. */
  sourceSize() {
    const source = S.preStageSourceAsset(this.state);
    return source ? S.framedSize(this.sizes.get(source.filename), source.crop) : null;
  }

  flash(message) {
    this.notice = message;
    this.render();
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { this.notice = null; this.render(); }, 6000);
  }

  // ---- render ----------------------------------------------------------------


  /** The still this editor is about to make. No seconds: a still has no length,
   *  and the shell's frame draws what it is given. See `CreatorEditor.frame`. */
  frame() {
    const { width, height } = S.resolvedPreStage(this.state, this.sourceSize());
    return { width, height };
  }

  /** What the empty prompt box says, which is not one sentence for every
   *  family: what `@` names is a reference on Krea 2 and the picture the
   *  instruction is about on an edit family — Krea 2 too, while General Edit
   *  reads its pictures. Re-read on every render, because the arch pill and the
   *  adapter can move under it. */
  placeholder() {
    const refs = S.PRESTAGE_REFS[this.state.arch] ?? {};
    if (!refs.reads) {
      return t("Describe the image. These models were trained on long, detailed "
             + "natural-language prompts.");
    }
    return S.preStageEditable(this.state)
      ? t("Describe the image, naming the attached pictures with @. Click a "
        + "picture's label to edit that picture in place instead.")
      : t("Describe the image. These models were trained on long, detailed "
        + "natural-language prompts. Use @ to name a reference.");
  }

  /** The same placeholder in two halves for the simple view — the ask, then
   *  what the box answers to, as a helper line under it. The Creator's box
   *  carries its pair from birth (`PromptBox`); this one's changes with the
   *  arch pill, so it is written on every render. */
  ghost() {
    const refs = S.PRESTAGE_REFS[this.state.arch] ?? {};
    // No cast and no atlas from this box — see the hooks above — so the
    // helper names only what `/` offers here, and nothing where the arch reads
    // no pictures at all.
    if (!refs.reads) {
      return { ask: t("Describe the image"),
               openings: t("Long, detailed natural language — these models were trained on it") };
    }
    return S.preStageEditable(this.state)
      ? { ask: t("Describe the image"),
          openings: t("@ names an attached picture · click its label to edit it in place · / brings in files") }
      : { ask: t("Describe the image"),
          openings: t("@ names a reference · / brings in files") };
  }

  render() {
    const state = this.state;
    // The seed moved, or a reference came or went: the box repaints what the
    // seed chooses and which names are chips, as the Creator's does.
    this.prompt.refresh();
    this.prompt.root.dataset.placeholder = this.placeholder();
    const ghost = this.ghost();
    this.prompt.root.dataset.ask = ghost.ask;
    this.prompt.root.dataset.openings = ghost.openings;
    this.railHost.replaceChildren(this.renderRail());
    this.renderExpand();
    this.syncPrompt();
    this.refinePanel.render();
    const chips = [
      ...(state.init ? [this.renderInitChip()] : []),
      // Numbered among the pictures the render counts, so a guide a branch
      // reads takes no `<imageN>` from the ones after it.
      ...state.refs.map((ref) => this.renderRefChip(ref, S.preStageCountedRefs(state).indexOf(ref))),
    ];
    // A still's screens, under its pictures — see the Creator's row.
    const screens = screenChips({ state, commit: () => this.commit(),
                                  pick: (kind) => this.pickScreenContent(kind) });
    this.assetsHost.replaceChildren(
      ...(chips.length ? [keepScroll(el("div", { class: "mmc-assets" }, chips))] : []),
      ...(screens ? [screens] : []));
    this.renderCastShelf();
    // The arch's pins go on before the row is read — and, since one stack
    // serves every arch on this node, a pin made for another arch comes off.
    if (settlePins(state, S.preStageFamilyId(state.arch))) this.onCommit?.();
    this.loraHost.replaceChildren(...(state.loras.length ? [this.renderLoras()] : []));
    this.pillsHost.replaceChildren(this.renderPills());
    // A screen the prompt never says the place of, which `compile_prestage`
    // refuses — said as it is typed, the way the Creator says it.
    const uncited = uncitedScreens(state);
    this.noticeHost.replaceChildren(
      ...(this.notice ? [this.notice instanceof Error
        ? renderDiagnostic(el("div", { class: "mmc-warn", role: "status" }), this.notice,
          { action: "Could not edit the reference image." })
        : el("div", { class: "mmc-warn", text: localizeDiagnostic(this.notice) })] : []),
      ...(uncited ? [el("div", { class: "mmc-warn", text: uncited })] : []));
    // The expanded editor has no sampler widgets. Its LoRA manager still
    // edits the same stack, so keep the pill in the same lower control area.
    const io = this.widgetIO();
    const applied = state.loras.filter(row => row?.name && row.enabled !== false && Number(row.strength ?? 1) !== 0).length;
    const loraPill = el("button", {
      class: "mmc-pill", type: "button", "data-prestage-loras": "",
      title: t("Manage the LoRAs patched onto the image model. Krea LoRAs train on RAW and apply on Turbo too."),
      onclick: () => this.manageLoras(),
    }, [icon("effect", 16), el("span", { text: t("Add LoRA") }),
      el("span", { class: "mmc-pill-sub", text: String(applied) })]);
    this.samplingHost.replaceChildren(this.samplingWidgets ? samplingBar({
      ...this.row.samplingOptions(this.samplingWidgets),
      ...io,
      set: (name, value) => { this.widgetIO().set(name, value); this.render(); },
      perSegment: false,
      afterCfg: [loraPill],
      turbo: this.row.renderTurbo(),
      trailing: [
        // The DLSS 5 refiner over the still, with the processing scale a still
        // can afford and a clip cannot.
        neuralPill({ target: this.state, commit: () => this.commit(), still: true,
                     geometry: () => S.resolvedPreStage(this.state, this.sourceSize()),
                     picture: () => stageSource(this.stage?.result) }),
        this.row.renderWeightsPill(),
      ],
    }) : el("div", { class: "mmc-pills" }, [loraPill]));
    this.sheetEditor?.render();
    // Whoever else draws this row off the same blob — the chat room's gear —
    // and has to follow it. See `CreatorEditor.render`.
    this.onRender?.();
  }

  /** The way into the window, always there and lit once the text no longer
   *  fits. See `CreatorEditor.renderExpand`. */
  renderExpand() {
    if (!this.onFace) return;
    this.expandHost.replaceChildren(el("button", {
      class: `mmc-expand${this.overflowing ? " on" : ""}`,
      title: this.overflowing
        ? t("This prompt is longer than the node can show. Open it in a window.")
        : t("Open this still in a window — the prompt, its init image, references and LoRAs."),
      onclick: () => this.openEditor({ caret: "end" }),
    }, [icon("expand", 14)]));
  }

  /** See `CreatorEditor.onPromptOverflow`: the window takes the caret the once,
   *  and not again until the text has fitted and outgrown the box afresh. */
  onPromptOverflow(over) {
    if (!this.onFace || over === this.overflowing) return;
    this.overflowing = over;
    this.renderExpand();
    if (!over) {
      this.overflowWaived = false;
      return;
    }
    if (this.sheet || this.overflowWaived) return;
    if (document.activeElement !== this.promptBox) return;
    this.openEditor({ caret: "end" });
  }

  /**
   * The whole still, in a window — the same body, full size. See
   * `CreatorEditor.openEditor`: a second editor over the same state, because
   * the face's root is a ComfyUI DOM widget and cannot be re-parented into an
   * overlay. The arch pill goes with it, so the architecture can be changed
   * from either place; the sampler row and the stage stay on the node.
   */
  openEditor({ caret = null } = {}) {
    if (this.sheet) return;
    if (this.sheetEditor && (this.sheetEditor.destroyed || this.sheetEditor.state !== this.state)) {
      this.sheetEditor.destroy();
      this.sheetEditor = null;
    }
    const editor = this.sheetEditor ?? new PreStageEditor({
      state: this.state,
      onCommit: () => { this.onCommit?.(); this.render(); },
      archPill: this.archPill,
      refineTarget: this.refineTarget,
    });
    editor.mmcRetainRefineWhileHidden = true;
    // See `CreatorEditor.openEditor`: a control in the window that writes
    // through an owner's callback re-renders the *face*, so the face redraws
    // the window or it draws a stale answer to a click that worked.
    this.sheetEditor = editor;
    this.sheet = openEditorSheet({
      title: () => t("Still"),
      subtitle: () => t("Prompt, init image, {noun} and LoRAs. The sampler stays on the node.",
                  { noun: t(S.PRESTAGE_REFS[this.state.arch]?.noun?.[1] ?? "style references") }),
      content: [editor.root],
      onClose: () => {
        this.sheet = null;
        this.overflowWaived = this.overflowing;
        if (!this.destroyed) this.render();
      },
    });
    // The box is a contenteditable now, so the caret is a range rather than an
    // index — `focusEnd` is the same call the Creator's window makes.
    if (caret === "end") focusEnd(editor.prompt.root);
    else editor.prompt.root.focus();
  }

  /** What the rail's picture tool says it will do, which is a different
   *  sentence on each of the three architectures — see `S.PRESTAGE_REFS`. */
  refsTitle(refs) {
    if (!refs.reads) {
      return t("{arch} has no local reference conditioning — switch the model pill to "
             + "one that reads pictures.", { arch: S.PRESTAGE_ARCH_LABEL[this.state.arch] });
    }
    const max = S.preStageMaxRefs(this.state);
    if (refs.edit) {
      return t("Up to {max} pictures read by a Krea 2 Edit LoRA, which the adapter pill "
             + "names: Identity Edit puts the person in the last one somewhere new, "
             + "General Edit changes a picture by the instruction. With two, the first "
             + "is the scene and the second the person.", { max });
    }
    if (refs.editsFirst) {
      return max === 1
        ? t("The picture the instruction is about, read by the model beside the "
          + "sentence. Click its label to edit it in place — the canvas follows it "
          + "then. These weights read one — the 2509 and 2511 editions are the ones "
          + "post-trained on three.")
        : t("Up to {max} pictures the model reads beside the sentence, cited by @. "
          + "The render is a new picture on the aspect pill's canvas; click the "
          + "first picture's label to edit that picture in place instead.", { max });
    }
    return t("Up to {max} images whose look this render should carry.", { max });
  }

  renderRail() {
    const refs = S.PRESTAGE_REFS[this.state.arch] ?? { reads: false };
    const tool = (label, iconName, title, onclick) => el("button", {
      class: "mmc-tool", title, onclick,
    }, [el("span", { class: "mmc-tool-icon" }, [icon(iconName)]), el("span", { text: label })]);

    return el("div", { class: "mmc-rail mmc-prestage-rail" }, [
      el("div", { class: "mmc-rail-group" }, [
        ...(this.sheetTool?.() ?? []),
        ...(this.state.arch === "h3still" ? [] : [tool(t("Init image"), "frameIn",
             t("Start from an image instead of noise — img2img. The strength pill says how much of it survives."),
             () => this.setInit(false))]),
        tool(t(refs.editsFirst || refs.edit ? "Pictures" : "Style refs"), "image",
             this.refsTitle(refs),
             () => this.addRefs(false)),
        // The drawing this still is aimed at, where the weights load a branch
        // to read one. Beside Pictures because it is the same gesture — a file
        // lands on the strip — though it is not one of them.
        ...(S.preStageLoadsBranch(this.state) ? [tool(t("Guide"), "pen",
             t("Aim the still at a tracing — its edges, lines, depth or pose. Pick one "
             + "you traced, or trace a picture now."),
             (event) => this.addGuide(event.currentTarget))] : []),
        // The same door on a family that inpaints: the tracing is a matte, and
        // what it is drawn over is Picture 1 (`preStageMasks`).
        ...(S.preStageMasks(this.state) ? [tool(t("Mask"), "pen",
             t("Inpaint: repaint the white of a matte over Picture 1 and keep the rest. "
             + "Pick a matte you made, or mask a picture now."),
             (event) => this.addGuide(event.currentTarget))] : []),
        tool(t("From video"), "video",
             this.state.arch === "h3still"
               ? t("Use a video frame as the first reference picture.")
               : t("Pull a single frame off a video's playhead — as the init image, saved as a PNG in the input folder."),
             () => this.setInit(true)),
        tool(t("Voice cloning"), "audio", t("Make a voice file from a reference audio and your dialogue."),
             event => {
               const anchor = event.currentTarget;
               this.closeVoiceClone?.();
               this.closeVoiceClone = openVoiceClone(anchor, projectOwner(anchor));
             }),
        // A screen in the picture that should show a file of yours: its
        // tracker is one more reference picture, so only where the arch reads
        // pictures at all (`compile_prestage` refuses the rest).
        ...(refs.reads ? [screenTool({
          state: this.state, commit: () => this.commit(),
          pick: (kind) => this.pickScreenContent(kind),
        })] : []),
        tool(t("Contact sheet"), "gallery",
             t("A strip of footage as one picture, so an edit model can be asked about a "
             + "whole shot at once — and the same tool cuts the edited sheet back into "
             + "frames. Hand it a clip to lay one, or a sheet to split one."),
             () => this.contactSheet()),
        // Who is in the picture, as on the video rail: lit while the shelf is
        // up, wearing the head count either way.
        el("button", {
          class: `mmc-tool mmc-tool-cast${this.shelfShown() ? " on" : ""}`,
          title: this.shelfShown()
            ? t("Fold the cast shelf away. Who is in the picture stays as it is.")
            : t("Who is in the picture: somebody from the cast library, or cast here — "
              + "name them once, write @anna in the prompt, and their picture and what "
              + "they wear on this model ride in with them."),
          onclick: () => this.toggleCast(),
        }, [el("span", { class: "mmc-tool-icon" }, [icon("face")]), el("span", { text: t("Cast") }),
            ...((this.state.subjects ?? []).length ? [el("span", {
              class: "mmc-tool-count", text: String((this.state.subjects ?? []).length),
            })] : [])]),
        ...(this.refineTarget ? [refineButton({
          run: (options) => this.refine(options),
          family: () => this.refineTarget().family,
          activity: refineActivity(this.state, "prompt"),
          title: t("Rewrite this prompt into a full description of the picture, keeping "
                 + "everything you wrote and expanding it."),
        })] : []),
        ...(this.clearTool?.() ?? []),
        tool(t("Presets"), "star",
             t("Save this setup so you can put it back, or apply one you saved before"),
             () => openPresetLibrary({ target: this.presetTarget?.() ?? null })),
        // What this ComfyUI has already made, as on the shot's rail — and the
        // way to a still's back, where its prompt and settings are.
        tool(t("Gallery"), "gallery",
             t("Browse finished stills and renders — attach one as a picture, or turn "
             + "one over to copy its prompt or put its settings back on this node"),
             () => this.openGallery()),
      ]),
    ]);
  }

  renderInitChip() {
    const init = this.state.init;
    return el("div", { class: "mmc-asset mmc-tag-0", "data-prestage-init": "", title: init.filename }, [
      // Straight back into the same picker the tool opens, which already keeps
      // the denoise you dialled in — the whole point of swapping the still is
      // to see the settings you have against a different picture.
      swappable(
        el("img", { class: "mmc-asset-thumb", alt: init.filename,
                    src: viewUrl(init.filename, { preview: true, crop: init.crop ?? null }) }),
        { title: t("Pick a different init image — the denoise stays"), onclick: () => this.setInit(false) },
      ),
      el("span", { class: "mmc-asset-handle", text: t("init") }),
      projectReferenceBadge(init.filename),
      this.cropMark(init),
      el("button", {
        class: "mmc-ghost",
        style: { fontSize: "11px" },
        title: t("How much of the render is new. 1.00 ignores the init entirely; low values keep its "
               + "composition and only restyle. Click to step down, right-click to step up."),
        text: init.denoise.toFixed(2),
        onclick: () => {
          init.denoise = Math.max(S.PRESTAGE_MIN_DENOISE, Math.round((init.denoise - 0.05) * 100) / 100);
          this.commit();
        },
        oncontextmenu: (event) => {
          event.preventDefault();
          init.denoise = Math.min(1, Math.round((init.denoise + 0.05) * 100) / 100);
          this.commit();
        },
      }),
      el("button", {
        class: "mmc-asset-x", text: "✕", title: t("Remove the init image"),
        onclick: () => this.requestReferenceRemoval(init, true),
      }),
    ]);
  }

  renderRefChip(ref, slot = 0) {
    if (ref === S.preStageLiftedGuide(this.state)) return this.renderGuideChip(ref);
    const refs = S.PRESTAGE_REFS[this.state.arch] ?? {};
    // What this picture is *for*, in the family's own words. On an edit family
    // nothing here is a style input: the first slot is the picture being
    // changed, and the rest are pictures the instruction names — so they wear
    // the label the encoder itself writes in front of them, which is also the
    // string the prompt cites them by. "style" is Krea 2's answer and Krea 2's
    // alone, where what an attached image contributes really is its look.
    // The first slot on an edit family is the one picture whose role is a
    // decision rather than a fact: it can be the thing being changed in place.
    // So there it is a button; everywhere else it keeps its usual label.
    // A guide is never the picture being edited: it is the drawing the render
    // is aimed at, so the slot it happens to sit in does not make it a subject.
    const guide = ref.role === "guide";
    // A guide these weights were never post-trained on. Not a refusal — the
    // file is a picture and the encoder will read it as one — but the render
    // will be *of* the drawing rather than aimed at it, which is worth saying
    // where the drawing is.
    const untrained = guide && ref.guide
      && !(refs.nativeControl ?? []).includes(ref.guide);
    // The first plain picture on an edit family carries the switch: cited like
    // the rest, or the one edited in place.
    const owner = (this.state.subjects ?? []).find((subject) => S.subjectFiles(subject).includes(ref.handle));
    const editable = S.preStageEditable(this.state);
    const edits = editable && !this.state.init
      && ref === (S.preStageCameraSource(this.state) ?? S.preStageEditableRef(this.state));
    const editing = S.preStageEditsFirst(this.state);
    const role = guide
      ? t("guide")
        : edits && editing
          ? t("editing")
          : owner
            ? t("{who}'s", { who: owner.handle })
          // Cited the way the Krea 2 prompt writes it — see `still.REFS_CITATION`.
          : refs.edit
            ? t("image {n}", { n: slot + 1 })
            : editable
              ? t("Picture {n}", { n: slot + 1 })
              : t(refs.noun?.[0] ?? "style reference");
    // Past the cap, and drawn rather than dropped: the blob keeps every
    // reference it was given so the compile is the one place that decides, and
    // a chip that vanished when the edition pill moved would take two pictures
    // with it and say nothing. See `parsePreStage`.
    const refused = slot >= S.preStageMaxRefs(this.state);
    return el("div", {
      class: `mmc-asset mmc-tag-${S.tagIndex(ref.handle)}`
             + (refused ? " mmc-asset-refused"
                : untrained ? " mmc-asset-offshape" : ""),
      title: refused
        ? t("This render will be refused: {arch} reads {max} of these, and this is "
          + "the one past it. Remove it, or move the edition pill.",
          { arch: S.PRESTAGE_ARCH_LABEL[this.state.arch], max: S.preStageMaxRefs(this.state) })
        : untrained
          ? t("These weights follow a depth, edge or pose map — this tracing is none "
            + "of the three, so it will be read as a picture of a drawing rather "
            + "than as a guide to aim at.")
          : ref.filename,
    }, [
      swappable(
        el("img", { class: "mmc-asset-thumb", alt: ref.filename,
                    src: viewUrl(ref.filename, { preview: true, crop: ref.crop ?? null }) }),
        {
          title: t("Swap the file behind @{handle} — the handle stays, so the prompt still fits.",
                   { handle: ref.handle }),
          onclick: () => this.replaceRef(ref),
        },
      ),
      // The name is the door, as on the shot's chips: click it, get the card
      // that holds everything about this picture. See `openReferenceSheet`.
      el("button", {
        class: "mmc-asset-handle mmc-asset-door",
        title: t("Open @{handle} — what it is a reference to, and everything else about it",
                 { handle: ref.handle }),
        text: `@${ref.handle}`,
        onclick: (event) => this.openReferenceSheet(event.currentTarget, ref),
      }),
      projectReferenceBadge(ref.filename),
      this.cropMark(ref),
      // What this picture is *for*, which is not the same on every arch: a
      // style reference on Krea 2, and on an edit family the first slot is the
      // picture being changed while the rest are cited beside it.
      edits
        ? el("button", {
            class: `mmc-asset-role mmc-asset-role-pick${editing ? " on" : ""}`,
            text: role,
            title: editing
              ? t("Editing this picture in place: the canvas follows its shape and "
                + "the render is fitted to it. Click to make it a reference like the "
                + "others — cited as Picture 1, drawn beside on the aspect pill's canvas.")
              : t("A reference: the model reads it beside the sentence, and the aspect "
                + "pill sets the canvas. Click to edit this picture in place instead."),
            onclick: () => {
              this.state.edit_first = !this.state.edit_first;
              // The compiler promotes the first plain picture, which may
              // otherwise be a guide. Only an explicit edit opts into moving
              // this picture; loading a reference pool keeps its order.
              if (this.state.edit_first) {
                this.state.refs = [ref, ...this.state.refs.filter((r) => r !== ref)];
              }
              this.commit();
            },
          })
        : el("span", { class: "mmc-asset-role", text: role }),
      el("button", {
        class: "mmc-asset-x", text: "✕", title: t("Remove @{handle}", { handle: ref.handle }),
        onclick: () => this.requestReferenceRemoval(ref),
      }),
    ]);
  }

  /**
   * Everything about one attached picture, opened from its name — the card the
   * shot's chips open (`CreatorEditor.openReferenceSheet`), holding the rows a
   * still has an answer to.
   *
   * Fewer rows than the shot's, and that is the model rather than an
   * omission: a still's picture has no soundtrack and no trim, and no family
   * here encodes a reference at a size of its choosing, so the shot's "detail"
   * row is a note that says so instead of a switch that would do nothing.
   */
  openReferenceSheet(anchor, ref) {
    const pop = el("div", { class: "mmc-pop mmc-refsheet" });
    const opens = (label, title, run, danger = false) => el("button", {
      class: `mmc-refsheet-go${danger ? " danger" : ""}`,
      title, text: label,
      onclick: () => { close(); run(); },
    });
    // Rebuilt after every pick: a commit redraws the chips, and the marks in
    // here are the only state left to keep true. See the shot's card.
    const paint = () => {
      const state = this.state;
      const refs = S.PRESTAGE_REFS[state.arch] ?? {};
      const slot = S.preStageCountedRefs(state).indexOf(ref);
      const editable = S.preStageEditable(state);
      const cited = refs.edit ? t("image {n}", { n: slot + 1 })
        : editable ? t("Picture {n}", { n: slot + 1 })
        : t(refs.noun?.[0] ?? "style reference");
      const rows = [];
      // The one decision a still's picture carries: cited beside the sentence,
      // or the picture changed in place. Offered where the chip offers it —
      // the first plain picture on a family that edits, with no init image.
      if (editable && !state.init && ref === (S.preStageCameraSource(state) ?? S.preStageEditableRef(state))) {
        const editing = S.preStageEditsFirst(state);
        const pick = (key) => {
          if ((key === "editing") === editing) return;
          state.edit_first = key === "editing";
          if (state.edit_first) state.refs = [ref, ...state.refs.filter((r) => r !== ref)];
          this.commit();
          paint();
        };
        rows.push(el("div", { class: "mmc-refsheet-row" }, [
          el("span", {
            class: "mmc-refsheet-name", text: t("attached as"),
            title: t("A reference is read beside the sentence and the aspect pill sets the "
                   + "canvas. Editing changes this picture in place: the canvas follows its "
                   + "shape and the render is fitted to it."),
          }),
          el("div", { class: "mmc-refsheet-opts" },
            [["reference", cited], ["editing", t("editing")]].map(([key, label]) => el("button", {
              class: "mmc-refsheet-opt",
              "aria-checked": String((key === "editing") === editing),
              onclick: () => pick(key),
            }, [el("span", { text: label })]))),
        ]));
      } else {
        rows.push(el("div", { class: "mmc-refsheet-row mmc-refsheet-len" }, [
          el("span", { class: "mmc-refsheet-name", text: t("attached as") }),
          el("span", { class: "mmc-refsheet-note", text: cited }),
        ]));
      }
      rows.push(el("div", { class: "mmc-refsheet-row mmc-refsheet-len" }, [
        el("span", { class: "mmc-refsheet-name", text: t("detail") }),
        el("span", { class: "mmc-refsheet-note", text:
          t("Read at the size {arch} takes its pictures at — a still has no match or "
          + "max to choose between.", { arch: S.PRESTAGE_ARCH_LABEL[state.arch] }) }),
      ]));

      const said = [cropLabel(S.cropOf(ref)), ref.panels?.[0]?.cut ? t("cut out") : ""]
        .filter(Boolean);
      pop.replaceChildren(
        el("div", { class: "mmc-pop-title mmc-refsheet-head" }, [
          el("span", { class: `mmc-refsheet-handle mmc-tag-${S.tagIndex(ref.handle)}`,
                       text: `@${ref.handle}` }),
          el("span", { class: "mmc-refsheet-file", text: ref.filename }),
        ]),
        ...rows,
        el("div", { class: "mmc-refsheet-foot" }, [
          opens(said.join(" · ") || t("Edit…"),
                t("Crop this picture to the part that is the reference, turn or mirror "
                + "it, and lift the subject off its background. The file stays whole; "
                + "what is set here is kept on @{handle} and applied when the render "
                + "reads it.", { handle: ref.handle }),
                () => this.cropChip(ref)),
          opens(t("Cite"),
                t("Write @{handle} into the prompt, where the sentence can say what to "
                + "do with it.", { handle: ref.handle }),
                () => this.citeName(ref.handle)),
          opens(t("Swap file"),
                t("Swap the file behind @{handle} — the handle stays, so the prompt still fits.",
                  { handle: ref.handle }),
                () => this.replaceRef(ref)),
          opens(t("Remove"), t("Remove @{handle}", { handle: ref.handle }), () => this.requestReferenceRemoval(ref), true),
        ]),
      );
    };

    paint();
    document.body.appendChild(pop);
    placeNear(pop, anchor);
    const close = dismissable(pop);
  }

  renderLoras() {
    // No targets: the PreStage's image models have one DiT each, so "which
    // checkpoint does this LoRA claim" is not a question here — the same
    // reason the manager drops the mode row for them.
    return loraBlock(this.state, {
      targets: null,
      pinTo: S.preStageFamilyId(this.state.arch),
      onPinChange: () => this.commit(),
      onToggle: (entry) => { S.toggleLora(this.state, entry.name); this.commit(); },
      onManage: (entry) => this.manageLoras(entry),
      onSwap: (entry) => this.swapLora(entry),
      onRemove: (entry) => { S.removeLora(this.state, entry.name); this.commit(); },
    });
  }

  renderPills() {
    const state = this.state;
    const geometry = S.resolvedPreStage(state, this.sourceSize());

    const archPill = this.archPill?.() ?? el("span");

    const aspectPill = el("button", {
      class: "mmc-pill",
      disabled: geometry.fromImage || undefined,
      title: geometry.fromImage
        ? t("The aspect follows the picture this render starts from — the resolution "
          + "pill still sets the scale.")
        : t("Aspect Ratio"),
      onclick: (event) => this.openAspect(event.currentTarget),
    }, geometry.fromImage
      ? [aspectGlyph(geometry.ratio, PILL_GLYPH), el("span", { class: "mmc-pill-sub", text: t("from image") })]
      : [aspectGlyph(geometry.ratio, PILL_GLYPH), el("span", { text: state.aspect })]);

    const resPill = el("button", {
      class: "mmc-pill",
      title: t("This model's {edge} ceiling — wide ratios trade the short edge down to hold the area.",
        { edge: S.preStageCanvas(state.arch).max_short_edge }),
      onclick: (event) => this.openResolution(event.currentTarget),
    }, [
      icon("res", 16),
      el("span", { text: `${state.short_edge}p` }),
      el("span", { class: "mmc-pill-sub", text: imageResolutionLabel(geometry.width, geometry.height) }),
    ]);

    const pills = [archPill, aspectPill, resPill];
    if (state.arch === "minimax") pills.push(...preStageAngleControls(this));

    if (state.arch === "ideogram4") {
      // Ideogram's speed axis. The preset owns the schedule shape as well as
      // the step count, which is why this is a preset pill and not a slider.
      pills.push(el("button", {
        class: "mmc-pill",
        title: t(QUALITY_TITLE[state.quality]),
        onclick: (event) => openChoicePopover(event.currentTarget, {
          title: t("Ideogram preset"),
          options: [...S.PRESTAGE_IDEOGRAM_QUALITIES],
          value: state.quality,
          onPick: (picked) => {
            state.quality = picked;
            this.commit();
          },
        }),
      }, [icon("steps", 16), el("span", { text: `${state.quality} · ${S.PRESTAGE_IDEOGRAM_STEPS[state.quality]}` })]));
    }

    // The reference layout, and only where there is a reference to lay out and
    // a layout to pick. Krea 2's base weights read none: core hands the DiT no
    // default method because it never learned one, and every way of reading a
    // reference on this model is a LoRA. The published adapters disagree about
    // the layout and neither disagreement is an error, so the pill is where
    // that is said. Qwen Image Edit declares no methods and gets no pill — its
    // base weights read references, so core's detection already gives them the
    // layout they were trained with.
    // Which release of the Qwen edit weights is loaded, because nothing in the
    // file says and the answer decides how many pictures they read. A pill
    // rather than a filename guess alone: the guess is right for a file that
    // kept its published name and has nothing to go on for one that did not.
    if (S.PRESTAGE_REFS[state.arch]?.editions) {
      const max = S.preStageMaxRefs(state);
      pills.push(el("button", {
        class: "mmc-pill",
        title: t("Which Qwen-Image-Edit release this checkpoint is. It is not in the "
               + "file — only the filename hints at it — and it decides how many "
               + "pictures the weights were post-trained to read: one on the first "
               + "edition, three on 2509 and 2511."),
        onclick: (event) => openChoicePopover(event.currentTarget, {
          title: t("Edition"),
          options: Object.keys(S.PRESTAGE_EDITIONS),
          value: state.edition,
          onPick: (picked) => { state.edition = picked; this.commit(); },
        }),
      }, [icon("weights", 16), el("span", { text: state.edition }),
          el("span", { class: "mmc-pill-sub",
                       text: t(max === 1 ? "{count} ref" : "{count} refs", { count: max }) })]));
    }

    // Which entry in the stack reads the references, on the family where one
    // has to. Named and not counted: a stack holding a style LoRA and nothing
    // that reads pictures is the same silent failure as an empty one, and this
    // pill is where the difference is said out loud.
    const refsDecl = S.PRESTAGE_REFS[state.arch];
    if (refsDecl?.adapter && state.refs.length) {
      const stack = (state.loras ?? [])
        .filter((entry) => entry?.name && entry.enabled !== false)
        .map((entry) => entry.name);
      const named = state.ref_lora && stack.includes(state.ref_lora);
      const kind = S.preStageRefKind(state);
      const label = kind ? refsDecl.edit?.labels?.[kind] : null;
      pills.push(el("button", {
        class: `mmc-pill${named && kind ? "" : " missing"}`,
        title: named && kind
          ? (kind === "identity"
            ? t("Krea 2 Identity Edit reads these references: it puts the person in the "
              + "last picture somewhere new. It is not a general editor — removals and "
              + "recolours want General Edit.")
            : t("Krea 2 General Edit reads these references: it changes a picture by the "
              + "instruction. Click the first picture's label to edit it in place."))
          : named
            ? t("{name} is not a Krea 2 Edit LoRA by its name, and those are the only "
              + "ones that read references here. The render is refused until one is "
              + "picked.", { name: state.ref_lora })
            : state.ref_lora
              ? t("{name} is named as the reference adapter but is no longer in the "
                + "stack. The render is refused until one is picked.", { name: state.ref_lora })
              : t("These references will not render: Krea 2 reads them only through a "
                + "Krea 2 Edit LoRA, and none is named. Add krea2_identity_edit_v2 or "
                + "krea2_general_edit_v2 to the stack and pick it here."),
        onclick: (event) => openChoicePopover(event.currentTarget, {
          title: t("Reference adapter"),
          options: stack,
          value: named ? state.ref_lora : null,
          onPick: (picked) => { state.ref_lora = picked; this.commit(); },
        }),
      }, [icon("model", 16), el("span", {
        text: named ? loraBase({ name: state.ref_lora }) : t("no adapter"),
      }), ...(named && label ? [el("span", { class: "mmc-pill-sub", text: t(label) })] : [])]));
    }

    // The last picture's two dials, once there is an edit LoRA to default
    // them from: where it sits — pinned onto the output's layout, which is how
    // both LoRAs were trained, or beside it, which keeps who is in it and lets
    // go of where — and how hard it is held to. Both show the LoRA's own
    // default for this many pictures until somebody moves them.
    const dials = S.preStageRefDials(state);
    if (dials && state.refs.length) {
      const edit = refsDecl.edit;
      const placeText = { aligned: t("pinned"), beside: t("beside") };
      pills.push(el("button", {
        class: "mmc-pill",
        title: t("Where the person — the last picture, or the only one — sits for the model. "
               + "Pinned keeps the photo's framing and layout, how the LoRAs were trained; "
               + "beside keeps who they are and lets the scene and pose go. With a scene "
               + "and a person, the scene stays pinned."),
        onclick: (event) => openChoicePopover(event.currentTarget, {
          title: t("Reference placement"),
          options: [...edit.placements],
          label: (option) => placeText[option] ?? option,
          value: dials.place,
          onPick: (picked) => { state.ref_place = picked; this.commit(); },
        }),
      }, [icon("image", 16), el("span", { text: placeText[dials.place] ?? dials.place })]));
      pills.push(stepperPill({
        value: dials.boost, min: edit.boost.min, max: edit.boost.max, step: edit.boost.step,
        width: "52px",
        title: t("Likeness — how hard the render holds to the last picture. Higher pulls "
               + "the face and look harder toward it; lower loosens it. The default is the "
               + "Krea 2 Edit card's for this LoRA."),
        format: (n) => t("likeness {value}", { value: n.toFixed(2) }),
        onChange: (next) => { state.ref_boost = next; this.commit(); },
      }));
    }

    if (state.init) {
      pills.push(stepperPill({
        value: state.init.denoise, min: S.PRESTAGE_MIN_DENOISE, max: 1, step: 0.05, width: "52px",
        title: t("img2img strength — how much of the render is new. 1.00 ignores the init entirely; "
               + "low values keep its composition and only restyle."),
        format: (n) => t("img {value}", { value: n.toFixed(2) }),
        onChange: (next) => { state.init.denoise = next; this.commit(); },
      }));
    }

    // How hard the ControlNet branch pulls, while a guide is on the still.
    // The Shot's guide pill (`guide.js`) in shape — a lit "guide" head and the
    // stops — so the two read as one control; the head is not a switch here,
    // because the drawing is: taking it off renders without the branch.
    if (S.preStageBranchGuide(state)) {
      const strength = state.guide?.strength ?? S.PRESTAGE_GUIDE_STRENGTH;
      pills.push(el("div", {
        class: "mmc-pill mmc-guide-on",
        title: t("The render is aimed at the guide on the strip. Remove it there to "
               + "render without the ControlNet."),
      }, [icon("pen", 16), el("span", { text: t("guide") })]));
      pills.push(el("div", { class: "mmc-pill mmc-pill-set" }, S.preStageGuideStops(state).map(([stop, value]) => el("button", {
        class: `mmc-pill-seg${strength === value ? " mmc-guide-on" : ""}`,
        "aria-pressed": strength === value,
        title: t(STOP_TITLE[stop] ?? "Strength {value}.", { value }),
        onclick: () => { state.guide = { strength: value }; this.commit(); },
      }, [el("span", { text: t(stop) })]))));
    }

    // The seed, for the simple view, where the sampler row is folded away —
    // the same pill the video face draws, off the same node widget. See
    // `CreatorEditor.renderPills`.
    if (this.samplingWidgets?.seed) pills.push(...seedPill({
      widgets: this.samplingWidgets,
      ...this.widgetIO(),
      set: (name, value) => { this.widgetIO().set(name, value); this.render(); },
    }));

    return el("div", { class: "mmc-pills" }, pills);
  }

  openResolution(anchor) {
    // The arch's own range: most share 512-2048, and MiniMax H3 Image runs
    // 512-4096 at up to 20 MP — `preStageCanvas`.
    const canvas = S.preStageCanvas(this.state.arch);
    const body = edgeSlider({
      min: canvas.min_short_edge, max: canvas.max_short_edge, step: canvas.multiple,
      value: this.state.short_edge, coerceInitial: false,
      mark: canvas.max_short_edge, markLabel: t("default"),
      apply: (edge) => { this.state.short_edge = edge; this.state.use_max_edge = false; },
      describe: () => {
        const geometry = S.resolvedPreStage(this.state, this.sourceSize());
        return {
          size: imageResolutionLabel(geometry.width, geometry.height),
          note: t("This model's {edge} ceiling — wide ratios trade the short edge down to hold the area.",
            { edge: canvas.max_short_edge }),
        };
      },
      commit: () => this.commit(),
    });
    const pop = el("div", { class: "mmc-pop mmc-slider" }, [body]);
    document.body.appendChild(pop);
    placeNear(pop, anchor);
    dismissable(pop);
  }

  openAspect(anchor) {
    const pop = el("div", { class: "mmc-pop" }, [el("div", { class: "mmc-pop-title", text: t("Aspect Ratio") })]);
    pop.appendChild(aspectGrid(
      S.PRESTAGE_ASPECTS, this.state.aspect, this.state.aspect, (label, shut) => {
        this.state.aspect = label;
        if (shut) close();
        this.commit();
      }));
    document.body.appendChild(pop);
    placeNear(pop, anchor);
    const close = dismissable(pop);
  }
}


/**
 * The pre-stage's turbo switch and weights pill, over any pre-stage blob.
 *
 * Both the editor and the chat room draw them: the editor over the node's own
 * state, the room over the node's (following) or over a copy it keeps
 * (pinned). Everything here reads and writes through the host's three doors —
 * `state`, `widgetIO()`, `commit()` — and nothing else, which is what lets one
 * implementation serve a blob with no node under it.
 *
 * @param {object} host  `{state, widgetIO(), commit()}` — the editor, the body,
 *   or the room's stand-in for a pinned copy
 */
export class PreStageRow {
  constructor(host) {
    this.host = host;
  }

  get state() { return this.host.state; }

  widgetIO() { return this.host.widgetIO(); }

  commit() { this.host.commit(); }

  samplingOptions(widgets) {
    const state = this.state;
    const io = this.widgetIO();
    const { step_presets, exact_sigmas } = S.preStageSampling(state.arch) ?? {};
    const fullDenoise = !state.init || state.init.denoise === 1
      || (S.preStageMasks(state) && S.preStageLiftedGuide(state));
    const chosen = io.value("sampler_name");
    const sampler = exact_sigmas?.samplers.includes(chosen) ? chosen : exact_sigmas?.fallback_sampler;
    return {
      // Ideogram's quality preset owns its step count and its schedule.
      widgets: state.arch === "ideogram4" ? { ...widgets, steps: undefined, scheduler: undefined } : widgets,
      videoSigmas: false,
      stepPresets: step_presets,
      sigmaToggle: exact_sigmas ? {
        enabled: state.exact_image_sigmas !== false,
        active: state.exact_image_sigmas !== false && fullDenoise
          && io.value("steps") === exact_sigmas.steps && Boolean(sampler),
        sampler, samplers: exact_sigmas.samplers,
        set: enabled => { state.exact_image_sigmas = enabled; this.commit(); },
      } : null,
    };
  }

  /** Restore the arriving arch's saved controls, keeping shared sampler and
   *  scheduler choices. The prompt and remount belong to the body. */
  setArch(arch, { preStage = false } = {}) {
    const io = this.widgetIO();
    const state = this.state;
    const localRow = preStage && (S.preStageSampling(state.arch) || S.preStageSampling(arch));
    const choices = localRow ? {} : S.samplerChoices(Object.fromEntries(["sampler_name", "scheduler"]
      .map((key) => [key, io.value(key)])));
    // The switch is per arch, so leaving one does not throw the other's — but
    // the row on the way out is this node's one row, and it belongs to whoever
    // is arriving. Released first: switching off *is* putting the row back, and
    // a stash taken without it would be the distillation's step count rather
    // than the one the user dialled. Released, not switched off: `on` stays as
    // the arch's answer for when it is back, and is inert meanwhile because
    // every compile reads only its own arch's block (`turbo_block`).
    const leaving = state.turbo[state.arch];
    if (leaving?.on && leaving.lora) S.removeLora(state, leaving.lora);
    if (leaving?.on && leaving.saved) {
      for (const [key, value] of Object.entries(S.withoutSamplerChoices(leaving.saved))) io.set(key, value);
    }
    if (leaving) leaving.saved = null;

    const spare = S.parsePreStageSamplingSpare(state.sampling_spare);
    const dialled = S.parseSampling(state.sampling);
    if (Object.keys(dialled).length) spare[state.arch] = dialled;
    else delete spare[state.arch];
    // The arch being switched *to* keeps nothing in the stash: its row is
    // about to be the live one, and two copies of it would be one to go stale.
    const returning = spare[arch];
    delete spare[arch];
    state.sampling_spare = spare;
    const useMaximum = state.use_max_edge === true && state.short_edge === S.preStageCanvas(state.arch).max_short_edge;
    state.arch = arch;
    const canvas = S.preStageCanvas(arch);
    state.use_max_edge = useMaximum;
    state.short_edge = useMaximum ? canvas.max_short_edge : S.preStageEdgeFor(arch, state.short_edge);

    // Keep the selected sampler/scheduler where the arriving arch exposes
    // them. Other settings still use its saved row over its own defaults.
    const native = preStage ? S.preStageSampling(arch)?.row ?? this.nativeRow() : this.nativeRow();
    const fields = S.stillRowFields(arch);
    const incoming = { ...native, ...returning, ...choices };
    for (const key of ["sampler_name", "scheduler"]) if (!(key in fields)) delete incoming[key];
    for (const [key, value] of Object.entries(incoming)) {
      if (value !== undefined) io.set(key, value);
    }
    // Nothing of the leaving row survives that the arriving arch does not
    // read: Ideogram's row has no steps, and Krea's 30 left in it would be a
    // number the blob carries for a render that never looks at it.
    const kept = new Set(Object.keys(incoming));
    state.sampling = Object.fromEntries(
      Object.entries(S.parseSampling(state.sampling)).filter(([key]) => kept.has(key)));

    // Thrown again over the row just handed back, through the pill's own door,
    // so the dialled row is what it saves and the LoRA goes back on the stack.
    const arriving = state.turbo[arch];
    if (arriving?.on) {
      arriving.on = false;
      this.throwTurbo(true);
    }
  }

  // ---- turbo -----------------------------------------------------------------

  /** The turbo pill saves steps and guidance once per throw, restores those
   *  on release, and leaves sampler/scheduler choices to their controls.
   *
   *  What it throws is the arch's business and the manifest says which. Krea 2
   *  ships the distillation twice — as its own checkpoint and as an SVD
   *  extraction of the same weight difference — so its pill offers both, and
   *  the LoRA route is the one that keeps RAW resident across a flick of the
   *  switch and lets a content LoRA ride along. Ideogram ships no distilled
   *  checkpoint at all: its pill is a LoRA or it does not engage.
   *
   *  A LoRA route is an ordinary stack entry the whole way — the manager's
   *  card, the chip's ✕ and the strength slider all work on it — which is the
   *  same bargain `turbo.js` strikes on the video side. */
  renderTurbo() {
    const state = this.state;
    const spec = S.turboOfArch(state.arch);
    if (!spec) return [];
    const turbo = state.turbo[state.arch];
    const io = this.widgetIO();
    const titles = TURBO_TITLE[state.arch] ?? {};

    if (spec.lora && !turbo.lora) loadLoraNames();

    const pills = [];
    // One pill, like the shot's (turbo.js): the switch and its quality stops.
    const parts = [
      el("button", {
        class: "mmc-turbo-main",
        title: this.turboTitle(spec, turbo, io),
        onclick: (event) => {
          if (turbo.on) { this.throwTurbo(false); return; }
          // Nothing to throw yet on a LoRA-only arch: the first press is the
          // picking, on the spot — the pill was pressed to go faster, not to
          // go configure something.
          if (!spec.checkpoint && !turbo.lora && !turbo.merged) {
            this.openTurboSource(event.currentTarget, spec, turbo,
                                 () => this.throwTurbo(true));
            return;
          }
          this.throwTurbo(true);
        },
      }, [icon("bolt", 16), el("span", { text: t(turbo.on ? "turbo" : "turbo off") })]),
    ];

    if (turbo.on) {
      const steps = Number(io.value("steps", 0));
      parts.push(...Object.keys(spec.steps).map((quality) => el("button", {
          class: "mmc-turbo-opt",
          "aria-pressed": steps === spec.steps[quality],
          title: t(titles[quality] ?? "{steps} steps", { steps: spec.steps[quality] }),
          onclick: () => {
            turbo.quality = quality;
            io.set("steps", spec.steps[quality]);
            this.commit();
          },
        }, [
          el("span", { text: t(quality === "medium" ? "med" : quality) }),
          el("span", { class: "mmc-pill-sub", text: String(spec.steps[quality]) }),
        ])));
    }
    pills.push(el("div", { class: `mmc-pill mmc-turbo-seg${turbo.on ? " accel-on" : ""}` }, parts));

    if (turbo.on) {
      // Which of the two the run is on, and the way to the other. Only where
      // there are two: an arch with one route has nothing to say here.
      if (spec.lora && (spec.checkpoint || spec.merged)) {
        pills.push(el("button", {
          class: "mmc-pill",
          title: turbo.merged
            ? t("Uses a merged Turbo checkpoint without a LoRA.")
            : spec.merged
            ? t("Choose a Turbo LoRA or a merged checkpoint.")
            : turbo.lora
            ? t("Running the distillation as a LoRA over RAW — the base checkpoint stays "
              + "loaded and the rest of the stack rides along. Press to swap to the "
              + "distilled checkpoint.", {})
            : t("Running the distilled checkpoint. Press to run the distillation as a "
              + "LoRA over RAW instead, which keeps one file resident and lets the rest "
              + "of the stack ride along."),
          onclick: (event) => this.openTurboSource(event.currentTarget, spec, turbo,
                                                   (previous) => this.retrowTurbo(previous)),
        }, [icon("model", 16), el("span", {
          text: turbo.lora ? shortLora(turbo.lora) : t(turbo.merged ? "merged" : "checkpoint"),
        })]));
      }
    }

    return pills;
  }

  /** What the switch says it will do, per arch and per route. */
  turboTitle(spec, turbo, io) {
    if (turbo.on && turbo.merged) {
      return t("Merged Turbo checkpoint · {steps} steps", { steps: io.value("steps", "?") });
    }
    if (turbo.on) {
      return turbo.lora
        ? t("Turbo — {lora} over the ordinary checkpoint at {steps} steps, cfg 1. "
          + "Switching off removes the LoRA and restores the previous steps and guidance. "
          + "The selected sampler and scheduler stay unchanged.",
          { lora: shortLora(turbo.lora), steps: io.value("steps", "?") })
        : t("Turbo — running the Turbo checkpoint at {steps} steps, cfg 1. "
          + "Switching off loads RAW again and restores the previous steps and guidance. "
          + "The selected sampler and scheduler stay unchanged.",
          { steps: io.value("steps", "?") });
    }
    if (spec.merged) return t("Choose a Turbo LoRA or a merged checkpoint.");
    return spec.checkpoint
      ? t("Turbo off — running RAW. On, the distillation is loaded — the Turbo checkpoint, "
        + "or the same weights as a LoRA — and the row drops to the picked quality at cfg 1.")
      : t("Turbo off. Ideogram ships no distilled checkpoint, so this runs a distillation "
        + "LoRA over the ordinary one: a handful of steps at cfg 1, with the unconditional "
        + "checkpoint left unloaded. The first press picks the file.");
  }

  /** The source popover: the distilled checkpoint where there is one, then the
   *  LoRA files, distillation-shaped names first. */
  openTurboSource(anchor, spec, turbo, after, refreshed = false) {
    const names = loraNames();
    const matched = names.filter((name) => /turbo|distill/i.test(name));
    const listed = matched.length ? matched : names;
    // The cache is what the page loaded with; the folder is asked again behind
    // the open list, and a distillation dropped in since replaces it. Without
    // this the pill could not offer a LoRA added after the page opened until a
    // reload — which read as "cannot select a turbo LoRA".
    if (!refreshed) {
      refreshLoraNames(() => {
        if (!popover?.open() || !anchor.isConnected) return;
        popover.close();
        this.openTurboSource(anchor, spec, turbo, after, true);
      });
    }
    const popover = openChoicePopover(anchor, {
      title: t("Turbo source"),
      options: [
        ...(spec.checkpoint ? [t(TURBO_CHECKPOINT)] : []),
        ...(spec.merged ? [t(NO_LORA)] : []),
        ...listed,
      ],
      value: turbo.lora ?? (turbo.merged ? t(NO_LORA) : spec.checkpoint ? t(TURBO_CHECKPOINT) : ""),
      onPick: (picked) => {
        const previous = turbo.lora;
        turbo.merged = spec.merged && picked === t(NO_LORA);
        turbo.lora = picked === t(TURBO_CHECKPOINT) || turbo.merged ? null : picked;
        after(previous);
      },
    });
  }

  /** Throw the switch without taking ownership of sampler/scheduler choices. */
  throwTurbo(on) {
    const state = this.state;
    const spec = S.turboOfArch(state.arch);
    const turbo = state.turbo[state.arch];
    const io = this.widgetIO();

    if (!on) {
      const saved = turbo.saved ?? this.nativeRow();
      for (const [key, value] of Object.entries(S.withoutSamplerChoices(saved))) io.set(key, value);
      if (turbo.lora) S.removeLora(state, turbo.lora);
      turbo.on = false;
      turbo.saved = null;
      this.commit();
      return;
    }

    // Saved once per throw, not per quality change: the row being remembered is
    // the pre-turbo one, and draft → good in between must not overwrite it.
    if (!turbo.on) {
      const native = this.nativeRow();
      turbo.saved = Object.fromEntries(Object.entries(S.withoutSamplerChoices(native))
        .map(([key, value]) => [key, typeof value === "string"
          ? String(io.value(key, value)) : Number(io.value(key, value))]));
    }
    turbo.on = true;
    if (turbo.lora) {
      const entry = S.findLora(state, turbo.lora) ?? S.addLora(state, turbo.lora, []);
      if (entry) {
        entry.enabled = true;
        entry.strength = spec.default_strength ?? 1.0;
      }
    }
    io.set("steps", spec.steps[turbo.quality] ?? spec.steps[spec.default_quality]);
    for (const [key, value] of Object.entries(S.withoutSamplerChoices(spec.row))) io.set(key, value);
    this.commit();
  }

  /** Swap route while the switch is on: drop whatever the old route added and
   *  engage the new one, so a run never carries both distillations at once. */
  retrowTurbo(previous) {
    const state = this.state;
    const turbo = state.turbo[state.arch];
    if (previous && previous !== turbo.lora) S.removeLora(state, previous);
    this.throwTurbo(true);
  }

  /** The sampler row this arch runs at with the switch off — where `throwTurbo`
   *  returns to when nothing was saved, and what `setArch` writes. */
  nativeRow() {
    if (this.state.arch === "ideogram4") {
      // The one arch whose row has no steps in it: the quality preset owns
      // them, and it owns the schedule they land on as well. The compile reads
      // the count off the preset (`ideogram4/still.plan`) — a copy written
      // into the row went stale under an older preset table and queued 12
      // steps under a pill reading 18.
      return {
        cfg: S.PRESTAGE_IDEOGRAM_ROW.cfg,
        sampler_name: S.PRESTAGE_IDEOGRAM_ROW.sampler_name,
      };
    }
    return { ...S.PRESTAGE_BASE_ROW[this.state.arch] };
  }

  // ---- weights ---------------------------------------------------------------

  renderWeightsPill() {
    const missing = S.missingPreStageModels(this.state);
    // Pinned cards before precision, as the Creator's pill orders them
    // (`models.weightsPill`): a still split over two cards is the bigger news.
    const spread = deviceSpread(this.state.models[this.state.arch]?.devices,
                                S.PRESTAGE_DEVICE_FIELDS[this.state.arch] ?? []);
    const label = missing.length
      ? (missing.length === 1
          ? t("no {field}", { field: t(S.PRESTAGE_FIELD_LABEL[missing[0]]).toLowerCase() })
          : t("{count} weights missing", { count: missing.length }))
      : spread ?? (this.state.models.dtype === "default"
        ? t("weights") : t("weights · {dtype}", { dtype: this.state.models.dtype.replace("fp8_", "fp8 ") }));
    return el("button", {
      class: `mmc-pill mmc-weights${missing.length ? " missing" : ""}`,
      title: missing.length
        ? t("Not picked yet: {fields}. The render is refused without them.",
            { fields: missing.map((f) => t(S.PRESTAGE_FIELD_LABEL[f])).join(", ") })
        : t("Which files {arch} loads.", { arch: S.PRESTAGE_ARCH_LABEL[this.state.arch] }),
      onclick: (event) => this.openWeights(event.currentTarget),
    }, [icon("weights", 16), el("span", { text: label })]);
  }

  openWeights(anchor) {
    const NONE = t("— none —");
    const state = this.state;
    const pop = el("div", { class: "mmc-pop mmc-weights-pop" });
    const body = el("div");

    const render = () => {
      const byFolder = catalogByFolder();
      const devices = catalogDevices();
      const side = state.models[state.arch];
      side.devices ??= {};
      const pinnable = S.PRESTAGE_DEVICE_FIELDS[state.arch] ?? [];
      const missing = new Set(S.missingPreStageModels(state));

      const rows = S.PRESTAGE_FIELDS[state.arch].map((field) => el("div", {
        class: `mmc-weight-row${missing.has(field) ? " missing" : ""}`,
      }, [
        el("span", { class: "mmc-weight-name", text: t(S.PRESTAGE_FIELD_LABEL[field]) }),
        el("button", {
          class: `mmc-weight-file${side[field] ? "" : " empty"}`,
          title: t(S.PRESTAGE_FIELD_HINT[state.arch][field]),
          text: side[field] || t("not set"),
          onclick: (event) => openChoicePopover(event.currentTarget, {
            title: t(S.PRESTAGE_FIELD_LABEL[field]),
            find: true,
            options: [NONE, ...S.preStageFieldFiles(state.arch, field, byFolder)],
            value: side[field] || NONE,
            onPick: (picked) => {
              side[field] = picked === NONE ? "" : picked;
              // This machine's answer about the family as much as this
              // piece's — the next pre-stage, and the chat room, start from it.
              rememberStillWeights(S.preStageFamilyId(state.arch), side);
              this.commit();
              render();
            },
          }),
        }),
        // The Creator's own device pill, over this side's pins: the same
        // control, the same ComfyUI-MultiGPU swap at render
        // (`render_image.emit_loader`).
        pinnable.includes(field)
          ? weightDevicePill({
              pins: side.devices, field, label: t(S.PRESTAGE_FIELD_LABEL[field]), devices,
              onChange: () => {
                rememberStillWeights(S.preStageFamilyId(state.arch), side);
                this.commit();
                render();
              },
            })
          : null,
      ]));

      rows.push(el("div", { class: "mmc-weight-row" }, [
        el("span", { class: "mmc-weight-name", text: t("Precision") }),
        el("button", {
          class: "mmc-weight-file",
          title: t("How the checkpoints are loaded. fp8 halves the weights in VRAM at some cost "
                 + "in fidelity; 'default' loads them as they were saved. GGUF files ignore "
                 + "this — their precision was baked in when they were quantized."),
          text: state.models.dtype,
          onclick: (event) => openChoicePopover(event.currentTarget, {
            title: t("Precision"),
            options: S.MODEL_DTYPES,
            value: state.models.dtype,
            onPick: (picked) => { state.models.dtype = picked; this.commit(); render(); },
          }),
        }),
      ]));

      body.replaceChildren(...rows);
    };

    pop.append(el("div", { class: "mmc-pop-title", text: t("Weights — {arch}", { arch: S.PRESTAGE_ARCH_LABEL[state.arch] }) }), body);
    render();
    document.body.appendChild(pop);
    placeNear(pop, anchor);
    dismissable(pop);
    loadCatalog(() => pop.isConnected && render());
    refreshCatalog(() => pop.isConnected && render());
  }

  // ---- popovers --------------------------------------------------------------
}

/**
 * The PreStage node's body: the blob, the stage, and whichever editor the
 * architecture calls for.
 *
 * Every architecture is an image model driven by the editor above. What this
 * owns is what has to outlive a switch between them: the blob, the
 * stage floated beside the node (the satellite bound it once), and the arch
 * pill itself — the control that does the switching cannot belong to the thing
 * being switched.
 */
export class PreStageBody {
  constructor({ state, onCommit, onSheetCommit, samplingWidgets, onWidgetChange, nodeId, peer = null, node = null }) {
    this.state = state;
    this.onCommit = onCommit;
    this.onSheetCommit = onSheetCommit;
    this.samplingWidgets = samplingWidgets;
    this.onWidgetChange = onWidgetChange;
    this.nodeId = nodeId;
    this.peer = peer;
    this.node = node;
    this.destroyed = false;

    this.stage = new Stage({
      nodeId: this.nodeId,
      resultChips: (saved) => this.renderResultChips(saved),
    });

    this.host = el("div", { class: "mmc-prestage-host" });
    this.root = this.host;
    this.runButton = el("button", { class: "mmc-prestage-run", type: "button",
      onclick: () => {
        const id = this.nodeId?.();
        if (id != null) queueNode(id);
      },
    }, [icon("play", 16), el("span", { text: t("Render still") })]);
    const cancel = el("button", { class: "mmc-fs-cancel", type: "button", text: t("Cancel"), hidden: true });
    this.runRow = el("div", { class: "mmc-prestage-runrow" }, [this.runButton, cancel]);
    this.unbindCancel = this.stage.bindCancelButton(cancel);
    this.mount();
  }

  destroy() {
    this.destroyed = true;
    this.unbindCancel();
    this.closeSheetRoom();
    this.editor?.destroy();
    this.stage?.destroy();
  }

  commit() {
    this.onCommit?.();
    this.editor?.render();
    this.onRender?.();
  }

  commitSheet(group = null) {
    if (this.destroyed) return;
    if (this.onSheetCommit) this.onSheetCommit(group);
    else this.onCommit?.();
  }

  closeSheetRoom() {
    this.sheetRoom?.close();
    this.sheetRoom = null;
    this.locationSheetRoom?.close();
    this.locationSheetRoom = null;
  }

  /** The still this node is about to make, off the mounted editor. For the
   *  fullscreen shell's frame; see `CreatorEditor.frame`. */
  frame() {
    return this.editor?.frame?.() ?? null;
  }

  /** A saved workflow, or a stash restored onto a freshly spawned node. The
   *  architecture may differ from what is mounted, so this remounts. */
  setState(state) {
    if (state !== this.state) this.closeSheetRoom();
    this.state = state;
    this.mount();
  }

  mount() {
    this.editor?.destroy();
    this.editor = this.mountImage();
    this.editor.castDefaultOpen = this.castDefaultOpen;
    this.host.replaceChildren(this.editor.root, this.runRow);
    // The architecture decides the canvas, so swapping editors is exactly when
    // a host drawing the frame has to redraw it.
    this.onRender?.();
  }

  mountImage() {
    return new PreStageEditor({
      state: this.state,
      onCommit: () => this.onCommit?.(),
      samplingWidgets: this.samplingWidgets,
      onWidgetChange: this.onWidgetChange,
      nodeId: this.nodeId,
      stage: this.stage,
      archPill: () => this.renderArchPill(),
      presetTarget: () => this.presetTarget(),
      clearTool: () => [this.clearTool()],
      sheetTool: () => [this.renderSheetTool(), this.renderLocationSheetTool()],
      refineTarget: () => this.refineTarget(),
    });
  }

  /** What the refine route is sent: the whole pre-stage blob, which the
   *  server reads by its arch through the shared still prompting. */
  refineTarget() {
    return {
      kind: "still",
      family: S.preStageFamilyId(this.state.arch),
      data: JSON.parse(S.serializePreStage(this.state)),
    };
  }

  /** The pre-stage's Clear. Remounts rather than re-rendering: the chips come
   *  off state a mount reads once. */
  clearTool() {
    const files = () => attachedFilenames([this.state.init, ...(this.state.refs ?? [])]);
    const clear = () => { S.clearPreStage(this.state); this.onCommit?.(); this.mount(); };
    return clearButton({
      opensDialog: () => files().length > 0,
      written: S.preStageWritten(this.state),
      what: t("Empty the prompt, the init image and the references — everything you wrote "
            + "for this still. The architecture, the canvas, the LoRAs and the sampler stay."),
      run: () => {
        const selected = files();
        if (!selected.length) return clear();
        const before = S.serializePreStage(this.state);
        return removeReferenceFiles({ files: selected, label: t("Clear"),
          detail: t("Empty the prompt, the init image and the references — everything you wrote "
            + "for this still. The architecture, the canvas, the LoRAs and the sampler stay."),
          isCurrent: () => !this.destroyed && before === S.serializePreStage(this.state),
          detach: clear, keepPaths: () => referenceMediaPaths(this.state) });
      },
    });
  }

  /** The sampler row's `{value, set}` pair, over the pre-stage's own blob.
   *
   *  Same move as the piece's — see `sampling.blobIO`. This node is the one that
   *  wanted it most: its three architectures want three different rows and there
   *  is one static widget schema underneath them, wearing Krea's numbers. */
  widgetIO() {
    return stageWidgetIO(this);
  }

  /**
   * What the preset library saves from this node and applies back to it.
   *
   * Owned here rather than by the editor because applying one can change the
   * architecture, and each architecture has a body of its own — so the apply
   * ends in `mount`, which is the same remount the arch pill does.
   *
   * The cover comes off the stage, exactly as the Creator's does: a still this
   * node just made is stamped with this node's id, so it is already sitting in
   * `stage.result` by the time anyone presses Save.
   */
  presetTarget() {
    return {
      scope: "prestage",
      label: t("this pre-stage"),
      arch: () => this.state.arch,
      // What the library's member sheet encodes saved references through:
      // this still family's VAE and every family beside it, the shelf's own
      // pair. Without them the sheet offered no save and drew MiniMax H3 as
      // the family being rendered.
      vae: () => this.state.models?.[this.state.arch]?.vae ?? "",
      families: () => castFamilies(S.preStageFamilyId(this.state.arch),
                                  this.state.models?.[this.state.arch]?.vae ?? "", rememberedWeights()),
      capture: () => ({
        data: P.capturePreStage(this.state, this.widgetIO()),
        cover: P.coverFromResult(this.stage?.result),
        defaultName: (this.promptOf() || "").trim().split("\n")[0].slice(0, 48),
      }),
      apply: (body, keys, from) => {
        P.applyToPreStage(body, keys, this.state, this.widgetIO(), {
          from, setArch: (arch) => this.switchSamplingArch(arch),
        });
        this.onCommit?.();
        // Not `commit`: the architecture may have moved, and the body that draws
        // one architecture cannot draw another.
        this.mount();
      },
    };
  }

  // ---- the model pill --------------------------------------------------------

  /** Switch architectures. Each side keeps its own state — its files, its
   *  canvas, its attachments — because the two have nothing in common but the
   *  node they are on; only the prompt is carried across, since that is the
   *  thing you were in the middle of writing. The sampler row is rewritten,
   *  because these models run at numbers that have nothing to do with each
   *  other and carrying the row across would be wrong on arrival. */
  setArch(arch) {
    if (arch === this.state.arch) return;
    const from = this.promptOf();
    // The row is the arch's — see `PreStageRow.setArch`, which the chat
    // room's pinned copy moves through as well.
    this.switchSamplingArch(arch);

    if (from && !this.promptOf()) this.setPrompt(from);
    this.onCommit?.();
    this.mount();
  }

  switchSamplingArch(arch) {
    const from = S.preStageSeedMode(this.state.arch), to = S.preStageSeedMode(arch);
    if (from !== to && this.samplingWidgets?.control_after_generate) {
      const io = this.widgetIO();
      const previous = io.value("control_after_generate", from);
      const arriving = this.state.alternate_seed_mode;
      // The linked widget is shared by every image architecture. Keep its
      // inactive choice across an H3/other switch, including save and reopen.
      if (SEED_CONTROL.includes(previous) && previous !== from) this.state.alternate_seed_mode = previous;
      else delete this.state.alternate_seed_mode;
      io.set("control_after_generate", SEED_CONTROL.includes(arriving) ? arriving : to);
    }
    new PreStageRow(this).setArch(arch, { preStage: true });
  }

  promptOf() {
    return this.state.prompt ?? "";
  }

  setPrompt(text) {
    this.state.prompt = text;
  }

  renderArchPill() {
    const state = this.state;
    return el("button", {
      class: "mmc-pill mmc-pill-model mmc-prestage-arch",
      // The description is the family's own, off its manifest — a translation
      // key like any string written in source.
      title: t("{arch} Click to switch.", { arch: t(stillFamily(state.arch).description) }),
      onclick: (event) => openChoicePopover(event.currentTarget, {
        title: t("Image model"),
        options: S.PRESTAGE_ARCHES.map((arch) => S.PRESTAGE_ARCH_LABEL[arch]),
        value: S.PRESTAGE_ARCH_LABEL[state.arch],
        onPick: (picked) => this.setArch(
          S.PRESTAGE_ARCHES.find((arch) => S.PRESTAGE_ARCH_LABEL[arch] === picked)
            ?? DEFAULT_STILL_ARCH),
      }),
    }, [icon("model", 16),
        el("span", { class: "mmc-model-name", text: S.PRESTAGE_ARCH_LABEL[state.arch] })]);
  }

  sheetOptions(project) {
    return {
      node: this.node, peer: this.peer, project,
      getPreStageModels: () => preStageSheetModels(this.state),
      suggestedReference: () => this.state.init?.filename,
      trackSubmission: submission => trackPreStageSubmission(this.node, submission),
    };
  }

  frameInputAnchor() {
    return this.root.querySelector("[data-prestage-init]");
  }

  async prepareFrameDestination(destination, project) {
    const state = this.state;
    const projectId = project?.session?.current?.id;
    const options = this.sheetOptions(project);
    let receiver;
    if (destination === "sheet") {
      const { prepareSheetFrame } = await import("./sheet.js");
      receiver = prepareSheetFrame(options);
    } else if (destination === "location") {
      const { prepareLocationFrame } = await import("./location-sheet.js");
      receiver = prepareLocationFrame(options);
    } else return null;
    const ready = () => !this.destroyed && this.node?.graph && this.node.mmcBody === this
      && this.state === state && projectId && project.session?.current?.id === projectId
      && !project.disposed && receiver.ready();
    return { previous: receiver.previous, ready, apply: path => ready() ? receiver.apply(path) : null };
  }

  renderSheetTool() {
    return el("button", {
      class: "mmc-tool", title: st("Use the MiniMax H3 Image weights selected in PreStage."),
      onclick: async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const { openSheet } = await import("./sheet.js");
          if (!this.destroyed && this.node?.graph) this.sheetRoom = openSheet(this.sheetOptions(projectOwner(this.root)));
        } finally { button.disabled = false; }
      },
    }, [el("span", { class: "mmc-tool-icon" }, [icon("gallery")]), el("span", { text: st("Character sheets") })]);
  }

  renderLocationSheetTool() {
    return el("button", {
      type: "button", class: "mmc-tool", title: st("Create additional views from a location photo."),
      onclick: async event => {
        const anchor = event.currentTarget;
        const state = this.state;
        const project = projectOwner(this.root);
        anchor.disabled = true;
        try {
          const { openLocationSheet } = await import("./location-sheet.js");
          if (!this.destroyed && this.node?.graph && this.state === state && anchor.isConnected) {
            this.locationSheetRoom = openLocationSheet({ node: this.node, project, anchor,
              getPreStageModels: () => preStageSheetModels(this.state) });
          }
        } finally { anchor.disabled = false; }
      },
    }, [el("span", { class: "mmc-tool-icon" }, [icon("locationPin")]), el("span", { text: st("Location sheet") })]);
  }

  // ---- taking a picture in ---------------------------------------------------

  /**
   * A guide off the ControlNet bench, or any other picture handed to this node
   * from outside it, taken as the thing the still is built on.
   *
   * The body's, not the editor's, because the body is what a caller can reach:
   * `mmcBody` is a `PreStageBody`, and the door the bench looks for has to be on
   * the object it is looking at. Which slot "built on" means is the arch's —
   * the init image, a picture slot, a ControlNet's guide or an inpaint mask —
   * and the editor already owns that answer for its own architecture.
   */
  takeGuide({ path, opId = null }) {
    this.editor?.takeGuide?.({ path, opId });
  }

  /** The crop and orientation are baked into the captured PNG. Keep the
   * authored prompt and references and use the Image model's own sampler row. */
  takePreviewFrame(filename, { detachGuide = false } = {}) {
    if (this.destroyed) return false;
    const hasGuide = this.state.refs.some(ref => ref.role === "guide");
    if (hasGuide && !detachGuide) return false;
    const switchModel = this.state.arch !== "minimax";
    if (switchModel) this.switchSamplingArch("minimax");
    // H3 inpaint uses Picture 1 in place of the explicit init. The user already
    // chose to remove that mask reference, leaving its project media intact.
    if (hasGuide) this.state.refs = this.state.refs.filter(ref => ref.role !== "guide");
    const prior = this.state.init?.denoise;
    this.state.init = applyPick({ denoise: Number.isFinite(prior) && prior < 1
      ? prior : S.PRESTAGE_DEFAULT_DENOISE }, { path: filename });
    if (switchModel) {
      this.onCommit?.();
      this.mount();
    } else {
      this.editor.commit();
      this.onRender?.();
    }
    return true;
  }

  /**
   * The finished still, back into this same node as the next render's subject.
   *
   * The three chips beside this one send the picture *on* — to the shot, as a
   * start frame or a reference. This one is the loop that has no other door:
   * you edited a picture, the edit is right about one thing and wrong about
   * another, and what you want to change now is the render you are looking at.
   * Without it the way round is the picker, four presses away, hunting for your
   * own output among everything else in the folder.
   *
   * Where it lands is the arch's own answer to "the picture this render is
   * about": the init image on a family that draws. On an edit family, an explicit init is replaced in place and keeps
   * its denoise setting. Otherwise the first editable plain reference is
   * replaced (or created if capacity allows), keeps its handle, moves before
   * guides, and enables `edit_first`. Cast and guide pictures are preserved;
   * a full pool with no editable reference is left unchanged with a notice.
   */
  takeBack(filename) {
    if (!S.preStageEditable(this.state)) {
      this.editor?.takeGuide?.({ path: filename });
      return this.reveal();
    }
    if (this.state.init) {
      // An explicit init still owns partial denoise. Replace its picture,
      // not a reference while the old init keeps controlling the canvas.
      applyPick(this.state.init, { path: filename });
      S.dropMods(this.state.init);
    } else {
      const first = S.preStageEditableRef(this.state);
      if (!first && S.preStageCountedRefs(this.state).length >= S.preStageMaxRefs(this.state)) {
        // The pool may be entirely cast pictures or guides. Keep them intact
        // and refuse explicitly instead of inserting an unrenderable slot.
        this.reveal();
        this.editor?.flash?.(this.editor.refBlocked());
        return;
      }
      const edited = first ?? { handle: S.nextPreStageHandle(this.state), kind: "image", role: "reference" };
      applyPick(edited, { path: filename });
      // A rendition encodes the old file/framing, not the newly shown output.
      S.dropMods(edited);
      this.state.refs = [edited, ...this.state.refs.filter((ref) => ref !== edited)];
      this.state.edit_first = true;
    }
    this.commit();
    this.editor?.probeInit?.();
    this.reveal();
  }

  /**
   * Put this pre-stage in front of whoever just sent something to it.
   *
   * A picture handed over lands in a blob, and a blob is not somewhere anybody
   * is looking: the press that sends it is followed, every time, by writing the
   * instruction that goes with it. So the send opens the place to write.
   *
   * Paired PreStage work stays inside the project shell. Standalone and
   * explicitly wired legacy graph nodes retain their own editor.
   */
  reveal() {
    if (revealPreStage(this.nodeId)) return;
    if (this.state.peer == null || this.node?.inputs?.some(input => input.link != null)) {
      this.editor?.openEditor?.();
    }
  }

  // ---- the hand-off ----------------------------------------------------------

  /** The chips on the finished still: one click writes it into the peer's blob
   *  as a start frame, end frame or reference — or back into this node as the
   *  next render's subject. The annotated `[output]` path is the same currency
   *  the gallery attach uses — one store, no copy. */
  renderResultChips(saved) {
    const filename = outputReference(saved);
    const chips = [this.renderAgainChip(filename)];
    const target = this.peer?.();
    if (!target) return chips;
    const chip = (role, label, title) => el("button", {
      class: "mmc-stage-chip mmc-stage-send",
      text: t(label),
      title: t("{action} on {target}.", { action: t(title), target: target.label }),
      onpointerdown: (event) => event.stopPropagation(),
      onclick: () => target.attach(role, filename),
    });
    chips.push(
      chip("first_frame", "→ start", "Use this still as the start frame"),
      chip("last_frame", "→ end", "Use this still as the end frame"),
      chip("reference", "→ ref", "Attach this still as a reference"),
    );
    return chips;
  }

  /** The way back in. Drawn whether or not this node has a peer: iterating on
   *  your own still is a thing to want on a pre-stage nobody has attached to a
   *  shot yet, and it is the only chip here that does not need one. */
  renderAgainChip(filename) {
    const edits = S.preStageEditable(this.state);
    return el("button", {
      class: "mmc-stage-chip mmc-stage-send",
      text: t(edits ? "↻ edit" : "↻ again"),
      title: edits
          ? t("Edit this again. It replaces the picture in the first slot, so the next "
            + "instruction is about the render you are looking at.")
          : t("Start the next render from this one — it becomes the init image, at the "
            + "strength already dialled in."),
      onpointerdown: (event) => event.stopPropagation(),
      onclick: () => this.takeBack(filename),
    });
  }
}
