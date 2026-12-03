import { api } from "../../../scripts/api.js";
import { outputUrl } from "./api.js";
import { el, icon } from "./dom.js";
import { imageSheetText as t } from "./sheet-image-style.js";
import { elapsed } from "./stage.js";
import { isHunterRaylightPreview } from "./queue.js";

const PHASE_LABELS = {
  submitting: "Submitting sheet job…", queued: "Queued", running: "Generating…",
  finishing: "Finishing sheet…", completed: "Sheet complete",
  failed: "Sheet generation failed", cancelled: "Sheet job cancelled.",
  unavailable: "The previous sheet job is no longer in the queue.",
};
const TERMINAL = {
  execution_success: "finishing", execution_error: "failed", execution_interrupted: "cancelled",
  mmc_queue_removed: "cancelled",
};
const PREVIEW_EVENTS = ["mmc_preview", "kj_preview_override", "b_preview_with_metadata", "b_preview"];
const EVENTS = ["execution_start", "executing", "progress_state", ...PREVIEW_EVENTS, ...Object.keys(TERMINAL)];
const timestamp = value => Number.isFinite(value) && value >= 0 ? value : null;
export const sheetResolution = (file) => Number.isInteger(file?.width) && file.width > 0
  && Number.isInteger(file?.height) && file.height > 0 ? `${file.width} × ${file.height}` : "";
export const sheetDuration = (ms) => timestamp(ms) === null ? t("Not recorded") : elapsed(ms);
const MAX_CLOCK_AGE_MS = 30 * 24 * 60 * 60 * 1000;
function span(start, finish) {
  if (!Number.isFinite(start) || !Number.isFinite(finish)) return null;
  const duration = finish - start;
  return duration >= 0 && duration <= MAX_CLOCK_AGE_MS ? duration : null;
}

/** Sheet graphs execute directly on the queue, with no canvas host id. A frame
 * belongs to this panel only after its receipt identifies the exact prompt. */
export class SheetRunPreview {
  constructor({ isCurrent, openResults, onStart, requirePromptId = false, onClock }) {
    this.isCurrent = isCurrent;
    this.onStart = onStart;
    this.requirePromptId = requirePromptId;
    this.onClock = onClock;
    this.phase = "idle";
    this.promptId = null;
    this.wirePrompt = null;
    this.pending = new Map();
    this.result = null;
    this.resultMs = null;
    this.resultSize = this.canvasSize = "";
    this.localStart = this.localEnd = this.serverStart = this.serverEnd = null;
    this.stateLabel = el("span", { class: "mmc-sheet-render-state", role: "status" });
    this.stepsLabel = el("span", { class: "mmc-sheet-render-steps" });
    this.resolution = el("span", { class: "mmc-sheet-render-resolution" });
    this.clock = el("span", { class: "mmc-sheet-render-clock" });
    this.progress = el("progress", { class: "mmc-sheet-render-progress", "aria-label": t("Generating…") });
    this.picture = el("img", { alt: t("Sheet generation preview"), hidden: true, draggable: false,
      oncontextmenu: event => { if (this.frame) event.preventDefault(); },
    });
    this.picture.addEventListener("load", () => {
      if (this.phase !== "completed" || this.resultSize) return;
      const size = sheetResolution({ width: this.picture.naturalWidth, height: this.picture.naturalHeight });
      if (size) { this.resultSize = size; this.render(); }
    });
    this.placeholder = el("span", { class: "mmc-sheet-render-placeholder" });
    this.resultsButton = el("button", { class: "mmc-sheet-button mmc-sheet-render-results", type: "button",
      text: t("Open results"), onclick: openResults });
    this.root = el("section", { class: "mmc-sheet-settings-card mmc-sheet-plan mmc-sheet-render-preview" }, [
      el("div", { class: "mmc-sheet-render-head" }, [el("h3", { text: t("Sheet generation preview") }), this.stateLabel]),
      el("div", { class: "mmc-sheet-render-media" }, [this.picture, this.placeholder]),
      el("div", { class: "mmc-sheet-render-readout" }, [this.stepsLabel, this.resolution, this.clock, this.resultsButton]),
      this.progress,
    ]);
    this.listener = event => this.onEvent(event.type, event.detail);
    this.render();
  }

  arm() {
    this.dispose();
    this.promptId = this.wirePrompt = null;
    this.localStart = this.localEnd = this.serverStart = this.serverEnd = null;
    this.step = this.total = null;
    this.canvasSize = "";
    this.namedFrameAt = null;
    this.startReported = false;
    this.phase = "submitting";
    for (const type of EVENTS) api.addEventListener(type, this.listener);
    this.render();
  }

