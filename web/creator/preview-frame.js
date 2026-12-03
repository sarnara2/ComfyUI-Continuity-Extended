import { drawFrame, el, icon } from "./dom.js";
import { t } from "./i18n.js";
import { localizeDiagnostic } from "./server-messages.js";
import { flashCapturedFrame } from "./frame-destination.js";

/** Keep the chosen time while the browser finishes a scrub. Draw synchronously
 * on readiness so a subsequent seek cannot change the uploaded pixels. */
export async function capturePreviewFrame(video, { filename, draw, isCurrent = () => true, precision = 3 } = {}) {
  if (!video || !Number.isFinite(video.currentTime) || !isCurrent()) return null;
  video.pause();
  const time = video.currentTime;
  const source = video.currentSrc || video.src;
  const sameFrame = () => isCurrent() && (video.currentSrc || video.src) === source
    && Math.abs(video.currentTime - time) < .002;
  const canvas = document.createElement("canvas");
  const paint = () => {
    if (!sameFrame()) return false;
    if (!video.videoWidth || video.readyState < 2 || video.seeking) return null;
    if (draw) draw(canvas);
    else drawFrame(canvas, video, video.videoHeight);
    return true;
  };
  let ready = paint();
  if (ready === null && video.videoWidth && !video.error) {
    ready = await new Promise((resolve, reject) => {
      const events = ["seeked", "seeking", "loadeddata", "emptied", "error"];
      const finish = (value, error) => {
        clearTimeout(timeout);
        for (const event of events) video.removeEventListener(event, check);
        if (error) reject(error); else resolve(value);
      };
      const check = () => {
        try {
          const painted = paint();
          if (painted !== null || video.error) finish(painted);
        } catch (error) { finish(null, error); }
      };
      const timeout = setTimeout(() => finish(null), 4000);
      for (const event of events) video.addEventListener(event, check);
      check();
    });
  }
  if (ready === false || !isCurrent()) return null;
  if (!ready) throw new Error(t("could not read the frame"));
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!isCurrent()) return null;
  if (!blob) throw new Error(t("could not read the frame"));
  const leaf = String(filename || "frame").split(/[\\/]/).pop().replace(/\s+\[[^\]]+\]$/, "");
  const stem = leaf.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}_. -]/gu, "-").slice(0, 90) || "frame";
  return new File([blob], `${stem}_t${time.toFixed(precision)}s.png`, { type: "image/png" });
}

export function frameHandoffButton({ capture, send, surface, isCurrent = () => true, onError, className = "mmc-pill", compact = false }) {
  const label = t("Extract and edit frame");
  const button = el("button", { class: `${className} mmc-preview-frame-handoff`, type: "button",
    title: label, "aria-label": label, onclick: async event => {
      event.stopPropagation();
      const current = () => button.isConnected && isCurrent();
      if (button.disabled || !current()) return;
      const hadFocus = document.activeElement === button;
      let sent = false;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.title = label;
      try {
        const file = await capture(current);
        if (file && current()) {
          await flashCapturedFrame(surface?.());
          if (current()) sent = await send(file, current);
        }
      } catch (error) {
        if (!current()) return;
        const detail = localizeDiagnostic(error);
        button.title = detail;
        onError?.(detail);
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        if (!sent && hadFocus && current() && document.activeElement === document.body) button.focus({preventScroll:true});
      }
    },
  }, [icon("frameIn", 14), !compact && el("span", { text: label })]);
  return button;
}
