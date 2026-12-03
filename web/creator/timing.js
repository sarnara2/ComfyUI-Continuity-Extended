// Execution timing belongs to a prompt, not whichever result is on screen.
// Server start/end timestamps share a clock; never subtract a browser timestamp
// from one of them. Local elapsed time is only a fallback when both events were
// actually observed. In particular, recovering history must not time the outage.
const stamp = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
const span = (start, end) => start !== null && end !== null && end >= start ? end - start : null;
const TERMINAL = new Set(["execution_success", "execution_error", "execution_interrupted"]);

export class ExecutionTiming {
  constructor() { this.runs = new Map(); this.batch = null; }

  queued(promptId, now = Date.now()) {
    const run = this.get(promptId);
    if (!run || run.batch) return;
    run.queuedAt = now;
    if (!this.batch || this.batch.end !== null) {
      this.batch = { start: now, end: null, runs: new Set() };
    }
    run.batch = this.batch;
    this.batch.runs.add(run);
    this.finishBatch(run.batch, now);
  }

  finishBatch(batch, now = Date.now()) {
    if (!batch) return;
    if (batch.end === null && [...batch.runs].every((run) => run.terminal)) {
      const ends = [...batch.runs].map((run) => run.localEnd);
      batch.unknownEnd = ends.some((end) => end === null);
      batch.end = batch.unknownEnd ? now : Math.max(batch.start, ...ends);
    }
    for (const run of batch.runs) this.refresh(run, now);
  }

  queuedRuns() {
    return this.batch?.end === null ? [...this.batch.runs].filter((run) => !run.terminal) : [];
  }

  removed(promptId, now = Date.now()) {
    const run = this.runs.get(String(promptId));
    if (!run?.batch || run.terminal) return;
    run.terminal = "queue_removed";
    run.localEnd = now;
    this.finishBatch(run.batch, now);
  }

  get(promptId) {
    if (promptId === null || promptId === undefined || promptId === "") return null;
    const id = String(promptId);
    let run = this.runs.get(id);
    if (!run) {
      run = { promptId: id, start: null, end: null, localStart: null, localEnd: null,
              requestedAt: null, queuedAt: null, savedAt: null, localSave: null,
              terminal: null, history: false, results: new Set() };
      this.runs.set(id, run);
      // Finished objects keep their numbers themselves. Unrelated queues need
      // not accumulate in every stage for the lifetime of the browser tab.
      if (this.runs.size > 64) {
        for (const [key, old] of this.runs) {
          if (key !== id && old.terminal && (old.history || !old.results.size)) this.runs.delete(key);
          if (this.runs.size <= 64) break;
        }
      }
    }
    return run;
  }

  start(promptId, timestamp, now = Date.now()) {
    const run = this.get(promptId);
    if (!run || run.terminal) return;
    run.start ??= stamp(timestamp);
    run.localStart ??= now;
  }

  stop(promptId, type, timestamp, now = Date.now()) {
    const run = this.get(promptId);
    if (!run || !TERMINAL.has(type)) return;
    run.terminal ??= type;
    run.end ??= stamp(timestamp);
    run.localEnd ??= now;
    this.refresh(run, now);
    this.finishBatch(run.batch, now);
  }

  fromHistory(promptId, entry) {
    const run = this.get(promptId);
    if (!run) return;
    run.history = true;
    for (const [type, data] of entry?.status?.messages ?? []) {
      if (type === "execution_start") run.start = stamp(data?.timestamp) ?? run.start;
      if (TERMINAL.has(type)) {
        run.terminal = type;
        run.end = stamp(data?.timestamp) ?? run.end;
      }
    }
    // Older servers kept a final status but not timestamped messages. It says
    // the clock stopped, not when: no recovery-time local endpoint is invented.
    run.terminal ??= entry?.status?.status_str === "success" ? "execution_success"
      : entry?.status?.status_str === "error" ? "execution_error" : "history";
    const anchor = run.localStart !== null ? run : [...(run.batch?.runs ?? [])]
      .find((item) => item.localStart !== null && item.start !== null);
    // Project only a server duration from an observed local start. An end read
    // after reconnect must not include the time the browser was disconnected.
    if (anchor?.start !== null && anchor?.start !== undefined && run.end !== null) {
      run.localEnd ??= anchor.localStart + (run.end - anchor.start);
    }
    this.refresh(run);
    this.finishBatch(run.batch);
  }

