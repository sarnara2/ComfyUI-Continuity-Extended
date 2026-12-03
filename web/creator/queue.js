// What the queue is doing, in one place, for everything that needs to know.
//
// There was no such place. `fullscreen.js` kept its own `status` listener and
// its own count, `stage.js` listened to the same event for its own reasons, and
// every bench and the refine pill tracked a private `busy` flag that knew only
// about its own request in flight. So nothing on the page could say the one
// thing that matters now that this pack's work is queued (`creator/jobs.py`):
// *something else has the GPU*.
//
// Two things live here. `watch` is that shared state — how many are on the
// queue, whether one is running — pushed to whoever asked. `run` is the other
// half: post a job, and resolve when the queue has finished it.

import { ExecutionTiming, FinishingTiming, StartupTiming } from "./timing.js";
import { app } from "../../../scripts/app.js";
import { api } from "../../../scripts/api.js";
import { t } from "./i18n.js";
import { bindProjectVideoTickets, submittedPrivateVideoAction, submittedProjectId } from "./project-video.js";

const HUNTER_RAYLIGHT_PREVIEW_PREFIX = "continuity-hunter-preview:";
const FOLLOW_TERMINAL_EVENTS = new Set(["execution_success", "execution_error", "execution_interrupted"]);

export function isHunterRaylightPreview(detail) {
  return typeof detail?.node_id === "string" && detail.node_id.startsWith(HUNTER_RAYLIGHT_PREVIEW_PREFIX);
}

/** Queue one node, as pressing its Render does. A bare array for the target —
 *  see `fullscreen.queue` for why not `{queueNodeIds}`. */
export function queueNode(nodeId) {
  return app.queuePrompt(0, 1, [String(nodeId)]).catch(() => {});
}

/** Route a paired piece from the prompt actually being sent. A removed or
 * bypassed PreStage is absent here even if its saved setup still exists. */
function stillRenderTargets(output, requested) {
  const pairs = new Map();
  for (const [id, node] of Object.entries(output ?? {})) {
    if (node.class_type !== "MiniMaxH3PreStage") continue;
    // An explicitly wired legacy still is a normal graph output, not a
    // fullscreen pair that can redirect a video request.
    if (Object.values(node.inputs ?? {}).some(Array.isArray)) continue;
    let peer;
    try { peer = JSON.parse(node.inputs?.prestage_data)?.peer; }
    catch { continue; }
    if (peer == null) continue;
    // Subgraph execution ids share a parent path; the saved peer is local.
    const video = id.slice(0, id.lastIndexOf(":") + 1) + peer;
    const type = output[video]?.class_type;
    if (type !== "MiniMaxH3Creator" && type !== "MiniMaxH3Timeline") continue;
    if (!pairs.has(video)) pairs.set(video, []);
    pairs.get(video).push(id);
  }
  if (!pairs.size) return null;
  // Core still decides which of these ids are actual graph outputs. Preserve
  // everything outside the pair, including upstream inputs and other outputs.
  const targets = new Set(requested?.length ? requested.map(String) : Object.keys(output));
  let changed = false;
  for (const [video, stills] of pairs) {
    if (output[video]?._meta?.continuity_video_action === true) continue;
    if (!targets.delete(video)) continue;
    const still = stills.find((id) => targets.has(id)) ?? stills[0];
    for (const id of stills) if (id !== still) targets.delete(id);
    targets.add(still);
    changed = true;
  }
  return changed ? [...targets] : null;
}

const guardedSubmissions = new WeakMap();

/** Only this submission gets the modified timeline. The graph widget and
 * project keep their authored card locks and prompts. */
