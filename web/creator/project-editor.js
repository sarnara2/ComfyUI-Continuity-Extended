import { api } from "../../../scripts/api.js";
import { chooseStorageLocation, FORM_HEADERS, noteProjectVideoAccess, primeSettings, settingsPrimed, stillUrl } from "./api.js";
import { el, icon, mountOverlay, svg } from "./dom.js";
import { t, watchUiLocale } from "./i18n.js";
import { loadProjectGallery, setProjectGalleryOption, loadProjectGalleryMode, setProjectGalleryMode } from "./project-gallery.js";
import { ProjectHistory, ProjectSession, projectJournal, projectUuid,
  projectDraftMatchesHead, reconcileProjectDrafts, sameProjectSnapshot as sameSnapshot } from "./project-session.js";
import { parseTimeline, editedSince, serializeTimelineForGeneration, submittedCardStamps } from "./state.js";
import { restoreTranslationData } from "./translation-state.js";
import { blankProjectSnapshot, matchesLoadedProjectSnapshot } from "./project-snapshot.js";
import { chooseRemoval } from "./delete-choice.js";
import { notePresentProjectReferences, refreshProjectReferenceStatus } from "./project-reference-status.js";
import { diagnosticMessage, localizeDiagnostic, renderDiagnostic } from "./server-messages.js";

