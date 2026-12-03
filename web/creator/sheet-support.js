// Payload and file bookkeeping for the optional Builder adapter; no generation logic.
import { isSheetOutputFolder, managedSheetFolder, outputReference } from "./output-path.js";

export const SHEET_VERSION = 1;
export const IMAGE_SHEET_VERSION = 2;
export const copySheet = (value) => JSON.parse(JSON.stringify(value));

// PreStage keeps a separate set of weight slots for each image family.
export function preStageSheetModels(state) {
  const h3 = state?.models?.minimax;
  const files = {};
  for (const key of ["model", "clip", "vae"]) {
    if (typeof h3?.[key] === "string" && h3[key].trim()) files[key] = h3[key].trim();
  }
  return files;
}

export function sheetState(properties) {
  const saved = properties.continuity_sheet;
  if (saved?.version === SHEET_VERSION && saved.sheet_data && typeof saved.sheet_data === "object"
      && !Array.isArray(saved.sheet_data)) {
    return saved;
  }
  const state = {
    version: SHEET_VERSION,
    title: "",
    sheet_data: { version: 1, refs: { pictures: [], videos: [], audios: [] }, cells: [],
                  globalPrompt: "", negativePrompt: "", render: {} },
    settings: {}, models: {}, history: [], active: null,
  };
  properties.continuity_sheet = state;
  // Read back the canonical host value: ComfyUI may wrap node properties in Vue.
  return properties.continuity_sheet;
}

/** Keep the old Builder archive intact while starting a native image sheet. */
export function imageSheetState(properties) {
  const saved = properties.continuity_sheet;
  if (saved?.version === IMAGE_SHEET_VERSION) return saved;

  const legacy = saved && typeof saved === "object" && !Array.isArray(saved) ? copySheet(saved) : null;
  const pictures = legacy?.sheet_data?.refs?.pictures;
  const picture = Array.isArray(pictures) ? pictures.find(row => row?.enabled !== false
    && typeof (row?.imageFile ?? row?.file) === "string" && (row.imageFile ?? row.file)) : null;
  const nameOf = run => typeof run?.name === "string" && run.name;
  const legacyRun = run => ({ ...run, engine: "legacy" });
  const active = nameOf(legacy?.active) && typeof legacy.active.prompt_id === "string" && legacy.active.prompt_id
    ? legacyRun(legacy.active) : null;
  const last = typeof legacy?.last_run === "string" ? legacy.last_run : active?.name;
  const history = (Array.isArray(legacy?.history) ? legacy.history : []).filter(nameOf).map(legacyRun);
  for (const name of [last, active?.name]) {
    if (name && !history.some(run => run.name === name)) history.push({ name, engine: "legacy" });
  }
  properties.continuity_sheet = {
    version: IMAGE_SHEET_VERSION,
    reference: picture?.imageFile ?? picture?.file ?? "",
    crop: null, padding: 0,
    settings: { ...(typeof legacy?.title === "string" && legacy.title ? { title: legacy.title } : {}) },
    models: {}, history, active,
    ...(last ? { last_run: last } : {}),
    ...(legacy ? { legacy } : {}),
  };
  return properties.continuity_sheet;
}

export function fillSheetDefaults(state, capabilities) {
  state.settings = { ...(capabilities.defaults ?? {}), ...(state.settings ?? {}) };
  state.models = { ...(capabilities.model_defaults ?? {}), ...(state.models ?? {}) };
  state.history ??= [];
  state.sheet_data.refs ??= {};
  state.sheet_data.render ??= {};
  for (const group of ["pictures", "videos", "audios"]) state.sheet_data.refs[group] ??= [];
}

// A preset comes from the installed plugin. Unknown payload fields are retained.
export function applySheetPreset(state, preset) {
  const payload = state.sheet_data;
  payload.render = { ...(payload.render ?? {}), ...(preset.render ?? {}) };
  payload.sheet = { ...(payload.sheet ?? {}), ...(preset.sheet ?? {}) };
  state.settings = { ...state.settings, ...(preset.widgets ?? {}) };
  const keys = { layout: "sheet_layout", columns: "sheet_columns", aspect: "sheet_aspect", shortEdge: "sheet_short_edge" };
  for (const [key, widget] of Object.entries(keys)) {
    if (preset.sheet?.[key] !== undefined) state.settings[widget] = preset.sheet[key];
  }
  if (preset.render?.singlePass !== undefined) state.settings.single_pass = preset.render.singlePass;
  // Settings-only presets send build: {}; they must not reset authored choices.
  for (const [axis, values] of Object.entries(preset.build ?? {})) {
    if (Array.isArray(values) && values.length) {
      payload.build ??= {};
      payload.build[axis] = copySheet(values);
    }
  }
  if (preset.cells) payload.cells = copySheet(preset.cells);
  if (preset.kind === "suite") {
    payload.render.suite = [...(preset.boards ?? [])];
    payload.render.layoutPreset = preset.id;
  } else if (preset.kind === "layout") {
    payload.render.suite = [];
    payload.render.layoutPreset = preset.id;
  } else payload.render.preset = preset.id;
}

export function sheetFile(url, base = "http://localhost/") {
  if (!url) return null;
  let origin, parsed;
  try { origin = new URL(base); parsed = new URL(url, origin); }
  catch { return null; }
  if (parsed.origin !== origin.origin || !parsed.pathname.endsWith("/view")) return null;
  const filename = parsed.searchParams.get("filename");
  const subfolder = parsed.searchParams.get("subfolder") ?? "";
  const type = parsed.searchParams.get("type") ?? "output";
  const managed = parsed.searchParams.get("scope") === "managed";
  if (!filename || type !== "output" || !/\.png$/i.test(filename)
      || /[\\/:*?<>|\x22\u0000-\u001f]/.test(filename) || !isSheetOutputFolder(subfolder, { managed })) return null;
  return { filename, subfolder, type: "output", kind: "image",
    ...(managed ? { continuity_output: true } : {}) };
}

export function sheetCastFile(file) {
  return { filename: outputReference(file), kind: "image" };
}

export function managedSheetUrl(value, files, base) {
  const legacy = sheetFile(value, base);
  const subfolder = legacy && managedSheetFolder(legacy.subfolder, legacy.continuity_output === true);
  if (!subfolder) return value;
  const file = files.find(item => item.continuity_output === true && item.filename === legacy.filename && item.subfolder === subfolder);
  if (!file) return value;
  const url = new URL(value, base);
  if (!url.pathname.endsWith("/continuity/output/view")) {
    url.pathname = url.pathname.slice(0, -"/view".length) + "/continuity/output/view";
  }
  url.searchParams.set("subfolder", subfolder);
  url.searchParams.set("scope", "managed");
  return url.href;
}

export function rememberSheetRun(state, name, engine = null) {
  state.history = [{ name, at: Date.now(), ...(engine ? { engine } : {}) },
    ...state.history.filter((run) => run.name !== name)];
  if (state.version === SHEET_VERSION) state.history = state.history.slice(0, 40);
  state.last_run = name;
}