export async function queueTimelineAction(nodeId, data, {
  joint = false, hunter = false, signal, isCurrent, onProgress, onPreview, onScope, onStarted, onTiming, onCancelReady, onCancelError,
} = {}) {
  const id = String(nodeId);
  let result = null, promptId = null, listener = null;
  const clock = joint || hunter ? new ExecutionTiming() : null;
  const startup = clock && onTiming ? new StartupTiming() : null;
  const finishing = startup ? new FinishingTiming() : null;
  const requestedAt = Date.now();
  let samplingSeen = false;
  const timingEvents = ["mmc_model_loading", "mmc_sampling_progress", "mmc_finishing_progress"];

  function readTiming() {
    if (!startup) return undefined;
    const now = Date.now();
    const run = clock.runs.get(promptId);
    const execution = clock.read(run, now);
    const render = startup.renderingState(promptId);
    const finishingTiming = finishing.read(promptId, now);
    const prepared = promptId == null ? { elapsedMs: now - requestedAt, status: "pending" } : startup.read(promptId, now);
    return { ...execution, overallTiming: execution.overallTiming ?? { elapsedMs: now - requestedAt, active: true },
      startupTiming: prepared.status === "pending" && samplingSeen ? null : prepared,
      tookMs: render.exactSteps ? startup.rendering(promptId, now, { live: !run?.terminal, finishing: finishingTiming?.active }) : null,
      renderingActive: render.exactSteps && render.active && !finishingTiming?.active,
      renderingPartial: render.partial, finishingTiming };
  }
  function acceptTiming(type, payload, receivedAt = Date.now(), saveReceivedAt = receivedAt) {
    if (!startup || !payload || String(payload.prompt_id) !== promptId || String(payload.node) !== id) return;
    startup.accept(payload, promptId, id, receivedAt);
    if (type === "mmc_sampling_progress") {
      samplingSeen ||= payload.total > 0 || payload.first_sample_start?.status === "observed";
      finishing.sampling(payload, promptId, id);
    }
    const output = type === "mmc_finishing_progress" ? payload : payload.finishing;
    if (output && finishing.accept(output, promptId, id, receivedAt) && Number.isFinite(output.saved_at_ms)) {
      clock.saved(promptId, { serverAt: output.saved_at_ms, receivedAt: saveReceivedAt });
    }
  }
  function acceptOutput(output, saveReceivedAt = Date.now()) {
    for (const event of timingEvents) acceptTiming(event, output?.[event]?.[0], Date.now(), saveReceivedAt);
  }
  const publishTiming = () => { if (startup) onTiming(readTiming()); };
  const ticker = startup ? setInterval(publishTiming, 250) : null;
  const resultOf = (output) => hunter
    ? output?.mmc_seed_hunter?.find(row => row.run_id === data.seed_hunter_action?.run_id
      && row.slot === data.seed_hunter_action.slot && row.stage === data.seed_hunter_action.stage)
    : output?.mmc_joint_video?.[0];
  let stopRequested = signal?.aborted, stopping = false, finished = false;
  let reconnectTimer = null, reconnectPending = false, checkingQueue = false;
  let recoveredHistory = null, missingOnce = false, finishRecovered;
  const recovered = new Promise(resolve => { finishRecovered = resolve; });
  let rejectCancelled;
  const cancelled = new Promise((_, reject) => { rejectCancelled = reject; });
  cancelled.catch(() => {});
  const abortError = () => new DOMException("Cancelled", "AbortError");
  // A socket reconnect can follow a successful render, an interrupted job, or a server
  // restart. Only this prompt's queue/history entries can settle the outstanding run.
  async function reconcileJoint() {
    reconnectPending = true;
    if (!promptId || finished || checkingQueue) return;
    reconnectPending = false;
    checkingQueue = true;
    clearTimeout(reconnectTimer);
    try {
      if (await promptQueueState(promptId)) { missingOnce = false; return; }
      const response = await api.fetchApi(`/history/${encodeURIComponent(promptId)}`);
      if (!response.ok) throw new Error("History lookup unavailable");
      const row = (await response.json())?.[promptId];
      if (finished) return;
      const events = row?.status?.messages ?? [];
      const failure = events.find(([event]) => event === "execution_error");
      if (events.some(([event]) => event === "execution_interrupted")) { rejectCancelled(abortError()); return; }
      if (failure || row?.status?.status_str === "error") {
        rejectCancelled(new Error(failure?.[1]?.exception_message || t("the job failed")));
        return;
      }
      if (!row?.status?.completed && !events.some(([event]) => event === "execution_success")
          && !Object.values(row?.outputs ?? {}).some(output => resultOf(output)?.filename)) {
        if (!missingOnce) { missingOnce = true; reconnectTimer = setTimeout(reconcileJoint, 1000); return; }
        rejectCancelled(new Error(t("The upscale job is no longer on the server. Check the saved card progress to resume.")));
        return;
      }
      recoveredHistory = row;
      finishRecovered();
    } catch {
      if (!finished) reconnectTimer = setTimeout(reconcileJoint, 2000);
    } finally {
      checkingQueue = false;
      if (reconnectPending && !finished) void reconcileJoint();
    }
  }
  const requestStop = () => {
    stopRequested = true;
    if (!promptId || !listener || stopping || finished) return;
    stopping = true;
    void cancelPrompt(promptId).then(status => {
      // A queued removal has no execution event. For a running request,
      // keep following until ComfyUI acknowledges interruption or finishes.
      if (status === "removed") rejectCancelled(abortError());
      else if (status == null && joint && !finished) void reconcileJoint();
    }, error => {
      if (!finished) onCancelError?.(error);
    }).finally(() => { stopping = false; });
  };
  signal?.addEventListener("abort", requestStop);
  if (joint) api.addEventListener("reconnected", reconcileJoint);
  try {
    onCancelReady?.(requestStop);
    if (stopRequested) throw abortError();
    publishTiming();
    const graph = await app.graphToPrompt();
    if (stopRequested || isCurrent?.() === false) throw abortError();
    const node = graph.output?.[id];
    const input = node?.class_type === "MiniMaxH3Creator" ? "creator_data"
      : node?.class_type === "MiniMaxH3Timeline" ? "timeline_data" : null;
    if (!input) throw new Error(t("This video node is no longer available."));
    listener = clock ? follow({
      started: (timestamp, receivedAt) => {
        clock.start(promptId, timestamp, receivedAt);
        startup?.start(promptId, timestamp, receivedAt);
        onStarted?.();
        publishTiming();
      },
      finished: (timestamp, receivedAt) => clock.stop(promptId, "execution_success", timestamp, receivedAt),
      progress: onProgress,
      hunterPreviewOwner: hunter ? id : null,
      preview: onPreview && (detail => {
        if (startup && detail.total > 1) samplingSeen = true;
        onPreview(detail);
      }),
      scope: onScope,
      timing: startup && ((type, payload, receivedAt) => {
        acceptTiming(type, payload, receivedAt);
        publishTiming();
      }),
      executed: (_node, output) => {
        if (startup) acceptOutput(output);
        result = resultOf(output) ?? result;
      },
    }) : null;
    listener?.promise.catch(() => {});
    const submission = { ...graph, output: {
      ...graph.output, [id]: { ...node, _meta: { ...node._meta, continuity_video_action: true },
        inputs: { ...node.inputs, [input]: JSON.stringify(data) } },
    } };
    if (isCurrent || signal || onCancelReady) {
      guardedSubmissions.set(submission, () => !stopRequested && isCurrent?.() !== false);
    }
    const response = await api.queuePrompt(0, submission, { partialExecutionTargets: [id] });
    if (!response?.prompt_id) throw new Error(t("the server queued nothing"));
    promptId = String(response.prompt_id);
    if (!listener) {
      if (stopRequested) {
        await cancelPrompt(promptId);
        throw abortError();
      }
      return { promptId };
    }
    if (startup) {
      clock.requested(promptId, requestedAt);
      startup.queued(promptId, requestedAt);
    }
    listener.expect(promptId);
    if (joint && reconnectPending) void reconcileJoint();
    if (stopRequested) requestStop();
    await Promise.race(joint ? [listener.promise, cancelled, recovered] : [listener.promise, cancelled]);
    if (!result || recoveredHistory) {
      let row = recoveredHistory;
      if (!row) {
        const history = await api.fetchApi(`/history/${encodeURIComponent(promptId)}`);
        if (history.ok) row = (await history.json())?.[promptId];
      }
      if (row) {
        clock.fromHistory(promptId, row);
        const outputs = Object.values(row?.outputs ?? {});
        if (startup) {
          const run = clock.runs.get(promptId);
          startup.start(promptId, run.start, run.localStart);
          for (const output of outputs) acceptOutput(output, run.localEnd);
        }
        result = outputs.map(resultOf).find(Boolean) ?? result;
      }
    }
    if (!result) throw new Error(t("the job finished without an answer"));
    startup?.settle(promptId);
    finishing?.settle(promptId);
    return { promptId, report: result, elapsedMs: clock.read(clock.get(promptId)).totalMs, timing: readTiming() };
  } finally {
    finished = true;
    if (joint) api.removeEventListener("reconnected", reconcileJoint);
    clearTimeout(reconnectTimer);
    if (ticker !== null) clearInterval(ticker);
    listener?.abandon();
    signal?.removeEventListener("abort", requestStop);
  }
}

