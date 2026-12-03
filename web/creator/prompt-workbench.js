import { personalPromptField } from "./personal-prompt-field.js";
import { removeReferenceFiles } from "./delete-choice.js";
import { referenceMediaPaths } from "./reference-files.js";
import { api } from "../../../scripts/api.js";
import { kindOf } from "./api.js";
import { dragsFiles, el, icon } from "./dom.js";
import { t, uiLocale, watchUiLocale } from "./i18n.js";
import { agentRequest, agentSettings, chosenModel } from "./refine.js";
import { projectUuid } from "./project-session.js";
import { uploadProjectFile } from "./project-editor.js";
import { noteDeletedProjectReferences } from "./project-reference-status.js";
import { localizeDiagnostic } from "./server-messages.js";
import { takeWord } from "./state.js";
import { MOTION_BRIDGE_NOTICE } from "./footage-edit.js";
import { markdown } from "./markdown.js";
import { isPromptLoRA, promptLoRAKey } from "./prompt-library-actions.js";

const WIDTH_KEY = "continuity.promptEditor.width";
const WIDTH = { min: 300, max: 500, start: 356 };
const COMPACT = 890;
const ATTACHMENT_LIMIT = 8;
const DOCUMENT_LIMIT = 256;
const DOCUMENT_TYPES = ".txt,.md,.markdown,text/plain,text/markdown";
const ROOM_TITLE_LIMIT = 80;
const REVIEW_YES = /^(?:네|예|응|어|ㅇㅇ|줘|주세요|좋아|좋아요|보여줘|보여 주세요|번역(?:본)?\s*(?:줘|주세요|보여줘)|yes|yes please|show (?:me )?(?:the )?translation|sure|はい|お願い(?:します)?|是|好的|给我|请给我)[.!?。！？…\s]*$/i;
let paneNumber = 0;

function fieldKey(row) {
  if (isPromptLoRA(row)) return promptLoRAKey(row);
  const { type, scope, card_id, field, attachment_id, cast_handle, number, after_card_id } = row;
  return type ? JSON.stringify([type, card_id, attachment_id, cast_handle, type === "append_card" ? number ?? after_card_id : null])
    : `${scope}/${card_id ?? ""}/${field}`;
}
const draftTitle = draft => draft.title === "Prompt changes" ? t("Prompt changes") : draft.title;
const isDocument = file => /\.(?:txt|md|markdown)$/i.test(file.name) || ["text/plain", "text/markdown"].includes(file.type);

function readWidth() {
  try {
    const width = Number(localStorage.getItem(WIDTH_KEY));
    if (width >= WIDTH.min && width <= WIDTH.max) return width;
  } catch { /* Browser settings can be unavailable. */ }
  return WIDTH.start;
}

function command(label, onclick, { glyph, primary = false, text = !glyph } = {}) {
  return el("button", { type: "button", class: `mmc-pw-button${primary ? " primary" : ""}`,
    title: label, "aria-label": label, onclick }, [glyph ? icon(glyph, 15) : null, text ? el("span", { text: label }) : null]);
}

function fieldName(field) {
  switch (field) {
    case "prompt": return t("Prompt");
    case "summary": return t("Summary");
    case "soundscape": return t("Soundscape");
    case "music": return t("Music");
    case "retention_analysis": return t("Retention analysis");
    default: return field;
  }
}

const cardLabel = card => card?.label || (card ? t("Card {number}", { number: card.number }) : t("Card"));

function actionDetails(action, attachments) {
  const details = [];
  const file = attachments?.find(row => row.id === action.attachment_id);
  if (file) details.push([t("Reference file"), file.name]);
  if (action.name) details.push([t("Name"), action.name]);
  if (action.cast_handle) details.push([t("Cast"), `@${action.cast_handle}`]);
  if (action.role) details.push([t("Reference role"), t(takeWord(action.role))]);
  if (action.audio_track) details.push([t("Track"), ({
    "picture+sound": t("Picture + sound"), picture: t("Picture only"), sound: t("Sound only"),
  })[action.audio_track]]);
  if (action.description) details.push([t("Description"), action.description]);
  if (action.duration_s != null) details.push([t("Duration"), t("{seconds} s", { seconds: action.duration_s })]);
  if (action.strength != null) details.push([t("Strength"), String(action.strength)]);
  if (action.enabled != null) details.push([t("LoRA"), action.enabled ? t("On") : t("Off")]);
  if (action.inherit_seam) details.push([t("Card continuity"), t("Use previous card settings")]);
  if (action.inherit_references) details.push([t("References"), t("Use previous card")]);
  if (action.video_join != null) details.push([t("Visual continuation"), action.video_join ? t("On") : t("Off")]);
  if (action.audio_join != null) details.push([t("Sound continuation"), action.audio_join ? t("On") : t("Off")]);
  if (action.seam_handoff) details.push([t("Seam handoff"), ({
    frames: t("Frame handoff"), latent: t("Latent"),
    levelled: t("Levelled latent"), masked: t("Masked latent"),
  })[action.seam_handoff]]);
  if (action.storyboard) details.push([t("Storyboard"), ({
    inherit: t("Follow global setting"), previous: t("Use previous card"), off: t("Off"),
  })[action.storyboard]]);
  for (const field of ["summary", "retention_analysis", "prompt"]) {
    if (action[field]) details.push([fieldName(field), action[field]]);
  }
  for (const field of ["prompt", "soundscape", "music"]) {
    const text = action.global_overrides?.[field];
    if (text) details.push([`${t("Individual global prompts")} · ${fieldName(field)}`, text]);
  }
  return details;
}

async function projectCall(projectId, path = "", body) {
  const options = body === undefined ? undefined
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const response = await api.fetchApi(`/continuity/prompt-editor/${encodeURIComponent(projectId)}${path}`, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || t("Could not connect to the prompt editor."));
    error.status = response.status;
    throw error;
  }
  return result;
}

async function checkDraftLoRAs(selection) {
  const requested = selection.filter(row => row.type === "set_lora");
  if (!requested.length) return;
  const response = await api.fetchApi("/continuity/lora_names", { cache: "no-store" });
  const data = response.ok ? await response.json() : null;
  const available = new Set(data?.names ?? []);
  if (requested.some(action => !available.has(action.name))) {
    throw new Error(t("Choose a matching LoRA from the local library."));
  }
}

export function createPromptWorkbench(hooks) { return new PromptWorkbench(hooks); }

