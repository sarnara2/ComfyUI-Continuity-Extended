import { parseTimeline, serializeTimeline, parsePreStage, serializePreStage,
  migratePreStage, PRESTAGE_ARCHES, preStageSeedMode, upgradePreStageSampling, versionPreStageSampling } from "./state.js";
import { decodePreStageSnapshot, freshPreStageSnapshot, freshPreStageState } from "./prestage-snapshot.js";
import { equivalentProjectSnapshots } from "./project-session.js";
import { freshSeedWidgets, SEED_CONTROL } from "./sampling.js";
import { initializeSeamDefaults } from "./seam-defaults.js";

export { freshSeedWidgets };

// A fresh node receives a random seed. Identity and that random draw alone
// cannot identify an authored legacy workflow.
function authoredTimeline(raw) {
  const parsed = parseTimeline(JSON.stringify(raw));
  for (const card of parsed.segments) delete card.card_id;
  // Blank workflow formats have shipped with both routes and with an implicit
  // aspect source. They still count as empty when every other field is blank.
  if (!parsed.aspect_source) parsed.aspect_source = "pill";
  if (parsed.models.route === "auto") parsed.models.route = "ref2va";
  return serializeTimeline(parsed, { runtime: false });
}

const blankTimeline = authoredTimeline({});
const blankPreStage = serializePreStage(parsePreStage("{}"));

// The server can still own the original video-era PreStage block. Only project
// that saved source forward. Normalizing both sides would erase local-only
// edits to the retired block when deciding whether to clear a browser draft.
export function matchesLoadedProjectSnapshot(saved, captured) {
  if (equivalentProjectSnapshots(saved, captured)) return true;
  let wrapper, state;
  try {
    wrapper = typeof saved?.prestage === "string" ? JSON.parse(saved.prestage) : saved?.prestage;
    state = typeof wrapper?.blob === "string" ? JSON.parse(wrapper.blob) : wrapper?.blob;
  } catch { return false; }
  if (state?.version !== 1 || !PRESTAGE_ARCHES.includes(state.arch)) return false;
  const migrated = migratePreStage(state);
  const row = upgradePreStageSampling(state.arch, state.sampling);
  if (migrated === state && row === state.sampling) return false;
  const projected = { ...migrated };
  if (row !== state.sampling) projected.sampling = versionPreStageSampling(state.arch, row);
  // Migration builds a reference list even when the old request had no pictures.
  if (migrated !== state && !Object.hasOwn(state, "refs") && projected.refs?.length === 0) delete projected.refs;
  return equivalentProjectSnapshots({ ...saved, prestage: { ...wrapper, blob: projected } }, captured);
}

const authoredSeedMode = (widgets, initial = "fixed") => SEED_CONTROL.includes(widgets?.control_after_generate)
  && widgets.control_after_generate !== initial;

export function hasProjectWork(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return false;
  if (snapshot.translations || snapshot.director_job || authoredSeedMode(snapshot.sampling_widgets)) return true;
  if (snapshot.timeline && authoredTimeline(snapshot.timeline) !== blankTimeline) return true;
  const pre = decodePreStageSnapshot(snapshot.prestage);
  if (!pre) return false;
  const state = parsePreStage(pre.blob);
  if (pre.sheet || pre.locationLoras || pre.locationSeeds || pre.locationImageSettings
      || authoredSeedMode(pre.sampling, preStageSeedMode(state.arch))) return true;
  delete state.peer;
  const serialized = serializePreStage(state);
  return serialized !== blankPreStage && serialized !== serializePreStage(freshPreStageState());
}

export function captureSeedWidgets(widgets = {}) {
  const result = {};
  for (const key of ["seed", "control_after_generate"]) {
    const value = widgets[key]?.value;
    if (typeof value === "number" || typeof value === "string") result[key] = value;
  }
  return result;
}

export function restoreSeedWidgets(widgets, values) {
  if (!values) return;
  for (const key of ["seed", "control_after_generate"]) {
    const widget = widgets?.[key], value = values[key];
    if (!widget || widget.value === value || (typeof value !== "number" && typeof value !== "string")) continue;
    widget.value = value;
    widget.callback?.(value);
  }
}

export function blankProjectSnapshot() {
  const timeline = parseTimeline("{}");
  initializeSeamDefaults(timeline, timeline.segments[0]);
  return { timeline: JSON.parse(serializeTimeline(timeline, { runtime: false })),
    translations: null, prestage: freshPreStageSnapshot(), director_job: null,
    sampling_widgets: freshSeedWidgets() };
}