const listeners = new Set();

// promptQueued is a batch notification ({number, batchCount, requestId}) in
// ComfyUI's frontend, not a server prompt id. Observe the actual submission
// boundary once so each accepted prompt is paired with the graph it sent,
// including batches and replies that arrive after an execution event.
const submissions = new Set();

// What each accepted prompt was made of — the node ids and titles of the graph
// that went out, and which nodes the press named. Kept so a stage hearing an
// `execution_error` for some node it did not emit — a loader wired in upstream,
// the other half of a pre-stage pair — can still tell whether the run that
// broke was the run its Render started. Bounded: a tab that queues all day
// must not remember all day.
const submitted = new Map();
const REMEMBERED = 64;

// The frontend names a click before building its graph, then names the same
// request after its batch is submitted. Pair those boundaries, not the POST
// reply time, with the actual prompt ids returned in between.
const requestStarts = new Map();
const requestReceipts = [];
api.addEventListener("promptQueueing", (event) => {
  const id = event.detail?.requestId;
  if (id == null) return;
  requestStarts.set(id, Date.now());
  while (requestStarts.size > REMEMBERED) requestStarts.delete(requestStarts.keys().next().value);
});
api.addEventListener("promptQueued", (event) => {
  const { requestId, batchCount } = event.detail ?? {};
  const startedAt = requestStarts.get(requestId);
  requestStarts.delete(requestId);
  if (!Number.isFinite(startedAt) || !Number.isInteger(batchCount) || batchCount < 1
      || requestReceipts.length !== batchCount) {
    requestReceipts.length = 0;
    return;
  }
  const receipts = requestReceipts.splice(0);
  for (const { promptId, context } of receipts) {
    context.startedAt = startedAt;
    const record = submitted.get(promptId);
    if (record) record.startedAt = startedAt;
    api.dispatchEvent(new CustomEvent("mmc_prompt_requested", {
      detail: { prompt_id: promptId, started_at_ms: startedAt },
    }));
  }
});

/** The name each node in a submitted graph goes by — what the user called it,
 *  else what it is. `_meta.title` is the frontend's own stamp on every node. */
function titlesOf(output) {
  const titles = {};
  for (const [id, node] of Object.entries(output ?? {})) {
    titles[id] = node?._meta?.title || node?.class_type || id;
  }
  return titles;
}

// Execution can arrive before /prompt's HTTP response. Only the tab and user
// that actually submitted this prompt may register its multi-user cover receipt.
const earlyCovers = new Map();
function registerCovers(promptId, receipts) {
  const owner = submitted.get(promptId);
  if (!owner) {
    earlyCovers.set(promptId, [...(earlyCovers.get(promptId) ?? []).slice(-7), receipts]);
    if (earlyCovers.size > REMEMBERED) earlyCovers.delete(earlyCovers.keys().next().value);
    return;
  }
  if (!api.user || owner.user !== api.user) return;
  const project = receipts[0]?.row?.project;
  if (typeof project !== "string") return;
  void api.fetchApi(`/continuity/projects/${encodeURIComponent(project)}/covers`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ receipts }),
  }).catch(() => {});
}
api.addEventListener("executed", ({ detail }) => {
  const receipts = detail?.output?.mmc_project_covers;
  if (api.user && detail.prompt_id && Array.isArray(receipts) && receipts.length) {
    registerCovers(String(detail.prompt_id), receipts);
  }
});

function remember(promptId, output, targets, context) {
  submitted.set(promptId, { titles: titlesOf(output), targets, startedAt: context.startedAt, user: context.user });
  for (const receipts of earlyCovers.get(promptId) ?? []) registerCovers(promptId, receipts);
  earlyCovers.delete(promptId);
  while (submitted.size > REMEMBERED) submitted.delete(submitted.keys().next().value);
}