  expect(promptId, startedAtMs = null, { observedAtMs = startedAtMs, fromServer = false } = {}) {
    if (!this.isCurrent()) { this.dispose(); return; }
    this.promptId = String(promptId);
    this.phase = "queued";
    const age = span(timestamp(observedAtMs), Date.now());
    if (age !== null) this.localStart = performance.now() - age;
    if (fromServer) this.serverStart = timestamp(startedAtMs);
    this.startReported = this.localStart !== null || this.serverStart !== null;
    const saved = this.pending.get(this.promptId);
    this.pending.clear();
    for (const [type, { detail, observedAt }] of saved ?? []) this.receive(type, detail, observedAt);
    this.render();
  }

  queueState(running) {
    if (this.phase !== "queued" || !running) return;
    this.phase = "running";
    this.render();
  }

  onEvent(type, detail) {
    if (!this.isCurrent()) { this.dispose(); return; }
    if (isHunterRaylightPreview(detail) || isHunterRaylightPreview({node_id:detail?.nodeId})) return;
    // Core's current frontend decodes binary prompt_id as jobId. An unnamed
    // companion blob follows it; strictly scoped workspaces use only tagged frames.
    const ids = [detail?.prompt_id, detail?.promptId, detail?.jobId].filter(id=>id!=null).map(String);
    if (ids.some(id=>id!==ids[0]) || (this.requirePromptId && !ids[0])) return;
    const named = ids[0];
    if (named != null && (type === "execution_start" || (type === "executing" && detail?.node != null)
        || (type === "progress_state" && this.wirePrompt === null))) this.wirePrompt = String(named);
    const prompt = named == null ? this.wirePrompt : String(named);
    if (Object.hasOwn(TERMINAL, type) && prompt === this.wirePrompt) this.wirePrompt = null;
    if (!prompt) return;
    const observedAt = type === "execution_start" ? Date.now() : null;
    if (this.promptId === null) {
      // The server can emit before its POST response reaches the browser.
      // Keep a small set of latest events, then replay only the receipt's id.
      const held = this.pending.get(prompt) ?? new Map();
      held.delete(type);
      held.set(type, { detail, observedAt });
      this.pending.set(prompt, held);
      if (this.pending.size > 8) this.pending.delete(this.pending.keys().next().value);
      return;
    }
    if (prompt === this.promptId) this.receive(type, detail, observedAt);
  }

  receive(type, detail, observedAt) {
    if (this.phase !== "queued" && this.phase !== "running") return;
    if (Object.hasOwn(TERMINAL, type)) { this.end(TERMINAL[type], detail?.timestamp); return; }
    if (type === "execution_start") {
      this.serverStart ??= timestamp(detail?.timestamp);
      this.localStart ??= performance.now() - (span(observedAt, Date.now()) ?? 0);
      this.phase = "running";
      if (!this.startReported) {
        this.startReported = true;
        this.onStart?.(this.serverStart ?? observedAt, { observedAtMs: observedAt, fromServer: this.serverStart !== null });
      }
    } else if (type === "executing" && detail?.node != null) {
      this.phase = "running";
    } else if (type === "progress_state") {
      const running = Object.values(detail?.nodes ?? {}).filter(item => ["running", "executing"].includes(item.state));
      const active = running.reduce((best, item) => !best || item.max > best.max ? item : best, null);
      if (!active) return;
      this.phase = "running";
      this.steps(active.value ?? active.current, active.max);
    } else if (PREVIEW_EVENTS.includes(type)) {
      if (type === "b_preview" && (this.phase !== "running"
          || (this.namedFrameAt !== null && performance.now() - this.namedFrameAt < 2000))) return;
      const blob = detail instanceof Blob ? detail : detail?.blob;
      const mime = detail?.mime || "image/jpeg";
      this.phase = "running";
      this.steps(detail?.step, detail?.total);
      if (blob instanceof Blob && blob.size) {
        this.releaseFrame();
        this.frame = this.frameUrl = URL.createObjectURL(blob);
      } else if (typeof detail?.image === "string" && detail.image && /^image\/(jpeg|png|webp)$/i.test(mime)) {
        this.releaseFrame();
        this.frame = `data:${mime};base64,${detail.image}`;
      }
      if (type !== "b_preview" && (blob || detail?.image)) this.namedFrameAt = performance.now();
    } else return;
    this.render();
  }

