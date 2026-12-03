// Read-only material for a Technique draft. A context belongs to one prompt
// owner; matching tag names in another card are not interchangeable assets.
import { subjectFiles, takes } from "./state.js";
const castOnly = asset => asset?.reference_owner === "cast" && (!asset.role || asset.role === "reference");

const supportedHandle = value => typeof value === "string"
  && /^(?:[A-Za-z]+-\d+|[A-Za-z][A-Za-z0-9_]*)$/.test(value);
const rows = value => Array.isArray(value) ? value : [];
const copyRows = value => rows(value).filter(row => row && typeof row === "object").map(row => ({ ...row }));
const thumbnail = asset => asset?.filename && ["image", "video", "audio"].includes(asset.kind)
  ? { ...asset } : null;
const pictureFor = assets => assets.find(asset => asset.kind === "image" && asset.filename)
  ?? assets.find(asset => thumbnail(asset));
// A cast member can cite a panel of a composite. Its portrait is that panel's
// source image, not another card's identically named attachment.
function namedAsset(assets, handle) {
  for (const asset of assets) {
    if (asset.handle === handle) return asset;
    const panel = rows(asset.panels).find(row => row?.handle === handle);
    if (panel) return { ...panel, kind: "image" };
  }
  return null;
}
function screenThumbnail(screen, current, catalog) {
  const compiled = catalog?.unique?.(screen.handle)?.assets ?? [];
  const known = compiled.find(asset => asset.filename === screen.file);
  if (thumbnail(known)) return thumbnail(known);
  const content = current.screens.find(row => row.handle === screen.handle)?.content;
  if (content?.filename === screen.file && thumbnail(content)) return thumbnail(content);
  if (!screen.file) return null;
  const path = String(screen.file).replace(/\s+\[[^\]]+\]$/, "");
  const kind = /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(path) ? "image"
    : /\.(mp4|webm|mov|mkv)$/i.test(path) ? "video" : null;
  return thumbnail({ filename: screen.file, kind, handle: screen.handle });
}

export function techniqueContext({ id, getState, getCast, getCastAssets, getPool, getScreens,
  attachBlocked = () => null, attachedScope = "card", attachedLabel, finalCatalog = null }) {
  const state = () => {
    const current = getState?.() ?? {};
    return { prompt: String(current.prompt ?? ""),
      assets: copyRows(current.assets), screens: copyRows(current.screens) };
  };
  const cast = () => copyRows(getCast?.()).filter(row => supportedHandle(row.handle));
  const pool = () => copyRows(getPool?.());
  const screens = () => copyRows(getScreens?.()).filter(row => supportedHandle(row.handle));
  const readable = handle => {
    // Compiled previews can combine card-local aliases. Only an alias with a
    // single current-pass binding is offered; never choose one by its name.
    const catalog = finalCatalog?.();
    return !catalog || Boolean(catalog.unique?.(handle));
  };
  const bindings = () => {
    const current = state(), attached = current.assets, catalog = finalCatalog?.();
    const inherited = attachBlocked("reference") ? [] : pool();
    // Cast references belong to the piece; a card-local alias with the same
    // spelling must not supply that member's portrait in the target picker.
    const castFiles = getCastAssets?.();
    const allAssets = castFiles == null ? [...pool(), ...attached] : copyRows(castFiles);
    const result = cast().filter(row => readable(row.handle)).map(subject => {
      // Final-prompt subjects deliberately have no source `from` aliases.
      // Their exact pass binding already carries the files it really reads.
      const files = catalog ? copyRows(catalog.unique?.(subject.handle)?.assets)
        : subjectFiles(subject).map(handle => namedAsset(allAssets, handle)).filter(Boolean);
      const picture = pictureFor(files);
      return { id: `${id}:cast:${subject.handle}`, handle: subject.handle, label: `@${subject.handle}`,
        kind: "cast", scope: "cast", takes: subject.takes ?? "person", mediaKind: picture?.kind ?? null,
        filename: picture?.filename ?? null, thumbnail: thumbnail(picture), description: subject.description ?? "" };
    });
    // A local asset shadows an inherited alias in this card, matching the
    // existing @ picker. Other cards never enter this candidate collection.
    const seen = new Set(attached.map(asset => asset.handle));
    const references = [
      ...attached.map(asset => ({ asset, scope: attachedScope })),
      ...inherited.filter(asset => !seen.has(asset.handle)).map(asset => ({ asset, scope: "piece" })),
    ];
    const added = new Set();
    for (const { asset, scope } of references) {
      if (!supportedHandle(asset.handle) || castOnly(asset) || !readable(asset.handle)
          || added.has(asset.handle)) continue;
      added.add(asset.handle);
      result.push({ id: `${id}:${scope}:${asset.handle}`, handle: asset.handle, label: `@${asset.handle}`,
        kind: "reference", scope, takes: takes(asset), mediaKind: asset.kind ?? null,
        filename: asset.filename ?? null, thumbnail: thumbnail(asset),
        description: asset.description ?? "", muted: asset.enabled === false });
    }
    for (const screen of screens()) {
      if (!readable(screen.handle) || added.has(screen.handle)) continue;
      added.add(screen.handle);
      result.push({ id: `${id}:screen:${screen.handle}`, handle: screen.handle, label: `@${screen.handle}`,
        kind: "screen", scope: "card", takes: "object", mediaKind: "screen",
        filename: screen.file ?? null, thumbnail: screenThumbnail(screen, current, catalog),
        description: screen.label ?? "" });
    }
    return result;
  };
  return {
    bindings,
    previewHooks: () => ({ citationOnly: true,
      getState: () => { const current = state(); return { ...current,
        assets: current.assets.filter(row => readable(row.handle)) }; },
      getCast: () => cast().filter(row => readable(row.handle)),
      getPool: () => pool().filter(row => readable(row.handle)),
      getScreens: () => screens().filter(row => readable(row.handle)),
      attachBlocked, attachedLabel, finalCatalog,
    }),
  };
}
