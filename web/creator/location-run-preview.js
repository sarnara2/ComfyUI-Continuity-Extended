import { el } from "./dom.js";
import { locationText as t } from "./location-sheet-text.js";
import { SheetRunPreview, sheetDuration } from "./sheet-image-preview.js";
import { installImageSheetStyles } from "./sheet-image-style.js";
import { installStyles } from "./styles.js";
import { createSystemMonitor } from "./system-monitor.js";

function duration(ms) {
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export class LocationRunPreview {
  constructor({isCurrent, openResults, getActive}) {
    installStyles();
    installImageSheetStyles();
    this.getActive = getActive;
    this.waitClock = el("span", {class:"mmc-sheet-render-clock", "data-location-wait":"", hidden:true});
    this.totalClock = el("span", {class:"mmc-sheet-render-clock", "data-location-total":"", hidden:true});
    this.waitMs = this.submittedAt = null;
    this.preview = new SheetRunPreview({isCurrent, openResults, requirePromptId:true,
      onStart:(startedAt,timing)=>{
        const job = getActive();
        if (job?.prompt_id !== this.preview.promptId) return;
        job.preview_timing = {startedAt, ...timing};
        // Both are browser timestamps, so a remote server's clock cannot skew the wait.
        if (Number.isFinite(timing.observedAtMs) && Number.isFinite(job.submittedAt)) {
          job.wait_ms = this.waitMs = duration(timing.observedAtMs - job.submittedAt);
        }
      },
      onClock:preview=>this.paintClocks(preview),
    });
    this.preview.clock.before(this.waitClock);
    this.preview.clock.after(this.totalClock);
    this.monitor = createSystemMonitor();
    this.preview.root.append(this.monitor.root);
    this.root = el("div",{class:"mmc-location-run-preview mmc-image-sheet-overlay"},[this.preview.root]);
    this.monitor.start();
  }

  paintClocks(preview) {
    const wait = preview.phase === "queued" && this.waitMs===null && this.submittedAt!==null
      ? duration(Date.now()-this.submittedAt) : this.waitMs;
    this.waitClock.hidden = wait===null;
    if (wait!==null) this.waitClock.textContent = t("Wait before generation") + " " + sheetDuration(wait);
    const total = preview.phase === "completed" && this.waitMs!==null && preview.resultMs!==null
      ? this.waitMs + preview.resultMs : null;
    this.totalClock.hidden = total===null;
    if (total!==null) this.totalClock.textContent = t("Total including wait") + " " + sheetDuration(total);
  }

  arm() {
    this.waitMs = this.submittedAt = null;
    this.preview.arm();
  }

  expectJob(job) {
    if (!job?.prompt_id || job.prompt_id === this.preview.promptId) return;
    if (this.preview.phase !== "submitting") this.arm();
    this.waitMs = duration(job.wait_ms);
    this.submittedAt = duration(job.submittedAt);
    this.preview.setCanvas(job);
    const timing = job.preview_timing;
    this.preview.expect(job.prompt_id,timing?.startedAt,timing);
  }

  queueState(running) { this.preview.queueState(running); }

  finishJob(job,record,files) {
    if (job.prompt_id !== this.preview.promptId || job !== this.getActive()) return;
    const preview = this.preview;
    if (record) preview.readHistory(record);
    const failed = preview.phase === "failed" || preview.phase === "cancelled";
    const image = files?.find(file=>file.kind === "image");
    if (!failed) {
      if (!image || (Number.isInteger(job.expected) && files.length < job.expected)) {
        preview.end(record || image ? "failed" : "unavailable");
      } else if (preview.phase !== "finishing") preview.end("finishing");
    }
    job.elapsed_ms = preview.elapsedMilliseconds();
    job.wait_ms = this.waitMs;
    if (image && preview.phase === "finishing") preview.setResult(image,job.elapsed_ms);
  }

  restore(file,elapsedMs,waitMs) {
    this.waitMs = duration(waitMs);
    this.preview.setResult(file,elapsedMs);
  }

  end(phase) { this.preview.end(phase); }

  dispose() {
    this.preview.dispose();
    this.monitor.destroy();
  }
}
