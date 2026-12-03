// The stage: the picture, and nothing at all when there is no picture.
//
// The node makes video and used to show none of it. Everything about a
// generation was legible except the generation — the live preview was latent2rgb
// mush on a KSampler nobody could see, and the finished clip only existed if you
// wired a save node to it yourself.
//
// It behaves like every other preview in ComfyUI, which is the point: **absent
// until there is something to show, and then as large as the node will allow.**
// A box reserving space for a render nobody has asked for is a box permanently
// full of nothing, so the element is display:none while idle and the owner is
// told when that changes. The owner is a Satellite (satellite.js): a card that
// floats at the node's right edge, so the picture arrives beside the controls
// rather than displacing them.
//
// Running previews keep their light overlay. A finished video's actions and
// clocks sit below the media, leaving the browser's native transport untouched.
//
// **Everything here keys off the node's own id**, because a render is a subgraph
// and nothing in it is on the canvas:
//
// - `progress_state` carries `parent_node_id`, which is exactly our id for every
//   node the expansion emitted. That is how the step readout finds the sampler.
// - core's `b_preview_with_metadata` carries the same field.
// - KJNodes' `kj_preview_override` carries only the emitting node's raw id,
//   which is ours plus a `GraphBuilder` prefix — so that one is a prefix match.
//   Its own frontend looks for a canvas node with that id, finds none, and does
//   nothing, so listening in on it costs that pack nothing. **That id is not
//   always this run's**, though — see `executing` below for why, and for the
//   second way a frame is known to be ours.
// - `mmc_preview` is this pack's own stand-in for that node when KJNodes is not
//   installed (`livepreview.py`): the same payload under another name, read by
//   the same handler. It names the display id — ours — rather than a raw one.
// - `executing` and `executed` carry `display_node`, which core sets to the
//   parent of every node in an expansion — our id — and which
//   `render.emit_tail` has stamped on the save node besides.

import { app } from "../../../scripts/app.js";
import { api } from "../../../scripts/api.js";
import { el } from "./dom.js";
import { download, outputUrl, uiSetting } from "./api.js";
import { outputReference } from "./output-path.js";
import { openLoupe } from "./loupe.js";
import { cancelPrompt, isHunterRaylightPreview, submission, watchSubmittedPrompts } from "./queue.js";
import { t, watchUiLocale } from "./i18n.js";
import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { projectStageKey, showProjectVideo, submittedPrivateVideoAction, submittedProjectId } from "./project-video.js";
import { ExecutionTiming, ModelLoadingTiming, SamplingStepTiming, StartupTiming, FinishingTiming, samplingEstimate } from "./timing.js";

/** Every event this listens to. `b_preview` is the metadata-less legacy frame:
 *  it names no node, so it is only trusted while `progress_state` already says
 *  one of ours is the thing sampling — see the handler. `mmc_segment` is our
 *  own: the timeline's segment node announcing which segment the queue has
 *  reached, the moment it starts encoding. `mmc_refused` is ours too: the
 *  server turned a prompt away before it was queued (queue.js), which is the
 *  one failure the socket never carries. */
const EVENTS = ["progress_state", "b_preview_with_metadata", "b_preview",
                "kj_preview_override", "mmc_preview", "executing", "executed", "execution_error",
                "execution_start", "execution_success", "execution_interrupted", "mmc_segment", "mmc_refused", "mmc_model_loading", "mmc_sampling_progress", "mmc_finishing_progress",
                "reconnected", "status", "mmc_queue_removed", "mmc_prompt_requested"];

// A workflow tab can unmount its node while ComfyUI keeps rendering. Keep the
// last stage snapshot in this page-level cache so a remounted node can resume
// the same prompt instead of appearing idle. The Blob is the latest transient
// frame; it is never written into the workflow JSON.
const STAGE_RUNTIME = Symbol.for("continuity.stage-runtime.v1");
const runtimeCache = globalThis[STAGE_RUNTIME] ?? (globalThis[STAGE_RUNTIME] = new Map());
const RUNTIME_CACHE_LIMIT = 16;

// Keep wire facts while a workflow has no mounted Stage. This notebook holds
// only bounded event payloads, never DOM nodes or callbacks from a closed view.
const wireJournal = new Map();
const promptOwners = new Map();
const promptQueuedAt = new Map();
const promptRequestedAt = new Map();
const wireNotes = new WeakMap();
let wireSequence = 0, wirePromptId = null;
const WIRE_EVENTS = EVENTS.filter((name) => !["status", "reconnected", "mmc_refused"].includes(name));

function bindPromptOwner(promptId, key, queuedAt = Date.now()) {
  if (!promptId || !key) return;
  const id = String(promptId);
  if (!promptOwners.has(id)) promptOwners.set(id, new Set());
  promptOwners.get(id).add(key);
  if (!promptQueuedAt.has(id)) promptQueuedAt.set(id, queuedAt);
  while (promptOwners.size > 128) {
    const oldest = promptOwners.keys().next().value;
    promptOwners.delete(oldest); promptQueuedAt.delete(oldest); promptRequestedAt.delete(oldest);
  }
}

// Submission ownership must survive closing the view before /prompt replies.
// This observer captures only serialized ids; it never retains a Stage.
watchSubmittedPrompts((output, targets, workflow, context = {}) => {
  const ids = targets.length ? targets : Object.keys(output ?? {});
  const owners = (workflow?.nodes ?? []).filter((node) =>
    typeof node.properties?.mmc_runtime_key === "string"
    && !submittedPrivateVideoAction(output, node.id)
    && ids.some((id) => String(id) === String(node.id) || String(id).startsWith(`${node.id}.`)))
    .map((node) => ({ key: projectStageKey(node.properties.mmc_runtime_key, submittedProjectId(output, node.id)),
      queuedAt: Date.now(), startedAt: context.startedAt }));
  return owners.length ? owners : null;
}, (promptId, owners, context = {}) => {
  for (const owner of owners) {
    bindPromptOwner(promptId, owner.key, owner.queuedAt);
    const startedAt = context.startedAt ?? owner.startedAt;
    if (Number.isFinite(startedAt) && !promptRequestedAt.has(String(promptId))) promptRequestedAt.set(String(promptId), startedAt);
  }
});

function rememberWire(event) {
  const { type, detail } = event;
  if (isHunterRaylightPreview(detail)) return;
  if (type === "executing" && detail == null) return;
  const named = detail?.prompt_id ?? detail?.promptId;
  if (type === "execution_start" && named != null) wirePromptId = String(named);
  const id = named == null ? wirePromptId : String(named);
  if (!id) return;
  if (type === "mmc_prompt_requested" && Number.isFinite(detail.started_at_ms)) {
    if (!promptRequestedAt.has(id)) promptRequestedAt.set(id, detail.started_at_ms);
    while (promptRequestedAt.size > 128) promptRequestedAt.delete(promptRequestedAt.keys().next().value);
  }
  let slot = type;
  if (["mmc_model_loading", "mmc_sampling_progress", "mmc_finishing_progress"].includes(type)) slot += `:${detail.node}`;
  if (type === "executing") slot += `:${typeof detail === "object" ? detail.node : detail}`;
  if (["b_preview", "b_preview_with_metadata", "kj_preview_override", "mmc_preview"].includes(type)) {
    // A schedule-only KJ tick must not replace the last actual picture.
    if (type === "kj_preview_override" && !detail.image) slot = "preview-progress";
    else slot = type === "b_preview" ? "preview-legacy" : "preview-named";
  }
  if (type === "executed") {
    const output = detail.output;
    const kind = output?.mmc_video ? "video" : output?.mmc_image ? "image"
      : output?.mmc_takes?.length ? `takes-${output.mmc_takes[0].segment}` : null;
    if (!kind) return;
    slot += `:${detail.display_node ?? detail.node}:${kind}`;
  }
  const entry = { seq: ++wireSequence, at: Date.now(), promptId: id, type, detail };
  wireNotes.set(event, entry);
  if (!wireJournal.has(id)) wireJournal.set(id, new Map());
  const row = wireJournal.get(id);
  row.delete(slot); row.set(slot, entry);
  if (["execution_success", "execution_error", "execution_interrupted"].includes(type)) {
    row.delete("preview-named"); row.delete("preview-legacy");
  }
  while (row.size > 96) {
    const keys = [...row.keys()];
    row.delete(keys.find((key) => key.startsWith("executing:"))
      ?? keys.find((key) => key !== "execution_start" && !key.startsWith("execution_")) ?? keys[0]);
  }
  wireJournal.delete(id); wireJournal.set(id, row);
  while (wireJournal.size > 32) wireJournal.delete(wireJournal.keys().next().value);
}
for (const name of WIRE_EVENTS) api.addEventListener(name, rememberWire);

/** A progress report this long is a sampler; the loaders and decoders report a
 *  step or two each. What lets the stage open on progress rather than waiting
 *  for a first frame, without opening as an empty black box for as long as a
 *  checkpoint takes to read off disk. */
const OPENS_ON_STEPS = 4;

/** How long a render may go without saying anything before the stage stops
 *  trusting the wire and starts asking the server directly, and how often it
 *  asks once it has started. A slow step is silence too, so the first number is
 *  long enough that an ordinary one never trips it; the ask is a small GET and
 *  only ever happens while nothing else is arriving. */
const QUIET_MS = 30000;
const PROBE_EVERY_MS = 5000;

/** Show delayed progress neutrally: a long sampling step is silence too. */
const STALL_MS = 60000;

/** The step preview's `src` is an object URL revoked the instant the next frame
 *  lands (or a base64 `data:` URL just as long-lived), so every action the
 *  browser's picture menu offers — open in a new tab, save as, copy address —
 *  aims at a URL that has already stopped existing by the time it is used. On
 *  ComfyUI Desktop that is not merely a broken link: opening a live preview
 *  frame in a new window takes the whole app down (#30). The menu is suppressed
 *  on the transient frame only; the finished render below keeps its own, where
 *  the `src` is a real `/view` URL and "save image as" does what it says. */
const noMenu = (event) => event.preventDefault();

/**
 * Double-click the finished picture to open it in the loupe.
 *
 * The stage is as large as the room it is in and no larger — a card beside a
 * node, a plate in the shell — and neither is the size a 4K render was made to
 * be looked at.
 *
 * This used to be `requestFullscreen` on the picture element, which was the
 * cheap answer: the whole display rather than the whole window, Escape already
 * meaning what everyone expects. What it cost was everything a render is
 * actually looked at *for*. Firefox lays its own banner over the top of the
 * screen every time; the picture is fitted to the display and cannot be
 * magnified into; and there is nowhere to put the comparison — which for a
 * render made with the neural refiner on is the whole question. `loupe.js` is
 * the room that answers those, and it is this pack's, so it can carry them.
 *
 * On the finished render only. The step preview is an object URL that the next
 * frame revokes, so a viewer pointed at it would go blank a second later — the
 * same reason that one has no context menu.
 */

/**
 * A finished render as a file anyone can open: `{path, kind}`, or null.
 *
 * The shape every room in this pack takes a source in — the benches, the picker,
 * the loupe — assembled from what the save node reported. Exported because four
 * surfaces were each doing these three lines from their own copy of a result,
 * and the annotation ("name.png [output]") is the kind of detail that is right
 * in three of four places for a while.
 */
export function stageSource(result) {
  const saved = result?.saved;
  if (!saved?.filename) return null;
  return {
    path: outputReference(saved),
    kind: result.isImage ? "image" : "video",
  };
}