class PromptWorkbench {
  constructor(hooks) {
    this.hooks = hooks;
    this.width = readWidth();
    this.projectId = null;
    this.sessionId = null;
    this.sessions = [];
    this.viewRooms = true;
    this.roomListFresh = false;
    this.drafts = [];
    this.documentDrafts = new Map();
    this.draftState = new Map();
    this.transcriptRows = new Map();
    this.translationOffers = new Map();
    this.attachments = [];
    this.inspectProjectMedia = false;
    this.attachmentSets = new Map();
    this.busy = false;
    this.message = "";
    this.opened = false;
    this.header = el("header", { class: "mmc-pw-head" });
    this.status = el("div", { class: "mmc-pw-status", role: "status", "aria-live": "polite" });
    this.retryButton = command(t("Retry"), () => { void this.retryReply(); });
    this.retryButton.hidden = true;
    this.activityLabel = el("span");
    this.activity = el("div", { class: "mmc-pw-activity", role: "status", "aria-atomic": "true", hidden: true }, [
      el("span", { class: "mmc-pw-orbit", "aria-hidden": true }), this.activityLabel,
    ]);
    this.transcript = el("div", { class: "mmc-pw-transcript", role: "log", tabindex: 0 });
    this.input = personalPromptField("", () => this.stashComposer(), { rows: 2, plainValue: true });
    this.input.addEventListener("keydown", event => {
      if (event.isComposing || event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      void this.send();
    });
    this.composerActions = el("div", { class: "mmc-pw-compose-actions" });
    this.attachmentList = el("div", { class: "mmc-pw-attachments", hidden: true });
    this.fileInput = el("input", { type: "file", multiple: true, hidden: true,
      accept: `image/*,video/*,audio/*${hooks.prepareDocumentDraft ? "," + DOCUMENT_TYPES : ""}`, onchange: () => {
        this.addAttachments([...this.fileInput.files]);
        this.fileInput.value = "";
      } });
    this.roomToolbar = el("div", { class: "mmc-pw-room-toolbar" });
    this.roomTitleInput = el("input", { type: "text", maxlength: ROOM_TITLE_LIMIT, required: true,
      oninput: () => { this.roomError = ""; this.paintRooms(); } });
    this.roomTitleLabel = el("span");
    this.roomActions = el("div", { class: "mmc-pw-room-form-actions" });
    this.roomForm = el("form", { class: "mmc-pw-room-form", hidden: true, onsubmit: event => {
      event.preventDefault();
      void this.createRoom();
    } }, [el("label", {}, [this.roomTitleLabel, this.roomTitleInput]), this.roomActions]);
    this.roomNotice = el("p", { class: "mmc-pw-room-status", role: "status", hidden: true });
    this.roomItems = el("ul", { class: "mmc-pw-room-list" });
    this.rooms = el("section", { class: "mmc-pw-rooms", tabindex: -1, onkeydown: event => {
      if (event.key === "Escape" && this.armedRoom) {
        this.armedRoom = null;
        this.paintRooms();
        event.stopPropagation();
      }
    } }, [this.roomToolbar, this.roomForm, this.roomNotice, this.roomItems]);
    this.compose = el("div", { class: "mmc-pw-compose", hidden: true },
      [this.status, this.retryButton, this.attachmentList, this.activity, this.input, this.fileInput, this.composerActions]);
    this.transcript.hidden = true;
    this.pane = el("aside", { class: "mmc-pw", id: `mmc-prompt-workbench-${++paneNumber}`, hidden: true,
      ondragenter: event => this.hoverFiles(event), ondragover: event => this.hoverFiles(event),
      ondragleave: event => this.leaveFileDrag(event), ondragend: () => this.finishFileDrag(),
      ondrop: event => {
        if (!dragsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        this.finishFileDrag();
        this.addAttachments([...event.dataTransfer.files]);
      },
      onpaste: event => this.importAttachmentEvent(event, event.clipboardData?.files),
    }, [this.header, this.rooms, this.transcript, this.compose]);
    this.separator = el("div", { class: "mmc-pw-split", role: "separator", tabindex: 0, hidden: true,
      "aria-orientation": "vertical", "aria-controls": this.pane.id, onpointerdown: event => this.startResize(event),
      onpointermove: event => this.moveResize(event), onpointerup: event => this.stopResize(event, true),
      onpointercancel: event => this.stopResize(event), onlostpointercapture: event => this.stopResize(event),
      onkeydown: event => this.resizeByKey(event) });
    hooks.mount.append(this.separator, this.pane);
    this.onDataRemoved = event => this.removeStoredData(event.detail);
    document.addEventListener("continuity-agent-data-removed", this.onDataRemoved);
    this.stopLocale = watchUiLocale(this);
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(hooks.mount);
    this.layout();
    this.refreshLocale();
  }

  isOpen() { return this.opened; }

  toggle() {
    if (this.opened) return this.close();
    this.opened = true;
    this.pane.hidden = false;
    this.hooks.mount.classList.add("mmc-pw-open");
    this.hooks.onOpenChange?.(true);
    this.layout();
    this.viewRooms = true;
    this.roomListFresh = false;
    this.refresh();
    void this.poll();
    this.poller = setInterval(() => { void this.poll(); }, 1200);
    this.focusRooms();
  }

  close() {
    if (!this.opened) return;
    this.documentPreparation?.abort();
    this.finishFileDrag();
    this.closeModelSettings?.();
    this.closeModelSettings = null;
    this.stashComposer();
    this.opened = false;
    this.pollKey = null;
    this.resetRoomForm();
    clearInterval(this.poller);
    this.stopResize();
    this.pane.hidden = this.separator.hidden = true;
    this.hooks.mount.classList.remove("mmc-pw-open");
    this.hooks.onOpenChange?.(false);
  }

  dispose() {
    this.close();
    this.disposed = true;
    document.removeEventListener("continuity-agent-data-removed", this.onDataRemoved);
    this.observer.disconnect();
    this.stopLocale();
    this.pane.remove();
    this.separator.remove();
    this.hooks.mount.classList.remove("mmc-pw-compact");
    this.hooks.mount.style.removeProperty("--mmc-pw-width");
  }

  refresh() {
    if (this.disposed) return;
    const projectId = this.hooks.getProject()?.id ?? null;
    if (projectId !== this.projectId) {
      this.documentPreparation?.abort();
      this.finishFileDrag();
      if (this.projectId) this.stashComposer();
      this.projectId = projectId;
      this.sessionId = null;
      this.session = null;
      this.sessionDraft = null;
      this.sessions = [];
      this.viewRooms = true;
      this.roomListFresh = false;
      this.roomSupport = false;
      this.resetRoomForm();
      this.drafts = [];
      this.draftState.clear();
      this.input.value = "";
      this.attachments = [];
      this.inspectProjectMedia = false;
      this.message = "";
      this.loaded = false;
      this.connectionError = false;
      this.turn = null;
      this.pollKey = null;
    }
    this.paintPanel();
    if (this.opened && !this.loaded) void this.poll();
  }

  paintPanel() {
    this.rooms.hidden = !this.viewRooms;
    this.transcript.hidden = this.compose.hidden = this.viewRooms;
    this.paintHeader();
    this.paintRooms();
    if (!this.viewRooms) this.paintTranscript();
    this.paintComposer();
  }

  refreshLocale() {
    this.pane.setAttribute("aria-label", t("Agent"));
    this.separator.setAttribute("aria-label", t("Resize prompt editor"));
    this.rooms.setAttribute("aria-label", t("Chat rooms"));
    this.transcript.setAttribute("aria-label", t("Conversation"));
    this.input.setAttribute("aria-label", t("Message"));
    this.input.placeholder = t("How should the prompt change?");
    this.refresh();
  }

  removeStoredData({ projectId, kind, ids } = {}) {
    if (this.disposed || !projectId || !ids?.length) return;
    const removed = new Set(ids), matches = id => removed.has(id);
    const activeProject = this.projectId === projectId;
    if (activeProject) this.pollKey = null;
    if (kind === "sessions") {
      if (activeProject) {
        this.roomListFresh = false;
        if (matches(this.armedRoom)) this.armedRoom = null;
        this.sessions = this.sessions.filter(row => !matches(row.id));
        const activeRemoved = matches(this.sessionId);
        this.drafts = this.drafts.filter(row => !matches(row.session_id) && !(activeRemoved && row.id === this.sessionDraft?.id));
        if (activeRemoved) this.switchSession(null, { focus: false });
      }
      for (const id of removed) {
        const key = `${projectId}.${id}`;
        const scope = JSON.stringify([projectId, id]);
        for (const draft of this.documentDrafts.get(scope) ?? []) this.draftState.delete(draft.id);
        this.documentDrafts.delete(scope);
        const offer = `continuity.promptEditor.translationOffer.${key}`;
        this.translationOffers.delete(offer);
        try { localStorage.removeItem(offer); } catch { /* Optional preference. */ }
        this.attachmentSets.delete(key);
        try { sessionStorage.removeItem(`continuity.promptEditor.composer.${key}`); } catch { /* Optional preference. */ }
      }
    } else if (kind === "refine_drafts" && activeProject) {
      this.drafts = this.drafts.filter(row => !matches(row.id));
      if (matches(this.sessionDraft?.id)) this.sessionDraft = null;
      for (const id of removed) this.draftState.delete(id);
    } else if (kind === "attachments") {
      const available = item => !matches(item.path);
      if (activeProject) this.attachments = this.attachments.filter(available);
      for (const [key, items] of this.attachmentSets) {
        if (key.startsWith(`${projectId}.`)) this.attachmentSets.set(key, items.filter(available));
      }
      noteDeletedProjectReferences(projectId, ids);
    }
    if (!activeProject) return;
    this.paintPanel();
    void this.poll();
  }

  widthLimit() {
    return Math.max(WIDTH.min, Math.min(WIDTH.max, this.hooks.mount.clientWidth - 490));
  }

  layout() {
    const compact = this.hooks.mount.clientWidth < COMPACT;
    this.hooks.mount.classList.toggle("mmc-pw-compact", compact);
    this.separator.hidden = compact || !this.opened;
    const max = this.widthLimit();
    const width = Math.min(this.width, max);
    this.hooks.mount.style.setProperty("--mmc-pw-width", `${width}px`);
    this.separator.setAttribute("aria-valuemin", WIDTH.min);
    this.separator.setAttribute("aria-valuemax", max);
    this.separator.setAttribute("aria-valuenow", width);
  }

  startResize(event) {
    if (!event.isPrimary || event.button !== 0 || this.drag) return;
    event.preventDefault();
    this.drag = { pointer: event.pointerId, x: event.clientX, before: this.width, start: this.pane.offsetWidth };
    this.separator.setPointerCapture(event.pointerId);
    this.separator.focus({ preventScroll: true });
    this.separator.classList.add("dragging");
  }

  moveResize(event) {
    if (!this.drag || event.pointerId !== this.drag.pointer) return;
    this.width = this.boundedWidth(this.drag.start + this.drag.x - event.clientX);
    this.layout();
  }

  stopResize(event, keep = false) {
    const drag = this.drag;
    if (!drag || event && event.pointerId !== drag.pointer) return;
    this.drag = null;
    this.separator.classList.remove("dragging");
    if (this.separator.hasPointerCapture(drag.pointer)) this.separator.releasePointerCapture(drag.pointer);
    if (keep) this.storeWidth();
    else this.width = drag.before;
    this.layout();
  }

  boundedWidth(width) { return Math.round(Math.min(this.widthLimit(), Math.max(WIDTH.min, width))); }

  resizeByKey(event) {
    const now = this.pane.offsetWidth;
    const width = { Home: WIDTH.min, End: this.widthLimit(), ArrowLeft: now + 16, ArrowRight: now - 16 }[event.key];
    if (width === undefined || this.drag) return;
    event.preventDefault();
    this.width = this.boundedWidth(width);
    this.storeWidth();
    this.layout();
  }

  storeWidth() {
    try { localStorage.setItem(WIDTH_KEY, String(this.width)); } catch { /* In-memory width still works. */ }
  }

  stashComposer() {
    if (!this.projectId || !this.sessionId) return;
    const key = `${this.projectId}.${this.sessionId}`;
    this.attachmentSets.set(key, this.attachments);
    try { sessionStorage.setItem(`continuity.promptEditor.composer.${key}`, this.input.value); }
    catch { /* The server saves submitted messages. */ }
  }

  restoreComposer() {
    this.input.value = "";
    this.attachments = [];
    if (!this.projectId || !this.sessionId) return;
    const key = `${this.projectId}.${this.sessionId}`;
    this.attachments = this.attachmentSets.get(key) ?? [];
    try { this.input.value = sessionStorage.getItem(`continuity.promptEditor.composer.${key}`) ?? ""; }
    catch { /* The composer can still send a message. */ }
  }

  ownsProject(id) {
    return !this.disposed && this.projectId === id && this.hooks.getProject()?.id === id;
  }

  hasOpenRoom() {
    return !this.viewRooms && this.opened && this.ownsProject(this.projectId)
      && Boolean(this.sessionId) && this.session?.id === this.sessionId;
  }

  resetRoomForm() {
    this.roomForm.hidden = true;
    this.roomTitleInput.value = "";
    this.roomError = "";
    this.roomAttempt = null;
    this.roomCreating = null;
    this.armedRoom = null;
    this.roomDeleting = null;
  }

  focusRooms() {
    const selected = this.roomItems.querySelector('[aria-current="true"]');
    const target = selected ?? (!this.newRoomButton?.disabled ? this.newRoomButton : null) ?? this.rooms;
    target.focus({ preventScroll: true });
  }

  showRooms({ focus = true } = {}) {
    this.documentPreparation?.abort();
    this.finishFileDrag();
    this.stashComposer();
    this.closeModelSettings?.();
    this.closeModelSettings = null;
    this.viewRooms = true;
    this.roomListFresh = false;
    this.pollKey = null;
    this.paintPanel();
    if (focus) this.focusRooms();
    void this.poll();
  }

  switchSession(id, { session = null, focus = true } = {}) {
    if (id && (!this.ownsProject(this.projectId) || !this.sessions.some(row => row.id === id))) return;
    this.documentPreparation?.abort();
    this.finishFileDrag();
    if (id !== this.sessionId) {
      this.stashComposer();
      this.sessionId = id;
      this.session = session;
      this.inspectProjectMedia = false;
      this.sessionDraft = null;
      this.message = "";
      this.turn = null;
      this.restoreComposer();
    }
    this.resetRoomForm();
    if (!id) return this.showRooms({ focus });
    this.closeModelSettings?.();
    this.closeModelSettings = null;
    this.viewRooms = false;
    this.pollKey = null;
    this.paintPanel();
    if (focus) (this.input.disabled ? this.transcript : this.input).focus({ preventScroll: true });
    void this.poll();
  }

  async createRoom() {
    const id = this.projectId;
    const title = this.roomTitleInput.value.trim().replace(/\s+/g, " ");
    if (!id || !this.ownsProject(id) || !this.opened || !this.viewRooms || !this.roomSupport
        || this.roomForm.hidden || this.roomCreating || !title || title.length > ROOM_TITLE_LIMIT) return;
    if (this.roomAttempt?.title !== title) this.roomAttempt = { id: projectUuid(), title };
    const attempt = this.roomCreating = this.roomAttempt;
    this.roomError = "";
    this.paintRooms();
    try {
      const { session } = await projectCall(id, "/sessions", attempt);
      if (!this.ownsProject(id) || !this.opened || this.roomCreating !== attempt) return;
      if (session?.id !== attempt.id || (session.project_id && session.project_id !== id)) {
        throw new Error(t("Could not create the chat room."));
      }
      const { id: roomId, title, state, updated_at } = session;
      this.sessions = [{ id: roomId, title, state, updated_at }, ...this.sessions.filter(row => row.id !== roomId)];
      this.switchSession(roomId, { session });
    } catch (error) {
      if (this.ownsProject(id) && this.roomCreating === attempt) this.roomError = localizeDiagnostic(error.message);
    } finally {
      if (this.ownsProject(id) && this.roomCreating === attempt) {
        this.roomCreating = null;
        this.paintRooms();
      }
    }
  }

  async poll() {
    const id = this.projectId;
    if (!this.opened || this.disposed || !id || this.pollKey) return;
    if (this.hooks.getProject()?.id !== id) return this.refresh();
    const key = {};
    this.pollKey = key;
    try {
      const fullList = this.viewRooms && !this.roomListFresh;
      const result = await projectCall(id, fullList ? "?pending=1&all_rooms=1" : "?pending=1");
      if (!this.ownsProject(id) || this.pollKey !== key) return;
      this.drafts = result.drafts ?? [];
      const sessions = result.sessions ?? [];
      this.roomSupport = result.named_rooms === true;
      const recentIds = new Set(sessions.map(row => row.id));
      this.sessions = fullList ? sessions : [...sessions, ...this.sessions.filter(row => !recentIds.has(row.id))];
      this.roomListFresh ||= fullList;
      this.loaded = true;
      const sessionId = this.sessionId;
      const session = this.sessions.find(row => row.id === sessionId);
      if (fullList && sessionId && !session) {
        this.switchSession(null, { focus: false });
        return;
      }
      const entering = !this.viewRooms && this.session?.id !== sessionId;
      if (session && (this.session?.id !== sessionId || session.state !== this.session.state
          || session.state === "working" || session.updated_at !== this.session.updated_at)) {
        let answer;
        try {
          answer = await projectCall(id, `/sessions/${encodeURIComponent(sessionId)}`);
        } catch (error) {
          if (error.status === 404 && this.ownsProject(id) && this.sessionId === sessionId && this.pollKey === key) {
            this.sessions = this.sessions.filter(row => row.id !== sessionId);
            this.switchSession(null, { focus: false });
            return;
          }
          throw error;
        }
        if (!this.ownsProject(id) || this.sessionId !== sessionId || this.pollKey !== key) return;
        this.session = answer.session;
        if (!this.attachmentSets.has(`${id}.${sessionId}`) && Array.isArray(answer.session?.attachments)) {
          this.attachments = answer.session.attachments;
        }
        this.sessionDraft = answer.draft ?? null;
        if (answer.draft && !this.drafts.some(row => row.id === answer.draft.id)) this.drafts.push(answer.draft);
      }
      if (this.connectionError) { this.message = ""; this.connectionError = false; }
      this.paintPanel();
      if (entering && this.hasOpenRoom() && document.activeElement === this.transcript) this.input.focus({ preventScroll: true });
    } catch (error) {
      if (!this.ownsProject(id) || this.pollKey !== key) return;
      this.connectionError = true;
      if (!this.busy) { this.message = localizeDiagnostic(error.message); this.paintPanel(); }
    } finally {
      if (this.pollKey === key) this.pollKey = null;
    }
  }

  paintHeader() {
    const model = chosenModel(agentSettings());
    const title = this.viewRooms ? t("Agent")
      : this.sessions.find(row => row.id === this.sessionId)?.title || t("Untitled chat room");
    const key = JSON.stringify([model, uiLocale(), this.viewRooms, title]);
    if (this.headerKey === key) return;
    this.headerKey = key;
    const settings = command(t("Model settings"), event => {
      this.closeModelSettings?.();
      this.closeModelSettings = this.hooks.modelSettings?.(event.currentTarget, () => this.paintHeader());
    }, model ? { glyph: "gear" } : { text: true });
    if (model) settings.title = `${t("Model settings")} · ${model}`;
    settings.disabled = !this.hooks.modelSettings;
    const back = this.viewRooms ? null : command(t("Chat rooms"), () => this.showRooms(), { glyph: "panel" });
    back?.classList.add("mmc-pw-room-return");
    this.header.replaceChildren(...(back ? [back] : []),
      el("h2", { class: "mmc-pw-room-name", title, text: title }), settings,
      command(t("Close"), () => this.close(), { glyph: "close" }));
  }

  paintRooms() {
    if (!this.viewRooms) return;
    if (this.roomLocale !== uiLocale()) {
      this.roomLocale = uiLocale();
      this.newRoomButton = command(t("New chat"), () => {
        this.resetRoomForm();
        this.roomForm.hidden = false;
        this.paintRooms();
        this.roomTitleInput.focus();
      }, { glyph: "plus", text: true });
      this.roomToolbar.replaceChildren(el("h3", { text: t("Chat rooms") }), this.newRoomButton);
      this.roomTitleLabel.textContent = t("Chat room title");
      this.createRoomButton = command(t("Create room"), null, { primary: true });
      this.createRoomButton.type = "submit";
      this.cancelRoomButton = command(t("Cancel"), () => {
        this.resetRoomForm();
        this.paintRooms();
        this.newRoomButton.focus({ preventScroll: true });
      });
      this.roomActions.replaceChildren(this.cancelRoomButton, this.createRoomButton);
    }
    const openingRoom = !this.roomForm.hidden;
    const creating = Boolean(this.roomCreating);
    this.newRoomButton.hidden = openingRoom;
    this.newRoomButton.disabled = !this.projectId || !this.roomSupport;
    this.roomTitleInput.disabled = this.cancelRoomButton.disabled = creating;
    this.createRoomButton.disabled = creating || !this.roomSupport || !this.roomTitleInput.value.trim();
    const error = this.roomError || (this.connectionError ? this.message : "");
    const notice = error || (!this.projectId ? t("Open a saved project to edit with chat.")
      : !this.loaded ? t("Loading chat rooms…")
        : !this.roomSupport ? t("New rooms need the updated Agent backend.")
          : !this.sessions.length && !openingRoom ? t("No saved chat rooms.") : "");
    this.roomNotice.hidden = !notice;
    this.roomNotice.textContent = notice;
    this.roomNotice.setAttribute("role", error ? "alert" : "status");
    const key = JSON.stringify([this.projectId, this.roomLocale, this.sessionId,
      this.armedRoom, this.roomDeleting?.roomId, this.sessions.map(row => [row.id, row.title])]);
    if (this.roomRowsKey === key) return;
    this.roomRowsKey = key;
    const focused = this.roomItems.contains(document.activeElement) ? document.activeElement.dataset : null;
    const projectId = this.projectId;
    this.roomItems.replaceChildren(...this.sessions.map(row => {
      const title = row.title || t("Untitled chat room");
      const armed = this.armedRoom === row.id;
      const removeName = t(armed ? "Press again to delete {name}" : "Delete {name}", { name: title });
      return el("li", { class: "mmc-pw-room-row" }, [
        el("button", { type: "button", class: "mmc-pw-room", title, "data-room-id": row.id, "data-room-action": "open",
          "aria-current": row.id === this.sessionId ? "true" : null,
          onclick: () => { if (this.ownsProject(projectId)) this.switchSession(row.id); } },
        [icon("edit", 14), el("span", { class: "mmc-pw-room-title", text: title })]),
        el("button", { type: "button", class: "mmc-pw-room-delete", title: removeName, "aria-label": removeName,
          "data-room-id": row.id, "data-room-action": "delete", "data-confirm": String(armed),
          disabled: Boolean(this.roomDeleting), onclick: () => { void this.deleteRoom(projectId, row.id); } },
        [icon("close", 13)]),
      ]);
    }));
    if (focused) [...this.roomItems.querySelectorAll("button")].find(button =>
      button.dataset.roomId === focused.roomId && button.dataset.roomAction === focused.roomAction)?.focus({ preventScroll: true });
  }

  async deleteRoom(projectId, roomId) {
    if (!this.ownsProject(projectId) || !this.opened || !this.viewRooms || this.roomDeleting
        || !this.sessions.some(row => row.id === roomId)) return;
    if (this.armedRoom !== roomId) {
      this.armedRoom = roomId;
      this.roomError = "";
      this.paintRooms();
      return;
    }
    const deletion = this.roomDeleting = { roomId };
    this.paintRooms();
    try {
      const { removed, skipped } = await projectCall(projectId, "/management/delete", { kind: "sessions", ids: [roomId] });
      if (Array.isArray(removed) && removed.includes(roomId)) {
        document.dispatchEvent(new CustomEvent("continuity-agent-data-removed", {
          detail: { projectId, kind: "sessions", ids: [roomId] },
        }));
        if (this.ownsProject(projectId) && this.viewRooms) this.focusRooms();
      } else if (this.ownsProject(projectId) && this.roomDeleting === deletion) {
        this.roomError = t(skipped?.[0]?.reason || "Could not delete the chat room.");
        this.roomListFresh = false;
        void this.poll();
      }
    } catch (error) {
      if (this.ownsProject(projectId) && this.roomDeleting === deletion) this.roomError = localizeDiagnostic(error.message);
    } finally {
      if (this.ownsProject(projectId) && this.roomDeleting === deletion) {
        this.roomDeleting = this.armedRoom = null;
        this.paintRooms();
      }
    }
  }

  fieldLabel(edit, cards, motionBridges) {
    if (edit.type === "bridge_clips") {
      const left = cards?.find(row => row.id === edit.left_card_id);
      const tailId = motionBridges?.find(pair => pair.left_card_id === edit.left_card_id
        && pair.right_card_id === edit.right_card_id)?.left_end_card_id;
      const tail = tailId !== edit.left_card_id && cards?.find(row => row.id === tailId);
      const right = cards?.find(row => row.id === edit.right_card_id);
      return t("Connect motion · {left} → {right}", {
        left: left && tail ? t("Segment cards {from}–{to}", { from: left.number, to: tail.number }) : cardLabel(left),
        right: cardLabel(right),
      });
    }
    if (edit.type === "append_card") {
      const after = cards?.find(row => row.id === edit.after_card_id);
      return t("Add {card}", { card: cardLabel({ number: Number.isInteger(edit.number) ? edit.number : (after?.number ?? 0) + 1 }) });
    }
    if (edit.type === "configure_card") {
      return t("{card} · Settings", { card: cardLabel(cards?.find(row => row.id === edit.card_id)) });
    }
    if (edit.type === "register_reference") return t("Register work reference");
    if (edit.type === "register_cast") return t("Register cast member");
    if (edit.type === "register_voice") return t("Register cast voice reference");
    if (isPromptLoRA(edit)) {
      const owner = edit.scope === "global" ? t("Timeline") : edit.scope === "cast" ? `@${edit.cast_handle}`
        : cardLabel(cards?.find(row => row.id === edit.card_id));
      return `${owner} · ${t(edit.type === "remove_lora" ? "Remove LoRA" : "Set LoRA")}`;
    }
    const field = fieldName(edit.field);
    if (edit.scope === "global") return t("Global · {field}", { field });
    const card = cards?.find(row => row.id === edit.card_id);
    const name = cardLabel(card);
    return edit.scope === "card_global" ? t("{card} · Global · {field}", { card: name, field }) : `${name} · ${field}`;
  }

  unfinishedDrafts() {
    return [...(this.documentDrafts.get(this.documentScope()) ?? []), ...this.drafts]
      .filter(row => (row.session_id ? row.session_id === this.sessionId : row.source !== "chat" || row.id === this.sessionDraft?.id)
        && [undefined, "pending", "ready", "draft"].includes(row.status) && !this.draftState.get(row.id)?.applied);
  }

  documentScope() {
    return JSON.stringify([this.projectId, this.sessionId]);
  }

  removeDocumentDraft(draftId, scope) {
    const remaining = (this.documentDrafts.get(scope) ?? []).filter(draft => draft.id !== draftId);
    if (remaining.length) this.documentDrafts.set(scope, remaining);
    else this.documentDrafts.delete(scope);
    this.draftState.delete(draftId);
  }

  sendingHere() {
    return this.activityOwner?.projectId === this.projectId && this.activityOwner?.sessionId === this.sessionId;
  }

  paintTranscript() {
    const drafts = this.unfinishedDrafts();
    const latestDraftId = this.documentDrafts.get(this.documentScope())?.[0]?.id ?? this.sessionDraft?.id;
    drafts.sort((left, right) => Number(right.id === latestDraftId) - Number(left.id === latestDraftId));
    const partial = this.session?.state === "working" ? this.session.partial : "";
    const messages = this.session?.messages ?? [];
    const savedTitle = this.sessionDraft?.status === "applied" ? draftTitle(this.sessionDraft) : null;
    const reviewDraft = this.translationDraft();
    const thread = JSON.stringify([this.projectId, this.sessionId, uiLocale()]);
    const sameThread = this.transcriptThread === thread;
    const nearEnd = !sameThread || this.transcript.scrollHeight - this.transcript.scrollTop - this.transcript.clientHeight < 42;
    this.transcriptThread = thread;
    const rows = [];
    const add = (id, value, create, update) => rows.push({ id, value, create, update });
    messages.forEach((row, index) => add(`message/${index}`, JSON.stringify([row.role, row.translation, row.text]), () => row.translation
      ? el("div", { class: "mmc-pw-message assistant mmc-pw-translation" }, [
        el("strong", { text: t("Prompt translation") }), el("p", { text: row.text }),
      ]) : row.role === "user" ? el("div", { class: "mmc-pw-message user", text: row.text })
        : el("div", { class: "mmc-pw-message assistant mmc-md" }, markdown(row.text))));
    if (partial) add("partial", partial, () => el("p", {
      class: "mmc-pw-message assistant streaming", "aria-live": "off",
    }, [el("span", { text: partial }), el("span", { class: "mmc-pw-caret", "aria-hidden": true })]),
    node => { node.firstElementChild.textContent = partial; });
    if (savedTitle) add("saved", savedTitle, () => el("p", { class: "mmc-pw-saved", text: `${t("Saved")} · ${savedTitle}` }));
    for (const draft of drafts) {
      const issue = this.hooks.draftIssue?.(draft) ?? "";
      add(`draft/${draft.id}`, JSON.stringify([draft.status, issue]), () => this.draftCard(draft, issue));
    }
    if (reviewDraft) add("translation", reviewDraft.id, () => this.translationOffer(reviewDraft.id));
    if (!rows.length && this.session?.state !== "working" && !this.sendingHere()) add("welcome", this.projectId, () => el("p", { class: "mmc-pw-empty",
      text: this.projectId ? t("Tell the editor which cards or inputs to change. Drafts change inputs only when applied.")
        : t("Open a saved project to edit with chat.") }));

    const next = new Map();
    let cursor = this.transcript.firstChild;
    for (const { id, value, create, update } of rows) {
      const previous = sameThread ? this.transcriptRows.get(id) : null;
      let node = previous?.node;
      if (!node || (!update && value !== previous.value)) {
        node = create();
        if (sameThread && this.opened && id !== "welcome") node.classList.add("mmc-pw-enter");
      } else if (value !== previous.value) update(node);
      if (node === cursor) cursor = cursor.nextSibling;
      else this.transcript.insertBefore(node, cursor);
      next.set(id, { value, node });
    }
    for (const [id, { node }] of this.transcriptRows) if (next.get(id)?.node !== node) node.remove();
    this.transcriptRows = next;
    if (nearEnd) this.transcript.scrollTop = this.transcript.scrollHeight;
  }

  draftCard(draft, issue) {
    const state = this.draftState.get(draft.id) ?? { open: false, omitted: new Set() };
    const previous = this.transcriptRows.get(`draft/${draft.id}`)?.node;
    if (previous) state.open = previous.open;
    this.draftState.set(draft.id, state);
    const edits = [...(draft.edits ?? []), ...(draft.actions ?? [])];
    const source = new Map((draft.context?.fields ?? []).map(row => [fieldKey(row), row]));
    const cards = draft.context?.cards ?? this.hooks.getContext()?.cards;
    const document = draft.source === "document";
    const scope = document || draft.source === "chat" || draft.session_id ? this.documentScope() : null;
    const inScope = () => !scope || scope === this.documentScope();
    const selected = () => edits.filter(edit => !state.omitted.has(fieldKey(edit)));
    const selectedStructural = () => selected().some(edit => edit.type === "append_card" || edit.type === "bridge_clips");
    const available = () => selected().length > 0 && !(issue && selectedStructural());
    const blocked = () => selectedStructural() && this.hooks.draftIssue?.(draft);
    if (issue && selectedStructural()) state.review = null;
    const review = el("pre", { class: "mmc-pw-compiled", hidden: state.review == null, text: state.review ?? "" });
    const preview = command(t("What the model reads"), () => { void this.perform(async () => {
      if (!inScope()) return;
      if (blocked()) { this.paintTranscript(); return; }
      const chosen = selected();
      await checkDraftLoRAs(chosen);
      if (!inScope()) return;
      const result = await this.hooks.previewDraft(draft, chosen);
      const current = selected();
      if (chosen.length !== current.length || chosen.some((row, i) => row !== current[i])) return;
      state.review = [result?.text, ...(result?.diagnostics ?? []).map(text => localizeDiagnostic(String(text)))].filter(Boolean).join("\n\n");
      const rendered = this.transcriptRows.get(`draft/${draft.id}`)?.node.querySelector(".mmc-pw-compiled");
      if (rendered) {
        rendered.textContent = state.review;
        rendered.hidden = false;
      }
    }); });
    const apply = command(t("Apply"), () => { void this.perform(async () => {
      if (!inScope()) return;
      if (blocked()) { this.paintTranscript(); return; }
      const chosen = selected();
      await checkDraftLoRAs(chosen);
      const current = selected();
      if (!inScope() || chosen.length !== current.length || chosen.some((row, i) => row !== current[i])) return;
      const result = await this.hooks.applyDraft(draft, chosen);
      state.applied = true;
      if (document) this.removeDocumentDraft(draft.id, scope);
      if (!inScope()) return;
      if (result?.saved === true && this.sessionDraft?.id === draft.id) this.sessionDraft = { ...draft, status: "applied" };
      this.message = result?.saved === true ? t("Saved") : t("Applied");
      this.paintTranscript();
    }); }, { primary: true });
    const discard = document ? command(t("Cancel draft"), () => {
      if (this.busy || !inScope()) return;
      this.removeDocumentDraft(draft.id, scope);
      this.paintTranscript();
      this.input.focus({ preventScroll: true });
    }) : null;
    apply.disabled = preview.disabled = !available();
    const changes = edits.map(edit => {
      const key = fieldKey(edit);
      const facts = edit.type === "bridge_clips"
        ? [[t("Duration"), t("{seconds} seconds", { seconds: edit.duration_s ?? 3 })]]
        : edit.type ? actionDetails(edit, draft.context?.attachments) : [
        [t("Before"), source.get(key)?.text || t("Empty")], [t("After"), edit.text || t("Empty")],
      ];
      if (edit.source_file) {
        const file = Number.isInteger(edit.source_line) ? t("{file} · line {line}", { file: edit.source_file, line: edit.source_line }) : edit.source_file;
        facts.unshift([t("File"), file]);
      }
      if (edit.enables_global) facts.push([t("Individual global prompts"), t("On")]);
      return el("section", { class: "mmc-pw-change" }, [
        el("label", {}, [el("input", { type: "checkbox", checked: !state.omitted.has(key), onchange: event => {
          if (event.target.checked) state.omitted.delete(key);
          else state.omitted.add(key);
          state.review = null;
          review.hidden = true;
          apply.disabled = preview.disabled = !available();
        } }), this.fieldLabel(edit, cards, draft.context?.motion_bridges)]),
        el("dl", {}, facts.flatMap(([label, value]) => [el("dt", { text: label }), el("dd", { text: value })])),
        edit.type === "bridge_clips" ? el("p", { class: "mmc-motion-bridge-notice", text: t(MOTION_BRIDGE_NOTICE) }) : null,
      ]);
    });
    const label = t("Draft · {count} changes", { count: edits.length });
    const warnings = Array.isArray(draft.warnings) ? draft.warnings.filter(Boolean) : [];
    return el("details", { class: "mmc-pw-draft", open: state.open, ontoggle: event => { state.open = event.target.open; } }, [
      el("summary", { text: draft.title ? `${draftTitle(draft)} · ${label}` : label }),
      warnings.length ? el("ul", { class: "mmc-pw-draft-warnings" }, warnings.map(text => el("li", { text }))) : null,
      el("div", { class: "mmc-pw-changes" }, changes),
      el("div", { class: "mmc-pw-draft-actions" }, [discard, preview, apply]),
      issue ? el("p", { class: "mmc-pw-draft-issue", role: "status", text: issue }) : null, review,
    ]);
  }

  translationDraft() {
    const draft = this.sessionDraft;
    if (!draft || draft.source !== "chat" || this.session?.state !== "ready" || this.sendingHere()
        || this.session?.messages?.some(row => row.translation && row.draft_id === draft.id)
        || [...(draft.edits ?? []), ...(draft.actions ?? [])].every(row => !row.review_text)) return null;
    const key = this.translationOfferKey();
    if (!this.translationOffers.has(key)) {
      let remembered;
      try { remembered = localStorage.getItem(key); } catch { /* This panel still remembers the answer. */ }
      this.translationOffers.set(key, remembered);
    }
    return this.translationOffers.get(key) === draft.id ? null : draft;
  }

  translationOfferKey() {
    return `continuity.promptEditor.translationOffer.${this.projectId}.${this.sessionId}`;
  }

  settleTranslationOffer(draftId) {
    const key = this.translationOfferKey();
    this.translationOffers.set(key, draftId);
    try { localStorage.setItem(key, draftId); } catch { /* This panel still remembers the answer. */ }
  }

  translationOffer(draftId) {
    const yes = command(t("Yes"), () => { void this.requestTranslation(draftId, t("Yes")); }, { primary: true });
    const no = command(t("No"), () => {
      if (this.busy || this.translationDraft()?.id !== draftId) return;
      this.settleTranslationOffer(draftId);
      this.paintTranscript();
      this.input.focus({ preventScroll: true });
    });
    yes.disabled = no.disabled = this.busy;
    return el("div", { class: "mmc-pw-message assistant mmc-pw-review-offer" }, [
      el("span", { text: t("Would you like a translation of the new prompt?") }),
      el("div", { class: "mmc-pw-review-actions" }, [yes, no]),
    ]);
  }

  async requestTranslation(draftId, text, { clearComposer = false } = {}) {
    if (this.translationDraft()?.id !== draftId) return;
    const { projectId, sessionId } = this;
    return this.perform(async () => {
      const result = await projectCall(projectId, `/sessions/${encodeURIComponent(sessionId)}/translation`,
        { draft_id: draftId, text });
      if (this.disposed || this.projectId !== projectId || this.sessionId !== sessionId) return;
      this.settleTranslationOffer(draftId);
      if (clearComposer && this.input.value.trim() === text) this.input.value = "";
      this.stashComposer();
      this.session = result.session;
      this.sessionDraft = result.draft ?? null;
      this.paintTranscript();
    }, { showActivity: true });
  }

  paintComposer() {
    const working = this.session?.state === "working";
    const preparingDocument = Boolean(this.documentPreparation);
    const hasDocument = this.attachments.some(row => row.kind === "document");
    const active = working || this.sendingHere();
    const composing = working && Boolean(this.session.partial);
    this.activity.hidden = !active;
    this.activity.classList.toggle("composing", composing);
    const label = active ? t(composing ? "Writing…" : "Thinking…") : "";
    if (label !== this.activityLabel.textContent) this.activityLabel.textContent = label;
    const status = active ? "" : this.message || (this.session?.state === "interrupted" ? t("Reply interrupted")
      : this.session?.state === "failed" ? localizeDiagnostic(this.session.error || t("Could not write a reply.")) : "");
    this.status.hidden = !status;
    this.status.textContent = status;
    this.retryButton.hidden = active || !this.canRetryReply();
    this.retryButton.disabled = this.busy;
    this.retryButton.querySelector("span").textContent = t("Retry");
    this.retryButton.title = t("Retry");
    this.retryButton.setAttribute("aria-label", t("Retry"));
    const key = `${working}/${preparingDocument}/${uiLocale()}`;
    if (this.composerKey !== key) {
      this.composerKey = key;
      this.sendButton = preparingDocument ? command(t("Cancel"), () => this.documentPreparation?.abort())
        : working ? command(t("Stop"), () => { void this.cancel(); })
        : command(t("Send"), () => { void this.send(); }, { primary: true });
      this.documentButton = command(t("Document batch draft"), () => { void this.prepareDocuments(); });
      this.refineButton = command(t("Refine draft"), () => { void this.runRefine(); });
      this.attachButton = command(t(this.hooks.prepareDocumentDraft ? "Attach files" : "Attach reference files"),
        () => this.fileInput.click(), { glyph: "link" });
      this.projectMediaButton = command(t("Include project media previews"), () => {
        this.inspectProjectMedia = !this.inspectProjectMedia;
        this.paintComposer();
      }, { glyph: "image" });
      this.composerActions.replaceChildren(this.attachButton, this.input.libraryButton, this.projectMediaButton, this.documentButton,
        this.refineButton, this.sendButton);
    }
    const openRoom = this.hasOpenRoom();
    this.sendButton.disabled = !openRoom || (!preparingDocument && this.busy);
    this.documentButton.hidden = !hasDocument;
    this.documentButton.disabled = !this.canAttach();
    this.refineButton.disabled = this.busy || working || hasDocument || !openRoom || !this.hooks.refine;
    this.input.disabled = !openRoom;
    this.attachButton.disabled = !this.canAttach();
    this.projectMediaButton.disabled = hasDocument || !this.canAttach();
    this.projectMediaButton.setAttribute("aria-pressed", String(this.inspectProjectMedia));
    for (const button of this.transcriptRows.get("translation")?.node.querySelectorAll("button") ?? []) {
      button.disabled = this.busy;
    }
    this.paintAttachments();
  }

  canAttach() {
    return this.hasOpenRoom() && !this.busy && this.session?.state !== "working";
  }

  addAttachments(files) {
    if (!this.canAttach()) return;
    let warning = "";
    let documents = this.attachments.filter(row => row.kind === "document").length;
    let media = this.attachments.length - documents;
    for (const file of files) {
      const kind = file.size > 0 && (this.hooks.prepareDocumentDraft && isDocument(file) ? "document" : kindOf(file, file.name));
      if (!kind) {
        warning = t(this.hooks.prepareDocumentDraft
          ? "Select a non-empty image, video, audio or text file." : "Select a non-empty image, video or audio file.");
        continue;
      }
      if (this.attachments.some(row => row.file === file || (kind !== "document" && row.file?.name === file.name
          && row.file.size === file.size && row.file.lastModified === file.lastModified))) continue;
      if (kind === "document") {
        if (documents >= DOCUMENT_LIMIT) { warning = t("Attach up to {count} documents.", { count: DOCUMENT_LIMIT }); continue; }
        documents++;
      } else {
        if (media >= ATTACHMENT_LIMIT) { warning = t("Attach up to {count} files.", { count: ATTACHMENT_LIMIT }); continue; }
        media++;
      }
      this.attachments.push({ id: projectUuid(), name: file.name, kind, file });
    }
    if (warning) this.message = warning;
    this.stashComposer();
    this.paintComposer();
  }

  hoverFiles(event) {
    if (!dragsFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const accepting = this.canAttach();
    event.dataTransfer.dropEffect = accepting ? "copy" : "none";
    this.pane.classList.toggle("mmc-pw-file-drag", accepting);
  }

  leaveFileDrag(event) {
    if (!this.pane.classList.contains("mmc-pw-file-drag")) return;
    if (event.relatedTarget && this.pane.contains(event.relatedTarget)) return;
    if (!event.relatedTarget && event.target !== this.pane) {
      const bounds = this.pane.getBoundingClientRect();
      if (event.clientX >= bounds.left && event.clientX < bounds.right
          && event.clientY >= bounds.top && event.clientY < bounds.bottom) return;
    }
    this.finishFileDrag();
  }

  finishFileDrag() {
    this.pane.classList.remove("mmc-pw-file-drag");
  }

  importAttachmentEvent(event, files) {
    if (!files?.length) return;
    event.preventDefault();
    event.stopPropagation();
    this.addAttachments([...files]);
  }

  paintAttachments() {
    this.attachmentList.hidden = !this.attachments.length;
    if (this.attachmentList.hidden) { this.attachmentList.replaceChildren(); return; }
    const disabled = this.busy || this.session?.state === "working";
    this.attachmentList.replaceChildren(...this.attachments.map(row => {
      const remove = command(t("Remove attachment {name}", { name: row.name }), () => {
        const projectId = this.projectId, sessionId = this.sessionId;
        return removeReferenceFiles({
          projectId, files: row.path ? [row.path] : [], label: row.name,
          isCurrent: () => this.ownsProject(projectId) && sessionId === this.sessionId && !this.busy,
          keepPaths: () => referenceMediaPaths(this.attachments, ...this.attachmentSets.values(), this.session),
          detach: () => {
            if (!this.attachments.includes(row)) return false;
            this.attachments = this.attachments.filter(item => item !== row);
            this.stashComposer();
            this.paintComposer();
          },
        });
      }, { glyph: "close" });
      remove.disabled = disabled;
      return el("div", { class: "mmc-pw-attachment", title: row.name }, [
        icon(({ image: "image", video: "video", audio: "audio", document: "edit" })[row.kind] ?? "link", 13),
        el("span", { text: row.name }), remove,
      ]);
    }));
  }

  async prepareDocuments() {
    const files = this.attachments.filter(row => row.kind === "document");
    if (!files.length || !this.canAttach() || !this.hooks.prepareDocumentDraft) return;
    const owner = this.documentScope();
    const controller = this.documentPreparation = new AbortController();
    const { signal } = controller;
    const readDraft = async () => {
      const documents = [];
      for (const { id, name, file } of files) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
            : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
          const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
          if (signal.aborted) return;
          documents.push({ id, name, text });
        } catch {
          throw new Error(t("Could not read {name}. Use UTF-8 or UTF-16 text.", { name }));
        }
      }
      return this.hooks.prepareDocumentDraft(documents);
    };
    return this.perform(async () => {
      try {
        const cancelled = new Promise(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
        const result = await Promise.race([readDraft(), cancelled]);
        if (signal.aborted || this.disposed || owner !== this.documentScope()
            || this.hooks.getProject()?.id !== this.projectId) return;
        const draft = result?.draft ?? result;
        if (!draft?.id || ((draft.edits ?? []).length + (draft.actions ?? []).length === 0)) {
          throw new Error(draft?.warnings?.join("\n") || t("No card fields found in the selected documents."));
        }
        this.documentDrafts.set(owner, [draft, ...(this.documentDrafts.get(owner) ?? []).filter(row => row.id !== draft.id)]);
        this.draftState.set(draft.id, { open: true, omitted: new Set() });
        const consumed = new Set(files.map(row => row.id));
        this.attachments = this.attachments.filter(row => !consumed.has(row.id));
        this.stashComposer();
        this.paintTranscript();
        const draftNode = this.transcriptRows.get(`draft/${draft.id}`)?.node;
        if (draftNode) this.transcript.scrollTop += draftNode.getBoundingClientRect().top - this.transcript.getBoundingClientRect().top;
      } finally {
        if (this.documentPreparation === controller) this.documentPreparation = null;
      }
    }, { showActivity: true });
  }

  async uploadAttachments(id, sessionId) {
    const owned = () => !this.disposed && this.projectId === id && this.sessionId === sessionId
      && this.hooks.getProject()?.id === id;
    const uploaded = [];
    for (const row of this.attachments) {
      if (!owned()) throw new Error(t("The active project changed."));
      if (row.kind === "document") continue;
      if (row.path) { uploaded.push(row); continue; }
      const asset = await uploadProjectFile(id, row.file, { agentSession: sessionId });
      if (!owned()) throw new Error(t("The active project changed."));
      const stored = { id: row.id, name: asset.name, kind: asset.kind, path: asset.path };
      this.attachments = this.attachments.map(item => item.id === row.id ? stored : item);
      this.stashComposer();
      uploaded.push(stored);
    }
    return uploaded;
  }

  async perform(action, { showActivity = false } = {}) {
    if (this.busy || this.disposed) return;
    const scope = this.documentScope();
    this.busy = true;
    this.message = "";
    if (showActivity) {
      this.activityOwner = { projectId: this.projectId, sessionId: this.sessionId };
      this.paintTranscript();
    }
    this.paintComposer();
    try { await action(); }
    catch (error) {
      if (scope === this.documentScope()) this.message = localizeDiagnostic(String(error.message ?? error));
    }
    finally {
      this.busy = false;
      this.activityOwner = null;
      if (!this.disposed) {
        if (showActivity) this.paintTranscript();
        this.paintComposer();
      }
    }
  }

  async send() {
    if (!this.hasOpenRoom() || this.session?.state === "working") return;
    if (this.attachments.some(row => row.kind === "document")) return this.prepareDocuments();
    const text = this.input.value.trim();
    if (!text) return;
    const translation = this.translationDraft();
    if (translation && REVIEW_YES.test(text)) {
      return this.requestTranslation(translation.id, text, { clearComposer: true });
    }
    return this.submitReply(text);
  }

  canRetryReply() {
    return this.hasOpenRoom() && ["failed", "interrupted"].includes(this.session?.state)
      && Boolean(this.session.turn_id) && this.session.messages?.at(-1)?.role === "user";
  }

  async retryReply() {
    if (this.canRetryReply()) return this.submitReply(this.session.messages.at(-1).text, this.session.turn_id);
  }

  async submitReply(text, retryOf) {
    return this.perform(async () => {
      const id = this.projectId;
      const context = this.hooks.getContext({ library: /\bloras?\b|로라|ローラ|洛拉/i.test(text) });
      if (!context?.fields?.length) throw new Error(t("No editable fields in this scope."));
      const sessionId = this.sessionId;
      const attachments = retryOf ? this.session.attachments ?? [] : await this.uploadAttachments(id, sessionId);
      if (this.disposed || id !== this.projectId || sessionId !== this.sessionId) return;
      const request = { text, context: { ...context, attachments, review_locale: uiLocale(),
        ...(this.inspectProjectMedia ? { inspect_project_media: true } : {}) }, settings: agentRequest(),
        ...(retryOf ? { retry_of: retryOf } : {}) };
      const signature = JSON.stringify(request);
      const old = this.turn;
      const turnId = old?.sessionId === sessionId && old.signature === signature ? old.id : projectUuid();
      this.turn = { id: turnId, sessionId, signature };
      const result = await projectCall(id, `/sessions/${encodeURIComponent(sessionId)}/turn`, { ...request, turn_id: turnId });
      if (this.disposed || id !== this.projectId || sessionId !== this.sessionId) return;
      this.turn = null;
      this.inspectProjectMedia = false;
      if (!retryOf && this.input.value.trim() === text) this.input.value = "";
      this.stashComposer();
      this.session = result.session;
      this.sessionDraft = result.draft ?? null;
      if (result.draft) this.drafts = [...this.drafts.filter(row => row.id !== result.draft.id), result.draft];
      this.paintTranscript();
      void this.poll();
    }, { showActivity: true });
  }

  async cancel() {
    if (!this.hasOpenRoom()) return;
    const id = this.projectId;
    const sessionId = this.sessionId;
    return this.perform(async () => {
      const result = await projectCall(id, `/sessions/${encodeURIComponent(sessionId)}/cancel`, {});
      if (this.projectId !== id || this.sessionId !== sessionId || this.disposed) return;
      this.session = result.session;
      this.paintTranscript();
    });
  }

  async runRefine() {
    if (!this.hasOpenRoom()) return;
    const id = this.projectId;
    return this.perform(async () => {
      const result = await this.hooks.refine();
      if (id !== this.projectId || this.disposed) return;
      if (result?.draft) {
        this.drafts = [...this.drafts.filter(row => row.id !== result.draft.id), result.draft];
        this.paintTranscript();
      } else if (result?.saved) this.message = t("Saved");
    }, { showActivity: true });
  }
}
