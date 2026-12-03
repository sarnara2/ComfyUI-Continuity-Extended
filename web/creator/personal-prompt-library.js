import { api } from "../../../scripts/api.js";
import { el, icon, mountOverlay } from "./dom.js";
import { personalPromptField } from "./personal-prompt-field.js";
import { openPicker } from "./picker.js";
import { revealContent } from "./content-motion.js";
import { renderDiagnostic } from "./server-messages.js";
import { libraryLabel as L } from "./personal-prompt-library-labels.js";
import { libraryCss } from "./personal-prompt-library-style.js";
import { patchViewPrefs, readViewPrefs } from "./viewprefs.js";
import { mountSwapComposer } from "./bfs-swap-preset.js";

const endpoint = "/continuity/personal-prompt-library";
const clone = value => JSON.parse(JSON.stringify(value));
const favoriteOrder = (a, b) => Number(a.starred_at) - Number(b.starred_at);
const views = [["small", "Small thumbnails"], ["large", "Large thumbnails"], ["details", "Details"]];
let dialogNumber = 0;

function pill(text, click, attrs = {}) {
  return el("button", { type: "button", class: "mmc-pill", text: L(text), onclick: click, ...attrs });
}
function tool(text, glyph, click, attrs = {}) {
  return el("button", { type: "button", class: "mmc-pill mmc-library-icon", title: L(text),
    "aria-label": L(text), onclick: click, ...attrs }, [icon(glyph, 15)]);
}
function thumbnail(media, mini = false) {
  if (!media || !["image", "video"].includes(media.kind) || typeof media.src !== "string"
      || !media.src.startsWith(endpoint + "/media/")) return null;
  const video = media.kind === "video";
  return el(video ? "video" : "img", { class: mini ? "mmc-library-mini" : "mmc-library-media",
    src: api.apiURL(media.src), alt: video ? null : (mini ? "" : media.name || ""), "aria-label": video && !mini ? media.name : null,
    "aria-hidden": mini ? true : null,
    controls: video && !mini, playsinline: video, preload: video ? "metadata" : null, loading: video ? null : "lazy" });
}
async function request(suffix, method = "GET", body) {
  const response = await api.fetchApi(endpoint + suffix, { method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || data.message || String(response.status)), {
    status: response.status, code: data.error_code || data.code, detail: data.detail,
  });
  return data;
}

function dialog(title, node, close) {
  const previous = document.activeElement;
  const overlay = el("div", { class: "mmc-overlay mmc-library-overlay" }, [node]);
  node.setAttribute("role", "dialog");
  node.setAttribute("aria-modal", "true");
  node.setAttribute("aria-label", L(title));
  const unmount = mountOverlay(overlay, close, { abovePopovers: true });
  // Keep keyboard focus inside the topmost dialog, including when the picker is nested.
  overlay.addEventListener("keydown", event => {
    if (event.key !== "Tab" || [...document.querySelectorAll(".mmc-overlay")].at(-1) !== overlay) return;
    const stops = [...node.querySelectorAll("button,input,textarea,select,video[controls],summary,[contenteditable='true'],[tabindex='0']")]
      .filter(control => !control.disabled && control.tabIndex !== -1 && control.getClientRects().length && !control.closest("[inert]"));
    if (!stops.length) return;
    const end = event.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === end) { event.preventDefault(); (event.shiftKey ? stops.at(-1) : stops[0]).focus(); }
  });
  return (restoreFocus = true) => { unmount(); if (restoreFocus && previous?.isConnected) previous.focus({ preventScroll: true }); };
}

function confirmAction(message, action) {
  return new Promise(resolve => {
    const cancel = pill("Cancel", () => finish(false));
    const go = pill(action, () => finish(true));
    const box = el("div", { class: "mmc-modal mmc-library-form" }, [
      el("div", { class: "mmc-library-confirm", text: L(message) }), el("footer", {}, [cancel, go]),
    ]);
    const unmount = dialog(message, box, () => finish(false));
    function finish(value) { unmount(); resolve(value); }
    cancel.focus();
  });
}