/** What went out under `promptId`, or null for a prompt this tab did not send:
 *  `{titles: {id: title}, targets: [id], startedAt}` — targets empty for a plain
 *  queue; startedAt is unknown until its frontend request has been paired. */
export function submission(promptId) {
  return submitted.get(String(promptId)) ?? null;
}

// The server's account of a refused prompt, flattened to what a person can
// act on. `node_errors` is keyed by node id with a list of `{message, details}`
// per node; a refusal with no node to blame (`prompt_no_outputs`, an
// unreadable body) comes as `error` alone. ComfyUI's `details` for a bad combo
// value is the whole list of valid ones, which nobody reads off a card.
function refusalItems(response, titles) {
  const items = [];
  const clip = (text) => (text.length > 240 ? `${text.slice(0, 239)}…` : text);
  for (const [id, entry] of Object.entries(response?.node_errors ?? {})) {
    for (const error of entry?.errors ?? []) {
      const what = [error.message, error.details].filter(Boolean).join(": ");
      items.push({ nodeId: id, where: titles[id] ?? entry.class_type ?? id, what: clip(what) });
    }
  }
  const top = response?.error;
  if (!items.length && top) {
    const what = typeof top === "string" ? top
      : [top.message, top.details].filter(Boolean).join(": ");
    items.push({ nodeId: null, where: null, what: clip(what || t("the render was refused")) });
  }
  return items;
}

// The one place every prompt this tab sends goes through. Wrapping the API
// rather than `app.queuePrompt` because that one catches a refusal itself,
// shows what it shows and resolves — and what it shows is, since the errors
// tab arrived (frontend 1.36+, on by default), a tab in a side panel that the
// fullscreen editor stands in front of. So the refusal is caught here on its
// way past and said again on the api as `mmc_refused`, which the stages
// listen for like any other event of the queue's.
if (typeof api.queuePrompt === "function") {
  const original = api.queuePrompt;
  api.queuePrompt = async function (...args) {
    const isCurrent = guardedSubmissions.get(args[1]);
    let output = args[1]?.output;
    const user = api.user;
    if (output && user && user !== "default") {
      // Submission metadata only. A server worker cannot infer an HTTP user.
      const pieces = Object.entries(output).filter(([, spec]) =>
        ["MiniMaxH3Creator", "MiniMaxH3Timeline", "MiniMaxH3PreStage"].includes(spec?.class_type));
      if (pieces.length) {
        output = { ...output };
        for (const [id, spec] of pieces) {
          output[id] = { ...spec, _meta: { ...spec._meta, continuity_project_user: user } };
        }
        args[1] = { ...args[1], output };
      }
    }
    const workflow = args[1]?.workflow;
    const routed = stillRenderTargets(output, args[2]?.partialExecutionTargets);
    if (routed) args[2] = { ...args[2], partialExecutionTargets: routed };
    const targets = (args[2]?.partialExecutionTargets ?? []).map(String);
    const context = { startedAt: null, user };
    const snapshots = [];
    for (const listener of submissions) {
      try {
        const snapshot = listener.capture(output, targets, workflow, context);
        if (snapshot) snapshots.push([listener, snapshot]);
      } catch (error) { console.warn("[Continuity] could not snapshot a submitted strip", error); }
    }
    // Preserve the API receiver, result, and options besides the routed target. A failed
    // request must not create a queue entry or attach somebody else's take.
    const binding = bindProjectVideoTickets(output, targets);
    if (binding) {
      const bound = await binding;
      if (bound !== output) args[1] = { ...args[1], output: bound };
    }
    // Project binding can await a ticket after the graph was read. An expired
    // selected action must never reach the actual transport.
    if (isCurrent?.() === false) throw new DOMException("Cancelled", "AbortError");
    let answer;
    try {
      answer = await original.apply(this, args);
    } catch (error) {
      // A refusal has `response`; a wire that is down has only a message.
      const items = refusalItems(error?.response, titlesOf(output));
      if (!items.length) items.push({ nodeId: null, where: null, what: String(error?.message ?? error) });
      api.dispatchEvent(new CustomEvent("mmc_refused", {
        detail: { nodes: Object.keys(output ?? {}), targets, items, workflow,
          privateVideoNodes: targets.filter(id => submittedPrivateVideoAction(output, id)),
          projectIds: Object.fromEntries(Object.keys(output ?? {}).map(id => [id, submittedProjectId(output, id)])) },
      }));
      throw error;
    }
    if (answer?.prompt_id) {
      const promptId = String(answer.prompt_id);
      remember(promptId, output, targets, context);
      requestReceipts.push({ promptId, context });
      if (requestReceipts.length > REMEMBERED) requestReceipts.shift();
      for (const [listener, snapshot] of snapshots) {
        if (!submissions.has(listener)) continue;
        try { listener.accepted(promptId, snapshot, context); }
        catch (error) { console.warn("[Continuity] could not record a submitted strip", error); }
      }
    }
    return answer;
  };
}

/** Take a job that has not started off the queue. A running one is left to
 *  finish — interrupting is the Cancel button's, and it would hit whatever is
 *  on the sampler, which may be somebody's render. */
export function dropQueued(promptId) {
  return api.fetchApi("/queue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ delete: [String(promptId)] }),
  }).catch(() => {});
}

/** The server's current state for this prompt, including one restored after
 *  reload before its next progress event. */
