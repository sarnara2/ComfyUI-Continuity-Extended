import { el, icon, mountOverlay } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { clearButton } from "./clear.js";
import { t } from "./i18n.js";
import { resolvedReferenceFiles } from "./media-counts.js";
import { openPicker } from "./picker.js";
import { openGuideVideoGallery } from "./guide-video-gallery.js";
import { missingProjectReference } from "./project-reference-status.js";
import { projectOwner } from "./project-scope.js";
import { activeAlignedGuide, castAssets, frameAsset, guideSourceKey, isClip, isRefMod, passOf, pieceFamily,
  projectAssets, removeAlignedGuide, replacesOf, setAlignedGuide, standingCheckpoint, subjectFiles } from "./state.js";

const videoName = (asset) => asset.filename.split(/[\\/]/).at(-1);
const guideVideo = (asset) => asset?.kind === "video" && Boolean(asset.filename) && !isRefMod(asset);

function registeredGuideVideos(piece) {
  const assets = castAssets(piece);
  const groups = [
    [t("Piece references"), projectAssets(piece.assets).map(asset => [asset, asset.handle])],
    [t("Cast"), (piece.subjects ?? []).flatMap(subject => [
      ...resolvedReferenceFiles([...subjectFiles(subject), ...replacesOf(subject)], assets),
      ...(subject.voice_candidates ?? []),
    ].map(asset => [asset, subject.handle]))],
  ];
  return groups.map(([label, rows]) => {
    const videos = new Map();
    for (const [asset, handle] of rows) {
      // A movie kept for its soundtrack still has picture frames a guide can use.
      if (!guideVideo(asset) || missingProjectReference(asset.filename)) continue;
      const key = guideSourceKey(asset);
      if (!videos.has(key)) videos.set(key, { asset, handles: new Set() });
      if (handle) videos.get(key).handles.add(`@${handle}`);
    }
    return { label, videos: [...videos.values()] };
  });
}

function guideBlock(card, piece, index, pass = passOf(piece, index)) {
  const route = standingCheckpoint(piece) ?? card.checkpoint;
  if (route && route !== "auto" && route !== "ref2va") return t("Aligned guide needs Ref2VA weights.");
  if (pass?.segments.length !== 1) return t("Give this card its own render pass to use an aligned guide.");
  if (card.seam_pin) return t("Remove the clip anchors before using an aligned guide.");
  if (frameAsset(card, "first_frame")) return t("Remove the start frame before using an aligned guide.");
  return "";
}

export function alignedGuideControl({ card, piece, index, pass, onCommit, canEdit, aspect, separateFilename = false }) {
  if (index < 0 || isClip(card) || pieceFamily(piece) !== "h3") return null;
  const active = activeAlignedGuide(card);
  const saved = card.aligned_guide?.asset;
  const blocked = guideBlock(card, piece, index, pass);
  const locked = !canEdit();
  const title = t("BFS Swap Mode");
  const label = active ? t("BFS Swap Mode · {name}", { name: videoName(active) }) : title;
  const canManage = () => piece.segments[index] === card && canEdit();
  const open = (event) => {
    event.stopPropagation();
    if (!canManage() || (!card.aligned_guide?.asset && guideBlock(card, piece, index))) return;
    chooseAlignedGuide({ card, piece, anchor: event.currentTarget, aspect: typeof aspect === "function" ? aspect() : aspect,
      canManage, blocked: () => guideBlock(card, piece, index), onCommit });
  };
  const button = el("button", {
    type: "button", class: `mmc-pill mmc-aligned-guide-open${active ? " mmc-aligned-guide-active" : ""}`,
    disabled: locked || (!saved && Boolean(blocked)), title: blocked || label,
    "aria-label": label, "aria-haspopup": "dialog", onclick: open,
  }, [icon("video", 13), el("span", { text: separateFilename ? title : label })]);
  return el("div", { class: "mmc-aligned-guide-controls" }, [button]);
}

