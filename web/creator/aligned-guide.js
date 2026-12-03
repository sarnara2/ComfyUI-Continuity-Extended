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

export { activeAlignedGuide };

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

export function alignedGuideOffButton(card, onCommit, { separateFilename = false, canEdit = () => true } = {}) {
  const asset = activeAlignedGuide(card);
  if (!asset) return null;
  const name = videoName(asset);
  const displayedFile = asset.filename;
  const canChange = () => canEdit() && activeAlignedGuide(card)?.filename === displayedFile;
  const action = t("Turn off BFS Swap Mode");
  const off = el("button", { class: "mmc-pill mmc-aligned-guide-active", type: "button",
    title: `${action} · ${name}`, "aria-label": `${action} · ${name}`, "aria-pressed": true,
    onclick: (event) => {
      event.stopPropagation();
      if (canChange() && setAlignedGuide(card, false)) onCommit();
    } }, [icon("video", 13), el("span", { text: separateFilename ? t("BFS Swap Mode") : t("BFS Swap Mode · {name}", { name }) })]);
  const remove = clearButton({
    compact: true, glyph: "close", written: true, labelText: "Remove guide video from card",
    confirmText: "Click again to remove the guide video", what: t("Remove guide video from card") + " · " + name,
    getOwner: () => activeAlignedGuide(card), getValue: () => activeAlignedGuide(card),
    run: () => { if (canChange() && removeAlignedGuide(card)) onCommit(); },
  });
  remove.classList.add("mmc-guide-remove");
  remove.addEventListener("click", event => event.stopPropagation());
  return el("span", { class: "mmc-guide-binding" }, [off, remove]);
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
  const blocked = guideBlock(card, piece, index, pass);
  const locked = !canEdit();
  const title = t("BFS Swap Mode");
  const open = (event) => {
    event.stopPropagation();
    if (!canEdit() || guideBlock(card, piece, index)) return;
    chooseAlignedGuide({ card, piece, anchor: event.currentTarget, aspect: typeof aspect === "function" ? aspect() : aspect,
      canApply: () => piece.segments[index] === card && canEdit() && !guideBlock(card, piece, index), onCommit });
  };
  const toggle = active && !locked ? alignedGuideOffButton(card, onCommit, { separateFilename, canEdit }) : el("button", {
    type: "button", class: "mmc-pill", disabled: locked || Boolean(blocked), title: blocked || title,
    "aria-pressed": Boolean(active), onclick: open,
  }, [icon("video", 13), active && !separateFilename ? t("BFS Swap Mode · {name}", { name: videoName(active) }) : title]);
  return el("div", { class: "mmc-aligned-guide-controls" }, [toggle,
    ...(active && !locked ? [el("button", { type: "button", class: "mmc-pill", onclick: open,
      disabled: Boolean(blocked), title: blocked, text: t("Change video") })] : []),
  ]);
}

function chooseAlignedGuide({ card, piece, anchor, aspect, canApply, onCommit }) {
  let selected = card.aligned_guide?.asset ?? null;
  let registeredKey = null;
  const title = t("BFS Swap Mode");
  const owner = projectOwner(anchor);
  const controller = new AbortController();
  const filename = el("span", { class: "mmc-aligned-guide-file", "aria-live": "polite" });
  const referenceLabel = t("Project reference videos");
  const current = () => !controller.signal.aborted && anchor.isConnected && canApply();
  const findRegistered = key => registeredGuideVideos(piece).flatMap(group => group.videos)
    .find(({ asset }) => guideSourceKey(asset) === key)?.asset;
  const references = el("button", { class: "mmc-pill", type: "button", "aria-haspopup": "dialog",
    "aria-expanded": false, onclick: () => {
    if (!current() || references.getAttribute("aria-expanded") === "true") return;
    references.setAttribute("aria-expanded", "true");
    openGuideVideoGallery({ groups: registeredGuideVideos(piece), selected, anchor: references,
      signal: controller.signal, keyOf: guideSourceKey, isCurrent: current,
      choose: asset => {
        if (!current()) return false;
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
    pick.disabled = true;
    try {
      const [video] = await openPicker({ selectionPurpose: "segment-aligned-guide", kind: "video",
        kinds: ["video", "renders"], only: "video", single: true, aspect, projectOwner: owner,
        signal: controller.signal }) ?? [];
      if (!current() || video?.kind !== "video" || !video.path) return;
      selected = { kind: "video", filename: video.path, folder: video.folder, trim: video.trim, crop: video.crop };
      registeredKey = null;
      refresh();
      revealContent(filename);
    } finally {
      if (!controller.signal.aborted) {
        pick.disabled = false;
        pick.focus({ preventScroll: true });
      }
    }
  } }, [icon("folder", 13), t("File explorer")]);
  const cancel = el("button", { class: "mmc-pill", type: "button", text: t("Cancel"), onclick: close });
  const confirm = el("button", { class: "mmc-pill mmc-aligned-guide-confirm", type: "button",
    text: activeAlignedGuide(card) ? t("Apply") : t("Enable BFS Swap Mode"), onclick: () => {
      if (registeredKey) {
        selected = findRegistered(registeredKey);
        if (!selected) { registeredKey = null; refresh(); references.focus(); return; }
      }
      if (!guideVideo(selected) || missingProjectReference(selected.filename) || !current()
          || !setAlignedGuide(card, true, selected, piece)) return;
      close();
      onCommit();
    } });
  const panel = el("section", { class: "mmc-modal mmc-aligned-guide-dialog", role: "dialog",
    "aria-modal": true, "aria-label": title, onkeydown: (event) => {
      if (event.key !== "Tab") return;
      const last = confirm.disabled ? cancel : confirm;
      if (event.shiftKey && document.activeElement === references) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); references.focus(); }
    } }, [
    el("header", { class: "mmc-modal-head" }, [icon("video", 16), el("strong", { text: title })]),
    el("div", { class: "mmc-aligned-guide-copy" }, [
      el("p", { text: t("BFS uses the selected video from the first frame of every new render until you turn it off.") }),
      el("p", { text: t("Swap a face or character while keeping the original motion and framing. A walking guide can steer a sitting prompt toward walking. The effect depends on the prompt and model settings.") }),
      el("p", { class: "mmc-aligned-guide-recommended", text: t("Optimized for BFS Character Swap.") }),
      el("p", { text: t("Also recommended for character, head, and outfit swap LoRAs that support aligned guides.") }),
      el("div", { class: "mmc-aligned-guide-source" }, [filename, references, pick]),
    ]),
    el("footer", { class: "mmc-modal-foot" }, [cancel, confirm]),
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
    confirm.disabled = !selected || unsupported || missing;
  }
  function close() {
    if (controller.signal.aborted) return;
    observer.disconnect();
    controller.abort();
    unmount();
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  }
  refresh();
  references.focus({ preventScroll: true });
}
