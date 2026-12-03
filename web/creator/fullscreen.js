// The node body, given the whole window.
//
// ComfyUI is where this pack lives, not what it is shaped like. Everything the
// Creator does — the blob, the queue, the previews, the gallery, the picker —
// already works without a canvas under it, and the single thing tying the body
// to a node is where its element hangs. So this borrows the element rather than
// rebuilding anything: `attach()` mounts the body inside a wrapper the DOM
// widget positions, and fullscreen lifts the body out of that wrapper into a
// fixed shell and puts it back on the way out.
//
// **The node never leaves the graph.** It keeps its hidden blob widget, it is
// still what `graphToPrompt` serializes, and it is still what the server runs.
// Nothing here is a second source of truth and closing the editor loses nothing
// — which is the whole reason this is a hundred lines and not a second frontend.
//
// Two things the canvas gave the body for free have to be supplied here:
//
// * **the picture.** On canvas the Stage floats in a Satellite, which derives
//   its screen position from the node's graph position every frame. There is no
//   node on screen to derive it from, so the satellite is *docked* (satellite.js)
//   — it hands the stage to a column and stops following.
// * **the queue.** ComfyUI's Run button is behind the shell, so the shell grows
//   its own, and a Cancel beside it. Render is `app.queuePrompt`, the same call
//   the toolbar makes; Cancel targets the prompt owned by that row's stage.
//
//   What it does add is an aim. A pre-stage is an output node of the same graph
//   the shot is in, so a plain queue runs both — which is right on the canvas,
//   where the Run button is about the workflow, and wrong here, where the button
//   is at the foot of one column and reads as being about that column. So each
//   button names its node (`queueNodeIds`, ComfyUI's own partial execution) and
//   runs that one. Making the still and making the shot are two decisions, and
//   they were being taken with one press.
//
// What is deliberately *not* here: a Gallery button and a Settings button. Both
// already sit in the body's own rail, at the far edge where `.mmc-rail-group`
// puts them, and a second copy in the title bar would be two doors to one room.
//
// The desk hosts the pre-stage, video controls and live preview together.

import { app } from "../../../scripts/app.js";
import { api } from "../../../scripts/api.js";
import { watch as watchQueue } from "./queue.js";
import { viewUrl, uiSetting } from "./api.js";
import { el, icon, mark, mountOverlay, spinner } from "./dom.js";
import { alignedGuideRenderCards, alignedGuideRunButtons } from "./aligned-guide-run-controls.js";
import { buildDashboard } from "./navigate.js";
import { libraryLabel } from "./personal-prompt-library-labels.js";
import { openBlockout } from "./blockout.js";
import { openControl } from "./control.js";
import { openUpscale } from "./upscale.js";
import { openLift } from "./lift.js";
import { openForge } from "./forge.js";
import { openChat } from "./chat.js";
import { openLoupe } from "./loupe.js";
import { openPresetLibrary } from "./presetlib.js";
import { takeSlate, turner } from "./slate.js";
import { elapsed, replaceStageReadout, samplingProgressLabel, stageSource, timingChips, totalTimingChip, watchFooterSize } from "./stage.js";
import { createSystemMonitor } from "./system-monitor.js";
import { t, uiLocale, watchUiLocale } from "./i18n.js";
import { hasWholePreviewSources } from "./whole-preview-source.js";
import { capturePreviewFrame, frameHandoffButton } from "./preview-frame.js";
import { chooseFrameDestination, flyCapturedFrame } from "./frame-destination.js";
import { decodePreStageSnapshot } from "./prestage-snapshot.js";
import { uploadProjectFile } from "./project-editor.js";
import { renderDiagnostic } from "./server-messages.js";
import { noteFullscreen } from "./styles.js";
import * as S from "./state.js";

/** Node classes whose body this editor can host. Kept here rather than imported
 *  from the entry point, because the entry point imports this. */
const PIECE = ["MiniMaxH3Creator", "MiniMaxH3Timeline"];
const PRESTAGE = "MiniMaxH3PreStage";

/**
 * A tool card's plate is drawn, not photographed — see `DRAWN` in navigate.js.
 *
 * The two Go-to cards show the piece, because the piece is what they take you
 * to, and fall back to a drawing on the day it has no frame. Every tool has a
 * drawing of its own, built in navigate.js from constants in that module: one
 * set in one ink, amber on the one thing that moves. The first cut shipped a
 * photograph per bench beside the code and the grid read as two surfaces.
 */

/** The open editor, or null. One at a time: it is the window. */
let open = null;
const previewProjects = new WeakMap();

/** The live picture's size, as a fraction of the preview area. */
const PLATE_KEY = "mmc.fullscreen.plate";
const DESK_PRE_WIDTH_KEY = "mmc.fullscreen.pre-width";
const WORKSPACE_LAYOUT_KEYS = [PLATE_KEY, DESK_PRE_WIDTH_KEY, "mmc.picker.folder-width", "continuity.promptEditor.width"];
const PLATE_MIN = 0.4;
const PLATE_MAX = 1;
/** Sizes the grip catches on the way past, and how near it has to be. Not a
 *  ratchet: the drag is continuous and these only give the three readings
 *  anybody actually names a little gravity. */
const PLATE_DETENTS = [0.5, 0.75, 1];
const PLATE_CATCH = 0.03;

const clampPlate = (value) => Math.min(PLATE_MAX, Math.max(PLATE_MIN, value));

/** Reset the panel sizes this browser remembers for the workspace. */
export function forgetLayout() {
  for (const key of WORKSPACE_LAYOUT_KEYS) {
    try { localStorage.removeItem(key); } catch { /* nothing to remove */ }
  }
}

/** Inventory the same keys that forgetLayout removes. Count a stored default
 *  too: it is still a remembered choice, not an absent preference. */
export function layoutPrefsHeld() {
  let count = 0;
  for (const key of WORKSPACE_LAYOUT_KEYS) {
    try { if (localStorage.getItem(key) !== null) count++; } catch { /* inaccessible */ }
  }
  return count;
}

function storedPlate() {
  try {
    const seen = Number(localStorage.getItem(PLATE_KEY));
    return Number.isFinite(seen) && seen > 0 ? clampPlate(seen) : PLATE_MAX;
  } catch {
    return PLATE_MAX;
  }
}

