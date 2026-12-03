import { removeReferenceFiles } from "./delete-choice.js";
import { api } from "../../../scripts/api.js";
import { el, icon, mountOverlay } from "./dom.js";
import { t, uiLocale } from "./i18n.js";
import { projectRequest } from "./project-editor.js";
import { localizeDiagnostic } from "./server-messages.js";

const PAGE_SIZE = 10;
const SECTION_TITLES = { agent: "Agent data", refine: "Refine data" };
const GROUPS = {
  sessions: { title: "Chat rooms", empty: "No saved chat rooms.", all: "Delete all chat rooms",
    effect: "Messages and pending drafts in these rooms will be deleted. Uploaded files can be reviewed separately." },
  attachments: { title: "Agent uploads", empty: "No saved Agent uploads.", all: "Delete all unused uploads",
    effect: "Only unused files uploaded through the Agent are eligible." },
  refine_drafts: { title: "Pending refine drafts", empty: "No pending refine drafts.", all: "Delete all pending drafts",
    effect: "Applied prompt edits are preserved." },
};
let dialogId = 0;

function numberText(value) {
  return new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 2 }).format(value);
}

function byteCount(row) {
  return Number.isSafeInteger(row.bytes) && row.bytes > 0 ? row.bytes : 0;
}

function bytesText(bytes, exact = false) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const size = `${numberText(value)} ${units[unit]}`;
  return exact && unit ? `${size} (${numberText(bytes)} B)` : size;
}

function inventoryText(rows, kind, exact = false) {
  const single = rows.length === 1;
  const label = kind === "sessions"
    ? (single ? "{count} room · {size}" : "{count} rooms · {size}")
    : (single ? "{count} item · {size}" : "{count} items · {size}");
  return t(label, {
    count: numberText(rows.length), size: bytesText(rows.reduce((sum, row) => sum + byteCount(row), 0), exact),
  });
}

function itemTitle(kind, row) {
  return row.title || row.name || t(kind === "sessions" ? "Untitled chat room" : "Untitled draft");
}

function dateText(value) {
  if (value == null || value === "") return "";
  const date = new Date(typeof value === "number" && value < 1e12 ? value * 1000 : value);
  return Number.isNaN(date.valueOf()) ? "" : date.toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" });
}

function button(label, click, extras = {}) {
  return el("button", { class: "mmc-pill", type: "button", text: t(label), onclick: click, ...extras });
}

function errorText(error) {
  return localizeDiagnostic(error?.message || String(error));
}

async function manage(project, intent) {
  const path = `/continuity/prompt-editor/${encodeURIComponent(project)}/management`;
  const response = await api.fetchApi(intent ? `${path}/delete` : path, intent ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(intent),
  } : { method: "GET" });
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(reply.error || reply.message || t("Request failed ({status})", { status: response.status }));
  if (!Object.keys(GROUPS).every(kind => Array.isArray(reply[kind]))) throw new Error(t("Could not read cleanup data."));
  return reply;
}

export class AgentSettingsData {
  constructor({ initialProjectId = "", settleProject } = {}) {
    this.projectId = initialProjectId;
    this.settleProject = settleProject;
    this.cards = {};
    this.groups = {};
    this.projects = null;
    this.inventory = null;
    this.closed = false;
  }

  render(scope) {
    this.cards[scope] ??= el("section", { class: "mmc-set-card mmc-agent-data", "data-agent-data": scope,
      "data-settings-section": SECTION_TITLES[scope] });
    if (this.locale !== uiLocale() || !this.cards[scope].firstChild) this.paint();
    if (!this.projects && !this.projectsLoading && !this.projectsError) void this.loadProjects();
    return this.cards[scope];
  }

  close() {
    this.closed = true;
    this.dismiss?.(false);
  }

  async loadProjects() {
    this.projectsLoading = true;
    this.projectsError = "";
    this.paint();
    try {
      const { projects } = await projectRequest();
      if (this.closed) return;
      this.projects = projects.filter(row => !row.missing && typeof row.id === "string" && row.id);
      if (!this.projects.some(row => row.id === this.projectId)) this.projectId = "";
      if (this.projectId) void this.loadInventory();
    } catch (error) {
      if (!this.closed) this.projectsError = errorText(error);
    } finally {
      this.projectsLoading = false;
      if (!this.closed) this.paint();
    }
  }