export function openPersonalPromptLibrary({ onInsert = null, onClose = null, projectId = null,
  swapContext = {}, isInsertionCurrent = () => true } = {}) {
  if (!document.getElementById("mmc-personal-library-css")) {
    document.head.append(el("style", { id: "mmc-personal-library-css", text: libraryCss }));
  }
  const owner = api.user;
  const viewContext = "prompt-library:view:" + String(owner || "default").slice(0, 150);
  let view = readViewPrefs(viewContext).view || "small";
  const packsList = el("div", { class: "mmc-library-list", "aria-label": L("Prompt cards") });
  const entryList = el("div", { class: "mmc-library-list mmc-library-entries", "aria-label": L("Prompts"), "data-view": view });
  const packBar = el("div", { class: "mmc-library-bar" });
  const entryBar = el("div", { class: "mmc-library-bar" });
  const status = el("div", { class: "mmc-library-status", role: "status" });
  const closeButton = pill("Close", () => close());
  const viewButtons = views.map(([mode, label]) => el("button", { type: "button", text: L(label),
    class: "mmc-picker-view-opt", "data-library-view": mode, "aria-pressed": String(view === mode), onclick: () => {
      if (!sameUser() || view === mode) return;
      view = mode;
      patchViewPrefs(viewContext, { view });
      render();
    } }));
  const viewControl = el("div", { class: "mmc-picker-view-modes", role: "group",
    "aria-label": L("File display mode") }, viewButtons);
  const pane = (bar, list) => el("section", { class: "mmc-library-pane" }, [bar, list]);
  const body = el("div", { class: "mmc-library-body" }, [pane(packBar, packsList), pane(entryBar, entryList)]);
  const composerHost = el("div", { class:"mmc-library-swap-host" });
  const composerStatus = el("div", { class:"mmc-library-status", role:"status" });
  let disposeComposer = null;
  const tabId = "mmc-prompt-" + ++dialogNumber;
  const tabNames = [["library","Personal prompt library"],["swap","Replacement composer"]];
  const panels = new Map(tabNames.map(([key]) => [key, el("section", {
    class:"mmc-library-tab-panel", id:tabId + "-" + key, role:"tabpanel", hidden:key !== "library",
    "aria-labelledby":tabId + "-tab-" + key, "data-library-panel":key,
  }, key === "library" ? [status,body] : [composerStatus,composerHost])]));
  const tabs = tabNames.map(([key,label]) => el("button", { class:"mmc-pill", type:"button", role:"tab",
    text:L(label), id:tabId + "-tab-" + key, "aria-controls":tabId + "-" + key, "data-library-tab":key,
    tabindex:key === "library" ? 0 : -1, "aria-selected":String(key === "library"), onclick:() => activate(key),
    onkeydown:event => {
      if (!["ArrowRight","ArrowLeft","Home","End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? "library" : event.key === "End" ? "swap" : key === "library" ? "swap" : "library";
      activate(next); tabs.find(button => button.dataset.libraryTab === next)?.focus();
    },
  }));
  function activate(selected) {
    if (!sameUser() || busy) return;
    const swapping = selected === "swap";
    for (const tab of tabs) {
      const active = tab.dataset.libraryTab === selected;
      tab.setAttribute("aria-selected",String(active)); tab.tabIndex = active ? 0 : -1;
      panels.get(tab.dataset.libraryTab).hidden = !active;
    }
    viewControl.hidden = swapping;
    if (swapping && !disposeComposer) {
      if (!isInsertionCurrent()) {
        composerStatus.textContent = L("The selected field is no longer available.");
        return;
      }
      disposeComposer = mountSwapComposer(composerHost, { ...swapContext,
        isCurrent:() => sameUser() && isInsertionCurrent(),
        onError:error => { composerStatus.textContent = error?.message || L("The selected field is no longer available."); },
        onInsert:({mode,text}) => insert(mode, {id:"swap-composer", title:L("Replacement composer"), prompt:text}, composerStatus),
      });
    }
  }
  const box = el("div", { class: "mmc-modal mmc-library" }, [
    el("header", { class: "mmc-library-head" }, [onInsert
      ? el("div", { class:"mmc-library-tabs",role:"tablist","aria-label":L("Prompt tools") }, tabs)
      : el("strong", { text: L("Personal prompt library") }),
      el("div", { class: "mmc-library-head-tools" }, [viewControl, closeButton])]),
    ...(onInsert ? panels.values() : [status,body]),
  ]);
  const unmount = dialog("Personal prompt library", box, close);
  let library = null, activeId = "", expanded = "", packStars = false, entryStars = false;
  let busy = false, disposed = false, drag = null;
  const sameUser = () => !disposed && api.user === owner;
  const pack = (data, id) => data.find(row => row.id === id);
  const entry = (data, parent, id) => pack(data, parent)?.prompts.find(row => row.id === id);
  function close(restoreFocus = true) {
    if (busy || disposed) return;
    disposed = true;
    disposeComposer?.();
    onClose?.();
    unmount(restoreFocus);
  }
  function showError(place, error, action) {
    const conflict = error.status === 409;
    renderDiagnostic(place, error, { message: L(conflict ? "The library changed. Reload it before saving." : action) });
    if (conflict) place.append(pill("Reload library", async () => {
      if (await load(place)) place.replaceChildren();
    }));
  }
  function readLibrary(result) {
    if (!Array.isArray(result.packs) || !Number.isInteger(result.revision)) throw Error(L("Could not load the prompt library."));
    library = result;
    if (!pack(library.packs, activeId)) activeId = library.packs[0]?.id || "";
  }
  async function load(place = status) {
    try {
      const result = await request("");
      if (!sameUser()) return false;
      if (!library || !Number.isInteger(result.revision) || result.revision >= library.revision) readLibrary(result);
      place.replaceChildren();
      render();
      return true;
    } catch (error) {
      if (sameUser()) {
        showError(place, error, "Could not load the prompt library.");
        if (error.status !== 409) place.append(pill("Reload library", () => load(place)));
      }
      return false;
    }
  }
  async function save(change, { place = status, after = () => {} } = {}) {
    if (busy || !library || !sameUser()) return false;
    busy = true; body.inert = true;
    try {
      const packs = clone(library.packs);
      change(packs);
      const result = await request("", "PUT", { revision: library.revision, packs });
      if (!sameUser()) return false;
      readLibrary(result); place.replaceChildren(); after(); render();
      return true;
    } catch (error) {
      if (sameUser()) showError(place, error, "Could not save the prompt library.");
      return false;
    } finally { busy = false; body.inert = false; }
  }
  function toggleStar(parent, id) {
    return save(rows => {
      const target = id ? entry(rows, parent, id) : pack(rows, parent);
      if (!target) throw Error(L("The selected item is no longer available."));
      const previous = rows.flatMap(row => [row.starred_at, ...row.prompts.map(p => p.starred_at)]);
      target.starred_at = target.starred_at != null ? null : previous.reduce((stamp, value) => Math.max(stamp, (Number(value) || 0) + 1), Date.now());
    });
  }
  function move(parent, from, to) {
    return save(packs => {
      const rows = parent ? pack(packs, parent)?.prompts : packs;
      const ix = rows?.findIndex(row => row.id === from), dest = rows?.findIndex(row => row.id === to);
      if (ix == null || ix < 0 || dest == null || dest < 0) throw Error(L("The selected item is no longer available."));
      rows.splice(dest, 0, rows.splice(ix, 1)[0]);
    });
  }
  function reorder(row, parent, item, rows, sorted) {
    if (sorted) return [];
    const ix = rows.indexOf(item);
    row.draggable = true;
    row.addEventListener("dragstart", event => {
      if (event.target.closest("video,img,textarea,input")) { event.preventDefault(); return; }
      drag = { parent, id: item.id }; event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", item.id);
    });
    row.addEventListener("dragend", () => { drag = null; });
    row.addEventListener("dragover", event => { if (drag?.parent === parent && drag.id !== item.id) event.preventDefault(); });
    row.addEventListener("drop", event => {
      if (drag?.parent !== parent || drag.id === item.id) return;
      event.preventDefault(); const from = drag.id; drag = null; void move(parent, from, item.id);
    });
    return [tool("Move up", "arrowUp", () => move(parent, item.id, rows[ix - 1].id), { disabled: ix === 0 }),
      tool("Move down", "arrowUp", () => move(parent, item.id, rows[ix + 1].id), { disabled: ix === rows.length - 1, "data-down": "" })];
  }
  async function remove(parent, id = null, place = status) {
    if (!await confirmAction(id ? "Delete this prompt?" : "Delete this card and its prompts?", "Delete")) return;
    await save(rows => {
      const list = id ? pack(rows, parent)?.prompts : rows;
      const ix = list?.findIndex(row => row.id === (id || parent));
      if (ix == null || ix < 0) throw Error(L("The selected item is no longer available."));
      list.splice(ix, 1);
    }, { place });
  }
  async function insert(mode, item, place = status) {
    try {
      if (!sameUser() || !onInsert || (place === composerStatus && !isInsertionCurrent())) {
        place.textContent = L("The selected field is no longer available.");
        return false;
      }
      const accepted = await onInsert({ mode, entry: clone(item) });
      if (accepted === false) place.textContent = L("The selected field is no longer available.");
      else close(false);
      return accepted !== false;
    } catch (error) {
      renderDiagnostic(place, error, { message: error.message || L("The selected field is no longer available.") });
      return false;
    }
  }

  function rowKey(node, key) { node.dataset.item = key; return node; }
  function render() {
    const focus = document.activeElement?.closest("[data-item]");
    const focusControl = focus?.contains(document.activeElement) ? [...focus.querySelectorAll("button")].indexOf(document.activeElement) : -1;
    const positions = new Map([...box.querySelectorAll("[data-item]")].map(node => [node.dataset.item, node.getBoundingClientRect()]));
    const topPack = packsList.scrollTop, topPrompt = entryList.scrollTop;
    entryList.dataset.view = view;
    for (const button of viewButtons) button.setAttribute("aria-pressed", String(button.dataset.libraryView === view));
    if (!library) return;
    const current = pack(library.packs, activeId);
    const starFilter = (label, pressed, action) => tool(label, "star", action, { "aria-pressed": pressed });
    packBar.replaceChildren(el("strong", { text: L("Prompt cards") }), starFilter("Favorite cards", packStars, () => { packStars = !packStars; render(); }),
      tool("Add card", "plus", () => edit(null, null)));
    entryBar.replaceChildren(el("strong", { text: entryStars ? L("Favorite prompts") : current?.title || L("Prompts") }),
      starFilter("Favorite prompts", entryStars, () => { entryStars = !entryStars; expanded = ""; render(); }),
      tool("Add prompt", "plus", () => edit(current.id, null), { disabled: !current }));
    packsList.replaceChildren(); entryList.replaceChildren();
    const visiblePacks = packStars ? library.packs.filter(row => row.starred_at != null).sort(favoriteOrder) : library.packs;
    for (const item of visiblePacks) {
      const row = rowKey(el("div", { class: "mmc-library-row", "data-selected": item === current ? "" : null }), item.id);
      row.append(el("button", { class: "mmc-library-select", type: "button", "aria-pressed": item === current,
        onclick: () => { activeId = item.id; entryStars = false; expanded = ""; render(); entryList.scrollTop = 0; revealContent(entryList); } },
      [icon("folder", 16), el("span", { text: item.title })]),
      starFilter("Favorite", item.starred_at != null, () => toggleStar(item.id)),
      tool("Edit card", "edit", () => edit(null, item.id)), ...reorder(row, "", item, library.packs, packStars));
      packsList.append(row);
    }
    if (!visiblePacks.length) packsList.append(el("p", { class: "mmc-library-empty", text: L(packStars ? "No favorite cards." : "No cards yet.") }));
    const visibleEntries = entryStars
      ? library.packs.flatMap(p => p.prompts.filter(v => v.starred_at != null).map(item => ({ parent: p, item }))).sort((a,b) => favoriteOrder(a.item,b.item))
      : (current?.prompts || []).map(item => ({ parent: current, item }));
    for (const { parent, item } of visibleEntries) {
      const key = parent.id + "/" + item.id, open = expanded === key;
      const tiled = !open && view !== "details";
      const article = rowKey(el("article", { class: tiled ? "mmc-library-entry mmc-library-tile" : "mmc-library-entry", open }), key);
      const row = el("div", { class: "mmc-library-row" });
      const title = el("span", { text: item.title });
      if (entryStars) title.append(el("small", { class: "mmc-library-source", text: parent.title }));
      if (!open && view === "details") title.append(el("small", { class: "mmc-library-summary", "aria-hidden": true, text: item.note || item.prompt }));
      const mini = !open ? thumbnail(item.thumbnail, true) : null;
      const cover = tiled ? el("span", { class: "mmc-library-cover", "aria-hidden": true },
        [mini || icon("image", 20)]) : mini;
      const selector = el("button", { class: "mmc-library-select", type: "button", "aria-expanded": open,
        onclick: () => { expanded = open ? "" : key; render(); } }, [
        tiled ? cover : null,
        el("span", { class: "mmc-library-name" }, [icon("chevron", 14), !tiled ? cover : null, title]),
      ]);
      row.append(selector, starFilter("Favorite", item.starred_at != null, () => toggleStar(parent.id, item.id)),
        tool("Edit prompt", "edit", () => edit(parent.id, item.id)), ...reorder(row, parent.id, item, parent.prompts, entryStars));
      article.append(row);
      if (open) {
        const controls = el("div", { class: "mmc-library-actions" });
        if (onInsert) controls.append(pill("Insert text", () => insert("text", item)), pill("Insert chip", () => insert("chip", item)));
        const excerpt = el("div", { class: "mmc-library-copy" }, [el("p", { text: item.prompt }), item.note ? el("p", { text: item.note }) : null]);
        article.append(el("div", { class: "mmc-library-entry-body" }, [thumbnail(item.thumbnail), excerpt, onInsert ? controls : null]));
      }
      entryList.append(article);
    }
    if (!visibleEntries.length) entryList.append(el("p", { class: "mmc-library-empty", text: L(entryStars ? "No favorite prompts." : current ? "No prompts yet." : "Create or select a card.") }));
    packsList.scrollTop = topPack; entryList.scrollTop = topPrompt;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const node of box.querySelectorAll("[data-item]")) {
      const key = node.dataset.item;
      if (focusControl >= 0 && key === focus?.dataset.item) node.querySelectorAll("button")[focusControl]?.focus({ preventScroll: true });
      if (reduced || !node.animate) continue;
      const before = positions.get(key), after = node.getBoundingClientRect();
      const dx = before?.left - after.left, dy = before?.top - after.top;
      if (before && Math.abs(before.height - after.height) > 1) {
        node.animate([{ height: before.height + "px" }, { height: after.height + "px" }], { duration:160, easing:"ease-out" });
      } else if (before && Math.hypot(dx, dy) > 1) node.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration:180, easing:"ease-out" });
      else if (!before) revealContent(node);
    }
  }

  function edit(parent, id) {
    const key = id || crypto.randomUUID();
    const isPrompt = !!parent;
    const source = id && (isPrompt ? entry(library.packs, parent, id) : pack(library.packs, id));
    const data = source ? clone(source) : { title: "", prompt: "", note: "", thumbnail: null };
    const editable = row => JSON.stringify(isPrompt ? [row.title, row.prompt, row.note, row.thumbnail] : [row.title]);
    const original = editable(data);
    const title = isPrompt ? (id ? "Edit prompt" : "Add prompt") : (id ? "Edit card" : "Add card");
    let uploading = false, closed = false, changedMedia = data.thumbnail;
    const name = el("input", { type: "text", required: true, maxlength:160, autocomplete: "off" });
    name.value = data.title;
    const prompt = isPrompt ? personalPromptField(data.prompt, null, { rows: 3, limit: 60000, plainValue: true, ariaLabel: L("Prompt") }) : null;
    const note = el("textarea", { rows: 2, maxlength:60000 }); note.value = data.note || "";
    const fields = el("div", { class: "mmc-library-fields" });
    const field = (text, input) => el("label", {}, [el("span", { text: L(text) }), input]);
    fields.append(field("Title", name));
    const thumb = el("div", { class: "mmc-library-actions" });
    if (isPrompt) fields.append(el("div", { class: "mmc-library-prompt-field" }, [el("span", { text: L("Prompt") }), prompt]), field("Note", note), thumb);
    const formStatus = el("div", { class: "mmc-library-status", role: "status" });
    const submit = pill("Save", () => {}, { type: "submit", class: "mmc-pill mmc-project-primary" });
    const cancel = pill("Cancel", cancelEdit);
    const trash = id ? tool("Delete", "trash", async () => {
      if (uploading || busy) return;
      await remove(parent || id, isPrompt ? id : null, formStatus);
      if (!pack(library.packs, parent || id) || (isPrompt && !entry(library.packs, parent, id))) dismiss();
    }) : null;
    const form = el("form", { class:"mmc-modal mmc-library-form" }, [
      el("header", {}, [el("strong", { text: L(title) }), trash]), fields, formStatus, el("footer", {}, [cancel, submit]),
    ]);
    const unmountForm = dialog(title, form, cancelEdit);
    function values() { return { title: name.value.trim(), ...(isPrompt ? {prompt: prompt.value, note: note.value, thumbnail: changedMedia} : {}) }; }
    function dismiss() { if (!closed) { closed = true; unmountForm(); } }
    async function cancelEdit() {
      if (uploading || busy || closed) return;
      if (editable(values()) !== original && !await confirmAction("Discard unsaved edits?", "Discard")) return;
      dismiss();
    }
    async function pick() {
      if (busy || uploading || !sameUser()) return;
      uploading = true;
      try {
        const chosen = await openPicker({ browse: true, selectionPurpose: "personal-prompt-thumbnail", rememberSelection: false,
          kinds: ["image", "video", "renders"], kind: "image", single: true });
        if (!chosen?.[0]?.path || closed || !sameUser()) return;
        form.inert = true;
        const path = chosen[0].path;
        const payload = { path, ...(projectId && path.startsWith("project-ref:") ? { project_id: projectId } : {}) };
        const result = await request("/media", "POST", payload);
        if (closed || !sameUser()) return;
        if (!result.thumbnail || !["image","video"].includes(result.thumbnail.kind) || !result.thumbnail.src) throw Error(L("Could not save the thumbnail."));
        changedMedia = result.thumbnail; formStatus.replaceChildren(); drawThumb();
      } catch (error) { if (!closed) showError(formStatus, error, "Could not save the thumbnail."); }
      finally { form.inert = false; uploading = false; }
    }
    function drawThumb() {
      thumb.replaceChildren();
      const preview = thumbnail(changedMedia);
      if (preview) thumb.append(preview);
      thumb.append(pill("Choose thumbnail", pick));
      if (changedMedia) thumb.append(tool("Remove thumbnail", "trash", () => { changedMedia = null; drawThumb(); }));
    }
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (busy || uploading || closed || !form.reportValidity()) return;
      const next = values();
      if (!next.title) { name.focus(); return; }
      if (isPrompt && !next.prompt.trim()) { prompt.focus(); return; }
      const target = isPrompt ? entry(library.packs, parent, key) : pack(library.packs, key);
      if (id && !target) { formStatus.textContent = L("The selected item is no longer available."); return; }
      if (target && editable(target) !== original && editable(target) !== editable(next)
          && !await confirmAction("The saved item changed. Replace it with your edits?", "Replace")) return;
      form.inert = true;
      const saved = await save(rows => {
        const group = isPrompt ? pack(rows, parent) : null;
        if (isPrompt && !group) throw Error(L("The selected item is no longer available."));
        const existing = isPrompt ? entry(rows, parent, key) : pack(rows, key);
        if (existing) Object.assign(existing, next);
        else (group?.prompts || rows).push({ id:key, ...next, starred_at:null, ...(isPrompt ? {} : {prompts:[]}) });
      }, { place: formStatus, after() {
        activeId = parent || key;
        if (isPrompt) { if (!id) entryStars = false; expanded = parent + "/" + key; }
        else if (!id) packStars = false;
      } });
      if (saved) dismiss();
      form.inert = false;
      if (saved) {
        const changed = [...box.querySelectorAll("[data-item]")].find(row => row.dataset.item === (isPrompt ? parent + "/" + key : key));
        changed?.querySelector("button")?.focus({ preventScroll:true });
        changed?.scrollIntoView({ block:"nearest" });
      }
    });
    if (isPrompt) drawThumb();
    name.focus();
  }
  status.textContent = L("Loading…");
  closeButton.focus();
  void load().then(ok => { if (ok && sameUser()) status.replaceChildren(); });
  return { close };
}