export async function projectRequest(path = "", method = "GET", data) {
  const options = { method,
    ...(data === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  };
  let response;
  try { response = await api.fetchApi(`/continuity/projects${path}`, options); }
  catch (cause) {
    if (cause?.name !== "TypeError" && cause?.name !== "NetworkError") throw cause;
    throw Object.assign(new Error(t("Could not connect to the server"), { cause }), { code: "project_connection_failed" });
  }
  let result;
  try { result = await response.json(); }
  catch { result = {}; }
  if (!response.ok) {
    const message = result.error || result.message;
    throw Object.assign(new Error(message ? t(message) : `${t("Project request failed")} (${response.status})`), {
      status: response.status, code: result.code, detail: result.detail ?? message,
      blockingProject: result.blocking_project,
      blockingWorkflow: result.blocking_workflow, blockingPreset: result.blocking_preset,
    });
  }
  noteProjectVideoAccess(result.video_access);
  return result;
}

export function openHybridOptions({ read, write, capture, owner, prepareDirector, director }) {
  const preset = read() ?? {};
  const initialOwner = owner();
  const mode = el("select", { class: "mmc-project-field", "aria-label": t("Generation mode") }, [
    el("option", { value: "classic", text: t("Current chain"), selected: !preset.mode }),
    el("option", { value: "hybrid", text: t("Hybrid Windows"), selected: preset.mode === "hybrid" }),
    el("option", { value: "director", text: t("Window Director"), selected: preset.mode === "director" }),
  ]);
  const [window, windowRow] = textField("Window length (frames)", String(preset.window_frames ?? 124));
  const [overlap, overlapRow] = textField("Overlap (frames)", String(preset.overlap_frames ?? 39));
  const [step, stepRow] = textField("Blend from step", String(preset.switch_step ?? ""), "Auto");
  const [rewind, rewindRow] = textField("Window to rewind to", "1");
  const directorControls = el("div", { class: "mmc-project-actions" }, [
    button("Render window", () => run("reroll")), button("Approve window", () => run("approve")),
    button("Rewind", () => run("rewind")), button("Blend all windows", () => run("blend")),
  ]);
  const ui = dialog("Continuous generation", [mode, windowRow, overlapRow, stepRow, rewindRow, directorControls,
    button("Save", () => ui.run(async () => { apply(); ui.close(); })),
  ]);
  function update() {
    windowRow.hidden = overlapRow.hidden = stepRow.hidden = mode.value === "classic";
    rewindRow.hidden = directorControls.hidden = mode.value !== "director";
  }
  mode.addEventListener("change", update);
  update();
  function checkOwner() {
    if (!ui.content.isConnected || owner() !== initialOwner) {
      throw new Error(t("The timeline changed. Try this action again."));
    }
  }
  function inputs() {
    return JSON.stringify([mode.value, window.value, overlap.value, step.value, rewind.value]);
  }
  async function submitDirectorPlan(submit) {
    checkOwner();
    const body = capture(), encoded = JSON.stringify(body), fields = inputs();
    const response = await api.fetchApi("/continuity/window-director/plan", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const plan = await response.json();
    function check() {
      checkOwner();
      if (inputs() !== fields || JSON.stringify(capture()) !== encoded) {
        throw new Error(t("The timeline changed. Try this action again."));
      }
    }
    check();
    if (!response.ok || !plan.signature || !Array.isArray(plan.windows)) {
      throw new Error(t(plan.error || "Window Director is unavailable for this timeline."));
    }
    await submit(plan, check);
  }
  function apply() {
    checkOwner();
    if (mode.value === "classic") return write(null);
    const length = Number(window.value), across = Number(overlap.value);
    const switchStep = step.value.trim() ? Number(step.value) : null;
    if (!Number.isInteger(length) || length < 22 || length > 16384 || (length - 5) % 17 || !Number.isInteger(across)
        || across < 5 || (across - 5) % 17 || across > length - 17
        || (switchStep !== null && (!Number.isInteger(switchStep) || switchStep < 1 || switchStep > 200))) {
      throw new Error(t("Choose a valid H3 window, overlap and blend step."));
    }
    write({ mode: mode.value, window_frames: length, overlap_frames: across,
      ...(switchStep === null ? {} : { switch_step: switchStep }) });
  }
  function run(action) {
    return ui.run(async () => {
      apply();
      const fields = inputs();
      const before = JSON.stringify(capture());
      const id = await prepareDirector();
      // Preparing a Director job must preserve the submitted project and settings.
      const ready = capture();
      const bound = JSON.stringify(ready);
      if (ready.piece?.project_id === id) {
        ready.piece = { ...ready.piece };
        delete ready.piece.project_id;
      }
      if (inputs() !== fields || (before !== bound && before !== JSON.stringify(ready))) {
        throw new Error(t("The timeline changed. Try this action again."));
      }
      await submitDirectorPlan((plan, check) => director(plan, action, Number(rewind.value), id, check));
      ui.close();
    });
  }
}

export async function importProjectFiles(id, paths) {
  const { assets } = await projectRequest(`/${id}/references/import`, "POST", { paths });
  notePresentProjectReferences(id, assets?.map(asset => asset.path));
  return assets;
}

export async function uploadProjectFile(id, file, { agentSession } = {}) {
  const body = new FormData();
  body.append("file", file);
  const path = agentSession
    ? `/continuity/prompt-editor/${encodeURIComponent(id)}/management/attachments?session_id=${encodeURIComponent(agentSession)}`
    : `/continuity/projects/${id}/references`;
  const response = await api.fetchApi(path, { method: "POST", headers: FORM_HEADERS, body });
  const value = await response.json();
  if (!response.ok) throw Object.assign(new Error(t(value.error || "Project request failed")), {
    status: response.status, code: value.code, detail: value.detail ?? value.error,
  });
  notePresentProjectReferences(id, [value.path]);
  return { ...value, name: file.name, size: file.size, mtime: Date.now() / 1000, subfolder: "" };
}

const client = {
  create: body => projectRequest("", "POST", body),
  save: (id, body) => projectRequest(`/${id}`, "PUT", body),
  async proveBase(row, head) {
    const { matched, current_revision } = await projectRequest(`/${encodeURIComponent(row.id)}/previous-snapshot-match`, "POST", {
      revision: row.revision, head_revision: head.revision, snapshot: row.base_snapshot,
    });
    if (current_revision !== head.revision) throw Object.assign(new Error(t("Project request failed")), {
      status: 409, code: "project_revision_conflict",
    });
    return matched === true;
  },
};
// Stamps hash project-local filenames as well as authored settings. Rebase only
// takes proven current before the independent copy, preserving edits on other cards.
export function rebaseCopiedTakeStamps(original, snapshot) {
  const originalTimeline = original?.timeline;
  if (!originalTimeline?.segments?.some(card => card?.take?.stamp) || !snapshot?.timeline?.segments) return false;
  const before = parseTimeline(JSON.stringify(originalTimeline));
  const after = parseTimeline(JSON.stringify(snapshot.timeline));
  restoreTranslationData(before, original.translations);
  restoreTranslationData(after, snapshot.translations);
  const edited = editedSince(before);
  const stamps = submittedCardStamps(serializeTimelineForGeneration(after));
  let changed = false;
  for (const [i, segment] of snapshot.timeline.segments.entries()) {
    const take = segment.take;
    if (take?.stamp && !edited.has(i) && take.stamp !== stamps[i]) {
      take.stamp = stamps[i];
      changed = true;
    }
  }
  return changed;
}

async function finishProjectCopy(response, original, operationId = projectUuid()) {
  const copy = response.project;
  if (copy?.revision !== 1 || !rebaseCopiedTakeStamps(original, copy.snapshot)) return copy;
  const saved = await client.save(copy.id, { op_id: operationId, base_revision: copy.revision, snapshot: copy.snapshot });
  return { ...copy, ...saved.project, snapshot: copy.snapshot };
}

const duplicateOperations = new Map();
function duplicateOperation(scope, source) {
  const key = `continuity-project-duplicate:${encodeURIComponent(scope)}:${source}`;
  let id = duplicateOperations.get(key);
  try {
    const stored = globalThis.localStorage.getItem(key);
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(stored ?? "") && stored !== source) id = stored;
  } catch { /* Keep the in-memory reservation when browser storage is unavailable. */ }
  id ??= projectUuid();
  duplicateOperations.set(key, id);
  try { globalThis.localStorage.setItem(key, id); } catch { /* The existing page can still retry. */ }
  return { id, complete() {
    if (duplicateOperations.get(key) === id) duplicateOperations.delete(key);
    try {
      if (globalThis.localStorage.getItem(key) === id) globalThis.localStorage.removeItem(key);
    } catch { /* The server can replay the completed operation. */ }
  } };
}

const statusText = {
  saved: "Saved", saving: "Saving…", conflict: "Save conflict · recover your edits",
};
const unavailable = error => !error.status || error.status >= 500 || [408, 425, 429].includes(error.status);

function projectSaveText(status, error) {
  if (!["local", "failed", "conflict"].includes(status)) return t(statusText[status] ?? "");
  const disconnected = error?.code === "project_connection_failed";
  if (disconnected && status === "local") return t("Saved in this browser · server unavailable");
  const message = status === "conflict" && !error?.code ? t(statusText.conflict)
    : error?.code === "project_io_failed" ? t("The project folder could not be read or written.")
      : diagnosticMessage(error, "Could not save edits");
  if (status !== "failed") return `${message} · ${t("Saved in this browser")}`;
  const browser = error?.browserError && ["QuotaExceededError", "SecurityError"].includes(error.browserError.name)
    ? localizeDiagnostic(error.browserError) : "";
  return [message, browser, t("Edits are not saved. Keep this window open.")].filter(Boolean).join(" · ");
}

function renderProjectNotices(node, notices) {
  node.replaceChildren(...notices.flatMap(({ message, error }, index) => [
    ...(index ? [" · "] : []),
    renderDiagnostic(el("span"), error, { message }),
  ]));
}

async function projectForRecovery(id) {
  try { return (await projectRequest(`/${encodeURIComponent(id)}`)).project; }
  catch (error) {
    if (unavailable(error)) return null;
    if (error.status === 404 && error.code === "project_missing") return undefined;
    throw error;
  }
}

async function matchesPreviousWorkflow(bound, remote, snapshot) {
  if (!bound.revision || remote.revision <= bound.revision) return false;
  try {
    const { matched, current_revision } = await projectRequest(`/${encodeURIComponent(bound.id)}/previous-snapshot-match`, "POST", {
      revision: bound.revision, head_revision: remote.revision, snapshot,
    });
    return matched === true && current_revision === remote.revision;
  } catch {
    // An unavailable or older backend cannot prove that this workflow was saved.
    return false;
  }
}
const button = (label, onclick, attrs = {}) => el("button", {
  class: "mmc-pill", type: "button", text: t(label), onclick, ...attrs,
});

function dialog(title, children = [], extraClass = "", headerControl = null) {
  const meter = el("div", { role: "status", class: "mmc-project-note" });
  const content = el("div", { class: `mmc-modal mmc-project-dialog ${extraClass}`, role: "dialog", "aria-label": t(title) }, [
    el("header", { class: "mmc-modal-head" }, [el("strong", { text: t(title) }), headerControl, button("Close", () => close())]),
    el("div", { class: "mmc-project-dialog-content" }, [...children, meter]),
  ]);
  const overlay = el("div", { class: "mmc-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [content]);
  const close = mountOverlay(overlay, () => close());
  const actions = new Set();
  return { content, close, meter, active: () => content.isConnected, async run(action) {
    if (actions.size) return;
    actions.add(action);
    meter.textContent = "";
    try { await action(); }
    catch (error) { if (meter.isConnected) renderDiagnostic(meter, error, { action: "Project request failed" }); }
    finally { actions.delete(action); }
  } };
}

function textField(label, value = "", placeholder = "") {
  const input = el("input", { class: "mmc-project-field", type: "text", value, placeholder: t(placeholder), "aria-label": t(label) });
  return [input, el("label", { class: "mmc-project-label" }, [el("span", { text: t(label) }), input])];
}

export function projectContactSheet(project, hidden = false) {
  const art = el("span", { class: "mmc-folder-preview-art mmc-project-art", "aria-hidden": true }, [icon("folder", 32)]);
  if (hidden) return art;
  const pictures = (project.previews ?? []).map(row => stillUrl({ ...row, mtime: project.revision })).filter(Boolean);
  const deferred = api.user && api.user !== "default" && typeof IntersectionObserver === "function" ? [] : null;
  // Keep the same three-frame fan as folder tiles. Try another saved picture if the source moved.
  for (let index = 0, slots = Math.min(3, pictures.length); index < slots; ++index) {
    const frame = el("span", { class: `mmc-folder-preview-frame mmc-folder-preview-frame-${index}` });
    const img = el("img", { alt: "", loading: "lazy", decoding: "async", draggable: "false" });
    const load = () => {
      if (!art.isConnected && img.src) return;
      const url = pictures.shift();
      if (!url) { frame.remove(); return; }
      if (!api.user || api.user === "default") { img.src = url; return; }
      // Image elements cannot attach the selected ComfyUI user header.
      void fetch(url, { headers: { "comfy-user": api.user } }).then(async response => {
        if (!response.ok) throw new Error();
        // A detached, lazy image may never begin decoding and release its URL.
        const blob = await response.blob();
        if (!img.isConnected) return;
        img.loading = "eager";
        const object = URL.createObjectURL(blob);
        const release = () => URL.revokeObjectURL(object);
        img.addEventListener("load", release, { once: true });
        img.addEventListener("error", release, { once: true });
        img.src = object;
      }).catch(load);
    };
    img.addEventListener("error", load);
    frame.appendChild(img);
    art.appendChild(frame);
    if (deferred) deferred.push(load);
    else load();
  }
  if (deferred?.length) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        deferred.forEach(load => load());
      }
    }, { rootMargin: "128px" });
    observer.observe(art);
  }
  return art;
}

