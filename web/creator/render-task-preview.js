import { el, releaseVideo } from "./dom.js";
import { t } from "./i18n.js";
import { elapsed, timingChips, totalTimingChip } from "./stage.js";

const PREVIEW_MIME = /^(?:image\/(?:jpeg|png|webp|avif)|video\/(?:mp4|webm))$/;

/** Step pictures and execution time for one queued task. Queue owns prompt scoping. */
export function renderTaskPreview({ label = "Live preview", alwaysVisible = false, detailedTiming = false } = {}) {
  const hint = el("span", { class: "mmc-task-preview-hint" });
  const frame = el("div", { class: "mmc-task-preview-frame" }, [hint]);
  const detail = el("span", { class: "mmc-task-preview-progress" });
  const clock = el("span", { class: "mmc-task-preview-clock" });
  const times = detailedTiming ? el("div", { class: "mmc-task-preview-times" }) : null;
  const readout = el("div", { class: `mmc-task-preview-readout${detailedTiming ? " mmc-stage-readout" : ""}`,
    hidden: !detailedTiming }, [detail, times ?? clock]);
  const root = el("section", { class: "mmc-task-preview", "aria-label": t(label), hidden: !alwaysVisible }, [frame, readout]);
  let timer = null, started = null, media, blobUrl, active = false, lastTiming;

  function clearFrame() {
    if (media?.tagName === "VIDEO") releaseVideo(media);
    media?.remove();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = media = null;
    hint.hidden = false;
  }
  function stopClock() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }
  function setTiming(timing) {
    lastTiming = timing;
    if (times) times.replaceChildren(totalTimingChip(timing?.overallTiming, true),
      ...timingChips({ ...timing, showFinal: true }));
  }
  function reset() {
    active = false;
    stopClock(); clearFrame();
    started = null;
    root.hidden = !alwaysVisible;
    readout.hidden = !detailedTiming;
    frame.hidden = false;
    hint.textContent = detail.textContent = clock.textContent = "";
    setTiming();
  }
  function drawClock() {
    if (started !== null)
      clock.textContent = t("Elapsed {time}", { time: elapsed(performance.now() - started) });
  }
  function onStarted() {
    if (!active || started !== null) return;
    started = performance.now();
    hint.textContent = t("Rendering…");
    readout.hidden = false;
    if (!detailedTiming) {
      drawClock();
      timer = setInterval(drawClock, 250);
    }
  }
  function progress(value, max) {
    if (!active || !Number.isFinite(value) || !Number.isFinite(max) || max < 2) return;
    onStarted();
    detail.textContent = t("Step {step} / {total}", { step: Math.min(max, Math.max(0, value)), total: max });
  }
  function onProgress(nodes) {
    const running = Object.values(nodes ?? {}).find(row => row?.state === "running" && row.max > 1);
    if (running) progress(running.value, running.max);
  }
  function onPreview(row) {
    if (!active) return;
    progress(row.step ?? 0, row.total);
    const blob = row.blob instanceof Blob ? row.blob : null;
    const mime = blob?.type || row.mime || "image/jpeg";
    if ((!blob && typeof row.image !== "string") || !PREVIEW_MIME.test(mime)) return;
    onStarted();
    clearFrame();
    const src = blob ? (blobUrl = URL.createObjectURL(blob)) : `data:${mime};base64,${row.image}`;
    media = mime.startsWith("video/")
      ? el("video", { muted: true, autoplay: true, loop: true, playsinline: true, src })
      : el("img", { alt: t(label), src });
    // Muting must set the media property too, for autoplay on Chromium/WebKit.
    if (media.tagName === "VIDEO") media.muted = true;
    hint.hidden = true;
    frame.append(media);
  }
  setTiming();
  return {
    root, frame, setTiming,
    hooks: { onStarted, onProgress, onPreview, ...(detailedTiming ? { onTiming: setTiming } : {}) },
    begin(message = t("Waiting to render")) {
      reset();
      active = true; root.hidden = false;
      hint.textContent = message;
    },
    finish({ elapsedMs, timing } = {}) {
      if (!active) return;
      drawClock();
      stopClock();
      active = false;
      readout.hidden = false;
      if (!media) {
        hint.hidden = true;
        frame.hidden = !alwaysVisible;
      }
      if (detailedTiming) setTiming(timing ?? { overallTiming: { elapsedMs, active: false } });
      else if (Number.isFinite(elapsedMs))
        clock.textContent = t("Total render time {time}", { time: elapsed(elapsedMs) });
      detail.textContent = t("Complete");
    },
    interrupt() {
      if (!active) return;
      drawClock();
      stopClock();
      active = false;
      if (lastTiming) setTiming({ ...lastTiming, renderingActive: false,
        overallTiming: { ...lastTiming.overallTiming, active: false },
        finishingTiming: { ...lastTiming.finishingTiming, active: false },
        startupTiming: lastTiming.startupTiming?.status === "pending"
          ? { ...lastTiming.startupTiming, status: "interrupted" } : lastTiming.startupTiming });
      if (!media) hint.textContent = t("Stopped");
      detail.textContent = "";
    },
    reset,
    destroy: reset,
  };
}
