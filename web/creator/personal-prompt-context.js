import { activeAlignedGuide, bfsSwapGalleryTargets, getAlignedGuideTag, preStageAngle,
  preStageCameraSource, preStageSourceAsset, thumbCrop } from "./state.js";
import { castFamily, STILL_ARCHES } from "./manifest.js";
import { missingProjectReference } from "./project-reference-status.js";

/** Read the receiving field's own citation namespace when Aa opens. */
export function personalPromptContext(box) {
  const hooks = box.hooks;
  const state = hooks.getState?.() ?? {};
  const imageFamily = STILL_ARCHES[state.arch];
  const imageEdit = imageFamily === "h3image";
  const guide = activeAlignedGuide(state);
  const mode = hooks.personalPromptMode ?? (guide ? "video" : imageEdit ? "image" : "generic");
  const pool = hooks.getPool?.() ?? state.pool ?? [];
  const members = hooks.getCast?.() ?? state.subjects ?? state.cast ?? [];
  const camera = imageEdit ? preStageCameraSource(state) : null;
  const source = imageEdit ? camera ?? preStageSourceAsset(state) : null;
  const images = state.assets ?? [];
  const blocked = new Set((hooks.getScreens?.() ?? state.screens ?? []).map(item => item.handle));
  if (imageEdit) {
    if (state.init?.filename) blocked.add("init");
    if (source?.handle) blocked.add(source.handle);
    const family = castFamily(imageFamily);
    for (const subject of members) if (subject.wears?.[family]?.send === "words") blocked.add(subject.handle);
  }
  const piece = hooks.personalPromptPiece?.() ?? (Array.isArray(state.segments) ? state : null);
  const card = { assets: images, pool, cast: members };
  const sourceCrop = source && thumbCrop(source);
  const isOriginal = (target) => source && target.filename === source.filename
    && ["x", "y", "w", "h", "turn", "mirror"].every((key) => target.crop?.[key] === sourceCrop?.[key]);
  const targets = bfsSwapGalleryTargets(piece, card, missingProjectReference)
    .filter(target => !target.unavailable && !blocked.has(target.tag.slice(1)) && !isOriginal(target));
  const guideTag = guide && getAlignedGuideTag(piece ?? {assets:pool}, state);
  const swapContext = { mode, targets, ...(guideTag ? {guideTag} : {}) };
  const original = guide ?? source;
  return { swapContext, signature: JSON.stringify([swapContext, state.arch, original?.handle,
    original?.filename, original?.crop, original?.trim, camera && preStageAngle(camera)]) };
}