export class Stage {
  /**
   * @param {object} spec
   * @param {() => string|number} spec.nodeId  read late: a node pasted from the
   *   clipboard is renumbered after it is built
   * @param {(showing: boolean) => void} [spec.onVisibility]  fired when the
   *   stage appears or disappears — assigned by the Satellite that hosts it,
   *   which shows and hides the floating card off this signal
   */
  /**
   * @param {(state: string, progress: object|null) => void} [spec.onState]
   *   fired on every render with the run's state and step count. `onVisibility`
   *   above answers "is there a picture"; this answers "is it still going",
   *   which is a different question the moment somebody has to draw a Cancel
   *   button — the fullscreen editor's, since ComfyUI's own is behind it.
   */
  /**
   * @param {(saved: object) => HTMLElement[]} [spec.resultChips]  extra chips
   *   for the finished-render overlay, built by the owner from the `executed`
   *   payload — the PreStage's "start frame / end frame / reference" hand-off.
   */
  /**
   * @param {(index: number, promptId: string) => string} [spec.segmentLabel]  how to say which
   *   segment is being rendered — the Timeline passes one that knows the strip
   *   ("Segment 2 of 5"); without it the announce's index shows bare.
   */
  constructor({ nodeId, runtimeKey = null, onVisibility, onState, onGallery, resultChips, segmentLabel,
                onTakes = null, onTakeTiming = null, onRestyle = null, onSeams = null,
                singlePassIndex = () => null }) {
    this.nodeId = nodeId;
    this.runtimeKey = runtimeKey;
    this.workspaceEpoch = 0;
    this.onVisibility = onVisibility;
    this.onState = onState;
    this.onGallery = onGallery;
    this.onRestyle = onRestyle;
    this.resultChips = resultChips;
    this.segmentLabel = segmentLabel;
    this.singlePassIndex = singlePassIndex;
    this.passTimings = new Map();
    this.runTakeReports = new Map();
    this.activeFeatures = null;
    // What each pass of this render wrote, for the body that owns a strip to
    // hand back to the cards that made them. The stage itself has no use for
    // it — it shows one finished piece — but the executed message is where the
    // files are named and there is one of those, not one per node.
    this.onTakes = onTakes;
    this.onTakeTiming = onTakeTiming;
    this.onSeams = onSeams;
    this.state = "idle";
    this.segment = null;     // 1-based index of the segment now rendering
    this.progress = null;    // {step, total}
    this.frame = null;       // object URL or data URI of the newest preview
    this.frameBlob = null;   // durable for this page session across workflow tabs
    this.result = null;      // {url, name} of the finished video
    // Why there is no picture: `{started, items: [{where, what}]}`. `started`
    // says whether the run got as far as the sampler — a refusal never does —
    // and each item is one thing that went wrong, said as where and what.
    this.failure = null;
    // The same items for a press refused *while* this stage is sampling —
    // said in the readout rather than over the live picture. See `mmc_refused`.
    this.refused = null;
    this.startedAt = null;
    this.renderPromptId = null;
    this.timing = new ExecutionTiming();
    this.cancelControls = new Set();
    this.cancelInFlight = new Set();
    this.modelLoading = new ModelLoadingTiming();
    this.stepTiming = new SamplingStepTiming();
    this.startupTiming = new StartupTiming();
    this.finishingTiming = new FinishingTiming();
    this.pendingSegment = null;
    this.loadingProbes = new Set();
    this.loadingVersions = new Map();
    this.observedPrompts = new Set();
    this.ownedPromptIds = new Set();
    this.journalSequence = 0;
    this.offSubmitted = watchSubmittedPrompts(
      (output, targets, workflow) => this.claimsWorkflow(output, targets, workflow)
        ? { key: this.runtimeCacheKey(), epoch: this.workspaceEpoch } : null,
      (promptId, captured, context = {}) => {
        if (captured.epoch !== this.workspaceEpoch || captured.key !== this.runtimeCacheKey()) return;
        this.ownedPromptIds.add(String(promptId));
        while (this.ownedPromptIds.size > 128) this.ownedPromptIds.delete(this.ownedPromptIds.values().next().value);
        bindPromptOwner(promptId, this.runtimeCacheKey());
        this.timing.queued(promptId);
        const requestedAt = context.startedAt ?? submission(promptId)?.startedAt ?? promptRequestedAt.get(String(promptId));
        this.startupTiming.queued(promptId, requestedAt);
        this.timing.requested(promptId, requestedAt);
        if (Number.isFinite(requestedAt)) promptRequestedAt.set(String(promptId), requestedAt);
        this.replayRuntimeEvents();
        this.syncTicker();
        this.renderReadout();
      });
    this.probes = new Set();
    this.probeAgain = new Set();
    this.probeTimes = new Map();
    this.destroyed = false;
    // Which queued prompt the stage believes it is watching, and when it last
    // heard anything about it. Between them they are the whole of the recovery
    // path in `probe()`: the id says what to ask the server about, and the
    // silence says when to start asking.
    this.promptId = null;
    // Whether the running prompt has been seen executing one of our nodes —
    // the ground under `kj_preview_override`, whose own id cannot be trusted.
    this.claimed = false;
    this.lastNewsAt = 0;
    this.probedAt = 0;
    this.probing = false;
    // How long the finished render took, in ms. Held past the run because the
    // clock is the one reading the readout keeps after the picture lands: the
    // whole reason you watch it tick is to know what the next one will cost.
    this.tookMs = null;

    this.media = el("div", { class: "mmc-stage-media" });
    this.rule = el("div", { class: "mmc-stage-rule" });
    this.readout = el("div", { class: "mmc-stage-readout" });
    this.root = el("div", { class: "mmc-stage" }, [this.media, this.rule, this.readout]);
    this.stopFooterSize = watchFooterSize(this.root, this.readout);
    this.offLocale = watchUiLocale(this);

    this.restoreRuntimeState();

    this.onEvent = (event) => this.handle(event.type, event.detail, wireNotes.get(event));
    for (const name of EVENTS) api.addEventListener(name, this.onEvent);

    this.replayRuntimeEvents();
    this.render();
    this.syncTicker();
    if (this.promptId || this.timing.queuedRuns().length) this.recoverTimings(true);
  }

  /** Called when the node body is torn down. Listeners on `api` outlive the DOM
   *  otherwise, and a deleted node would go on decoding previews forever. */
  destroy() {
    this.rememberRuntimeState();
    this.destroyed = true;
    this.offSubmitted();
    this.offLocale();
    this.stopFooterSize();
    for (const name of EVENTS) api.removeEventListener(name, this.onEvent);
    this.releaseFrame();
    clearInterval(this.ticker);
  }

  refreshLocale() {
    if (this.destroyed) return;
    if (this.state === "failed") this.render();
    else this.renderReadout();
  }

  /**
   * Tell the card what shape the picture in it is.
   *
   * A box that hugs a contained image is not something CSS can work out on its
   * own: the shrink-to-fit width of a parent comes from the image's *intrinsic*
   * width, which ignores any cap on its height — so a portrait render in a
   * height-limited card sat in the middle of a box as wide as the file, with
   * black down both sides. On a satellite that never showed, because there the
   * card's height is the node's and width is the only free axis. Docked in the
   * fullscreen editor, where both axes are bounded, it was the whole shape of
   * the thing.
   *
   * So the one fact CSS cannot derive is measured off the media and handed over,
   * and `aspect-ratio` does the rest. Called from the media's own load, because
   * that is the first moment either size is known.
   *
   * **Twice, in two forms, because the ratio and the number are not the same
   * thing to CSS.** `aspect-ratio` takes `w / h`, which cannot be multiplied by
   * anything; the docked card has to work out which of its two bounds it hits
   * first and that is arithmetic, so it gets the number as well. `data-sized`
   * says the measurement has happened at all — the card has no shape to hug
   * before a picture lands, and a failed render never gets one.
   */
  setAspect(width, height) {
    if (!width || !height) return;
    this.root.style.setProperty("--mmc-media-ar", `${width} / ${height}`);
    this.root.style.setProperty("--mmc-media-arn", `${width / height}`);
    this.root.dataset.sized = "1";
  }

  clearAspect() {
    this.root.style.removeProperty("--mmc-media-ar");
    this.root.style.removeProperty("--mmc-media-arn");
    delete this.root.dataset.sized;
  }

  releaseFrame() {
    if (this.frameUrl) URL.revokeObjectURL(this.frameUrl);
    this.frameUrl = null;
  }

  workflowCacheKey() {
    try {
      return typeof this.runtimeKey === "function" ? this.runtimeKey() : this.runtimeKey;
    } catch { return null; }
  }

  runtimeCacheKey() {
    const scope = this.projectVideoScope;
    if (scope && !scope.visible) return null;
    return projectStageKey(this.workflowCacheKey(), scope?.id);
  }

  useProjectVideo(id, visible) {
    const previous = this.projectVideoScope;
    if (previous?.id === id && previous.visible === visible) return;
    this.rememberRuntimeState();
    this.projectVideoScope = { id, visible };
    this.workspaceEpoch++;
    this.timing = new ExecutionTiming();
    this.modelLoading = new ModelLoadingTiming();
    this.stepTiming = new SamplingStepTiming();
    this.startupTiming = new StartupTiming();
    this.finishingTiming = new FinishingTiming();
    this.passTimings = new Map();
    this.runTakeReports = new Map();
    this.observedPrompts = new Set();
    this.ownedPromptIds = new Set();
    this.journalSequence = 0;
    this.pendingSegment = null;
    this.loadingProbes.clear();
    this.loadingVersions.clear();
    this.probes.clear();
    this.probeAgain.clear();
    this.probeTimes.clear();
    this.probing = false;
    this.reset({ redraw: false });
    if (visible) {
      this.restoreRuntimeState({ onlyIfIdle: true });
      this.replayRuntimeEvents();
    }
    this.render();
    this.syncTicker();
  }

  restoreProjectVideo(id, saved, url, previous = null) {
    const refreshing = previous && this.state === "done" && this.result === previous;
    if (this.destroyed || this.projectVideoScope?.id !== id || !this.projectVideoScope.visible
        || (this.state !== "idle" && !refreshing) || this.promptId || this.timing.queuedRuns().length
        || (refreshing && previous.url === url)) return;
    this.state = "done";
    this.result = { url, name: saved.filename, saved, isImage: false, projectId: id };
    this.render();
  }

  rememberRuntimeState() {
    const key = this.runtimeCacheKey();
    if (!key) return;
    const frame = this.frameUrl ? null : this.frame;
    const snapshot = {
      state: this.state, segment: this.segment, progress: this.progress,
      activeFeatures: this.activeFeatures, runTakeReports: this.runTakeReports,
      frame, frameBlob: this.frameBlob, frameIsClip: this.frameIsClip,
      result: this.result, failure: this.failure, refused: this.refused,
      startedAt: this.startedAt, renderPromptId: this.renderPromptId,
      promptId: this.promptId, claimed: this.claimed,
      lastNewsAt: this.lastNewsAt, probedAt: this.probedAt, tookMs: this.tookMs,
      metaFrameAt: this.metaFrameAt, timing: this.timing, passTimings: this.passTimings,
      modelLoading: this.modelLoading,
      stepTiming: this.stepTiming, pendingSegment: this.pendingSegment,
      startupTiming: this.startupTiming,
      finishingTiming: this.finishingTiming,
      observedPrompts: [...this.observedPrompts],
      ownedPromptIds: [...this.ownedPromptIds], journalSequence: this.journalSequence,
    };
    runtimeCache.delete(key);
    runtimeCache.set(key, snapshot);
    while (runtimeCache.size > RUNTIME_CACHE_LIMIT) {
      runtimeCache.delete(runtimeCache.keys().next().value);
    }
  }