  requested(promptId, at) {
    const when = stamp(at), run = this.get(promptId);
    if (!run || when === null || run.requestedAt !== null) return;
    run.requestedAt = when;
    this.refresh(run);
  }

  saved(promptId, { serverAt, receivedAt } = {}) {
    const run = this.get(promptId);
    if (!run) return;
    run.savedAt ??= stamp(serverAt);
    run.localSave ??= stamp(receivedAt);
    this.refresh(run);
  }

  overall(run, now) {
    const start = run.requestedAt ?? run.queuedAt ?? run.localStart;
    const saved = run.savedAt !== null || run.localSave !== null;
    if (!saved && !run.terminal) return { elapsedMs: span(start, stamp(now)), active: true };
    const server = span(run.start, saved ? run.savedAt : run.end);
    const local = span(start, saved ? run.localSave : run.localEnd);
    const wait = span(start, run.localStart);
    // Combine intervals within each clock domain. A live save receipt caps
    // the projection when delivery of execution_start was delayed.
    const measured = server === null ? local : server + (wait ?? 0);
    return { elapsedMs: measured === null || local === null ? measured : Math.min(measured, local),
      active: false };
  }

  read(run, now = Date.now()) {
    if (!run) return { totalMs: null, totalPending: false };
    const overallTiming = this.overall(run, now);
    if (run.batch) return {
      totalMs: run.batch.unknownEnd ? null : span(run.batch.start, run.batch.end ?? now),
      totalPending: run.batch.end === null, overallTiming,
    };
    const totalMs = run.terminal
      ? (span(run.start, run.end) ?? span(run.localStart, run.localEnd))
      : span(run.localStart, now);
    return { totalMs, totalPending: !run.terminal, overallTiming };
  }

  attach(promptId, result) {
    const run = this.get(promptId);
    if (run) run.results.add(result);
    Object.assign(result, this.read(run));
  }

  refresh(run, now = Date.now()) {
    const timing = this.read(run, now);
    for (const result of run.results) Object.assign(result, timing);
  }

  refreshAll(now = Date.now()) {
    for (const run of this.runs.values()) this.refresh(run, now);
  }

  pendingResults() {
    return [...this.runs.values()].filter((run) => !run.terminal && run.results.size);
  }
}

/** Measured loader-node facts, never inferred from the render or queue clock.
 * A cached save node can return an older prompt's UI payload; reject that stamp
 * rather than showing its previous cold-load cost on the new render. */
export class ModelLoadingTiming {
  constructor() {
    this.runs = new Map();
  }

