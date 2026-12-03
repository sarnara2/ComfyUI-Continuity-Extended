import { api } from "../../../scripts/api.js";
import { viewUrl } from "./api.js";
import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { swapText } from "./bfs-swap-preset-text.js";
import { missingProjectReference, watchProjectReferenceReadout } from "./project-reference-status.js";
import { galleryMediaUrl, installReferenceGalleryStyle } from "./reference-gallery.js";

export function openSwapTargetGallery({ anchor, targets, selected, onSelect, isCurrent, onClose }) {
  const owner = api.user, lifetime = new AbortController(), urls = new Set();
  const current = () => !lifetime.signal.aborted && anchor.isConnected && owner === api.user && isCurrent();
  if (!current()) { onClose?.(); return () => {}; }
  installReferenceGalleryStyle();

  const title = swapText("Replace with");
  const list = el("div", { class: "mmc-reference-gallery-list" });
  const closeButton = el("button", { class: "mmc-close", type: "button", "aria-label": t("Close"), onclick: close }, [icon("close", 14)]);
  const panel = el("section", { class: "mmc-modal mmc-reference-gallery mmc-swap-target-gallery", role: "dialog",
    "aria-modal": true, "aria-label": title, onkeydown: event => {
      if (event.key !== "Tab") return;
      const buttons = panel.querySelectorAll("button:enabled");
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === closeButton) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); closeButton.focus(); }
    } }, [el("header", { class: "mmc-modal-head" }, [icon("image", 17), el("strong", { text: title }), closeButton]), list]);
  const overlay = el("div", { class: "mmc-overlay mmc-reference-gallery-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [panel]);
  const loaders = new Map();
  const visibility = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) if (isIntersecting) {
      visibility.unobserve(target);
      loaders.get(target)?.();
      loaders.delete(target);
    }
  }, { root: list, rootMargin: "100px" });

  function card(target) {
    const { tag, filename, crop } = target;
    const name = target.label || filename?.split(/[\\/]/).at(-1) || tag;
    const filenameLabel = filename?.split(/[\\/]/).at(-1);
    const detail = [name !== tag && name, filenameLabel !== name && filenameLabel].filter(Boolean).join(" · ");
    const matches = selected === tag;
    const image = el("img", { alt: "", loading: "lazy", decoding: "async", draggable: "false",
      onerror: () => { image.hidden = true; } });
    const art = el("span", { class: "mmc-reference-gallery-art" }, [
      icon(target.kind === "cast" ? "face" : "image", 28), image,
      matches && el("span", { class: "mmc-reference-gallery-check", "aria-hidden": true, text: "✓" })]);
    const status = el("span", { class: "mmc-reference-gallery-detail", hidden: true });
    const tile = el("button", { type: "button", class: "mmc-reference-gallery-tile mmc-swap-target-tile",
      "aria-pressed": matches, "data-tag": tag, onclick: () => {
        if (!current()) { close(); return; }
        if (tile.disabled || missingProjectReference(filename)) return;
        onSelect(target);
        close();
      } }, [art, el("span", { class: "mmc-reference-gallery-name", text: tag }),
      detail && el("span", { class: "mmc-reference-gallery-detail", text: detail }), status]);
    watchProjectReferenceReadout(tile, [filename], () => {
      const missing = missingProjectReference(filename);
      tile.disabled = Boolean(target.unavailable || !filename || missing);
      status.hidden = !tile.disabled;
      status.textContent = !tile.disabled ? "" : missing ? t("Missing file · awaiting reconnection")
        : !filename ? t("No reference file is attached to this tag.") : swapText("Unavailable for replacement");
    });
    if (filename) {
      loaders.set(tile, async () => {
        try {
          const url = await galleryMediaUrl(viewUrl(filename, { crop, preview: true }), filename, owner, lifetime, urls, current);
          if (url && current()) image.src = url;
        } catch { image.hidden = true; }
      });
      visibility.observe(tile);
    } else image.hidden = true;
    return tile;
  }

  for (const [kind, label] of [["cast", t("Cast")], ["image", t("Piece references")]]) {
    const rows = targets.filter(target => target.kind === kind);
    if (rows.length) list.append(el("section", { "aria-label": label }, [
      el("h3", { text: label }), el("div", { class: "mmc-reference-gallery-grid" }, rows.map(card))]));
  }
  if (!list.childElementCount) list.append(el("p", { role: "status",
    text: swapText("Attach a cast photo or an image reference to choose a replacement.") }));
  const unmount = mountOverlay(overlay, close, { abovePopovers: true });
  const parentObserver = new MutationObserver(() => { if (!current()) close(); });
  parentObserver.observe(document.body, { childList: true, subtree: true });
  function close() {
    if (lifetime.signal.aborted) return;
    lifetime.abort(); visibility.disconnect(); parentObserver.disconnect(); loaders.clear();
    for (const url of urls) URL.revokeObjectURL(url);
    unmount(); onClose?.();
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  }
  (list.querySelector('button:enabled[aria-pressed="true"]') || list.querySelector("button:enabled") || closeButton).focus();
  return close;
}