function storedDeskWidth() {
  try {
    const width = Number(localStorage.getItem(DESK_PRE_WIDTH_KEY));
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch {
    return null;
  }
}

/** How the take crosses between the lip and the plate. Long enough to be read
 *  as one object moving rather than two objects swapping, short enough that a
 *  second press does not have to be waited for. The fade is the answer for the
 *  cases with no rectangle to fly between. */
const REVIEW_FLIGHT = { duration: 280, easing: "cubic-bezier(.2,.75,.25,1)" };
const REVIEW_FADE = { duration: 160, easing: "ease-out" };


/** Asked at the moment of the animation rather than cached: this is a system
 *  setting and it can change under a window that is already open. */
const reduced = () =>
  globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The transform that puts a box laid out at `to` over the rectangle `from`.
 *  Both boxes hold the same picture at the same aspect, so the two scales agree
 *  to within a border and nothing is stretched on the way. */
const flipFrom = (from, to) =>
  `translate(${(from.left + from.width / 2) - (to.left + to.width / 2)}px, `
  + `${(from.top + from.height / 2) - (to.top + to.height / 2)}px) `
  + `scale(${from.width / to.width}, ${from.height / to.height})`;

export function isFullscreen() {
  return open !== null;
}

/** The node the editor is currently showing, or null. */
export function fullscreenNode() {
  return open?.node ?? null;
}

export function pendingPreStageSubmit(node) {
  const shell = open;
  if (shell?.node !== node || !shell?.preSubmissions?.size) return null;
  return (async () => {
    while (open === shell && shell.preSubmissions.size) {
      await Promise.allSettled([...shell.preSubmissions]);
    }
  })();
}

/** Navigation may continue once the auxiliary job's receipt is saved. */
export function trackPreStageSubmission(preStageNode, submission) {
  const shell = open;
  if (!shell || preStageOf(shell.node) !== preStageNode) return submission;
  const release = () => shell.preSubmissions.delete(submission);
  shell.preSubmissions.add(submission);
  void submission.then(release, release);
  return submission;
}

const creators = () =>
  (app.graph?._nodes ?? []).filter((n) => PIECE.includes(n.comfyClass) && n.mmcBody);

/** The PreStage paired with `node`, by the same scan the spawn pill uses — the
 *  blob's `peer` field, never a stored id, because ids renumber on paste. */
const preStageOf = (node) =>
  (node.graph?._nodes ?? []).find((n) =>
    n.comfyClass === PRESTAGE && n.mmcBody && !n.mmcBody.destroyed
    && String(n.mmcBody.state?.peer) === String(node.id)) ?? null;

const { NEVER = 2, BYPASS = 4 } = globalThis.LiteGraph ?? {};
const activePreStageOf = (node) => {
  const pre = preStageOf(node);
  return pre && pre.mode !== NEVER && pre.mode !== BYPASS ? pre : null;
};

/**
 * Which piece the editor opens on: the selected one, else the only one, else
 * nothing. Deliberately does not create a node — a keybinding that silently
 * edits the graph is a keybinding people learn to be afraid of. The command
 * that calls this handles the empty graph itself.
 */
export function subject() {
  const all = creators();
  const selected = all.find((n) => n.is_selected || app.canvas?.selected_nodes?.[n.id]);
  return selected ?? (all.length ? all[0] : null);
}

class Fullscreen {
  constructor(node) {
    this.node = node;
    this.toolsContext = null;
    // The PreStage whose body this editor is currently holding, or null. See
    // `mount`, which is re-runnable and has to know what it is replacing.
    this.hosted = null;
    // Keep video and still queue and cancellation state separate.
    this.runs = {
      shot: { queued: false, state: "idle", progress: null },
      pre: { queued: false, state: "idle", progress: null },
    };
    this.preSubmissions = new Set();
    this.piece = el("span", { class: "mmc-fs-piece" });
    this.run = el("button", {
      class: "mmc-fs-run", onclick: () => this.render_(),
    });
    // The desk puts the active still button with its own controls.
    this.preRun = el("button", {
      class: "mmc-fs-run", onclick: () => this.render_(true),
    });
    this.cancel = el("button", {
      class: "mmc-fs-cancel", type: "button", text: t("Cancel"), hidden: true,
    });
    this.preCancel = el("button", {
      class: "mmc-fs-cancel", type: "button", text: t("Cancel"), hidden: true,
    });
    this.preRunRow = el("div", { class: "mmc-fs-runrow mmc-fs-prerun" }, [this.preRun, this.preCancel]);
    this.note = el("span", { class: "mmc-fs-note" });
    this.runGuides = el("div", { class: "mmc-aligned-guide-run", hidden: true });
    const runButtons = el("div", { class: "mmc-fs-runbuttons" }, [this.run, this.runGuides, this.cancel]);
    this.runRow = el("div", { class: "mmc-fs-runrow" }, [runButtons, this.note]);

    this.preHead = el("div", { class: "mmc-fs-head" }, [el("span", { text: t("Pre-stage") })]);
    this.colHeadName = el("span");
    this.colHead = el("div", { class: "mmc-fs-head" }, [this.colHeadName]);

    this.preStill = el("div", { class: "mmc-fs-still" });
    this.pre = el("div", { class: "mmc-fs-pre", tabindex: "-1" });
    this.face = el("div", { class: "mmc-fs-face" });
    this.col = el("div", { class: "mmc-fs-col", tabindex: "-1" });
    // The dock is never empty, because an empty dock is a third of the window
    // with nothing in it and a hairline border ending in mid-air. Until there
    // is a picture it holds the frame the piece is about to make, drawn at its
    // own ratio — so the render lands in the box that was already there rather
    // than into a void, and nothing on screen moves when it does.
    this.frameMedia = el("div", { class: "mmc-stage-media" });
    this.frameTimes = el("div", { class: "mmc-stage-side mmc-stage-times" });
    this.systemMonitor = createSystemMonitor();
    this.frameReadout = el("div", { class: "mmc-stage-readout" });
    this.frame = el("div", { class: "mmc-fs-frame mmc-stage" }, [this.frameMedia, this.frameReadout]);
    this.stopFrameFooterSize = watchFooterSize(this.frame, this.frameReadout);
    this.dock = el("div", { class: "mmc-fs-dock" }, [this.frame]);
    // Everything this editor has finished, oldest at the top, with the live
    // stage at the bottom of the column — so the newest picture is always the
    // one nearest the writing and the older ones are up the scroll. See
    // `keepTake`: the stage is cleared by the next queue, and without somewhere
    // to put what it was holding, every render erased the one before it.
    this.past = el("div", { class: "mmc-fs-strip-run" });
    this.shown = null;
    // The take the plate has been borrowed for, or null. See `review`: an older
    // render is shown in a layer *over* the stage rather than written into it,
    // so the run underneath goes on running and there is nothing to put back.
    this.reviewing = null;
    // The picture region, in two parts that do not share an axis.
    //
    // They used to: one scrolling column held the history *and* the live stage,
    // so where the live picture sat was a function of how many renders there had
    // been — centred while the column was empty, shoved to the floor by the
    // first take, and further down with every one after it. The thing you are
    // waiting for was the thing that would not hold still.
    //
    // So the reel takes the whole height and centres what is in it, always, and
    // history runs left to right along a shelf beneath *the window* — under the
    // card as much as under the picture. Spanning both is what keeps them level:
    // a lip inside the picture's own column would have taken its height out of
    // the picture and not out of the writing, and the two would have sat half a
    // lip apart for as long as there was any history at all.
    //
    // The shelf is reserved for the whole of `working` — empty for exactly one
    // render — because a shelf that arrived with the second take would move
    // everything above it, which is the thing all of this is here to stop.
    // How big the picture is drawn, and the corner you drag to say so. The
    // handle lives at the *top* right: the bottom edge of a render is spoken
    // for three times over — the progress rule, the readout, and a finished
    // clip's own transport — and a control that has to be reached around the
    // scrub bar is a control nobody uses twice.
    //
    // The plate stays centred while it resizes, so the picture grows and
    // shrinks about its own middle and nothing else in the window moves. That
    // is the same promise the plate makes about history, kept under a second
    // kind of change.
    this.plateScale = storedPlate();
    this.sizeRead = el("span", { class: "mmc-stage-chip mmc-fs-size" });
    this.grip = el("button", {
      class: "mmc-fs-grip",
      title: t("Drag to resize the picture. Double-click for full size."),
      "aria-label": t("Picture size"),
      role: "slider", "aria-valuemin": "40", "aria-valuemax": "100",
      onpointerdown: (event) => this.gripDown(event),
      ondblclick: () => this.setPlate(PLATE_MAX),
      onkeydown: (event) => this.gripKey(event),
    }, [icon("grip", 15)]);
    this.sizer = el("div", { class: "mmc-fs-sizer" }, [this.sizeRead, this.grip]);
    // The room around the picture is the way out of a review — see `review`.
    // On the reel rather than on the dock so the margin the plate is centred in
    // counts as empty space too, which is what it looks like.
    this.reel = el("div", {
      class: "mmc-fs-reel",
      onclick: (event) => {
        if (event.target === this.reel || event.target === this.dock) this.endReview();
      },
    }, [this.dock]);
    this.strip = el("div", { class: "mmc-fs-strip" }, [this.past]);
    // The two control cards are one object: the desk. They are wrapped rather
    // than laid out beside the reel as three equals so that stretching them to
    // each other stretches them to *each other* — a flex line takes the height
    // of its container, and the body is the window. The wrapper is only as tall
    // as the taller card, so that is the height they both get.
    this.pre.id = "mmc-fs-pre-pane";
    this.deskSplit = this.makeDeskSplit();
    this.desk = el("div", { class: "mmc-fs-desk" }, [this.pre, this.deskSplit, this.col]);
    this.setDeskWidth(storedDeskWidth());
    if (typeof ResizeObserver !== "undefined") {
      this.deskObserver = new ResizeObserver(() => {
        if (!this.deskBounds()) this.finishDeskResize();
        this.paintDeskSplit();
      });
      this.deskObserver.observe(this.desk);
    }
    this.body = el("div", { class: "mmc-fs-body" }, [this.desk, this.reel]);
    // Everything under the bar, as one box, so the dashboard has something to
    // cover. It covers rather than replaces: the desk stays mounted and laid
    // out behind it, which is why the prompt you were half-way through is still
    // there when you come back, and why a render that finishes while the
    // dashboard is up still has a plate with a width to measure itself against.
    this.room = el("div", { class: "mmc-fs-room" }, [this.body, this.strip]);

    this.root = el("div", { class: "mmc-fs" }, [
      this.bar = el("div", { class: "mmc-fs-bar" }, [
        // The pack's own mark rather than a rail glyph: the bar is the one place
        // in the window that says whose room this is, and `timeline` is a control
        // icon that means "the strip" everywhere else it is drawn.
        //
        // And it is the door. Pressing it turns the room over to the dashboard
        // — the editor's tools, as cards — and pressing it again turns it back;
        // the caret is what says the name is pressable at all, and which way it
        // points is which side you are on. No keystroke raises it: there was a
        // ⌘K once, and every pack on the canvas wants that key.
        this.mark = el("button", {
          class: "mmc-fs-mark",
          title: t("Tools"),
          "aria-expanded": false,
          onclick: () => this.toggleDash(),
        }, [
          el("span", { class: "mmc-fs-logo" }, [mark(22)]),
          // The pack, and it is a product name rather than copy, so it is not
          // translated and does not change with what is on the card.
          el("span", { text: "ComfyUI-Continuity-Extended" }),
          el("span", { class: "mmc-fs-caret" }, [icon("chevron", 12)]),
        ]),
        el("span", { class: "mmc-fs-slash", text: "/" }),
        // Which family this piece renders with. Filled on mount rather than
        // here, because the shell is built before it is holding a piece — read
        // off the default at build time it would say H3 over an LTX 2.5 piece.
        this.family = el("span", { class: "mmc-fs-family" }),
        // The node's own name, and only when there is one: LiteGraph titles a
        // fresh node after its display name, so an unrenamed one would put
        // "Continuity" on the bar twice and say nothing the mark did not.
        this.pieceGroup = el("span", { class: "mmc-fs-piece-group" }, [
          el("span", { class: "mmc-fs-slash", text: "/" }),
          this.piece,
        ]),
        el("span", { class: "mmc-fs-gap" }),
        this.projectSelect = el("button", {
          class: "mmc-fs-project-select", type: "button", hidden: true,
          onclick: () => void this.showProjects(),
        }, [icon("folderOpen", 15), this.projectSelectLabel = el("span")]),
        this.projectBack = el("button", {
          class: "mmc-fs-project-back", type: "button", hidden: true,
          title: t("Back to the workspace"), "aria-label": t("Back to the workspace"),
          onclick: () => {
            const body = this.node.mmcBody;
            if (body?.projectLanding && body.project?.session.current?.id === this.workspaceProjectId) {
              body.project.enterWorkspace();
            }
          },
        }, [el("span", { text: "←", "aria-hidden": "true", class: "mmc-fs-back-arrow" }),
            el("span", { text: t("Back to the workspace") })]),
        el("button", {
          class: "mmc-fs-exit", title: t("Back to the graph"),
          onclick: () => this.leave(),
        }, [icon("expand", 15), el("span", { text: t("Back to the graph") })]),
      ]),
      this.room,
    ]);
    this.headerNodes = [...this.bar.childNodes];
    this.refreshLocale();
    this.stopLocaleWatch = watchUiLocale(this);

    // Escape belongs to whatever is on top, and the shell is the bottom of that
    // stack — everything in this pack that takes Escape opens *over* it.
    //
    // Bubble phase, deliberately, and it is the whole mechanism: every popover
    // (`dismissable`) and every modal (`mountOverlay`) listens in capture and
    // stops propagation when the key is theirs, so a keystroke only reaches here
    // when none of them wanted it. Listening in capture too would have made this
    // a race that registration order decides — and the shell registers first,
    // so it would have won every time and closed the editor out from under an
    // open picker.
    // A review is the one thing this pack puts over the shell that the shell
    // itself owns, so it takes Escape here rather than through `dismissable`:
    // the layer is not a popover and has nothing to register. Same rule either
    // way — the topmost thing goes first, and the second press closes the
    // editor.
    this.onKey = (event) => {
      if (event.key !== "Escape") return;
      if (this.reviewing) { this.endReview(); return; }
      if (this.toolsContext) { this.returnToTimeline(); return; }
      // The dashboard is the shell's own layer, like a review — not a popover
      // and not a modal, so it has nothing registered in capture and takes its
      // Escape here. Topmost first either way: the press that puts the room
      // back is not the press that leaves the editor.
      if (this.dash) { this.closeDash(); return; }
      void this.leave();
    };
    document.addEventListener("keydown", this.onKey);

    // How deep the queue is, from the one place that tracks it — the benches and
    // the refine pill read the same state, which is what lets a bench say it is
    // waiting for *this* render. See `web/creator/queue.js`.
    this.unwatchQueue = watchQueue(({ remaining }) => {
      this.remaining = remaining;
      // Optimism spent: the server has the job, so the flag stops standing in
      // for it and the real state takes over.
      if (remaining === 0) for (const run of Object.values(this.runs)) run.queued = false;
      this.paint();
    });

    // Whether anything actually reached the queue. ComfyUI's `queuePrompt`
    // catches a refused prompt itself — it marks the canvas and resolves — so
    // the promise the press returns never rejects, and the row's optimism is
    // never spent: "Sampling" stands over a render that was never queued, and
    // the only way out anybody finds is Cancel, pressed until something
    // happens. That is the three interrupts in the log of #27, under a button
    // that had nothing to interrupt.
    //
    // `promptQueued` is the one thing the frontend says out loud when a prompt
    // is accepted — dispatched once per press, and only when a batch went out
    // — and every frontend that has the editor's aim has it.
    this.accepted = 0;
    // How many presses are still waiting on the server. A press made while
    // another is in flight is pushed onto the queue the first one is draining
    // and answered immediately, before the batch it joined has gone out, so it
    // is the last one back that gets to say nothing was accepted.
    this.inflight = 0;
    this.onQueued = () => { this.accepted += 1; };
    api.addEventListener("promptQueued", this.onQueued);

    this.setPlate(this.plateScale, { store: false });
    this.mount();
    document.body.appendChild(this.root);
    this.systemMonitor.start();
    // The shell is the only surface the dark pin applies to — see applyTheme()
    // in styles.js for why a node body is the wrong place for it.
    noteFullscreen(true);
    this.paint();
  }

  /**
   * Move the bodies in and take over their stages. Re-runnable: `remount()`
   * calls it again when the pre-stage pill spawns or removes the second column,
   * which is why what is hosted is tracked rather than assumed.
   */
  mount() {
    const body = this.node.mmcBody;
    const projectHome = Boolean(body.projectLanding);
    const projectId = body.project?.session.current?.id;
    if (projectHome || this.workspaceProjectId !== projectId) {
      this.hosted?.mmcBody?.editor?.closeVoiceClone?.();
      this.endReview({ animate: false });
      this.previewClose?.();
      this.previewClose = null;
      this.shown = null;
      this.past.replaceChildren();
    }
    if (!projectHome) this.workspaceProjectId = projectId;
    this.projectBack.hidden = !projectHome || !projectId || this.workspaceProjectId !== projectId;
    this.projectSelect.hidden = projectHome || !body.project;
    this.mark.disabled = projectHome;
    if (projectHome) {
      this.closeDash();
    }
    this.root.classList.toggle("mmc-fs-project-home", projectHome);
    for (const run of Object.values(this.runs)) run.unbindCancel?.();
    const paired = preStageOf(this.node);
    if (paired !== this.renderPreStage) {
      this.renderPreStage = paired;
      this.runs.pre = { queued: false, state: paired?.mmcBody.stage?.state ?? "idle",
                        progress: paired?.mmcBody.stage?.progress ?? null };
    }
    const shotStage = body.stage;
    const preStage = paired?.mmcBody.stage;
    for (const [kind, stage, button] of [["shot", shotStage, this.cancel], ["pre", preStage, this.preCancel]]) {
      this.runs[kind].stage = stage;
      this.runs[kind].unbindCancel = stage?.bindCancelButton(button, () => {
        this.runs[kind].queued = false;
        this.paint();
      });
    }
    if (this.previewStage !== shotStage) this.releasePreviewStage();
    if (shotStage) {
      shotStage.readoutAccessory = projectHome ? null : this.systemMonitor.root;
      shotStage.onIdleTiming = (clocks) => {
        this.paintFrameTimes(clocks);
        const monitor = this.systemMonitor.root;
        if (!body.projectLanding && monitor.parentNode !== this.frameReadout) this.frameReadout.append(monitor);
      };
      if (this.previewStage !== shotStage) {
        this.previewStage = shotStage;
        this.baseResultChips = shotStage.resultChips;
        shotStage.resultChips = (saved) => [
          ...(this.baseResultChips?.call(shotStage, saved) ?? []),
          ...this.videoPreviewActions(shotStage.result),
          this.previewFrameAction(shotStage.result, () => shotStage.root.querySelector("video.mmc-stage-video"),
            () => shotStage.result, undefined, () => shotStage.state === "done"),
        ];
      }
    }
    this.colHeadName.textContent =
      this.node.mmcBody?.showsStrip?.() ? t("Strip") : t("Shot");
    this.paintMark();
    this.col.replaceChildren(this.colHead, this.face, this.runRow);
    this.face.replaceChildren(body.root);
    this.setCastDefault(body);
    body.satellite?.dock(this.dock);
    if (shotStage) {
      Object.assign(this.runs.shot, { state: shotStage.state, progress: shotStage.progress });
      shotStage.onState = (state, progress) => {
        Object.assign(this.runs.shot, { state, progress });
        this.keepTake(shotStage);
        this.paint();
      };
      this.keepTake(shotStage);
      shotStage.renderReadout?.();
    }
    // And the grip goes on whatever picture is now on the plate. It lives
    // inside the stage's own element because that element *is* the picture —
    // the dock around it is a centring box the size of the whole plate, and a
    // corner of that is a corner of the room rather than of the render.
    if (body.stage) body.stage.root.appendChild(this.sizer);
    body.onRender = () => {
      this.paintFrame();
      this.paintMark();
      this.paintRunGuides();
      if (shotStage?.state === "done") shotStage.renderReadout?.();
    };
    this.paintFrame();

    if (this.hosted && this.hosted !== paired) this.release(this.hosted);
    this.hosted = paired;
    if (paired) {
      this.pre.replaceChildren(this.preHead, paired.mmcBody.root, this.preRunRow, this.preStill);
      paired.mmcBody.satellite?.dock(this.preStill);
      this.setCastDefault(paired.mmcBody);
      if (preStage) preStage.onState = (state, progress) => {
        Object.assign(this.runs.pre, { state, progress });
        this.paint();
      };
    } else this.pre.replaceChildren();
    this.pre.classList.toggle("on", Boolean(paired));
    this.desk.classList.toggle("paired", Boolean(paired) && !projectHome);
    if (!paired || projectHome) this.finishDeskResize();

    // The node's own title, which LiteGraph already lets you rename and already
    // saves into the workflow. A piece name is a thing this pack would otherwise
    // have had to invent, store and reconcile; the graph has one.
    //
    // **Shown only when it is a name somebody gave.** A node nobody has renamed
    // is titled after its display name, so drawing it here would spell the
    // pack's name a second time — `Continuity / MiniMax H3 / Continuity` — and
    // the reader would have to notice that the third word was the one that
    // could have been different. Against the constructor's title rather than a
    // hardcoded list, so this keeps working whatever the node ends up called.
    const named = (this.node.title || "").trim();
    const untitled = !named || named === (this.node.constructor?.title ?? "").trim();
    this.piece.textContent = named;
    this.pieceGroup.classList.toggle("on", !untitled);
  }

  refreshLocale() {
    const label = t("Select project");
    this.projectSelect.title = label;
    this.projectSelect.setAttribute("aria-label", label);
    this.projectSelectLabel.textContent = label;
    this.paintRunGuides();
  }

  async showProjects() {
    const body = this.node.mmcBody;
    if (this.leaving || body?.projectLanding || !body?.project) return;
    this.leaving = true;
    this.projectSelect.disabled = true;
    try {
      await body.project.returnHome({ isCurrent: () => open === this });
    } finally {
      this.projectSelect.disabled = false;
      this.leaving = false;
    }
  }

  videoPreviewActions(result) {
    const body = this.node.mmcBody;
    if (!result?.saved || result.isImage || body?.projectLanding || !body?.openVideoPreview) return [];
    const projectId = body.project?.session.current?.id ?? null;
    if (result.projectId !== undefined && result.projectId !== projectId) return [];
    const submitted = body.queued?.get(String(result.promptId));
    if (submitted && (submitted.projectId ?? null) !== projectId) return [];
    if (previewProjects.has(result) && previewProjects.get(result) !== projectId) return [];
    previewProjects.set(result, projectId);
    if (!hasWholePreviewSources(body.timeline)) return [];

    const h3 = S.pieceFamily(body.timeline) === "h3";
    return [
      ["exact", "Exact preview"],
      ["export", "Export"],
      ...(h3 ? [["footage", "Edit saved clips"], ["joint", "Joint upscale"]] : []),
    ].map(([action, label]) => el("button", {
      type: "button", class: "mmc-stage-chip mmc-fs-video-action", text: t(label),
      "aria-haspopup": "dialog",
      onclick: (event) => {
        if (this.busy("shot") || this.node.mmcBody !== body || body.stage?.result !== result
            || body.projectLanding || (body.project?.session.current?.id ?? null) !== projectId) return;
        this.previewClose?.();
        this.previewClose = body.openVideoPreview(action, event.currentTarget);
      },
    }));
  }

  previewFrameAction(result, player, currentResult, afterCommit, ready = () => true) {
    if (!result?.saved || result.isImage || !result.url || !ready() || !canSendPreviewFrameToPreStage(this.node.id)) return null;
    const body = this.node.mmcBody;
    const project = body.project.session.current.id;
    const submitted = body.queued?.get(String(result.promptId));
    if (submitted && (submitted.projectId ?? null) !== project) return null;
    if (previewProjects.has(result) && previewProjects.get(result) !== project) return null;
    previewProjects.set(result, project);
    let chosen = null;
    const status = el("span", { class: "mmc-stage-chip warn", role: "status", hidden: true });
    const action = frameHandoffButton({
      surface: player,
      className: "mmc-stage-chip mmc-stage-gallery",
      isCurrent: () => open === this && this.node.mmcBody === body && !body.projectLanding && ready() && !this.busy("shot")
        && body.project.session.current?.id === project && currentResult() === result && (!chosen || chosen === player()),
      capture: isCurrent => {
        status.hidden = true;
        chosen = player();
        if (!chosen) throw new Error(t("could not read the frame"));
        return capturePreviewFrame(chosen, { filename: stageSource(result)?.path ?? result.name, isCurrent });
      },
      send: (file, isCurrent) => sendPreviewFrameToPreStage(this.node.id, file, { isCurrent, afterCommit }),
      onError: message => { chosen = null; status.textContent = message; status.hidden = false; },
    });
    action.style.whiteSpace = "normal";
    action.style.maxWidth = "100%";
    return el("span", { style: { display: "contents" } }, [action, status]);
  }

  async leave() {
    if (open !== this || this.leaving) return;
    const body = this.node.mmcBody;
    if (!body?.project || body.projectLanding) {
      close();
      return;
    }
    this.leaving = true;
    try {
      await body.project.returnHome({ leaveFullscreen: true, isCurrent: () => open === this });
    } finally {
      this.leaving = false;
    }
  }

  // ---- where else the editor can go ------------------------------------------

  setToolsContext({ onReturn = null, onClose = null } = {}, preserveShell = false) {
    const previous = this.toolsContext;
    this.toolsContext = null;
    this.bar.replaceChildren(...this.headerNodes);
    previous?.onClose?.();
    if (!onReturn) return;
    const context = this.toolsContext = { onReturn, onClose, preserveShell };
    this.bar.replaceChildren(
      el("span", { class: "mmc-fs-gap" }),
      el("button", {
        class: "mmc-fs-exit mmc-fs-timeline-return", title: t("Back to the timeline"),
        onclick: () => this.returnToTimeline(context),
      }, [icon("rewind", 15), el("span", { text: t("Back to the timeline") })]),
    );
  }

  returnToTimeline(context = this.toolsContext) {
    if (!context || this.toolsContext !== context || open !== this) return;
    this.toolsContext = null;
    this.bar.replaceChildren(...this.headerNodes);
    this.closeDash();
    if (!context.preserveShell) close();
    context.onReturn();
  }

  /**
   * The mark, pressed. Up becomes down and down becomes up — one control for
   * both directions, because the dashboard covers the room the mark sits over
   * and there is no outside left to click.
   */
  toggleDash() {
    if (this.dash) this.closeDash(); else this.openDash();
  }

  /**
   * Turn the room over to the tools.
   *
   * Built fresh every time for the same reason the list was: a card's
   * destination is resolved against whichever body is on the card *now*, and
   * the step can have changed since the last time this was up.
   */
  openDash() {
    if (this.dash || this.node?.mmcBody?.projectLanding) return;
    this.dash = buildDashboard({
      groups: this.destinations(),
      onLeave: () => this.closeDash(),
    });
    this.room.appendChild(this.dash);
    this.mark.setAttribute("aria-expanded", "true");
    // Focus goes to the first card, so the surface is usable from the keyboard
    // the moment it is up rather than after tabbing back through the bar.
    this.dash.querySelector(".mmc-dash-card:not(.soon)")?.focus();
  }

  /** And back to the piece. */
  closeDash() {
    if (!this.dash) return;
    // Only when the keyboard was on the surface being taken away — otherwise
    // this is the view switch closing it, and moving focus onto the mark from
    // a button somebody just pressed elsewhere in the bar is focus theft.
    const held = this.dash.contains?.(document.activeElement);
    this.dash.remove();
    this.dash = null;
    this.mark.setAttribute("aria-expanded", "false");
    if (held) this.mark.focus();
  }

  /**
   * Everywhere the wordmark can take you.
   *
   * Two groups, and the split between them is what a card is *for*. **Go to**
   * is the places a piece is made: the pre-stage, where its still is drawn;
   * the shot, where its video is; and the chat, where both are asked for in
   * words and a whole piece can be planned and run. **Tools** are what you do
   * around a piece — a bench for a guide, a bigger file, a mesh, a game's
   * assets. Both are cards because both are destinations, and a person
   * pressing the mark is asking the same question either way — where else can I
   * be — but a card that makes the thing and a card that works on it should not
   * be adjacent without a line between them. (The chat sat under Tools once, on
   * the older rule that Go to only rearranged the room while a tool opened a
   * surface over it; that rule filed the third way of making a piece beside the
   * upscaler, and read wrong every time the dashboard opened.)
   *
   * The quick links bring each panel into view in the workspace.
   *
   * Built fresh on every open, because every one of these is resolved against
   * whichever body is on the card *now*. A tool becomes reachable by becoming a
   * card here, not by growing a button somewhere.
   */
  destinations() {
    const body = this.node.mmcBody;
    const editor = body?.editor ?? body;
    const strip = this.node.mmcBody?.showsStrip?.();
    // What the two Go-to cards are made of: the piece itself, when it has a
    // frame. The tools draw their own plates — see `DRAWN` in navigate.js.
    const still = this.pieceFrame();
    const clip = this.shown && !this.shown.isImage ? this.shown.url : null;
    return [
      { title: t("Go to"), items: [
        { label: t("Pre-stage"), glyph: "image",
          sub: t("The still this shot is built on — its prompt, its references, its checkpoint."),
          art: still ? { kind: "still", url: still } : { kind: "frame" },
          go: () => this.goTo("pre") },
        { label: strip ? t("Strip") : t("Shot"), glyph: "video",
          sub: t("The video — the prompt, the cast and everything the render reads"),
          // The rendered clip if there is one, the still it was built from cut
          // into frames if there is not, and a drawn strip before there is
          // either: the card says what the shot *is* so far, and never repeats
          // the pre-stage card's photograph whole.
          art: clip ? { kind: "clip", url: clip }
            : still ? { kind: "strip", url: still } : { kind: "reel" },
          go: () => this.goTo("shot") },
        // The third place a piece is made, and the one that is a conversation
        // rather than a step on the card: its plate is drawn, not the piece's
        // own frame, because what it does is the exchange, and a photograph of
        // a frame would be a picture of something else.
        { label: t("Chat"), glyph: "speech",
          sub: t("Ask for a picture or a shot, then ask for changes."),
          art: { kind: "chat" },
          go: () => openChat({
            back: () => this.openDash(),
            // The nodes the room renders with: this piece's, and the pre-stage
            // beside it — spawned on the room's first picture, since a
            // picture is a pre-stage's to make. See `chatnode.js`.
            node: () => this.node,
            preStage: () => preStageOf(this.node),
            spawnPreStage: () => this.spawnPreStage(),
          }) },
      ] },
      { title: t("Tools"), items: [
        ...(body?.project?.session.current ? [{
          label: t("Named versions"), glyph: "clock",
          sub: t("Save a named copy of your prompts, cards, and settings at a point in time."),
          art: { kind: "dials" },
          go: () => void body.project.versions().catch(error => {
            const status = body.project.strip.querySelector(".mmc-project-save");
            if (status) renderDiagnostic(status, error, { action: "Project request failed" });
          }),
        }] : []),
        { label: t("Presets"), sub: t("Apply a saved setup, or save this one"),
          glyph: "star", art: { kind: "dials" },
          go: () => openPresetLibrary({
            target: editor?.presetTarget?.() ?? body?.pieceTarget?.() ?? null,
          }).then(() => editor?.render?.()) },
        { label: libraryLabel("Personal prompt library"), glyph: "edit",
          go: () => void import("./personal-prompt-library.js").then(({ openPersonalPromptLibrary }) => openPersonalPromptLibrary()) },
        // The bench, and the pair of doors back. Not a preview and not a node:
        // what it hands back is a file in the input folder, and the targets below
        // are the two places this piece can take one.
        { label: t("ControlNet"), glyph: "pen",
          sub: t("Trace footage into edges, lines or tones — then aim a render at it"),
          art: { kind: "edges" },
          go: () => openControl({ targets: this.guideTargets(), back: () => this.openDash() }) },
        // The bench that needs no footage: the scene is staged in the browser
        // and rendered there too, so the card's targets are the tracing
        // bench's own — what comes off the glass is a guide by the same rules,
        // whichever pass drew it, As staged included.
        { label: t("Blockout"), glyph: "cube",
          sub: t("Stage a scene out of boxes, walk one camera through it — then render along it"),
          art: { kind: "blocks" },
          go: () => openBlockout({
            targets: this.guideTargets(),
            // The piece's cast, as handles: who a block can play. The bench
            // writes staging prose around them; the prompt's own substitution
            // is what makes the handles mean their references.
            cast: (this.node.mmcBody?.timeline?.subjects ?? [])
              .map((subject) => subject.handle).filter(Boolean),
            // And the family it renders with, which is what decides the ratios
            // the frame pill offers and the canvas a guide is written at.
            family: this.node.mmcBody?.timeline?.family ?? null,
            back: () => this.openDash(),
          }) },
        // The other bench, and the one with no doors: what it makes is the
        // finished file rather than something a render reads, so it lands on a
        // shelf beside the renders and nothing here has to take it anywhere.
        { label: t("Upscale"), glyph: "expand",
          sub: t("Make a still or a clip bigger — the file itself, not a new render"),
          art: { kind: "grow" },
          go: () => openUpscale({
            source: this.lastTake(), targets: this.upscaleTargets(),
            // The way back. A card opened a room; its wordmark is what puts the
            // cards up again, so leaving a tool is the same press that entered
            // it rather than the ✕ at the other end of the bar.
            back: () => this.openDash(),
          }) },
        // Its own room, not a bench: a mesh is walked around rather than put
        // on a light box. It starts from the piece's still when there is one —
        // the picture a shot is built on is usually the object in it.
        { label: t("Image to 3D"), glyph: "cube",
          sub: t("Lift a picture into a textured mesh you can stage and shoot around"),
          art: { kind: "lift" },
          go: () => openLift({ source: this.stillTake(), back: () => this.openDash() }) },
        // A room of its own and not attached to the piece: a game's assets
        // are a project that outlives any one shot, kept on a shelf beside the
        // renders and exported to engines rather than handed to a card.
        { label: t("Game Forge"), glyph: "cube",
          sub: t("Keep a game's assets in one project, check them against an engine, export them"),
          art: { kind: "forge" },
          go: () => openForge({ back: () => this.openDash() }) },
      ] },
    ];
  }

  /** The piece's still as an asset, or the shot's take when that is a picture. */
  stillTake() {
    const pre = stageSource(preStageOf(this.node)?.mmcBody.stage?.result ?? null);
    if (pre) return pre;
    const take = this.lastTake();
    return take?.kind === "image" ? take : null;
  }

  /** Wait for the paired pre-stage body to be mounted. */
  async spawnPreStage() {
    if (!preStageOf(this.node)) this.node.mmcBody?.preStage?.toggle();
    for (let tries = 0; tries < 30; tries += 1) {
      const spawned = preStageOf(this.node);
      if (spawned?.mmcBody) return spawned;
      await new Promise((done) => requestAnimationFrame(done));
    }
    return null;
  }

  /**
   * The piece's frame: what the Go-to cards are pictures of.
   *
   * A piece has several places one could come from, and this takes them in the
   * order of how much each is the thing on the screen right now: the still that
   * was just rendered, the still it was rendered from, a reference somebody
   * attached to the pre-stage, a reference on the piece's own shelf.
   *
   * Null on a piece with nothing on it at all, and those two cards fall back to
   * their glyphs — the honest answer on the first day, rather than a stand-in
   * picture of work nobody has done yet.
   *
   * Previews rather than originals: two cards holding the same 4000-pixel PNG
   * is the picker's old mistake, and core re-encodes on request.
   */
  pieceFrame() {
    const shown = preStageOf(this.node)?.mmcBody.stage?.result;
    if (shown?.url) return shown.url;
    const pre = preStageOf(this.node)?.mmcBody?.state;
    const attached = pre?.init?.filename
      ?? (pre?.refs ?? []).find((ref) => ref.filename)?.filename
      ?? (this.node.mmcBody?.timeline?.assets ?? [])
           .find((asset) => asset.filename && asset.kind !== "video")?.filename;
    return attached ? viewUrl(attached, { preview: true }) : null;
  }

  /**
   * Where a finished upscale can go.
   *
   * Fewer doors than a tracing has, and that is the difference between the two
   * benches rather than an omission: a tracing is an instruction to the sampler
   * and there are three different ones it can be, where an upscale is a
   * *picture* — so both doors here are the same act, attaching it, and what
   * changes is which card it lands on. The file is on the shelf either way;
   * these only save the trip through the picker.
   */
  upscaleTargets() {
    const targets = [];
    const shot = this.node.mmcBody;
    if (shot?.takeReference) {
      targets.push({
        id: "shot", label: t("Attach to the shot"),
        does: t("Read as a look, and named in the prompt with @."),
        take: (result) => shot.takeReference({ path: result.path, kind: result.kind }),
      });
    }
    const pre = preStageOf(this.node)?.mmcBody;
    if (pre?.attachFromMention) {
      targets.push({
        // Pictures only, and the bench answers that by upscaling the frame under
        // its playhead rather than by greying the door out — the encoder's slots
        // are pictures and a clip has to be a frame first.
        id: "pre", kinds: ["image"], label: t("Attach to the pre-stage"),
        does: t("A picture the still is drawn from, cited by its handle."),
        take: (result) => {
          const handle = pre.attachFromMention({ path: result.path, kind: result.kind });
          // The pool has three slots and it can be full. Said on the card the
          // file was going to, which is where somebody would go looking for it.
          if (handle === null) pre.flash?.(t("The pre-stage has no slot free for it."));
          this.paintFrame();
          this.revealPane(this.pre);
        },
      });
    }
    return targets;
  }

  /**
   * The newest finished render on this card, in the shape a bench takes a
   * source in — or null, on a card that has not rendered yet.
   *
   * It is a convenience and not a wiring: the upscale bench takes any file at
   * all, and this only saves somebody going and finding in the picker the thing
   * that is on the screen behind them. `saved` carries the folder ComfyUI wrote
   * to, so the path is annotated the way the gallery's own paths are and
   * `media.resolve` reads it without a second species of path being invented.
   */
  lastTake() {
    return stageSource(this.shown ?? preStageOf(this.node)?.mmcBody.stage?.result ?? null);
  }

  revealPane(pane) {
    if (open !== this || this.node.mmcBody.projectLanding) return;
    this.closeDash();
    pane.focus({ preventScroll: true });
    pane.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  async goTo(pane) {
    this.closeDash();
    if (pane === "pre") {
      const pre = await this.spawnPreStage();
      if (!pre || open !== this || this.node.mmcBody.projectLanding) return;
      if (this.hosted !== pre) this.mount();
    }
    this.revealPane(pane === "pre" ? this.pre : this.col);
  }

  /**
   * Where a finished guide can go, and what happens to it there.
   *
   * Every target is one of the piece's own bodies — nothing here is a second
   * way of holding a file. What differs between them is what the drawing *does*
   * once it lands, which is why each carries a `does`: a guide the shot is
   * aimed at, a picture the still is built on and a reference named in a prompt
   * are three different instructions, and a row of buttons that all say "send"
   * makes them look like one.
   *
   * `kinds` says what shape a door takes, not what it refuses. A pre-stage
   * renders a still, so it takes one; the bench answers that by cutting the
   * frame under its playhead rather than by greying the door out. What a door
   * genuinely cannot be given — a moving guide out of a photograph — is a door
   * the bench never draws, from the moment the source lands.
   */
  guideTargets() {
    const targets = [];
    const pre = preStageOf(this.node)?.mmcBody;
    if (pre?.takeGuide) {
      // Which slot it lands in is the weights' answer, not this button's — see
      // `PreStageEditor.takeGuide`. Said here because it is the difference
      // between a render aimed at the tracing and a render *of* the tracing,
      // and the press is where somebody would want to know.
      // Three answers, because there are three ways a pre-stage can take a
      // drawing and they do genuinely different things to the render.
      const native = S.preStageReadsGuides(pre.state);
      const branch = S.preStageLoadsBranch(pre.state);
      // And a fourth: on a family that inpaints, the drawing is a mask.
      const mask = S.preStageMasks(pre.state);
      targets.push({
        id: "pre", kinds: ["image"],
        label: mask ? t("Inpaint under it")
          : native || branch ? t("Aim the still at it") : t("Build the still on it"),
        does: mask
          ? t("Repaints the white of the matte over Picture 1 and keeps the rest.")
          : native
            ? t("These weights follow a tracing on their own — nothing to load.")
            : branch
              ? t("Loads the ControlNet branch that reads it.")
              : t("Becomes the pre-stage's init image."),
        // Closes the bench and puts the pre-stage in front, because sending is
        // the end of the errand: the guide exists to be written a prompt
        // around, and the next thing anybody does is write it.
        closeOnSend: true,
        take: (result) => {
          pre.takeGuide(result);   // carries `opId`, which the pre-stage reads
          this.paintFrame();
          this.revealPane(this.pre);
        },
      });
    }
    // The guide slot: not a reference and not a picture the render starts from,
    // but the drawing this shot is aimed at. Offered first, because on a family
    // that has a ControlNet it is what the bench was opened for — the other two
    // are what you do with a tracing when there is nothing to load that reads
    // it.
    //
    // It goes through `takeGuide` on the body rather than writing an asset from
    // here, so a drawing that arrives from the bench lands by exactly the same
    // path as one picked in the Guide tab: same handle rules, same swap of an
    // existing one, same switch thrown on arrival. Two ways in, one attach.
    //
    // A picture or a clip, and only where the family declares a branch. On a
    // family with no ControlNet there is nothing to aim with, which is a real
    // answer and not a missing feature — Qwen-Image-Edit reads a tracing
    // straight out of a picture slot, which is what the pre-stage target above
    // already does.
    //
    // No `kinds`: which shape is right is the shot's question rather than the
    // file's, and `compile._parse_assets` answers it the same way. A clip is
    // what a moving shot wants, one frame aimed at each of its own; a still is
    // one drawing the whole shot is held against, which is unusual, legitimate,
    // and exactly what a one-frame generation wants.
    const body = this.node.mmcBody;
    if (body?.takeGuide && S.controlOf(S.pieceFamily(body.timeline ?? {}))) {
      targets.unshift({
        id: "guide", label: t("Aim the shot at it"),
        does: t("Every frame of the shot follows a frame of the drawing."),
        // The same door, told what it is doing when the drawing does not move.
        doesStill: t("The whole shot is aimed at this one drawing, held throughout."),
        closeOnSend: true,
        // `opId` is why the bench hands over more than a path: which tracing
        // this is decides whether these weights were ever post-trained on it,
        // and the pill says so once it is attached.
        take: (result) => body.takeGuide({
          path: result.path, kind: result.kind, op: result.opId,
        }),
      });
    }
    const shot = this.node.mmcBody;
    if (shot?.takeReference) {
      targets.push({
        id: "shot", label: t("Attach as a reference"),
        does: t("Read as a look, and named in the prompt with @."),
        take: (result) => shot.takeReference({ path: result.path, kind: result.kind }),
      });
    }
    return targets;
  }

  /**
   * Move the finished picture into the reel when the next queue takes the stage.
   *
   * The stage is one box and it is cleared by the next run of its own — see
   * `Stage.begin` — which is right on a canvas — a card beside a node showing last week's render while this
   * week's is sampling would be a card that lies. In a window there is room for
   * both, and the thing that was lost was the comparison: you queue a second
   * take of a shot precisely to look at it beside the first.
   *
   * So the hand-off is the transition rather than the result. A run that starts
   * is what retires whatever the stage was holding; a run that finishes only
   * records what to retire next time. Nothing is copied and nothing is stored —
   * the entry points at the same file the gallery would open, which is why
   * closing the editor loses only the list and not a single render.
   */
  keepTake(stage) {
    if (stage.state === "sampling") {
      if (this.shown) {
        // Newest first. The lip reads outward from the plate: the take nearest
        // the left edge is the one that was on the picture a moment ago, and
        // the further right you look the older it gets. Appending put the
        // newest at the far end of a row that only grows, so the one thing you
        // reach for was the one thing that kept moving away and had to be
        // scrolled back to.
        this.past.prepend(this.take(this.shown));
        this.shown = null;
        this.strip.scrollLeft = 0;
      }
      return;
    }
    if (stage.state === "done" && stage.result) this.shown = stage.result;
  }

  /**
   * One finished render, as it sits on the lip.
   *
   * **No transport.** A thumbnail is not a player: eight scrub bars along a
   * shelf are eight rows of chrome over eight pictures too small to scrub, and
   * the one gesture the lip actually wants — press it, look at it big — was
   * competing with a play button for the same twelve pixels. The whole cell is
   * the button now, and the picture it holds is undecorated.
   *
   * **Still at rest, moving under the pointer.** Ten clips looping at once is
   * not history, it is noise, so nothing plays until it is pointed at — and
   * then it plays, because along a lip of takes of the same shot, with the same
   * truncated filename stem, motion is the only thing that tells one from
   * another. Off the pointer it winds back to its first frame, so the shelf is
   * the same shelf you left.
   */
  take(result) {
    const media = result.isImage
      ? el("img", { class: "mmc-fs-take-media", src: result.url, alt: "" })
      // The media fragment asks for a frame rather than a black rectangle.
      : el("video", {
          class: "mmc-fs-take-media", src: `${result.url}#t=0.1`,
          loop: true, playsinline: true, preload: "metadata",
        });
    // The property, not the attribute: the attribute is only read as the
    // autoplay gate at parse time, and this clip is started by hand.
    if (media.tagName === "VIDEO") media.muted = true;
    const tile = el("button", {
      class: "mmc-fs-take", title: result.name,
      "aria-label": t("Show this render on the picture"),
      onclick: () => this.review(result, tile),
      // The same gesture the plate has: one press puts a take back on the
      // picture, two opens it in the loupe. A shelf of thumbnails is exactly
      // where somebody decides they need to look at one properly.
      ondblclick: () => {
        const source = stageSource(result);
        if (source) openLoupe({ source });
      },
      onkeydown: (event) => this.takeKey(event, tile),
      onpointerenter: () => media.play?.().catch(() => {}),
      onpointerleave: () => {
        if (!media.pause) return;
        media.pause();
        media.currentTime = 0.1;
      },
    }, [
      media,
      // What it cost, which is the one thing about a past take you cannot see by
      // looking at it — and the reason the clock on the plate is worth keeping
      // after the render lands. The filename moved to the tooltip: on a lip of
      // thumbnails it was a row of identical truncated stems.
      el("div", { class: "mmc-fs-take-note",
                  text: result.tookMs ? elapsed(result.tookMs) : "" }),
    ]);
    return tile;
  }

  /** Along the lip without a pointer. The cells are buttons, so Tab already
   *  reaches them; this is the other half of a row — the arrows walk it. */
  takeKey(event, tile) {
    const next = { ArrowRight: "nextElementSibling",
                   ArrowLeft: "previousElementSibling" }[event.key];
    if (!next) return;
    const target = tile[next];
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  // ---- looking at an earlier take -------------------------------------------

  /**
   * Put a take from the lip on the picture.
   *
   * **A layer over the stage, not a picture written into it.** The stage owns
   * exactly one render — the one that is happening — and rebuilds itself on
   * every frame the sampler sends; handing it an older file would be a picture
   * the next preview erases, and a run to put back afterwards. So the take is
   * shown in front of the stage and the stage is left entirely alone. That is
   * also the whole of why this works mid-render: there is no special case for
   * "while sampling", because nothing about the run is being interrupted to
   * show you something else. The progress under the layer goes on being made,
   * and when it lands it lands — on the plate you will come back to, not over
   * the thing you were looking at.
   *
   * @param {object} result  the retired render, as `keepTake` recorded it
   * @param {HTMLElement} tile  the cell on the lip it flies out of
   */
  review(result, tile) {
    // The same press again is the way back — a take already on the picture has
    // nowhere further to go, and pressing it a second time is what people try.
    if (this.reviewing?.tile === tile) { this.endReview(); return; }
    this.endReview({ animate: false });

    const media = result.isImage
      ? el("img", {
          class: "mmc-fs-review-media", src: result.url, alt: result.name,
          onload: (event) => this.reviewSized(event.currentTarget.naturalWidth,
                                              event.currentTarget.naturalHeight, event.currentTarget),
        })
      // The finished stage's playback and audio preference also apply here.
      : el("video", {
          class: "mmc-fs-review-media", src: result.url,
          autoplay: true, controls: true, loop: true, playsinline: true,
          preload: "metadata",
          onloadedmetadata: (event) => this.reviewSized(event.currentTarget.videoWidth,
                                                        event.currentTarget.videoHeight, event.currentTarget),
          onmouseenter: (event) => {
            if (uiSetting("preview_audio", "muted") === "hover") event.currentTarget.muted = false;
          },
          onmouseleave: (event) => {
            if (uiSetting("preview_audio", "muted") === "hover") event.currentTarget.muted = true;
          },
        });
    if (media.tagName === "VIDEO") media.muted = true;

    const reviewClocks = () => [totalTimingChip(result.overallTiming), ...timingChips(result)].filter(Boolean);
    const clocks = el("div", { class: "mmc-stage-side end mmc-stage-times" }, reviewClocks());
    this.reviewCard = el("div", {
      class: "mmc-fs-review-card", "data-media": result.isImage ? "image" : "video",
    }, [
      media,

      // Same footer as the live video, outside the native seek controls.
      // The result carries its own clocks; reviewing it during a later queue
      // must not borrow that queue's timing.
      el("div", { class: "mmc-stage-readout" }, [
        el("div", { class: "mmc-stage-side mmc-stage-actions" }, [
          el("button", {
            class: "mmc-stage-chip mmc-fs-review-back",
            onclick: () => this.endReview(),
          }, [icon("rewind", 13), el("span", { text: t("Back to the render") })]),
          this.previewFrameAction(result, () => media, () => this.reviewing?.result,
            () => this.endReview({ animate: false })),
        ]),
        clocks,
      ]),
    ]);
    // The one control on the picture, as on a card in the chat: it turns the
    // take over to what made it, and the back can put that on the node.
    this.reviewCard.appendChild(turner(this.reviewCard, media, () => takeSlate({
      source: stageSource(result), name: result.name, media, tookMs: result.tookMs,
      home: (scope) => this.takeHome(scope),
    })).button);
    this.stopReviewFooterSize = watchFooterSize(this.reviewCard,
      this.reviewCard.querySelector(".mmc-stage-readout"));
    this.reviewLayer = el("div", {
      class: "mmc-fs-review",
      // The room around the card, which is the same gesture as the room around
      // the plate: press where the picture is not.
      onclick: (event) => { if (event.target === this.reviewLayer) this.endReview(); },
    }, [this.reviewCard]);

    tile.classList.add("up");
    this.dock.appendChild(this.reviewLayer);
    // The scrim arrives on its own clock rather than as part of the flight: it
    // is the room dimming, and the take is the thing crossing it.
    requestAnimationFrame(() => this.reviewLayer?.classList.add("lit"));
    this.reviewing = { result, tile, media, from: tile.getBoundingClientRect() };
    // A save may land before downstream nodes finish. Stage updates this same
    // result object; refresh only its clock row, never the playing review video.
    if (result.totalPending) {
      const state = this.reviewing;
      state.timingTicker = setInterval(() => {
        if (this.reviewing !== state) {
          clearInterval(state.timingTicker);
          state.timingTicker = null;
          return;
        }
        clocks.replaceChildren(...reviewClocks());
        if (!result.totalPending) {
          clearInterval(state.timingTicker);
          state.timingTicker = null;
        }
      }, 1000);
    }
  }

  // ---- the back of a take ---------------------------------------------------

  /** Where a take's settings go back to: a still is the pre-stage's and a
   *  clip the piece's, whichever step is up. See `slate.takeSlate`. */
  takeHome(scope) {
    const node = scope === "prestage" ? preStageOf(this.node) : this.node;
    const target = node?.mmcBody?.presetTarget?.() ?? null;
    return target ? { target, io: node.mmcBody.widgetIO?.() ?? null } : null;
  }

  /**
   * The card has a shape, so it has a size — and only now can the flight be
   * measured. The same two custom properties the stage hands its own dock, for
   * the same reason: which of the two bounds a picture hits first is arithmetic
   * CSS will not do from a ratio alone.
   */
  reviewSized(width, height, media = this.reviewing?.media) {
    if (media !== this.reviewing?.media || !width || !height || !this.reviewCard) return;
    this.reviewCard.style.setProperty("--mmc-review-ar", `${width} / ${height}`);
    this.reviewCard.style.setProperty("--mmc-review-arn", `${width / height}`);
    this.reviewCard.dataset.sized = "1";
    this.flyIn();
  }

  /**
   * The take travels out of its cell onto the plate.
   *
   * A FLIP: the cell's rectangle was taken at the press, the card's is taken
   * once it has been laid out, and the difference between them is played as a
   * transform on the card. Nothing is laid out twice and nothing animates a
   * width, so the picture is never reflowed mid-flight.
   *
   * It is worth the machinery for one reason: it says which take is on the
   * picture without printing a label saying so. The cell it left is still on
   * the lip, dimmed and holding its own footprint, and the line between the two
   * was drawn by the movement.
   */
  flyIn() {
    const state = this.reviewing;
    if (!state || state.flown) return;
    state.flown = true;
    const to = this.reviewCard.getBoundingClientRect();
    const flight = reduced() || !to.width || !state.from?.width
      ? this.reviewCard.animate([{ opacity: 0 }, { opacity: 1 }], REVIEW_FADE)
      : this.reviewCard.animate([{ transform: flipFrom(state.from, to), borderRadius: "10px" },
                                 { transform: "none", borderRadius: "18px" }], REVIEW_FLIGHT);
    // A press that comes back before the take has finished arriving cancels
    // this, and a cancelled animation rejects. Nothing is waiting on it.
    flight.finished.catch(() => {});
  }

  /**
   * Give the picture back. The take flies home to the cell it came from, which
   * is the same sentence read backwards and the reason the lip never has to be
   * searched for where the thing you were looking at went.
   *
   * `animate: false` for the cases where there is no home to fly to: the lip
   * being swapped for the other step's, or the whole editor going away.
   */
  endReview({ animate = true } = {}) {
    const state = this.reviewing;
    if (!state) return;
    clearInterval(state.timingTicker);
    state.timingTicker = null;
    this.stopReviewFooterSize?.();
    this.stopReviewFooterSize = null;
    this.reviewing = null;
    const { tile } = state;
    const layer = this.reviewLayer;
    const card = this.reviewCard;
    this.reviewLayer = null;
    this.reviewCard = null;
    // Before anything is measured: a clip left playing behind a fade is a clip
    // still talking after it is gone.
    state.media.pause?.();
    tile.classList.remove("up");
    layer.classList.remove("lit");

    const animations = card.getAnimations();
    if (!animate) {
      for (const running of animations) running.cancel();
      layer.remove();
      return;
    }
    layer.inert = true;
    // Capture the painted pose before cancellation. Measure the untransformed
    // layout afterwards to compute the destination at the original thumbnail.
    const style = getComputedStyle(card);
    const start = { transform: style.transform, borderRadius: style.borderRadius, opacity: style.opacity };
    for (const running of animations) running.cancel();
    const home = tile.isConnected ? tile.getBoundingClientRect() : null;
    const from = card.getBoundingClientRect();
    const flight = !reduced() && home?.width && from.width
      ? card.animate([start, { transform: flipFrom(home, from), borderRadius: "10px", opacity: 1 }],
                     REVIEW_FLIGHT)
      : card.animate([start, { ...start, opacity: 0 }], REVIEW_FADE);
    const done = () => layer.remove();
    flight.finished.then(done, done);
  }

  // ---- how big the picture is drawn -----------------------------------------

  /**
   * Set the plate's scale and say so, in the one place that has to know: a
   * custom property on the shell, which the picture's two maxima are written
   * in terms of. Nothing is measured and nothing is laid out by hand — the
   * plate goes on centring whatever is in it, so a change of size is a change
   * of size and not a change of position.
   */
  setPlate(scale, { store = true } = {}) {
    this.plateScale = clampPlate(scale);
    this.root.style.setProperty("--mmc-plate-scale", String(this.plateScale));
    this.sizeRead.textContent = `${Math.round(this.plateScale * 100)}%`;
    this.grip.setAttribute("aria-valuenow", String(Math.round(this.plateScale * 100)));
    if (!store) return;
    try { localStorage.setItem(PLATE_KEY, String(this.plateScale)); }
    catch { /* private mode; the session still resizes */ }
  }

  /**
   * The drag. Pointer capture rather than window listeners, so a pointer that
   * leaves the picture — which it does immediately, because the plate is
   * shrinking away from it — keeps steering the thing it grabbed.
   *
   * The movement is read as a fraction of the picture's own size rather than in
   * pixels: dragging an inch has to mean the same amount on a phone-sized
   * portrait render and on a 4K landscape one. Doubled, because the plate grows
   * from its centre and the corner therefore only travels half of what the
   * picture gains.
   */
  gripDown(event) {
    // The card under the shell pans on drag, and the video under this one
    // scrubs; neither is what a grab on the corner means.
    event.preventDefault();
    event.stopPropagation();
    const box = this.sizer.parentElement?.getBoundingClientRect();
    if (!box?.width || !box?.height) return;
    const from = { x: event.clientX, y: event.clientY, scale: this.plateScale };
    this.sizer.classList.add("dragging");
    this.grip.setPointerCapture(event.pointerId);

    const move = (moved) => {
      // Right is wider and up is taller, which is what a handle in the top
      // right corner means. Averaged over the two axes so a diagonal drag —
      // which is how anybody actually grabs a corner — moves at the rate the
      // two edges agree on rather than at their sum.
      const k = ((moved.clientX - from.x) / box.width
                 + (from.y - moved.clientY) / box.height) / 2;
      let next = clampPlate(from.scale * (1 + 2 * k));
      // A little gravity at the three sizes anybody names, and none anywhere
      // else: the drag stays continuous, it just does not slide off 100% by a
      // percent on the way past.
      for (const stop of PLATE_DETENTS) {
        if (Math.abs(next - stop) < PLATE_CATCH) next = stop;
      }
      this.setPlate(next, { store: false });
    };
    const done = () => {
      this.sizer.classList.remove("dragging");
      this.grip.removeEventListener("pointermove", move);
      this.grip.removeEventListener("pointerup", done);
      this.grip.removeEventListener("pointercancel", done);
      // Written once, at the end: a drag across the plate is a hundred moves
      // and localStorage is not a thing to write to a hundred times.
      this.setPlate(this.plateScale);
    };
    this.grip.addEventListener("pointermove", move);
    this.grip.addEventListener("pointerup", done);
    this.grip.addEventListener("pointercancel", done);
  }

  /** The same control without a pointer. It is a button and it takes focus, so
   *  it has to do something when it has it. */
  gripKey(event) {
    const step = { ArrowRight: .05, ArrowUp: .05, "+": .05,
                   ArrowLeft: -.05, ArrowDown: -.05, "-": -.05 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    this.setPlate(this.plateScale + step);
  }

  makeDeskSplit() {
    const label = t("Resize pre-stage and strip");
    return el("div", {
      class: "mmc-fs-desk-split", role: "separator", tabindex: 0, title: label,
      "aria-label": label, "aria-orientation": "vertical", "aria-controls": "mmc-fs-pre-pane",
      onpointerdown: event => this.beginDeskResize(event),
      onpointermove: event => this.moveDeskResize(event),
      onpointerup: event => this.finishDeskResize(event, true),
      onpointercancel: event => this.finishDeskResize(event),
      onlostpointercapture: event => this.finishDeskResize(event),
      onkeydown: event => this.deskSplitKey(event),
    });
  }

  deskBounds() {
    const separator = this.deskSplit.getBoundingClientRect().width;
    if (!separator) return null;
    const min = parseFloat(getComputedStyle(this.pre).minWidth);
    const strip = parseFloat(getComputedStyle(this.col).minWidth);
    const max = this.desk.getBoundingClientRect().width - separator - strip;
    return Number.isFinite(min) && max >= min ? { min, max } : null;
  }

  paintDeskSplit() {
    const bounds = this.deskBounds();
    if (!bounds) return;
    this.deskSplit.setAttribute("aria-valuemin", String(Math.ceil(bounds.min)));
    this.deskSplit.setAttribute("aria-valuemax", String(Math.floor(bounds.max)));
    this.deskSplit.setAttribute("aria-valuenow", String(Math.round(this.pre.getBoundingClientRect().width)));
  }

  setDeskWidth(width, remember = false) {
    this.deskWidth = width;
    if (width === null) this.desk.style.removeProperty("--mmc-fs-pre-width");
    else this.desk.style.setProperty("--mmc-fs-pre-width", `${width}px`);
    this.paintDeskSplit();
    if (!remember) return;
    try { localStorage.setItem(DESK_PRE_WIDTH_KEY, String(width)); }
    catch { /* The panes still resize when storage is unavailable. */ }
  }

  beginDeskResize(event) {
    const bounds = this.deskBounds();
    if (event.button !== 0 || !event.isPrimary || this.deskDrag || !bounds || bounds.min === bounds.max) return;
    event.preventDefault();
    this.deskSplit.focus({ preventScroll: true });
    this.deskDrag = { id: event.pointerId, fromX: event.clientX,
      fromWidth: this.pre.getBoundingClientRect().width, savedWidth: this.deskWidth };
    this.deskSplit.setPointerCapture(event.pointerId);
    this.deskSplit.classList.add("dragging");
  }

  moveDeskResize(event) {
    const drag = this.deskDrag;
    if (!drag || drag.id !== event.pointerId) return;
    const bounds = this.deskBounds();
    if (!bounds) return this.finishDeskResize();
    const width = Math.min(bounds.max, Math.max(bounds.min, drag.fromWidth + event.clientX - drag.fromX));
    this.setDeskWidth(width);
  }

  finishDeskResize(event = null, remember = false) {
    const drag = this.deskDrag;
    if (!drag || event && drag.id !== event.pointerId) return;
    this.deskDrag = null;
    this.deskSplit.classList.remove("dragging");
    if (this.deskSplit.hasPointerCapture(drag.id)) this.deskSplit.releasePointerCapture(drag.id);
    if (remember && this.deskWidth !== drag.savedWidth) this.setDeskWidth(this.deskWidth, true);
    else if (!remember) this.setDeskWidth(drag.savedWidth);
  }

  deskSplitKey(event) {
    const bounds = this.deskBounds();
    const { key } = event;
    if (!bounds || this.deskDrag || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    const width = this.pre.getBoundingClientRect().width;
    const next = key === "Home" ? bounds.min : key === "End" ? bounds.max
      : width + (key === "ArrowRight" ? 16 : -16);
    event.preventDefault();
    this.setDeskWidth(Math.min(bounds.max, Math.max(bounds.min, next)), true);
  }

  /** Give one node's body back to the wrapper the DOM widget positions, and its
   *  picture back to the card that follows the node. */
  /** Whether the cast shelf starts up or folded in the view this body is
   *  drawn in. Both bodies an editor can be — the Creator's, and a PreStage's
   *  H3 branch — answer through the same editor, so this asks the body. */
  setCastDefault(body) {
    if (!body) return;
    // On the body first, because the body is what outlives the editor. A card's
    // editor is rebuilt whenever the segment object under it changes — a preset
    // carrying a strip, the piece cleared, a workflow re-read — and the new one
    // would otherwise start on the canvas's default. The body remembers;
    // whoever builds the next editor stamps it.
    body.castDefaultOpen = true;
    const editor = body.editor;
    if (!editor) return;
    editor.castDefaultOpen = true;
    editor.castOpen = null;
    editor.render?.();
  }

  release(node) {
    const body = node?.mmcBody;
    if (!body) return;
    const editor = body.editor ?? body;
    editor.castShelf?.closeReferences();
    editor.closePromptReference?.();
    editor.closeVoiceClone?.();
    // Home to the canvas, where the shelf is up whenever there is a cast.
    this.setCastDefault(body);
    if (body.stage) {
      body.stage.onState = null;
      body.stage.onIdleTiming = null;
    }
    // Before the body goes home: the grip is the editor's, and a node dropped
    // back on the canvas with a resize handle on its satellite would be sizing
    // a card that is sized by the node.
    if (body.stage?.root.contains(this.sizer)) this.sizer.remove();
    body.onRender = null;
    body.satellite?.undock();
    node.mmcHost?.appendChild(body.root);
  }

  /**
   * Draw the frame the next render will fill: a hairline rectangle at the
   * piece's ratio, and under it the size and the length in plain numbers.
   *
   * An <svg> rather than a div because this is the one shape CSS cannot contain:
   * a box given both a width and a height simply ignores its aspect-ratio, while
   * a replaced element carrying the canvas as its intrinsic size letterboxes
   * exactly the way the picture that replaces it will. The stroke is drawn in
   * user units and told not to scale, so the hairline is a hairline at any size
   * the window gives it. The corner radius cannot take the same treatment — there
   * is no non-scaling-radius — so it is written as a fraction of the canvas
   * instead, which lands near the plate's own 18px at the sizes a frame is
   * actually drawn at. The outline has to be the shape the picture will be.
   */
  paintMark() {
    const piece = this.node.mmcBody?.timeline;
    this.family.textContent = piece ? t(S.familyOf(piece).label) : "";
  }

  paintFrame() {
    if (this.node?.mmcBody?.projectLanding) return;
    const spec = this.node.mmcBody?.frame?.();
    const hasFrame = spec?.width > 0 && spec?.height > 0;
    this.frame.toggleAttribute("data-no-frame", !hasFrame);
    this.frameMedia.replaceChildren();
    const rows = [];
    if (hasFrame) {
      this.dock.style.setProperty("--mmc-fs-frame-arn", String(spec.width / spec.height));
      const holder = document.createElement("span");
      holder.innerHTML = '<svg class="mmc-fs-frame-box" viewBox="0 0 ' + spec.width + ' '
        + spec.height + '" width="' + spec.width + '" height="' + spec.height
        + '"><rect x="0.5" y="0.5" width="' + (spec.width - 1) + '" height="' + (spec.height - 1)
        + '" rx="' + Math.round(spec.width / 45)
        + '" vector-effect="non-scaling-stroke"/></svg>';
      this.frameMedia.append(holder.firstElementChild);
      rows.push(el("div", {
        class: "mmc-fs-frame-note",
        text: spec.width + " × " + spec.height
            + (spec.seconds ? " · " + spec.seconds.toFixed(1) + " s" : ""),
      }));
    } else this.dock.style.removeProperty("--mmc-fs-frame-arn");
    const monitor = this.previewStage?.showing?.() ? null : this.systemMonitor.root;
    replaceStageReadout(this.frameReadout, [...rows, this.frameTimes], monitor);
    this.paintFrameTimes(this.node.mmcBody?.stage?.clockTiming());
  }

  paintFrameTimes(clocks) {
    this.frameTimes.replaceChildren(...[totalTimingChip(clocks?.overallTiming),
      ...timingChips({ ...clocks, showFinal: true })].filter(Boolean));
  }

  releasePreviewStage() {
    const stage = this.previewStage;
    if (!stage) return;
    this.previewStage = null;
    stage.readoutAccessory = null;
    stage.onIdleTiming = null;
    stage.resultChips = this.baseResultChips;
    stage.renderReadout?.();
  }

  /** Put everything back where the canvas expects it. */
  unmount() {
    const context = this.toolsContext;
    this.toolsContext = null;
    // The layer hangs off the dock, which is the shell's, so it would go with
    // it — but the clip inside it would keep playing until the object was
    // collected. Stopped rather than dropped.
    this.endReview({ animate: false });
    this.previewClose?.();
    this.stopLocaleWatch?.();
    this.systemMonitor.destroy();
    this.releasePreviewStage();
    this.deskObserver?.disconnect();
    this.finishDeskResize();
    document.removeEventListener("keydown", this.onKey);
    this.unwatchQueue?.();
    for (const run of Object.values(this.runs)) run.unbindCancel?.();
    this.stopFrameFooterSize();
    api.removeEventListener("promptQueued", this.onQueued);
    this.release(this.node);
    this.release(this.hosted);
    this.hosted = null;
    this.root.remove();
    noteFullscreen(false);
    context?.onClose?.();
  }

  // ---- the queue ------------------------------------------------------------

  /** Named with a trailing underscore so it cannot be mistaken for the `render`
   *  every body in this pack has, which draws rather than queues. */
  render_(requiresPreStage = false) {
    if (this.leaving || this.node.mmcBody?.projectLanding) return;
    // Resolve again at the click: a closed PreStage cannot remain a target
    // between graph removal and an upcoming remount.
    const pre = activePreStageOf(this.node);
    if (requiresPreStage && !pre) { this.paint(); return; }
    const kind = pre ? "pre" : "shot";
    const target = pre ?? this.node;
    // Pressable while a render is running, exactly as ComfyUI's own Queue button
    // is: the queue is a queue, and the whole gesture of lining up three takes
    // and going to make coffee was refused by a button that disabled itself on
    // the first one. What the row says while busy is a status — "Sampling", the
    // step count, how many are behind it — not a lock.
    //
    // Optimistic: `status` will confirm within a tick, but the row has to stop
    // saying Render the instant it is pressed rather than a round trip later.
    const run = this.runs[kind] ?? this.runs.shot;
    run.queued = true;
    this.paint();
    // Exactly what the toolbar's own button calls, batch count included — with
    // the one node this press is about named, so the *other* half of the pair
    // is left alone. Both nodes are outputs of the same graph and a plain queue
    // runs every output in it, which is why one Render used to make a still
    // nobody had asked for whenever the pre-stage's prompt had been touched.
    // ComfyUI's own partial execution; a frontend too old to know the third
    // argument ignores it and runs the graph, which is where this started.
    //
    // A bare array, which is the one shape every frontend that knows the
    // argument at all reads the same way. `{ queueNodeIds: [...] }` is read by
    // 1.47 and 1.49+ and is the whole third argument to 1.44, 1.45 and 1.48 —
    // which forward it verbatim as `partial_execution_targets`, so the server
    // asks whether the node id is a *key* of `{queueNodeIds: [...]}`, finds it
    // is not, counts no output nodes and refuses the prompt: "Prompt has no
    // outputs", from a graph whose output node is sitting right there.
    const before = this.accepted;
    this.inflight += 1;
    const submission = app.queuePrompt(0, 1, [String(target.id)])
      // A rejection here is the exception rather than the rule — ComfyUI
      // swallows the ordinary refusal — and it lands where that one does.
      .catch(() => {})
      .finally(() => {
        this.preSubmissions.delete(submission);
        this.inflight -= 1;
        // The press went out and nothing was accepted while it was in the air:
        // the prompt was refused, and the row goes back to offering the press
        // rather than reporting a render that is not happening. What was wrong
        // with it is on the stage's slate — ComfyUI's own account of a refusal
        // is a side-panel tab and node badges, both behind this shell.
        if (this.inflight || this.accepted !== before) return;
        run.queued = false;
        this.paint();
      });
    if (pre) this.preSubmissions.add(submission);
  }

  /** Whether one half of the pair has work in the queue or on the sampler. */
  busy(kind) {
    const run = this.runs[kind] ?? this.runs.shot;
    return run.queued || run.state === "sampling" || Boolean(run.stage?.cancelTarget());
  }

  /** One run button, saying what its own node is doing. Never disabled — see
   *  `render_`: the queue is a queue, and the title is where the second press
   *  is offered because the label is busy reporting the first. */
  paintRun(button, kind, label) {
    const busy = this.busy(kind);
    const run = this.runs[kind];
    const progress = busy ? samplingProgressLabel(run.progress) : null;
    button.replaceChildren(el("span", { class: "mmc-fs-label" }, [
      busy ? spinner() : icon("play", 16),
      el("span", {
        class: progress ? "mmc-fs-steps" : "",
        text: busy ? progress ?? t("Sampling") : label,
      }),
    ]));
    button.classList.toggle("busy", busy);
    button.title = busy ? t("Queue another render behind this one") : "";
  }

  paintRunGuides() {
    const body = this.node.mmcBody;
    const piece = body?.timeline;
    const locale = uiLocale();
    const guides = body?.projectLanding || activePreStageOf(this.node) ? [] : alignedGuideRenderCards(piece);
    const painted = this.paintedRunGuides;
    if (piece === this.runGuidePiece && locale === this.runGuideLocale
        && guides.length === painted?.length && guides.every(({ segment, index, filename }, i) => {
          const old = painted[i];
          return old.segment === segment && old.index === index && old.filename === filename;
        })) return;
    this.runGuidePiece = piece;
    this.runGuideLocale = locale;
    this.paintedRunGuides = guides;
    this.runGuides.hidden = !guides.length;
    this.runGuides.replaceChildren(...alignedGuideRunButtons(guides, () => {
      if (this.node.mmcBody === body && body.timeline === piece && !body.projectLanding) body.commit();
    }));
  }

  paint() {
    const paired = Boolean(activePreStageOf(this.node));
    const shotCanCancel = !this.cancel.hidden;
    this.run.style.display = paired ? "none" : "";
    this.preRunRow.style.display = paired || !this.preCancel.hidden ? "" : "none";
    this.preRun.disabled = !paired;
    this.paintRun(this.run, "shot", t("Render"));
    this.paintRun(this.preRun, "pre", t("Render still"));
    this.paintRunGuides();
    const videoBusy = this.busy("shot");
    this.root.classList.toggle("mmc-fs-video-busy", videoBusy);
    this.root.classList.toggle("working",
      videoBusy || this.dock.classList.contains("showing") || this.past.childElementCount > 0);
    const sampling = Object.values(this.runs).some((run) => run.state === "sampling");
    const left = Math.max(0, (this.remaining ?? 0) - (sampling ? 1 : 0));
    this.note.textContent = left > 0 ? t("{count} more in the queue", { count: left }) : "";
    const noteRow = paired ? this.preRunRow : this.runRow;
    if (this.note.parentNode !== noteRow) noteRow.appendChild(this.note);
    this.note.hidden = !left;
    this.runRow.style.display = paired && !shotCanCancel ? "none" : "";
  }
}

/** Open the editor on `node`, replacing whatever it was showing. */
export function openFullscreen(node, { enterProject = false } = {}) {
  const body = node?.mmcBody;
  if (!body || body.destroyed) return;
  if (open?.node === node) {
    if (!enterProject) { open.setToolsContext(); return; }
    body.projectLanding = false;
    remount(node);
    body.render();
    return;
  }
  const previous = open;
  const pending = previous?.preSubmissions?.size && pendingPreStageSubmit(previous.node);
  if (pending) return pending.then(() => {
    if (open === previous || !open) return openFullscreen(node, { enterProject });
  });
  close();
  if (enterProject) body.projectLanding = false;
  open = new Fullscreen(node);
  if (enterProject) body.render();
}

/** The strip face's Tools shortcut. Reuse the shell and its own dashboard;
 *  opening it does not choose a destination or run anything. */
export function openFullscreenTools(node, { onReturn = null, onClose = null } = {}) {
  if (!node?.mmcBody) return;
  const preserveShell = open?.node === node;
  const show = () => {
    if (open?.node === node) {
      open.setToolsContext({ onReturn, onClose }, preserveShell);
      open.openDash();
    }
  };
  const opening = openFullscreen(node);
  if (opening) return opening.then(show);
  show();
}

/** Rebuild the columns in place — a PreStage spawned or closed under the editor
 *  is a change to what it hosts, not a reason to tear the whole shell down and
 *  lose the scroll position of everything in it. */
export function remount(node) {
  if (!open || (node && open.node !== node)) return;
  open.mount();
  open.paint();
}

/** Keep a still hand-off beside the video controls that received it. */
export function revealVideoWorkspace(node) {
  if (open?.node === node) open.revealPane(open.col);
}

/**
 * Put the pre-stage in front of whoever is looking, and say whether anybody was.
 *
 * The other half of "send it to the pre-stage": a picture handed over that
 * lands somewhere nobody is looking has to be gone and found again. `false`
 * means this shell is closed or is open on some other node, and the caller
 * opens its own window instead — see `PreStageBody.reveal`.
 */
export function revealPreStage(nodeId) {
  if (!open) return false;
  // By id, because a body knows the id it was built for and not the node object
  // — and either half of the pair counts: the shell hosts the shot and reaches
  // its pre-stage through it, so a send from either lands in the same room.
  const ids = [open.node?.id, preStageOf(open.node)?.id];
  if (nodeId != null && !ids.some((id) => String(id) === String(nodeId))) return false;
  if (open.node.mmcBody.projectLanding) return false;
  open.revealPane(open.pre);
  return true;
}

export function canSendPreviewFrameToPreStage(nodeId) {
  const body = open?.node?.mmcBody;
  return nodeId != null && !!body && !body.projectLanding && String(open.node.id) === String(nodeId)
    && !!body.project?.session.current?.id;
}

function confirmFrameReplacement({ destination = "h3image", replaceInit, detachGuide }) {
  return new Promise(resolve => {
    const room = destination !== "h3image";
    const roomTitle = destination === "sheet" ? "Replace the sheet reference photo?" : "Replace the location source photo?";
    const cancel = el("button", { class: "mmc-pill", type: "button", text: t("Cancel"), onclick: () => close(false) });
    const replace = el("button", { class: "mmc-pill mmc-project-primary", type: "button",
      text: t(room || replaceInit ? "Replace" : "Use this frame"), onclick: () => close(true) });
    const title = t(room ? roomTitle : replaceInit ? "Replace the PreStage init image?" : "Use this frame without the current mask?");
    const dialog = el("div", { class: "mmc-modal mmc-project-dialog mmc-project-compact-dialog",
      role: "alertdialog", "aria-modal": true, "aria-label": title,
      onkeydown: event => {
        if (event.key !== "Tab") return;
        event.preventDefault(); (document.activeElement === cancel ? replace : cancel).focus();
      },
    }, [
      el("div", { class: "mmc-modal-head" }, [el("strong", { text: title })]),
      el("div", { class: "mmc-project-dialog-content" }, [
        !room && el("div", { text: t("The captured frame will become the MiniMax H3 Image init image.") }),
        detachGuide && el("div", { text: t("The existing mask will be detached. Its file stays in the project.") }),
        el("div", { class: "mmc-project-actions", style: { justifyContent: "flex-end" } }, [cancel, replace]),
      ]),
    ]);
    const overlay = el("div", { class: "mmc-overlay", onpointerdown: event => {
      if (event.target === overlay) close(false);
    } }, [dialog]);
    const unmount = mountOverlay(overlay, () => close(false));
    const close = value => { unmount(); resolve(value); };
    cancel.focus();
  });
}

/** A preview action owns both its source player and the project selected when
 * it started. An upload completing during navigation never edits the new one. */
export async function sendPreviewFrameToPreStage(nodeId, file, { isCurrent = () => true, afterCommit } = {}) {
  if (!canSendPreviewFrameToPreStage(nodeId) || !isCurrent()) return false;
  const shell = open, body = shell.node.mmcBody, project = body.project;
  const projectId = project.session.current.id, navigation = project.navigation;
  const valid = () => open === shell && canSendPreviewFrameToPreStage(nodeId) && shell.node.mmcBody === body
    && body.project === project && project.navigation === navigation && project.session.current?.id === projectId && isCurrent();
  const busy = () => shell.busy("pre") || !!shell.preSubmissions?.size;
  const preState = () => {
    const active = preStageOf(shell.node)?.mmcBody;
    if (active) return active.state;
    const saved = decodePreStageSnapshot(project.capture?.()?.prestage);
    return saved ? S.parsePreStage(saved.blob) : null;
  };
  const guides = state => (state?.refs ?? []).filter(ref => ref.role === "guide");
  const editInput = state => JSON.stringify([state?.init ?? null, guides(state)]);
  const canCommit = () => valid() && !busy();
  const url = URL.createObjectURL(file);
  try {
    const choice = await chooseFrameDestination(url, valid);
    if (!choice || !valid()) return false;
    if (busy()) throw new Error(t("Wait for the current PreStage job to finish."));
    const {destination, from} = choice;
    let paired, target;
    if (destination === "h3image") {
      const before = preState(), previousInput = editInput(before), previousArch = before?.arch;
      const sameTarget = () => {
        const state = preState();
        return editInput(state) === previousInput && (!previousArch || state?.arch === previousArch);
      };
      const replaceInit = Boolean(before?.init), detachGuide = guides(before).length > 0;
      if ((replaceInit || detachGuide) && !await confirmFrameReplacement({ replaceInit, detachGuide })) return false;
      if (!canCommit() || !sameTarget()) return false;
      const saved = await uploadProjectFile(projectId, file);
      if (!canCommit() || !sameTarget()) return false;
      paired = await shell.spawnPreStage();
      if (!canCommit() || !sameTarget()) return false;
      if (!paired?.mmcBody?.takePreviewFrame || !saved.path) throw new Error(t("Could not open PreStage for this frame."));
      if (!paired.mmcBody.takePreviewFrame(saved.path, { detachGuide })) return false;
      afterCommit?.();
      if (shell.hosted !== paired) shell.mount();
      shell.revealPane(shell.pre);
      target = paired.mmcBody.frameInputAnchor();
    } else {
      paired = await shell.spawnPreStage();
      if (!canCommit()) return false;
      if (!paired?.mmcBody?.prepareFrameDestination) throw new Error(t("Could not open PreStage for this frame."));
      const room = await paired.mmcBody.prepareFrameDestination(destination, project);
      if (!canCommit() || !room?.ready()) return false;
      if (room.previous && !await confirmFrameReplacement({destination})) return false;
      if (!canCommit() || !room.ready()) return false;
      const saved = await uploadProjectFile(projectId, file);
      if (!canCommit() || !room.ready() || !saved.path) return false;
      target = room.apply(saved.path);
      if (!target) return false;
      afterCommit?.();
      target.focus({preventScroll:true});
    }
    await flyCapturedFrame(url, from, target);
    return true;
  } finally { URL.revokeObjectURL(url); }
}

export function close({ restoreChooser = true } = {}) {
  const closing = open;
  const pending = restoreChooser && closing?.preSubmissions?.size && pendingPreStageSubmit(closing.node);
  if (pending) return pending.then(() => {
    if (open === closing) return close({ restoreChooser });
  });
  open = null;
  // A shell replaced by another node still gives the graph its chooser back.
  const body = closing?.node?.mmcBody;
  if (restoreChooser && body?.project && !body.projectLanding) body.project.onHome();
  closing?.unmount();
}

/** The command and the keybinding both land here. */
export function toggleFullscreen() {
  if (open) return open.leave();
  const node = subject();
  if (node) openFullscreen(node);
}
