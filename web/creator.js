// Entry point. ComfyUI auto-imports every js/**/*.js as an extension, so this is
// the only file in the package allowed to have import side effects — everything
// under web/creator/ is a plain module it pulls in.

import { app } from "../../scripts/app.js";
import { installStyles } from "./creator/styles.js";
import { ProjectEditor, openHybridOptions } from "./creator/project-editor.js";
import { projectUuid } from "./creator/project-session.js";
import { showProjectVideo } from "./creator/project-video.js";
import { setProjectOwner } from "./creator/project-scope.js";
import { clearRuntimePrompts } from "./creator/prompt-overrides.js";
import { TimelineBody } from "./creator/timeline.js";
import { PreStageBody } from "./creator/prestage.js";
import { Satellite } from "./creator/satellite.js";
import { adopted, SAMPLING_WIDGETS } from "./creator/sampling.js";
import { rememberQueuedSeeds } from "./creator/seedmemory.js";
import { watchSubmittedPrompts } from "./creator/queue.js";
import { primeSettings, settingsPrimed } from "./creator/api.js";
import { close as closeFullscreen, fullscreenNode, openFullscreen, openFullscreenTools, remount as remountFullscreen,
         pendingPreStageSubmit, revealVideoWorkspace, toggleFullscreen } from "./creator/fullscreen.js";
import { openPresetLibrary } from "./creator/presetlib.js";
import { el } from "./creator/dom.js";
import * as S from "./creator/state.js";
import { t } from "./creator/i18n.js";
import { addSheetToCast, sheetCastChoices } from "./creator/sheet-cast.js";
import { st } from "./creator/sheet-locales.js";
import { captureTranslationData, restoreTranslationData, TRANSLATION_PROPERTY } from "./creator/translation-state.js";
import { capturePreStageSnapshot, freshPreStageState, restorePreStageSnapshot } from "./creator/prestage-snapshot.js";
import { hasProjectWork, captureSeedWidgets, restoreSeedWidgets, freshSeedWidgets } from "./creator/project-snapshot.js";
import { listenForPoseJobs } from "./creator/forge/pose.js";

const CREATOR = "MiniMaxH3Creator";
// The retired Timeline id. One shot and twenty are the same node now, and this
// is only what saved workflows still name — it mounts the same body, reads the
// same piece-shaped blob and behaves identically. See `creator_node.py`.
const TIMELINE = "MiniMaxH3Timeline";
const PRESTAGE = "MiniMaxH3PreStage";
// These are still registered node types. The catalog uses the same dev-only
// flag as Continuity's other internal graph nodes.
const CATALOG_HELPERS = new Set([
  PRESTAGE, "ContinuityNeuralRefine", "ContinuityScreenStill", "ContinuityRefModReference",
  "ContinuityRefModLatent", "ContinuityRefModH3ImageAnchor", "MiniMaxH3LoraBasis",
]);
// Both ids drive one body, so the pair of them is worth naming once rather than
// spelling out at every branch below.
const PIECE = [CREATOR, TIMELINE];
// Unchanged by the stage: the picture floats in a satellite card beside the
// node, so a node with a render is the same size as one without.
const MIN_SIZE = { [CREATOR]: [620, 520], [TIMELINE]: [620, 520], [PRESTAGE]: [520, 720] };
const NEW_CREATOR_SIZE = [1140, 870];
const WIDGET = { [CREATOR]: "creator_data", [TIMELINE]: "timeline_data", [PRESTAGE]: "prestage_data" };
// Which edge of the node the satellite result card hangs off. The PreStage sits
// to the *left* of its Creator, so its result goes further left — the desk
// reads *still ← pre-stage · creator → video* and nothing ever overlaps.
const SIDE = { [PRESTAGE]: "left" };

// ---- the pre-stage pairing --------------------------------------------------
//
// The paired PreStage is a graph output only while open in fullscreen.
// Keep its live Stage parked between visits, including for a job already
// accepted by the queue. The existing workflow stash persists its settings.
const parkedPreStages = new WeakMap();
const parkingPreStages = new WeakSet();

// Where a closed PreStage's blob waits: a property on the mother node, because
// node.properties ride the workflow JSON for free while the creator/timeline
// blobs are strict whitelists compile.py reads at queue time — a UI-only stash
// does not belong in what gets sent to the server. Toggling the pill back on
// seeds the new node from here, so closing the pre-stage discards nothing.
const STASH = "mmc_prestage_stash";

// Whether this node's face is pinned to the piece rather than to its one shot.
// A property for the same reason the stash is one: it rides the workflow JSON
// for free, and it is a preference about *this node on this canvas* rather than
// anything the render reads — the blob is a strict whitelist compile.py parses
// at queue time, and a view preference has no business in what gets queued.
//
// Only meaningful while the piece has one shot. Past that the strip is the only
// face that can show the piece, so nothing reads this.
const FACE_PIN = "mmc_face_piece";

const SECTION_STATE = "mmc_timeline_sections";
const PROJECT_BINDING = "mmc_project";
const PROJECT_DIRECTOR = "mmc_project_director_job";
const RUNTIME_KEY = "mmc_runtime_key";
const RUNTIME_SCOPE = "mmc_runtime_scope";
const runtimeScopes = new WeakMap();
const pendingRuntimeScopes = new Set();

const activeRuntimeScope = () => app.extensionManager?.workflow?.activeWorkflow?.instanceId ?? "";