  restoreRuntimeState({ onlyIfIdle = false } = {}) {
    if (onlyIfIdle && (this.state !== "idle" || this.promptId)) return false;
    const key = this.runtimeCacheKey();
    const saved = key ? runtimeCache.get(key) : null;
    if (!saved) return false;
    Object.assign(this, {
      state: saved.state, segment: saved.segment, progress: saved.progress,
      activeFeatures: saved.activeFeatures ?? null,
      runTakeReports: saved.runTakeReports ?? this.runTakeReports,
      frameIsClip: saved.frameIsClip, result: saved.result,
      failure: saved.failure, refused: saved.refused,
      startedAt: saved.startedAt, renderPromptId: saved.renderPromptId,
      promptId: saved.promptId, claimed: saved.claimed,
      lastNewsAt: saved.lastNewsAt, probedAt: saved.probedAt,
      tookMs: saved.tookMs, metaFrameAt: saved.metaFrameAt,
      timing: saved.timing ?? this.timing,
      modelLoading: saved.modelLoading ?? this.modelLoading,
      stepTiming: saved.stepTiming ?? this.stepTiming,
      startupTiming: saved.startupTiming ?? this.startupTiming,
      finishingTiming: saved.finishingTiming ?? this.finishingTiming,
      pendingSegment: saved.pendingSegment ?? null,
      passTimings: saved.passTimings ?? this.passTimings,
      observedPrompts: new Set(saved.observedPrompts ?? []),
      ownedPromptIds: new Set(saved.ownedPromptIds ?? []),
      journalSequence: saved.journalSequence ?? 0,
      frameBlob: saved.frameBlob ?? null,
    });
    for (const id of this.ownedPromptIds) bindPromptOwner(id, key);
    if (this.frameBlob && typeof URL.createObjectURL === "function") {
      this.frameUrl = URL.createObjectURL(this.frameBlob);
      this.frame = this.frameUrl;
    } else {
      this.frame = saved.frame ?? null;
    }
    return true;
  }

  claimsWorkflow(output, targets, workflow) {
    if (submittedPrivateVideoAction(output, this.nodeId())) return false;
    if (!this.claims({ nodes: Object.keys(output ?? {}), targets })) return false;
    if (this.projectVideoScope && submittedProjectId(output, this.nodeId()) !== this.projectVideoScope.id) return false;
    return this.matchesWorkflow(workflow);
  }

  matchesWorkflow(workflow) {
    const key = this.workflowCacheKey();
    if (!this.runtimeKey) return true;
    if (!key || this.projectVideoScope?.visible === false) return false;
    const node = workflow?.nodes?.find((entry) => String(entry.id) === String(this.nodeId()));
    return node?.properties?.mmc_runtime_key === key;
  }

  ownsPrompt(promptId) {
    const key = this.runtimeCacheKey();
    if (!this.runtimeKey) return true;
    if (!key) return false;
    if (promptId == null) return false;
    const id = String(promptId);
    return this.ownedPromptIds.has(id) || promptOwners.get(id)?.has(key) === true;
  }

  runtimeEventAllowed(type, detail, promptId) {
    if (type === "mmc_refused" && detail?.privateVideoNodes?.includes(String(this.nodeId()))) return false;
    if (!this.runtimeKey) return true;
    if (!this.runtimeCacheKey()) return false;
    if (["status", "reconnected"].includes(type) || (type === "executing" && detail == null)) return true;
    if (type === "mmc_refused") return this.matchesWorkflow(detail?.workflow) && (!this.projectVideoScope
      || (detail?.projectIds?.[this.nodeId()] ?? null) === this.projectVideoScope.id);
    return this.ownsPrompt(promptId ?? detail?.prompt_id ?? detail?.promptId ?? wirePromptId);
  }

  replayRuntimeEvents() {
    const key = this.runtimeCacheKey();
    if (!key) return;
    const ids = new Set(this.ownedPromptIds);
    for (const [id, owners] of promptOwners) if (owners.has(key)) ids.add(id);
    for (const id of ids) {
      const requestedAt = promptRequestedAt.get(id) ?? submission(id)?.startedAt;
      this.startupTiming.queued(id, requestedAt);
      this.timing.requested(id, requestedAt);
      if (!this.ownedPromptIds.has(id)) {
        this.ownedPromptIds.add(id);
        this.timing.queued(id, promptQueuedAt.get(id) ?? Date.now());
      }
    }
    while (this.ownedPromptIds.size > 128) this.ownedPromptIds.delete(this.ownedPromptIds.values().next().value);
    const entries = [...ids].flatMap((id) => [...(wireJournal.get(id)?.values() ?? [])])
      .filter((entry) => entry.seq > this.journalSequence).sort((a, b) => a.seq - b.seq);
    try {
      for (const entry of entries) {
        this.replayAt = entry.at;
        this.handle(entry.type, entry.detail, entry);
      }
    } finally { this.replayAt = null; }
  }

  eventNow() { return this.replayAt ?? Date.now(); }

  /** Only observed pass boundaries can measure a card; history has no such clock. */
  startPass(index, promptId) {
    if (this.replayAt != null || promptId == null || !Number.isInteger(index) || index < 1) return;
    const id = String(promptId);
    let passes = this.passTimings.get(id);
    if (!passes) {
      passes = new Map();
      this.passTimings.set(id, passes);
      while (this.passTimings.size > 64) this.passTimings.delete(this.passTimings.keys().next().value);
    }
    if (passes.has(index)) return;
    const now = this.eventNow();
    for (const pass of passes.values()) {
      if (pass.end == null) pass.end = now;
    }
    passes.set(index, { start: now, end: null });
  }

  timedTakes(reported, promptId, recovered) {
    const passes = this.passTimings.get(String(promptId));
    return reported.map((report) => {
      if (Number.isFinite(report.generation_ms) && report.generation_ms > 0) return report;
      const pass = passes?.get(Number(report.segment));
      if (!pass) return report;
      if (pass.end == null && !recovered && this.replayAt == null) pass.end = this.eventNow();
      const ms = pass.end == null ? null : pass.end - pass.start;
      return Number.isFinite(ms) && ms > 0 ? { ...report, generation_ms: ms } : report;
    });
  }

  rememberTakes(reported, promptId, prompt = null) {
    if (promptId == null) return;
    const id = String(promptId), row = this.runTakeReports.get(id) ?? { reports: new Map(), prompt };
    row.prompt ??= prompt;
    for (const report of reported) {
      // Cached outputs belong to their original generation, never this run's
      // near-zero replay. New servers stamp the measured prompt explicitly.
      if (report.sampling_prompt_id != null ? String(report.sampling_prompt_id) !== id
          : !this.passTimings.get(id)?.has(Number(report.segment))) continue;
      row.reports.set(`${report.segment}:${outputReference(report)}`, { ...report });
    }
    this.runTakeReports.set(id, row);
    while (this.runTakeReports.size > 64) this.runTakeReports.delete(this.runTakeReports.keys().next().value);
  }

  publishTakeTiming(promptId) {
    if (promptId == null) return;
    const id = String(promptId), row = this.runTakeReports.get(id), run = this.timing.runs.get(id);
    const clock = run && this.timing.overall(run, this.eventNow());
    if (!row?.reports.size || run?.terminal !== "execution_success"
        || clock?.active !== false || !Number.isFinite(clock.elapsedMs)) return;
    this.onTakeTiming?.([...row.reports.values()].map((report) => ({ ...report,
      run_total_ms: clock.elapsedMs, run_total_scope: "execution_run",
    })), { promptId: id, prompt: row.prompt });
  }

  /** Is `id` this node, or something the expansion emitted from it? */
  ours(id) {
    if (id === null || id === undefined) return false;
    const mine = String(this.nodeId());
    const other = String(id);
    return other === mine || other.startsWith(`${mine}.`);
  }

  /** Whether there is anything worth taking up room for. */
  showing() {
    return this.state !== "idle" || this.finishingTiming.read(this.promptId) !== null;
  }

  // ---- the wire ------------------------------------------------------------

