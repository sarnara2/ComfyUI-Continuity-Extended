import { api } from "../../../scripts/api.js";
import { el, icon, mountOverlay, releaseVideo } from "./dom.js";
import { isFramed, uiSetting, viewUrl } from "./api.js";
import { drawCardPreviewFrame } from "./card-preview.js";
import { t } from "./i18n.js";
import { galleryMediaUrl, installReferenceGalleryStyle } from "./reference-gallery.js";

/** The chooser only returns a draft source; the guide confirmation owns the card. */
export function openGuideVideoGallery({ groups, selected, anchor, signal, choose, keyOf, isCurrent, onClose }) {
  const owner = api.user;
  const current = () => !signal?.aborted && api.user === owner && isCurrent();
  if (!current()) { onClose?.(); return () => {}; }
  installReferenceGalleryStyle();

  const lifetime = new AbortController(), thumbnails = new Set(), pendingPosters = new Map();
  const list = el("div", { class: "mmc-guide-video-list mmc-reference-gallery-list" });
  const title = t("Project reference videos");
  const closeButton = el("button", { class: "mmc-close", type: "button", "aria-label": t("Close"), onclick: close }, [icon("close", 14)]);
  const panel = el("section", { class: "mmc-modal mmc-guide-video-gallery mmc-reference-gallery", role: "dialog", "aria-modal": true,
    "aria-label": title, onkeydown: event => {
      if (event.key !== "Tab") return;
      const last = list.querySelector("section:last-of-type button:last-child") || closeButton;
      if (event.shiftKey && document.activeElement === closeButton) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); closeButton.focus(); }
    } }, [el("header", { class: "mmc-modal-head" }, [icon("video", 17), el("strong", { text: title }), closeButton]), list]);
  const overlay = el("div", { class: "mmc-overlay mmc-guide-video-overlay mmc-reference-gallery-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [panel]);
  let active = null;
  const visibility = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        pendingPosters.get(target)?.();
        pendingPosters.delete(target);
      } else if (active?.tile === target) stop();
    }
  }, { root: list });

  function stop() {
    if (!active) return;
    const { request, video, canvas, frame, urls } = active;
    active = null;
    request.abort(); cancelAnimationFrame(frame);
    video.muted = true; releaseVideo(video); video.remove(); canvas?.remove();
    for (const url of urls) URL.revokeObjectURL(url);
  }

  async function play(tile, art, asset) {
    if (!current()) { close(); return; }
    if (active?.tile === tile) return;
    stop();
    const request = new AbortController(), urls = new Set();
    const video = el("video", { playsinline: true, muted: true, preload: "metadata", hidden: true, "aria-hidden": true });
    const canvas = isFramed(asset.crop) ? el("canvas", { hidden: true, "aria-hidden": true }) : null;
    const oriented = canvas && document.createElement("canvas");
    const playback = active = { tile, request, video, canvas, urls, frame: 0 };
    const start = Math.max(0, Number(asset.trim?.start) || 0);
    const end = Number(asset.trim?.end) > start ? Number(asset.trim.end) : Infinity;
    video.muted = true; video.volume = .5; video.loop = !Number.isFinite(end) && start === 0;
    const draw = () => {
      if (active !== playback || !video.videoWidth || video.readyState < 2 || video.seeking || video.currentTime < start) return;
      if (canvas) {
        drawCardPreviewFrame(canvas, video, asset.crop, { maxEdge: 600, oriented });
        canvas.hidden = false;
      } else video.hidden = false;
    };
    const tick = () => {
      playback.frame = 0;
      if (active !== playback || video.paused) return;
      if (video.currentTime >= end && !video.seeking) video.currentTime = start;
      draw();
      if (canvas || Number.isFinite(end)) playback.frame = requestAnimationFrame(tick);
    };
    const restart = () => { if (active === playback) { video.currentTime = start; void begin(); } };
    const failed = () => {
      if (active !== playback) return;
      stop();
      if (!art.querySelector(".mmc-guide-video-error")) art.append(el("span", { class: "mmc-guide-video-error",
        text: t("Video unavailable"), role: "status" }));
    };
    const begin = async () => {
      try { await video.play(); }
      catch {
        if (active !== playback) return;
        if (video.muted) { failed(); return; }
        video.muted = true;
        try { await video.play(); } catch { failed(); }
      }
    };
    video.addEventListener("loadedmetadata", () => {
      if (start >= video.duration) { failed(); return; }
      if (start > 0) video.currentTime = start;
      void begin();
    }, { signal: request.signal });
    video.addEventListener("loadeddata", draw, { signal: request.signal });
    video.addEventListener("seeked", draw, { signal: request.signal });
    video.addEventListener("playing", () => {
      art.querySelector(".mmc-guide-video-error")?.remove();
      cancelAnimationFrame(playback.frame); tick();
    }, { signal: request.signal });
    video.addEventListener("ended", restart, { signal: request.signal });
    video.addEventListener("error", failed, { signal: request.signal });
    try {
      const url = await galleryMediaUrl(viewUrl(asset.filename), asset.filename, owner, request, urls, current);
      if (!url || active !== playback || !current()) return;
      art.append(video);
      if (canvas) art.append(canvas);
      video.muted = !tile.matches(":hover") || uiSetting("preview_audio", "muted") !== "hover" || asset.has_audio === false;
      video.src = url;
    } catch { failed(); }
  }

  function card({ asset, handles }) {
    const name = asset.filename.split(/[\\/]/).at(-1);
    const thumb = el("img", { alt: "", loading: "lazy", decoding: "async", draggable: "false",
      onerror: () => { thumb.hidden = true; } });
    const matches = Boolean(selected && keyOf(selected) === keyOf(asset));
    const art = el("span", { class: "mmc-guide-video-art mmc-reference-gallery-art" }, [icon("video", 27), thumb,
      matches && el("span", { class: "mmc-guide-video-check mmc-reference-gallery-check", "aria-hidden": true, text: "✓" })]);
    const detail = [...handles].join(" · ");
    const range = asset.trim && Number.isFinite(asset.trim.start) && Number.isFinite(asset.trim.end)
      ? `${asset.trim.start}–${asset.trim.end} s` : "";
    const info = [detail, range].filter(Boolean).join(" · ");
    const tile = el("button", { type: "button", class: "mmc-guide-video-tile mmc-reference-gallery-tile", title: name, "aria-pressed": matches,
      onpointerenter: event => { if (event.pointerType !== "touch") void play(tile, art, asset); },
      onpointerleave: () => { if (active?.tile === tile) stop(); },
      onfocus: () => { if (tile.matches(":focus-visible")) void play(tile, art, asset); },
      onblur: () => { if (active?.tile === tile) stop(); },
      onclick: () => { if (current()) choose(asset); close(); } }, [art,
      el("span", { class: "mmc-guide-video-name mmc-reference-gallery-name", text: name }),
      info && el("span", { class: "mmc-guide-video-detail mmc-reference-gallery-detail", text: info })]);
    pendingPosters.set(tile, async () => {
      try {
        const url = await galleryMediaUrl(viewUrl(asset.filename, { preview: true, version: asset.mtime, crop: asset.crop }),
          asset.filename, owner, lifetime, thumbnails, current);
        if (url && !lifetime.signal.aborted && current()) thumb.src = url;
      } catch { thumb.hidden = true; }
    });
    visibility.observe(tile);
    return tile;
  }

  for (const { label, videos } of groups) if (videos.length) {
    list.append(el("section", { "aria-label": label }, [el("h3", { text: label }),
      el("div", { class: "mmc-guide-video-grid mmc-reference-gallery-grid" }, videos.map(card))]));
  }
  if (!list.childElementCount) list.append(el("p", { role: "status", text: t("There are no registered reference videos to choose from.") }));
  const unmount = mountOverlay(overlay, close, { abovePopovers: true });
  function close() {
    if (lifetime.signal.aborted) return;
    lifetime.abort(); visibility.disconnect(); pendingPosters.clear(); stop();
    for (const url of thumbnails) URL.revokeObjectURL(url);
    unmount(); onClose?.();
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  }
  signal?.addEventListener("abort", close, { once: true, signal: lifetime.signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, { signal: lifetime.signal });
  closeButton.focus({ preventScroll: true });
  return close;
}
