// Every word this UI says, said in the viewer's language.
//
// A fresh install follows ComfyUI's `Comfy.Locale`, then the browser's language
// when that store has no answer. A viewer can choose this node's UI language
// separately in Interface preferences. That choice changes lookup only: it
// never writes ComfyUI's locale, authored prompts or model-language settings.
//
// The key *is* the English sentence. Not `settings.done` or `editor.addImage`:
// the string the code always carried, looked up verbatim in a per-language
// dictionary. Three things fall out of that. A key with no translation shows
// the English rather than a bare `settings.done` token, so a half-finished
// dictionary degrades to the UI this pack always had. The dictionaries under
// `locales/` read as English → translation pairs a native speaker can review
// without the source open. And the code stays legible — `t("Add image")` says
// what the button says, where a key would say only where to look it up.
//
// The cost of that choice is a contract: the English string in the code and the
// key in the dictionary must match to the character. Editing a sentence here
// orphans its translations until the dictionaries catch up — which is the
// honest outcome, since the old translation described a sentence that no
// longer exists.
//
// Interpolation is `{name}` slots filled from a params object, not template
// literals — `t("Really delete {count}?", { count })` — because word order is
// the one thing a translation must be free to change, and a string already
// glued together leaves it nowhere to move.
//
// Translated at the moment of rendering, never at module load: these modules
// are imported while the app is still booting, before the setting store has
// answered, and a constant translated then would be English forever. The
// lookup is a map hit per call, which is nothing against building a DOM node.

// The app is read off `globalThis` rather than imported from scripts/app.js —
// deliberately. Half the pack's modules are imported standalone by the mirror
// tests (outputs.js against outputs.py, canvas.js against canvas.py), where
// ComfyUI's modules do not exist and a static import anywhere in the chain
// would be the one thing that breaks them. The frontend has published itself
// as `window.app` for years; where nothing has, t() speaks English.
import { ja } from "./locales/ja.js";
import { ko } from "./locales/ko.js";
import { zh } from "./locales/zh.js";

// `zh` answers for zh-TW too until someone contributes a Traditional
// dictionary — Simplified is the wrong script for Taiwan, but it is nearer
// than English.
const DICTIONARIES = { ja, ko, zh, "zh-TW": zh };

// Labels of explicit languages are native names so the way back stays legible
// after a viewer chooses an unfamiliar language. `auto` alone is translated.
export const UI_LOCALES = Object.freeze([
  { id: "auto", label: "Follow system" },
  { id: "en", label: "English" },
  { id: "ko", label: "한국어" },
  { id: "ja", label: "日本語" },
  { id: "zh", label: "简体中文" },
].map(Object.freeze));

let selectedLocale = "auto";
const localeViews = new Set();

/** Explicit UI owners only. Authored text is never searched or translated.
 * Weak references let detached controls disappear without global DOM hooks. */
export function watchUiLocale(view) {
  const entry = { view: new WeakRef(view), locale: uiLocale() };
  localeViews.add(entry);
  return () => localeViews.delete(entry);
}

/** Called by the preferences owner. Unknown/missing values keep auto safe. */
export function setUiLocale(value) {
  selectedLocale = UI_LOCALES.some(entry => entry.id === value) ? value : "auto";
  const locale = uiLocale();
  for (const entry of [...localeViews]) {
    const view = entry.view.deref();
    if (!view) { localeViews.delete(entry); continue; }
    if (entry.locale === locale) continue;
    entry.locale = locale;
    try { view.refreshLocale(); }
    catch (error) { console.warn("Continuity UI language refresh failed", error); }
  }
  return selectedLocale;
}

/** Effective supported language, shared with tools that have a small catalog.
 *  Read per call: when auto is selected a ComfyUI locale change still follows. */
export function uiLocale() {
  if (selectedLocale !== "auto") return selectedLocale;
  let locale;
  try {
    locale = globalThis.app?.extensionManager?.setting?.get?.("Comfy.Locale");
  } catch {
    locale = null;
  }
  locale ||= (typeof navigator !== "undefined" && navigator.language) || "en";
  if (typeof locale !== "string") return "en";
  const language = locale.split("-")[0];
  return Object.hasOwn(DICTIONARIES, language) ? language : "en";
}

/** The chosen dictionary, or null for the English source wording. */
function dictionary() {
  return DICTIONARIES[uiLocale()] ?? null;
}

const localizedWording = new WeakMap();

/** Diagnostics may arrive as an English key or an already translated UI message. */
export function hasUiWording(text) {
  if (Object.hasOwn(ko, text)) return true;
  const catalog = dictionary();
  if (!catalog) return false;
  if (!localizedWording.has(catalog)) localizedWording.set(catalog, new Set(Object.values(catalog)));
  return localizedWording.get(catalog).has(text);
}

/**
 * The one gate every user-facing string walks through.
 *
 * @param {string} text    the English string, verbatim — it is also the key
 * @param {object} [params] values for `{name}` slots, filled after lookup so
 *                          the translation orders them as its grammar wants
 */
export function t(text, params) {
  const catalog = dictionary();
  const translated = catalog && Object.hasOwn(catalog, text) ? catalog[text] : text;
  if (!params) return translated;
  return translated.replace(/\{(\w+)\}/g, (slot, name) =>
    Object.hasOwn(params, name) ? String(params[name]) : slot);
}