  accept(payload, promptId, nodeId) {
    if (!payload || promptId == null || nodeId == null
        || String(payload.prompt_id) !== String(promptId)
        || String(payload.node) !== String(nodeId)
        || payload.scope !== "model_loader_nodes") return false;
    const statuses = ["pending", "loading", "complete", "reused", "partial", "unknown"];
    if (!statuses.includes(payload.status)) return false;
    const count = (value) => Number.isInteger(value) && value >= 0 ? value : 0;
    const status = payload.status;
    const elapsed = stamp(payload.elapsed_ms);
    const total = count(payload.total), observed = count(payload.observed), cached = count(payload.cached);
    // Zero has one precise meaning here: the server proved every registered
    // loader was cached. A missing observation is not a zero-cost load.
    const elapsedMs = status === "reused" && total > 0 && cached === total ? 0
      : elapsed !== null && elapsed > 0 && observed > 0 ? elapsed : null;
    const snapshot = {
      node: String(nodeId), prompt_id: String(promptId), scope: "model_loader_nodes",
      status, elapsed_ms: elapsedMs, total, observed, cached,
      completed: count(payload.completed), unknown: count(payload.unknown),
      sequence: Number.isInteger(payload.sequence) && payload.sequence >= 0 ? payload.sequence : null,
    };
    const key = String(promptId);
    const prior = this.runs.get(key);
    // An evicted/unknown server run supplies no new evidence. Keep the facts
    // already observed for this exact prompt instead of erasing an old result.
    if (prior && snapshot.sequence === null && snapshot.status === "unknown"
        && snapshot.total === 0 && snapshot.observed === 0) return false;
    if (prior?.sequence != null && snapshot.sequence != null && snapshot.sequence <= prior.sequence) return false;
    const finished = (value) => value && !["pending", "loading"].includes(value.status);
    // A delayed GET cannot turn a completed result back into a pending loader.
    if ((prior?.sequence == null || snapshot.sequence == null)
        && finished(prior) && !finished(snapshot) && snapshot.total <= prior.total) return false;
    this.runs.delete(key);
    this.runs.set(key, snapshot);
    while (this.runs.size > 64) this.runs.delete(this.runs.keys().next().value);
    return true;
  }

  read(promptId) {
    return promptId == null ? null : this.runs.get(String(promptId)) ?? null;
  }

  attach(promptId, result) {
    result.modelLoading = this.read(promptId);
  }

  settle(promptId) {
    const prior = this.read(promptId);
    if (!prior || !["pending", "loading"].includes(prior.status)) return;
    this.runs.set(String(promptId), { ...prior, status: prior.observed > 0 ? "partial" : "unknown" });
  }
}

/** Preparation and rendering share one boundary per prompt. Project the
 * server's elapsed time from execution_start onto its local receipt time. */
export class StartupTiming {
  constructor() { this.runs = new Map(); }

  get(promptId) {
    if (promptId == null || promptId === "") return null;
    const id = String(promptId);
    if (!this.runs.has(id)) this.runs.set(id, { requestedAt: null, serverStart: null,
      localStart: null, firstReceivedAt: null,
      firstStep: { status: "pending", at_ms: null }, boundaryAt: null,
      renderClock: null, terminal: false });
    while (this.runs.size > 64) this.runs.delete(this.runs.keys().next().value);
    return this.runs.get(id);
  }

  queued(promptId, requestedAt) {
    const run = this.get(promptId), at = stamp(requestedAt);
    if (!run || at === null) return;
    run.requestedAt ??= at;
    this.freeze(run);
  }

  start(promptId, serverAt, receivedAt) {
    const run = this.get(promptId), server = stamp(serverAt), local = stamp(receivedAt);
    if (!run || server === null || local === null) return;
    if (run.serverStart === null) { run.serverStart = server; run.localStart = local; }
    this.freeze(run);
  }

  accept(payload, promptId, nodeId, receivedAt = Date.now()) {
    if (!payload || promptId == null || String(payload.prompt_id) !== String(promptId)
        || nodeId == null || String(payload.node) !== String(nodeId)) return false;
    const run = this.get(promptId);
    const changed = this.acceptRenderClock(run, payload, receivedAt);
    const exact = payload.first_sample_start;
    const first = exact ?? payload.first_step;
    if (run.firstStep.status !== "pending" || !first
        || !["observed", "missed"].includes(first.status)) return changed;
    const at = stamp(first.at_ms);
    if (first.status === "observed" && (at === null || at < 0)) return changed;
    const status = !exact && first.status === "observed" ? "approximate" : first.status;
    run.firstStep = { status, at_ms: status === "missed" ? null : at };
    if (first.status === "observed") run.firstReceivedAt = stamp(receivedAt);
    this.freeze(run);
    return true;
  }

