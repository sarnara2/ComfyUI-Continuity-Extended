// A managed render and an older ComfyUI output can share a relative name.
// Their annotations keep the saved references and browser URLs distinct.
export function parseMediaPath(value) {
  const text = String(value ?? "");
  const annotation = /^(.*?)\s+\[(input|output|continuity-output|temp)\]$/i.exec(text);
  const scope = annotation?.[2].toLowerCase() ?? "input";
  return {
    path: annotation?.[1] ?? text,
    type: scope === "continuity-output" ? "output" : scope,
    managed: scope === "continuity-output",
  };
}

export function outputReference({ filename, subfolder, type = "output", continuity_output = false }) {
  const path = [subfolder, filename].filter(Boolean).join("/");
  return `${path} [${continuity_output === true ? "continuity-output" : type || "output"}]`;
}

// Frozen shelves in the legacy relocation manifest, also used by the old
// backend's media view route. These are file addresses that predate families.
const LEGACY_INPUT_SHELVES = ["continuity"];
const LEGACY_SHEET_SHELF = "minimax_sheets";
const PREVIOUS_SHEET_SHELF = "minimax_h3/sheets_image";
const MANAGED_SHEET_SHELF = "minimax_h3/sheets_image_subject_object";
const LEGACY_OUTPUT_SHELVES = ["continuity", "minimax", LEGACY_SHEET_SHELF];

export function isLegacyMediaPath({ path, type, managed }) {
  if (managed) return false;
  const separator = path.indexOf("/");
  if (separator < 0) return false;
  const shelves = type === "output" ? LEGACY_OUTPUT_SHELVES : LEGACY_INPUT_SHELVES;
  return shelves.includes(path.slice(0, separator).toLowerCase());
}

export function isSheetOutputFolder(subfolder, { managed = false } = {}) {
  if (subfolder === MANAGED_SHEET_SHELF || subfolder === PREVIOUS_SHEET_SHELF) return managed;
  const shelf = [LEGACY_SHEET_SHELF, PREVIOUS_SHEET_SHELF, MANAGED_SHEET_SHELF].find(name => subfolder.startsWith(`${name}/`));
  if (!shelf) return false;
  const names = subfolder.slice(shelf.length + 1).split("/");
  return names.length <= 2 && names.every(name => /^[A-Za-z0-9_-]+$/.test(name));
}

export function managedSheetFolder(subfolder, managed = false) {
  const prior = managed ? PREVIOUS_SHEET_SHELF : LEGACY_SHEET_SHELF;
  return subfolder === prior || subfolder.startsWith(`${prior}/`)
    ? MANAGED_SHEET_SHELF + subfolder.slice(prior.length) : null;
}