  select(projectId) {
    if (projectId === this.projectId) return;
    this.projectId = projectId;
    this.inventory = null;
    this.groups = {};
    this.result = null;
    void this.loadInventory();
  }

  async loadInventory() {
    const project = this.projectId;
    const load = (this.loadSequence ?? 0) + 1;
    this.loadSequence = load;
    this.inventoryLoading = Boolean(project);
    this.inventoryError = "";
    this.paint();
    if (!project) return;
    try {
      const inventory = await manage(project);
      if (!this.closed && this.loadSequence === load) this.inventory = inventory;
    } catch (error) {
      if (!this.closed && this.loadSequence === load) this.inventoryError = errorText(error);
    } finally {
      if (!this.closed && this.loadSequence === load) {
        this.inventoryLoading = false;
        this.paint();
      }
    }
  }

  paint() {
    this.locale = uiLocale();
    const project = this.projects?.find(row => row.id === this.projectId);
    const focusedCard = Object.values(this.cards)
      .find(card => document.activeElement === card.querySelector("select"));
    if (this.cards.agent) this.cards.agent.replaceChildren(
      this.heading(SECTION_TITLES.agent), this.projectControl(project),
      ...(this.inventory && project ? [this.group("sessions"), this.group("attachments")] : []),
    );
    if (this.cards.refine) this.cards.refine.replaceChildren(
      this.heading(SECTION_TITLES.refine), this.projectControl(project),
      ...(this.inventory && project ? [this.group("refine_drafts")] : []),
    );
    focusedCard?.querySelector("select").focus({ preventScroll: true });
  }

  heading(label) {
    return el("div", { class: "mmc-set-card-name" }, [el("span", { text: t(label) })]);
  }

  projectControl(project) {
    const duplicate = new Map();
    for (const row of this.projects ?? []) duplicate.set(row.title, (duplicate.get(row.title) ?? 0) + 1);
    const options = (this.projects ?? []).map(row => {
      const label = row.title || t("Untitled project");
      return el("option", { value: row.id, selected: row.id === this.projectId, title: row.folder,
        text: duplicate.get(row.title) > 1 ? `${label} · ${row.folder || row.id}` : label });
    });
    const select = el("select", {
      class: "mmc-project-field", disabled: !options.length,
      onchange: event => this.select(event.currentTarget.value),
    }, [el("option", { value: "", text: t(this.projectsLoading ? "Reading project data…" : options.length ? "Select a project" : "No saved projects.") }), ...options]);
    const problem = this.projectsError || this.inventoryError;
    const busy = this.projectsLoading || this.inventoryLoading;
    const status = problem || (busy ? t("Reading project data…") : "");
    return el("div", { class: "mmc-agent-data-project" }, [
      el("div", { class: "mmc-agent-data-project-row" }, [
        el("label", { class: "mmc-agent-data-project-name" }, [el("strong", { text: t("Saved project") }), select]),
        (project || problem) && button(problem ? "Retry" : "Refresh", () => {
          if (!this.projects) void this.loadProjects();
          else void this.loadInventory();
        }, { disabled: busy }),
      ]),
      project?.folder && el("small", { class: "mmc-agent-data-path", text: project.folder, title: project.folder }),
      el("div", { class: `mmc-agent-data-note${problem ? " is-error" : ""}`, role: "status", text: status }),
    ]);
  }