  handle(type, detail, note = {}) {
    if (isHunterRaylightPreview(detail)) return;
    if (!this.runtimeEventAllowed(type, detail, note?.promptId)) return;
    if (note?.seq) this.journalSequence = Math.max(this.journalSequence, note.seq);
    // Core's frontend emits a bare null for the queue's final `executing`,
    // after history has been filed. Reconnection also need not have a payload.
    if (type === "reconnected" || (type === "executing" && detail === null)) {
      this.recoverTimings(true);
      return;
    }
    if (!detail) return;
    switch (type) {
      case "execution_start":
        // A new queue — and not necessarily *this* stage's queue. Every stage on
        // the page hears every prompt, and a piece is routinely two of them: the
        // shot and the pre-stage that feeds it. Clearing here cleared the shot's
        // finished render the moment you stepped over to the pre-stage and made
        // a still, and cleared it past recovery — the fullscreen lip is handed
        // the picture by the run that *starts*, and no run ever started for the
        // shot, so the take was not retired to the shelf either. It was simply
        // gone.
        //
        // So the clearing moved to `begin`, which is the first word that the
        // run is ours. Until then the last render stays up, which is what the
        // reader wants anyway while a checkpoint is being read off disk.
        //
        // Kept even though this stage may turn out to have no part in the run:
        // it is the only place the prompt id is ever said, and by the time the
        // stage knows the render is its own the message has long gone by.
        if (this.timing.runs.get(String(detail.prompt_id))?.terminal) break;
        this.promptId = detail.prompt_id == null ? null : String(detail.prompt_id);
        this.observePrompt(this.promptId);
        this.timing.start(this.promptId, detail.timestamp, this.eventNow());
        this.startupTiming.start(this.promptId, detail.timestamp, this.eventNow());
        this.claimed = this.runtimeCacheKey() ? this.ownsPrompt(this.promptId) : this.claims(submission(this.promptId));
        this.lastNewsAt = this.eventNow();
        this.syncCancelButtons();
        this.rememberRuntimeState();
        break;

      case "executing":
        // The executor stepping into a node of the running prompt, which it
        // names by its display node: for anything in an expansion, the node
        // that expanded it. Nothing opens on this — the loaders execute long
        // before the sampler does, and a box that opened on them is the empty
        // box `OPENS_ON_STEPS` exists to avoid — but from here on the run is
        // known to be ours, whatever the previewer calls itself.
        //
        // Unlike `executed`, the frontend does not pass the message through:
        // it dispatches `display_node || node` alone, a bare id string. Read
        // as an object it named nobody, the claim never happened, and a
        // pre-stage after a chat render sat blank until the cache let go.
        if (String(detail) !== String(this.nodeId())) break;
        this.claimed = true;
        this.news();
        this.rememberRuntimeState();
        break;

      case "status":
        // Some frontends announce a reattached socket only by sending the queue
        // state down it. A `status` arriving in the middle of a long silence is
        // that, near enough, and costs one small GET to act on.
        if (detail.exec_info?.queue_remaining === 0 && this.timing.queuedRuns().length) this.recoverTimings(true);
        else if (this.quiet() > QUIET_MS) this.recoverTimings();
        break;

      case "mmc_queue_removed":
        this.timing.removed(detail.prompt_id, this.eventNow());
        this.startupTiming.settle(detail.prompt_id);
        this.syncTicker();
        this.renderReadout();
        break;

      case "mmc_prompt_requested":
        this.startupTiming.queued(detail.prompt_id, detail.started_at_ms);
        this.timing.requested(detail.prompt_id, detail.started_at_ms);
        if (this.result?.promptId === String(detail.prompt_id)) this.startupTiming.attach(detail.prompt_id, this.result);
        this.renderReadout();
        break;

      case "execution_success":
        this.endTiming(type, detail);
        break;

      case "mmc_model_loading":
        if (!this.ours(detail.node) || !this.ownsPrompt(detail.prompt_id)) break;
        this.noteModelLoading(detail, detail.prompt_id);
        break;

      case "mmc_sampling_progress":
        if (!this.ours(detail.node) || !this.ownsPrompt(detail.prompt_id)) break;
        this.noteSamplingProgress(detail, detail.prompt_id);
        break;

      case "mmc_finishing_progress":
        if (!this.ours(detail.node) || !this.ownsPrompt(detail.prompt_id)) break;
        this.noteFinishingProgress(detail, detail.prompt_id);
        break;

      case "progress_state": {
        // The native handler's verified sampler snapshot has a real node id.
        // Once available it owns both count and average; decoder progress and
        // delayed preview counters must not replace it with a different scale.
        const promptId = detail.prompt_id ?? this.promptId;
        const observed = this.stepTiming.read(promptId);
        if (observed?.total > 0) break;
        // Every node the expansion emitted reports `parent_node_id` = our id.
        // The one with the most steps is the sampler; the loaders and decoders
        // report a step or two each and would otherwise win the race.
        let best = null;
        for (const entry of Object.values(detail.nodes ?? {})) {
          if (!this.ours(entry.parent_node_id) && !this.ours(entry.node_id)) continue;
          if (observed?.status === "sampling" && String(entry.node_id) !== observed.sampler_node_id) continue;
          if (entry.state !== "running") continue;
          if (!best || (entry.max ?? 0) > (best.max ?? 0)) best = entry;
        }
        if (!best) break;
        if (!this.acceptPrompt(detail.prompt_id ?? best.prompt_id)) break;
        this.claimed = true;
        this.news();
        // The stage opens the moment something with real steps is running —
        // not on the loaders (their one-step reports stay below the
        // threshold), and not waiting for a first preview frame either, which
        // may simply never arrive (preview method off, or a frontend that
        // stopped carrying metadata on the frames).
        // Against the run rather than against the picture: with the last
        // render left up until this one is known to be ours (see
        // `execution_start`), "there is something in the box" no longer means
        // "a render is under way", and a stage that asked the box would never
        // start the clock on the second take at all.
        if (this.state !== "sampling" || this.renderPromptId !== this.promptId) {
          if ((best.max ?? 0) < OPENS_ON_STEPS) break;
          this.begin();
          this.render();
        }
        this.progress = { step: best.value ?? 0, total: best.max ?? 0 };
        this.renderReadout();
        break;
      }

      case "b_preview_with_metadata":
        // Core's own previewer. Rarely seen any more: both of the previewers
        // patched onto our renders — KJNodes' and the pack's own
        // (`mmc_preview`) — switch core's off while they sample, so this is
        // left for a sampler some pass reaches that neither wraps.
        if (!this.ours(detail.parentNodeId) && !this.ours(detail.nodeId)) break;
        if (!this.acceptPrompt(detail.promptId ?? detail.prompt_id)) break;
        this.news();
        this.metaFrameAt = this.eventNow();
        this.begin();
        this.releaseFrame();
        this.frameBlob = detail.blob;
        this.frameUrl = URL.createObjectURL(detail.blob);
        this.frame = this.frameUrl;
        this.frameIsClip = false;
        this.render();
        break;

      case "b_preview": {
        // The legacy frame: a bare blob, naming no node. Only trusted while
        // this stage is already sampling — the queue runs one thing at a time,
        // so while ours is the sampler every frame on the wire is ours. Stands
        // down whenever the metadata variant is flowing, which carries the
        // same picture with a name on it.
        if (this.state !== "sampling") break;
        if (this.renderPromptId !== this.promptId) break;
        if (this.metaFrameAt && this.eventNow() - this.metaFrameAt < 2000) break;
        const blob = detail instanceof Blob ? detail : detail.blob;
        if (!blob) break;
        this.news();
        this.releaseFrame();
        this.frameBlob = blob;
        this.frameUrl = URL.createObjectURL(blob);
        this.frame = this.frameUrl;
        this.frameIsClip = false;
        this.render();
        break;
      }

      case "kj_preview_override":
      case "mmc_preview": {
        // Ours by the id on the frame — or by the run, because the id is
        // whichever node first built this previewer, not the one sampling now.
        // ComfyUI caches a node's output by its inputs, and means to add the
        // node's own id to that key for a node that reads `UNIQUE_ID`; for a
        // V3 node it never does, because `_io.py` files the hidden inputs as
        // one-tuples and `caching.py` looks for the bare string. So the same
        // weights previewed under the chat's id go on answering under it
        // when the pre-stage samples them next, and the other way round, and
        // a stage that trusted the id alone showed nothing until the file
        // landed.
        const framePrompt = detail.prompt_id == null ? this.promptId : String(detail.prompt_id);
        if (!this.ours(detail.node_id) && (!this.claimed || framePrompt !== this.promptId)) break;
        if (!this.acceptPrompt(framePrompt)) break;
        this.news();
        // The boundary-0 message carries the sigma schedule and often no picture
        // at all. Take the step count from it, but do not open the stage on it —
        // see above. Written after `begin`, whose clearing of the last render
        // would take the count with it on the frame that opens the box.
        const progress = Number.isFinite(detail.total)
          ? { step: detail.step ?? 0, total: detail.total } : null;
        if (!detail.image) {
          if (progress && !this.stepTiming.read(this.promptId)) this.progress = progress;
          this.rememberRuntimeState();
          break;
        }
        this.begin();
        if (progress && !this.stepTiming.read(this.promptId)) this.progress = progress;
        this.releaseFrame();
        this.frameBlob = null;
        this.frame = `data:${detail.mime || "image/jpeg"};base64,${detail.image}`;
        // With NVENC available the pack encodes the step clip as video/mp4,
        // which an <img> renders as a black box. webp — animated or not — and
        // jpeg are images either way.
        this.frameIsClip = (detail.mime || "").startsWith("video/");
        this.render();
        break;
      }

      case "executed":
        // `render.emit_tail` stamped our id on the save node, so this is our
        // render coming back even though the node that made it is not on the
        // canvas.
        if (String(detail.display_node) !== String(this.nodeId())) break;
        if (!this.acceptPrompt(detail.prompt_id, { completed: true })) break;
        this.finish(detail.output, { promptId: detail.prompt_id ?? this.promptId });
        break;

      case "mmc_segment":
        // The segment node announcing itself as it starts to encode — the one
        // signal that says *whose* steps the sampler's are about to be. Held
        // until the next announce: the sampler, the decoders and any refine
        // pass that follow all belong to the same segment.
        if (!this.ours(detail.node)) break;
        this.news();
        const nextSegment = detail.index ?? null;
        const newSegment = this.pendingSegment?.promptId !== this.promptId || this.pendingSegment?.index !== nextSegment;
        this.segment = nextSegment;
        this.pendingSegment = { promptId: this.promptId, index: this.segment };
        if (newSegment) {
          this.activeFeatures = null;
          this.stepTiming.resetView(this.promptId);
          this.progress = null;
        }
        this.startPass(this.segment, this.promptId);
        this.renderReadout();
        break;

      case "execution_interrupted":
        this.endTiming(type, detail);
        // Cancelled. There is no `executed` and no `execution_error` coming, so
        // without this the stage sat on "sampling" forever — and everything that
        // reads `onState` sat with it: the fullscreen editor's Render button
        // stayed a readout of a run that had already stopped, with no way back
        // to a button short of closing the editor.
        //
        // The error's node can be anywhere in the expansion; its prompt id,
        // unlike that node id, reliably identifies the run being interrupted.
        if (this.state !== "sampling") break;
        if (!this.sameRender(detail.prompt_id)) break;
        // Back to nothing, rather than leaving the last preview frame up: it is
        // a step of a video that was never finished, and a stage still showing
        // it reads as a render that landed.
        this.reset();
        break;

      case "execution_error": {
        this.endTiming(type, detail);
        if (detail.prompt_id && this.promptId && String(detail.prompt_id) !== String(this.promptId)) break;
        // A later node can fail after our save succeeded. Keep that valid file
        // and finalize its total without replacing it with a failure slate.
        if (this.state === "done" && this.result?.promptId === String(detail.prompt_id)) break;
        // Ours if the node that raised is in our expansion — or if the press
        // that queued this prompt was ours and the node that raised is a
        // loader wired in upstream: the failure is still the answer to that
        // press, and a stage that only listened for its own id sat idle while
        // ComfyUI marked a node behind the fullscreen shell.
        const sent = submission(detail.prompt_id);
        if (!this.ours(detail.node_id) && !this.claims(sent)) break;
        const title = sent?.titles?.[String(detail.node_id)];
        this.fail([{
          where: this.ours(detail.node_id) ? null : title ?? detail.node_type ?? null,
          what: detail.exception_message || "the render failed",
        }], { started: true });
        break;
      }

      case "mmc_refused":
        // Never queued, so nothing else is coming: this is the whole story of
        // the press. Ours if a refused node is ours, or the press named us, or
        // — a plain queue naming nobody — we were in the graph it sent.
        if (!detail.items?.some((item) => this.ours(item.nodeId))
            && !this.claims(detail)) break;
        // A second press, refused while the first is still on the sampler:
        // the picture in the box is a render that is happening, and a slate
        // over it would say the opposite. The refusal rides the readout
        // instead, the way a stall does, for the rest of the run.
        if (this.state === "sampling") {
          this.refused = detail.items;
          this.renderReadout();
          break;
        }
        this.fail(detail.items, { started: false });
        break;
    }
  }

  /** Whether a submission — `{targets, nodes|titles}` — was this node's press:
   *  named as a target, or in a graph queued whole. */
  claims(sent) {
    if (!sent) return false;
    if (sent.targets?.length) return sent.targets.some((id) => this.ours(id));
    const ids = sent.nodes ?? Object.keys(sent.titles ?? {});
    return ids.some((id) => this.ours(id));
  }

  /** Frames without ids belong to the active queue. Named late messages from
   *  a previous queue must not start a fresh clock or overwrite its successor. */
  acceptPrompt(promptId, { completed = false } = {}) {
    const id = promptId == null ? this.promptId : String(promptId);
    if (!this.ownsPrompt(id)) return false;
    const known = id == null ? null : this.timing.runs.get(id);
    if (!completed && known?.terminal) return false;
    if (id && this.promptId && id !== this.promptId && this.observedPrompts.has(id)) return false;
    // A stage mounted/reconnected after execution_start can learn the current
    // prompt from progress. Its missing start time stays unknown until history.
    if (id) this.promptId = id;
    this.timing.get(id);
    this.observePrompt(id);
    return true;
  }

  observePrompt(id) {
    if (id) this.observedPrompts.add(id);
    while (this.observedPrompts.size > 64) this.observedPrompts.delete(this.observedPrompts.values().next().value);
  }

  sameRender(promptId) {
    return promptId == null ? this.renderPromptId === this.promptId
      : String(promptId) === this.renderPromptId;
  }

