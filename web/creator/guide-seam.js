import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import * as S from "./state.js";

export const guideSeamLabel = seam => seam.effectiveFrames
  ? t("BFS head · {frames} frames", { frames: seam.effectiveFrames }) : t("BFS · fresh start");

/** Ask only for the specific guided source and unguided receiving card that opened the dialog. */
export function openGuideSeamChoice(anchor, { piece, segment, onCommit, onClose, isCurrent = () => true }) {
  const source = S.guideSeamSource(piece, piece.segments.indexOf(segment));
  const sourceId = source?.card_id;
  const valid = () => source && isCurrent() && !S.activeAlignedGuide(segment) && !S.isHeld(segment)
    && (!sourceId || sourceId === source.card_id)
    && S.guideSeamSource(piece, piece.segments.indexOf(segment)) === source;
  if (!valid()) { onClose?.(); return () => {}; }
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    unmount();
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    onClose?.();
  };
  const choose = mode => {
    if (closed || !valid()) { close(); return; }
    S.ensureCardIds(piece);
    const previous = segment.guide_seam;
    if (previous?.source === source.card_id && previous.mode === mode) { close(); return; }
    segment.guide_seam = { source: source.card_id, mode,
      ...(mode === "bfs" && previous?.source === source.card_id && S.GUIDE_HEAD_FRAMES.includes(previous.head_frames)
        ? { head_frames: previous.head_frames } : {}) };
    try { onCommit(segment); } finally { close(); }
  };
  const title = t("Picture seam · segment {n}", { n: piece.segments.indexOf(segment) + 1 });
  const cancel = el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"), text: "✕", onclick: close });
  const normal = el("button", { type: "button", class: "mmc-pill", "data-guide-mode": "normal", text: t("Normal seam"), onclick: () => choose("normal") });
  const bfs = el("button", { type: "button", class: "mmc-pill", "data-guide-mode": "bfs", text: t("BFS head"), onclick: () => choose("bfs") });
  const panel = el("section", { class: "mmc-modal mmc-aligned-guide-dialog", role: "dialog",
    "aria-modal": true, "aria-label": title, onkeydown: event => {
      if (event.key !== "Tab") return;
      if (event.shiftKey && document.activeElement === cancel) { event.preventDefault(); bfs.focus(); }
      if (!event.shiftKey && document.activeElement === bfs) { event.preventDefault(); cancel.focus(); }
    } }, [
    el("header", { class: "mmc-modal-head" }, [icon("link", 16), el("strong", { text: title }), cancel]),
    el("div", { class: "mmc-aligned-guide-copy" }, [
      el("p", { text: t("The previous card is in BFS mode. How should this card start?") }),
      el("p", { text: t("A normal seam uses this card’s saved picture settings. BFS head carries the last 22 generated frames into this shot.") }),
    ]),
    el("footer", { class: "mmc-modal-foot" }, [normal, bfs]),
  ]);
  const overlay = el("div", { class: "mmc-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [panel]);
  const unmount = mountOverlay(overlay, close, { abovePopovers: true });
  normal.focus({ preventScroll: true });
  return close;
}

export function guideHeadControls(piece, segment, seam, update) {
  const controls = el("div", { class: "mmc-seam-options-choices", role: "group",
    "aria-label": t("Previous frames"), "data-seam-option": "guide_head" });
  const withGuide = Boolean(S.activeAlignedGuide(segment));
  if (seam.source) for (const frames of S.GUIDE_HEAD_FRAMES) {
    const label = frames === 0 ? t("Off") : t("{frames} frames", { frames });
    const button = el("button", { type: "button", class: "mmc-pill", disabled: S.isHeld(segment),
      "aria-pressed": String(seam.frames === frames), "data-choice": frames, text: label, onclick: () => {
        const live = S.alignedGuideSeam(piece, piece.segments.indexOf(segment));
        if (live?.source !== seam.source || live.frames === frames || S.isHeld(segment)
            || Boolean(S.activeAlignedGuide(segment)) !== withGuide) return;
        const owner = withGuide ? segment.aligned_guide : segment.guide_seam;
        update(() => { if (frames === 22) delete owner.head_frames; else owner.head_frames = frames; });
      } });
    controls.append(button);
  }
  const hint = !seam.source ? t("This card starts from its own guide. There is no preceding guided shot to carry over.")
    : !seam.frames ? t("This shot starts fresh without carrying over any previous frames.")
    : seam.effectiveFrames < seam.frames ? t("The previous shot is too short for {requested} frames. This shot uses {frames} frames.",
      { requested: seam.frames, frames: seam.effectiveFrames })
    : t("BFS head keeps the previous shot’s end as a fixed prefix. Duplicate frames are removed from the finished shot.");
  return el("section", { class: "mmc-seam-basic", "data-seam-basic": "bfs" }, [
    el("div", { class: "mmc-seam-option-title", text: guideSeamLabel(seam) }),
    seam.source ? controls : null,
    el("p", { class: "mmc-seam-inline-hint", text: hint }),
  ]);
}
