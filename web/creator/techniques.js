import { unwrapTechniques } from "./technique-syntax.js";
// A read-only catalogue until the user explicitly applies the editable preview.
// Source prose is text, never HTML. Browsing cannot replace a preset, audio,
// references, seam state, or another prompt field behind the active editor.
import { el, icon, mountOverlay } from "./dom.js";
import { t, uiLocale } from "./i18n.js";
import { buildTechniqueText, createTechniqueDraft, updateTechniqueDraft, setTechniqueDraftValue,
  listTechniquePlaceholders, techniqueTextWarnings } from "./technique-text.js";
import { PromptBox } from "./prompt.js";
import { installTechniqueStyles } from "./technique-styles.js";
import { openTechniqueTargetPicker } from "./technique-target-picker.js";
import { LoraThumbnails } from "./lora-thumbnails.js";

const DATA_ROOT = new URL("./techniques/", import.meta.url);
const BOOKMARK_KEY = "continuity-technique-bookmarks-v1";
const VIEW_KEY = "continuity-technique-view-v1";
const PAGE_SIZE = 48;
let catalogCache = null;
let structureCache = null;
const detailCache = new Map();
const translatedCatalogCache = new Map();
const translatedDetailCache = new Map();
let activeClose = null;
let remembered = {};
let sessionBookmarks = null;

// Only a list made entirely of registered citations can be replaced as a
// selection. Free prose, unknown tags and repeated scoped uses stay authored.
function targetTagList(text, bindings) {
  if (!text.trim()) return [];
  const tags = [...text.matchAll(/@(?:[A-Za-z]+-\d+(?::[a-z]+)?|[A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_-])/g)];
  if (!tags.length || text.slice(0, tags[0].index).trim()
      || text.slice(tags.at(-1).index + tags.at(-1)[0].length).trim()) return null;
  const result = [], seen = new Set();
  for (let index = 0; index < tags.length; index++) {
    const tag = tags[index];
    if (index) {
      const previous = tags[index - 1];
      const separator = text.slice(previous.index + previous[0].length, tag.index);
      if (!/^(?:\s+|\s*,\s*(?:and\s+)?|\s+and\s+)$/i.test(separator)) return null;
    }
    const handle = tag[0].slice(1).split(":")[0];
    const entry = bindings.find(candidate => candidate.handle === handle);
    if (!entry || seen.has(entry.id)) return null;
    seen.add(entry.id);
    result.push({ entry, token: tag[0] });
  }
  return result;
}
function joinTargetTags(tags) {
  if (tags.length < 2) return tags[0] ?? "";
  if (tags.length === 2) return tags.join(" and ");
  return `${tags.slice(0, -1).join(", ")}, and ${tags.at(-1)}`;
}

function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; }
  catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

