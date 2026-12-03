import { el } from "./dom.js";
import { t } from "./i18n.js";

const PROJECT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const REFERENCE = /^project-ref:([0-9a-f-]+)\/[0-9a-f]{64}\/[^/\\\x00-\x1f]+$/;
const states = new Map(), readouts = new WeakMap();

function referenceProject(path) {
  const id = typeof path === "string" ? REFERENCE.exec(path)?.[1] : null;
  return id && PROJECT_ID.test(id) ? id : null;
}

function stateFor(id) {
  let state = states.get(id);
  if (!state) {
    state = { present: new Set(), missing: new Set(), complete: false, serial: 0, request: null };
    states.set(id, state);
  }
  return state;
}

export function missingProjectReference(path) {
  const state = states.get(referenceProject(path));
  return Boolean(state && (state.missing.has(path) || state.complete && !state.present.has(path)));
}

function repaint(id) {
  for (const node of globalThis.document?.querySelectorAll("[data-mmc-project-reference-state]") ?? []) {
    const entry = readouts.get(node);
    if (entry?.owners.has(id)) entry.paint();
  }
}

function noteFiles(id, paths, present) {
  if (!PROJECT_ID.test(id ?? "") || !Array.isArray(paths)) return;
  const own = paths.filter(path => referenceProject(path) === id);
  if (!own.length) return;
  const state = stateFor(id);
  state.serial++;
  for (const path of own) {
    if (present) { state.missing.delete(path); state.present.add(path); }
    else { state.present.delete(path); state.missing.add(path); }
  }
  repaint(id);
}

export const noteDeletedProjectReferences = (id, paths) => noteFiles(id, paths, false);
export const notePresentProjectReferences = (id, paths) => noteFiles(id, paths, true);

export function refreshProjectReferenceStatus(id, fetchListing) {
  if (!PROJECT_ID.test(id ?? "")) return;
  const state = stateFor(id), serial = state.serial;
  if (state.request?.serial === serial) return state.request.promise;
  const promise = Promise.resolve().then(fetchListing).then(listing => {
    // An import/delete after this request started is newer than its listing.
    if (state.serial !== serial || !Array.isArray(listing?.assets)) return;
    const present = new Set(listing.assets.map(asset => asset?.path).filter(path => referenceProject(path) === id));
    state.complete = listing.truncated !== true;
    state.present = present;
    for (const path of present) state.missing.delete(path);
    if (Array.isArray(listing.missing_reference_paths)) {
      for (const path of listing.missing_reference_paths) {
        if (referenceProject(path) === id) state.missing.add(path);
      }
    }
    repaint(id);
  }).catch(() => {
    // Failed or unsupported inventory requests cannot confirm missing files.
  }).finally(() => {
    if (state.request?.promise === promise) state.request = null;
  });
  state.request = { serial, promise };
  return promise;
}

export function watchProjectReferenceReadout(node, filenames, paint) {
  const owners = new Set(filenames.map(referenceProject).filter(Boolean));
  if (owners.size) {
    node.setAttribute("data-mmc-project-reference-state", "");
    readouts.set(node, { owners, paint });
  }
  paint();
  return node;
}

export function projectReferenceBadge(...filenames) {
  if (!filenames.some(referenceProject)) return null;
  const label = el("span", { class: "mmc-project-reference-pending", role: "status",
    text: t("Missing file · awaiting reconnection"),
    title: t("Restore the file to use this saved reference again."),
  });
  return watchProjectReferenceReadout(label, filenames, () => {
    label.hidden = !filenames.some(missingProjectReference);
  });
}