function galleryTool(label, glyph, onclick, primary = false) {
  return el("button", { type: "button", class: `mmc-tool mmc-project-gallery-tool${primary ? " is-primary" : ""}`,
    "aria-label": t(label), "aria-haspopup": "dialog", onclick }, [
    el("span", { class: "mmc-tool-icon", "aria-hidden": "true" }, [icon(glyph)]), el("span", { text: t(label) }),
  ]);
}

const eye = `<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.25"/>`;
const eyeOff = `<path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9 6.4a10 10 0 0 1 3-.4c6.5 0 10 6 10 6a14 14 0 0 1-2.3 2.7M6 7.8A15 15 0 0 0 2 12s3.5 6 10 6a10 10 0 0 0 4.2-.9"/>`;

function cardTool(label, image, action, attributes = {}) {
  return el("button", { type: "button", class: "mmc-project-card-tool", title: t(label),
    "aria-label": t(label), ...attributes, onclick: action }, [image]);
}

function projectLine(tag, value) {
  return el(tag, { class: "mmc-project-line", title: value }, [el("span", { text: value })]);
}

function watchGalleryLines(grid) {
  if (typeof ResizeObserver !== "function") return;
  const observer = new ResizeObserver(() => {
    if (!grid.isConnected) { observer.disconnect(); return; }
    for (const line of grid.querySelectorAll(".mmc-project-line")) {
      const distance = Math.max(0, line.firstElementChild.offsetWidth - line.clientWidth);
      line.classList.toggle("mmc-project-line-overflow", distance > 1);
      line.style.setProperty("--mmc-project-travel", `${-distance}px`);
      line.style.setProperty("--mmc-project-loop", `${Math.max(5, distance / 28 * 2 + 2)}s`);
    }
  });
  observer.observe(grid);
  return () => observer.disconnect();
}