  steps(step, total) {
    if (!Number.isInteger(total) || total < 1 || !Number.isInteger(step) || step < 0 || step > total) return;
    this.step = step;
    this.total = total;
  }

  readHistory(record) {
    let phase = record?.status?.status_str === "error" ? "failed" : "finishing";
    for (const [type, info] of record?.status?.messages ?? []) {
      if (type === "execution_start") this.serverStart = timestamp(info?.timestamp) ?? this.serverStart;
      if (Object.hasOwn(TERMINAL, type)) {
        phase = TERMINAL[type];
        this.serverEnd = timestamp(info?.timestamp) ?? this.serverEnd;
      }
    }
    this.end(phase);
  }

  elapsedMilliseconds() {
    return span(this.serverStart, this.serverEnd)
      ?? span(this.localStart, this.localEnd ?? (this.phase === "running" ? performance.now() : null));
  }

  end(phase, serverEnd) {
    this.phase = phase;
    this.serverEnd ??= timestamp(serverEnd);
    this.localEnd ??= performance.now();
    if (phase !== "finishing") this.releaseFrame();
    this.stopListening();
    this.render();
  }

  setResult(file, elapsedMs) {
    this.result = file ? outputUrl(file) : null;
    this.resultMs = timestamp(elapsedMs);
    this.resultSize = sheetResolution(file);
    if (this.phase === "idle" || this.phase === "finishing" || this.phase === "completed"
        || (this.phase === "unavailable" && this.result)) {
      this.phase = this.result ? "completed" : "idle";
      this.releaseFrame();
      this.render();
    }
  }

  setCanvas(file) {
    this.canvasSize = sheetResolution(file);
    this.render();
  }

  showClock() {
    const completed = this.phase === "completed";
    const ms = completed ? this.resultMs : this.elapsedMilliseconds();
    const visible = completed || ms !== null || this.phase === "running";
    this.clock.hidden = !visible;
    if (visible) this.clock.textContent = `${t(completed ? "Total generation time" : "Generation time")} ${
      completed || ms !== null ? sheetDuration(ms) : "—"}`;
    this.onClock?.(this);
  }

  render() {
    this.root.dataset.phase = this.phase;
    const src = this.phase === "completed" ? this.result : this.frame;
    if (this.picture.getAttribute("src") !== (src ?? null)) {
      if (src) this.picture.src = src;
      else this.picture.removeAttribute("src");
    }
    this.picture.hidden = !src;
    this.placeholder.hidden = Boolean(src);
    this.placeholder.replaceChildren(icon("image", 19), el("span", { text: t(
      this.phase === "idle" ? "Generate a sheet to see its preview here."
        : this.phase === "running" ? "Waiting for the first preview…" : PHASE_LABELS[this.phase],
    ) }));
    this.stateLabel.textContent = this.phase === "idle" ? "" : t(PHASE_LABELS[this.phase]);
    this.stepsLabel.hidden = !(this.total && (this.phase === "running" || this.phase === "finishing"));
    this.stepsLabel.textContent = this.stepsLabel.hidden ? "" : `${this.step} / ${this.total}`;
    this.progress.hidden = this.stepsLabel.hidden;
    if (!this.progress.hidden) { this.progress.max = this.total; this.progress.value = this.step; }
    this.resultsButton.hidden = this.phase !== "completed";
    const completed = this.phase === "completed";
    const resolution = completed ? this.resultSize : this.canvasSize;
    this.resolution.hidden = !completed && !resolution;
    this.resolution.textContent = this.resolution.hidden ? "" : `${t("Resolution")} ${resolution || t("Not recorded")}`;
    this.showClock();
    const liveClock = this.phase === "running" || (this.onClock && this.phase === "queued");
    if (liveClock && this.timer == null) {
      this.timer = setInterval(() => {
        if (!this.isCurrent()) this.dispose();
        else this.showClock();
      }, 1000);
    } else if (!liveClock) this.stopClock();
  }

  releaseFrame() {
    if (this.frameUrl) URL.revokeObjectURL(this.frameUrl);
    this.frame = this.frameUrl = null;
  }

  stopClock() {
    if (this.timer != null) clearInterval(this.timer);
    this.timer = null;
  }

  stopListening() {
    for (const type of EVENTS) api.removeEventListener(type, this.listener);
    this.pending.clear();
    this.stopClock();
  }

  dispose() {
    this.stopListening();
    this.releaseFrame();
  }
}