  freeze(run) {
    if (run.boundaryAt !== null) return;
    const executing = span(run.serverStart, run.firstStep.at_ms);
    if (executing === null || run.localStart === null) return;
    const projected = run.localStart + executing;
    // Receiving the first-step record is a local upper bound on its start.
    run.boundaryAt = Math.min(projected, run.firstReceivedAt ?? projected);
  }

  settle(promptId) {
    const run = this.get(promptId);
    if (run) run.terminal = true;
  }

  read(promptId, now = Date.now()) {
    const run = promptId == null ? null : this.runs.get(String(promptId));
    if (!run) return { elapsedMs: null, status: "unknown" };
    if (run.boundaryAt !== null) {
      return { elapsedMs: span(run.requestedAt, run.boundaryAt), status: run.firstStep.status };
    }
    if (run.firstStep.status === "missed") return { elapsedMs: null, status: "missed" };
    if (run.firstStep.status !== "pending" || run.terminal) return { elapsedMs: null, status: "unknown" };
    return { elapsedMs: span(run.requestedAt, stamp(now)), status: "pending" };
  }

  acceptRenderClock(run, payload, receivedAt) {
    const elapsedMs = stamp(payload.rendering?.elapsed_ms);
    const active = payload.rendering?.active;
    const sequence = payload.sequence, snapshotAt = stamp(payload.snapshot_at_ms);
    if (elapsedMs === null || elapsedMs < 0 || typeof active !== "boolean"
        || !Number.isInteger(sequence) || sequence < 0 || snapshotAt === null
        || stamp(receivedAt) === null) return false;
    const prior = run.renderClock;
    if (prior && (sequence < prior.sequence || snapshotAt < prior.snapshotAt
        || (sequence === prior.sequence && snapshotAt === prior.snapshotAt))) return false;
    run.renderClock = { elapsedMs, active, sequence, snapshotAt, receivedAt,
      exactSteps: payload.rendering_scope === "sampling_steps", partial: payload.rendering_partial === true };
    return true;
  }

  renderingState(promptId) {
    const run = promptId == null ? null : this.runs.get(String(promptId));
    return { active: !!run && !run.terminal && (run.renderClock?.active ?? (run.boundaryAt !== null)),
      exactSteps: run?.renderClock?.exactSteps === true, partial: run?.renderClock?.partial === true };
  }

  rendering(promptId, now = Date.now(), { live = true, finishing = false } = {}) {
    const run = promptId == null ? null : this.runs.get(String(promptId));
    const clock = run?.renderClock;
    if (clock && !clock.active) return clock.elapsedMs;
    if (!live || finishing) return null;
    if (clock) return clock.elapsedMs + Math.max(0, (stamp(now) ?? clock.receivedAt) - clock.receivedAt);
    // Older servers supply only the first-step timestamp. Once processing
    // starts, its receipt alone cannot recover the separate render duration.
    return span(run?.boundaryAt ?? null, stamp(now));
  }

  attach(promptId, result) {
    result.startupTiming = this.read(promptId);
    const measured = this.rendering(promptId, Date.now(), { live: false });
    if (measured !== null) {
      result.tookMs = measured;
      result.renderingPartial = this.renderingState(promptId).partial;
    }
  }
}

/** Only verified sampler observations from the server's native progress
 * handler can supply an average. Preview arrival times and arbitrary long
 * encoder/decoder progress bars are deliberately not accepted here. */
export class SamplingStepTiming {
  constructor() {
    this.runs = new Map();
  }