export class ProjectEditor {
  constructor({ capture, apply, readBinding, writeBinding, empty, hybrid, openTimeline, onEnter, onHome, beforeHome }) {
    Object.assign(this, { capture, apply, readBinding, writeBinding, empty, hybrid, openTimeline, onEnter, onHome, beforeHome });
    this.navigation = 0;
    this.landingEpoch = 0;
    this.dialogs = [];
    this.recoveryRows = new Map();
    this.landing = el("section", { class: "mmc-project-landing", "aria-label": t("Select project") });
    this.history = new ProjectHistory(capture());
    this.journal = projectJournal(undefined, `${api.api_base ?? globalThis.location?.pathname ?? ""}|${api.user ?? ""}`);
    this.workspaceKind = "Strip";
    this.strip = el("div", { class: "mmc-project-strip" });
    this.tools = el("div", { class: "mmc-rail-group mmc-project-tools" });
    this.renderTools();
    this.session = new ProjectSession({ api: client, journal: this.journal, notify: (status, project, error) => {
      if (this.disposed) return;
      if (project) this.writeBinding({ id: project.id, title: project.title, revision: project.revision, folder: project.folder });
      this.render(status, error);
    } });
    this.session.bind(readBinding());
    this.uncheckedBinding = this.session.current?.id;
    this.stopLocaleWatch = watchUiLocale(this);
    this.onOnline = () => {
      if (this.session.draft && this.session.status !== "conflict") {
        void this.session.flush().finally(() => this.retryRecovery?.());
      } else this.retryRecovery?.();
      void this.retryOpenRecovery();
    };
    this.onPageHide = () => {
      if (this.session.current && !this.uncheckedBinding && this.session.status !== "conflict") this.observe();
      if (this.session.draft && this.session.status !== "conflict") void this.session.flush();
    };
    this.onVisibility = () => {
      if (document.visibilityState === "hidden") this.onPageHide();
      else if (document.visibilityState === "visible") this.onOnline();
    };
    globalThis.addEventListener?.("online", this.onOnline);
    globalThis.addEventListener?.("pagehide", this.onPageHide);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  renderTools() {
    const tool = (label, glyph, action, dialog = true) => el("button", {
      class: "mmc-tool", type: "button", title: t(label), "aria-label": t(label),
      ...(dialog ? { "aria-haspopup": "dialog" } : {}), onclick: action,
    }, [el("span", { class: "mmc-tool-icon" }, [icon(glyph)]), el("span", { text: t(label) })]);
    this.tools.replaceChildren(
      ...(this.openTimeline ? [tool("Timeline", "timeline", this.openTimeline)] : []),
      tool("Continuous generation", "link", () => this.hybrid()),
    );
  }

  setWorkspaceKind(label) {
    if (this.workspaceKind === label) return;
    this.workspaceKind = label;
    this.render();
  }

  refreshLocale() {
    this.renderTools();
    this.render();
  }

  render(status = this.session.status, error = this.session.error) {
    const project = this.session.current;
    const kind = el("span", { class: "mmc-project-workspace-kind", text: t(this.workspaceKind) });
    const title = project ? project.title || t("Untitled") : "";
    const heading = title ? el("strong", { class: "mmc-project-current-name", text: title, title }) : null;
    const save = el("span", { class: `mmc-project-save mmc-project-${status}`, role: "status",
      text: project ? projectSaveText(status, error) : "" });
    if (project && error) renderDiagnostic(save, error, { message: projectSaveText(status, error) });
    const retry = project && (status === "local" || status === "failed")
      ? button("Retry saving", () => { void this.session.flush(); })
      : null;
    this.strip.replaceChildren(kind, ...(heading ? [heading] : []), save, ...(retry ? [retry] : []),
      ...this.recoveryActions(project, status));
  }

  reset() {
    ++this.navigation;
    this.stopRecoveryRetry();
    this.replayedDraft = null;
    this.closeDialogs();
    const binding = this.readBinding();
    if (this.session.current?.id !== binding?.id || this.session.current?.revision !== binding?.revision) {
      this.session.bind(binding);
    }
    this.uncheckedBinding = binding?.id;
    this.history.reset(this.capture());
    this.render();
  }

  observe({ group, system = false, operationId = null } = {}) {
    if (this.applying || this.disposed || this.uncheckedBinding) return;
    const snapshot = this.capture();
    if (!this.history.observe(snapshot, { group, system })) return;
    if (!this.session.current) return;
    const typing = document.activeElement?.matches?.(
      'textarea, [contenteditable="true"], input:not([type]), input[type="text"], input[type="search"], input[type="number"]');
    const saved = this.session.stage(snapshot, { operationId, immediate: !!operationId || !system && !group && !typing });
    if (!this.session.current) this.render();
    return saved;
  }

  replay(event) {
    const redo = event.code === "KeyY" || (event.code === "KeyZ" && event.shiftKey);
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    if (event.code !== "KeyY" && event.code !== "KeyZ") return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const snapshot = redo ? this.history.redo() : this.history.undo();
    if (!snapshot) return;
    this.applying = true;
    try { this.apply(snapshot, { history: true }); }
    finally { this.applying = false; }
    if (this.session.current) void this.session.stage(snapshot, { immediate: true });
  }

  applyProject(project, snapshot = project.snapshot) {
    let copyStampUpdate;
    if (snapshot === project.snapshot && project.revision === 1 && project.copy_stamp_source) {
      const candidate = structuredClone(snapshot);
      if (rebaseCopiedTakeStamps(project.copy_stamp_source, candidate)) {
        copyStampUpdate = snapshot = candidate;
      }
    }
    this.applying = true;
    try {
      this.session.bind(project);
      this.apply(snapshot);
      this.history.reset(this.capture());
      this.legacy = false;
      this.uncheckedBinding = null;
    } finally { this.applying = false; }
    if (copyStampUpdate) void this.session.stage(copyStampUpdate, { immediate: true, operationId: project.id });
  }

  saveError() {
    const { status, error } = this.session;
    return Object.assign(new Error(projectSaveText(status, error) || t("Could not save edits"), { cause: error }),
      { projectSaveFailure: true, browserSaved: error?.browserSaved, browserError: error?.browserError,
        code: error?.code, status: error?.status });
  }

  async settle() {
    if (this.session.current) this.observe();
    if (this.session.draft && ["failed", "local"].includes(this.session.status)) await this.session.flush();
    while (this.session.draft && this.session.status === "saving") await this.session.flush();
    if (this.session.draft || ["failed", "local", "conflict"].includes(this.session.status)) {
      throw this.saveError();
    }
    await this.session.writes;
  }

  async ensureProjectForMedia() {
    if (this.disposed || !this.session.current) return null;
    if (!this.session.current?.revision) await this.settle();
    if (!this.session.current?.revision) throw new Error(t("Connect to the server to import project media"));
    return this.session.current.id;
  }

  enterWorkspace(options) {
    if (this.disposed) return;
    ++this.navigation;
    ++this.landingEpoch;
    this.stopRecoveryRetry();
    this.replayedDraft = null;
    this.closeDialogs();
    this.uncheckedBinding = null;
    this.onEnter?.(options);
    void this.refreshReferences();
    const id = this.session.current?.id;
    if (this.recoveryRows.get(id)?.some(row => !row.recovery?.ready)) {
      this.recoveryTimer = setTimeout(() => {
        if (this.session.current?.id === id) void this.retryOpenRecovery();
      }, 1600);
    }
  }

  refreshReferences() {
    const id = this.session.current?.id;
    return refreshProjectReferenceStatus(id, () => projectRequest(`/${encodeURIComponent(id)}/reference-assets`));
  }

  openDialog(...args) {
    this.dialogs = this.dialogs.filter(item => item.active());
    const ui = dialog(...args);
    this.dialogs.push(ui);
    return ui;
  }

  closeDialogs() {
    for (const ui of this.dialogs) if (ui.active()) ui.close();
    this.dialogs = [];
    this.managerUI = null;
  }

  async returnHome({ leaveFullscreen = false, isCurrent = () => true } = {}) {
    const epoch = this.navigation;
    const active = () => !this.disposed && this.navigation === epoch && isCurrent();
    try {
      const pending = this.beforeHome?.();
      if (pending) await pending;
      if (!active()) return;
      if (!await this.protectCurrentWork(active) || !active()) return;
      ++this.navigation;
      this.closeDialogs();
      this.onHome({ leaveFullscreen });
    } catch (error) {
      if (active()) {
        const status = this.strip.querySelector(".mmc-project-save");
        if (status) { renderDiagnostic(status, error, { action: "Project request failed" }); status.classList.add("mmc-project-failed"); }
      }
    }
  }

  async protectCurrentWork(active = () => !this.disposed) {
    if (this.uncheckedBinding && this.uncheckedBinding === this.session.current?.id
      && !await this.resumeBound(active, false)) return false;
    try { await this.settle(); }
    catch (error) {
      const draft = this.session.draft;
      if (!draft || this.session.status !== "conflict") throw error;
      const observed = structuredClone(draft);
      const stillBound = () => active() && sameSnapshot(this.session.draft, observed);
      const { project } = await this.recoverProjectRows(draft.id, stillBound, { current: observed });
      if (!stillBound()) return false;
      if (!project) throw error;
      this.applyProject(project);
    }
    return active();
  }

  stopRecoveryRetry() {
    clearTimeout(this.recoveryTimer);
    this.retryRecovery = null;
  }

  async checkDrafts(rows, active, minimumAge, includeCurrent = false) {
    const before = new Map();
    const remote = id => {
      const read = projectForRecovery(id);
      if (!before.has(id)) before.set(id, read);
      return read;
    };
    const bound = this.session.current;
    const snapshot = bound && this.capture();
    const checked = await reconcileProjectDrafts({
      journal: this.journal, client, rows, remote, active, minimumAge,
      matchesSnapshot: matchesLoadedProjectSnapshot,
      skip: row => !includeCurrent && row.id === this.session.draft?.id && row.session === this.session.draft?.session,
    });
    if (bound && active() && this.session.current === bound && checked.recovered.has(bound.id)) {
      const previous = await before.get(bound.id);
      const current = checked.projects.get(bound.id);
      const covered = rows.some(row => row.id === bound.id
        && matchesLoadedProjectSnapshot(row.latest.snapshot, snapshot)
        && projectDraftMatchesHead(row, current, matchesLoadedProjectSnapshot));
      if (current?.snapshot && (covered || sameSnapshot(previous?.snapshot, snapshot) || sameSnapshot(current.snapshot, snapshot))) {
        this.replayedDraft = { id: bound.id, revision: current.revision, snapshot };
      }
    }
    return { ...checked, remote };
  }

  async copyRecovery(row, project, active) {
    if (!active() || row.recovery?.ready
        || row.sent && (!project || row.sent.base_revision !== 0 && !row.recovery)) return row;
    const reserved = row.recovery ? row : { ...row, recovery: { id: projectUuid() } };
    // Keep the same copy ID across a lost response, another tab and a browser restart.
    if (!await this.journal.updateIfCurrent(row, reserved).catch(() => false) || !active()) return row;
    try {
      const { id } = reserved.recovery;
      const copied = await finishProjectCopy(await client.create({
        id, source_id: project?.id, snapshot: reserved.latest.snapshot,
        ...(project ? {} : { title: `${t("Recovered project")} (${id.slice(0, 8)})` }),
      }), reserved.latest.snapshot, id);
      if (copied?.id !== id || !copied.snapshot) throw new Error(t("Project request failed"));
      const ready = { ...reserved, recovery: { id, ready: true } };
      return await this.journal.updateIfCurrent(reserved, ready).catch(() => false) ? ready : reserved;
    } catch (error) {
      this.recoveryError = { project: row.id, error };
      return reserved;
    }
  }

  async recoverProjectRows(id, active, { current, minimumAge = current ? 0 : undefined } = {}) {
    const stored = (await this.journal.list(id).catch(() => [])).filter(row => row.id === id && row.latest?.snapshot);
    // The live draft is authoritative. Never let an older persisted checkpoint
    // stand in for an update that happened while another window was saving.
    const observed = current && stored.find(row => row.session === current.session);
    if (current && (observed?.revision !== current.revision || observed.latest.op_id !== current.latest.op_id
        || observed.latest.title !== current.latest.title || !sameSnapshot(observed.latest.snapshot, current.latest.snapshot))) {
      throw this.saveError();
    }
    const checked = await this.checkDrafts(stored, active, minimumAge, Boolean(current));
    const project = checked.projects.get(id) ?? await checked.remote(id);
    if (!active()) return { project };
    let rows = checked.rows;
    if (project?.snapshot && !checked.deferred.has(id) && !checked.needsRetry) {
      if (this.recoveryError?.project === id) this.recoveryError = null;
      rows = [];
      // Reserve every competing copy before publishing the first one. Even
      // opening that first copy after a crash must not promote a sibling edit.
      const liveSession = !current && this.session.draft?.id === id ? this.session.draft.session : null;
      for (const row of checked.rows) {
        if (!row.recovery && row.session !== liveSession && checked.rows.some(other =>
          other.session !== row.session && other.session !== liveSession && other.revision === row.revision)) {
          const reserved = { ...row, recovery: { id: projectUuid() } };
          if (!active() || !await this.journal.updateIfCurrent(row, reserved).catch(() => false)) {
            return { project, rows: checked.rows };
          }
          rows.push(reserved);
        } else rows.push(row);
      }
      for (const [index, row] of rows.entries()) {
        const owned = row.session === this.session.draft?.session && row.id === this.session.draft?.id;
        const stale = project.revision !== row.revision;
        if ((!owned || current) && (stale || row.recovery)) rows[index] = await this.copyRecovery(row, project, active);
      }
    }
    if (active()) this.recoveryRows.set(id, rows);
    return { project, rows };
  }

  async retryOpenRecovery() {
    const project = this.session.current;
    if (!project || this.session.draft || this.retryingOpenRecovery) return;
    const rows = this.recoveryRows.get(project.id);
    if (!rows?.some(row => !row.recovery?.ready) || this.uncheckedBinding) return;
    const snapshot = this.capture();
    const active = () => !this.disposed && this.session.current === project && !this.session.draft
      && sameSnapshot(snapshot, this.capture());
    if (!active()) return;
    this.retryingOpenRecovery = true;
    try {
      const { project: head } = await this.recoverProjectRows(project.id, active);
      if (active() && head?.revision !== project.revision) {
        if (head?.snapshot) this.applyProject(head);
      }
    } catch (error) {
      if (active()) this.recoveryError = { project: project.id, error };
    } finally {
      this.retryingOpenRecovery = false;
      if (active()) this.render();
    }
  }

  exportRecovery(row) {
    const project = this.session.current;
    const snapshot = row?.latest?.snapshot ?? this.capture();
    const text = JSON.stringify({ snapshot, project_id: row?.id ?? project?.id,
      title: row?.title ?? project?.title, revision: row?.revision ?? project?.revision }, null, 2);
    const href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = el("a", { href, download: "continuity-recovery.json" });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  async openRecoveryCopy(row, active) {
    if (!await this.protectCurrentWork(active) || !active()) return;
    const { project } = await projectRequest(`/${encodeURIComponent(row.recovery.id)}`);
    if (!active()) return;
    if (!project?.snapshot || project.id !== row.recovery.id) throw new Error(t("Project request failed"));
    await this.journal.updateIfCurrent(row).catch(() => false);
    if (!active()) return;
    this.recoveryRows.set(row.id, (this.recoveryRows.get(row.id) ?? [])
      .filter(current => current.recovery?.id !== project.id));
    this.applyProject(project);
    this.enterWorkspace();
  }

  recoveryActions(project, status) {
    const id = project?.id;
    if (!id) return [];
    const rows = this.recoveryRows.get(id) ?? [];
    const run = action => {
      const navigation = this.navigation;
      const active = () => !this.disposed && this.navigation === navigation && this.session.current?.id === id;
      void action(active).catch(error => {
        if (!active()) return;
        this.recoveryError = { project: id, error };
        this.render();
      });
    };
    const actions = [];
    if (rows.some(row => !row.recovery?.ready)) actions.push(button("Retry recovery", () => { void this.retryOpenRecovery(); }));
    if (status === "failed" || status === "conflict" || this.blockedRecovery?.id === id) {
      actions.push(button("Export browser edits", () => this.exportRecovery()));
    }
    if (status === "conflict") actions.push(button("Recover edits", () => run(async active => {
      await this.protectCurrentWork(active);
      if (active()) this.render();
    })));
    const issue = this.recoveryError;
    if (issue?.project === id) {
      for (const row of rows) {
        actions.push(button("Export browser edits", () => this.exportRecovery(row), { title: new Date(row.updated).toLocaleString() }));
      }
      actions.push(renderDiagnostic(el("small", { class: "mmc-project-note", role: "status" }),
        issue.error, { action: "Project request failed" }));
    }
    return actions.length ? [el("div", { class: "mmc-project-recovery-actions" }, actions)] : [];
  }

  async preserveWorkflow(snapshot, bound, active) {
    const row = { id: bound.id, title: bound.title, session: projectUuid(), scope: this.journal.scope,
      revision: bound.revision, updated: Date.now(), latest: { op_id: projectUuid(), snapshot } };
    const checkpointed = this.journal.checkpoint?.(row) === true;
    try { await this.journal.put(row); }
    catch (error) {
      if (!checkpointed) {
        this.blockedRecovery = row;
        if (active()) this.render();
        throw error;
      }
    }
    this.blockedRecovery = null;
  }

  async resumeBound(active, enter = true) {
    const id = this.session.current.id;
    const stillBound = () => active() && this.session.current?.id === id;
    if (this.session.draft?.id === id && this.session.status !== "conflict") await this.session.flush();
    await this.session.writes;
    if (!stillBound()) return false;
    const bound = this.session.current;
    const captured = this.capture();
    const stable = () => stillBound() && sameSnapshot(captured, this.capture());
    const pending = this.session.draft;
    if (pending && this.session.status === "failed") throw this.saveError();
    const current = this.session.status === "conflict" && pending ? structuredClone(pending) : undefined;
    let { project, rows } = await this.recoverProjectRows(id, stable, { current });
    if (!stable()) return false;
    if (project === undefined && bound.revision > 0 && !rows.length) throw new Error(t("Project request failed"));
    if (!project && bound.revision === 0 && bound.explicitCreation !== true) {
      if (project === null && !rows.length) throw new Error(t("Project request failed"));
      // Old provisional bindings do not authorize creating a project.
      this.session.bind(null);
      this.writeBinding(null);
    } else if (project?.snapshot) {
      const equal = matchesLoadedProjectSnapshot(project.snapshot, captured);
      const replay = this.replayedDraft;
      const recovered = replay?.id === id && replay.revision === project.revision && sameSnapshot(replay.snapshot, captured);
      const mismatch = project.revision !== bound.revision;
      if (!equal && !recovered && (mismatch || rows.length)) {
        const known = rows.some(row => matchesLoadedProjectSnapshot(row.latest.snapshot, captured))
          || (mismatch && await matchesPreviousWorkflow(bound, project, captured));
        if (!stable()) return false;
        if (!known) {
          await this.preserveWorkflow(captured, bound, stable);
          if (!stable()) return false;
          ({ project, rows } = await this.recoverProjectRows(id, stable, { current }));
          if (!stable()) return false;
          if (!project?.snapshot) throw new Error(t("Project request failed"));
        }
      }
      if (equal && !project.copy_stamp_source) this.session.bind(project);
      else if (equal) this.applyProject(project);
      else if (recovered || mismatch || rows.length) this.applyProject(project);
      else {
        this.session.bind(project);
        await this.session.stage(captured, { immediate: true });
        if (["failed", "conflict"].includes(this.session.status)) throw this.saveError();
      }
    } else if (!pending) {
      // The browser draft retains this work if the saved project cannot be reached.
      await this.session.stage(captured, { immediate: true });
      if (["failed", "conflict"].includes(this.session.status)) throw this.saveError();
    } else if (["failed", "conflict"].includes(this.session.status)) {
      throw this.saveError();
    }
    if (!active() || this.disposed) return false;
    this.uncheckedBinding = null;
    if (enter) this.enterWorkspace();
    return true;
  }

  createDialog(defaultParent, fromWorkflow = false) {
    const original = this.navigation, newId = projectUuid();
    const [title, label] = textField("Project name", "", "Untitled");
    title.maxLength = 160;
    const [path, folder] = textField("Project parent folder", "", "Use the default location");
    const defaultPathId = `mmc-project-default-${newId}`;
    const defaultPath = el("small", { class: "mmc-project-default-path", id: defaultPathId });
    const updatePathHint = () => {
      defaultPath.hidden = !defaultPath.textContent || Boolean(path.value.trim());
      if (defaultPath.hidden) path.removeAttribute("aria-describedby");
      else path.setAttribute("aria-describedby", defaultPathId);
    };
    const showDefault = directory => {
      defaultPath.textContent = directory ? `${t("Default location")} · ${directory}` : "";
      updatePathHint();
    };
    showDefault(defaultParent);
    path.addEventListener("input", updatePathHint);
    const choose = button("Choose folder", () => ui.run(async () => {
      const result = await chooseStorageLocation();
      if (result.root && ui.active()) {
        path.value = result.root;
        updatePathHint();
      }
    }));
    const location = el("div", { class: "mmc-project-location" }, [folder, choose]);
    const confirm = button("Create", () => ui.run(async () => {
      const current = () => !this.disposed && original === this.navigation && ui.active();
      if (!current()) return;
      const name = title.value.trim();
      // The current binding is changed only after its final edit and the new project's creation succeed.
      if (!await this.protectCurrentWork(current) || !current()) return;
      if (!settingsPrimed()) await new Promise(resolve => primeSettings(resolve));
      if (!current()) return;
      const snapshot = fromWorkflow ? this.capture() : blankProjectSnapshot();
      const data = { id: newId, title: name || undefined, parent: path.value.trim() || undefined, snapshot };
      const latest = { op_id: newId, title: data.title, snapshot };
      const intent = { id: newId, session: this.session.session, scope: this.journal.scope, title: data.title,
        parent: data.parent, revision: 0, explicitCreation: true, updated: Date.now(),
        latest, sent: { ...latest, base_revision: 0 } };
      const checkpoint = this.session.persist(intent);
      let result;
      try { result = await client.create(data); }
      catch (error) {
        await checkpoint;
        if (!unavailable(error)) {
          await this.journal.updateIfCurrent(intent).catch(() => false);
          throw error;
        }
        if (this.session.current || !current()) throw error;
        // Offline first use is recoverable under the same ID, including a lost create acknowledgement.
        await this.session.create(snapshot, data);
        if (this.session.status === "failed" || !current()) throw error;
        this.applying = true;
        try { this.apply(snapshot); this.history.reset(this.capture()); this.legacy = false; }
        finally { this.applying = false; }
        ui.close();
        this.enterWorkspace({ newProject: true });
        return;
      }
      const project = result?.project;
      if (project?.id !== newId || !project.snapshot
          || (result.replayed && !projectDraftMatchesHead(intent, project))) {
        throw Object.assign(new Error(t("Browser recovery edits are available.")), { code: "project_revision_conflict" });
      }
      await checkpoint;
      await this.journal.updateIfCurrent(intent).catch(() => false);
      if (!current()) return;
      await this.settle();
      if (!current()) return;
      this.applyProject(project);
      ui.close();
      this.enterWorkspace({ newProject: true });
    }), { class: "mmc-pill mmc-project-primary" });
    const ui = this.openDialog("New project", [label, location, defaultPath, confirm], "mmc-project-compact-dialog");
    title.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); confirm.click(); }
    });
    title.focus();
    return directory => { if (ui.active()) showDefault(directory); };
  }

  renameProject(parent, item) {
    const epoch = this.navigation;
    const [title, label] = textField("Project name", item.title || "");
    title.maxLength = 160;
    let pending;
    const confirm = button("Rename", () => ui.run(async () => {
      const active = () => !this.disposed && this.navigation === epoch && ui.active() && parent.active();
      if (!active()) return;
      const name = title.value.trim();
      if (!name) throw new Error(t("Enter a project name"));
      const selected = this.session.current?.id === item.id;
      if (selected && !await this.protectCurrentWork(active)) return;
      if (pending?.title !== name) {
        const { project } = await projectRequest(`/${item.id}`);
        if (!active()) return;
        pending = { base_revision: project.revision, op_id: projectUuid(), snapshot: project.snapshot, title: name };
      }
      let result;
      try { result = await client.save(item.id, pending); }
      catch (error) {
        if (!unavailable(error)) pending = null;
        throw error;
      }
      if (!this.disposed && this.session.current?.id === item.id && !this.session.draft) {
        if (this.session.current.revision === pending.base_revision
            && result.project.revision === result.op_revision) this.session.bind({ ...result.project, snapshot: pending.snapshot });
        else this.uncheckedBinding = item.id;
      }
      if (!active()) return;
      ui.close();
      await parent.refresh();
    }), { class: "mmc-pill mmc-project-primary" });
    const ui = this.openDialog("Rename project", [label, confirm], "mmc-project-compact-dialog");
    title.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); confirm.click(); }
    });
    title.focus();
  }

  removeFromGallery(parent, item) {
    const epoch = this.navigation;
    const active = () => !this.disposed && this.navigation === epoch && parent.active();
    const choice = chooseRemoval({
      label: item.title || t("Untitled"), detail: item.folder,
      nodeDetail: t("Remove this project from the project list. You can add it back with Find project."),
      localDetail: t("Delete this project's saved versions and media. Unrelated files and external sources stay in place."),
      canDeleteLocal: Boolean(item.folder && (!item.missing || item.deleting)),
      localReason: t("This project folder is unavailable."),
    });
    void choice.then(mode => {
      if (!mode || !active()) return;
      return parent.run(async () => {
        const selected = this.session.current?.id === item.id;
        if (selected && !item.deleting && !item.missing && !await this.protectCurrentWork(active)) return;
        if (!active()) return;
        await projectRequest(`/${encodeURIComponent(item.id)}/remove`, "POST", { mode, folder: item.folder,
          revision: selected && !item.deleting ? this.session.current?.revision : item.revision });
        if (!active()) return;
        if (this.session.current?.id === item.id && !this.session.draft && (!item.missing || item.deleting)) {
          this.session.bind(null);
          this.writeBinding(null);
          this.uncheckedBinding = null;
          this.applying = true;
          try { this.apply(blankProjectSnapshot()); }
          finally { this.applying = false; }
          this.history.reset(this.capture());
          ++this.navigation;
          this.closeDialogs();
          if (this.onHome) await this.onHome();
          else await this.showLanding();
        } else await parent.refresh();
      });
    });
  }

  showLanding() {
    const epoch = ++this.landingEpoch;
    const meter = el("div", { role: "status", class: "mmc-project-note" });
    const content = el("div", { class: "mmc-project-browser-content" });
    const viewSlot = el("div", { class: "mmc-project-view-slot" });
    const active = () => !this.disposed && epoch === this.landingEpoch;
    let busy = false;
    const ui = { content, viewSlot, meter, scroll: this.landing, close: () => {}, refresh: () => this.populate(ui, true), active, run: async action => {
      if (busy || !active()) return;
      busy = true;
      meter.textContent = "";
      try { await action(); }
      catch (error) { if (active()) renderDiagnostic(meter, error, { action: "Project request failed" }); }
      finally { busy = false; }
    } };
    this.landing.replaceChildren(el("header", { class: "mmc-project-home-head" }, [
      el("strong", { text: t("Select project") }), viewSlot,
    ]), content, meter);
    return this.populate(ui, true);
  }

  async manager() {
    if (this.managerUI?.active()) return;
    const slot = el("div", { class: "mmc-project-browser-content" });
    const viewSlot = el("div", { class: "mmc-project-view-slot" });
    const ui = this.openDialog("Select project", [slot], "mmc-project-browser", viewSlot);
    this.managerUI = ui;
    const gallery = { ...ui, content: slot, viewSlot, scroll: slot.parentElement, refresh: () => this.populate(gallery, false) };
    await gallery.refresh();
  }

  async populate(ui, landing, retryAttempt = 0) {
    const epoch = this.navigation;
    const active = () => ui.active() && epoch === this.navigation && !this.disposed;
    const list = el("div", { class: "mmc-project-grid", "aria-label": t("Recent projects") });
    const views = [["large", "Large thumbnails"], ["small", "Small thumbnails"], ["details", "Details"]];
    const viewButtons = views.map(([mode, label]) => el("button", { type: "button",
      class: "mmc-picker-view-opt", text: t(label), "data-project-view": mode, onclick: () => {
        setProjectGalleryMode(mode);
        setView(mode);
      },
    }));
    function setView(mode) {
      list.setAttribute("data-view", mode);
      viewButtons.forEach((control, i) => control.setAttribute("aria-pressed", String(views[i][0] === mode)));
    }
    setView(loadProjectGalleryMode());
    ui.viewSlot.replaceChildren(el("div", { class: "mmc-picker-view-modes mmc-project-gallery-views", role: "group",
      "aria-label": t("Project display mode") }, viewButtons));
    let defaultParent, updateCreateDefault;
    const toolbar = el("div", { class: "mmc-project-gallery-toolbar" }, [
      el("div", { class: "mmc-project-gallery-actions" }, [
        galleryTool("New project", "plus", () => { updateCreateDefault = this.createDialog(defaultParent); }, true),
        galleryTool("Find project", "folderOpen", () => this.locate(ui)),
      ]),
    ]);
    const scrollTop = ui.scroll?.scrollTop ?? 0;
    const focused = document.activeElement?.closest?.(".mmc-project-tile");
    const focusedId = focused?.dataset.projectId;
    const focusedAction = focusedId ? document.activeElement?.dataset.projectAction : null;
    const offerExport = () => {
      if (!toolbar.querySelector("[data-recovery-export]")) {
        toolbar.appendChild(button("Export browser edits", () => this.exportRecovery(), { "data-recovery-export": true }));
      }
    };
    const resume = async () => {
      if (!active()) return;
      if (this.session.current) {
        try { return await this.resumeBound(active); }
        catch (error) {
          if (this.blockedRecovery || this.session.status === "failed") offerExport();
          throw error;
        }
      }
      if (active()) this.enterWorkspace();
    };
    const preferences = loadProjectGallery();
    let workflowCard;
    const renderWorkflowCard = rows => {
      workflowCard?.remove();
      const id = this.session.current?.id;
      if (!landing || (id ? preferences.hidden.has(id) || rows?.has(id) : this.empty())) return;
      const name = this.session.current?.title;
      workflowCard = el("div", { class: "mmc-project-tile" }, [el("button", { type: "button",
        class: "mmc-project-card mmc-project-workflow-card", "aria-label": t("Workflow work"), onclick: () => ui.run(resume),
      }, [projectContactSheet({}), el("span", { class: "mmc-project-card-caption" }, [
        projectLine("strong", name || t("Workflow work")), name ? projectLine("small", t("Workflow work")) : null,
      ])])]);
      if (!id) workflowCard.appendChild(button("Save workflow as new project", () => this.createDialog(defaultParent, true)));
      list.appendChild(workflowCard);
    };
    ui.stopGalleryLines?.();
    ui.content.replaceChildren(toolbar, list);
    renderWorkflowCard();
    const notices = [];
    try {
      if (!landing) {
        try { if (!await this.protectCurrentWork(active)) return; }
        catch (error) {
          // Listing projects is read-only. Switching to one still goes through the save guard.
          if (!error.projectSaveFailure) throw error;
          notices.push({ message: error.message, error });
          if (this.blockedRecovery || this.session.status === "failed") offerExport();
        }
      }
      if (!active()) return;
      ui.meter.textContent = t("Loading…");
      ui.meter.setAttribute("data-loading", "");
      await this.session.writes;
      const local = (await this.journal.list().catch(() => [])).filter(row => row.latest?.snapshot);
      const listing = await projectRequest().catch(error => {
        const message = diagnosticMessage(error, "Could not load projects", { includeAction: true });
        notices.push({ message, error });
        if (!local.length || !unavailable(error)) throw error;
        return null;
      });
      if (!active()) return;
      defaultParent = typeof listing?.default_parent === "string" ? listing.default_parent : "";
      updateCreateDefault?.(defaultParent);
      const registered = listing?.projects;
      for (const id of listing?.hidden ?? []) preferences.hidden.add(id);
      const checked = registered && local.length ? await this.checkDrafts(local, active) : null;
      if (!active()) return;
      this.stopRecoveryRetry();
      if (checked?.needsRetry || (!registered && local.length)) {
        const refresh = () => {
          if (!active() || this.retryRecovery !== refresh) return;
          this.stopRecoveryRetry();
          void this.populate(ui, landing, retryAttempt + 1);
        };
        this.retryRecovery = refresh;
        this.recoveryTimer = setTimeout(refresh, Math.min(30_000, 2_000 * 2 ** retryAttempt));
        this.recoveryTimer?.unref?.();
      }
      renderProjectNotices(ui.meter, notices);
      const rows = new Map((registered ?? []).map(project => [project.id, project]));
      const remaining = checked?.rows ?? local;
      for (const [id, project] of checked?.projects ?? []) rows.set(id, { ...rows.get(id), ...project });
      for (const draft of remaining) {
        if (!rows.has(draft.id) && !(draft.recovery?.ready && rows.has(draft.recovery.id))) {
          rows.set(draft.id, { id: draft.id, title: draft.title, local: true });
        }
      }
      renderWorkflowCard(rows);
      let focusTarget;
      for (const item of rows.values()) {
        if (preferences.hidden.has(item.id)) continue;
        const drafts = remaining.filter(row => row.id === item.id
          && !checked?.deferred?.has(row.id)
          && !(this.session.status === "saving" && row.session === this.session.draft?.session && row.id === this.session.draft?.id))
          .sort((a, b) => b.updated - a.updated);
        const open = async () => {
          if (!active()) return;
          if (item.missing && (!item.problem_code || item.problem_code === "project_missing")) return this.locate(ui, item.id);
          if (item.id === this.session.current?.id) {
            if (landing) await this.resumeBound(active);
            else this.enterWorkspace();
            return;
          }
          if (!await this.protectCurrentWork(active)) return;
          if (!active()) return;
          const recovered = await this.recoverProjectRows(item.id, active, item.local ? { minimumAge: 0 } : undefined);
          if (!active()) return;
          const { project } = recovered;
          if (item.local && !project?.snapshot) {
            let pending = recovered.rows?.find(row => row.session === drafts[0]?.session);
            if (pending?.revision === 0 && project === undefined && !pending.recovery?.ready) {
              pending = await this.copyRecovery(pending, undefined, active);
            }
            if (!active()) return;
            if (pending?.recovery?.ready) return this.openRecoveryCopy(pending, active);
            throw this.recoveryError?.project === item.id ? this.recoveryError.error
              : new Error(t("Browser recovery edits are available."));
          }
          await this.settle();
          if (!active()) return;
          if (!project?.snapshot) throw new Error(t("Project request failed"));
          for (const row of remaining) {
            if (row.recovery?.ready && row.recovery.id === project.id && !project.recovered) {
              await this.journal.updateIfCurrent(row).catch(() => false);
            }
          }
          if (!active()) return;
          this.applyProject(project);
          this.enterWorkspace();
        };
        const name = item.title || t("Untitled");
        const card = el("button", { type: "button", class: "mmc-project-card",
          "aria-label": `${t("Open project")} · ${name}`, title: item.folder || name,
          "aria-current": item.id === this.session.current?.id ? "true" : null,
          onclick: () => ui.run(open) }, [projectContactSheet(item, preferences.withoutThumbnails.has(item.id)),
          el("span", { class: "mmc-project-card-caption" }, [projectLine("strong", name),
            projectLine("small", item.missing && (!item.problem_code || item.problem_code === "project_missing")
              ? t("Find project") : item.folder || t("Saved in this browser")),
          ])]);
        const tile = el("article", { class: "mmc-project-tile", "data-project-id": item.id }, [card]);
        const thumbnailHidden = preferences.withoutThumbnails.has(item.id);
        const thumbnail = cardTool(thumbnailHidden ? "Show project thumbnail" : "Hide project thumbnail",
          svg(thumbnailHidden ? eyeOff : eye, 15), () => ui.run(async () => {
            await setProjectGalleryOption(item.id, "withoutThumbnails", !thumbnailHidden);
            if (active()) await ui.refresh();
          }), { "aria-pressed": thumbnailHidden ? "true" : "false", "data-project-action": "thumbnail" });
        const rename = cardTool("Rename project", icon("edit", 15), () => this.renameProject(ui, item),
          { disabled: item.missing || item.local, "aria-haspopup": "dialog", "data-project-action": "rename" });
        const duplicate = cardTool("Duplicate", icon("copy", 15), () => ui.run(async () => {
          if (!await this.protectCurrentWork(active) || !active()) return;
          const operation = duplicateOperation(this.journal.scope, item.id);
          const response = await client.create({ id: operation.id, source_id: item.id, duplicate: true });
          if (response.project?.id !== operation.id || !response.project.snapshot) throw new Error(t("Project request failed"));
          await finishProjectCopy(response, response.source_snapshot, operation.id);
          operation.complete();
          if (active()) await ui.refresh();
        }), { disabled: item.local || item.missing, "data-project-action": "duplicate" });
        const remove = cardTool("Delete project", icon("trash", 15), () => this.removeFromGallery(ui, item),
          { disabled: item.local, "aria-haspopup": "dialog", "data-project-action": "remove" });
        const folder = cardTool("Open project folder", icon("folderOpen", 15),
          () => ui.run(() => projectRequest(`/${encodeURIComponent(item.id)}/reveal`, "POST", {})),
          { disabled: item.missing || item.local || !item.folder, "data-project-action": "folder" });
        tile.appendChild(el("div", { class: "mmc-project-card-tools" }, [rename, duplicate, thumbnail, folder, remove]));
        if (item.id === focusedId) focusTarget = { rename, duplicate, thumbnail, folder, remove }[focusedAction] || card;
        list.appendChild(tile);
      }
      if (!list.children.length) list.appendChild(el("p", { class: "mmc-project-empty", text: t("No recent projects") }));
      ui.stopGalleryLines = watchGalleryLines(list);
      if (ui.scroll) ui.scroll.scrollTop = scrollTop;
      if (focusedId) (focusTarget || toolbar.firstElementChild?.firstElementChild)?.focus({ preventScroll: true });
    } catch (error) {
      if (active()) {
        if (!notices.some(notice => notice.error === error)) {
          notices.push({ message: diagnosticMessage(error, "Project request failed"), error });
        }
        renderProjectNotices(ui.meter, notices);
      }
    } finally {
      ui.meter.removeAttribute("data-loading");
    }
  }

  locate(parent, id) {
    const epoch = this.navigation;
    const [path, field] = textField("Project folder", "", "Project folder path");
    const choose = el("button", { type: "button", class: "mmc-pill mmc-project-browse-folder", onclick: () => ui.run(async () => {
      const result = await chooseStorageLocation();
      if (result.root && ui.active()) { path.value = result.root; path.focus(); }
    }) }, [icon("folderOpen", 16), el("span", { text: t("Choose folder") })]);
    const open = button("Open", () => ui.run(async () => {
      const active = () => !this.disposed && ui.active() && parent.active() && this.navigation === epoch;
      const folder = path.value.trim();
      if (!folder) throw new Error(t("Choose the folder containing project.json."));
      // The new folder must be registered first when the current project moved.
      const { project } = await projectRequest("/locate", "POST", { folder, id });
      if (!active()) return;
      const sameProject = project.id === this.session.current?.id;
      const safe = sameProject ? await this.resumeBound(active, false) : await this.protectCurrentWork(active);
      if (!safe || !active()) return;
      if (loadProjectGallery().hidden.has(project.id)) setProjectGalleryOption(project.id, "hidden", false);
      if (!sameProject) this.applyProject(project);
      ui.close();
      parent.close();
      this.enterWorkspace();
    }), { class: "mmc-pill mmc-project-primary" });
    const ui = this.openDialog("Find project", [
      el("p", { class: "mmc-project-recovery-hint", text: t("Choose the folder containing project.json.") }),
      el("div", { class: "mmc-project-location" }, [field, choose]), open,
    ], "mmc-project-compact-dialog");
    path.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); open.click(); }
    });
    path.focus();
  }

  async versions() {
    const navigation = this.navigation;
    const id = this.session.current?.id;
    const stillBound = () => !this.disposed && this.navigation === navigation && this.session.current?.id === id;
    if (!id || !await this.protectCurrentWork(stillBound)) return;
    const project = this.session.current;
    const active = () => !this.disposed && this.session.current?.id === project.id && ui.active();
    const [name, label] = textField("Version name");
    name.maxLength = 160;
    const list = el("div", { class: "mmc-project-list" });
    const base = `/${project.id}/versions`;
    const refresh = async () => {
      const { versions } = await projectRequest(base);
      if (!active()) return;
      list.replaceChildren(...versions.map(version => el("div", { class: "mmc-project-row" }, [
        el("span", { class: "mmc-project-details", text: version.title }),
        button("Rename", () => this.versionNameDialog({ project, version, parent: ui, onDone: refresh })),
        button("Open as a copy", () => this.versionNameDialog({ project, version, parent: ui, fork: true })),
      ])));
    };
    const hint = el("p", { class: "mmc-project-recovery-hint mmc-project-version-hint",
      text: t("Save a named copy of your prompts, cards, and settings at a point in time.") });
    let pending;
    const save = button("Save version", () => ui.run(async () => {
      await this.settle();
      if (!active()) return;
      if (this.session.status !== "saved") throw new Error(t("Save the current project before making a version"));
      const title = name.value.trim();
      if (!title) throw new Error(t("Enter a version name"));
      if (pending?.title !== title) pending = { id: projectUuid(), title, base_revision: this.session.current.revision };
      try { await projectRequest(base, "POST", pending); }
      catch (error) {
        if (!unavailable(error)) pending = null;
        throw error;
      }
      pending = null;
      name.value = "";
      await refresh();
    }));
    const ui = this.openDialog("Named versions", [hint, label, save, list]);
    name.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); save.click(); }
    });
    await ui.run(refresh);
  }

  versionNameDialog({ project, version, parent, onDone, fork = false }) {
    const active = () => !this.disposed && this.session.current?.id === project.id && parent.active() && ui.active();
    const [name, label] = textField(fork ? "Project name" : "Version name", version.title);
    name.maxLength = 160;
    let copyId, copyTitle;
    const confirm = button(fork ? "Open as a copy" : "Rename", () => ui.run(async () => {
      if (!active()) return;
      const title = name.value.trim();
      if (!title) throw new Error(t(fork ? "Enter a project name" : "Enter a version name"));
      const path = `/${project.id}/versions/${version.id}`;
      if (!fork) {
        await projectRequest(path, "PUT", { title });
        if (!active()) return;
        ui.close();
        await parent.run(onDone);
        return;
      }
      if (!await this.protectCurrentWork(active) || !active()) return;
      if (copyTitle !== title) { copyTitle = title; copyId = projectUuid(); }
      const forked = await projectRequest(`${path}/fork`, "POST", { id: copyId, title });
      const copy = await finishProjectCopy(forked, forked.source_snapshot);
      if (!active()) return;
      this.applyProject(copy);
      ui.close();
      parent.close();
      this.enterWorkspace();
    }), { class: "mmc-pill mmc-project-primary" });
    const ui = this.openDialog(fork ? "Open as a copy" : "Rename version", [label, confirm], "mmc-project-compact-dialog");
    name.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); confirm.click(); }
    });
    name.focus();
    name.select();
  }

  dispose() {
    this.disposed = true;
    ++this.navigation;
    this.stopRecoveryRetry();
    this.closeDialogs();
    this.stopLocaleWatch?.();
    globalThis.removeEventListener?.("online", this.onOnline);
    globalThis.removeEventListener?.("pagehide", this.onPageHide);
    document.removeEventListener("visibilitychange", this.onVisibility);
    void this.session.dispose();
  }
}