export async function promptQueueState(promptId) {
  const response = await api.fetchApi("/queue");
  if (!response.ok) throw new Error(t("Could not read the queue."));
  const queue = await response.json();
  const contains = (rows) => (rows ?? []).some((row) => String(row?.[1]) === String(promptId));
  return contains(queue.queue_running) ? "running" : contains(queue.queue_pending) ? "queued" : null;
}

/** Cancel by prompt identity, never by the card's possibly stale UI state.
 *  A targeted interrupt cannot stop the next job if this one just finished. */
export async function cancelPrompt(promptId) {
  let status = await promptQueueState(promptId);
  if (status === "queued") {
    const response = await api.fetchApi("/queue", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delete: [String(promptId)] }),
    });
    if (!response.ok) throw new Error(t("Could not cancel the render."));
    status = await promptQueueState(promptId);
    if (status === null) {
      api.dispatchEvent(new CustomEvent("mmc_queue_removed", { detail: { prompt_id: String(promptId) } }));
      return "removed";
    }
    if (status === "queued") throw new Error(t("The render is still on the queue."));
  }
  if (status === "running") {
    const response = await api.fetchApi("/interrupt", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt_id: String(promptId) }),
    });
    if (!response.ok) throw new Error(t("Could not cancel the render."));
  }
  return status;
}

export function watchSubmittedPrompts(capture, accepted) {
  const listener = { capture, accepted };
  submissions.add(listener);
  return () => submissions.delete(listener);
}

/** Recover the submitted graph after a page reload, never the current graph.
 * A running prompt lives in /queue; a completed/failed one lives in history. */
export async function submittedPrompt(promptId) {
  const id = String(promptId);
  const history = await api.fetchApi(`/history/${encodeURIComponent(id)}`);
  if (history.ok) {
    const entry = (await history.json())?.[id];
    if (entry?.prompt?.[2]) return entry.prompt[2];
  }
  const response = await api.fetchApi("/queue");
  if (!response.ok) return null;
  const queue = await response.json();
  const entry = [...(queue.queue_running ?? []), ...(queue.queue_pending ?? [])]
    .find((item) => String(item?.[1]) === id);
  if (entry?.[2]) return entry[2];
  // The render may have left the queue between those two reads.
  const finished = await api.fetchApi(`/history/${encodeURIComponent(id)}`);
  return finished.ok ? (await finished.json())?.[id]?.prompt?.[2] ?? null : null;
}

// `remaining` is ComfyUI's own `queue_remaining`: everything queued including
// whatever is on the sampler right now. `running` is whether execution has
// actually started on one, which is the difference between "yours is next" and
// "yours is third".
const state = { remaining: 0, running: false };

function announce() {
  for (const listener of listeners) {
    try {
      listener({ ...state });
    } catch (error) {
      // One surface that throws while painting must not stop the others from
      // hearing. It is a bug in that surface, and this is not where it is fixed.
      console.error("[Continuity] a queue listener threw", error);
    }
  }
}

api.addEventListener("status", (event) => {
  const left = event.detail?.exec_info?.queue_remaining;
  if (typeof left !== "number") return;
  state.remaining = left;
  // The queue emptying is the one report that settles `running` on its own:
  // `execution_success` does not fire for an interrupted prompt, and neither
  // does anything else that would clear this.
  if (left === 0) state.running = false;
  announce();
});

for (const [name, running] of [["execution_start", true], ["execution_success", false],
                               ["execution_error", false], ["execution_interrupted", false]]) {
  api.addEventListener(name, () => { state.running = running; announce(); });
}

/** Whether anything at all is on the queue — the question every gated surface
 *  asks, and the same one `jobs.busy()` answers on the server. */
export function busy() {
  return state.remaining > 0 || state.running;
}

/** Current state without subscribing. */
export function queueState() {
  return { ...state };
}

/**
 * Call `listener({remaining, running})` on every change, and once immediately so
 * a surface that mounts mid-render paints correctly rather than as idle.
 *
 * -> an unsubscribe. Every caller is a panel or a node body that gets torn down,
 * and a listener that outlived its DOM is the leak `stage.destroy` exists for.
 */
export function watch(listener) {
  listeners.add(listener);
  listener({ ...state });
  return () => listeners.delete(listener);
}

// ---- running one of our jobs ------------------------------------------------

/**
 * Post a job and resolve with its result once the queue has run it.
 *
 * The route validates and enqueues, answering `{prompt_id}` at once; the work
 * itself lands on `executed` under our own `continuity` key — see
 * `creator/jobs.py`. Which is why this is a helper rather than three copies:
 * the waiting is the same wait whatever was pressed.
 *
 * `client_id` goes in the body because `executed` is addressed to the tab that
 * queued the job, exactly as it is for a render.
 *
 * A reply with `{result}` in it needed no waiting at all — a plate with
 * nothing cut out — and this hands that straight back.
 *
 * A refine or a chat turn on the remote backend is neither: no GPU here and
 * nothing to queue behind, but too long to answer inside the request, which
 * the frontend aborts after 60 seconds (issue #120). Its reply names an
 * `answer_id`, and the result follows on `mmc_answer` under that id
 * (`jobs.answer_later`). The same wait, minus `onQueued`: there is no queue
 * entry to take off.
 *
 * `onQueued(promptId)` fires once the reply names the queue entry, for a
 * caller that may want to take it off the queue again — a picker closed while
 * its sheet was still waiting behind a render.
 * `onTicket({kind, id})` also names off-queue answers without implying that
 * those remote providers can be interrupted. An AbortSignal removes only the
 * named local prompt, or stops this tab's remote waiter. It never interrupts
 * an unrelated render. The submission itself stays observed after abort so a
 * receipt delivered late can still be removed by its exact prompt id.
 */
