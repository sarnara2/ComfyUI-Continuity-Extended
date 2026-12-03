import * as S from "./state.js";
import { uiSetting } from "./api.js";
import { DEFAULT_STILL_ARCH } from "./manifest.js";
import { freshSeedWidgets } from "./sampling.js";

/** An explicitly new editor uses the machine preference, never a legacy parser. */
export function freshPreStageState() {
  const state = S.emptyPreStage();
  const arch = uiSetting("prestage_default_arch", null);
  if (!S.PRESTAGE_ARCHES.includes(arch) || arch === state.arch) return state;
  const canvas = S.preStageCanvas(arch);
  const allowed = S.stillRowFields(arch);
  const native = S.preStageSampling(arch)?.row ?? S.PRESTAGE_BASE_ROW[arch] ?? {};
  const sampling = Object.fromEntries(Object.entries(native).filter(([key]) => Object.hasOwn(allowed, key)));
  return { ...state, arch, aspect: canvas.default_aspect, short_edge: canvas.max_short_edge,
    sampling: S.parseSampling(sampling) };
}

export function freshPreStageSnapshot() {
  const state = freshPreStageState();
  return state.arch === DEFAULT_STILL_ARCH ? null
    : JSON.stringify({ blob: S.serializePreStage(state), sampling: freshSeedWidgets(S.preStageSeedMode(state.arch)) });
}

// The workflow stash and project snapshot use the same representation, with
// the seed widget and sheet metadata alongside the authored PreStage blob.
export function capturePreStageSnapshot(node) {
  const state = node?.mmcBody?.state;
  if (!state) return null;
  const sampling = {};
  const widgets = new Map((node.widgets ?? []).map(widget => [widget.name, widget]));
  // Some ComfyUI frontends attach the seed mode only as a linked widget.
  const control = node.mmcBody.samplingWidgets?.control_after_generate;
  if (control) {
    widgets.delete(control.name);
    widgets.set("control_after_generate", control);
  }
  for (const [name, widget] of widgets) {
    if (name === "prestage_data") continue;
    if (["string", "number", "boolean"].includes(typeof widget.value)) sampling[name] = widget.value;
  }
  return JSON.stringify({ blob: S.serializePreStage(state), sampling,
    ...(node.properties?.continuity_sheet ? { sheet: node.properties.continuity_sheet } : {}),
    ...(node.properties?.continuity_location_image_settings ? { locationImageSettings: node.properties.continuity_location_image_settings } : {}),
    ...(node.properties?.continuity_location_seeds ? { locationSeeds: node.properties.continuity_location_seeds } : {}),
    ...(node.properties?.continuity_location_loras ? { locationLoras: node.properties.continuity_location_loras } : {}) });
}

export function decodePreStageSnapshot(value) {
  try {
    const decoded = typeof value === "string" ? JSON.parse(value) : value;
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return null;
    if (!Object.hasOwn(decoded, "blob")) {
      // Early project snapshots contained only the PreStage state.
      return { blob: typeof value === "string" ? value : JSON.stringify(value), sampling: {} };
    }
    const { blob, sampling, sheet, locationLoras, locationSeeds, locationImageSettings } = decoded;
    const serialized = blob && typeof blob === "object" && !Array.isArray(blob) && blob.version === 1
      ? JSON.stringify(blob) : blob;
    if (typeof serialized !== "string") return null;
    return { blob: serialized, sampling: sampling && typeof sampling === "object" ? sampling : {}, sheet,
      ...(locationImageSettings && typeof locationImageSettings === "object" && !Array.isArray(locationImageSettings) ? { locationImageSettings } : {}),
      ...(locationSeeds && typeof locationSeeds === "object" && !Array.isArray(locationSeeds) ? { locationSeeds } : {}),
      ...(locationLoras && typeof locationLoras === "object" && !Array.isArray(locationLoras) ? { locationLoras } : {}) };
  } catch {
    return null;
  }
}

export function restorePreStageSnapshot(node, value, ownerId) {
  const body = node?.mmcBody;
  if (!body) return;
  const decoded = decodePreStageSnapshot(value);
  const state = decoded ? S.parsePreStage(decoded.blob) : freshPreStageState();
  state.peer = ownerId;
  node.properties ??= {};
  if (decoded?.sheet) node.properties.continuity_sheet = structuredClone(decoded.sheet);
  else delete node.properties.continuity_sheet;
  if (decoded?.locationImageSettings) node.properties.continuity_location_image_settings = structuredClone(decoded.locationImageSettings);
  else delete node.properties.continuity_location_image_settings;
  if (decoded?.locationSeeds) node.properties.continuity_location_seeds = structuredClone(decoded.locationSeeds);
  else delete node.properties.continuity_location_seeds;
  if (decoded?.locationLoras) node.properties.continuity_location_loras = structuredClone(decoded.locationLoras);
  else delete node.properties.continuity_location_loras;
  const saved = decoded?.sampling ?? {};
  const values = { ...freshSeedWidgets(S.preStageSeedMode(state.arch)), ...saved };
  for (const [name, item] of Object.entries(values)) {
    if (name === "prestage_data" || !["string", "number", "boolean"].includes(typeof item)) continue;
    const widget = body.samplingWidgets?.[name] ?? node.widgets?.find((candidate) => candidate.name === name);
    if (!widget) continue;
    widget.value = item;
    widget.callback?.(item);
  }
  body.setState(state);
}