  accept(payload, promptId, nodeId, receivedAt = Date.now()) {
    if (!payload || promptId == null || nodeId == null
        || String(payload.prompt_id) !== String(promptId)
        || String(payload.node) !== String(nodeId)
        || !payload.sampler_node_id || !payload.class_type
        || !["sampling", "complete", "reused", "unknown"].includes(payload.status)) return false;
    const integer = (value) => Number.isInteger(value) && value >= 0;
    if (!integer(payload.step) || !integer(payload.total) || payload.step > payload.total) return false;
    const at = stamp(payload.observed_at_ms);
    if (at === null || at < 0) return false;
    const key = String(promptId), prior = this.runs.get(key);
    const sequence = integer(payload.sequence) ? payload.sequence : null;
    if (prior?.sequence != null && sequence != null && sequence <= prior.sequence) return false;
    if (prior && at < prior.observed_at_ms) return false;
    const sampler = String(payload.sampler_node_id);
    const pass = integer(payload.pass_index) ? payload.pass_index : null;
    if (prior && sampler === prior.sampler_node_id && payload.total === prior.total
        && pass === prior.pass && at === prior.observed_at_ms
        && payload.step < prior.step) return false;
    const intervals = integer(payload.interval_count) ? payload.interval_count : 0;
    const intervalMs = stamp(payload.interval_total_ms);
    const averageMs = stamp(payload.average_ms);
    const measurable = ["sampling", "complete"].includes(payload.status)
      && intervals > 0 && intervalMs !== null && intervalMs > 0
      && averageMs !== null && averageMs > 0;
    const snapshot = {
      node: String(nodeId), prompt_id: key, sampler_node_id: sampler,
      class_type: String(payload.class_type), step: payload.step, total: payload.total,
      status: payload.status, observed_at_ms: at, pass, sequence,
      segment: Number.isInteger(payload.segment) && payload.segment > 0 ? payload.segment : null,
      average_ms: measurable ? averageMs : null,
      interval_count: measurable ? intervals : 0,
      interval_total_ms: measurable ? intervalMs : 0,
      fast_intervals: integer(payload.fast_intervals) ? payload.fast_intervals : 0,
      partial: payload.partial === true,
      snapshot_at_ms: stamp(payload.snapshot_at_ms), receivedAt: stamp(receivedAt),
    };
    this.runs.delete(key); this.runs.set(key, snapshot);
    while (this.runs.size > 64) this.runs.delete(this.runs.keys().next().value);
    return true;
  }

  read(promptId) {
    return promptId == null ? null : this.runs.get(String(promptId)) ?? null;
  }

  resetView(promptId) {
    const prior = this.read(promptId);
    if (!prior) return;
    this.runs.set(String(promptId), { ...prior, status: "unknown", step: 0, total: 0,
      average_ms: null, interval_count: 0, interval_total_ms: 0, fast_intervals: 0, partial: false });
  }

  attach(promptId, result) {
    result.stepTiming = this.read(promptId);
  }
}

/** Remaining work in the current sampling pass only. Server monotonic time
 * supplies the age at receipt; only a local/local delta advances it afterwards. */
export function samplingEstimate(snapshot, now = Date.now()) {
  if (snapshot?.status === "complete" || (snapshot?.status === "sampling"
      && snapshot.total > 0 && snapshot.step === snapshot.total)) return { status: "complete", remainingMs: 0 };
  if (snapshot?.status !== "sampling" || !Number.isFinite(snapshot.average_ms) || snapshot.average_ms <= 0
      || !(snapshot.total > snapshot.step) || !Number.isFinite(snapshot.receivedAt)
      || !Number.isFinite(snapshot.snapshot_at_ms) || !Number.isFinite(snapshot.observed_at_ms)
      || snapshot.snapshot_at_ms < snapshot.observed_at_ms) return { status: "unknown", remainingMs: null };
  const atReceipt = snapshot.snapshot_at_ms - snapshot.observed_at_ms;
  const sinceReceipt = Math.max(0, now - snapshot.receivedAt);
  const left = snapshot.average_ms * (snapshot.total - snapshot.step) - atReceipt - sinceReceipt;
  return left > 0 ? { status: "estimating", remainingMs: left } : { status: "exceeded", remainingMs: null };
}