  cancelTarget() {
    const running = this.state === "sampling" ? this.renderPromptId : null;
    if (running && !this.timing.runs.get(running)?.terminal) return running;
    const id = this.promptId;
    if (id && !this.timing.runs.get(id)?.terminal &&
        (this.ownedPromptIds.has(id) || (this.runtimeKey && this.ownsPrompt(id)))) return id;
    return this.timing.queuedRuns()[0]?.promptId ?? null;
  }

  bindCancelButton(button, onTargetChange) {
    let previous;
    const update = () => {
      const id = this.cancelTarget();
      button.hidden = !id;
      button.disabled = !id || this.cancelInFlight.has(id);
      const changed = previous !== undefined && previous !== id;
      previous = id;
      if (changed) onTargetChange?.();
    };
    const click = async () => {
      const id = this.cancelTarget();
      if (!id || id !== previous || this.cancelInFlight.has(id)) return;
      this.cancelInFlight.add(id);
      this.syncCancelButtons();
      try {
        const status = await cancelPrompt(id);
        if (status === null && !this.destroyed) this.recoverTimings(true);
      } catch (error) {
        app.extensionManager?.toast?.add({ severity: "error", summary: t("Could not cancel the render."),
          detail: error.message });
      } finally {
        this.cancelInFlight.delete(id);
        this.syncCancelButtons();
      }
    };
    button.addEventListener("click", click);
    this.cancelControls.add(update);
    update();
    return () => {
      this.cancelControls.delete(update);
      button.removeEventListener("click", click);
      button.hidden = true;
    };
  }

  syncCancelButtons() {
    for (const update of this.cancelControls) update();
  }

  endTiming(type, detail) {
    const id = detail.prompt_id == null ? this.promptId : String(detail.prompt_id);
    this.timing.stop(id, type, detail.timestamp, this.eventNow());
    this.startupTiming.settle(id);
    if (this.result?.promptId === id) this.startupTiming.attach(id, this.result);
    this.modelLoading.settle(id);
    if (this.result?.promptId === id) this.modelLoading.attach(id, this.result);
    this.finishingTiming.settle(id);
    if (this.result?.promptId === id) this.finishingTiming.attach(id, this.result);
    this.publishTakeTiming(id);
    this.renderReadout();
    this.syncTicker();
    const run = id == null ? null : this.timing.runs.get(id);
    if (run?.results.size || this.awaitingResult(id)) this.probe(id, true);
    this.recoverModelLoading(id);
  }

  noteModelLoading(payload, promptId) {
    this.noteStartupTiming(payload, promptId);
    if (payload.finishing) this.noteFinishingProgress(payload.finishing, promptId);
    if (!this.modelLoading.accept(payload, promptId, this.nodeId())) return false;
    const id = String(promptId);
    this.loadingVersions.set(id, (this.loadingVersions.get(id) ?? 0) + 1);
    while (this.loadingVersions.size > 64) this.loadingVersions.delete(this.loadingVersions.keys().next().value);
    if (this.timing.runs.get(id)?.terminal) this.modelLoading.settle(id);
    if (this.result?.promptId === id) this.modelLoading.attach(id, this.result);
    if (payload.sampling) this.noteSamplingProgress(payload.sampling, id);
    this.renderReadout();
    return true;
  }

  noteFinishingProgress(payload, promptId) {
    const wasShowing = this.showing();
    if (!this.finishingTiming.accept(payload, promptId, this.nodeId(), this.eventNow())) return false;
    const id = String(promptId);
    if (this.timing.runs.get(id)?.terminal) this.finishingTiming.settle(id);
    if (this.result?.promptId === id) this.finishingTiming.attach(id, this.result);
    this.noteStartupTiming(payload, id, { redraw: false });
    if (Number.isFinite(payload.saved_at_ms)) {
      this.timing.saved(id, { serverAt: payload.saved_at_ms });
      this.publishTakeTiming(id);
    }
    if (this.finishingTiming.read(id)?.active && this.acceptPrompt(id)) this.news();
    this.syncTicker();
    if (this.showing() !== wasShowing) this.render();
    else this.renderReadout();
    return true;
  }

  noteSamplingProgress(payload, promptId, { activate = true } = {}) {
    this.noteStartupTiming(payload, promptId);
    if (!this.stepTiming.accept(payload, promptId, this.nodeId(), this.eventNow())) return false;
    const id = String(promptId), snapshot = this.stepTiming.read(id);
    this.finishingTiming.sampling(payload, promptId, this.nodeId());
    if (this.result?.promptId === id) this.finishingTiming.attach(id, this.result);
    if (this.result?.promptId === id) this.stepTiming.attach(id, this.result);
    const ended = ["done", "failed"].includes(this.state) && this.renderPromptId === id;
    const reachedSampler = snapshot.total > 0 || payload.first_sample_start?.status === "observed";
    const active = activate && !ended && snapshot.status === "sampling" && reachedSampler && this.acceptPrompt(id);
    if (active) {
      this.claimed = true;
      this.news();
      this.begin();
      if (snapshot.segment != null) this.segment = snapshot.segment;
      this.activeFeatures = { promptId: id, segment: snapshot.segment,
        motion_fix: payload.pass_features?.motion_fix === true, face: payload.pass_features?.face === true };
      this.progress = { step: snapshot.step, total: snapshot.total, nodeId: snapshot.sampler_node_id };
      this.render();
    } else if (this.state === "sampling" && this.renderPromptId === id) {
      this.activeFeatures = { promptId: id, segment: snapshot.segment,
        motion_fix: payload.pass_features?.motion_fix === true, face: payload.pass_features?.face === true };
      this.progress = { step: snapshot.step, total: snapshot.total, nodeId: snapshot.sampler_node_id };
      this.renderReadout();
    } else this.rememberRuntimeState();
    return true;
  }

  noteStartupTiming(payload, promptId, { redraw = true } = {}) {
    const id = String(promptId);
    this.startupTiming.queued(promptId, promptRequestedAt.get(id) ?? submission(promptId)?.startedAt);
    if (!this.startupTiming.accept(payload, id, this.nodeId(), this.eventNow())) return;
    if (this.result?.promptId === id) this.startupTiming.attach(id, this.result);
    else if (this.state === "failed" && this.renderPromptId === id) {
      this.tookMs = this.startupTiming.rendering(id, this.eventNow(), { live: false }) ?? this.tookMs;
    }
    if (redraw) this.renderReadout();
  }

  /** Recover only this prompt/node's measured loaders. Never use a previous
   * output stamp when ComfyUI replays a cached save on a newer prompt. */
  async recoverModelLoading(promptId) {
    if (this.destroyed || promptId == null || !this.ownsPrompt(promptId)) return;
    const id = String(promptId);
    if (this.loadingProbes.has(id)) return;
    this.loadingProbes.add(id);
    const version = this.loadingVersions.get(id) ?? 0;
    const epoch = this.workspaceEpoch;
    const nodeId = String(this.nodeId());
    try {
      const query = new URLSearchParams({ prompt_id: id, node: nodeId });
      const response = await api.fetchApi(`/continuity/model-loading?${query}`);
      if (!response.ok) return;
      const payload = await response.json();
      if (this.destroyed || this.workspaceEpoch !== epoch || String(this.nodeId()) !== nodeId
          || (this.loadingVersions.get(id) ?? 0) !== version) return;
      this.noteModelLoading(payload, id);
    } catch { /* unavailable old server or disconnected socket: keep unknown */ }
    finally { if (this.workspaceEpoch === epoch) this.loadingProbes.delete(id); }
  }

  awaitingResult(promptId) {
    if (this.state === "sampling") return this.sameRender(promptId);
    // A cached result has no sampler/begin at all. An observed own executing
    // node is enough to recover its missed save, without claiming other queues.
    return this.state !== "failed" && this.claimed && this.promptId === promptId
      && this.result?.promptId !== promptId;
  }

  /** These clocks describe the shown result, never another stage's queue. */
  clockTiming() {
    const queued = this.timing.queuedRuns()[0];
    const shown = this.timing.runs.get(this.renderPromptId);
    if (queued && queued.batch !== shown?.batch) {
      return { ...this.timing.read(queued), tookMs: null, startupTiming: this.startupTiming.read(queued.promptId) };
    }
    const processing = this.finishingTiming.read(this.promptId);
    if (processing && this.promptId !== this.renderPromptId) {
      return { ...this.timing.read(this.timing.runs.get(this.promptId)),
        startupTiming: this.startupTiming.read(this.promptId), tookMs: null, finishingTiming: processing };
    }
    if (this.state === "done" && this.result) {
      const { totalMs = null, tookMs = null, totalPending = false, overallTiming = null,
        startupTiming = null, finishingTiming = null, renderingPartial = false } = this.result;
      return { totalMs, tookMs, totalPending, overallTiming, startupTiming, renderingPartial,
        finishingTiming: this.finishingTiming.read(this.result.promptId) ?? finishingTiming };
    }
    if (this.state !== "sampling" && this.state !== "failed") {
      return { totalMs: null, tookMs: null, totalPending: false, startupTiming: null };
    }
    const run = this.renderPromptId == null ? null : this.timing.runs.get(this.renderPromptId);
    const now = Date.now();
    const finishingTiming = this.finishingTiming.read(this.renderPromptId, now);
    const rendering = this.startupTiming.renderingState(this.renderPromptId);
    return { ...this.timing.read(run, now), startupTiming: this.startupTiming.read(this.renderPromptId, now),
      finishingTiming, renderingActive: this.state === "sampling" && !finishingTiming && rendering.active,
      renderingExact: rendering.exactSteps, renderingPartial: rendering.partial,
      tookMs: this.state === "sampling"
      ? this.startupTiming.rendering(this.renderPromptId, now, { finishing: finishingTiming !== null })
      : this.tookMs };
  }

  syncTicker() {
    const needed = this.state === "sampling" || this.finishingTiming.read(this.promptId)?.active || this.finishingTiming.read(this.renderPromptId)?.active
      || this.timing.pendingResults().length || this.timing.queuedRuns().length;
    if (needed && !this.ticker && !this.destroyed) this.ticker = setInterval(() => this.tick(), 1000);
    if (!needed) { clearInterval(this.ticker); this.ticker = null; }
  }

  recoverTimings(force = false) {
    const ids = new Set(this.timing.pendingResults().map((run) => run.promptId));
    for (const run of this.timing.queuedRuns()) ids.add(run.promptId);
    if (this.state === "sampling" && this.renderPromptId) ids.add(this.renderPromptId);
    if (this.finishingTiming.read(this.renderPromptId)?.active) ids.add(this.renderPromptId);
    if (this.finishingTiming.read(this.promptId)?.active) ids.add(this.promptId);
    if (this.promptId && this.awaitingResult(this.promptId)) ids.add(this.promptId);
    // execution_success is sent just before history is filed. `executing:null`
    // gives a missed-start total a second chance after that small race.
    if (this.result?.promptId && this.result.totalMs === null
        && !this.timing.runs.get(this.result.promptId)?.history) ids.add(this.result.promptId);
    for (const id of ids) {
      this.probe(id, force);
      this.recoverModelLoading(id);
    }
  }