// Catalogue files can only refer to files inside this shipped directory.
// Even a malformed manifest cannot turn a hover into an external request.
function localUrl(path) {
  if (typeof path !== "string" || !path || /[\\?#]/.test(path)) return null;
  try {
    const url = new URL(path, DATA_ROOT);
    return url.origin === DATA_ROOT.origin && url.pathname.startsWith(DATA_ROOT.pathname)
      && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
async function loadJson(path, signal) {
  const url = localUrl(path);
  if (!url) throw new Error(t("Invalid local catalogue path."));
  const response = await fetch(url, { signal, credentials: "same-origin" });
  if (!response.ok) throw new Error(t("The local file could not be loaded ({status}).", { status: response.status }));
  return response.json();
}
function stopVideo(video) {
  if (!video) return;
  video.pause();
  video.removeAttribute("src");
  video.load();
}
function previewSpeed(video) {
  video.defaultPlaybackRate = 1.2;
  video.playbackRate = 1.2;
}
function configurePreview(video) {
  previewSpeed(video);
  video.addEventListener("loadedmetadata", () => previewSpeed(video));
  video.addEventListener("play", () => previewSpeed(video));
  return video;
}

class TechniqueDraftBox extends PromptBox {
  openMenu(query, mode = "@") {
    if (mode === "@") return super.openMenu(query, mode);
    this.closeMenu();
  }

  disposeDraft() {
    this.closeMenu();
  }
}

/** Targets own all prompt mutations. Opening from a segment supplies that
 * segment as target; opening the catalogue alone remains genuinely read-only. */
export function openTechniqueLibrary({ target = null, targets = [], getTargets = null, initialCategory = null, initialTechnique = null, edit = null } = {}) {
  installTechniqueStyles();
  activeClose?.();
  const previousFocus = document.activeElement;
  const controller = new AbortController();
  function readTargets() {
    const entries = typeof getTargets === "function" ? getTargets() : [target, ...targets];
    return [...new Map((Array.isArray(entries) ? entries : []).filter((entry) => entry?.id && typeof entry.apply === "function")
      .map((entry) => [entry.id, entry])).values()];
  }
  let availableTargets;
  try { availableTargets = readTargets(); } catch { availableTargets = []; }
  let currentTarget = availableTargets.find((entry) => entry.id === target?.id) ?? availableTargets[0] ?? null;
  const storedBookmarks = sessionBookmarks ?? readStored(BOOKMARK_KEY, []);
  const bookmarks = new Set(Array.isArray(storedBookmarks) ? storedBookmarks.filter((id) => typeof id === "string") : []);
  sessionBookmarks = [...bookmarks];
  const view = { ...readStored(VIEW_KEY, {}), ...remembered };
  const locale = uiLocale();
  // An inline chip belongs to one exact field/range. Editing must never silently
  // switch it to another card or turn its deletion into a broad text search.
  const editing = Boolean(edit && typeof edit.instance === "string" && edit.instance
    && typeof edit.text === "string");
  // Explanations now follow the UI locale automatically. In particular, ignore
  // the former persisted English-only toggle rather than hiding an active mode.
  let translatedCatalog = null;
  let translatedDetail = null;
  let category = initialCategory ?? view.category ?? "";
  let query = typeof view.query === "string" ? view.query : "";
  let onlyBookmarks = Boolean(view.onlyBookmarks);
  let visibleCount = Math.max(PAGE_SIZE, Math.min(480, Number(view.visibleCount) || PAGE_SIZE));
  let catalog = null;
  let structure = null;
  let filtered = [];
  let selected = null;
  let selectedId = initialTechnique ?? (editing ? edit.id : null) ?? view.selectedId ?? null;
  let detailOpen = false;
  let listScroll = Number(view.scroll) || 0;
  let listFocusId = selectedId;
  const history = [];
  let mode = editing ? "saved" : "technique";
  let applying = false;
  let closed = false;
  let selectionVersion = 0;
  let detailController = null;
  const thumbnails = new LoraThumbnails();
  const targetEditors = new Set();
  const detailVideos = new Set();
  const playback = new Map();
  const drafts = new Map();
  const preparedDrafts = new Set();
  const draftKey = () => `${currentTarget?.id ?? "browse"}:${selected?.id ?? ""}:${mode}`;
  if (editing) drafts.set(`${currentTarget?.id ?? "browse"}:${edit.id}:${mode}`, createTechniqueDraft(edit.text));
  let unmount = () => {};
  let closeTargetPicker = null;

  const status = el("div", { class: "mmc-tech-status", role: "status", "aria-live": "polite" });
  const announce = (message, error = false) => {
    if (closed) return;
    status.textContent = message;
    status.dataset.error = String(error);
  };
  function releaseTargetEditors() {
    for (const editor of targetEditors) editor.disposeDraft();
    targetEditors.clear();
  }
  function releaseDetails() {
    for (const video of detailVideos) { video.autoplay = false; stopVideo(video); }
    detailVideos.clear();
    playback.clear();
  }
  function startDetailVideo(video, manual = false) {
    const state = playback.get(video);
    if (!state || closed || !detailOpen || document.hidden || !video.isConnected || state.blocked && !manual) return;
    if (state.pending) { state.resumeRequested = true; return; }
    state.pending = true;
    state.interrupted = false;
    state.resumeRequested = false;
    previewSpeed(video);
    video.play().then(() => {
      if (!playback.has(video) || closed || document.hidden || !detailOpen) { video.pause(); return; }
      state.blocked = false;
      state.button.hidden = true;
    }).catch((error) => {
      if (!playback.has(video) || closed || !detailOpen || document.hidden) return;
      // pause() during a hidden tab can reject an outstanding play() only
      // after the tab has become visible again. That is not a policy denial.
      if (error?.name === "AbortError" && state.interrupted) { state.resumeRequested = true; return; }
      state.blocked = true;
      state.button.hidden = false;
    }).finally(() => {
      state.pending = false;
      const resume = state.resumeRequested && !state.blocked;
      state.resumeRequested = false;
      state.interrupted = false;
      if (resume && playback.has(video) && video.paused && !document.hidden) startDetailVideo(video);
    });
  }
  const onVisibility = () => {
    if (document.hidden) {
      for (const video of detailVideos) {
        const state = playback.get(video);
        if (state?.pending) state.interrupted = true;
        video.pause();
      }
    }
    else if (detailOpen) for (const video of detailVideos) startDetailVideo(video);
  };
  function remember() {
    remembered = { category, query, onlyBookmarks, selectedId: detailOpen ? listFocusId : selectedId, visibleCount, scroll: detailOpen ? listScroll : listView.scrollTop };
    store(VIEW_KEY, remembered);
  }
  function exitFullscreen() {
    if (!document.fullscreenElement || !overlay.contains(document.fullscreenElement)) return false;
    document.exitFullscreen?.().catch(() => {});
    return true;
  }
  function close() {
    if (closed) return;
    remember();
    closed = true;
    closeTargetPicker?.();
    controller.abort();
    detailController?.abort();
    thumbnails.close();
    releaseTargetEditors();
    releaseDetails();
    previewBox.disposeDraft();
    document.removeEventListener("visibilitychange", onVisibility);
    exitFullscreen();
    unmount();
    if (activeClose === close) activeClose = null;
    if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
  }

  const closeButton = el("button", { type: "button", class: "mmc-close", text: "×", title: t("Close"), "aria-label": t("Close"), onclick: close });
  const count = el("span", { class: "mmc-tech-count", "aria-live": "polite" });
  const search = el("input", { type: "search", class: "mmc-search", value: query,
    placeholder: t("Search techniques, descriptions or aliases…"), "aria-label": t("Search techniques"),
    oninput: () => { query = search.value; resetGrid(); } });
  const bookmarkedButton = el("button", { type: "button", text: `☆ ${t("Bookmarks")}`, onclick: () => { onlyBookmarks = !onlyBookmarks; resetGrid(); } });
  const categoryButtons = el("div", { class: "mmc-tech-categories", role: "group", "aria-label": t("Technique categories") });
  const filters = el("div", { class: "mmc-tech-filters" }, [categoryButtons]);
  const grid = el("div", { class: "mmc-tech-grid", "aria-label": t("Techniques") });
  const detailBody = el("div", { class: "mmc-tech-detail-body" }, [
    el("p", { class: "mmc-tech-empty", text: t("Select a technique to preview its examples and original instructions.") }),
  ]);
  const targetSelect = el("select", { "aria-label": t("Apply to"), onfocus: () => refreshTargets(), onpointerdown: () => refreshTargets(), onchange: () => {
    previewBox.closeMenu();
    currentTarget = availableTargets.find((entry) => entry.id === targetSelect.value) ?? null;
    refineAcknowledgement.checked = false;
    renderApplication();
  } }, availableTargets.map((entry) => el("option", { value: entry.id, text: entry.label ?? entry.id })));
  if (currentTarget) targetSelect.value = currentTarget.id;
  targetSelect.disabled = editing;
  // A preview is an isolated draft, not another editor for the live card.
  // Only read-only reference getters cross this boundary; attachment/cast/
  // citation callbacks and compilation hooks never do.
  const previewContext = () => currentTarget?.getPreviewHooks?.() ?? {};
  const previewBox = new TechniqueDraftBox({
    citationOnly: true, editableChips: true,
    onAttach: () => null,
    getState: () => ({ ...(previewContext().getState?.() ?? { assets: [] }), prompt: drafts.get(draftKey())?.text ?? "" }),
    getCast: () => previewContext().getCast?.() ?? [],
    getPool: () => previewContext().getPool?.() ?? [],
    getScreens: () => previewContext().getScreens?.() ?? [],
    finalCatalog: () => previewContext().finalCatalog?.() ?? null,
    attachBlocked: action => previewContext().attachBlocked?.(action) ?? null,
    attachedLabel: () => previewContext().attachedLabel?.() ?? t("Attached"),
    onInput: text => {
      if (!selected || applying) return;
      drafts.set(draftKey(), updateTechniqueDraft(drafts.get(draftKey()), text));
      renderSubstitutions();
      renderDraftAdvice();
    },
  });
  const preview = previewBox.root;
  preview.classList.add("mmc-tech-preview");
  preview.setAttribute("aria-label", t("Editable insertion preview"));
  preview.setAttribute("data-placeholder", t("Editable insertion preview"));
  const previewText = () => unwrapTechniques(previewBox.getValue());
  const warnings = el("div", { class: "mmc-tech-warnings", role: "note" });
  const substitutionRows = el("div", { class: "mmc-tech-substitutions" });
  const substitutions = el("section", { class: "mmc-tech-target-builder" }, [
    el("strong", { text: t("Technique target") }),
    el("p", { class: "mmc-tech-target-hint", text: t("You can enter a person, product, door, landscape or place directly. You can also type an @tag for registered cast or reference material.") }),
    substitutionRows,
    el("div", { class: "mmc-tech-muted", text: t("Choose a registered tag or type a description. Only the target slots below change; your other edits stay.") }),
  ]);
  const refineAcknowledgement = el("input", { type: "checkbox", onchange: updateApplyButton });
  const refineLabel = el("label", { class: "mmc-tech-refine-ack", hidden: true }, [refineAcknowledgement,
    el("span", { text: t("Use the written prompt for generation and keep existing refinement and translation results") })]);
  const techniqueMode = el("button", { type: "button", text: t("Technique only"), onclick: () => { mode = "technique"; renderApplication(); } });
  const originalMode = el("button", { type: "button", text: t("Original example"), onclick: () => { mode = "original"; renderApplication(); } });
  const savedMode = el("button", { type: "button", text: t("Saved chip"), hidden: !editing,
    onclick: () => { mode = "saved"; renderApplication(); } });
  const modeDescription = el("div", { class: "mmc-tech-muted" });
  const resetOriginal = el("button", { type: "button", class: "mmc-tech-reset-original", text: t("Reset to source example"),
    title: t("Replace this edited example with the unchanged source example."), hidden: true,
    onclick: () => {
      if (!selected || mode !== "original") return;
      drafts.set(draftKey(), createTechniqueDraft(selected.prompt?.example ?? ""));
      preparedDrafts.add(draftKey());
      renderApplication();
      announce(t("Source example restored. Choose its target or edit the preview."));
    } });
  const applyButton = el("button", { type: "button", class: "mmc-tech-apply", text: t("Add to prompt"), disabled: true,
    onclick: async () => {
      if (applying || !selected || !previewText().trim()) return;
      if (!refreshTargets()) {
        announce(t("This prompt target has changed. Reopen the technique library."), true);
        return;
      }
      const blocked = targetBlockedReason();
      if (blocked) { announce(t(blocked), true); return; }
      const draftProblem = draftBlockedReason();
      if (draftProblem) { announce(t(draftProblem), true); renderDraftAdvice(); return; }
      if (needsRefineAcknowledgement() && !refineAcknowledgement.checked) return;
      // Capture the exact approved text and target. An async commit must not
      // accidentally use another selection made while it was in flight.
      const approved = { item: selected, text: previewText(), mode, allowRefined: refineAcknowledgement.checked,
        ...(editing ? { instance: edit.instance } : {}) };
      const destination = currentTarget;
      applying = true;
      updateApplyButton();
      try {
        const result = await destination.apply(approved);
        if (result === false || result?.ok === false) throw new Error(t(result?.reason ?? "The prompt was not changed."));
        const notice = t(editing ? "Updated this technique chip. Other prompt text was preserved."
          : "Added to {target}. Existing prompt text was preserved.", { target: destination.label ?? destination.id });
        announce([notice, ...(Array.isArray(result?.warnings) ? result.warnings : [])].filter(Boolean).join(" "));
        if (editing && !closed) { close(); return; }
        if (!closed) {
          refineAcknowledgement.checked = false;
          renderApplication();
        }
      } catch (error) {
        announce(t("Could not apply technique — {error}", { error: error?.message ?? String(error) }), true);
      } finally { applying = false; if (!closed) updateApplyButton(); }
    } });
  const copyButton = el("button", { type: "button", class: "mmc-tech-copy", text: t("Copy prompt"), disabled: true,
    onclick: () => copyText(previewText(), preview) });
  const removeButton = el("button", { type: "button", class: "mmc-tech-remove", text: t("Remove technique chip"),
    hidden: !editing, disabled: true, onclick: async () => {
      if (applying || !editing || !refreshTargets()) return;
      const blocked = targetBlockedReason();
      if (blocked) { announce(t(blocked), true); return; }
      if (needsRefineAcknowledgement() && !refineAcknowledgement.checked) return;
      const destination = currentTarget;
      if (typeof destination?.remove !== "function") return;
      applying = true;
      updateApplyButton();
      try {
        const result = await destination.remove({ instance: edit.instance, allowRefined: refineAcknowledgement.checked });
        if (result === false || result?.ok === false) throw new Error(t(result?.reason ?? "The prompt was not changed."));
        if (!closed) close();
      } catch (error) {
        announce(t("Could not remove technique — {error}", { error: error?.message ?? String(error) }), true);
      } finally { applying = false; if (!closed) updateApplyButton(); }
    } });
  const applicationControls = el("div", { class: "mmc-tech-application-controls" }, [
    el("label", { class: "mmc-tech-target", hidden: !availableTargets.length }, [el("span", { text: t("Apply to") }), targetSelect]),
    el("div", { class: "mmc-tech-edit-note", hidden: !editing,
      text: t("Editing this chip only. Its prompt field and other chips stay unchanged.") }),
    el("div", { class: "mmc-tech-modes", role: "group", "aria-label": t("Prompt content") }, [savedMode, techniqueMode, originalMode]),
    modeDescription,
    substitutions,
    el("div", { class: "mmc-tech-muted", text: t("Review or edit the English text before adding it. Nothing is applied automatically.") }),
    el("div", { class: "mmc-personal-prompt-field-label" }, [
      el("strong", { class: "mmc-tech-preview-label", text: t("Insertion preview") }),
    ]),
    preview,
    el("div", { class: "mmc-tech-muted", text: t("Tags keep their registered spelling. Typing here does not add reference files.") }),
    resetOriginal, warnings, refineLabel,
  ]);
  const application = el("div", { class: "mmc-tech-application", hidden: true }, [
    applicationControls,
  ]);
  const backButton = el("button", { type: "button", class: "mmc-tech-back", text: `← ${t("Back to library")}`, onclick: showList });
  const previousButton = el("button", { type: "button", class: "mmc-tech-previous", text: `← ${t("Previous technique")}`, hidden: true, onclick: previousDetail });
  const detailName = el("strong", { class: "mmc-tech-detail-name" });
  const detailBookmark = el("button", { type: "button", class: "mmc-tech-detail-bookmark", text: "☆", hidden: true,
    onclick: () => {
      if (!selected) return;
      toggleBookmark(selected.id);
      renderGrid();
      renderDetailBookmark();
    } });
  const inspector = el("div", { class: "mmc-tech-inspector", "aria-label": t("Technique details"), hidden: true }, [
    el("div", { class: "mmc-tech-detail-nav" }, [backButton, previousButton, detailName, detailBookmark]), detailBody,
    el("div", { class: "mmc-tech-application-footer" }, [removeButton, copyButton, applyButton]),
  ]);
  const listView = el("div", { class: "mmc-tech-list" }, [el("div", { class: "mmc-tech-search" }, [search]), filters, grid]);
  const dialog = el("div", { class: "mmc-modal mmc-tech-modal", role: "dialog", "aria-modal": true,
    "aria-label": t("Technique library"), tabindex: "-1" }, [
    el("div", { class: "mmc-modal-head" }, [el("strong", { text: t("Technique library") }), count, closeButton]),
    listView, inspector, status,
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-tech-overlay", onpointerdown: (event) => { if (event.target === overlay) close(); } }, [dialog]);

  // Guards preserve native video-control tab stops, unlike trapping Tab on
  // the <video> host. Escape belongs only to the newest Continuity overlay.
  function focusEdge(last) {
    const candidates = [...dialog.querySelectorAll("button:not(:disabled), input, select, textarea, [contenteditable='true'], a[href], video[controls]")]
      .filter((element) => !element.closest("[hidden]") && element.getClientRects().length);
    (candidates[last ? candidates.length - 1 : 0] ?? dialog).focus();
  }
  dialog.prepend(el("span", { class: "mmc-tech-focus-guard", tabindex: "0", onfocus: () => focusEdge(true) }));
  dialog.append(el("span", { class: "mmc-tech-focus-guard", tabindex: "0", onfocus: () => focusEdge(false) }));
  unmount = mountOverlay(overlay, () => {
    if (exitFullscreen()) return;
    if (detailOpen) { if (history.length) previousDetail(); else showList(); } else close();
  });
  document.addEventListener("visibilitychange", onVisibility);
  activeClose = close;
  search.focus({ preventScroll: true });

  function updateApplyButton() {
    applyButton.disabled = applying || !currentTarget || !selected || !previewText().trim() || Boolean(targetBlockedReason()) || Boolean(draftBlockedReason())
      || needsRefineAcknowledgement() && !refineAcknowledgement.checked;
    applyButton.textContent = applying ? t("Applying…") : t(editing ? "Save technique chip" : "Add to prompt");
    applyButton.hidden = !availableTargets.length;
    copyButton.disabled = !selected || !previewText().trim();
    resetOriginal.hidden = !selected || mode !== "original" || previewText() === (selected.prompt?.example ?? "");
    removeButton.disabled = applying || !currentTarget || Boolean(targetBlockedReason())
      || typeof currentTarget?.remove !== "function" || needsRefineAcknowledgement() && !refineAcknowledgement.checked;
    // The text/target captured by Apply owns this transaction until it settles.
    preview.contentEditable = String(!applying);
    for (const editor of targetEditors) {
      editor.root.contentEditable = String(!applying);
    }
    for (const control of [targetSelect, techniqueMode, originalMode, savedMode, resetOriginal,
      ...substitutionRows.querySelectorAll("input, select, button")]) control.disabled = applying || control === targetSelect && editing;
  }
  function draftBlockedReason() {
    const text = previewText();
    if (listTechniquePlaceholders(text).length) return "Fill the highlighted target slots before adding this technique.";
    if ((drafts.get(draftKey())?.slots ?? []).some(slot => slot.key === "duration"
      && (!Number.isFinite(Number(slot.value)) || Number(slot.value) <= 0))) return "Enter a duration greater than zero.";
    if (/<\/?mmc-technique\b/i.test(text)) return "This technique contains unsupported nested chip markup. Remove it before applying.";
    // Use the same reference resolver as ordinary prompt inputs. Tag spelling,
    // per-card ownership and scope qualifiers must agree with the actual owner.
    if (currentTarget && previewBox.referenceStatus(text).missing.size) {
      return "Some target tags are unavailable in this prompt. Choose an existing tag or enter a plain description.";
    }
    return "";
  }
  function targetBlockedReason() {
    try { return typeof currentTarget?.blockedReason === "function" ? currentTarget.blockedReason() : null; }
    catch { return "This prompt target has changed. Reopen the technique library."; }
  }
  function refreshTargets() {
    const previousId = currentTarget?.id;
    try { availableTargets = readTargets(); } catch { availableTargets = []; }
    const refreshed = availableTargets.find((entry) => entry.id === previousId);
    let valid = Boolean(refreshed);
    try { if (refreshed?.isValid && !refreshed.isValid()) valid = false; } catch { valid = false; }
    // Keep a stale selected object for its draft identity, never silently apply
    // to a different surviving segment when a deletion/replacement occurred.
    if (valid) currentTarget = refreshed;
    targetSelect.replaceChildren(...availableTargets.map((entry) => el("option", { value: entry.id, text: entry.label ?? entry.id })));
    if (!valid && previousId) targetSelect.prepend(el("option", { value: previousId, text: currentTarget?.label ?? previousId, disabled: true }));
    targetSelect.value = previousId ?? "";
    if (!valid && previousId) announce(t("This prompt target has changed. Reopen the technique library."), true);
    return valid;
  }
  function translatedSummary(item) {
    const value = translatedCatalog?.items?.[item.id]?.description;
    return typeof value === "string" && value.trim() ? value : null;
  }
  async function loadTranslatedCatalog(source) {
    if (locale === "en") return null;
    const key = `${locale}:${source.capturedAt}`;
    try {
      const data = translatedCatalogCache.get(key) ?? await loadJson(`translations/${locale}/catalog.json`, controller.signal);
      if (data?.version !== 1 || data.locale !== locale || data.sourceCapturedAt !== source.capturedAt || !data.items || typeof data.items !== "object") return null;
      translatedCatalogCache.set(key, data);
      return data;
    } catch { return null; } // Original catalogue remains usable offline/in partial packages.
  }
  async function loadTranslatedDetail(source, signal) {
    if (locale === "en" || !translatedCatalog) return null;
    const key = `${locale}:${source.id}:${source.sourceHtmlSha256}`;
    try {
      const data = translatedDetailCache.get(key) ?? await loadJson(`translations/${locale}/${source.detail}`, signal);
      // Source hashes prevent an old translation from being silently attached
      // to a newer article whose block indices no longer describe the same text.
      if (data?.version !== 1 || data.locale !== locale || data.id !== source.id || !source.sourceHtmlSha256
        || data.sourceHtmlSha256 !== source.sourceHtmlSha256 || !Array.isArray(data.sections)) return null;
      translatedDetailCache.delete(key);
      translatedDetailCache.set(key, data);
      while (translatedDetailCache.size > 40) translatedDetailCache.delete(translatedDetailCache.keys().next().value);
      return data;
    } catch { return null; }
  }
  function needsRefineAcknowledgement() {
    try { return Boolean(currentTarget?.requiresRefineAcknowledgement?.()); }
    catch { return true; } // A failed gate must never silently consent.
  }
  function bindings() {
    try { return (currentTarget?.bindings ?? []).filter(entry => entry?.id && typeof entry.handle === "string" && entry.handle); }
    catch { return []; }
  }
  function prepareDraft() {
    const key = draftKey();
    let draft = drafts.get(key) ?? createTechniqueDraft(buildTechniqueText(selected, { mode }).text);
    if (!preparedDrafts.has(key)) {
      const cast = bindings().filter(entry => entry.kind === "cast");
      // Never fabricate a @subject or choose a sibling card's @img-1.
      // A registered @subject is the familiar default; the visible target
      // input can always be changed to a product, a place or another tag.
      const subject = cast.find(entry => entry.handle === "subject") ?? (cast.length === 1 ? cast[0] : null);
      if (subject) draft = setTechniqueDraftValue(draft, "subject", `@${subject.handle}`);
      const duration = currentTarget?.duration;
      if (currentTarget?.kind === "segment" && Number.isFinite(duration) && duration > 0) {
        draft = setTechniqueDraftValue(draft, "duration", String(duration));
      }
      preparedDrafts.add(key);
    }
    drafts.set(key, draft);
    return draft;
  }
  function changeSlot(key, value) {
    if (!selected || applying) return;
    const draft = setTechniqueDraftValue(drafts.get(draftKey()), key, value);
    drafts.set(draftKey(), draft);
    previewBox.closeMenu();
    previewBox.setValue(draft.text);
    renderDraftAdvice();
  }
  function renderSubstitutions() {
    closeTargetPicker?.();
    releaseTargetEditors();
    substitutionRows.replaceChildren();
    const draft = drafts.get(draftKey());
    const keys = [...new Set((draft?.slots ?? []).map(slot => slot.key))];
    substitutions.hidden = !keys.length;
    const candidates = bindings();
    const labels = { subject: "Main subject / target", named_prop: "Named prop",
      object_of_the_look: "Object being looked at", duration: "Duration (seconds)" };
    for (const key of keys) {
      const slots = draft.slots.filter(slot => slot.key === key);
      const values = [...new Set(slots.map(slot => slot.value === slot.raw ? "" : slot.value))];
      const ownerKey = draftKey();
      let value = values.length === 1 ? values[0] : "";
      let rich = null, lastSpot = null;
      const onInput = text => {
        if (closed || applying || draftKey() !== ownerKey) return;
        value = text;
        changeSlot(key, unwrapTechniques(text));
        row.dataset.unresolved = String(!text.trim() || key === "duration" && (!Number.isFinite(Number(text)) || Number(text) <= 0));
      };
      let input;
      if (key === "duration") {
        input = el("input", { class: "mmc-tech-slot-input", type: "number", min: "0.1", step: "0.1",
          "aria-label": t(labels[key]), placeholder: "6", value,
          oninput: () => onInput(input.value) });
      } else {
        rich = new TechniqueDraftBox({
          citationOnly: true, editableChips: true,
          onAttach: () => null,
          getState: () => ({ ...(previewContext().getState?.() ?? { assets: [] }), prompt: value }),
          getCast: () => previewContext().getCast?.() ?? [],
          getPool: () => previewContext().getPool?.() ?? [],
          getScreens: () => previewContext().getScreens?.() ?? [],
          finalCatalog: () => previewContext().finalCatalog?.() ?? null,
          attachBlocked: action => previewContext().attachBlocked?.(action) ?? null,
          attachedLabel: () => previewContext().attachedLabel?.() ?? t("Attached"),
          placeholder: t("Type a target, e.g. @subject or the red door"), onInput,
        });
        targetEditors.add(rich);
        input = rich.root;
        input.classList.add("mmc-tech-slot-input", "mmc-tech-slot-rich");
        input.setAttribute("aria-label", `${t("Enter manually")} · ${t(labels[key])}`);
        rich.setValue(value);
        const rememberCaret = () => { lastSpot = rich.captureInsertion(); };
        input.addEventListener("keyup", rememberCaret);
        input.addEventListener("pointerup", rememberCaret);
      }
      const setInput = text => {
        if (rich) { rich.closeMenu(); rich.setValue(text); }
        else input.value = text;
        onInput(text);
      };
      let picker = null;
      if (key !== "duration") {
        picker = el("button", { type: "button", class: "mmc-tech-slot-picker", "aria-haspopup": "dialog",
          onpointerdown: event => {
            if (event.button !== 0) return;
            if (document.activeElement === input) lastSpot = rich.captureInsertion();
            event.preventDefault();
          },
          onclick: () => {
            if (closed || applying) return;
            closeTargetPicker?.();
            previewBox.closeMenu();
            rich.closeMenu();
            const original = rich.getValue();
            const currentList = targetTagList(original, bindings());
            const spot = lastSpot ?? rich.captureInsertion();
            closeTargetPicker = openTechniqueTargetPicker({
              getBindings: () => !closed && ownerKey === draftKey() && refreshTargets() ? bindings() : [],
              selectedIds: currentList?.map(item => item.entry.id) ?? [],
              applyLabel: currentList ? "Apply selection" : "Insert selected tags",
              allowEmpty: currentList !== null,
              returnFocus: picker,
              onClose: () => { closeTargetPicker = null; },
              onSelect: chosen => {
                if (closed || applying || ownerKey !== draftKey() || !input.isConnected
                    || !refreshTargets() || rich.getValue() !== original) return false;
                // Retain explicit :scope suffixes on a pure tag list. Mixed
                // prose is only inserted into, never searched and rewritten.
                const joined = joinTargetTags(chosen.map(entry =>
                  currentList?.find(item => item.entry.id === entry.id)?.token ?? `@${entry.handle}`));
                if (currentList !== null) {
                  setInput(joined);
                  lastSpot = { start: joined.length, end: joined.length };
                } else {
                  if (!joined) return false;
                  const at = Math.max(0, Math.min(original.length, spot.start));
                  const before = original.slice(0, at), after = original.slice(at);
                  const added = `${before && !/\s$/.test(before) ? " " : ""}${joined}${after && !/^\s/.test(after) ? " " : ""}`;
                  setInput(before + added + after);
                  lastSpot = { start: at + added.length, end: at + added.length };
                }
                return true;
              },
            });
          },
        }, [icon("image", 17), el("span", { text: t("Choose by tag") })]);
      }
      const restore = el("button", { type: "button", class: "mmc-tech-slot-reset", text: "↺", title: t("Restore target slot"),
        "aria-label": t("Restore target slot"), onclick: () => {
          setInput("");
          lastSpot = null;
          input.focus();
        } });
      const row = el("div", { class: "mmc-tech-slot-row", "data-unresolved": String(!value.trim()) }, [
        el("div", { class: "mmc-tech-slot-label" }, [el("span", { text: t(labels[key]) })]),
        el("div", { class: "mmc-tech-slot-controls" }, [
          el("div", { class: "mmc-tech-slot-manual" }, [
            el("span", { class: "mmc-tech-slot-control-label", text: t("Enter manually") }),
            el("span", { class: "mmc-tech-slot-manual-controls" }, [input]),
          ]),
          ...(picker ? [el("div", { class: "mmc-tech-slot-registered" }, [
            el("span", { class: "mmc-tech-slot-control-label", text: t("Choose from registered cast and references") }), picker,
          ])] : []),
          restore,
        ]),
      ]);
      if (key !== "duration" && !candidates.length) row.append(el("div", { class: "mmc-tech-muted",
        text: t("No registered target yet. Type a description to use this technique without cast or references.") }));
      substitutionRows.append(row);
    }
  }
  function renderApplication() {
    application.hidden = !selected;
    if (!selected) return;
    if (mode === "saved" && selected.id !== edit?.id) mode = "technique";
    previewBox.closeMenu();
    const draft = prepareDraft();
    previewBox.setValue(draft.text);
    previewBox.refresh();
    renderSubstitutions();
    techniqueMode.setAttribute("aria-pressed", String(mode === "technique"));
    originalMode.setAttribute("aria-pressed", String(mode === "original"));
    savedMode.hidden = !editing || selected.id !== edit.id;
    savedMode.setAttribute("aria-pressed", String(mode === "saved"));
    modeDescription.textContent = t(mode === "saved"
      ? "Saved chip — edit its target or wording without changing other prompt text."
      : mode === "original"
      ? "Source example — a specific scene with its own people, place and action."
      : "Technique guidance — general camera instructions to adapt to your shot.");
    renderDraftAdvice();
  }
  function renderDraftAdvice() {
    const advice = selected ? techniqueTextWarnings(selected, previewText(), { mode }) : [];
    const draftProblem = draftBlockedReason();
    if (draftProblem) advice.push(draftProblem);
    let targetWarning;
    try { targetWarning = typeof currentTarget?.warning === "function" ? currentTarget.warning() : currentTarget?.warning; }
    catch { targetWarning = null; }
    if (targetWarning) advice.push(targetWarning);
    warnings.replaceChildren(...[...new Set(advice)].map((message) => el("p", { text: t(message) })));
    warnings.hidden = !advice.length;
    refineLabel.hidden = !needsRefineAcknowledgement();
    updateApplyButton();
  }
  function resetGrid() { visibleCount = PAGE_SIZE; listView.scrollTop = 0; renderGrid(); }
  function showList() {
    if (closed || !detailOpen) return;
    closeTargetPicker?.();
    releaseTargetEditors();
    previewBox.closeMenu();
    // A late detail/translation response must not navigate back into a detail
    // after the user has already returned to the catalogue.
    selectionVersion++;
    detailController?.abort();
    releaseDetails();
    detailOpen = false;
    selected = null;
    translatedDetail = null;
    history.length = 0;
    previousButton.hidden = true;
    selectedId = listFocusId;
    inspector.hidden = true;
    listView.hidden = false;
    thumbnails.setSuspended(false);
    count.hidden = false;
    listView.scrollTop = listScroll;
    const previousCard = [...grid.querySelectorAll(".mmc-tech-card")].find((button) => button.dataset.technique === selectedId);
    (previousCard ?? search).focus({ preventScroll: true });
    announce(t("Previews play automatically. Select a technique to read its examples and instructions."));
  }
  function captureDetail() {
    return { id: selectedId, scroll: detailBody.scrollTop, mode, targetId: currentTarget?.id, target: currentTarget,
      focusKey: document.activeElement?.dataset?.navKey ?? null };
  }
  function navigateDetail(item) {
    if (!item || item.id === selectedId) return;
    if (selected) history.push(captureDetail());
    selectItem(item, { internal: true });
  }
  function previousDetail() {
    const saved = history.pop();
    const item = saved && catalog?.items.find((entry) => entry.id === saved.id);
    if (item) selectItem(item, { internal: true, restore: saved });
    else showList();
  }
  function toggleBookmark(id) {
    if (bookmarks.has(id)) bookmarks.delete(id); else bookmarks.add(id);
    sessionBookmarks = [...bookmarks];
    if (!store(BOOKMARK_KEY, sessionBookmarks)) announce(t("Bookmarks are kept for this session; browser storage is unavailable."), true);
  }
  function renderDetailBookmark() {
    detailBookmark.hidden = !selected;
    if (!selected) return;
    detailBookmark.textContent = bookmarks.has(selected.id) ? "★" : "☆";
    detailBookmark.setAttribute("aria-pressed", String(bookmarks.has(selected.id)));
    detailBookmark.setAttribute("aria-label", t("Bookmark {name}", { name: selected.title }));
  }
  function renderCategories() {
    const button = (id, title, total) => el("button", { type: "button", text: total === undefined ? title : `${title} · ${total}`,
      "aria-pressed": category === id, onclick: () => { category = id; renderCategories(); resetGrid(); } });
    categoryButtons.replaceChildren(button("", t("All categories")), bookmarkedButton,
      ...catalog.categories.map((entry) => button(entry.id, t(entry.title), entry.count)));
  }
  function card(item) {
    const hero = el("div", { class: "mmc-tech-card-hero" });
    const thumbnail = localUrl(item.thumbnail);
    if (thumbnail) {
      const image = el("img", { src: thumbnail, alt: "", loading: "lazy", decoding: "async", onerror: () => {
        image.hidden = true;
        hero.append(el("span", { text: t("Preview unavailable") }));
      } });
      hero.append(image);
    }
    else hero.append(el("span", { text: t("Preview unavailable") }));
    const videoUrl = localUrl(item.video);
    if (videoUrl) {
      const video = configurePreview(thumbnails.create("video", videoUrl, { root: listView }));
      video.setAttribute("aria-hidden", "true");
      if (thumbnail) video.poster = thumbnail;
      hero.append(video);
    }
    const localizedDescription = translatedSummary(item);
    const open = el("button", { class: "mmc-tech-card", type: "button", "aria-pressed": selectedId === item.id,
      onclick: () => selectItem(item) }, [hero,
      el("strong", { text: item.title }), el("span", { class: "mmc-tech-muted", text: t(item.categoryTitle) }),
      el("span", { class: "mmc-tech-description", text: localizedDescription ?? item.description ?? "", lang: localizedDescription ? locale : "en" }),
      locale !== "en" && !localizedDescription ? el("span", { class: "mmc-tech-language", text: t("English explanation") }) : null,
    ]);
    open.dataset.technique = item.id;
    const star = el("button", { class: "mmc-tech-star", type: "button", text: bookmarks.has(item.id) ? "★" : "☆",
      "aria-label": t("Bookmark {name}", { name: item.title }), "aria-pressed": bookmarks.has(item.id),
      onclick: () => {
        toggleBookmark(item.id);
        if (onlyBookmarks) renderGrid();
        else { star.textContent = bookmarks.has(item.id) ? "★" : "☆"; star.setAttribute("aria-pressed", String(bookmarks.has(item.id))); }
      } });
    return el("div", { class: "mmc-tech-card-holder" }, [open, star]);
  }
  function renderGrid() {
    if (!catalog || closed) return;
    thumbnails.release(grid);
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    filtered = catalog.items.filter((item) => (!category || item.categoryId === category) && (!onlyBookmarks || bookmarks.has(item.id))
      && words.every((word) => `${item.title} ${(item.aliases ?? []).join(" ")} ${item.description ?? ""} ${translatedSummary(item) ?? ""} ${item.categoryTitle} ${t(item.categoryTitle)}`.toLocaleLowerCase().includes(word)));
    bookmarkedButton.setAttribute("aria-pressed", String(onlyBookmarks));
    count.textContent = t("{shown} / {total} techniques", { shown: filtered.length, total: catalog.items.length });
    grid.replaceChildren(...filtered.slice(0, visibleCount).map(card));
    if (!filtered.length) grid.append(el("p", { class: "mmc-tech-empty", text: t("No matching techniques. Try another category or search.") }));
    if (visibleCount < filtered.length) grid.append(el("button", { class: "mmc-tech-more", type: "button",
      text: t("Show {count} more", { count: Math.min(PAGE_SIZE, filtered.length - visibleCount) }),
      onclick: () => {
        const nextIndex = visibleCount;
        const scroll = listView.scrollTop;
        visibleCount += PAGE_SIZE;
        renderGrid();
        listView.scrollTop = scroll;
        grid.querySelectorAll(".mmc-tech-card")[nextIndex]?.focus({ preventScroll: true });
      } }));
    thumbnails.sync();
  }
  function mediaElement(entry, { hero = false } = {}) {
    const url = localUrl(entry.path);
    if (!url) return null;
    const error = el("figcaption", { text: t("Preview unavailable. The file may be missing, or this browser may not support its format."), hidden: true });
    let media;
    if (entry.kind === "video") {
      media = configurePreview(el("video", { src: url, autoplay: true, loop: true, playsinline: true, preload: "metadata", "aria-label": entry.alt || selected?.title || t("Technique preview") }));
      media.muted = true;
      media.defaultMuted = true;
      const poster = localUrl(entry.poster);
      if (poster) media.poster = poster;
      detailVideos.add(media);
      media.addEventListener("play", () => {
        if (closed || document.hidden || !detailOpen || !detailVideos.has(media)) media.pause();
      });
    } else media = el("img", { src: url, alt: entry.alt ?? "", loading: "lazy", decoding: "async" });
    media.addEventListener("error", () => {
      error.hidden = false;
      const poster = localUrl(entry.poster);
      if (entry.kind === "video" && poster && !media.hidden) {
        media.hidden = true;
        media.after(el("img", { src: poster, alt: entry.alt ?? "", class: "mmc-tech-poster-fallback" }));
      }
    });
    const figure = el("figure", { class: hero ? "mmc-tech-media mmc-tech-hero" : "mmc-tech-media" }, [media, error,
      entry.alt ? el("figcaption", { class: "mmc-tech-caption", text: entry.alt }) : null]);
    if (entry.kind === "video") {
      const start = el("button", { type: "button", class: "mmc-tech-play", text: t("Play preview"),
        title: t("Automatic playback was blocked. Start the silent preview manually."), hidden: true,
        onclick: (event) => { event.stopPropagation(); startDetailVideo(media, true); } });
      playback.set(media, { button: start, pending: false, blocked: false, interrupted: false, resumeRequested: false });
      figure.append(start);
    }
    return figure;
  }
  async function copyText(text, field) {
    try { await navigator.clipboard.writeText(text); announce(t("Copied prompt.")); }
    catch {
      field?.focus();
      if (field?.isContentEditable) {
        const range = document.createRange();
        range.selectNodeContents(field);
        const selection = document.getSelection();
        selection?.removeAllRanges(); selection?.addRange(range);
      } else field?.select();
      announce(t("Clipboard unavailable. The prompt is selected; use your copy shortcut."), true);
    }
  }
  function resolveTechnique(url, sourceUrl) {
    try {
      const resolved = new URL(url, sourceUrl);
      const origin = new URL(catalog.sourceUrl).origin;
      if (resolved.origin !== origin || resolved.username || resolved.password) return null;
      const path = resolved.pathname.replace(/\/$/, "");
      return catalog.items.find((item) => new URL(item.sourceUrl).pathname.replace(/\/$/, "") === path) ?? null;
    } catch { return null; }
  }
  function techniqueLink(item, text, navKey, className = "mmc-tech-inline-link") {
    return el("button", { type: "button", class: className, text, "aria-label": item.title,
      "data-technique-link": item.id, "data-nav-key": navKey, onclick: () => navigateDetail(item) });
  }
  function renderDetail(detail) {
    releaseDetails();
    const article = el("div", { class: "mmc-tech-article" });
    const translation = translatedDetail;
    const candidate = structure?.items?.[detail.id];
    const arrangement = candidate?.sourceHtmlSha256 === detail.sourceHtmlSha256 ? candidate : null;
    let translatedFields = 0;
    let sourceFields = 0;
    const localized = (original, value) => {
      if (typeof original !== "string" || !original.trim()) return original;
      sourceFields++;
      if (typeof value === "string" && value.trim()) { translatedFields++; return value; }
      return original;
    };
    const byIndex = (entries, index) => Array.isArray(entries) ? entries.find((entry) => entry?.index === index) : null;
    const shownMedia = new Set();
    const appendMedia = (parent, entry, options) => {
      if (!entry?.path || shownMedia.has(entry.path)) return;
      const node = mediaElement(entry, options);
      if (node) {
        parent.append(node); shownMedia.add(entry.path);
        // Only supplemental source-wrapper evidence may attach a poster. It
        // remains a fallback on the video rather than a second large image.
        if (entry.kind === "video" && localUrl(entry.poster)) shownMedia.add(entry.poster);
      }
      return node;
    };
    const appendLinkedText = (parent, text, block, record, navKey) => {
      const ranges = record?.sourceText === text && Array.isArray(record.ranges) ? record.ranges : [];
      let offset = 0;
      if (ranges.length) {
        for (const [index, range] of ranges.entries()) {
          const item = catalog.items.find((entry) => entry.id === range.targetId);
          if (!item || !Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < offset
            || range.end <= range.start || text.slice(range.start, range.end) !== range.text) continue;
          parent.append(text.slice(offset, range.start), techniqueLink(item, range.text, `${navKey}:${index}`));
          offset = range.end;
        }
        parent.append(text.slice(offset));
        return;
      }
      parent.append(text);
      // Localized prose no longer shares source offsets. Keep it untouched and
      // expose exact known destinations as small adjacent internal links.
      const destinations = new Map();
      for (const link of block.links ?? []) {
        const item = resolveTechnique(link.url, detail.sourceUrl);
        if (item) destinations.set(item.id, item);
      }
      if (destinations.size) parent.append(el("span", { class: "mmc-tech-inline-related" }, [...destinations.values()]
        .map((item, index) => techniqueLink(item, item.title, `${navKey}:${index}`))));
    };
    const groupedCard = (group, text, language, navKey) => {
      const item = group.targetId && catalog.items.find((entry) => entry.id === group.targetId);
      const box = el("div", { class: `mmc-tech-group-card${item ? " mmc-tech-group-navigable" : ""}`,
        "data-source-card": group.kind, "data-card-title": group.title,
        onclick: item ? (event) => { if (!event.target.closest("button")) navigateDetail(item); } : undefined });
      if (group.media) appendMedia(box, group.media);
      const newline = text.indexOf("\n");
      const description = newline >= 0 ? text.slice(newline + 1)
        : text.startsWith(group.title) ? text.slice(group.title.length).trim() : text;
      const body = el("div", { class: "mmc-tech-group-text" }, [
        item ? techniqueLink(item, group.title, navKey, "mmc-tech-card-link") : el("strong", { text: group.title }),
        el("p", { text: description || group.description, lang: language }),
      ]);
      box.append(body);
      return box;
    };
    const hero = arrangement?.primary ?? (detail.video ? { kind: "video", path: detail.video, alt: detail.title }
      : detail.thumbnail ? { kind: "image", path: detail.thumbnail, alt: detail.title } : null);
    const heading = el("div", { class: "mmc-tech-detail-title" }, [el("h2", { text: detail.title })]);
    article.append(heading, el("p", { class: "mmc-tech-muted", text: t(detail.categoryTitle) }));
    const detailTranslationNote = el("p", { class: "mmc-tech-language", hidden: locale === "en", role: "note" });
    article.append(detailTranslationNote);
    if (detail.aliases?.length) article.append(el("p", { class: "mmc-tech-muted" }, [
      el("strong", { text: `${t("Also known as")}: ` }), String(detail.aliases.join(" · ")),
    ]));
    if (hero) appendMedia(article, hero, { hero: true });
    if (detail.description) article.append(el("p", { text: localized(detail.description, translation?.description),
      lang: translation?.description ? locale : "en" }));
    // Keep prompt review in the same reading flow, before long instructions.
    // Only the body scrolls; the thin action bar never hides this editor.
    article.append(application);
    // Source frame strips precede the article's first semantic section. Keep
    // their source position rather than collecting them after the FAQ.
    if (arrangement?.strip) appendMedia(article, arrangement.strip);
    for (const section of detail.sections ?? []) {
      const sectionTranslation = translation?.sections.find((entry) => entry?.id === section.id);
      const sectionArrangement = arrangement?.sections?.[section.id];
      const container = el("section", { class: "mmc-tech-source-section", "data-section": section.id });
      if (section.title) container.append(el("h3", { text: localized(section.title, sectionTranslation?.title) }));
      let list = null;
      let representedPrompt = false;
      for (const [blockIndex, block] of (section.blocks ?? []).entries()) {
        // Card titles and their adjacent descriptions can be separate DOM
        // nodes in the source. A display-only newline keeps that boundary;
        // the archived block.text remains untouched for source comparison.
        const original = typeof block.displayText === "string" ? block.displayText : typeof block.text === "string" ? block.text : "";
        if (section.id === "prompt" && ((detail.prompt?.guidance ?? []).includes(original) || original === detail.prompt?.example)) {
          representedPrompt = true;
          continue;
        }
        // Prompt prose is deliberately excluded from explanation translation,
        // including when it appears in the article as a guidance paragraph.
        const translatedBlock = section.id === "prompt" ? null : byIndex(sectionTranslation?.blocks, blockIndex)?.text;
        const text = section.id === "prompt" ? original : localized(original, translatedBlock);
        const language = translatedBlock ? locale : "en";
        if (!text) continue;
        const group = sectionArrangement?.cards?.find((entry) => entry.blockIndex === blockIndex);
        if (group) {
          list = null;
          container.append(groupedCard(group, text, language, `${section.id}:${blockIndex}:card`));
          continue;
        }
        const record = sectionArrangement?.inlineLinks?.find((entry) => entry.blockIndex === blockIndex);
        let node;
        if (block.type === "list-item") {
          if (!list) { list = el("ul"); container.append(list); }
          node = el("li", { lang: language }); list.append(node);
        } else {
          list = null;
          node = el(block.type === "heading" ? "h4" : block.type === "quote" ? "blockquote" : "p", { lang: language });
          container.append(node);
        }
        appendLinkedText(node, text, block, record, `${section.id}:${blockIndex}`);
      }
      if (representedPrompt) container.append(el("button", { type: "button", class: "mmc-tech-reset-original", text: t("Review prompt above"),
        onclick: () => { application.scrollIntoView({ block: "center" }); preview.focus({ preventScroll: true }); } }));
      for (const [index, media] of (section.media ?? []).entries()) appendMedia(container, { ...media,
        alt: media.alt === detail.title ? media.alt : localized(media.alt, byIndex(sectionTranslation?.media, index)?.alt) });
      article.append(container);
    }
    // Assets not attached to a heading still remain available, rather than
    // silently dropping a film strip or illustrative image from the archive.
    const extras = el("section", { class: "mmc-tech-source-section" }, [el("h3", { text: t("Additional source media") })]);
    for (const [index, media] of (detail.media ?? []).entries()) {
      const alt = media.alt === detail.title ? media.alt : localized(media.alt, byIndex(translation?.media, index)?.alt);
      if (Array.isArray(arrangement?.articleMediaPaths) && !arrangement.articleMediaPaths.includes(media.path)) continue;
      appendMedia(extras, { ...media, alt });
    }
    if (extras.children.length > 1) article.append(extras);
    const recommended = (arrangement?.recommendedIds ?? []).map((id) => catalog.items.find((item) => item.id === id)).filter(Boolean);
    if (recommended.length) article.append(el("section", { class: "mmc-tech-source-section" }, [
      el("h3", { text: t("Related techniques") }), el("div", { class: "mmc-tech-recommended" },
        recommended.map((item, index) => techniqueLink(item, item.title, `related:${index}`, "mmc-tech-card-link"))),
    ]));
    detailTranslationNote.textContent = translatedFields === 0 ? t("English explanation — translation is not available yet.")
      : translatedFields < sourceFields ? t("Partly translated; missing explanations are shown in English.")
      : t("Translated explanation. Prompts and technique names remain in English.");
    detailTranslationNote.dataset.translation = translatedFields === 0 ? "missing"
      : translatedFields < sourceFields ? "partial" : "complete";
    detailTranslationNote.hidden = locale === "en" || translatedFields > 0 && translatedFields === sourceFields;
    detailBody.replaceChildren(article);
    detailBody.scrollTop = 0;
    renderDetailBookmark();
    renderApplication();
    for (const video of detailVideos) startDetailVideo(video);
  }
  async function selectItem(item, { internal = false, restore = null } = {}) {
    if (closed) return;
    closeTargetPicker?.();
    releaseTargetEditors();
    previewBox.closeMenu();
    thumbnails.setSuspended(true);
    releaseDetails();
    detailController?.abort();
    detailController = new AbortController();
    const version = ++selectionVersion;
    if (!detailOpen) { listScroll = listView.scrollTop; listFocusId = item.id; }
    if (!internal) history.length = 0;
    detailOpen = true;
    listView.hidden = true;
    inspector.hidden = false;
    count.hidden = true;
    detailName.textContent = item.title;
    detailBookmark.hidden = true;
    previousButton.hidden = !history.length;
    backButton.focus({ preventScroll: true });
    selectedId = item.id;
    selected = null;
    translatedDetail = null;
    refineAcknowledgement.checked = false;
    application.hidden = true;
    updateApplyButton();
    for (const button of grid.querySelectorAll(".mmc-tech-card")) button.setAttribute("aria-pressed", String(button.dataset.technique === selectedId));
    detailBody.replaceChildren(el("p", { class: "mmc-tech-empty", text: t("Loading technique…") }));
    try {
      const detail = detailCache.get(item.id) ?? await loadJson(item.detail, detailController.signal);
      if (closed || version !== selectionVersion) return;
      if (!detail || detail.id !== item.id || !Array.isArray(detail.sections)) throw new Error(t("Invalid technique detail file."));
      detailCache.delete(item.id);
      detailCache.set(item.id, detail);
      while (detailCache.size > 20) detailCache.delete(detailCache.keys().next().value);
      const explanation = await loadTranslatedDetail(detail, detailController.signal);
      if (closed || version !== selectionVersion) return;
      translatedDetail = explanation;
      selected = detail;
      if (restore) {
        currentTarget = availableTargets.find((entry) => entry.id === restore.targetId) ?? restore.target ?? null;
        if (currentTarget) targetSelect.value = currentTarget.id;
        mode = restore.mode;
      }
      renderDetail(detail);
      if (restore) {
        detailBody.scrollTop = restore.scroll;
        const restoreFocus = [...detailBody.querySelectorAll("[data-nav-key]")].find((node) => node.dataset.navKey === restore.focusKey);
        restoreFocus?.focus({ preventScroll: true });
      }
      announce(availableTargets.length ? t("Choose an insertion mode and review the preview before applying.") : t("Browse-only view. Open Techniques from a prompt to apply a technique."));
    } catch (error) {
      if (closed || version !== selectionVersion || error.name === "AbortError") return;
      if (editing && item.id === edit.id) { showStoredChip(); return; }
      detailBody.replaceChildren(el("p", { text: t("Could not load technique — {error}", { error: error.message ?? error }) }),
        el("button", { type: "button", text: t("Retry"), onclick: () => selectItem(item, { internal: true, restore }) }));
    }
  }
  async function loadCatalog() {
    grid.replaceChildren(el("p", { class: "mmc-tech-empty", text: t("Loading technique catalogue…") }));
    try {
      const data = catalogCache ?? await loadJson("catalog.json", controller.signal);
      if (closed) return;
      if (data?.version !== 1 || !Array.isArray(data.categories) || !Array.isArray(data.items)) throw new Error(t("Invalid technique catalogue."));
      catalog = data;
      catalogCache = data;
      const [translated, layout] = await Promise.all([loadTranslatedCatalog(data),
        structureCache ? Promise.resolve(structureCache) : loadJson("structure.json", controller.signal).catch(() => null)]);
      translatedCatalog = translated;
      structure = layout?.version === 1 && layout.sourceCapturedAt === data.capturedAt && layout.offsetEncoding === "utf16" ? layout : null;
      if (structure) structureCache = structure;
      if (closed) return;
      if (category && !data.categories.some((entry) => entry.id === category)) category = "";
      const requestedTechnique = initialTechnique ?? (editing ? edit.id : null);
      if (requestedTechnique) {
        const initial = data.items.find((entry) => entry.id === requestedTechnique);
        if (initial) { category = initial.categoryId; query = ""; search.value = ""; onlyBookmarks = false; }
      }
      renderCategories();
      renderGrid();
      listView.scrollTop = Number(view.scroll) || 0;
      // Reopening the library normally starts with its full-width list. Only
      // an explicit applied-technique/deep link opens a detail immediately.
      const previous = requestedTechnique && catalog.items.find((entry) => entry.id === requestedTechnique);
      if (previous) selectItem(previous);
      else if (editing) showStoredChip();
      else announce(t("Previews play automatically. Select a technique to read its examples and instructions."));
    } catch (error) {
      if (closed || error.name === "AbortError") return;
      count.textContent = "";
      grid.replaceChildren(el("p", { text: t("Could not load local technique catalogue — {error}", { error: error.message ?? error }) }),
        el("button", { type: "button", text: t("Retry"), onclick: loadCatalog }));
      // A saved chip keeps its authored body even when its article has been
      // removed or the optional local catalogue cannot be read.
      if (editing) { showStoredChip(); return; }
      announce(t("No catalogue was loaded. Check that the offline library files are installed."), true);
    }
  }
  function showStoredChip() {
    if (closed || !editing) return;
    catalog ??= { items: [], categories: [] };
    detailOpen = true;
    listView.hidden = true;
    inspector.hidden = false;
    count.hidden = true;
    selectedId = edit.id;
    selected = { id: edit.id, title: edit.title || edit.id, categoryTitle: "Technique chip",
      sections: [], media: [], prompt: { guidance: [edit.text], example: edit.text } };
    translatedDetail = null;
    detailName.textContent = selected.title;
    renderSubstitutions();
    renderDetail(selected);
    announce(t("The local article is unavailable. You can still edit or remove this saved chip."));
    preview.focus({ preventScroll: true });
  }
  renderSubstitutions();
  loadCatalog();
  return close;
}
