import { api } from "../../../scripts/api.js";
import { t } from "./i18n.js";

const OPTIONS = ["hidden", "withoutThumbnails"];
const VIEWS = ["large", "small", "details"];
const ID = /^[a-z0-9-]{1,64}$/i;

function galleryPrefix() {
  const scope = api.api_base ?? globalThis.location?.pathname ?? "";
  return `continuity-project-gallery-v1:${encodeURIComponent(scope)}:${encodeURIComponent(api.user ?? "")}:`;
}

/** The chooser's presentation preferences for this browser and ComfyUI user. */
export function loadProjectGallery() {
  const state = { hidden: new Set(), withoutThumbnails: new Set() };
  const prefix = galleryPrefix();
  try {
    const storage = globalThis.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const [option, id] = key.slice(prefix.length).split(":");
      if (OPTIONS.includes(option) && ID.test(id ?? "") && storage.getItem(key) === "1") {
        state[option].add(id);
      }
    }
  } catch { /* The project list remains readable if its display preferences are unavailable. */ }
  return state;
}

export function setProjectGalleryOption(id, option, enabled) {
  if (!OPTIONS.includes(option) || typeof id !== "string" || !ID.test(id)) {
    throw new Error(t("Could not save edits"));
  }
  const key = `${galleryPrefix()}${option}:${id}`;
  try {
    if (enabled) globalThis.localStorage.setItem(key, "1");
    else globalThis.localStorage.removeItem(key);
  } catch {
    throw new Error(t("Could not save edits"));
  }
}

export function loadProjectGalleryMode() {
  try {
    const view = globalThis.localStorage.getItem(`${galleryPrefix()}view`);
    if (VIEWS.includes(view)) return view;
  } catch { /* Apply the default view if its preference is unavailable. */ }
  return "large";
}

export function setProjectGalleryMode(view) {
  if (!VIEWS.includes(view)) return;
  try { globalThis.localStorage.setItem(`${galleryPrefix()}view`, view); }
  catch { /* View mode can still be changed for the current chooser. */ }
}