  /**
   * The run is over and there is no picture. The slate replaces whatever the
   * box held — a previous take left up under a failure reads as the failure's
   * result, and the take is on the lip and in the gallery anyway.
   *
   * @param {{where: string|null, what: string}[]} items  one per thing wrong
   * @param {{started: boolean}} spec  whether the queue ran the prompt at all
   *   — a refusal is the one case it did not. The clock is kept only if the
   *   sampler was reached: a loader that raised has no time worth reading.
   */
  fail(items, { started, promptId = this.promptId, recovered = false }) {
    this.finishingTiming.settle(promptId);
    const observedRender = started && !recovered && this.state === "sampling" && this.sameRender(promptId);
    const tookMs = this.startupTiming.rendering(promptId, this.eventNow(), {
      live: observedRender, finishing: this.finishingTiming.read(promptId) !== null,
    });
    const renderPromptId = started ? promptId : null;
    this.clearRender();
    this.state = "failed";
    this.tookMs = tookMs;
    this.renderPromptId = renderPromptId;
    this.syncTicker();
    this.failure = { started, items: items.filter((item) => item?.what) };
    if (!this.failure.items.length) this.failure.items.push({ where: null, what: "the render failed" });
    this.render();
  }

  /** Everything the last render left in the box — the picture, the clock, what
   *  went wrong. Not the run's bookkeeping: `reset` adds that, and `begin` keeps
   *  it, because a run that is starting is the one asking. */
  clearRender() {
    this.metaFrameAt = 0;
    this.result = null;
    this.failure = null;
    this.refused = null;
    this.tookMs = null;
    this.startedAt = null;
    this.renderPromptId = null;
    this.progress = null;
    this.segment = null;
    this.activeFeatures = null;
    this.releaseFrame();
    this.frame = null;
    this.frameBlob = null;
    this.frameIsClip = false;
    this.clearAspect();
  }

  reset({ redraw = true } = {}) {
    this.promptId = null;
    this.claimed = false;
    this.lastNewsAt = 0;
    this.probedAt = 0;
    this.state = "idle";
    this.clearRender();
    this.syncTicker();
    if (redraw) this.render();
  }

  /** First frame of a queue. Starts the clock once rather than on every step, so
   *  the elapsed readout is elapsed and not a stutter. */
  begin() {
    if (this.state === "sampling" && this.renderPromptId === this.promptId) return;
    // The first word that this queue is ours, and so the moment the last one's
    // picture stops being the answer — see `execution_start`.
    this.clearRender();
    this.state = "sampling";
    this.renderPromptId = this.promptId;
    this.segment = this.pendingSegment?.promptId === this.promptId ? this.pendingSegment.index
      : this.singlePassIndex(this.promptId);
    this.onSeams?.([], { promptId: this.promptId });
    this.timing.get(this.renderPromptId);
    this.probedAt = 0;
    // Replaying the newest progress report cannot tell when sampling began.
    this.startedAt = this.replayAt == null ? this.eventNow() : null;
    if (this.startedAt != null) this.startPass(this.singlePassIndex(this.promptId), this.promptId);
    this.lastNewsAt = this.eventNow();
    // Only the readout, and only once a second: the frames arrive when they
    // arrive, and a full render on a timer would fight the preview for the box.
    this.syncTicker();
  }

  // ---- the render lands, however it reaches us -----------------------------

  /**
   * A finished render, from the `executed` message or from the history the
   * server kept of it — the two are the same payload and this is the one place
   * that reads it.
   *
   * Under our own keys, not "images": that is the key core's stock widgets
   * watch, and they were rendering a second player on the canvas node right
   * under this stage. `MiniMaxH3Save` reports `mmc_video` and
   * `MiniMaxH3SaveImage` reports `mmc_image` instead; which one arrives is also
   * what says whether the result is a clip or a still.
   */
  finish(output, { promptId = this.promptId, prompt = null, recovered = false } = {}) {
    const loadStamp = output?.mmc_model_loading?.[0];
    if (loadStamp) this.noteModelLoading(loadStamp, promptId);
    const stepStamp = output?.mmc_sampling_progress?.[0];
    if (stepStamp) this.noteSamplingProgress(stepStamp, promptId, { activate: false });
    const finishingStamp = output?.mmc_finishing_progress?.[0];
    if (finishingStamp) this.noteFinishingProgress(finishingStamp, promptId);
    // The passes, each as its own file, so a card whose pass came out right
    // never has to be sampled again. Before the `saved` gate: most takes now
    // arrive one at a time from `ContinuityTake` while the render is still
    // running — an executed message with a take and no piece in it — and the
    // rest still ride the save node's report the way they always did.
    if (output?.mmc_takes?.length) {
      const reports = this.timedTakes(output.mmc_takes, promptId, recovered);
      this.rememberTakes(reports, promptId, prompt);
      this.onTakes?.(reports, { promptId, prompt });
      this.publishTakeTiming(promptId);
    }
    if (output?.mmc_seams?.length) this.onSeams?.(output.mmc_seams, { promptId, prompt });
    const saved = output?.mmc_video?.[0] ?? output?.mmc_image?.[0];
    if (!saved) return;
    promptId = promptId == null ? null : String(promptId);
    if (!this.modelLoading.read(promptId)) this.recoverModelLoading(promptId);
    // Duplicate delivery is not another render window, nor a reason to restart
    // playback. History may still improve the total on this same result object.
    if (promptId && this.result?.promptId === promptId && this.result.url === outputUrl(saved)) {
      this.timing.refreshAll();
      this.renderReadout();
      return;
    }
    if (!recovered) this.timing.saved(promptId, { receivedAt: this.eventNow() });
    this.publishTakeTiming(promptId);
    const observedSave = !recovered && this.state === "sampling" && this.sameRender(promptId);
    const tookMs = this.startupTiming.rendering(promptId, this.eventNow(), {
      live: observedSave, finishing: this.finishingTiming.read(promptId) !== null,
    });
    this.state = "done";
    this.startupTiming.settle(promptId);
    this.progress = null;
    // The frozen rendering time travels with the saved preview.
    this.tookMs = tookMs;
    this.renderPromptId = promptId;
    this.result = { url: outputUrl(saved), name: saved.filename,
                    isImage: !output?.mmc_video, saved,
                    projectId: this.projectVideoScope?.id,
                    // Carried on the result as well as held here: the
                    // fullscreen reel keeps finished renders past the run
                    // that made them, and a take without its cost is a
                    // picture you can only compare on looks.
                    tookMs: this.tookMs, promptId };
    this.timing.attach(promptId, this.result);
    this.modelLoading.attach(promptId, this.result);
    this.stepTiming.attach(promptId, this.result);
    this.startupTiming.attach(promptId, this.result);
    this.finishingTiming.attach(promptId, this.result);
    // The finished clip takes the preview's place, so the last sampled frame is
    // now a picture that can never be shown again — and the clock it was
    // ticking under has stopped.
    this.syncTicker();
    this.releaseFrame();
    this.frame = null;
    this.frameBlob = null;
    this.render();
  }

  /** A step, a frame, a segment — something said this render is still alive. */
  news() {
    const wasStalled = this.quiet() > STALL_MS;
    this.lastNewsAt = this.eventNow();
    if (wasStalled) this.renderReadout();
  }

  /** How long since anything was heard about the render now on the stage. */
  quiet() {
    return this.lastNewsAt ? Date.now() - this.lastNewsAt : 0;
  }

  /** One second of a running render: the clock, and — once the wire has gone
   *  quiet for longer than a slow step explains — a question to the server. */
  tick() {
    this.timing.refreshAll();
    this.renderReadout();
    if (this.quiet() > QUIET_MS) this.recoverTimings();
  }

  /**
   * Ask the server what became of this render.
   *
   * **`executed` is sent once, to whoever is listening, and is never replayed.**
   * So a socket that drops mid-render takes the end of the render with it: the
   * file is written and the queue empties, while the stage sits on a step
   * preview under a clock that never stops, looking exactly like a hang
   * ([#24](https://github.com/roadmaus/ComfyUI-Continuity/issues/24)). It does
   * not take an exotic failure to get there — a reverse proxy with a frame cap,
   * a laptop that slept, a tab reopened on a render already running.
   *
   * `/history/{prompt_id}` holds the same payload the message carried, so the
   * recovery is to read it back rather than to guess from a timeout. A missing
   * entry normally means the render is still running, but can also mean its
   * history is unavailable. Neither proves a completion time; a slow step is
   * silence too, so that case only lets the readout say it is waiting for news.
   */
  async probe(promptId = this.renderPromptId ?? this.promptId, force = false) {
    if (this.destroyed || !promptId) return;
    if (this.probes.has(promptId)) {
      if (force) this.probeAgain.add(promptId);
      return;
    }
    const current = promptId === (this.renderPromptId ?? this.promptId);
    const probedAt = current ? this.probedAt : this.probeTimes.get(promptId);
    if (!force && probedAt && Date.now() - probedAt < PROBE_EVERY_MS) return;
    this.probes.add(promptId);
    this.probing = true;
    this.probeTimes.set(promptId, Date.now());
    if (current) this.probedAt = Date.now();
    const epoch = this.workspaceEpoch;
    const stale = () => this.destroyed || this.workspaceEpoch !== epoch;
    try {
      const response = await api.fetchApi(`/history/${encodeURIComponent(promptId)}`);
      if (!response.ok) return;
      const entry = (await response.json())?.[promptId];
      if (stale()) return;
      if (!entry) {
        const run = this.timing.runs.get(promptId);
        if (run?.batch && !run.terminal && run.localStart === null) {
          const queued = await api.fetchApi("/queue");
          if (!queued.ok || stale()) return;
          const queue = await queued.json();
          if (stale()) return;
          const present = [...(queue.queue_running ?? []), ...(queue.queue_pending ?? [])]
            .some((row) => String(row?.[1]) === promptId);
          if (!present) {
            // A cached prompt can finish between the history and queue reads.
            const finished = await api.fetchApi(`/history/${encodeURIComponent(promptId)}`);
            const saved = finished.ok ? (await finished.json())?.[promptId] : null;
            if (stale()) return;
            if (saved) this.timing.fromHistory(promptId, saved);
            else {
              this.timing.removed(promptId);
              if (this.state === "sampling" && this.sameRender(promptId)) {
                this.fail([{ where: null, what: t("the render ended without a file") }],
                          { started: true, promptId, recovered: true });
              }
            }
            this.syncTicker();
            this.renderReadout();
          }
        }
        return;
      }
      this.timing.fromHistory(promptId, entry);
      this.publishTakeTiming(promptId);
      this.syncTicker();
      this.renderReadout();
      // The stage may have caught up on its own while this was in flight — the
      // wire coming back mid-probe is the likeliest moment of all — and a probe
      // must never overwrite a result that arrived the ordinary way.
      if (this.promptId !== promptId || !this.awaitingResult(promptId)) return;
      // The takes first, wherever the entry holds them: `ContinuityTake`
      // reports them one node at a time, so they are scattered across the
      // entry's outputs rather than riding the save node's. The failed render
      // is the case this exists for — the passes that landed before the
      // failure are exactly the ones worth keeping.
      const takes = this.takesOf(entry.outputs, entry.meta);
      if (takes.length) {
        this.rememberTakes(takes, promptId, entry.prompt);
        this.onTakes?.(takes, { promptId, prompt: entry.prompt });
        this.publishTakeTiming(promptId);
      }
      const seams = this.seamsOf(entry.outputs, entry.meta);
      if (seams.length) this.onSeams?.(seams, { promptId, prompt: entry.prompt });
      const output = this.savedOutput(entry.outputs, entry.meta);
      if (output) {
        // History has workflow boundaries, not the time our save node emitted
        // its file. Counting through a disconnected tab would invent a render
        // duration, so only the total is recovered from that authoritative log.
        this.finish(output, { promptId, prompt: entry.prompt, recovered: true });
        return;
      }
      // In history, with nothing of ours in it: the render failed or was
      // cancelled while nobody was listening. Saying so is the point — this is
      // the state the report describes as costing a 179-second render, because
      // a stage that cannot tell "running" from "over" gets cancelled by hand.
      this.fail([{ where: null,
                   what: failureText(entry.status) ?? "the render ended without a file" }],
                { started: true, promptId, recovered: true });
    } catch { /* the wire is down as well; the ticker asks again in five seconds */ }
    finally {
      if (this.workspaceEpoch === epoch) {
        this.probes.delete(promptId);
        this.probing = this.probes.size > 0;
        if (this.probeAgain.delete(promptId) && !this.destroyed) this.probe(promptId, true);
      }
    }
  }