  group(kind) {
    const config = GROUPS[kind];
    const rows = this.inventory[kind];
    const editable = rows.filter(row => !row.protected);
    const editableIds = new Set(editable.map(row => row.id));
    const state = this.groups[kind] ??= { checked: new Set(), page: 0, open: kind !== "attachments" };
    for (const id of state.checked) if (!editableIds.has(id)) state.checked.delete(id);
    const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    state.page = Math.min(state.page, pageCount - 1);
    const visible = rows.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
    const inactive = this.inventoryLoading || Boolean(this.inventoryError);
    const selected = () => editable.filter(row => state.checked.has(row.id));
    const deleteSelected = button("Delete selected", event => this.confirm(kind, selected(), event.currentTarget), {
      class: "mmc-pill is-delete", disabled: true,
    });
    const deleteAll = button(config.all, event => this.confirm(kind, editable, event.currentTarget, true), {
      class: "mmc-pill is-delete", disabled: inactive || !editable.length,
    });
    const checked = el("span", { class: "mmc-agent-data-note", role: "status" });
    const sync = () => {
      const picked = selected();
      deleteSelected.disabled = inactive || !picked.length;
      checked.textContent = picked.length ? t("Selected · {summary}", { summary: inventoryText(picked, kind) }) : "";
    };
    sync();
    const paging = pageCount > 1 && el("div", { class: "mmc-agent-data-actions" }, [
      button("Previous", () => this.setPage(kind, state.page - 1, "prev"), { disabled: state.page === 0, "data-page": "prev" }),
      el("span", { class: "mmc-agent-data-note", text: `${numberText(state.page + 1)} / ${numberText(pageCount)}` }),
      button("Next", () => this.setPage(kind, state.page + 1, "next"), { disabled: state.page + 1 === pageCount, "data-page": "next" }),
    ]);
    const result = this.result?.kind === kind ? this.result : null;
    return el("details", {
      class: "mmc-agent-data-group", open: state.open, "data-cleanup-kind": kind,
      ontoggle: event => { if (event.currentTarget.isConnected) state.open = event.currentTarget.open; },
    }, [
      el("summary", {}, [
        el("strong", { text: t(config.title) }),
        el("span", { class: "mmc-agent-data-note", text: kind === "attachments" ? t("Unused · {summary}", {
          summary: inventoryText(editable, kind),
        }) : inventoryText(rows, kind) }),
      ]),
      kind === "attachments" && el("p", { class: "mmc-agent-data-note", text: t("Review uploaded files here. Files still in use are protected.") }),
      visible.length ? el("ul", { class: "mmc-agent-data-list" }, visible.map(row =>
        this.row(kind, row, state.checked, sync, inactive))) : el("p", { class: "mmc-agent-data-note", text: t(config.empty) }),
      paging,
      editable.length > 0 && el("div", { class: "mmc-agent-data-actions" }, [deleteSelected, deleteAll, checked]),
      result && el("div", { class: "mmc-agent-data-note", role: "status" }, [
        t(kind === "sessions"
          ? (result.removed === 1 ? "Deleted {count} room." : "Deleted {count} rooms.")
          : (result.removed === 1 ? "Deleted {count} item." : "Deleted {count} items."), { count: numberText(result.removed) }),
        result.skipped.length > 0 && el("p", { text: t(result.skipped.length === 1 ? "Kept {count} item · {reason}" : "Kept {count} items · {reason}", {
          count: numberText(result.skipped.length), reason: [...new Set(result.skipped.map(row => t(row.reason || "Item has changed or is no longer available")))].join(" · "),
        }) }),
      ]),
    ]);
  }

  setPage(kind, page, direction) {
    this.groups[kind].page = page;
    this.paint();
    const group = this.cards[kind === "refine_drafts" ? "refine" : "agent"].querySelector(`[data-cleanup-kind="${kind}"]`);
    (group.querySelector(`[data-page="${direction}"]:enabled`) ?? group.querySelector("summary")).focus({ preventScroll: true });
  }

  row(kind, row, checked, sync, inactive) {
    const title = itemTitle(kind, row);
    const size = bytesText(byteCount(row));
    const date = dateText(row.updated_at ?? row.created_at);
    const detail = row.protected ? t(row.reason || "File is in use") : kind === "attachments" ? row.path : date;
    const input = el("input", {
      type: "checkbox", checked: checked.has(row.id), disabled: inactive || row.protected,
      "aria-label": title,
      onchange: event => {
        if (event.currentTarget.checked) checked.add(row.id);
        else checked.delete(row.id);
        sync();
      },
    });
    const remove = el("button", {
      type: "button", class: "mmc-pill is-delete mmc-agent-data-delete", disabled: inactive,
      "aria-label": t("Delete {name}", { name: title }), title: t("Delete"),
      onclick: event => this.confirm(kind, [row], event.currentTarget),
    }, [icon("trash", 14)]);
    return el("li", { class: "mmc-agent-data-entry" }, [
      el("label", { class: "mmc-agent-data-item" }, [input, el("span", { class: "mmc-agent-data-label" }, [
        el("strong", { text: title, title }),
        detail && el("small", { class: "mmc-agent-data-note", text: detail, title: detail }),
      ])]),
      el("small", { class: "mmc-agent-data-size", text: size }),
      row.protected ? el("span", { class: "mmc-agent-data-protected", text: t("Protected") }) : remove,
    ]);
  }