function chooseAlignedGuide({ card, piece, anchor, aspect, canManage, blocked, onCommit }) {
  const binding = card.aligned_guide;
  const saved = binding?.asset ?? null;
  const active = Boolean(activeAlignedGuide(card));
  let selected = saved;
  let registeredKey = null;
  const title = t("BFS Swap Mode");
  const owner = projectOwner(anchor);
  const controller = new AbortController();
  const filename = el("span", { class: "mmc-aligned-guide-file", "aria-live": "polite" });
  const referenceLabel = t("Project reference videos");
  const current = () => !controller.signal.aborted && anchor.isConnected
    && card.aligned_guide === binding && (binding?.asset ?? null) === saved
    && Boolean(activeAlignedGuide(card)) === active && canManage();
  const canSelect = () => current() && !blocked();
  const findRegistered = key => registeredGuideVideos(piece).flatMap(group => group.videos)
    .find(({ asset }) => guideSourceKey(asset) === key)?.asset;
  const references = el("button", { class: "mmc-pill", type: "button", "aria-haspopup": "dialog",
    "aria-expanded": false, onclick: () => {
    if (!canSelect() || references.getAttribute("aria-expanded") === "true") return;
    references.setAttribute("aria-expanded", "true");
    openGuideVideoGallery({ groups: registeredGuideVideos(piece), selected, anchor: references,
      signal: controller.signal, keyOf: guideSourceKey, isCurrent: canSelect,
      choose: asset => {
        if (!canSelect()) return false;
        const key = guideSourceKey(asset), found = findRegistered(key);
        if (!found) return false;
        registeredKey = key;
        selected = found;
        refresh();
        revealContent(filename);
        return true;
      },
      onClose: () => references.setAttribute("aria-expanded", "false"),
    });
  } }, [icon("video", 13), referenceLabel]);
  const pick = el("button", { class: "mmc-pill", type: "button", onclick: async () => {
    if (!canSelect()) return;
    pick.disabled = true;
    try {
      const [video] = await openPicker({ selectionPurpose: "segment-aligned-guide", kind: "video",
        kinds: ["video", "renders"], only: "video", single: true, aspect, projectOwner: owner,
        signal: controller.signal }) ?? [];
      if (!canSelect() || video?.kind !== "video" || !video.path) return;
      selected = { kind: "video", filename: video.path, folder: video.folder, trim: video.trim, crop: video.crop };
      registeredKey = null;
      refresh();
      revealContent(filename);
    } finally {
      if (!controller.signal.aborted) {
        pick.disabled = Boolean(blocked());
        pick.focus({ preventScroll: true });
      }
    }
  } }, [icon("folder", 13), t("File explorer")]);
  const remove = saved && clearButton({
    compact: true, glyph: "close", written: true, labelText: "Remove guide video from card",
    confirmText: "Click again to remove the guide video", what: t("Remove guide video from card") + " · " + videoName(saved),
    getOwner: () => card.aligned_guide, getValue: () => card.aligned_guide?.asset,
    run: () => {
      if (!current() || !removeAlignedGuide(card)) return;
      close();
      onCommit();
    },
  });
  remove?.classList.add("mmc-guide-remove");
  const offLabel = t("Turn off BFS Swap Mode");
  const off = active && el("button", { class: "mmc-pill mmc-aligned-guide-off", type: "button",
    text: t("Turn BFS off"), title: offLabel, "aria-label": offLabel, onclick: () => {
      if (!current() || !setAlignedGuide(card, false)) return;
      close();
      onCommit();
    } });
  const cancel = el("button", { class: "mmc-pill", type: "button", text: t("Cancel"), onclick: close });
  const confirm = el("button", { class: "mmc-pill mmc-aligned-guide-confirm", type: "button",
    text: active ? t("Apply video change") : t("Enable BFS Swap Mode"), onclick: () => {
      if (registeredKey) {
        selected = findRegistered(registeredKey);
        if (!selected) { registeredKey = null; refresh(); references.focus(); return; }
      }
      if (!guideVideo(selected) || missingProjectReference(selected.filename) || !canSelect()
          || !setAlignedGuide(card, true, selected, piece)) return;
      close();
      onCommit();
    } });
  const panel = el("section", { class: "mmc-modal mmc-aligned-guide-dialog", role: "dialog",
    "aria-modal": true, "aria-label": title, onkeydown: (event) => {
      if (event.key !== "Tab") return;
      const [first, ...rest] = [...panel.querySelectorAll("button:not(:disabled):not([hidden])")];
      const last = rest.at(-1) ?? first;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    } }, [
    el("header", { class: "mmc-modal-head" }, [icon("video", 16), el("strong", { text: title })]),
    el("div", { class: "mmc-aligned-guide-copy" }, [
      el("p", { text: t("BFS uses the selected video from the first frame of every new render until you turn it off.") }),
      el("p", { text: t("Swap a face or character while keeping the original motion and framing. A walking guide can steer a sitting prompt toward walking. The effect depends on the prompt and model settings.") }),
      el("p", { class: "mmc-aligned-guide-recommended", text: t("Optimized for BFS Character Swap.") }),
      el("p", { text: t("Also recommended for character, head, and outfit swap LoRAs that support aligned guides.") }),
      el("div", { class: "mmc-aligned-guide-source" }, [
        el("div", { class: "mmc-aligned-guide-selection" }, [filename, remove]), references, pick,
      ]),
    ]),
    el("footer", { class: "mmc-modal-foot" }, [off, cancel, confirm]),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-aligned-guide-overlay",
    onpointerdown: (event) => { if (event.target === overlay) close(); } }, [panel]);
  const unmount = mountOverlay(overlay, close, { abovePopovers: true });
  const observer = new MutationObserver(() => { if (!anchor.isConnected) close(); });
  observer.observe(document.body, { childList: true, subtree: true });
  function refresh() {
    const unsupported = selected && !guideVideo(selected);
    const missing = selected && missingProjectReference(selected.filename);
    filename.textContent = unsupported ? t("Choose the original video for BFS. Saved RefMod references only contain reference latents.") : selected
      ? [videoName(selected), missing ? t("Missing file · awaiting reconnection") : ""].filter(Boolean).join(" · ")
      : t("No video selected");
    filename.title = filename.textContent;
    const block = blocked();
    const changed = selected !== saved && guideSourceKey(selected) !== guideSourceKey(saved);
    references.disabled = pick.disabled = Boolean(block);
    references.title = pick.title = confirm.title = block;
    confirm.disabled = !selected || unsupported || missing || Boolean(block) || (active && !changed);
    if (remove) {
      remove.hidden = changed;
      if (remove.hidden) remove.cancelClear?.();
    }
  }
  function close() {
    if (controller.signal.aborted) return;
    observer.disconnect();
    controller.abort();
    remove?.cancelClear?.();
    unmount();
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  }
  refresh();
  (references.disabled ? cancel : references).focus({ preventScroll: true });
}