export async function run(route, body, { signal, onProgress, onQueued, onTicket } = {}) {
  const cancelled = (ticket = null, receiptPending = false) => {
    const error = new Error(t("cancelled"));
    error.name = "AbortError";
    error.cancelled = true;
    if (ticket) error.ticket = ticket;
    // An off-queue provider cannot be interrupted here. Before a receipt we
    // likewise know only that this tab stopped waiting; the request below
    // stays observed so a late local receipt can still be removed by id.
    if (!ticket || ticket.kind === "remote") error.waitStopped = true;
    if (receiptPending) error.cancelPending = true;
    return error;
  };
  if (signal?.aborted) throw cancelled();

  // Arm before submitting: a very short job can finish before its POST reply.
  const pending = collect(onProgress);
  // Until the reply names the id, the collector may already have an error.
  // Attach a handler now instead of leaving that rejection unobserved while
  // an outstanding POST is still on its way back.
  pending.promise.catch(() => {});
  let ticket = null, aborted = false, finished = false, cancellation = null;
  let rejectAbort;
  const interrupted = new Promise((_, reject) => { rejectAbort = reject; });
  const cancelLocal = () => {
    if (!cancellation) {
      cancellation = cancelPrompt(ticket.id).catch((cause) => {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        error.cancelFailed = true;
        error.ticket = ticket;
        throw error;
      });
    }
    return cancellation;
  };
  const abort = () => {
    if (finished || aborted || pending.finished) return;
    aborted = true;
    pending.abandon();
    if (ticket?.kind === "local") {
      cancelLocal().then(() => rejectAbort(cancelled(ticket)), rejectAbort);
    } else {
      rejectAbort(cancelled(ticket, !ticket));
    }
  };
  signal?.addEventListener("abort", abort, { once: true });
  // AbortSignal can have changed between the initial check and registration.
  if (signal?.aborted) abort();

  const submitted = (async () => {
    try {
      // Deliberately do not abort this POST: cancellation could race the
      // server accepting a local job, and losing its receipt would orphan it.
      const response = await api.fetchApi(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, client_id: api.clientId }),
      });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(answer.error || t("that job could not be started ({status})",
                                          { status: response.status }));
      }
      if (answer.result !== undefined) {
        pending.abandon();
        if (aborted) throw cancelled();
        return answer.result;
      }
      if (answer.answer_id) ticket = { kind: "remote", id: answer.answer_id };
      else if (answer.prompt_id) ticket = { kind: "local", id: answer.prompt_id };
      if (ticket) onTicket?.({ ...ticket });
      if (aborted) {
        if (ticket?.kind === "local") await cancelLocal();
        throw cancelled(ticket);
      }
      if (!ticket) throw new Error(t("the server queued nothing"));
      pending.expect(ticket.id, ticket.kind === "remote" ? answer.answer_token : null);
      if (ticket.kind === "local") onQueued?.(ticket.id);
      return await pending.promise;
    } catch (error) {
      pending.abandon();
      throw error;
    }
  })();
  try {
    return await Promise.race([submitted, interrupted]);
  } finally {
    finished = true;
    signal?.removeEventListener("abort", abort);
  }
}

/**
 * Wait for one queued job to finish. -> whatever its node put on the wire.
 *
 * Three ways out, because a queue has three: the job ran and said what it made;
 * the job raised, and the message is the one the person pressing needs to read;
 * or somebody pressed Cancel, which is now something that can happen to these
 * and did not used to be.
 *
 * Every listener comes off through `done`, whichever of the three fires. This
 * resolves once and is called once per press, so one left on would be a handler
 * per press for the life of the tab.
 */