  /**
   * The `mmc_video`/`mmc_image` output belonging to this node in a history
   * entry, or null.
   *
   * History keys outputs by the node that *made* them, which inside our
   * expansion is our id with a suffix, and records the id it was displayed
   * under in `meta` — `render.emit_tail`'s stamp, and the same id the
   * `executed` message carries. Either identifies it.
   *
   * **And if neither does, one unambiguous render still counts.** The keys are
   * this pack's own, so an `mmc_` output in a prompt this stage was sampling in
   * is this stage's render — the queue runs one prompt at a time. Only where
   * there is exactly one, though: a prompt holding two of our nodes is a
   * question this cannot answer, and guessing there would hand a stage somebody
   * else's file. The alternative to this fallback is worse than a miss — the
   * caller reads "no output of ours" as a render that wrote nothing, so an id
   * shape this does not recognise would report a finished render as failed.
   */
  /** Every take of ours in a history entry's outputs, in one list. */
  takesOf(outputs = {}, meta = {}) {
    const takes = [];
    for (const [id, output] of Object.entries(outputs ?? {})) {
      if (!output?.mmc_takes?.length) continue;
      if (this.ours(id) || this.ours(meta?.[id]?.display_node)) {
        takes.push(...output.mmc_takes);
      }
    }
    return takes;
  }

  seamsOf(outputs = {}, meta = {}) {
    const seams = [];
    for (const [id, output] of Object.entries(outputs ?? {})) {
      if (!output?.mmc_seams?.length) continue;
      if (this.ours(id) || this.ours(meta?.[id]?.display_node)) seams.push(...output.mmc_seams);
    }
    return seams;
  }

  savedOutput(outputs = {}, meta = {}) {
    const mine = [];
    const anyOfOurs = [];
    for (const [id, output] of Object.entries(outputs ?? {})) {
      if (!output?.mmc_video?.[0] && !output?.mmc_image?.[0]) continue;
      anyOfOurs.push(output);
      if (this.ours(id) || this.ours(meta?.[id]?.display_node)) mine.push(output);
    }
    if (mine.length) return mine[0];
    return anyOfOurs.length === 1 ? anyOfOurs[0] : null;
  }

  // ---- render --------------------------------------------------------------

  render() {
    this.rememberRuntimeState();
    const showing = this.showing();
    this.root.toggleAttribute("data-idle", !showing);
    this.root.dataset.state = this.state;
    if (this.state === "done" && this.result) this.root.dataset.media = this.result.isImage ? "image" : "video";
    else delete this.root.dataset.media;
    // Told rather than inferred: the owner has to give up the height the prompt
    // box was growing into, and it cannot know to do that from a re-render it
    // did not trigger.
    this.onVisibility?.(showing);
    this.onState?.(this.state, this.progress);

    if (this.state === "done" && this.result) {
      this.media.replaceChildren(this.result.isImage ? this.still() : this.video());
    }
    else if (this.state === "failed") this.media.replaceChildren(this.slate());
    else if (this.frame) this.media.replaceChildren(this.previewFrame());
    else this.media.replaceChildren();

    this.renderReadout();
  }

  /** Update the footer without rebuilding the picture or restarting playback. */
  renderReadout() {
    const actions = [];
    const clocks = this.clockTiming();
    const total = totalTimingChip(clocks.overallTiming);
    const fraction = this.state === "sampling" && this.progress?.total > 0
      ? this.progress.step / this.progress.total : null;
    this.rule.style.opacity = Number.isFinite(fraction) ? "1" : "0";
    if (Number.isFinite(fraction)) this.rule.style.transform = `scaleX(${Math.max(0, Math.min(1, fraction))})`;

    if (this.state === "sampling") {
      // Which segment these steps belong to — announced by the segment node,
      // so it names the one actually being made, cached ones skipped.
      if (this.segment) actions.push(el("span", {
        class: "mmc-stage-chip mmc-stage-segment",
        text: this.segmentLabel?.(this.segment, this.renderPromptId) ?? t("Segment {n}", { n: this.segment }),
      }));
      const steps = this.stepTiming.read(this.renderPromptId);
      const finishing = this.finishingTiming.read(this.renderPromptId);
      const lastStepBusy = this.progress?.total > 0 && this.progress.step === this.progress.total
        && clocks.renderingActive && clocks.renderingExact;
      const progress = lastStepBusy ? t("Finishing step {step}/{total}", this.progress)
        : samplingProgressLabel(this.progress, steps?.status === "sampling" && !finishing?.active);
      if (progress || !finishing?.active) actions.push(el("span", {
        class: "mmc-stage-chip mmc-stage-count",
        text: progress ?? t("Sampling"),
      }));
      if (total) actions.push(total);
      if (this.activeFeatures?.segment > 0 && this.activeFeatures.promptId === this.renderPromptId
          && this.activeFeatures.segment === this.segment) {
        for (const [key, label] of [["motion_fix", "Motion fix on"], ["face", "Face pass on"]]) {
          if (this.activeFeatures[key]) actions.push(el("span", {
            class: "mmc-stage-chip mmc-stage-feature", text: t(label),
          }));
        }
      }
      if (!finishing?.active) actions.push(stepTimingChip(steps), samplingEtaChip(steps));
      const quiet = this.quiet();
      if (quiet > STALL_MS && !this.timing.runs.get(this.renderPromptId)?.terminal) {
        actions.push(el("span", {
          class: "mmc-stage-chip mmc-stage-waiting",
          text: t("Waiting for progress update {when}", { when: elapsed(quiet) }),
          title: t("A long step or delayed updates can cause this wait. Timing continues; silence does not mean the render failed."),
        }));
      }
      // A second press turned away while this one runs — see `mmc_refused`.
      // The first reason on the chip, all of them on hover.
      if (this.refused?.length) actions.push(el("span", {
        class: "mmc-stage-chip warn",
        title: this.refused.map((item) => [item.where, localizeDiagnostic(item.what)].filter(Boolean).join(": ")).join("\n"),
        text: t("Next render not started: {why}", { why: localizeDiagnostic(this.refused[0].what) }),
      }));
    } else if (this.state === "done") {
      // A finished render is the picture — plus the way to the ones before it,
      // plus whatever hand-off chips the owner builds from the result (the
      // PreStage's "start frame / end frame / reference" row).
      if (this.onGallery) actions.push(el("button", {
        class: "mmc-stage-chip mmc-stage-gallery",
        text: t("Gallery"),
        title: t("Browse finished renders"),
        onclick: () => this.onGallery(),
        onpointerdown: (event) => event.stopPropagation(),
      }));
      // The file itself, to the machine the browser is on — which, through a
      // tunnel to a GPU box, is the only way the render reaches it at all.
      // Here rather than in each owner, so the Creator and the PreStage get it
      // alike.
      const saved = this.result?.saved;
      if (saved) actions.push(el("button", {
        class: "mmc-stage-chip mmc-stage-gallery",
        text: t("Download"),
        title: t("Save this render to this computer's Downloads folder."),
        onclick: () => download(outputReference(saved)),
        onpointerdown: (event) => event.stopPropagation(),
      }));
      if (saved && this.resultChips) actions.push(...this.resultChips(saved));
      // A look for this render: opens the library on the Style tab with this
      // frame in the wipe. Only where the owner has the pass to run it.
      if (this.onRestyle) actions.push(el("button", {
        class: "mmc-stage-chip mmc-stage-gallery",
        text: t("Restyle"),
        title: t("Pick a look from the style atlas and generate this render again in it."),
        onclick: () => this.onRestyle(),
        onpointerdown: (event) => event.stopPropagation(),
      }));
    }

    if (this.state !== "sampling" && total) actions.push(total);
    const showing = this.showing();
    replaceStageReadout(this.readout, [
      ...(actions.length ? [el("div", { class: "mmc-stage-side mmc-stage-actions" }, actions)] : []),
      el("div", { class: "mmc-stage-side mmc-stage-times" }, timingChips({ ...clocks, showFinal: true })),
    ], showing ? this.readoutAccessory : null);
    if (!showing) this.onIdleTiming?.(clocks);
    this.syncCancelButtons();
    this.rememberRuntimeState();
  }

  /**
   * The slate: what stands in the frame when the render did not. Black, like
   * the frame it stands in for, and the reason written across it in the type
   * the rest of the card uses — a title card rather than a dialog, because it
   * lives where the picture lives and goes when the next take starts.
   *
   * Each item is two lines where there are two things to say: *where* it went
   * wrong — the node the user would have to open, in the warning colour — and
   * *what* the server said, verbatim, since that wording is what a search or an
   * issue will need. Where the failure is this node's own, there is no where.
   */
  slate() {
    const items = this.failure?.items ?? [];
    return el("div", {
      class: "mmc-stage-slate",
      // Selectable, and scrollable when a traceback runs long: the readout
      // over it swallows the pointer and this opts back in for both.
      onpointerdown: (event) => event.stopPropagation(),
      onwheel: (event) => event.stopPropagation(),
    }, [
      el("div", { class: "mmc-stage-slate-lead",
                  text: this.failure?.started ? t("The render failed.") : t("The render did not start.") }),
      ...items.map((item) => el("div", { class: "mmc-stage-slate-item" }, [
        item.where ? el("div", { class: "mmc-stage-slate-where", text: item.where }) : null,
        renderDiagnostic(el("div", { class: "mmc-stage-slate-what" }), item.what, {
          action: this.failure?.started ? "Could not complete the render." : "",
          known: this.failure?.started ? undefined : localizeDiagnostic(item.what),
        }),
      ])),
    ]);
  }

  /** The newest step preview. An animated clip plays itself in a bare <video>;
   *  no transport, no sound-on-hover — it is a rough decode of the step's
   *  latent, not the result, and the result's player is video() below. */
  previewFrame() {
    if (!this.frameIsClip) {
      return el("img", {
        class: "mmc-stage-img", src: this.frame, alt: "",
        oncontextmenu: noMenu,
        onload: (event) => this.setAspect(event.currentTarget.naturalWidth,
                                          event.currentTarget.naturalHeight),
      });
    }
    const clip = el("video", {
      class: "mmc-stage-video",
      src: this.frame,
      oncontextmenu: noMenu,
      // Always moving, whatever Settings → Nodes says about finished renders.
      // A step preview is silent, has no controls, and is the one render that
      // is sampling right now — "Waits for play" is for a canvas of finished
      // clips decoding for nobody, and applied here it left the stage on a
      // still that no click could start ([#95]). Whether this is a <video> at
      // all is KJNodes' call: its encoder order now prefers x264 over WebP, so
      // the animated preview that used to be an <img> arrives as mp4 instead.
      autoplay: true,
      loop: true, playsinline: true, preload: "metadata",
      onloadedmetadata: (event) => this.setAspect(event.currentTarget.videoWidth,
                                                  event.currentTarget.videoHeight),
    });
    // The property rather than the attribute: Chromium's autoplay gate reads
    // `muted`, and setAttribute("muted") sets only the attribute.
    clip.muted = true;
    return clip;
  }