  confirm(kind, rows, anchor, all = false) {
    const project = this.projects.find(row => row.id === this.projectId);
    if (this.dismiss || !project || !rows.length || this.inventoryLoading || this.inventoryError) return;
    const intent = { kind, ids: rows.map(row => row.id), ...(all && kind === "sessions" ? { all: true } : {}) };
    if (kind === "attachments") {
      const current = () => !this.closed && this.projectId === project.id;
      void removeReferenceFiles({
        projectId: project.id, files: intent.ids, label: t("Agent uploads"), isCurrent: current,
        persist: async () => { await this.settleProject?.(project.id); return true; },
        detach: async () => {
          const answer = await manage(project.id, { ...intent, mode: "node" });
          if (current()) {
            this.inventory = answer;
            this.result = { kind, removed: answer.removed.length, skipped: answer.skipped };
            this.groups[kind].open = true;
            this.paint();
          }
          if (answer.removed.length) document.dispatchEvent(new CustomEvent("continuity-agent-data-removed", {
            detail: { projectId: project.id, kind, ids: answer.removed },
          }));
          return answer.removed.length === intent.ids.length;
        },
      });
      return;
    }
    const id = `mmc-agent-data-confirm-${++dialogId}`;
    const status = el("p", { class: "mmc-agent-data-note", role: "status" });
    const cancel = button("Cancel", () => close());
    const remove = button("Delete", async () => {
      if (remove.disabled) return;
      remove.disabled = cancel.disabled = true;
      status.classList.remove("is-error");
      status.textContent = t("Deleting…");
      dialog.focus();
      try {
        const answer = await manage(project.id, intent);
        const removed = Array.isArray(answer.removed) ? answer.removed : [];
        if (removed.length) document.dispatchEvent(new CustomEvent("continuity-agent-data-removed", {
          detail: { projectId: project.id, kind, ids: removed },
        }));
        if (this.closed || this.projectId !== project.id) return;
        close(false);
        this.inventory = answer;
        this.result = { kind, removed: removed.length, skipped: Array.isArray(answer.skipped) ? answer.skipped : [] };
        this.groups[kind].open = true;
        this.paint();
        const card = this.cards[kind === "refine_drafts" ? "refine" : "agent"];
        card?.querySelector(`[data-cleanup-kind="${kind}"] summary`)?.focus({ preventScroll: true });
      } catch (error) {
        if (this.closed) return;
        status.classList.add("is-error");
        status.textContent = errorText(error);
        remove.disabled = cancel.disabled = false;
        cancel.focus();
      }
    }, { class: "mmc-pill is-delete mmc-agent-data-confirm-button" });
    const dialog = el("div", {
      class: "mmc-modal mmc-agent-data-confirm", role: "alertdialog", "aria-modal": true,
      "aria-labelledby": `${id}-title`, "aria-describedby": `${id}-info`, tabindex: -1,
      onkeydown: event => {
        if (event.key !== "Tab") return;
        event.preventDefault();
        if (!cancel.disabled) (document.activeElement === cancel ? remove : cancel).focus();
      },
    }, [
      el("div", { class: "mmc-modal-head" }, [el("strong", { id: `${id}-title`, text: t("Confirm deletion") })]),
      el("div", { class: "mmc-agent-data-confirm-body" }, [
        el("div", { class: "mmc-agent-data-confirm-info", id: `${id}-info` }, [
          el("strong", { text: project.title || t("Untitled project") }),
          project.folder && el("small", { class: "mmc-agent-data-path", text: project.folder }),
          el("p", { text: t(GROUPS[kind].title) }),
          el("strong", { text: inventoryText(rows, kind, true) }),
          rows.length === 1 && el("small", { class: "mmc-agent-data-note", text: itemTitle(kind, rows[0]) }),
          el("p", { class: "mmc-agent-data-note", text: t(GROUPS[kind].effect) }),
          el("p", { class: "mmc-agent-data-note", text: t("This deletion cannot be undone.") }),
        ]),
        status,
        el("div", { class: "mmc-agent-data-actions mmc-agent-data-confirm-actions" }, [cancel, remove]),
      ]),
    ]);
    const overlay = el("div", {
      class: "mmc-overlay mmc-agent-data-confirm-overlay",
      onpointerdown: event => { if (event.target === overlay && !remove.disabled) close(); },
    }, [dialog]);
    const unmount = mountOverlay(overlay, () => { if (!remove.disabled) close(); });
    const close = (restoreFocus = true) => {
      this.dismiss = null;
      unmount();
      if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    this.dismiss = close;
    cancel.focus();
  }
}