function collect(onProgress) {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  const off = [];
  let finished = false, remote = null;
  let recoveryTimer = null, cancelLookup = null, recovering = false, retryNow = false;
  let retryDelay = 2000;
  const stop = () => {
    if (finished) return false;
    finished = true;
    for (const remove of off.splice(0)) remove();
    held.length = 0;
    return true;
  };
  const done = (finish) => (...args) => {
    if (!stop()) return;
    finish(...args);
  };
  const settle = done(resolve);
  const fail = done(reject);

  // Until the reply names the prompt, every event is somebody's and is kept;
  // `expect` replays the kept ones against the id and drops the rest. Each
  // handler is wrapped the same way, so the ordering rule lives in one place.
  let promptId = null;
  const held = [];
  const on = (name, handler) => {
    const gated = (event) => {
      if (finished) return;
      if (promptId === null) { held.push([name, event]); return; }
      if (event.detail?.prompt_id !== promptId) return;
      handler(event);
    };
    api.addEventListener(name, gated);
    off.push(() => api.removeEventListener(name, gated));
    return gated;
  };
  const handlers = {};
  const acknowledge = () => {
    if (!remote) return;
    // A receipt clears only this completed answer. It never cancels or repeats
    // the remote work, and a failed receipt may safely expire on the server.
    try {
      Promise.resolve(api.fetchApi("/continuity/answers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer_id: remote.id, answer_token: remote.token, ack: true }),
      })).catch(() => {});
    } catch (_) { /* best effort */ }
  };
  const remoteAnswer = (detail) => {
    if (finished || detail?.prompt_id !== promptId) return;
    if (detail.error !== undefined) {
      const error = new Error(detail.error || t("the job failed"));
      if (detail.cancelled === true) error.cancelled = true;
      fail(error);
      acknowledge();
    } else if (detail.result !== undefined) {
      settle(detail.result);
      acknowledge();
    } else {
      fail(new Error(t("the job finished without an answer")));
    }
  };
  const scheduleRecovery = (delay) => {
    clearTimeout(recoveryTimer);
    if (!finished) recoveryTimer = setTimeout(recover, delay);
  };
  const recover = async () => {
    if (finished || !remote || recovering) return;
    recovering = true;
    const controller = new AbortController();
    let deadline = null;
    // Bound the wait even if a host's fetch wrapper replaces our signal. This
    // is only a lookup: a timeout never posts the original work again.
    const interrupted = new Promise((_, rejectLookup) => {
      cancelLookup = () => {
        controller.abort();
        rejectLookup(new Error("remote answer lookup interrupted"));
      };
      deadline = setTimeout(cancelLookup, 10000);
    });
    try {
      const lookup = (async () => {
        const response = await api.fetchApi("/continuity/answers", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answer_id: remote.id, answer_token: remote.token }),
          signal: controller.signal,
        });
        return { response, answer: await response.json().catch(() => ({})) };
      })();
      const { response, answer } = await Promise.race([lookup, interrupted]);
      if (finished) return;
      if ([400, 401, 403, 404, 410].includes(response.status)) {
        // Expired/missing answers and rejected tickets cannot be repaired by
        // waiting. Reuse the caller's existing error path so it can retry.
        fail(new Error(t("the job finished without an answer")));
      } else if (!response.ok) {
        retryDelay = Math.min(10000, retryDelay * 2);
      } else if (answer.status === "complete") {
        remoteAnswer(answer);
      } else {
        retryDelay = 2000;
      }
    } catch (_) {
      // The websocket and this request can both be down briefly. Keep the
      // same ticket and retry the lookup rather than starting a second call.
      retryDelay = Math.min(10000, retryDelay * 2);
    } finally {
      clearTimeout(deadline);
      cancelLookup = null;
      recovering = false;
      if (!finished) scheduleRecovery(retryNow ? 0 : retryDelay);
      retryNow = false;
    }
  };
  const expect = (id, token = null) => {
    promptId = id;
    if (typeof token === "string" && token) remote = { id, token };
    for (const [name, event] of held.splice(0)) handlers[name]?.(event);
    if (remote && !finished) {
      const reconnect = () => {
        if (finished) return;
        clearTimeout(recoveryTimer);
        if (recovering) { retryNow = true; cancelLookup?.(); }
        else recover();
      };
      api.addEventListener("reconnected", reconnect);
      off.push(() => api.removeEventListener("reconnected", reconnect));
      off.push(() => { clearTimeout(recoveryTimer); cancelLookup?.(); });
      scheduleRecovery(2000);
    }
  };
  const abandon = stop;

    // The bar this job's node ticks — `jobs.progress()` on the server — arrives
    // on ComfyUI's own channel now, where it used to come back on a channel per
    // bench under a token they invented. The prompt holds one node, so the
    // busiest entry in it is ours; taking the max rather than the sole entry
    // keeps this honest if a job ever expands into more than one.
    if (onProgress) {
      handlers.progress_state = on("progress_state", ({ detail }) => {
        let best = null;
        for (const entry of Object.values(detail.nodes ?? {})) {
          if (!best || (entry.max ?? 0) > (best.max ?? 0)) best = entry;
        }
        // The fraction first, since that is what a bar wants; the raw pair
        // after it, because a refine counts tokens and "412/1024" says more
        // than "40%" about a thing that may stop early.
        if (best?.max) {
          onProgress(Math.max(0, Math.min(1, (best.value ?? 0) / best.max)),
                     best.value ?? 0, best.max);
        }
      });
    }

    handlers.executed = on("executed", ({ detail }) => {
      const result = detail.output?.continuity?.[0];
      // An `executed` for our prompt with nothing of ours in it is a node that
      // ran and returned a shape this does not know — a version skew worth
      // saying out loud rather than resolving with undefined.
      if (result === undefined) fail(new Error(t("the job finished without an answer")));
      else settle(result);
    });

    handlers.execution_error = on("execution_error", ({ detail }) => {
      fail(new Error(detail.exception_message || t("the job failed")));
    });

    // An answer that never went on the queue — see `run` — under the same id
    // key, so it is gated and replayed exactly as `executed` is.
    handlers.mmc_answer = on("mmc_answer", ({ detail }) => remoteAnswer(detail));

    handlers.execution_interrupted = on("execution_interrupted", ({ detail }) => {
      const cancelled = new Error(t("cancelled"));
      cancelled.cancelled = true;
      fail(cancelled);
    });

  return { promise, expect, abandon, get finished() { return finished; } };
}

// ---- following a whole graph ------------------------------------------------

/**
 * Follow a prompt of many nodes — the image-to-3D build — rather than one job.
 *
 * `run` above waits for one `executed` and resolves with it, which is the whole
 * of a `ContinuityJob`. A graph of core's nodes says much more on the wire, and
 * all of it is worth hearing: every node's state and step count on
 * `progress_state`, each reporting node's output on `executed`, and one of
 * success, error or interruption at the end. So this hands every one of those
 * to the caller as it arrives, and resolves when the prompt is over.
 *
 * The same ordering rule as `collect`: armed before the POST goes out, with
 * whatever arrives before the reply names the prompt held and replayed against
 * it. A graph whose every node is cached can finish inside the round trip.
 *
 * `handlers` can observe progress, tagged preview frames and output receipts; the promise
 * resolves on success, and rejects with the node's own message on an error or
 * with `cancelled` set on an interruption.
 *
 * -> `{expect(promptId), abandon(), promise}`.
 */