  /**
   * The finished render, in the loupe.
   *
   * The file rather than the element: the loupe fetches its own copy at full
   * size and probes it for its own dimensions, because what is on the stage is
   * fitted to a card and a viewer built on that would be magnifying a thumbnail.
   */
  toLoupe() {
    const source = stageSource(this.result);
    if (source) openLoupe({ source });
  }

  /** A finished still. An <img> and nothing else — no transport to draw, and
   *  the hand-off chips live in the readout overlay with the gallery. */
  still() {
    return el("img", {
      class: "mmc-stage-img",
      src: this.result.url,
      alt: this.result.name,
      // No tooltip. The double-click is still there and still opens fullscreen;
      // what is gone is the label that popped up over every finished render
      // whenever the pointer rested on it — a hint that costs the picture it is
      // covering, on the one element in the body worth looking at.
      ondblclick: () => this.toLoupe(),
      onload: (event) => this.setAspect(event.currentTarget.naturalWidth,
                                        event.currentTarget.naturalHeight),
      onpointerdown: (event) => event.stopPropagation(),
    });
  }

  video() {
    const result = this.result;
    const video = renderedVideo(result.url, {
      onOpen: () => this.toLoupe(),
      onSize: (width, height) => this.setAspect(width, height),
    });
    // A verified video URL can expire when its output file is relocated.
    if (result.projectId && !result.promptId) {
      video.addEventListener("error", () => {
        if (this.result === result && this.projectVideoScope?.id === result.projectId
            && this.projectVideoScope.visible) showProjectVideo(this, result.projectId, true, result);
      }, { once: true });
    }
    return video;
  }
}

/** The same completed-file player on the stage and inside the timeline. */
export function renderedVideo(url, { onOpen = null, onSize = null } = {}) {
  const video = el("video", {
    class: "mmc-stage-video",
    src: url,
    ondblclick: () => onOpen?.(),
    autoplay: uiSetting("autoplay_previews", true),
    controls: true, loop: true, muted: true, playsinline: true, preload: "metadata",
    onloadedmetadata: (event) => onSize?.(event.currentTarget.videoWidth,
                                        event.currentTarget.videoHeight),
    onmouseenter: (event) => {
      if (uiSetting("preview_audio", "muted") === "hover") event.currentTarget.muted = false;
    },
    onmouseleave: (event) => {
      if (uiSetting("preview_audio", "muted") === "hover") event.currentTarget.muted = true;
    },
    // The canvas pans on drag, and a drag that starts on the scrub bar is a
    // scrub rather than a pan.
    onpointerdown: (event) => event.stopPropagation(),
  });
  video.muted = true;
  return video;
}

/** Sampler callbacks count completed steps. Only confirmed sampling implies a next step. */
export function samplingProgressLabel(progress, showNext = false) {
  const { step, total } = progress ?? {};
  if (!Number.isInteger(step) || !Number.isInteger(total) || total < 1 || step < 0 || step > total) return null;
  return showNext && step < total
    ? t("Completed {step}/{total} · Step {next} in progress", { step, total, next: step + 1 })
    : t("Completed {step}/{total}", { step, total });
}

function clockClass(known, active) {
  return "mmc-stage-chip mmc-stage-clock"
    + (known ? (active ? " mmc-stage-clock-live" : " mmc-stage-clock-done") : "");
}

export function totalTimingChip(snapshot, showPlaceholder = false) {
  const known = Number.isFinite(snapshot?.elapsedMs) && snapshot.elapsedMs >= 0;
  if (!known && !showPlaceholder) return null;
  const label = t("Total elapsed");
  const value = known ? elapsed(snapshot.elapsedMs) : "—";
  return el("span", {
    class: clockClass(known, snapshot?.active),
    title: t("Elapsed time from the render request through encoding and saving. Includes waiting and preparation."),
    "aria-label": `${label}: ${value}`,
  }, [
    el("span", { class: "mmc-stage-clock-label", text: label }),
    el("span", { class: "mmc-stage-clock-value", text: value }),
  ]);
}

/** The preparation and rendering clocks meet at the first sampling step. */
export function timingChips({ startupTiming = null, tookMs = null, renderingActive = false,
  renderingPartial = false, finishingTiming = null, showFinal = false } = {}) {
  const startup = t("From the render request to the start of its first sampling step. Includes queue waiting and preparation. Later cards and passes do not restart this clock.");
  const window = t("Counts each sampling pass from its first step until the sampler completes. Pauses between passes and during encoding.");
  const startupNote = startupTiming?.status === "pending" ? t("Waiting for the first sampling step to start.")
    : startupTiming?.status === "missed" ? t("The start of the first sampling step was not observed. Timing is unavailable.")
    : startupTiming?.status === "approximate" ? t("This server reported completion of the first step only. The displayed boundary is approximate.") : "";
  const chips = [
    [t("Initial preparation phase"), startupTiming?.elapsedMs ?? null, startup, startupNote, startupTiming?.status === "pending"],
    [t("Rendering phase"), tookMs, window,
      renderingPartial ? t("Partial observation") : startupTiming?.status === "approximate" ? startupNote : "", renderingActive],
  ].map(([label, ms, explanation, statusNote, active]) => {
    const known = Number.isFinite(ms) && ms >= 0;
    const note = statusNote || (known ? "" : t("Timing is unavailable for this result."));
    const value = known ? (label !== t("Rendering phase") && ms > 0 && ms < 1000 ? measuredDuration(ms) : elapsed(ms)) : "—";
    return el("span", {
      class: clockClass(known, active),
      title: [explanation, note].filter(Boolean).join(" "),
      "aria-label": `${label}: ${value}${note ? `. ${note}` : ""}`,
    }, [
      el("span", { class: "mmc-stage-clock-label", text: label }),
      el("span", { class: "mmc-stage-clock-value", text: value }),
    ]);
  });
  const finishing = finishingTimingChip(finishingTiming, showFinal);
  if (finishing) chips.push(finishing);
  return chips;
}

export function finishingTimingChip(snapshot, showPlaceholder = false) {
  const observed = snapshot && !snapshot.reset && ["decode", "save"].includes(snapshot.phase);
  if (!observed && !showPlaceholder) return null;
  const measured = observed && Number.isFinite(snapshot.elapsed_ms) && snapshot.elapsed_ms >= 0;
  const value = measured ? (snapshot.elapsed_ms > 0 && snapshot.elapsed_ms < 1000
    ? measuredDuration(snapshot.elapsed_ms) : elapsed(snapshot.elapsed_ms)) : "—";
  const explanation = t("Observed decoding, video encoding and saving time after sampling. Gaps between these operations are excluded. The next sampling pass starts a new timer.");
  const phase = !observed ? "" : snapshot.phase === "decode" ? t("Decoding") : t("Encoding and saving");
  const note = !measured ? t("Timing is unavailable for this result.")
    : snapshot.partial ? t("Partial observation")
      : snapshot.status === "complete" ? t("Measured processing interval complete.") : "";
  return el("span", {
    class: clockClass(measured, snapshot?.active),
    title: [explanation, phase, note].filter(Boolean).join(" "),
    "aria-label": `${t("Final encoding phase")}: ${value}`,
  }, [
    el("span", { class: "mmc-stage-clock-label", text: t("Final encoding phase") }),
    el("span", { class: "mmc-stage-clock-value", text: value }),
  ]);
}

export function samplingEtaChip(snapshot, now = Date.now()) {
  const estimate = samplingEstimate(snapshot, now);
  const value = estimate.status === "complete" ? t("Sampling complete")
    : estimate.status === "exceeded" ? t("Estimate exceeded")
      : estimate.status === "estimating" ? measuredDuration(estimate.remainingMs) : t("Calculating…");
  const explanation = t("Estimated time for this sampling pass only, based on its observed average. Excludes later passes, decoding, saving and other cards.");
  const note = estimate.status === "unknown" ? t("Not enough observed steps to estimate the remaining time.") : "";
  return el("span", {
    class: clockClass(estimate.status === "estimating" || estimate.status === "complete",
      estimate.status === "estimating"),
    title: [explanation, note].filter(Boolean).join(" "),
    "aria-label": `${t("Sampling remaining")}: ${value}`,
  }, [
    el("span", { class: "mmc-stage-clock-label", text: t("Sampling remaining") }),
    el("span", { class: "mmc-stage-clock-value", text: value }),
  ]);
}

/** A stable measured mean; it never ticks upward during a stalled step. */
export function stepTimingChip(snapshot) {
  const average = snapshot?.average_ms;
  const known = snapshot?.status === "sampling" && Number.isFinite(average) && average > 0;
  const note = snapshot?.status === "complete" ? t("Sampling pass finished. The next pass starts a new average.")
    : !known ? t("Waiting for two completed step reports from the same sampling pass.")
    : [snapshot.partial ? t("Partial observation") : "",
       snapshot.fast_intervals > 0 ? t("Fast steps included") : ""].filter(Boolean).join(" · ");
  const explanation = t("Average time between observed completed steps in this pass. The first step, loading and encoding are excluded. Cached or accelerated callbacks can be faster; this is not a GPU benchmark.");
  const value = known ? measuredDuration(average)
    : snapshot?.status === "complete" ? "—" : t("Calculating…");
  return el("span", {
    class: "mmc-stage-chip mmc-stage-clock",
    title: [explanation, note].filter(Boolean).join(" "),
    "aria-label": `${t("Average per step")}: ${value}${note ? `. ${note}` : ""}`,
  }, [
    el("span", { class: "mmc-stage-clock-label", text: t("Average per step") }),
    el("span", { class: "mmc-stage-clock-value", text: value }),
  ]);
}

export function measuredDuration(ms) {
  return ms < 1000 ? t("{seconds} sec", { seconds: ms < 10 ? "<0.01" : (ms / 1000).toFixed(2) }) : elapsed(ms);
}

/** Update the clocks without detaching a live footer accessory on each tick. */
export function replaceStageReadout(readout, rows, accessory = null) {
  if (accessory?.parentNode === readout) {
    for (const child of [...readout.childNodes]) if (child !== accessory) child.remove();
    accessory.before(...rows);
  } else {
    readout.replaceChildren(...rows, ...(accessory ? [accessory] : []));
  }
}

/** Measure the footer in layout pixels, not canvas-zoomed screen pixels.
 *  Text scale, translations and wrapping can all change its height. The dock
 *  budgets for the footer separately and the progress line sits above it.
 *  A no-op in non-browser harnesses; the observer is owned by the view. */
export function watchFooterSize(root, readout) {
  if (typeof ResizeObserver === "undefined") return () => {};
  let previous = -1;
  const observer = new ResizeObserver(() => {
    const height = readout.offsetHeight;
    if (Number.isFinite(height) && height !== previous) {
      previous = height;
      root.style.setProperty("--mmc-stage-footer-height", `${height}px`);
    }
  });
  observer.observe(readout);
  return () => observer.disconnect();
}

/** What a history entry's status says went wrong, if it says anything.
 *  `messages` holds the events that would have come down the socket, as
 *  `[name, payload]` pairs — kept by the server for exactly this reason. */
function failureText(status) {
  for (const [event, payload] of status?.messages ?? []) {
    if (event === "execution_error" && payload?.exception_message) return payload.exception_message;
  }
  return null;
}

export function elapsed(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const seconds = String(total % 60).padStart(2, "0");
  if (total < 3600) return `${Math.floor(total / 60)}:${seconds}`;
  return `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, "0")}:${seconds}`;
}