/** Observed output-node work only. The backend unions concurrent decode/save
 * intervals; local time advances that union only while at least one is active.
 * A new sampling cycle is an explicit reset, never an inferred idle gap. */
export class FinishingTiming {
  constructor() { this.runs = new Map(); }

  accept(payload, promptId, nodeId, receivedAt = Date.now()) {
    if (!payload || promptId == null || nodeId == null
        || String(payload.prompt_id) !== String(promptId) || String(payload.node) !== String(nodeId)
        || payload.scope !== "post_sampling_output_nodes"
        || !["running", "complete", "reused", "unknown"].includes(payload.status)
        || !Number.isInteger(payload.sequence) || payload.sequence < 0
        || !Number.isInteger(payload.cycle) || payload.cycle < 0) return false;
    const key = String(promptId), prior = this.runs.get(key);
    const snapshotAt = stamp(payload.snapshot_at_ms), receipt = stamp(receivedAt);
    if (snapshotAt === null || snapshotAt < 0 || receipt === null) return false;
    if (prior && (payload.sequence < prior.sequence || payload.cycle < prior.cycle)) return false;
    if (prior && payload.sequence === prior.sequence
        && (snapshotAt <= prior.snapshot_at_ms || payload.status !== prior.status
          || payload.phase !== prior.phase || payload.cycle !== prior.cycle)) return false;
    const elapsed = stamp(payload.elapsed_ms);
    const measured = elapsed !== null && elapsed >= 0 && payload.reset !== true;
    const phase = ["decode", "save"].includes(payload.phase) ? payload.phase : null;
    const active = payload.status === "running" && payload.active === true && phase !== null && measured;
    this.runs.delete(key);
    this.runs.set(key, {
      node: String(nodeId), prompt_id: key, sequence: payload.sequence, cycle: payload.cycle,
      processing_node_id: payload.processing_node_id == null ? null : String(payload.processing_node_id),
      class_type: typeof payload.class_type === "string" ? payload.class_type : null,
      status: payload.status, phase, active, reset: payload.reset === true,
      elapsed_ms: measured ? elapsed : null, snapshot_at_ms: snapshotAt, receivedAt: receipt,
      partial: payload.partial === true,
    });
    while (this.runs.size > 64) this.runs.delete(this.runs.keys().next().value);
    return true;
  }

  read(promptId, now = Date.now()) {
    const value = promptId == null ? null : this.runs.get(String(promptId));
    if (!value || value.reset || value.phase === null) return null;
    const delta = value.active ? Math.max(0, (stamp(now) ?? value.receivedAt) - value.receivedAt) : 0;
    return { ...value, elapsed_ms: value.elapsed_ms === null ? null : value.elapsed_ms + delta };
  }

  settle(promptId) {
    const value = promptId == null ? null : this.runs.get(String(promptId));
    if (!value?.active) return;
    // A terminal error is not a native finish observation. Freeze at the last
    // server snapshot, not at when a delayed failure happened to reach the UI.
    this.runs.set(String(promptId), { ...value, active: false, status: "unknown", partial: true });
  }

  sampling(payload, promptId, nodeId) {
    const key = promptId == null ? null : String(promptId), value = this.runs.get(key);
    if (!value || payload?.status !== "sampling" || String(payload.prompt_id) !== key
        || String(payload.node) !== String(nodeId) || !Number.isInteger(payload.sequence)
        || payload.sequence <= value.sequence) return;
    // Also clear the display if the explicit reset packet was lost but a
    // verified newer sampling report reached the UI.
    this.runs.set(key, { ...value, sequence: payload.sequence, reset: true,
      active: false, phase: null, elapsed_ms: null, status: "unknown" });
  }

  attach(promptId, result) { result.finishingTiming = this.read(promptId); }
}