export function follow(handlers = {}) {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  const off = [];
  let promptId = null;
  const held = [];
  const previews = new Map(), scopes = new Map();
  const heldTerminals = new Set();
  const stop = () => { for (const remove of off.splice(0)) remove(); };
  const table = {
    execution_start: ({ detail }, receivedAt) => handlers.started?.(detail.timestamp, receivedAt),
    progress_state: ({ detail }) => handlers.progress?.(detail.nodes ?? {}),
    executed: ({ detail }) => handlers.executed?.(String(detail.node ?? detail.display_node ?? ""),
                                                 detail.output ?? {}),
    execution_success: ({ detail }, receivedAt) => { stop(); handlers.finished?.(detail.timestamp, receivedAt); resolve(); },
    execution_error: ({ detail }) => {
      stop();
      const error = new Error(detail.exception_message || t("the job failed"));
      error.node = detail.node_id ?? null;
      reject(error);
    },
    execution_interrupted: () => {
      stop();
      const cancelled = new Error(t("cancelled"));
      cancelled.cancelled = true;
      reject(cancelled);
    },
  };
  if (handlers.timing) {
    for (const name of ["mmc_model_loading", "mmc_sampling_progress", "mmc_finishing_progress"]) {
      table[name] = ({ detail }, receivedAt) => handlers.timing(name, detail, receivedAt);
    }
  }
  for (const [name, handler] of Object.entries(table)) {
    const gated = (event) => {
      const receivedAt = Date.now();
      if (promptId === null) {
        held.push([name, event, receivedAt]);
        if (FOLLOW_TERMINAL_EVENTS.has(name)) heldTerminals.add(event.detail?.prompt_id);
        return;
      }
      if (event.detail?.prompt_id !== promptId) return;
      handler(event, receivedAt);
    };
    api.addEventListener(name, gated);
    off.push(() => api.removeEventListener(name, gated));
  }
  if (handlers.preview) {
    function taggedPreview({ type, detail }) {
      let source = detail?.prompt_id ?? detail?.promptId;
      if (isHunterRaylightPreview(detail)) {
        // KJ retains this display id from the graph that made the wrapper,
        // including in its asynchronous encoder. Never attach an unscoped
        // KJ frame to whichever prompt happens to be running now.
        if (type !== "kj_preview_override" || handlers.hunterPreviewOwner == null) return;
        const boundary = detail.node_id.lastIndexOf(":");
        const owner = detail.node_id.slice(HUNTER_RAYLIGHT_PREVIEW_PREFIX.length, boundary);
        if (owner !== handlers.hunterPreviewOwner) return;
        const scopedPrompt = detail.node_id.slice(boundary + 1);
        if (!scopedPrompt || heldTerminals.has(scopedPrompt) || [detail.prompt_id, detail.promptId]
          .some(value => value != null && String(value) !== scopedPrompt)) return;
        source = scopedPrompt;
      }
      if (source == null || (!detail.image && !(detail.blob instanceof Blob) && !Number.isFinite(detail.total))) return;
      const id = String(source);
      if (promptId === id) handlers.preview(detail);
      else if (promptId === null) {
        // The API can return after sampling begins. Retain at most one picture
        // per recent prompt, never an unbounded history of websocket blobs.
        const old = previews.get(id);
        if (old && (old.image || old.blob) && !detail.image && !detail.blob) return;
        previews.delete(id);
        previews.set(id, detail);
        if (previews.size > 4) previews.delete(previews.keys().next().value);
      }
    }
    for (const name of ["mmc_preview", "kj_preview_override", "b_preview_with_metadata"]) {
      api.addEventListener(name, taggedPreview);
      off.push(() => api.removeEventListener(name, taggedPreview));
    }
  }
  if (handlers.scope) {
    const receive = ({ detail }) => {
      if (detail?.prompt_id == null) return;
      const id = String(detail.prompt_id);
      if (promptId === id) handlers.scope(detail);
      else if (promptId === null) {
        // Several already completed spans may all be reused before queuePrompt returns.
        const spans = scopes.get(id) ?? new Map();
        const key = detail.span ?? 0;
        spans.delete(key); spans.set(key, detail);
        scopes.delete(id); scopes.set(id, spans);
        if (scopes.size > 4) scopes.delete(scopes.keys().next().value);
      }
    };
    api.addEventListener("mmc_joint_scope", receive);
    off.push(() => api.removeEventListener("mmc_joint_scope", receive));
  }
  function flushAuxiliary() {
    for (const detail of scopes.get(promptId)?.values() ?? []) handlers.scope(detail);
    if (previews.has(promptId)) handlers.preview(previews.get(promptId));
    scopes.clear(); previews.clear();
  }
  return {
    promise,
    expect(id) {
      promptId = id;
      heldTerminals.clear();
      for (const [name, event, receivedAt] of held.splice(0)) {
        // A frame can precede the POST reply and the final execution event.
        // Flush it before the terminal event closes this listener.
        if (event.detail?.prompt_id === promptId && FOLLOW_TERMINAL_EVENTS.has(name)) flushAuxiliary();
        if (event.detail?.prompt_id === promptId) table[name](event, receivedAt);
      }
      flushAuxiliary();
    },
    abandon() { stop(); held.length = 0; heldTerminals.clear(); scopes.clear(); previews.clear(); },
  };
}

/** Stop one prompt: off the queue if it is still waiting, interrupted if it is
 *  the one running. Targeted by id, so a render that happens to be on the
 *  sampler instead is left alone. */
export async function stopPrompt(promptId) {
  await dropQueued(promptId);
  await api.fetchApi("/interrupt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt_id: String(promptId) }),
  }).catch(() => {});
}