/** Stable identity for this piece across workflow tabs and node remounts. */
function runtimeKey(node) {
  node.properties = node.properties || {};
  // activeWorkflow is updated after loadedGraphNode. Nodes built by configure
  // must wait for afterLoadGraph before adopting a tab's session identity.
  if (app.configuringGraph) pendingRuntimeScopes.add(node);
  if (pendingRuntimeScopes.has(node)) return null;
  if (!runtimeScopes.has(node)) runtimeScopes.set(node, activeRuntimeScope());
  const scope = runtimeScopes.get(node);
  if (scope && node.properties[RUNTIME_SCOPE] !== scope) {
    // Saved-as/copied workflows can contain the same piece UUID. Give each
    // loaded tab its own UUID and carry it with the submitted workflow JSON.
    delete node.properties[RUNTIME_KEY];
    node.properties[RUNTIME_SCOPE] = scope;
  }
  const used = new Set((node.graph?._nodes ?? [])
    .filter((other) => other !== node)
    .map((other) => other.properties?.[RUNTIME_KEY])
    .filter(Boolean));
  let key = node.properties[RUNTIME_KEY];
  if (typeof key !== "string" || !key || used.has(key)) {
    key = globalThis.crypto?.randomUUID?.()
      ?? `mmc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    node.properties[RUNTIME_KEY] = key;
  }
  return key;
}

// View preferences ride the workflow, not the render's creator_data blob.
const sectionControls = (node) => ({
  read: (key) => node.properties?.[SECTION_STATE]?.[key] !== false,
  write: (key, opened) => {
    node.properties = node.properties || {};
    node.properties[SECTION_STATE] = {
      ...node.properties[SECTION_STATE], [key]: opened,
    };
    node.graph?.setDirtyCanvas(true, true);
  },
});

/** What the body's piece-view toggle writes through. */
const faceControls = (node) => ({
  pinned: () => node.properties?.[FACE_PIN] !== false,
  pin: (on) => {
    node.properties = node.properties || {};
    node.properties[FACE_PIN] = Boolean(on);
    node.graph?.setDirtyCanvas(true, true);
  },
});

const nodeById = (graph, id) =>
  (graph?._nodes ?? []).find((n) => String(n.id) === String(id)) ?? null;
const hasPreStageLinks = (node) => node.inputs?.some(input => input.link != null);

function findPreStage(node) {
  return (node.graph?._nodes ?? []).find((n) => {
    if (n.comfyClass !== PRESTAGE) return false;
    if (n.mmcBody) return String(n.mmcBody.state?.peer) === String(node.id);
    const widget = n.widgets?.find((w) => w.name === WIDGET[PRESTAGE]);
    try { return String(JSON.parse(widget?.value)?.peer) === String(node.id); }
    catch { return false; }
  }) ?? null;
}

/** A PreStage whose peer id resolves to nothing — pasted, or its peer deleted —
 *  sitting roughly where a spawned one would: claim it rather than let the pill
 *  spawn a duplicate next to it. */
function adoptOrphan(node) {
  const orphan = (node.graph?._nodes ?? []).find((n) =>
    n.comfyClass === PRESTAGE && n.mmcBody
    && n.mmcBody.state?.peer != null
    && !nodeById(node.graph, n.mmcBody.state.peer)
    && n.pos[0] < node.pos[0]
    && Math.abs(n.pos[1] - node.pos[1]) < 600) ?? null;
  if (orphan) {
    orphan.mmcBody.state.peer = node.id;
    orphan.mmcBody.commit();
  }
  return orphan;
}

/** Mirror the PreStage into its mother's stash — the settings' second home, so
 *  removing the node never destroys the only copy.
 *
 *  Still two halves, though the second is now nearly vestigial: the sampler row
 *  moved into the blob (see `sampling.py`) and the blob carries it, so what the
 *  widget half restores is the fallback and the seed. Kept because the seed is
 *  genuinely still a widget, and because a stash written by an older build has
 *  the row only on that side. */
function stashPreStage(mother, pre) {
  const snapshot = capturePreStageSnapshot(pre);
  if (!mother || !snapshot) return;
  mother.properties = mother.properties || {};
  mother.properties[STASH] = snapshot;
}

function discardParkedPreStage(node) {
  const parked = parkedPreStages.get(node);
  if (!parked) return;
  parkedPreStages.delete(node);
  parked.node.mmcBody?.destroy();
  parked.node.mmcBody?.satellite?.destroy();
}

function parkPreStage(node, pre = findPreStage(node)) {
  // A legacy node with graph inputs explicitly wired by the user must keep
  // its connections. The fullscreen-only stage has no graph links.
  if (!pre || hasPreStageLinks(pre)) return;
  const graph = node.graph;
  if (!graph || pre.graph !== graph) return;
  pre.mmcBody?.closeSheetRoom?.();
  stashPreStage(node, pre);
  discardParkedPreStage(node);
  parkedPreStages.set(node, { node: pre, project: node.mmcBody?.project?.session.current?.id });
  parkingPreStages.add(pre);
  try { graph.remove(pre); }
  finally { parkingPreStages.delete(pre); }
  pre.mmcHost?.remove();
  graph.setDirtyCanvas(true, true);
}

function parkLandingPreStages(nodes) {
  for (const node of [...(nodes ?? [])]) {
    if (PIECE.includes(node.comfyClass) && node.mmcBody?.projectLanding) parkPreStage(node);
  }
}

function togglePreStage(node) {
  const graph = node.graph;
  if (!graph || fullscreenNode() !== node || node.mmcBody?.projectLanding) return;
  const existing = findPreStage(node);
  if (existing) {
    if (hasPreStageLinks(existing)) return;
    const close = () => {
      if (fullscreenNode() !== node || findPreStage(node) !== existing) return;
      parkPreStage(node, existing);
      remountFullscreen(node);
    };
    const pending = pendingPreStageSubmit(node);
    if (pending) void pending.then(close);
    else close();
    return;
  }
  let parked = parkedPreStages.get(node);
  if (parked && parked.project !== node.mmcBody?.project?.session.current?.id) {
    discardParkedPreStage(node);
    parked = null;
  }
  const orphan = !parked && adoptOrphan(node);
  const fresh = !parked && !orphan && !node.properties?.[STASH];
  const deferredDefault = fresh && !settingsPrimed();
  const project = node.mmcBody?.project;
  const navigation = project?.navigation;
  let applyDefault;
  if (deferredDefault) primeSettings(() => applyDefault?.());
  const spawned = parked?.node ?? orphan ?? globalThis.LiteGraph?.createNode?.(PRESTAGE);
  if (!spawned) {
    // The class is not registered — the backend half of the package did not
    // load. Nothing to place; the console already carries the import error.
    return;
  }
  keepPreStageSize(spawned);
  // A render or another toggle can happen before the body mounts. Serialize
  // the pairing with the new node so neither path treats it as a second output.
  const initial = fresh && !node.properties?.[STASH] ? freshPreStageState() : null;
  if (spawned.mmcBody) {
    if (initial && initial.arch !== spawned.mmcBody.state.arch) spawned.mmcBody.setState({ ...initial, peer: node.id });
    else spawned.mmcBody.state.peer = node.id;
    spawned.mmcBody.commit();
  } else {
    const widget = spawned.widgets?.find((w) => w.name === WIDGET[PRESTAGE]);
    if (widget) {
      const state = initial ?? S.parsePreStage(widget.value);
      state.peer = node.id;
      widget.value = S.serializePreStage(state);
    }
  }
  if (spawned.mmcHost && !hasPreStageLinks(spawned)) spawned.mmcHost.hidden = true;
  if (!orphan) graph.add(spawned);
  if (parked) parkedPreStages.delete(node);
  // The body is built by `nodeCreated`, which the frontend runs while the node
  // is constructed — but a frame late on some builds, so the claim waits for it.
  const claim = () => {
    if (node.graph !== graph || spawned.graph !== graph) return;
    const body = spawned.mmcBody;
    if (!body) { requestAnimationFrame(claim); return; }
    const stashed = node.properties?.[STASH];
    if (stashed) restorePreStageSnapshot(spawned, stashed, node.id);
    body.state.peer = node.id;
    // commit serializes `body.state` back into the blob widget, so the restored
    // settings (peer id included) land there in one move.
    body.commit();
    if (deferredDefault && !stashed) {
      const pristine = capturePreStageSnapshot(spawned);
      applyDefault = () => {
        if (fullscreenNode() !== node || node.mmcBody?.projectLanding || node.mmcBody?.project !== project
            || project?.navigation !== navigation || node.graph !== graph || findPreStage(node) !== spawned
            || spawned.mmcBody !== body || pendingPreStageSubmit(node) || capturePreStageSnapshot(spawned) !== pristine) return;
        const preferred = freshPreStageState();
        if (preferred.arch === body.state.arch) return;
        body.setState({ ...preferred, peer: node.id });
        body.commit();
      };
      if (settingsPrimed()) applyDefault();
    }
    graph.setDirtyCanvas(true, true);
    remountFullscreen(node);
  };
  claim();
  graph.setDirtyCanvas(true, true);
}

/** What the two host editors hand their pre-stage pill. */
const preStageControls = (node) => ({
  active: () => !!findPreStage(node),
  toggle: () => togglePreStage(node),
  park: () => parkPreStage(node),
});

/** What the PreStage's result chips resolve at click time: the peer body and
 *  its attach entry point. Late, by scan — the peer can be deleted, renumbered
 *  or replaced between render and click. */
const peerOf = (node) => () => {
  const id = node.mmcBody?.state?.peer;
  const peer = id == null ? null : nodeById(node.graph, id);
  const body = peer?.mmcBody;
  if (!body?.attachFromPreStage) return null;
  return {
    label: peer.title || peer.comfyClass,
    sheetCast: () => sheetCastChoices(body.timeline),
    sheetReferences: () => {
      const assets = new Map(S.castAssets(body.timeline).filter(asset => asset.kind === "image"
        && asset.enabled !== false && asset.filename).map(asset => [asset.handle, asset]));
      return (body.timeline.subjects ?? []).flatMap(subject => (subject.from ?? []).flatMap(handle => {
        const asset = assets.get(handle);
        return asset ? [{ path: asset.filename, crop: asset.crop, label: `@${subject.handle} · ${handle}` }] : [];
      }));
    },
    attachSheet: (request) => {
      const current = nodeById(node.graph, node.mmcBody?.state?.peer);
      if (current !== peer || current?.mmcBody !== body || !body.timeline) {
        throw new Error(st("The paired timeline is no longer available."));
      }
      const subject = addSheetToCast(body.timeline, request);
      body.commit();
      return { handle: subject.handle };
    },
    attach: (role, filename) => {
      body.attachFromPreStage({ role, filename });
      revealVideoWorkspace(peer);
    },
  };
};

// Both nodes own their sampler, but that is no reason for half of it to be
// stock widgets and half of it to be the node's own controls. These are hidden
// and re-drawn as pills by `sampling.js`; they stay in node.widgets because that
// is where graphToPrompt reads the values from. The list lives beside the row
// that draws them, so the two cannot fall out of step — a widget drawn but not
// hidden would appear twice.

/**
 * Collapse the raw JSON widget. It stays in node.widgets — that is what
 * graphToPrompt reads the value from — it just stops taking up space.
 *
 * Setting `type = "hidden"` is the obvious move and is wrong: it breaks
 * rendering under Nodes 2.0. A multiline string widget is a DOM textarea, so
 * hiding it means hiding its element too; computeSize alone leaves the textarea
 * floating in the node body.
 */
function hideWidget(widget) {
  if (!widget) return;
  widget.hidden = true;
  widget.options = widget.options || {};
  widget.options.hidden = true;
  widget.computeSize = () => [0, 0];
  if (widget.element) {
    // A DOM widget: hide its element too, or the textarea floats in the body.
    widget.element.style.display = "none";
  } else if (widget.type !== "hidden") {
    // A canvas-drawn widget (the sampler numbers and combos). `hidden` alone is
    // honoured by current frontends; the type swap is what older ones read, and
    // it is the one thing that must not be done to a DOM widget — hiding the
    // type there stops the element being managed and leaves it on screen.
    widget.origType = widget.type;
    widget.type = "hidden";
  }
}

/**
 * Hide the stock sampler widgets and hand them back by name, for `samplingBar`
 * to re-draw. Shared by both nodes because both declare the same ones.
 */
function collectSampling(node) {
  const widgets = {};
  for (const name of SAMPLING_WIDGETS) {
    const found = node.widgets?.find((w) => w.name === name);
    if (!found) continue;
    widgets[name] = found;
    hideWidget(found);
    // `control_after_generate` is attached to the seed rather than declared, so
    // it can also arrive as a linked widget with a name the frontend chose.
    // Hide whatever hangs off the ones we know.
    for (const linked of found.linkedWidgets || []) {
      widgets.control_after_generate = widgets.control_after_generate || linked;
      hideWidget(linked);
    }
  }
  // Fixed, not the frontend's "randomize". A render here is minutes and often a
  // pass in a piece being tuned a line at a time, so a seed that moves on its
  // own throws away the one variable you were holding still — and it moves
  // invisibly, because the widget is hidden and the pill is the only thing
  // saying so. Set at creation only: a saved workflow assigns its widget values
  // after `nodeCreated`, so a node that chose otherwise keeps its choice.
  if (widgets.control_after_generate) widgets.control_after_generate.value = "fixed";
  // The seed a fresh node starts on. Random, and deliberately not a number
  // picked for being a good one: the only study of "golden" seeds finds them by
  // ranking a thousand of them on one model's own output, and reports different
  // winners for SD 2.0 and SDXL Turbo — so a number lifted from an image model
  // says nothing about H3, and there is no published search for H3 to lift from.
  // Every seed is one noise sample and none of them is known to be better.
  //
  // What was actually wrong with 0 is that it is the same 0 for everybody. It
  // is the schema's default, this node holds it (`control_after_generate` is
  // pinned to "fixed" just above), and so every first render anyone makes with
  // a fresh node is the same noise. A seed per node is the honest answer to
  // that, and it is the same 32-bit draw the seed row's own dice button makes.
  //
  // Set at creation only, like the line above it: a saved or pasted workflow
  // assigns its widget values after `nodeCreated`, so a node that already has a
  // seed keeps it.
  if (widgets.seed) widgets.seed.value = Math.floor(Math.random() * 0xffffffff);
  requestAnimationFrame(() => Object.values(widgets).forEach(hideWidget));
  return widgets;
}

/** Shared setup: hide the blob, mount a DOM body, give the node room. */
function saveNodeTranslations(node, body) {
  if (!body?.timeline) return;
  const saved = captureTranslationData(body.timeline);
  node.properties ??= {};
  if (saved) node.properties[TRANSLATION_PROPERTY] = saved;
  else delete node.properties[TRANSLATION_PROPERTY];
}

function restoreNodeTranslations(node, body) {
  if (!body?.timeline) return;
  restoreTranslationData(body.timeline, node.properties?.[TRANSLATION_PROPERTY]);
}

function keepPreStageSize(node, size = node.size) {
  const [minWidth, minHeight] = MIN_SIZE[PRESTAGE];
  const width = Math.max(size?.[0] ?? 0, minWidth);
  const height = Math.max(size?.[1] ?? 0, minHeight);
  if (node.size?.[0] !== width || node.size?.[1] !== height) node.size = [width, height];
}

function watchProjectPickerSize(node, body, host, minWidth, minHeight) {
  const landing = body.project.landing;
  const inGraphPicker = () => body.projectLanding && body.root.parentElement === host
    && landing.parentElement === body.root;
  let widgetHeight = 200;
  let frame = null;
  let vueNode = null;
  let restoreVueWidth;
  let disposed = false;
  const computeSize = node.computeSize;
  if (computeSize) node.computeSize = function (...args) {
    const size = computeSize.apply(this, args);
    if (inGraphPicker()) {
      size[0] = Math.max(size[0], minWidth);
      size[1] = Math.max(size[1], minHeight, widgetHeight);
    }
    return size;
  };
  const minimum = () => node.computeSize?.() ?? [minWidth, Math.max(minHeight, widgetHeight)];
  const clamped = size => {
    const [width, height] = minimum();
    return [Math.max(size[0], width), Math.max(size[1], height)];
  };
  const changed = size => size[0] !== node.size[0] || size[1] !== node.size[1];
  const resizeNode = size => {
    if (node.setSize) node.setSize(size);
    else node.size = size;
    node.graph.setDirtyCanvas(true, true);
  };

  function syncVueWidth(active) {
    const element = active ? host.closest(".lg-node[data-node-id]") : null;
    if (element === vueNode) return;
    restoreVueWidth?.();
    restoreVueWidth = null;
    vueNode = element;
    if (!element) return;
    // Vue drag reads the node's inline minimum rather than computeSize().
    const previous = element.style.getPropertyValue("min-width");
    const priority = element.style.getPropertyPriority("min-width");
    const value = `${Math.max(minWidth, parseFloat(getComputedStyle(element).minWidth) || 0)}px`;
    element.style.setProperty("min-width", value, priority);
    restoreVueWidth = () => {
      if (element.style.getPropertyValue("min-width") === value
          && element.style.getPropertyPriority("min-width") === priority) {
        if (previous) element.style.setProperty("min-width", previous, priority);
        else element.style.removeProperty("min-width");
      }
    };
  }

  function schedule() {
    if (disposed || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const active = inGraphPicker() && node.graph && host.isConnected && !node.flags?.collapsed;
      syncVueWidth(active);
      if (!active || !landing.offsetWidth) return;
      // Loading can restore a width below the floor. Let the grid wrap at the
      // corrected width before its height can grow the node.
      const sizeAtOldWidth = clamped(node.size);
      if (sizeAtOldWidth[0] !== node.size[0]) {
        resizeNode(sizeAtOldWidth);
        schedule();
        return;
      }
      // The landing has its own height at this width, independent of the space
      // the node was given. Read unscaled CSS pixels even when the canvas zooms.
      const style = getComputedStyle(body.root);
      widgetHeight = Math.max(200, Math.ceil(landing.offsetHeight
        + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)));
      const size = clamped(node.size);
      if (changed(size)) resizeNode(size);
    });
  }
  const resized = node.onResize;
  node.onResize = function (size) {
    if (inGraphPicker() && !node.flags?.collapsed) {
      const valid = clamped(size);
      if (valid[0] !== size[0] || valid[1] !== size[1]) this.size = valid;
    }
    resized?.call(this, this.size);
    schedule();
  };
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
  observer?.observe(host);
  observer?.observe(landing);
  const mounts = typeof MutationObserver === "function" ? new MutationObserver(schedule) : null;
  mounts?.observe(host, { childList: true });
  mounts?.observe(body.root, { childList: true });
  schedule();
  return {
    schedule,
    widgetHeight: () => inGraphPicker() ? widgetHeight : 200,
    dispose() {
      disposed = true;
      observer?.disconnect();
      mounts?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      syncVueWidth(false);
    },
  };
}

function attach(node, build) {
  installStyles();
  const widget = node.widgets?.find((w) => w.name === WIDGET[node.comfyClass]);
  if (!widget) return null;

  hideWidget(widget);
  // The textarea element is created lazily, so it may not exist yet on the
  // first pass — hide it again once the frontend has built it.
  requestAnimationFrame(() => hideWidget(widget));

  const body = build(widget, PIECE.includes(node.comfyClass) ? () => runtimeKey(node) : null);
  let projectPickerSize;
  if (PIECE.includes(node.comfyClass)) {
    restoreNodeTranslations(node, body);
    const restoreDirector = () => {
      const job = node.properties?.[PROJECT_DIRECTOR];
      body.hybridDirectorJob = job?.id && job.signature && job.project_id && job.project_id === node.properties?.[PROJECT_BINDING]?.id
        ? { ...job } : null;
    };
    restoreDirector();
    // Core's graphToPrompt reads serializeValue. The workflow serializer also
    // calls it, so onSerialize below restores authored values in saved graphs.
    const captureRender = () => ({
      piece: JSON.parse(widget.serializeValue()),
      widgets: Object.fromEntries(Object.entries(body.widgets).map(([key, value]) => [key, value.value])),
    });
    const captureProject = () => ({
      director_job: body.hybridDirectorJob ?? null,
      sampling_widgets: captureSeedWidgets(body.widgets),
      timeline: JSON.parse(S.serializeTimeline(body.timeline, { runtime: false })),
      translations: captureTranslationData(body.timeline),
      prestage: capturePreStageSnapshot(findPreStage(node)) ?? node.properties?.[STASH] ?? null,
    });
    const hasSavedWork = () => !!node.properties?.[PROJECT_BINDING] || hasProjectWork(captureProject());
    body.project = new ProjectEditor({
      openTimeline: () => body.open(),
      beforeHome: () => pendingPreStageSubmit(node),
      onHome: ({ leaveFullscreen = false } = {}) => {
        body.timelineView?.close();
        body.timelineView = null;
        body.preStage?.park();
        body.projectLanding = true;
        showProjectVideo(body.stage, body.project.session.current?.id, false);
        body.render();
        if (leaveFullscreen && fullscreenNode() === node) closeFullscreen();
        else remountFullscreen(node);
        projectPickerSize?.schedule();
        return body.project.showLanding();
      },
      onEnter: ({ newProject = false } = {}) => {
        if (newProject) body.face?.pin(true);
        showProjectVideo(body.stage, body.project.session.current?.id, true);
        const entering = openFullscreen(node, { enterProject: true });
        if (entering) return entering.then(() => body.adoptWeights());
        body.adoptWeights();
      },
      capture: captureProject,
      apply: (snapshot, { history = false } = {}) => {
        const parked = parkedPreStages.get(node);
        if (parked && parked.project !== body.project.session.current?.id) discardParkedPreStage(node);
        const restoreScroll = history && body.timelineView?.overlay?.isConnected
          ? body.timelineView.stripHost?.scrollLeft : null;
        const restorePromptWorkbench = history && body.timelineView?.promptWorkbench?.isOpen();
        const restoreReel = history && body.timelineView?.overlay?.isConnected
          ? body.timelineView.snapshotReelView?.() : null;
        body.timelineView?.close();
        body.timelineView = null;
        body.dropFaceEditor();
        clearRuntimePrompts(body.timeline);
        body.timeline = S.parseTimeline(JSON.stringify(snapshot.timeline));
        body.hybridDirectorJob = snapshot.director_job ?? null;
        restoreSeedWidgets(body.widgets, snapshot.sampling_widgets);
        S.ensureCardIds(body.timeline);
        restoreTranslationData(body.timeline, snapshot.translations);
        node.properties ??= {};
        if (snapshot.prestage) node.properties[STASH] = snapshot.prestage;
        else delete node.properties[STASH];
        const pre = findPreStage(node);
        if (pre?.mmcBody) {
          if (!snapshot.prestage) restoreSeedWidgets(pre.mmcBody.samplingWidgets, freshSeedWidgets());
          restorePreStageSnapshot(pre, snapshot.prestage, node.id);
          pre.mmcBody.commit();
        }
        body.write(S.serializeTimeline(body.timeline));
        body.render();
        if (Number.isFinite(restoreScroll)) body.open({ restoreScroll, restorePromptWorkbench, restoreReel });
      },
      readBinding: () => node.properties?.[PROJECT_BINDING],
      writeBinding: binding => {
        node.properties ??= {};
        node.properties[PROJECT_BINDING] = binding;
        if (!body.projectLanding && body.stage?.projectVideoScope?.id !== (binding?.id ?? null)) {
          showProjectVideo(body.stage, binding?.id, true);
        }
        node.graph?.setDirtyCanvas(true, true);
      },
      empty: () => !hasSavedWork(),
      hybrid: () => openHybridOptions({
        owner: () => body.project.disposed ? null : body.timeline,
        read: () => body.timeline.hybrid_windows,
        write: mode => {
          if (mode) body.timeline.hybrid_windows = mode;
          else delete body.timeline.hybrid_windows;
          body.commit();
        },
        capture: captureRender,
        prepareDirector: async () => {
          if (body.widgets.control_after_generate?.value && body.widgets.control_after_generate.value !== "fixed") {
            throw new Error(t("Use a fixed seed for Window Director"));
          }
          const id = await body.project.ensureProjectForMedia();
          if (!id) throw new Error(t("Save the current work as a project to use Window Director"));
          return id;
        },
        director: async (plan, action, window, id, check) => {
          if (action === "rewind" && (!Number.isInteger(window) || window < 1 || window > plan.windows.length)) {
            throw new Error(t("Choose a valid window number"));
          }
          if (id !== body.project.session.current?.id) throw new Error(t("The timeline changed. Try this action again."));
          if (body.hybridSubmission) throw new Error(t("Window Director is already submitting an action"));
          check();
          const submission = body.hybridSubmission = { owner: body.timeline };
          let unwatch;
          try {
            let job = body.hybridDirectorJob;
            if (job?.project_id !== id || job.signature !== plan.signature) {
              if (action !== "reroll") throw new Error(t("Render the first window before continuing"));
              job = body.hybridDirectorJob = { project_id: id, id: projectUuid(), signature: plan.signature, submitted: false };
              body.project.observe({ system: true });
            }
            // Older workflows saved a job without this flag. Only a known,
            // prepared first window needs a receipt before Approve or Blend.
            if (job.submitted === false && action !== "reroll") throw new Error(t("Render the first window before continuing"));
            const session = body.project.session;
            if (session.draft && ["failed", "local"].includes(session.status)) await session.flush();
            await body.project.settle();
            check();
            if (body.hybridDirectorJob !== job || session.current?.id !== id) throw new Error(t("The timeline changed. Try this action again."));
            if (session.status !== "saved") throw new Error(t("Could not save edits"));
            const request = { job_id: job.id, signature: job.signature, action, request_id: projectUuid(),
              ...(action === "rewind" ? { window } : {}) };
            submission.job = job;
            submission.request = request;
            let accepted = false;
            unwatch = watchSubmittedPrompts((output, targets) => Object.entries(output ?? {}).some(([key, entry]) => {
              if ((targets.length && !targets.includes(key)) || !PIECE.includes(entry?.class_type)) return false;
              const raw = entry.inputs?.[WIDGET[entry.class_type]];
              if (typeof raw !== "string") return false;
              try { return JSON.parse(raw).hybrid_director_action?.request_id === request.request_id; }
              catch { return false; }
            }), () => {
              accepted = true;
              if (job.submitted === false && body.timeline === submission.owner && body.hybridDirectorJob === job
                  && !body.project.disposed && session.current?.id === id) {
                body.hybridDirectorJob = { ...job, submitted: true };
                body.project.observe({ system: true });
              }
            });
            await app.queuePrompt(0, 1, [String(node.id)]);
            if (!accepted) throw new Error(t("the render was refused"));
            if (!body.project.disposed && body.timeline === submission.owner && session.current?.id === id) {
              try {
                await body.project.settle();
                if (session.current?.id === id && session.status !== "saved") throw new Error();
              } catch {
                throw new Error("Render queued. Retry saving the project to keep the job record.");
              }
            }
          } finally {
            unwatch?.();
            if (body.hybridSubmission === submission) body.hybridSubmission = null;
          }
        },
      }),
    });
    showProjectVideo(body.stage, null, false);
    setProjectOwner(body.root, body.project);
    body.project.legacy = !node.properties?.[PROJECT_BINDING] && hasSavedWork();
    body.render();
    requestAnimationFrame(() => {
      if (body.projectLanding && !body.destroyed) body.project.showLanding();
    });
    body.root.addEventListener("keydown", event => body.project.replay(event));
    widget.serializeValue = () => {
      const raw = S.serializeTimelineForGeneration(body.timeline);
      const id = body.project.session.current?.id;
      const submission = body.hybridSubmission;
      const request = submission && submission.owner === body.timeline && submission.job === body.hybridDirectorJob
        && submission.job?.project_id === id ? submission.request : null;
      return id ? JSON.stringify({ ...JSON.parse(raw), project_id: id,
        ...(request ? { hybrid_director_action: request } : {}),
      }) : raw;
    };
    const serialize = node.onSerialize;
    node.onSerialize = function (saved) {
      serialize?.apply(this, arguments);
      saveNodeTranslations(node, body);
      saved.properties ??= {};
      const director = body.hybridDirectorJob;
      if (director && director.project_id === body.project.session.current?.id) {
        saved.properties[PROJECT_DIRECTOR] = { ...director };
      } else delete saved.properties[PROJECT_DIRECTOR];
      const sidecar = node.properties?.[TRANSLATION_PROPERTY];
      if (sidecar) saved.properties[TRANSLATION_PROPERTY] = JSON.parse(JSON.stringify(sidecar));
      else delete saved.properties[TRANSLATION_PROPERTY];
      const index = node.widgets?.indexOf(widget);
      const source = S.serializeTimeline(body.timeline);
      if (index >= 0 && Array.isArray(saved.widgets_values)) {
        saved.widgets_values[index] = source;
      }
      if (saved.widgets_values_named && typeof saved.widgets_values_named === "object") {
        saved.widgets_values_named[widget.name] = source;
      }
    };
    const reload = body.reload;
    if (reload) body.reload = function () {
      const saved = node.properties?.[TRANSLATION_PROPERTY];
      const sidecar = saved ? JSON.parse(JSON.stringify(saved)) : null;
      const result = reload.apply(this, arguments);
      restoreDirector();
      restoreTranslationData(body.timeline, sidecar);
      saveNodeTranslations(node, body);
      body.project.legacy = !node.properties?.[PROJECT_BINDING] && hasSavedWork();
      body.project.reset();
      body.render?.();
      if (body.projectLanding) body.project.showLanding();
      projectPickerSize?.schedule();
      return result;
    };
  }
  // The DOM widget writes left/top/width/height straight onto the element it is
  // handed, every frame. The body has to be able to leave the node — the
  // fullscreen editor hosts this very element (fullscreen.js) — so what the
  // widget gets is a wrapper it can go on positioning while the body is away.
  // Empty, the wrapper is a blank box on a node nobody is looking at, which is
  // cheaper than the alternative: collapsing the node would serialize into the
  // saved workflow, and a workflow that comes back collapsed is a bug.
  // data-capture-wheel is the frontend's own contract for DOM widgets that
  // scroll: without it, useCanvasInteractions forwards every wheel over the
  // body to the canvas as zoom — keepScroll never even sees the event. With
  // it, the wheel is ours whenever the focus is somewhere in the body (the
  // same deal the stock textarea widget gets), which is what lets the well
  // scroll a rewrite that outgrew the face.
  const preStage = node.comfyClass === PRESTAGE;
  const host = el("div", { class: "mmc-widget-host", "data-capture-wheel": "true" }, [body.root]);
  // The saved widget is populated after creation. Keep the graph host out of
  // sight until loadedGraphNode knows whether this stage belongs to a project.
  if (preStage && (app.configuringGraph || body.state?.peer != null)) host.hidden = true;
  node.mmcHost = host;
  // The sampler row reads UI preferences (the shift pills' visibility) from the
  // settings cache, which is empty until the server first answers. Prime it —
  // fetched once, ever — and repaint this body when the answer lands, so a node
  // drawn before the reply shows the row the settings actually ask for.
  primeSettings(() => body.render?.());
  const [minWidth, minHeight] = MIN_SIZE[node.comfyClass];
  const domWidget = node.addDOMWidget("mmc_ui", "MMC_CREATOR", host, {
    serialize: false,
    hideOnZoom: false,
    getMinHeight: () => preStage ? minHeight : projectPickerSize?.widgetHeight() ?? 200,
  });
  node.size = [Math.max(node.size?.[0] ?? 0, minWidth), Math.max(node.size?.[1] ?? 0, minHeight)];
  if (body.project) projectPickerSize = watchProjectPickerSize(node, body, host, minWidth, minHeight);
  if (preStage) {
    const layoutSize = domWidget?.computeLayoutSize;
    if (layoutSize) domWidget.computeLayoutSize = function () {
      const size = layoutSize.apply(this, arguments);
      return this.type === "hidden" ? size : { ...size, minWidth };
    };
    const resized = node.onResize;
    node.onResize = function (size) {
      keepPreStageSize(this, size);
      resized?.call(this, this.size);
    };
  }

  // The picture lives beside the node, not in it: the body builds the stage
  // (it owns the gallery), and the satellite floats it at the node's right
  // edge, absent until a render gives it something to be.
  const satellite = body.stage
    ? new Satellite({ node, stage: body.stage, side: SIDE[node.comfyClass] ?? "right",
      graphPreview: preStage ? () => body.state?.peer == null || hasPreStageLinks(node) : undefined })
    : null;
  // On the body rather than local: the fullscreen editor has to dock it, and
  // the body is what it is given.
  body.satellite = satellite;

  // The body listens on `api` for its own previews, and those listeners outlive
  // the DOM: without this, deleting a node leaves it decoding frames for a
  // stage nobody can see. The satellite's element is on document.body, so it
  // too outlives the node unless told.
  const removed = node.onRemoved;
  node.onRemoved = function () {
    removed?.apply(this, arguments);
    if (parkingPreStages.has(this)) return;
    projectPickerSize?.dispose();
    // Deleting the piece the editor is showing closes it: there is no node left
    // to put the body back into, and a shell around a destroyed body is a blank
    // screen with no way out but the keybinding.
    if (fullscreenNode() === node) {
      body.preStage?.park();
      closeFullscreen({ restoreChooser: false });
    }
    if (!preStage) discardParkedPreStage(node);
    body.destroy?.();
    satellite?.destroy();
  };
  return body;
}

/** Whether new and selected pieces open in the fullscreen editor.
 *
 *  ComfyUI's own store, not `/continuity/settings`: that file is one copy
 *  for the whole install with, as `api.js` puts it, "no request behind it and
 *  so no ComfyUI user". Which editor you look at is a preference about a
 *  person, and this is the store that is per-person and already the place
 *  people go to change how ComfyUI behaves.
 *
 *  English rather than t(): setting definitions are read once, at registration,
 *  while the frontend is still booting and the locale store has not answered.
 *  A string translated there would be whatever the boot order gave it, forever.
 */
const FULLSCREEN_SETTING = "Continuity.Editor.Fullscreen";

const wantsFullscreen = () => {
  try {
    return app.extensionManager?.setting?.get?.(FULLSCREEN_SETTING) === true;
  } catch {
    return false;
  }
};

app.registerExtension({
  name: "continuity",

  settings: [{
    id: FULLSCREEN_SETTING,
    category: ["ComfyUI-Continuity-Extended", "Editor", "Fullscreen"],
    name: "Open the node fullscreen",
    tooltip: "Draw the node's body over the whole window instead of on the canvas. "
           + "The node stays in the graph and is queued exactly as it always was. "
           + "Ctrl+Shift+M toggles it; Escape and the button in its corner go back.",
    type: "boolean",
    defaultValue: false,
  }],

  // The way in and, more importantly, the way back: once the shell is up there
  // is no node to right-click, so the editor cannot be the only thing that
  // knows how to close itself.
  commands: [{
    id: "continuity.toggleFullscreen",
    label: "ComfyUI-Continuity-Extended fullscreen editor",
    function: toggleFullscreen,
  }],
  keybindings: [{
    commandId: "continuity.toggleFullscreen",
    combo: { key: "m", ctrl: true, shift: true },
  }],

  setup() {
    // One hook for the whole canvas, installed once — every node's seed row
    // reads out of the same memory.
    rememberQueuedSeeds();
    // Any tab draws the forge's mannequins, so the CLI can pose without the
    // bench open (creator/forge/pose.py).
    listenForPoseJobs();
  },

  beforeLoadGraph() { pendingRuntimeScopes.clear(); },

  async nodeCreated(node) {
    if (PIECE.includes(node.comfyClass)) {
      if (app.configuringGraph) pendingRuntimeScopes.add(node);
      node.mmcBody = attach(node, (widget, getRuntimeKey) => new TimelineBody({
        read: () => widget.value,
        write: (raw) => {
          widget.value = raw;
          saveNodeTranslations(node, node.mmcBody);
          node.graph?.setDirtyCanvas(true, true);
        },
        widgets: collectSampling(node),
        onWidgetChange: () => {
          node.graph?.setDirtyCanvas(true, true);
          node.mmcBody?.project?.observe();
        },
        // Read late rather than captured: a node pasted from the clipboard is
        // renumbered after it is built, and the stage matches previews by id.
        nodeId: () => node.id,
        runtimeKey: getRuntimeKey,
        preStage: preStageControls(node),
        face: faceControls(node),
        sections: sectionControls(node),
        projectLanding: true,
        tools: (options) => {
          const owner = node.mmcBody;
          requestAnimationFrame(() => {
            if (owner && !owner.destroyed && node.mmcBody === owner) openFullscreenTools(node, options);
            else options?.onClose?.();
          });
        },
      }));
      if (node.mmcBody && node.comfyClass === CREATOR && !app.configuringGraph) {
        node.size = [...NEW_CREATOR_SIZE];
      }
      // Deferred a frame: `nodeCreated` runs before the node is in the graph
      // and before a pasted one is renumbered, and the editor scans the graph
      // for the piece and its PreStage.
      if (wantsFullscreen()) requestAnimationFrame(() => openFullscreen(node));
    } else if (node.comfyClass === PRESTAGE) {
      node.mmcBody = attach(node, (widget) => {
        const state = S.parsePreStage(widget.value);
        let body;
        body = new PreStageBody({
          node,
          state,
          // `body` is not assigned until the constructor returns, and the
          // editor's first render can commit before that — the family's pins
          // go onto a fresh stack on the way in. Until then the body's state
          // is the one just parsed.
          onCommit: () => {
            widget.value = S.serializePreStage(body?.state ?? state);
            node.graph?.setDirtyCanvas(true, true);
            const peer = nodeById(node.graph, (body?.state ?? state).peer);
            peer?.mmcBody?.project?.observe();
          },
          onSheetCommit: group => {
            const peer = nodeById(node.graph, (body?.state ?? state).peer);
            if (peer) stashPreStage(peer, node);
            node.graph?.setDirtyCanvas(true, true);
            peer?.mmcBody?.project?.observe({ group });
          },
          samplingWidgets: collectSampling(node),
          onWidgetChange: () => {
            node.graph?.setDirtyCanvas(true, true);
            const peer = nodeById(node.graph, (body?.state ?? state).peer);
            peer?.mmcBody?.project?.observe();
          },
          nodeId: () => node.id,
          peer: peerOf(node),
        });
        return body;
      });
      if (node.mmcBody) setProjectOwner(node.mmcBody.root,
        () => nodeById(node.graph, node.mmcBody?.state?.peer)?.mmcBody?.project ?? null);
      // Deleting the node by hand is closing it too: mirror the blob into the
      // mother's stash on the way out, same as the pill. Guarded — during a
      // whole-graph teardown the peer may already be gone, and then there is
      // nothing to stash onto (the saved workflow keeps its own copy anyway).
      const removed = node.onRemoved;
      node.onRemoved = function () {
        if (!parkingPreStages.has(node)) stashPreStage(nodeById(node.graph, node.mmcBody?.state?.peer), node);
        removed?.apply(this, arguments);
      };
    }
  },

  // Loading a saved workflow assigns widget values after nodeCreated, so the
  // body has to re-read its blob once the graph has finished configuring.
  loadedGraphNode(node) {
    const body = node.mmcBody;
    if (!body) return;
    if (PIECE.includes(node.comfyClass)) {
      runtimeKey(node);
      if (body.stage?.restoreRuntimeState?.({ onlyIfIdle: true })) {
        body.stage.replayRuntimeEvents();
        body.stage.render();
        body.stage.syncTicker();
        if (body.stage.promptId) body.stage.recoverTimings(true);
      }
    }
    if (node.comfyClass === PRESTAGE) {
      keepPreStageSize(node);
      const widget = node.widgets?.find((w) => w.name === WIDGET[PRESTAGE]);
      // The sampler row moved off the widgets into the blob; this is where a
      // pre-stage saved before that crosses over. Here rather than in
      // `nodeCreated` because widget values are assigned after it, which is the
      // same reason this hook exists at all. See `sampling.adopted`.
      let state = S.parsePreStage(widget.value);
      // Families with a dedicated PreStage row never read the old video still
      // or static Krea widgets. Saved values in the blob are already parsed.
      if (!S.preStageSampling(state.arch)) {
        const carried = adopted(widget.value, body.samplingWidgets,
                                S.parsePreStage, S.serializePreStage);
        if (carried) {
          widget.value = carried;
          state = S.parsePreStage(carried);
        }
      }
      body.setState(state);
      const paired = state.peer != null && PIECE.includes(nodeById(node.graph, state.peer)?.comfyClass);
      if (node.mmcHost) node.mmcHost.hidden = paired && !hasPreStageLinks(node);
    } else {
      body.reload();
    }
  },

  afterConfigureGraph() {
    // Normalize before ComfyUI serializes the just-loaded graph for the tab.
    parkLandingPreStages((app.rootGraph ?? app.graph)?._nodes);
  },

  afterLoadGraph() {
    const scope = activeRuntimeScope();
    const nodes = new Set([...pendingRuntimeScopes, ...((app.rootGraph ?? app.graph)?._nodes ?? [])]);
    pendingRuntimeScopes.clear();
    parkLandingPreStages(nodes);
    for (const node of nodes) {
      if (!PIECE.includes(node.comfyClass)) continue;
      runtimeScopes.set(node, scope);
      runtimeKey(node);
      const stage = node.mmcBody?.stage;
      if (!stage || node.mmcBody.destroyed) continue;
      // Rebase after both nodes were configured, including a bound project
      // whose history was captured before the PreStage widget was loaded.
      const project = node.mmcBody.project;
      if (project && (node.mmcBody.projectLanding || !project.session.current)) {
        project.history.reset(project.capture());
        if (!project.session.current) {
          project.legacy = !project.empty();
          project.render();
          if (node.mmcBody.projectLanding) project.showLanding();
        }
      }
      stage.restoreRuntimeState({ onlyIfIdle: true });
      stage.replayRuntimeEvents();
      stage.render();
      stage.syncTicker();
      if (stage.promptId || stage.timing.queuedRuns().length) stage.recoverTimings(true);
    }
  },

  beforeRegisterNodeDef(nodeType, nodeData) {
    if (CATALOG_HELPERS.has(nodeData.name)) nodeData.dev_only = true;
    const name = WIDGET[nodeData.name];
    if (!name) return;
    const original = nodeType.prototype.getExtraMenuOptions;
    nodeType.prototype.getExtraMenuOptions = function (canvas, options) {
      original?.apply(this, arguments);
      // The second way into the shell, and the idiomatic one: a node action
      // belongs on the node's own menu, alongside the Ctrl+Shift+M shortcut.
      // Only the pieces: the shell opens on a Creator or a Timeline, and
      // a PreStage is drawn beside one rather than instead of it.
      if (PIECE.includes(nodeData.name)) {
        options.push({
          content: t("Fullscreen editor"),
          callback: () => openFullscreen(this),
        });
      }
      // The path for a node the user has right-clicked rather than opened. The
      // target is read late, off the mounted body — a node whose body has not
      // been built yet opens the library read-only rather than not at all.
      options.push({
        content: t("Presets…"),
        callback: () => openPresetLibrary({ target: this.mmcBody?.presetTarget?.() ?? null }),
      });
      options.push({
        content: t("Copy {name} JSON", { name }),
        callback: () => {
          const widget = this.widgets?.find((w) => w.name === name);
          if (widget) navigator.clipboard?.writeText(widget.value);
        },
      });
      return options;
    };
  },
});
