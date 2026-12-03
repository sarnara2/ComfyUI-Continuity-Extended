import { removeReferenceFiles } from "./delete-choice.js";
import { referenceMediaPaths } from "./reference-files.js";
import { api } from "../../../scripts/api.js";
import { outputUrl, thumbUrl, upload, viewUrl } from "./api.js";
import { closeOwnedPopovers, copyText, dragsFiles, el, icon } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { openPicker } from "./picker.js";
import { openPicture } from "./picture.js";
import { importProjectFiles, uploadProjectFile } from "./project-editor.js";
import { projectOwner } from "./project-scope.js";
import { cancelPrompt, follow } from "./queue.js";
import { openReferencePreview, previewable } from "./reference-preview.js";
import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { copySheet, imageSheetState, preStageSheetModels, rememberSheetRun, sheetCastFile, sheetFile } from "./sheet-support.js";
import { imageSheetText as t, installImageSheetStyles } from "./sheet-image-style.js";
import { mountSheetOverlay, sheetChoice, sheetPreview } from "./sheet-image-choices.js";
import { openSheetLoras } from "./sheet-image-loras.js";
import { sheetResultPages } from "./sheet-result-pages.js";
import { imageResolutionLabel } from "./image-resolution-label.js";
import { sheetGrainAvailable, sheetGrainNeedsBackend, sheetGrainPreset, sheetImageSampling } from "./sheet-image-sampling.js";
import { drawSheetSeed, sheetSeedControls, sheetSeedForRender, sheetSeedSettings, sheetUsesRandomSeed } from "./sheet-image-seed.js";
import { sheetDuration, sheetResolution, SheetRunPreview } from "./sheet-image-preview.js";
import { openSheetExpressions, sheetExpressionButtonSummary } from "./sheet-image-expressions.js";
import { personalPromptField } from "./personal-prompt-field.js";

const IMAGE_API = "/continuity/sheet/image";
const LEGACY_API = "/continuity/sheet";
const ROLES = { sheet: "Clean character sheet", faces: "Face close-ups", composite: "Presentation sheet", view: "Individual view" };
const VIEW_LABELS = ["Front", "Three-quarter", "Side profile", "Back"];
const SLOT_LABELS = {
  front: "Front", "three-quarter-left": "Left three-quarter", "profile-left": "Left profile",
  "three-quarter-right": "Right three-quarter", "profile-right": "Right profile", back: "Back", portrait: "Face close-up",
};
const WIDE_DEFAULT = "wide-turnaround";
// The previews also work when the previous backend is still loaded.
const LAYOUTS = {
  "wide-turnaround": { label: "Wide turnaround", view_rows: [["front", "profile-right", "back"]],
    aspect_ratio: "16:9", portrait_weight: 1.3 },
  "wide-front-angles": { label: "Wide front angles", view_rows: [["front", "three-quarter-left", "profile-left"]],
    aspect_ratio: "3:2", portrait_weight: 2.5 },
  "closeup-turnaround": { label: "Close-up turnaround", view_rows: [["front", "three-quarter-left", "back"]],
    aspect_ratio: "2:1", closeups: true },
  "front-face-portrait": { label: "Portrait · frontal face close-up", view_rows: [["front"]],
    aspect_ratio: "2:3", closeups: true, single_portrait: true },
  turnaround: { label: "Classic four views", view_rows: [["front", "three-quarter-left", "profile-left", "back"]] },
  "both-sides": { label: "Both profiles", view_rows: [["front", "profile-left", "profile-right", "back"]] },
  "front-angles": { label: "Three front angles", view_rows: [["front", "three-quarter-left", "three-quarter-right"]] },
  "six-views": { label: "Six-view turnaround", view_rows: [
    ["front", "three-quarter-left", "profile-left"], ["back", "three-quarter-right", "profile-right"],
  ] },
};
const PANEL_RATIOS = { short: 1.7, regular: 2.2, tall: 2.5 };
const LAYOUT_DETAILS = {
  "wide-turnaround": "Large close-up, front, profile and back in a 16:9 sheet.",
  "wide-front-angles": "Large close-up, front, three-quarter and profile in a 3:2 sheet.",
  "closeup-turnaround": "Front, three-quarter and rear close-ups of the head and shoulders.",
  "front-face-portrait": "One front-facing face fills a vertical 2:3 frame.",
  turnaround: "Front, left three-quarter, left profile and back.",
  "both-sides": "Compare both sides, including details that may differ from left to right.",
  "front-angles": "Front and both three-quarter angles, for face and costume reference.",
  "six-views": "A two-row turnaround with the front, back and both sides.",
};
const CHANGE_ROLES = {
  outfit: { label: "Replace outfit", hint: "Use only the clothes in this image.", placeholder: "Describe the clothing to use",
    scopeLabel: "Outfit coverage", scopes: [["whole", "Entire outfit"], ["top", "Top only"], ["bottom", "Bottom only"]] },
  body: { label: "Change body shape", hint: "Use only the build and body proportions.", placeholder: "Describe the build and proportions" },
  pose: { label: "Change pose", hint: "Use only the stance and limb positions.", placeholder: "Describe the stance and limb positions" },
  prop: { label: "Props and weapons", hint: "Use only the object’s appearance and scale.", placeholder: "Describe the object and how to carry it",
    scopeLabel: "Prop placement", scopes: [["right-hand", "Right hand"], ["left-hand", "Left hand"],
      ["right-hip", "Right hip"], ["left-hip", "Left hip"], ["back", "On the back"]] },
  expression: { label: "Change expression",
    hint: "Use only the facial expression. This takes priority over the main sheet expression setting.",
    placeholder: "Example: brows slightly raised, lips relaxed" },
};
const pendingSubmissions = new WeakMap();

function effectiveLayoutSettings(settings) {
  return LAYOUTS[settings.layout]?.single_portrait
    ? { ...settings, faces: "none", save_views: false, include_photo: false } : settings;
}
let opened = null;

async function request(path, body) {
  const response = await api.fetchApi(path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer || answer.ok === false) {
    const error = Object.assign(new Error(answer?.error || t("Request failed ({status})", { status: response.status })),
      { status: response.status, code: answer?.code, detail: answer?.detail });
    throw error;
  }
  return answer;
}

const button = (label, onclick, { primary = false, disabled = false, className = "" } = {}) => el("button", {
  type: "button", class: "mmc-sheet-button" + (primary ? " primary" : "") + (className ? " " + className : ""),
  text: t(label), onclick, disabled,
});
const note = text => el("p", { class: "mmc-sheet-note", text: t(text) });
function field(label, control, wide = false) {
  const caption = t(label);
  control.setAttribute("aria-label", caption);
  if (control.libraryButton) return el("div", { class: "mmc-sheet-field" + (wide ? " wide" : "") }, [
    el("span", { class: "mmc-personal-prompt-field-label" }, [el("span", { text: caption }), control.libraryButton]), control,
  ]);
  return el("label", { class: "mmc-sheet-field" + (wide ? " wide" : "") }, [
    el("span", { text: caption }), control,
  ]);
}

function select(options, value, changed, disabled) {
  const control = el("select", { disabled, onchange: event => changed(event.target.value) },
    options.map(([id, title]) => el("option", { value: id, text: t(title) })));
  control.value = String(value ?? "");
  if (control.selectedIndex < 0) control.selectedIndex = 0;
  return control;
}

function input(value, changed, { rows = 0, type = "text", disabled = false, min, max, maxlength, placeholder,
                                 library = false } = {}) {
  if (library) return personalPromptField(value, changed, { rows, disabled, limit: maxlength, personalPromptMode: "image",
    placeholder: placeholder ? t(placeholder) : "" });
  const element = el(rows ? "textarea" : "input", {
    ...(rows ? { rows } : { type }), min, max, maxlength, disabled, placeholder: placeholder ? t(placeholder) : null,
    oninput: event => changed(event.target.value, event.target),
  });
  element.value = value ?? "";
  return element;
}

function toggle(label, value, changed, disabled) {
  return el("label", { class: "mmc-sheet-check" }, [
    el("input", { type: "checkbox", checked: value === true, disabled, onchange: event => changed(event.target.checked) }),
    el("span", { text: t(label) }),
  ]);
}

function fileKey(file) { return file.subfolder + "/" + file.filename; }
const resolutionLabel = file => `${t("Resolution")} ${sheetResolution(file) || t("Not recorded")}`;
function sheetResultStats(file, elapsedMs) {
  return el("div", { class: "mmc-sheet-result-stats" }, [
    el("span", { "data-sheet-metric": "resolution", text: resolutionLabel(file) }),
    el("span", { "data-sheet-metric": "duration", text: `${t("Total generation time")} ${sheetDuration(elapsedMs)}` }),
  ]);
}
const photoName = path => String(path ?? "").split(/[\\/]/).at(-1).replace(/ \[(input|temp|output)\]$/i, "");
const photoKey = (path, crop) => JSON.stringify([path, crop ?? null]);
const hasSheetChange = entry => Boolean((typeof entry?.path === "string" && entry.path)
  || (typeof entry?.prompt === "string" && entry.prompt.trim()));

export function openSheet({ node, peer = null, project = null, references = null, suggestedReference = null,
                            getPreStageModels = () => preStageSheetModels(node?.mmcBody?.state),
                            onCommit = null, trackSubmission = null } = {}) {
  if (!node) return;
  opened?.close();
  const owner = typeof project === "function" ? project() : project;
  const room = new SheetRoom(node, peer, owner ?? projectOwner(), references, suggestedReference, onCommit, trackSubmission, getPreStageModels);
  opened = room;
  room.mount();
  return room;
}

export function prepareSheetFrame(options) {
  const { node } = options;
  const saved = () => node.properties?.continuity_sheet;
  // Inspect a legacy or unopened sheet without migrating it when the user cancels.
  const read = () => imageSheetState({ continuity_sheet: saved() });
  const before = read();
  const inputKey = state => JSON.stringify([state.reference, state.crop, state.padding]);
  const original = inputKey(before);
  const ready = () => {
    const state = read();
    return Boolean(node.graph) && inputKey(state) === original && !state.active && !state.queued?.length
      && !pendingSubmissions.has(saved()) && !(opened?.node === node && opened.locked());
  };
  return {
    previous: before.reference || "", ready,
    apply(path) {
      if (!path || !ready()) return null;
      const room = openSheet(options);
      node.mmcBody.sheetRoom = room;
      if (!room.alive() || room.locked()) return null;
      room.tab = "photo";
      room.usePhoto(path);
      return room.body.querySelector(".mmc-sheet-photo-preview");
    },
  };
}

class SheetRoom {
  constructor(node, peer, owner, references, suggestedReference, onCommit, trackSubmission, getPreStageModels) {
    this.node = node;
    this.peer = peer;
    this.owner = owner;
    this.references = references;
    this.suggestedReference = suggestedReference;
    this.getPreStageModels = getPreStageModels;
    this.onCommit = onCommit;
    this.trackSubmission = trackSubmission;
    this.projectId = owner?.session?.current?.id ?? null;
    node.properties ??= {};
    this.state = imageSheetState(node.properties);
    if (!Number.isSafeInteger(this.state.next_random_seed) || this.state.next_random_seed < 0) {
      this.state.next_random_seed = drawSheetSeed();
    }
    this.closed = false;
    this.tab = this.state.active ? "settings" : this.state.last_run ? "results" : this.state.reference ? "settings" : "photo";
    this.resultVersion = 0;
    this.state.queued ??= [];
    this.deletingRuns = new Set();
    this.runResults = new Map();
    this.libraryRows = new Map();
    this.libraryPageSizes = new Map();
    this.libraryFilters = { query: "", from: "", until: "" };
    this.libraryCursor = null;
    this.libraryLoaded = false;
    this.resultName = null;
    this.files = [];
    this.smallWindows = new Set();
    this.life = new AbortController();
    this.runPreview = new SheetRunPreview({ isCurrent: () => this.alive(), openResults: () => {
      this.show("results");
      if (this.resultName) this.openResultDetail(this.resultName);
    },
      onStart: (startedAt, timing) => this.rememberPreviewStart(startedAt, timing) });
  }

  commit(group) {
    if (this.onCommit) this.onCommit(group);
    else if (this.node.mmcBody?.commitSheet) this.node.mmcBody.commitSheet(group);
    else this.node.graph?.setDirtyCanvas?.(true, true);
  }

  ownsState() {
    const graph = this.node.graph;
    if (!graph || this.node.properties?.continuity_sheet !== this.state || this.owner?.disposed) return false;
    if (this.projectId && this.owner?.session?.current?.id !== this.projectId) return false;
    if (typeof graph.getNodeById === "function") return graph.getNodeById(this.node.id) === this.node;
    return !Array.isArray(graph._nodes) || graph._nodes.includes(this.node);
  }

  alive() { return !this.closed && this.ownsState(); }
  locked() { return Boolean(this.state.active || this.state.queued.length || pendingSubmissions.has(this.state) || this.picking || this.finishing); }

  status(text, error = false, action = "Could not complete the sheet operation.") {
    if (!this.alive()) return;
    if (error) {
      const raw = text?.message ?? text;
      const translated = t(raw);
      renderDiagnostic(this.statusLine, text, { action, known: translated !== raw ? translated : undefined });
    } else this.statusLine.textContent = t(text);
    this.statusLine.classList.toggle("mmc-sheet-error", error);
  }

  mount() {
    installImageSheetStyles();
    this.tabs = el("nav", { class: "mmc-sheet-tabs", "aria-label": t("Sheet workspace") });
    this.body = el("div", { class: "mmc-sheet-body" });
    this.statusLine = el("div", { class: "mmc-sheet-status", role: "status", "aria-live": "polite" });
    this.cancelButton = button("Cancel sheet work", () => this.cancel());
    this.queueCount = el("span", { class: "mmc-sheet-queue-count", role: "status", "aria-live": "polite", hidden: true });
    this.generateButton = button("Generate sheet", () => this.generate(), { primary: true });
    this.overlay = el("div", { class: "mmc-overlay mmc-image-sheet-overlay" }, [
      el("section", { class: "mmc-sheet-room", role: "dialog", "aria-modal": true, "aria-label": t("Character sheets") }, [
        el("header", { class: "mmc-sheet-head" }, [
          el("div", { class: "mmc-sheet-title" }, [
            el("span", { class: "mmc-sheet-glyph", "aria-hidden": "true" }, [icon("gallery", 19)]),
            el("div", {}, [el("h2", { text: t("Character sheets") }), el("p", { text: "MiniMax H3 Image" })]),
          ]),
          el("button", { type: "button", class: "mmc-close", text: "✕", title: t("Close"),
            "aria-label": t("Close"), onclick: () => this.close() }),
        ]),
        this.tabs, this.body,
        el("footer", { class: "mmc-sheet-foot" }, [this.statusLine,
          el("div", { class: "mmc-sheet-buttons" }, [this.cancelButton, this.queueCount, this.generateButton])]),
      ]),
    ]);
    this.unmount = mountSheetOverlay(this.overlay, () => this.close());
    this.render();
    this.overlay.querySelector(".mmc-sheet-head .mmc-close")?.focus({ preventScroll: true });
    this.status("Loading image models…");
    this.load().catch(error => this.status(error, true));
  }

  close() {
    if (this.closed) return;
    this.disposeResultList?.();
    this.closed = true;
    closeOwnedPopovers(this.overlay);
    this.life.abort();
    this.runPreview.dispose();
    this.resultVersion++;
    this.following?.abandon();
    this.following = null;
    for (const close of [...this.smallWindows]) close();
    this.unmount?.();
    if (opened === this) opened = null;
  }

  async load() {
    const capability = request(IMAGE_API + "/capabilities").then(value => ({ value }), error => ({ error }));
    const previous = this.state.last_run;
    if (previous) this.loadResults(previous).catch(error => this.status(error, true));
    const { value, error } = await capability;
    if (!this.alive()) return;
    this.cap = value;
    if (value?.available) {
      const settings = this.state.settings ?? {};
      const isNew = !this.state.legacy && !this.state.last_run && !this.state.history?.length && !this.state.active;
      const defaults = isNew ? value.new_sheet_defaults ?? {
        megapixels: 16,
        ...(value.sampling?.row ? { sampling: { ...value.sampling.row, steps: 8, exact_image_sigmas: true } } : {}),
      } : {};
      const fallbackLayout = isNew && value.layouts?.[WIDE_DEFAULT] ? WIDE_DEFAULT : value.defaults?.layout ?? "turnaround";
      const layout = settings.layout ?? defaults.layout ?? fallbackLayout;
      const savedSeed = Object.hasOwn(settings, "seed") || Object.hasOwn(settings, "seed_mode")
        ? settings : this.state.legacy?.settings ?? {};
      this.state.settings = { ...value.defaults, ...defaults, ...settings, ...sheetSeedSettings(savedSeed), layout };
      if (defaults.sampling && settings.sampling) {
        this.state.settings.sampling = { ...defaults.sampling, ...settings.sampling };
      }
    }
    if (this.state.active && !this.state.active.prompt_id && !pendingSubmissions.has(this.state)) {
      this.state.active = null;
      this.commit();
    }
    this.render();
    if (this.state.active?.prompt_id || this.state.queued.length) {
      if (this.tab === "settings") this.revealRunPreview();
      this.advanceQueue();
    } else if (pendingSubmissions.has(this.state)) {
      this.status("Submitting sheet job…");
    } else if (error || !value?.available) {
      this.status(error?.status === 404 ? "The H3 Image sheet backend is unavailable in this ComfyUI session."
        : error || value?.reason || "H3 Image sheet generation is unavailable.", true);
    } else {
      this.status("");
    }
  }

  renderFooter() {
    this.generateButton.disabled = Boolean(this.picking || !this.cap?.available
      || !this.state.reference || this.unsupportedSettings());
    const pending = pendingSubmissions.get(this.state)?.count ?? 0;
    const waiting = Math.max(0, this.state.queued.length + pending - Number(!this.state.active));
    this.queueCount.hidden = !waiting;
    this.queueCount.textContent = waiting ? t(waiting === 1 ? "1 sheet waiting" : "{n} sheets waiting", { n: waiting }) : "";
    this.cancelButton.hidden = !this.state.active && !pending;
    this.cancelButton.disabled = !this.state.active?.prompt_id || Boolean(this.cancelling);
  }

  render() {
    if (!this.alive()) return;
    if (this.tab !== "results") this.disposeResultList?.();
    closeOwnedPopovers(this.overlay);
    this.tabs.replaceChildren(...[["photo", "Reference photo"], ["settings", "Sheet settings"], ["results", "Results"]]
      .map(([key, title]) => el("button", { type: "button", class: "mmc-sheet-tab", text: t(title),
        "aria-current": this.tab === key ? "page" : null, "data-sheet-tab": key, onclick: () => this.show(key) })),
      ...(this.tab === "settings" ? [button("What the model reads", event => this.openModelPrompt(event.currentTarget), {
        disabled: !this.cap?.available || Boolean(this.unsupportedSettings()), className: "mmc-sheet-prompt-button",
      })] : []));
    if (this.tab === "photo") this.renderPhoto();
    else if (this.tab === "settings") this.renderSettings();
    else this.renderResults();
    this.renderFooter();
  }

  show(tab) {
    const changed = this.tab !== tab;
    this.resultDetail = null;
    this.resultListReturn = null;
    this.tab = tab;
    this.body.scrollTop = 0;
    this.render();
    this.tabs.querySelector('[aria-current="page"]')?.focus();
    if (changed) revealContent(this.body);
  }

  usePhoto(path, crop = null) {
    if (!path || !this.alive()) return;
    this.state.reference = path;
    this.state.crop = crop;
    this.state.padding = 0;
    this.commit();
    this.render();
  }

  async choosePhoto() {
    if (this.locked()) return;
    this.picking = true;
    this.renderFooter();
    try {
      const selected = await openPicker({ selectionPurpose: "prestage-character-sheet-reference",
        kinds: ["image", "renders"], kind: "image", single: true, projectOwner: this.owner,
        signal: this.life.signal });
      if (!this.alive() || this.state.active) return;
      this.projectId ??= this.owner?.session?.current?.id ?? null;
      const photo = selected?.find(row => row.kind === "image");
      if (photo) this.usePhoto(photo.path, photo.crop ?? null);
    } catch (error) { this.status(error, true); }
    finally { this.picking = false; if (this.alive()) this.render(); }
  }

  async uploadPhoto(files) {
    if (this.locked() || !this.alive() || !files?.length) return;
    if (files.length !== 1) { this.status("Choose one reference photo.", true); return; }
    const file = files[0];
    if (file.type && !file.type.startsWith("image/")) { this.status("Choose an image file.", true); return; }
    this.picking = true;
    this.renderFooter();
    this.status("Uploading reference photo…");
    try {
      const project = await this.owner?.ensureProjectForMedia?.();
      if (!this.alive() || this.state.active) return;
      this.projectId ??= project ?? null;
      const row = project ? await uploadProjectFile(project, file) : await upload(file, "continuity/sheets/references");
      if (!this.alive() || this.state.active) return;
      if (row.kind && row.kind !== "image") throw new Error(t("Choose an image file."));
      this.usePhoto(row.path);
      this.status("");
    } catch (error) { this.status(error, true); }
    finally { this.picking = false; if (this.alive()) this.render(); }
  }

  availablePhotos() {
    const supplied = typeof this.references === "function" ? this.references() : this.references;
    if (Array.isArray(supplied)) return supplied.filter(row => row?.path);
    const stage = this.node.mmcBody?.state;
    const initial = this.suggestedReference?.() ?? stage?.init?.filename;
    const path = typeof initial === "string" ? initial : initial?.path;
    return [...(path ? [{ path, crop: initial?.crop ?? stage?.init?.crop, label: "PreStage initial image" }] : []),
      ...(stage?.refs ?? []).filter(row => row.kind === "image" && row.enabled !== false && row.filename)
        .map(row => ({ path: row.filename, crop: row.crop, label: row.handle || row.filename })),
      ...(this.peer?.()?.sheetReferences?.() ?? []).filter(row => row?.path)];
  }

  openPhotoCards(anchor, title, rows, onPick, { selected = null, confirm = false } = {}) {
    const narrow = matchMedia("(max-width: 580px), (max-height: 660px)").matches;
    const perPage = confirm ? (narrow ? 4 : 6) : Math.max(1, rows.length);
    const pages = Math.ceil(rows.length / perPage);
    let picked = rows.findIndex(row => row.key === selected);
    let page = Math.max(0, Math.floor(picked / perPage));
    let closed = false;
    let unmount;
    const grid = el("div", { class: "mmc-sheet-photo-library" });
    const footer = confirm ? el("div", { class: "mmc-sheet-photo-page" }) : null;
    const status = confirm ? el("div", { class: "mmc-sheet-error", role: "status" }) : null;
    const close = () => {
      if (closed) return;
      closed = true;
      this.smallWindows.delete(close);
      unmount?.();
      if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    };
    const apply = async () => {
      if (picked < 0 || closed || !this.alive()) return;
      if (!confirm) { close(); await onPick(rows[picked]); return; }
      attach.disabled = true;
      try { await onPick(rows[picked]); close(); }
      catch (error) {
        if (!closed) { status.textContent = localizeDiagnostic(t(error.message)); attach.disabled = false; }
      }
    };
    const attach = confirm ? button("Attach", apply, { primary: true }) : null;
    const render = () => {
      grid.replaceChildren(...rows.slice(page * perPage, (page + 1) * perPage).map((row, offset) => {
        const index = page * perPage + offset;
        const label = row.label || row.handle || row.path;
        return el("button", { class: "mmc-sheet-photo-thumb", type: "button",
          "aria-label": t(label), "aria-pressed": String(picked === index), onclick: () => {
            picked = index;
            if (confirm) { render(); grid.children[offset]?.focus(); }
            else void apply();
          },
        }, [
          el("span", { class: "mmc-sheet-photo-thumb-image" }, row.path
            ? [el("img", { src: viewUrl(row.path, { preview: true, crop: row.crop }), alt: "", loading: "lazy" })]
            : [icon("face", 26)]),
          el("span", { class: "mmc-sheet-photo-thumb-label", text: t(label), title: t(label) }),
        ]);
      }));
      if (!footer) return;
      const move = (delta) => { page += delta; render(); footer.querySelector("button:not(:disabled)")?.focus(); };
      attach.disabled = picked < 0;
      footer.replaceChildren(...(pages > 1 ? [
        button("Previous", () => move(-1), { disabled: page === 0 }),
        el("span", { text: (page + 1) + " / " + pages }),
        button("Next", () => move(1), { disabled: page + 1 >= pages }),
      ] : []), attach);
    };
    const overlay = el("div", { class: "mmc-overlay mmc-image-sheet-overlay", onpointerdown: event => {
      if (event.target === overlay) close();
    } }, [
      el("section", { class: "mmc-sheet-photo-menu" + (confirm ? "" : " is-scrollable"),
        role: "dialog", "aria-modal": true, "aria-label": t(title) }, [
        el("header", { class: "mmc-sheet-photo-menu-head" }, [
          el("h3", { text: t(title) }),
          el("button", { class: "mmc-close", type: "button", text: "✕", "aria-label": t("Close"), onclick: close }),
        ]),
        grid, status, footer,
      ]),
    ]);
    unmount = mountSheetOverlay(overlay, close);
    this.smallWindows.add(close);
    render();
    (grid.querySelector('[aria-pressed="true"]') ?? grid.querySelector("button"))?.focus();
  }

  async useAvailablePhoto(photo) {
    if (!photo || this.locked() || !this.alive()) return;
    this.picking = true;
    this.renderFooter();
    try {
      const id = await this.owner?.ensureProjectForMedia?.();
      if (!this.alive() || this.state.active) return;
      this.projectId ??= id ?? null;
      let path = photo.path;
      if (id && !(path.startsWith("project-ref:" + id + "/") || path.endsWith(" [temp]") || path.startsWith("atlas:"))) {
        const rows = await importProjectFiles(id, [path]);
        if (!this.alive() || this.state.active) return;
        path = rows?.[0]?.path;
      }
      this.usePhoto(path, photo.crop ?? null);
    } catch (error) { this.status(error, true); }
    finally { this.picking = false; if (this.alive()) this.render(); }
  }

  async framePhoto() {
    if (this.locked() || !this.state.reference) return;
    const path = this.state.reference;
    this.picking = true;
    this.renderFooter();
    try {
      const result = await openPicture({ path, kind: "image", crop: this.state.crop, aspect: null });
      if (!result || !this.alive() || this.state.reference !== path || this.state.active) return;
      this.state.crop = result.crop ?? null;
      this.commit();
    } catch (error) { this.status(error, true); }
    finally { this.picking = false; if (this.alive()) this.render(); }
  }

  renderPhoto() {
    const locked = this.locked();
    const photo = this.state.reference;
    const file = el("input", { type: "file", accept: "image/*", hidden: true,
      onchange: event => this.uploadPhoto(event.target.files) });
    const preview = el("div", {
      class: "mmc-sheet-photo-preview" + (photo ? " has-photo" : ""),
      ondragover: event => { if (dragsFiles(event)) { event.preventDefault(); preview.classList.toggle("dragging", !locked); } },
      ondragleave: event => {
        if (!(event.relatedTarget instanceof Node) || !preview.contains(event.relatedTarget)) preview.classList.remove("dragging");
      },
      ondrop: event => {
        if (!dragsFiles(event)) return;
        event.preventDefault();
        preview.classList.remove("dragging");
        this.uploadPhoto(event.dataTransfer.files);
      },
    }, photo ? [el("img", { src: viewUrl(photo, { crop: this.state.crop }), alt: t("Reference photo") })]
      : [icon("gallery", 32), el("strong", { text: t("Drop one reference photo") }), note("Choose a clear photo with one person.")]);
    const choices = [...new Map(this.availablePhotos().map(row => {
      const key = photoKey(row.path, row.crop);
      return [key, { ...row, key }];
    })).values()];
    const actions = el("div", { class: "mmc-sheet-buttons" }, [
      button("Choose photo", () => this.choosePhoto(), { disabled: locked }),
      button("Upload photo", () => file.click(), { disabled: locked }),
      ...(photo ? [button("Crop or rotate", () => this.framePhoto(), { disabled: locked }),
        button("Remove photo", () => removeReferenceFiles({
          label: t("Reference photo"), files: [photo], projectId: this.projectId,
          isCurrent: () => this.alive() && !this.locked(),
          keepPaths: () => referenceMediaPaths(this.state),
          detach: () => {
            if (this.state.reference !== photo) return false;
            this.state.reference = ""; this.state.crop = null; this.state.padding = 0; this.commit(); this.render();
          },
        }), { disabled: locked })] : []),
    ]);
    const padding = field("Photo padding (px)", input(this.state.padding, (value, group) => {
      this.state.padding = Math.max(0, Math.min(512, Math.round(Number(value) || 0))); this.commit(group);
    }, { type: "number", min: 0, max: 512, disabled: !photo || locked }));
    this.body.replaceChildren(el("div", { class: "mmc-sheet-photo" }, [preview,
      el("div", { class: "mmc-sheet-photo-options" }, [
        el("h3", { text: t("Reference photo") }), note("Keep the original image as the identity reference for every view."),
        actions, file,
        ...(choices.length ? [button("From PreStage or cast", event => this.openPhotoCards(event.currentTarget,
          "Registered photos", choices, photo => this.useAvailablePhoto(photo), { selected: photoKey(photo, this.state.crop) }),
        { disabled: locked, className: "mmc-sheet-photo-open" })] : []),
        padding,
        button("Next: sheet settings", () => this.show("settings"), { primary: true, disabled: !photo }),
      ]),
    ]));
  }

  change(key, value, rerender = false, group) {
    if (!this.alive() || this.locked()) return;
    this.state.settings[key] = value;
    this.commit(group);
    if (rerender) {
      const scroll = this.body.scrollTop;
      this.render();
      this.body.scrollTop = scroll;
    }
  }

  supportsAppearanceChanges() {
    return Object.hasOwn(this.cap?.defaults ?? {}, "changes");
  }

  supportsChangeReferences() {
    return Object.hasOwn(this.cap?.defaults ?? {}, "change_refs");
  }

  supportsMainExpression() {
    return Object.hasOwn(this.cap?.defaults ?? {}, "sheet_expression");
  }

  supportsExpressionPhotos() {
    return Object.hasOwn(this.cap?.defaults ?? {}, "expression_refs");
  }

  changeReferenceCount() {
    return Object.keys(CHANGE_ROLES).filter(role => hasSheetChange(this.state.settings.change_refs?.[role])).length;
  }

  changeReferenceButtonLabel() {
    const count = this.changeReferenceCount();
    return count ? t("Change references · {n}", { n: count }) : t("Change references");
  }

  unsupportedSettings() {
    const settings = effectiveLayoutSettings(this.state.settings);
    const layout = settings.layout ?? "turnaround";
    if (layout !== "turnaround" && !this.cap?.layouts?.[layout]) {
      return "This preset becomes available after ComfyUI loads the updated sheet backend.";
    }
    const hasTriggers = settings.loras?.some(row => row?.name && row.enabled !== false && Number(row.strength ?? 1) !== 0 && row.triggers?.length);
    if (hasSheetChange(settings.change_refs?.expression) && !this.cap?.change_reference_roles?.includes("expression")) {
      return "Expression changes become available after ComfyUI loads the updated sheet backend.";
    }
    const expressionPhotos = settings.expression_refs;
    const hasExpressionPhotos = expressionPhotos?.main?.path || (settings.faces === "expressions"
      && Array.isArray(expressionPhotos?.faces) && expressionPhotos.faces.some(photo => photo?.path));
    if ((!this.supportsAppearanceChanges() && (settings.changes?.trim() || hasTriggers))
        || (!this.supportsChangeReferences() && this.changeReferenceCount())
        || (!this.supportsMainExpression() && typeof settings.sheet_expression === "string" && settings.sheet_expression.trim())
        || (!this.supportsExpressionPhotos() && hasExpressionPhotos)
        || (settings.grain && settings.grain !== "off" && sheetGrainNeedsBackend(settings, this.cap?.sampling))
        || (!this.cap?.sampling && settings.speed !== "fast" && settings.sampling)) {
      return "These settings need the updated sheet backend.";
    }
    return null;
  }

  renderSettings() {
    const settings = this.state.settings;
    const locked = this.locked();
    const makeChoice = (name, key, value, options, onPick, disabled = false, choiceNote = null) => {
      const trigger = sheetChoice({ label: name, value, options, onPick, disabled: disabled || locked, note: choiceNote,
        scrollable: key === "layout",
        onOpen: close => this.smallWindows.add(close), onClose: close => this.smallWindows.delete(close) });
      trigger.dataset.sheetSetting = key;
      return field(name, trigger);
    };
    const choice = (name, key, options, fallback, disabled = false) => makeChoice(name, key,
      settings[key] ?? fallback, options, value => this.change(key, value, true), disabled);
    const text = (name, key, rows, placeholder, options = {}) => field(name,
      input(settings[key], (value, group) => this.change(key, value, false, group), { rows, disabled: locked, placeholder,
        library: rows > 0, maxlength: key === "background" ? 800 : 1200, ...options }), true);
    const fast = settings.speed === "fast";
    const sampling = this.cap?.sampling;
    const grainAvailable = sheetGrainAvailable(settings, sampling);
    const grainPreset = grainAvailable ? null : sheetGrainPreset(settings, sampling);
    const grainHint = grainPreset ? t("Selecting a cleanup level applies {n} steps, Euler, and CFG 1. Your sigma setting is kept.", {
      n: grainPreset.steps,
    }) : null;
    const grainNeedsBackend = sheetGrainNeedsBackend(settings, sampling);
    const changeGrain = value => {
      if (!this.alive() || this.locked()) return;
      if (value !== "off" && grainPreset) settings.sampling = grainPreset;
      this.change("grain", value, true);
    };
    const grainField = makeChoice("Grain cleanup", "grain", grainAvailable ? settings.grain ?? "off" : "off",
      ["Off", "Light", "Medium", "Strong"].map((label, level) => ({
        id: label.toLowerCase(), label, visual: { kind: "grain", level },
        detail: ["Keep the original texture.", "Soften light speckling.", "Reduce visible grain.", "Apply the strongest cleanup."][level],
      })), changeGrain, !grainAvailable && !grainPreset, grainHint);
    if (!fast) grainField.append(el("small", { class: "mmc-sheet-note", "data-sheet-grain-recommendation": "",
      text: t("Original recommendation · 6 steps · Euler · CFG 1"),
      title: t("The original workflow uses official image sigmas."),
    }));
    const section = (title, rows, extra = "") => el("section", { class: "mmc-sheet-settings-card " + extra }, [
      el("h3", { text: t(title) }), el("div", { class: "mmc-sheet-fields" }, rows),
    ]);
    const layouts = { ...LAYOUTS, ...this.cap?.layouts };
    const chosenLayout = layouts[settings.layout] ?? LAYOUTS.turnaround;
    const wide = Boolean(chosenLayout.portrait_weight);
    const closeups = Boolean(chosenLayout.closeups);
    const singlePortrait = Boolean(chosenLayout.single_portrait);
    const effective = effectiveLayoutSettings(settings);
    const framed = !closeups && (wide || settings.framing === "full");
    const portraitSide = settings.portrait_side ?? "left";
    const rowsFor = layout => layout.view_rows.map(row => row.map(slot => this.cap?.view_labels?.[slot] ?? SLOT_LABELS[slot]));
    const layoutVisual = (layout, side = portraitSide) => ({ kind: "layout", viewRows: rowsFor(layout),
      columns: layout.view_rows[0].length, closeups: layout.closeups, singlePortrait: layout.single_portrait,
      aspectRatio: layout.aspect_ratio, ...(layout.portrait_weight ? {
        portraitWeight: layout.portrait_weight, portraitSide: side,
      } : {}),
    });
    const directions = Object.entries(layouts).map(([id, layout]) => ({
      id, label: layout.label, detail: LAYOUT_DETAILS[id], visual: layoutVisual(layout),
    }));
    const portraitOptions = ["left", "right"].map(id => ({
      id, label: id === "left" ? "Close-up on the left" : "Close-up on the right", visual: layoutVisual(chosenLayout, id),
    }));
    const individualCount = chosenLayout.view_rows.flat().length + Number(wide);
    const framingOptions = [
      { id: "source", label: "Follow reference photo", detail: "Keep the visible range of the reference photo.", visual: { kind: "framing", mode: "source" } },
      { id: "full", label: "Head to toe", detail: "Include the feet. Missing details are inferred.", visual: { kind: "framing", mode: "full" } },
    ];
    const proportionOptions = Object.entries(PANEL_RATIOS).map(([id, ratio]) => ({
      id, label: { short: "Wider panel", regular: "Standard panel", tall: "Narrower panel" }[id],
      detail: t("Panel width to height · 1:{ratio}", { ratio }), visual: { kind: "proportion", ratio },
    }));
    const resolutionOptions = [4, 8, 16].map(id => {
      const size = this.cap?.render_sizes?.[settings.layout ?? "turnaround"]?.[settings.body ?? "regular"]?.[id];
      const label = id + " MP";
      const metric = size ? imageResolutionLabel(...size) : "";
      return { id, label, metric: metric.endsWith(" · " + label) ? size.join(" × ") : metric,
        detail: { 4: "Quick layout check", 8: "More detail", 16: "Highest sheet resolution" }[id],
        visual: { kind: "resolution", pixels: id } };
    });
    const faceOptions = [
      { id: "none", label: "No face row", detail: "Save the direction sheet by itself." },
      { id: "angles", label: "Four face angles", detail: "Front, three-quarter, side and back of the head." },
      { id: "expressions", label: "Four expressions", detail: "All four faces look forward with different expressions." },
    ].map(option => ({ ...option, visual: { kind: "faces", mode: option.id } }));
    const outputChoice = (name, key, options) => makeChoice(name, key, settings[key] === true ? "yes" : "no",
      options, value => this.change(key, value === "yes", true));
    const loraRows = [this.loraSettings(locked)];
    if (fast) {
      const label = "pDMD LoRA";
      const files = (this.cap?.models?.fast_lora ?? []).map(row => ({
        id: typeof row === "string" ? row : row.value ?? row.name,
        label: typeof row === "string" ? row : row.label ?? row.name ?? row.value,
        detail: "Required for Fast pDMD mode.", visual: { kind: "model", label },
      }));
      loraRows.push(makeChoice(label, "fast_lora", this.modelsForRun().fast_lora, files, value => {
        if (!this.alive() || this.locked()) return;
        this.state.models ??= {};
        this.state.models.fast_lora = value; this.commit(); this.renderSettings();
      }, !files.length));
    }
    const unavailable = this.unsupportedSettings();
    const changesAvailable = this.supportsAppearanceChanges();
    const refsAvailable = this.supportsChangeReferences();
    const appearanceField = text("Changes from reference", "changes", 3, "For example, a black swimsuit and slightly broader shoulders",
      { maxlength: 2000, disabled: locked || !changesAvailable });
    appearanceField.append(el("small", { class: "mmc-sheet-note", text: t(changesAvailable
      ? refsAvailable ? "Keep photo appearance where no change is specified."
        : "Shown across all views. Leave blank to keep the reference appearance."
      : "These settings need the updated sheet backend.") }));
    const changeRefs = el("button", { type: "button", class: "mmc-sheet-button mmc-sheet-change-button",
      "data-sheet-change-refs": true, "aria-haspopup": "dialog", disabled: locked || !refsAvailable,
      title: t(refsAvailable ? "Change references" : "These settings need the updated sheet backend."),
      "aria-disabled": String(locked || !refsAvailable), onclick: event => this.openChangeReferences(event.currentTarget),
    }, [icon("image", 15), el("span", { text: this.changeReferenceButtonLabel() })]);
    const expression = sheetExpressionButtonSummary(effective, this.cap?.defaults?.expressions);
    const expressionButton = el("button", { type: "button", "data-sheet-expressions": true, "aria-haspopup": "dialog",
      class: "mmc-sheet-button mmc-sheet-expression-button" + (expression.active ? " is-configured" : ""),
      title: expression.detail, disabled: locked || !this.cap?.available || (singlePortrait && !this.supportsMainExpression()),
      onclick: event => this.openExpressions(event.currentTarget),
    }, [icon("face", 15), el("span", { text: expression.label })]);
    const preview = el("section", { class: "mmc-sheet-settings-card mmc-sheet-settings-preview" }, [
      el("div", { class: "mmc-sheet-preview-head" }, [el("h3", { text: t("Sheet preview") }),
        chosenLayout.aspect_ratio ? el("span", { class: "mmc-sheet-preview-aspect", text: chosenLayout.aspect_ratio }) : null]),
      sheetPreview({ ...layoutVisual(chosenLayout),
        faces: effective.faces ?? "none", ratio: closeups ? null : PANEL_RATIOS[settings.body] ?? 2.2,
        photo: effective.include_photo && this.state.reference ? viewUrl(this.state.reference, { preview: true, crop: this.state.crop }) : null }),
      note("Layout example"), ...(unavailable ? [note(unavailable)] : []),
    ]);
    const seed = sheetSeedControls({ settings, randomSeed: this.state.active?.seed ?? this.state.next_random_seed,
      disabled: locked, onChange: (patch, group) => {
        if (!this.alive() || this.locked()) return false;
        Object.assign(settings, patch); this.commit(group);
      } });
    const direction = choice("Direction preset", "layout", directions, "turnaround");
    if (!wide) direction.classList.add("wide");
    const layoutSection = section("Sheet layout", [
      text("Title", "title", 0, "Character sheet"),
      direction,
      ...(wide ? [choice("Close-up position", "portrait_side", portraitOptions, "left")]
        : closeups ? [] : [choice("Framing", "framing", framingOptions, "source"), choice("Panel proportions", "body", proportionOptions, "regular")]),
      el("div", { class: "wide mmc-sheet-resolution-row" }, [
        choice("Sheet resolution", "megapixels", resolutionOptions, 16),
        el("div", { class: "mmc-sheet-field mmc-sheet-change-entry" }, [changeRefs]),
      ]),
      appearanceField,
      el("div", { class: "wide mmc-sheet-context-fields" }, [
        text("Background", "background", 2, "Plain white by default"),
        text("Details outside the photo", "details", 2, "For example, blue jeans and white sneakers"),
      ]),
      ...(framed ? [el("div", { class: "wide" }, [wide ? note("Full body in all three views") : null,
        note("With head-to-toe framing, unseen clothing and shoes are inferred.")])] : []),
    ]);
    const faceSection = section("Face", [
      el("div", { class: "wide mmc-sheet-resolution-row" }, [
        singlePortrait ? null : choice("Face row type", "faces", faceOptions, "none"),
        el("div", { class: "mmc-sheet-field mmc-sheet-expression-entry" }, [expressionButton]),
      ]),
    ]);
    const outputSection = section("Output files", [
      el("div", { class: "wide mmc-sheet-output-summary" }, [el("span", { text: t("Main sheet is always saved as PNG.") })]),
      singlePortrait ? null : outputChoice("Individual PNGs", "save_views", [
        { id: "no", label: "No extra panel files", visual: { kind: "output", mode: "sheet" } },
        { id: "yes", label: "Save panels separately", detail: wide ? "Save the close-up and each full-body view as separate PNGs."
          : "Save one PNG per direction when the boundaries are clear.", visual: { kind: "output", mode: "views", count: individualCount } },
      ]),
      singlePortrait ? null : outputChoice("Comparison with original", "include_photo", [
        { id: "no", label: "Without source photo", visual: { kind: "output", mode: "sheet" } },
        { id: "yes", label: "With source photo", detail: "Place the original photo on the left of a separate comparison PNG.",
          visual: { kind: "output", mode: "source" } },
      ]),
    ]);
    const samplingSection = section("Sampling", [
      choice("Generation mode", "speed", [
        { id: "standard", label: sampling ? "Standard" : "Standard · 6 steps", detail: "The regular H3 Image schedule.", visual: { kind: "speed", steps: 6 } },
        { id: "fast", label: "Fast pDMD · 2 steps", detail: "Uses compatible weights and the pDMD LoRA.", visual: { kind: "speed", steps: 2 } },
      ], "standard"),
      grainField,
      ...(!fast && sampling ? [el("div", { class: "mmc-sheet-field wide" }, [sheetImageSampling({
        settings, capability: sampling, disabled: locked, onChange: value => this.change("sampling", value, true),
      })])] : []),
      ...(!fast && !grainAvailable ? [el("div", { class: "wide" }, [
        ...(settings.grain && settings.grain !== "off" ? [note("Grain cleanup is paused with these sampling settings.")] : []),
        note(grainNeedsBackend ? "8-step LCM grain cleanup needs the updated sheet backend."
          : grainHint || "Grain cleanup requires 6 steps, Euler, CFG 1 and official sigmas."),
      ])] : []),
      seed,
      ...(fast ? [el("div", { class: "wide" }, [note("Fast mode needs compatible H3 Image weights and the pDMD LoRA. Grain cleanup applies in Standard mode.")])] : []),
    ]);
    this.body.replaceChildren(el("div", { class: "mmc-sheet-settings-grid" }, [
      el("div", { class: "mmc-sheet-settings-column" }, [layoutSection, faceSection]),
      el("div", { class: "mmc-sheet-settings-column" }, [
        samplingSection, section("Sheet LoRAs", loraRows), outputSection,
      ]),
      el("div", { class: "mmc-sheet-settings-column mmc-sheet-preview-rail" }, [this.runPreview.root, preview]),
    ]));
  }

  revealRunPreview() {
    const body = this.body.getBoundingClientRect();
    const panel = this.runPreview.root.getBoundingClientRect();
    if (panel.top < body.top) this.body.scrollTop += panel.top - body.top;
    else if (panel.bottom > body.bottom) {
      this.body.scrollTop += Math.min(panel.bottom - body.bottom, panel.top - body.top);
    }
  }

  loraSettings(locked) {
    const rows = () => this.state.settings.loras ?? [];
    const count = () => rows().filter(row => row?.name && row.enabled !== false && Number(row.strength ?? 1) !== 0).length;
    const applied = value => t("{n} applied", { n: value });
    const status = el("span", { class: "mmc-sheet-note", text: applied(count()) });
    const manage = button("Manage LoRAs", async event => {
      if (!this.alive() || this.locked()) return;
      try {
        await openSheetLoras({ rows: rows(), signal: this.life.signal, anchor: event.currentTarget, onChange: value => {
          if (!this.alive() || this.locked()) return;
          this.change("loras", value);
          status.textContent = applied(count());
          this.renderFooter();
          const promptButton = this.tabs.querySelector(".mmc-sheet-prompt-button");
          if (promptButton) promptButton.disabled = Boolean(this.unsupportedSettings());
        } });
      } catch (error) { if (this.alive()) this.status(error, true); }
    }, { disabled: locked || !this.cap?.available });
    return el("div", { class: "wide mmc-sheet-buttons" }, [manage, status]);
  }

  modelsForRun() {
    const files = { ...this.cap?.model_defaults, ...this.getPreStageModels() };
    if (this.state.settings.speed === "fast") {
      files.fast_lora = this.state.models?.fast_lora || files.fast_lora;
    } else delete files.fast_lora;
    return files;
  }

  payload() {
    return { reference: this.state.reference, crop: this.state.crop ?? null, padding: this.state.padding ?? 0,
      settings: { layout: "turnaround", ...copySheet(effectiveLayoutSettings(this.state.settings)), seed: sheetSeedForRender(this.state.settings, this.state.next_random_seed) },
      models: this.modelsForRun(), model_source: "prestage", client_id: api.clientId };
  }

  openExpressions(anchor) {
    const current = () => this.alive() && !this.locked();
    if (!current() || !this.cap?.available) return;
    const useProject = async work => {
      const id = await this.owner?.ensureProjectForMedia?.();
      if (!current()) return null;
      if (!id || this.owner?.session?.current?.id !== id) throw new Error(t("Open a project to add a photo."));
      this.projectId ??= id;
      const row = await work(id);
      if (!current() || this.owner?.session?.current?.id !== id || !row) return null;
      if (row.kind && row.kind !== "image") throw new Error(t("Choose an image file."));
      return row;
    };
    openSheetExpressions(anchor, { settings: effectiveLayoutSettings(this.state.settings), mainAvailable: this.supportsMainExpression(),
      rowAvailable: !LAYOUTS[this.state.settings.layout]?.single_portrait,
      photoAvailable: this.supportsExpressionPhotos(), current,
      choosePhoto: signal => useProject(async () => {
        if (signal.aborted) return null;
        const rows = await openPicker({ selectionPurpose: "prestage-sheet-expression-photo", kinds: ["image", "renders"],
          kind: "image", only: "image", single: true, projectOwner: this.owner, signal });
        return rows?.find(row => row.kind === "image");
      }),
      uploadPhoto: file => useProject(id => uploadProjectFile(id, file)),
      mediaError: message => localizeDiagnostic(t(message)),
      onOpen: close => this.smallWindows.add(close), onClose: close => this.smallWindows.delete(close),
      apply: (changes, { keepOpen = false } = {}) => {
        if (!current()) return;
        Object.assign(this.state.settings, changes);
        this.commit();
        if (keepOpen) {
          const trigger = this.body.querySelector("[data-sheet-expressions]");
          if (!trigger) return;
          const summary = sheetExpressionButtonSummary(this.state.settings, this.cap?.defaults?.expressions);
          trigger.title = summary.detail;
          trigger.classList.toggle("is-configured", summary.active);
          trigger.lastElementChild.textContent = summary.label;
          return trigger;
        }
        const scroll = this.body.scrollTop;
        this.render();
        this.body.scrollTop = scroll;
        this.body.querySelector("[data-sheet-expressions]")?.focus({ preventScroll: true });
      } });
  }

  openChangeReferences(anchor) {
    if (!this.alive() || this.locked() || !this.supportsChangeReferences()) return;
    const roles = Object.keys(CHANGE_ROLES).filter(key => key !== "expression"
      || this.cap?.change_reference_roles?.includes(key));
    const current = role => this.state.settings.change_refs?.[role] ?? {};
    let role = roles.find(key => hasSheetChange(current(key))) ?? roles[0];
    let closed = false, unmount, closePhotoPreview;
    const lifetime = new AbortController();
    const tabs = el("div", { class: "mmc-sheet-change-tabs", role: "group", "aria-label": t("Change references") });
    const content = el("div", { class: "mmc-sheet-change-content" });
    const status = el("p", { class: "mmc-sheet-change-status", role: "status" });
    const close = () => {
      if (closed) return;
      closed = true;
      closePhotoPreview?.();
      lifetime.abort();
      this.smallWindows.delete(close);
      unmount?.();
      if (anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    const changeReference = (patch, group) => {
      if (closed || !this.alive() || this.locked()) return;
      const refs = { ...this.state.settings.change_refs };
      const next = { ...current(role), ...patch };
      if (hasSheetChange(next)) refs[role] = next;
      else if (next.scope) refs[role] = { scope: next.scope };
      else delete refs[role];
      this.change("change_refs", refs, false, group);
      const countLabel = anchor.querySelector("span");
      if (countLabel) countLabel.textContent = this.changeReferenceButtonLabel();
      tabs.querySelector(`[data-sheet-change-role="${role}"]`)?.classList.toggle("has-change", hasSheetChange(next));
    };
    const choose = async work => {
      if (closed || !this.alive() || this.locked()) return;
      this.picking = true;
      this.renderFooter();
      render();
      status.textContent = "";
      try {
        const project = await this.owner?.ensureProjectForMedia?.();
        if (closed || !this.alive()) return;
        if (!project || this.owner?.session?.current?.id !== project) throw new Error(t("Open a project to add a photo."));
        this.projectId ??= project;
        const photo = await work(project);
        this.picking = false;
        if (closed || !this.alive() || this.state.active || !photo?.path
            || this.owner?.session?.current?.id !== project) return;
        changeReference({ path: photo.path, crop: photo.crop ?? null });
      } catch (error) {
        if (!closed && this.alive()) status.textContent = localizeDiagnostic(t(error.message));
      } finally {
        this.picking = false;
        if (this.alive()) {
          this.renderFooter();
          if (!closed) { render(); tabs.querySelector('[aria-pressed="true"]')?.focus(); }
        }
      }
    };
    const editPhoto = entry => choose(async project => {
      const edit = await openPicture({ path: entry.path, kind: "image", crop: entry.crop, aspect: null,
        paint: t, signal: lifetime.signal });
      if (!edit || lifetime.signal.aborted || !this.alive()) return null;
      if (!edit.paint) return { path: entry.path, crop: edit.crop };
      const stem = photoName(entry.path).replace(/\.[^./]+$/, "");
      const file = new File([edit.paint], stem + "-edited.png", { type: "image/png" });
      const row = await uploadProjectFile(project, file);
      return { path: row.path, crop: edit.crop };
    });
    const browse = () => choose(async () => {
      const selected = await openPicker({ selectionPurpose: "prestage-character-sheet-change-reference",
        kinds: ["image", "renders"], kind: "image", only: "image", single: true,
        projectOwner: this.owner, signal: lifetime.signal });
      return selected?.find(row => row.kind === "image");
    });
    const uploadOne = files => {
      if (!files?.length || closed || !this.alive() || this.locked()) return;
      const file = files[0];
      if (files.length !== 1 || (file.type && !file.type.startsWith("image/"))) {
        status.textContent = t(files.length !== 1 ? "Choose one reference photo." : "Choose an image file.");
        return;
      }
      void choose(async project => {
        const photo = await uploadProjectFile(project, file);
        if (photo.kind && photo.kind !== "image") throw new Error(t("Choose an image file."));
        return photo;
      });
    };
    const render = () => {
      const entry = current(role), config = CHANGE_ROLES[role], locked = this.locked();
      tabs.replaceChildren(...roles.map(key => el("button", {
        class: "mmc-sheet-button" + (hasSheetChange(current(key)) ? " has-change" : ""), type: "button",
        "aria-pressed": key === role, "data-sheet-change-role": key, disabled: locked, text: t(CHANGE_ROLES[key].label),
        onclick: () => {
          const changed = role !== key;
          role = key;
          status.textContent = "";
          render();
          tabs.querySelector('[aria-pressed="true"]')?.focus();
          if (changed) revealContent(content);
        },
      })));
      const file = el("input", { type: "file", accept: "image/*", hidden: true, onchange: event => uploadOne(event.target.files) });
      const label = t(config.label);
      const image = entry.path && previewable(el("img", { src: viewUrl(entry.path, { preview: true, crop: entry.crop }),
        alt: label, draggable: false }), { title: t("{path} — double-click to view", { path: label }), open: thumb => {
        if (closed) return;
        closePhotoPreview = this.openLargeSheetImage({ filename: entry.path, kind: "image", crop: entry.crop, previewLabel: photoName(entry.path) },
          label, thumb);
      } });
      const photo = el("div", { class: "mmc-sheet-change-preview" + (image ? " has-photo" : "") }, image ? [image]
        : [icon("image", 25), el("strong", { text: t("Drop one reference photo") })]);
      const fragment = button("What the model reads", event => this.openModelPrompt(event.currentTarget, role), {
        disabled: locked || !hasSheetChange(entry) || Boolean(this.unsupportedSettings()), className: "mmc-sheet-change-fragment",
      });
      const prompt = input(entry.prompt, (value, group) => {
        changeReference({ prompt: value }, group);
        fragment.disabled = !hasSheetChange(current(role)) || Boolean(this.unsupportedSettings());
      }, { rows: 2, maxlength: 800, disabled: locked, placeholder: config.placeholder, library: true });
      prompt.dataset.sheetChangePrompt = role;
      const scope = config.scopes && select(config.scopes, entry.scope ?? config.scopes[0][0],
        value => changeReference({ scope: value }), locked);
      if (scope) scope.dataset.sheetChangeScope = role;
      content.replaceChildren(el("div", { class: "mmc-sheet-change-media" }, [
        photo,
        ...(entry.path ? [el("small", { class: "mmc-sheet-change-filename", text: photoName(entry.path), title: entry.path })] : []),
        el("div", { class: "mmc-sheet-buttons" }, [
          button(entry.path ? "Replace photo" : "Choose photo", browse, { disabled: locked }),
          button("Upload photo", () => file.click(), { disabled: locked }),
          button("Edit reference photo", () => editPhoto(entry), { disabled: locked || !entry.path }),
          ...(entry.path ? [button("Remove photo", () => {
            const target = role;
            return removeReferenceFiles({
              label, files: [entry.path], projectId: this.projectId,
              isCurrent: () => !closed && this.alive() && !this.locked(),
              keepPaths: () => referenceMediaPaths(this.state),
              detach: () => {
                if (role !== target || current(target).path !== entry.path) return false;
                changeReference({ path: "", crop: null }); status.textContent = ""; render();
                content.querySelector("button")?.focus();
              },
            });
          }, { disabled: locked })] : []),
        ]), file,
      ]), el("div", { class: "mmc-sheet-change-options" }, [
        note(config.hint),
        scope ? field(config.scopeLabel, scope) : null,
        field("Change notes", prompt),
        fragment,
      ]));
    };
    const dialog = el("section", { class: "mmc-sheet-photo-menu mmc-sheet-change-menu", role: "dialog", "aria-modal": true,
      "aria-label": t("Change references"), ondragover: event => {
        if (!dragsFiles(event)) return;
        event.preventDefault();
        if (!this.locked()) dialog.classList.add("dragging");
      }, ondragleave: event => {
        if (!(event.relatedTarget instanceof Node) || !dialog.contains(event.relatedTarget)) dialog.classList.remove("dragging");
      }, ondrop: event => {
        if (!dragsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        dialog.classList.remove("dragging");
        uploadOne(event.dataTransfer.files);
      },
    }, [el("header", { class: "mmc-sheet-photo-menu-head" }, [
      el("h3", { text: t("Change references") }),
      el("button", { class: "mmc-close", type: "button", text: "✕", "aria-label": t("Close"), onclick: close }),
    ]), tabs, content, status]);
    const overlay = el("div", { class: "mmc-overlay mmc-image-sheet-overlay", onpointerdown: event => {
      if (event.target === overlay) close();
    } }, [dialog]);
    unmount = mountSheetOverlay(overlay, close);
    this.smallWindows.add(close);
    render();
    tabs.querySelector('[aria-pressed="true"]')?.focus();
  }

  async openModelPrompt(anchor, role = null) {
    if (!this.alive() || this.unsupportedSettings()) return;
    const title = role ? t(CHANGE_ROLES[role].label) + " · " + t("What the model reads") : t("What the model reads");
    let unmount;
    const close = () => {
      this.smallWindows.delete(close);
      unmount?.();
      if (anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    const body = el("div", { class: "mmc-sheet-prompt-body" }, [note("Loading prompt…")]);
    const closeButton = el("button", { type: "button", class: "mmc-close", text: "✕",
      "aria-label": t("Close"), onclick: close });
    const overlay = el("div", { class: "mmc-overlay mmc-image-sheet-overlay", onpointerdown: event => {
      if (event.target === overlay) close();
    } }, [
      el("section", { class: "mmc-sheet-prompt-menu", role: "dialog", "aria-modal": true,
        "aria-label": title }, [
        el("header", { class: "mmc-sheet-photo-menu-head" }, [el("h3", { text: title }), closeButton]),
        body,
      ]),
    ]);
    unmount = mountSheetOverlay(overlay, close);
    this.smallWindows.add(close);
    closeButton.focus();
    try {
      const data = this.payload();
      const result = await request(IMAGE_API + "/plan", data);
      if (!this.alive() || !body.isConnected) return;
      const changes = result.change_refs ?? [];
      const expressionPhotos = result.expression_refs ?? {};
      const allPictures = [{ picture: 1, label: "Reference photo", path: data.reference }, ...changes
        .filter(item => item.picture != null).map(item => ({ ...item, label: CHANGE_ROLES[item.role]?.label })),
      ...(expressionPhotos.main ? [{ ...expressionPhotos.main, label: "Expression reference photo" }] : [])];
      const fields = [{ label: "Main sheet", text: result.prompt ?? "", width: result.width, height: result.height,
        pictures: changes.length || expressionPhotos.main ? allPictures : [] }];
      if (role) {
        const change = changes.find(item => item.role === role);
        if (!change) { body.replaceChildren(note("No change is set for this role.")); return; }
        fields[0] = { text: change.prompt, pictures: allPictures.filter(item => item.picture === 1 || item.role === role) };
      } else if (result.face_prompt) {
        const faces = expressionPhotos.faces ?? [];
        const pictures = changes.length || expressionPhotos.main || faces.length ? [allPictures[0], { picture: 2, label: "Main sheet" },
          ...faces.map(item => ({ ...item, label: t("Expression photo {n}", { n: item.slot }) }))] : [];
        fields.push({ label: "Face row", text: result.face_prompt,
          width: result.face_width ?? result.width, height: result.face_height, pictures });
      }
      body.replaceChildren(...fields.map(field => {
        const notice = el("span", { role: "status", class: "mmc-sheet-note" });
        return el("section", { class: "mmc-sheet-prompt-block", "aria-label": field.label ? t(field.label) : null }, [
          el("div", { class: "mmc-sheet-prompt-head" }, [
            fields.length > 1 ? el("h4", { text: t(field.label) }) : null,
            field.width ? el("span", { class: "mmc-sheet-prompt-meta", text: field.width + " × " + field.height }) : null,
            el("div", { class: "mmc-sheet-prompt-actions" }, [notice, button("Copy prompt", async () => {
              notice.textContent = t(await copyText(field.text) ? "Prompt copied" : "Could not copy prompt");
            })]),
          ]),
          field.pictures.length ? el("ul", { class: "mmc-sheet-prompt-references", "aria-label": t("Attached images") },
            field.pictures.map(item => el("li", { title: item.path || t(item.label) }, [
              el("code", { lang: "en", text: `<Picture ${item.picture}>` }),
              el("span", { text: t(item.label) }),
            ]))) : null,
          el("pre", { lang: "en", text: field.text }),
        ]);
      }));
    } catch (error) {
      if (this.alive() && body.isConnected) body.replaceChildren(el("p", { class: "mmc-sheet-error", text: localizeDiagnostic(t(error.message)) }));
    }
  }

  watchJob() {
    this.following?.abandon();
    const watcher = follow({ started: () => this.status("Generating…"), progress: nodes => {
      const active = Object.values(nodes).find(node => node.state === "running" || node.state === "executing");
      this.status(active?.max ? t("Generating…") + " " + (active.value ?? active.current ?? 0) + "/" + active.max : "Generating…");
    } });
    let release;
    const stopped = new Promise(resolve => { release = resolve; });
    const current = {
      expect: watcher.expect,
      promise: Promise.race([watcher.promise, stopped]),
      abandon() { watcher.abandon(); release(); },
    };
    current.promise.catch(() => {});
    this.following = current;
    return current;
  }

  rememberPreviewStart(startedAt, timing) {
    const active = this.state.active;
    if (!this.alive() || !active || active.prompt_id !== this.runPreview.promptId || active.preview_timing) return;
    active.preview_timing = { startedAt, ...timing };
    this.commit();
  }

  generate() {
    if (this.generateButton.disabled || !this.alive()) return;
    const data = this.payload();
    if (!data.models.model || !data.models.clip || !data.models.vae) {
      this.status("Choose the H3 Image weights in PreStage before generating.", true); return;
    }
    if (data.settings.speed === "fast" && !data.models.fast_lora) {
      this.status("Check the model selections before generating.", true); return;
    }

    const first = !this.locked();
    const pending = pendingSubmissions.get(this.state) ?? { tail: Promise.resolve(), count: 0 };
    pending.count++;
    pendingSubmissions.set(this.state, pending);
    if (sheetUsesRandomSeed(this.state.settings)) this.state.next_random_seed = drawSheetSeed(data.settings.seed);
    if (first) {
      this.runPreview.arm();
      this.tab = "settings";
      this.render();
      this.revealRunPreview();
      this.status("Submitting sheet job…");
    } else this.renderFooter();

    // ComfyUI owns the actual queue, even if the workspace closes.
    const submission = pending.tail.then(async () => {
      if (!this.ownsState()) return;
      const receipt = await request(IMAGE_API + "/run", data);
      if (typeof receipt.prompt_id !== "string" || !receipt.prompt_id || typeof receipt.name !== "string" || !receipt.name) {
        throw new Error(t("The sheet job did not return a queue receipt."));
      }
      if (!this.ownsState()) {
        await cancelPrompt(receipt.prompt_id);
        return;
      }
      const run = { prompt_id: receipt.prompt_id, name: receipt.name, engine: "h3image", seed: data.settings.seed,
        title: data.settings.title?.trim() };
      if (sheetResolution(receipt)) Object.assign(run, { width: receipt.width, height: receipt.height });
      this.state.queued.push(run);
      this.commit();
    });
    const settled = submission.then(() => this.settleSubmission(pending), error => this.settleSubmission(pending, error));
    pending.tail = settled.catch(() => {});
    this.trackSubmission?.(settled);
  }

  settleSubmission(pending, error) {
    if (!--pending.count) pendingSubmissions.delete(this.state);
    const room = this.alive() ? this : opened?.state === this.state && opened.alive() ? opened : null;
    if (!room) return;
    if (error) {
      if (!room.state.active && !room.state.queued.length) room.runPreview.end("failed");
      room.status(error, true, "Could not queue the sheet job.");
    }
    room.advanceQueue();
  }

  advanceQueue() {
    if (!this.alive()) return;
    if (!this.finishing && !this.following && !this.cancelling) {
      if (!this.state.active && this.state.queued.length) {
        this.state.active = this.state.queued.shift();
        this.commit();
      }
      if (this.state.active?.prompt_id) void this.resumeJob();
    }
    if (this.resultDetail && this.tab === "results") this.renderFooter();
    else this.render();
  }

  async finishJob(active, reveal) {
    if (!this.ownsState() || this.state.active !== active) return;
    if (reveal && this.runPreview.phase !== "finishing") this.runPreview.end("finishing");
    const elapsedMs = this.runPreview.elapsedMilliseconds();
    if (reveal) {
      rememberSheetRun(this.state, active.name, active.engine);
      const run = this.state.history[0];
      if (active.title) run.title = active.title;
      if (elapsedMs !== null) run.elapsed_ms = elapsedMs;
    }
    this.finishing = true;
    try {
      this.state.active = null;
      this.commit();
      if (!this.alive()) return;
      this.renderFooter();
      this.runResults.delete(active.name);
      this.invalidateLibrary();
      await this.loadResults(active.name, { promptId: active.prompt_id });
      if (!this.alive() || this.state.active || this.state.last_run !== active.name) return;
      if (!this.resultWarning) this.status("");
      if (reveal && this.files.length && this.tab === "photo" && !this.state.queued.length) this.show("results");
    } catch (error) {
      if (this.alive() && !this.state.active && this.runPreview.promptId === active.prompt_id) {
        if (this.runPreview.phase === "finishing") this.runPreview.end("failed");
        this.status(error, true);
      }
    } finally {
      this.finishing = false;
      if (this.alive()) this.renderFooter();
    }
  }

  async resumeJob() {
    const active = this.state.active;
    if (!active?.prompt_id || this.following) return;
    if (this.runPreview.phase !== "submitting") this.runPreview.arm();
    this.runPreview.setCanvas(active);
    const timing = active.preview_timing;
    this.runPreview.expect(active.prompt_id, timing?.startedAt, timing ?? undefined);
    const watcher = this.watchJob();
    watcher.expect(active.prompt_id);
    let waitingForExecution = false;
    try {
      const [history, queue] = await Promise.all([request("/history/" + encodeURIComponent(active.prompt_id)), request("/queue")]);
      if (!this.alive() || this.state.active !== active) return;
      const running = (queue.queue_running ?? []).some(entry => entry[1] === active.prompt_id);
      const waiting = (queue.queue_pending ?? []).some(entry => entry[1] === active.prompt_id);
      // Completion may fall between the first history read and the queue read.
      const record = history[active.prompt_id] ?? (!running && !waiting
        ? (await request("/history/" + encodeURIComponent(active.prompt_id)))[active.prompt_id] : null);
      if (!this.alive() || this.state.active !== active) return;
      if (record) {
        this.runPreview.readHistory(record);
        await this.finishJob(active, this.runPreview.phase === "finishing");
        if (record.status?.status_str === "error") this.status("The previous sheet job failed. Check the queue error.", true);
        return;
      }
      if (!running && !waiting && this.runPreview.phase !== "finishing") {
        this.runPreview.end("unavailable");
        await this.finishJob(active, false);
        if (this.alive() && !this.files.length) this.status("The previous sheet job is no longer in the queue.");
        return;
      }
      this.runPreview.queueState(running);
      this.status(this.runPreview.phase === "running" ? "Generating…" : "Queued");
      waitingForExecution = true;
      await watcher.promise;
      if (this.alive() && this.following === watcher) await this.finishJob(active, true);
    } catch (error) {
      if (this.alive() && this.state.active === active) {
        if (waitingForExecution || error.cancelled) { this.state.active = null; this.commit(); }
        this.runPreview.end(error.cancelled ? "cancelled" : "failed");
        this.status(error.cancelled ? "Sheet job cancelled." : error, !error.cancelled);
      }
    } finally {
      watcher.abandon();
      if (this.following === watcher) this.following = null;
      if (this.state.active !== active) this.advanceQueue();
      else if (this.alive()) {
        if (this.resultDetail && this.tab === "results") this.renderFooter();
        else this.render();
      }
    }
  }

  async cancel() {
    const active = this.state.active;
    if (!active?.prompt_id || this.cancelling) return;
    this.cancelling = true;
    this.renderFooter();
    try {
      const result = await cancelPrompt(active.prompt_id);
      if (!this.ownsState() || this.state.active !== active) return;
      if (result === "running") { this.status("Cancellation requested."); return; }
      this.following?.abandon();
      this.following = null;
      this.runPreview.end("cancelled");
      this.state.active = null;
      this.commit();
      this.status("Sheet job cancelled.");
    } catch (error) { this.status(error, true); }
    finally {
      this.cancelling = false;
      if (this.state.active !== active) this.advanceQueue();
      else if (this.alive()) this.renderFooter();
    }
  }

  engineFor(name) {
    const run = this.state.history.find(row => row.name === name);
    return this.state.active?.name === name ? (this.state.active.engine ?? "legacy")
      : this.libraryRows.get(name)?.engine ?? run?.engine ?? (/^continuity_h3image_sheet_[0-9a-f]{32}$/.test(name) ? "h3image" : "legacy");
  }

  async legacyFiles(name) {
    const result = await request(LEGACY_API + "/results", { name });
    if (result.files?.length) return result.files;
    // An earlier workflow may still point at an unrelocated Builder run.
    const old = await request("/h3-character-sheet?name=" + encodeURIComponent(name)).catch(() => null);
    const rows = [old?.sheet];
    for (const board of old?.boards ?? []) {
      const folder = typeof board === "string" ? board : board.folder ?? board.id;
      if (!folder || folder === old?.sheet?.board) continue;
      const answer = await request("/h3-character-sheet?name=" + encodeURIComponent(name) + "&board=" + encodeURIComponent(folder)).catch(() => null);
      if (answer?.sheet) rows.push(answer.sheet);
    }
    return rows.flatMap(row => {
      const file = sheetFile(row?.sheetUrl, location.href);
      return file ? [{ ...file, board: row.board, name: row.name, spec: row.spec }] : [];
    });
  }

  readResults(name, promptId) {
    if (this.runResults.has(name)) return this.runResults.get(name);
    const engine = this.engineFor(name);
    const response = engine === "h3image" ? request(IMAGE_API + "/results", { name, ...(promptId ? { prompt_id: promptId } : {}) })
      : this.legacyFiles(name).then(files => ({ files }));
    const pending = response.then(result => ({ ...result, files: (result.files ?? [])
      .filter(file => typeof file?.filename === "string" && file.filename)
      .map(file => ({ ...file, role: file.role ?? "sheet", engine, run: name })) }));
    this.runResults.set(name, pending);
    pending.catch(() => { if (this.runResults.get(name) === pending) this.runResults.delete(name); });
    return pending;
  }

  async loadResults(name, { remember = true, promptId } = {}) {
    if (!name) return;
    const version = ++this.resultVersion;
    this.loadingRun = name;
    let result;
    try { result = await this.readResults(name, promptId); }
    finally { if (this.resultVersion === version) this.loadingRun = null; }
    if (!this.alive() || this.resultVersion !== version) return;
    this.resultName = result.files.length ? name : null;
    if (remember && this.resultName && this.state.last_run !== name) { this.state.last_run = name; this.commit(); }
    this.files = result.files;
    const preferred = this.files.find(file => file.role === "sheet") ?? this.files[0];
    const run = this.state.history.find(row => row.name === name);
    this.runPreview.setResult(preferred, this.libraryRows.get(name)?.elapsed_ms ?? run?.elapsed_ms);
    this.resultWarning = result.warning ?? "";
    if (this.tab === "results" && !this.resultDetail) this.renderResults();
  }

  runPending(name) {
    return name === this.state.active?.name || this.state.queued.some(run => run.name === name);
  }

  async deleteRun(name, files, control) {
    if (!this.alive() || this.runPending(name) || this.deletingRuns.has(name)) return;
    this.deletingRuns.add(name);
    control.disabled = true;
    try {
      const paths = files.map(file => sheetCastFile(file).filename);
      const native = this.engineFor(name) === "h3image";
      const held = () => {
        const graph = this.node.graph;
        const snapshot = JSON.stringify(graph.serialize?.() ?? graph._nodes?.map(node => node.properties) ?? [])
          .replace(/\\+/g, "/").toLowerCase();
        return paths.filter(path => snapshot.includes(path.replaceAll("\\", "/").split(" [")[0].toLowerCase()));
      };
      await removeReferenceFiles({
        files: paths, label: name, projectId: this.projectId,
        isCurrent: () => this.ownsState() && !this.runPending(name), keepPaths: held,
        notify: message => { if (this.alive()) this.status(message); },
        ...(native ? { deleteLocal: async requested => {
          // A native sheet is a single manifest: its PNGs must be released together.
          const kept = requested.length !== new Set(paths).size || held().length > 0
            || (await request(IMAGE_API + "/delete", { name })).kept;
          if (!kept) {
            this.invalidateLibrary();
            if (this.alive() && this.tab === "results") this.renderResults();
          }
          return kept ? { removed: [], retained: requested.map(path => ({ path, reason: "in_use" })) }
            : { removed: requested, retained: [] };
        } } : {}),
        detach: () => {
          if (!this.ownsState()) return false;
          this.state.history = this.state.history.filter(run => run.name !== name);
          if (this.state.last_run === name) delete this.state.last_run;
          this.commit();
          if (!this.alive()) return;
          this.runResults.delete(name);
          if (this.resultDetail?.name === name) this.resultDetail = null;
          if (this.resultName === name || this.loadingRun === name) {
            // Discard an in-flight selection of the removed run.
            this.resultVersion++;
            this.loadingRun = null;
            if (this.resultName === name) {
              this.resultName = null;
              this.files = [];
              this.resultWarning = "";
              this.runPreview.setResult(null);
            }
          }
          if (this.tab === "results") this.renderResults();
        },
      });
    } catch (error) {
      this.status(error, true);
    } finally {
      this.deletingRuns.delete(name);
      control.disabled = false;
    }
  }

  async renderRunList(list, status, names, focusRun) {
    const current = () => this.alive() && this.tab === "results" && list.isConnected;
    const version = this.resultVersion;
    const saved = this.state.last_run;
    let firstAvailable = null, missing = 0;
    for (let start = 0; start < names.length && current(); start += 4) {
      const batch = names.slice(start, start + 4);
      const results = await Promise.allSettled(batch.map(name => this.readResults(name)));
      if (!current()) return;
      for (const [index, result] of results.entries()) {
        const files = result.value?.files ?? [];
        const file = files.find(item => item.role === "sheet") ?? files[0];
        if (!file) { missing++; continue; }
        const name = batch[index];
        firstAvailable ??= name;
        const image = el("img", { src: thumbUrl(sheetCastFile(file).filename), alt: "", loading: "lazy", draggable: false });
        image.addEventListener("error", () => { image.src = outputUrl(file); }, { once: true });
        const card = el("button", { class: "mmc-sheet-run-card", type: "button", title: file.filename,
          "data-sheet-run": name, onclick: () => this.openResultDetail(name),
        }, [image, el("span", { class: "mmc-sheet-run-filename", text: file.filename }),
          el("small", { class: "mmc-sheet-run-time", "data-sheet-metric": "duration",
            text: `${t("Total generation time")} ${sheetDuration(this.state.history.find(run => run.name === name)?.elapsed_ms)}` })]);
        const deleteLabel = t("Delete sheet: {name}", { name: file.filename });
        const remove = el("button", { type: "button", class: "mmc-sheet-run-delete",
          title: deleteLabel, "aria-label": deleteLabel, "data-sheet-delete-run": name, "aria-haspopup": "dialog",
          onclick: () => this.deleteRun(name, files, remove),
        }, [icon("trash", 14)]);
        remove.disabled = this.deletingRuns.has(name);
        list.append(el("div", { class: "mmc-sheet-run-item" }, [card, remove]));
        if (name === focusRun) card.focus({ preventScroll: true });
      }
    }
    if (!current()) return;
    status.textContent = missing ? t("Saved sheet files unavailable: {n}", { n: missing }) : "";
    if (!this.files.length && firstAvailable && !this.state.active && !this.finishing
        && this.resultVersion === version && this.state.last_run === saved) {
      await this.loadResults(firstAvailable, { remember: false });
    }
  }

  invalidateLibrary() {
    this.disposeResultList?.();
    this.libraryLoaded = false;
    this.libraryRows.clear();
    this.libraryPageSizes.clear();
    this.libraryCursor = null;
  }

  libraryControls() {
    const changes = (key, value) => {
      if (this.libraryFilters[key] === value) return;
      this.libraryFilters[key] = value;
      this.resultListReturn = null;
      this.body.scrollTop = 0;
      this.invalidateLibrary();
      this.renderResults();
      const control = this.body.querySelector(`[data-library-field="${key}"]`);
      control?.focus();
      if (key === "query") control?.setSelectionRange(value.length, value.length);
    };
    const filter = (key, label, type) => {
      const control = el("input", { type, value: this.libraryFilters[key], "data-library-field": key,
        "aria-label": t(label), onchange: event => changes(key, event.target.value) });
      if (key === "query") {
        let timer;
        control.oninput = () => {
          clearTimeout(timer);
          timer = setTimeout(() => { if (control.isConnected) changes(key, control.value); }, 220);
        };
      }
      return field(label, control);
    };
    return el("div", { class: "mmc-sheet-buttons mmc-sheet-library-filters" },
      [filter("query", "Filter by filename", "search"), filter("from", "From date", "date"), filter("until", "To date", "date")]);
  }

  async renderLibrary(list, status, names, focusRun) {
    const current = () => this.alive() && this.tab === "results" && list.isConnected;
    const { query, from, until } = this.libraryFilters;
    const filters = new URLSearchParams({ query, limit: "24" });
    if (from) filters.set("from_ms", String(new Date(from + "T00:00:00").getTime()));
    if (until) {
      const end = new Date(until + "T00:00:00");
      end.setDate(end.getDate() + 1);
      filters.set("until_ms", String(end.getTime()));
    }
    const makeCard = row => {
        const { name, cover: file } = row;
        const image = el("img", { src: thumbUrl(sheetCastFile(file).filename), alt: "", loading: "lazy", decoding: "async" });
        image.addEventListener("error", () => { image.src = outputUrl(file); }, { once: true });
        const run = this.state.history.find(item => item.name === name);
        const card = el("button", { class: "mmc-sheet-run-card", type: "button", "data-sheet-run": name,
          onclick: () => this.openResultDetail(name) }, [image, el("span", { class: "mmc-sheet-run-filename", text: file.filename }),
          el("small", { text: new Date(row.created_at).toLocaleString() + " · " + t("{n} files", { n: row.file_count }) }),
          el("small", { class: "mmc-sheet-run-time", "data-sheet-metric": "duration",
            text: t("Total generation time") + " " + sheetDuration(row.elapsed_ms ?? run?.elapsed_ms) })]);
        const remove = el("button", { type: "button", class: "mmc-sheet-run-delete", "data-sheet-delete-run": name,
          "aria-label": t("Delete sheet: {name}", { name: file.filename }), "aria-haspopup": "dialog",
          disabled: this.deletingRuns.has(name), onclick: async () => {
            try {
              const result = await this.readResults(name);
              if (current() && result.files.length) await this.deleteRun(name, result.files, remove);
            } catch (error) { this.status(error, true); }
          } }, [icon("trash", 14)]);
        return el("div", { class: "mmc-sheet-run-item" }, [card, remove]);
    };
    const pages = sheetResultPages({list,viewport:this.body,sizes:this.libraryPageSizes,createCard:makeCard,restoreName:focusRun});
    const sentinel = el("div",{class:"mmc-sheet-page-sentinel", "aria-hidden":true});
    const retry = button("Retry", () => fetchPage(this.libraryLoaded));
    retry.hidden = true;
    status.after(sentinel,retry);
    const observer = new IntersectionObserver(entries=>{
      if (entries.some(entry=>entry.isIntersecting)) fetchPage(true);
    },{root:this.body,rootMargin:"300px 0px"});
    let pending = false, disposed = false;
    const seen = new Set();
    this.disposeResultList = () => {
      disposed=true;observer.disconnect();pages.dispose();
      this.disposeResultList=null;
    };
    const append = rows => {
      pages.append(rows.filter(row=>!this.runPending(row.name)));
      status.textContent=list.childElementCount ? "" : t("No matching sheets.");
      sentinel.hidden=!this.libraryCursor;
      if (this.libraryCursor) observer.observe(sentinel);
    };
    const fetchPage = async next => {
      if (disposed || !current() || pending || next && !this.libraryCursor) return;
      pending=true;retry.hidden=true;observer.disconnect();
      const cursor=next ? this.libraryCursor : null;
      if (cursor) filters.set("cursor",cursor);
      try {
        const page = await request(IMAGE_API + "/library?" + filters);
        if (disposed || !current()) return;
        if (!Array.isArray(page.runs)) throw Error(t("Request failed ({status})", {status: "library"}));
        if (cursor) seen.add(cursor);
        const fresh=[];
        for (const row of page.runs) if (row?.name && row.cover && !this.libraryRows.has(row.name)) {
          this.libraryRows.set(row.name,row);
          fresh.push(row);
        }
        this.libraryCursor = fresh.length && !seen.has(page.next_cursor) ? page.next_cursor : null;
        this.libraryLoaded = true;
        append(fresh);
      } catch (error) {
        if (disposed || !current()) return;
        sentinel.hidden=true;
        if (next) { renderDiagnostic(status,error); retry.hidden=false; return; }
        // Older servers and active legacy Builder projects keep their saved results available.
        if (!query && !from && !until && names.length) {
          list.classList.remove("mmc-sheet-library-pages");
          await this.renderRunList(list, status, names, focusRun);
        } else retry.hidden=false;
        if (!disposed && current()) renderDiagnostic(status, error);
      } finally { pending=false; }
    };
    if (this.libraryLoaded) append([...this.libraryRows.values()]);
    else await fetchPage(false);
  }

  openLargeSheetImage(asset, caption, anchor, details = null) {
    if (!this.alive()) return null;
    const close = openReferencePreview([asset], { caption, returnFocus: anchor, large: true, originalImages: !asset.crop,
      details, onClose: () => this.smallWindows.delete(close) });
    this.smallWindows.add(close);
    return close;
  }

  renderResults() {
    this.disposeResultList?.();
    if (this.resultDetail) { this.renderResultDetail(); return; }
    const history = this.state.history ?? [];
    const names = [...new Set([...history.map(row => row.name), this.state.last_run, this.resultName])]
      .filter(name => name && !this.runPending(name));
    const runList = el("div", { class: "mmc-sheet-runs", role: "group", "aria-label": t("Saved sheets") });
    const runStatus = el("p", { class: "mmc-sheet-note mmc-sheet-runs-status", role: "status",
      text: names.length ? t("Loading saved sheets…") : "" });
    const reload = button("Reload results", () => {
      this.runResults.clear();
      this.invalidateLibrary();
      const name = this.resultName ?? this.state.last_run;
      if (name && name !== this.state.active?.name) this.loadResults(name, { remember: false }).catch(error => this.status(error, true));
      this.renderResults();
    });
    const result = el("div", { class: "mmc-sheet-results" }, [
      el("div", { class: "mmc-sheet-results-head" }, [el("h3", { text: t("Saved sheets") }), reload]),
      this.libraryControls(), runList, runStatus,
    ]);
    const origin = this.resultListReturn;
    this.body.replaceChildren(result);
    this.renderLibrary(runList, runStatus, names, origin?.name).then(() => {
      if (!origin || !runList.isConnected || this.resultListReturn !== origin) return;
      const card = [...runList.querySelectorAll("[data-sheet-run]")].find(node => node.dataset.sheetRun === origin.name);
      (card ?? reload).focus({ preventScroll: true });
      runList.scrollTop = origin.listScroll;
      this.body.scrollTop = origin.bodyScroll;
      this.resultListReturn = null;
    }).catch(error => this.status(error, true));
  }

  async openResultDetail(name) {
    if (!this.alive() || this.tab !== "results" || !name || this.runPending(name)) return;
    if (!this.resultDetail) this.resultListReturn = { name, bodyScroll: this.body.scrollTop,
      listScroll: this.body.querySelector(".mmc-sheet-runs")?.scrollTop ?? 0 };
    const detail = { name, files: [], selected: new Set(), loading: true };
    this.resultDetail = detail;
    this.renderResultDetail();
    this.body.scrollTop = 0;
    this.body.querySelector(".mmc-sheet-list-back").focus({ preventScroll: true });
    try {
      const result = await this.readResults(name);
      if (!this.alive() || this.resultDetail !== detail) return;
      detail.files = result.files;
      detail.warning = result.warning;
      const preferred = result.files.find(file => file.role === "sheet") ?? result.files[0];
      if (preferred) detail.selected.add(fileKey(preferred));
    } catch (error) { detail.error = error; }
    if (!this.alive() || this.tab !== "results" || this.resultDetail !== detail) return;
    detail.loading = false;
    this.renderResultDetail();
  }

  renderResultDetail() {
    this.disposeResultList?.();
    const detail = this.resultDetail;
    const history = this.state.history ?? [];
    const returnFocus = document.activeElement?.classList.contains("mmc-sheet-list-back");
    const back = button("← Back to list", () => {
      this.resultDetail = null;
      this.renderResults();
      revealContent(this.body);
    }, { className: "mmc-sheet-list-back" });
    const attachTypes = ["sheet", "view"];
    const castFiles = () => detail.files.filter(file => attachTypes.includes(file.role) && detail.selected.has(fileKey(file)));
    const attachNew = button("New cast member", () => this.attachFiles(castFiles(), false));
    const attachExisting = button("Add to existing cast", event => this.attachFiles(castFiles(), true, event.currentTarget));
    const syncCast = () => {
      attachNew.disabled = !castFiles().length || !this.peer?.()?.attachSheet;
      attachExisting.disabled = attachNew.disabled || !(this.peer?.()?.sheetCast?.()?.length);
    };
    syncCast();
    const result = el("div", { class: "mmc-sheet-results mmc-sheet-result-detail" });
    const remove = button("Delete", () => this.deleteRun(detail.name, detail.files, remove), { disabled: !detail.files.length });
    const reload = button("Reload results", () => {
      this.runResults.delete(detail.name);
      this.openResultDetail(detail.name);
    }, { disabled: detail.loading });
    result.append(el("div", { class: "mmc-sheet-results-head" }, [
      back, el("div", { class: "mmc-sheet-buttons" }, [reload, attachNew, attachExisting, remove]),
    ]));
    if (detail.loading || detail.error || !detail.files.length || detail.warning) {
      const message = el("p", { class: detail.error || detail.warning ? "mmc-sheet-warn" : "mmc-sheet-note", role: "status" });
      if (detail.error) renderDiagnostic(message, detail.error);
      else message.textContent = detail.loading ? t("Loading saved sheets…")
        : detail.warning ? localizeDiagnostic(t(detail.warning)) : t("No matching sheets.");
      result.append(message);
    }
    const gallery = el("div", { class: "mmc-sheet-gallery" });
    for (const file of detail.files) {
      const allowed = attachTypes.includes(file.role);
      const title = file.role === "view" ? t(file.view_label ?? SLOT_LABELS[file.view] ?? VIEW_LABELS[file.index - 1] ?? ROLES.view)
        : t(ROLES[file.role] ?? ROLES.sheet);
      const key = fileKey(file);
      const elapsedMs = this.libraryRows.get(file.run)?.elapsed_ms ?? history.find(run => run.name === file.run)?.elapsed_ms;
      const stats = sheetResultStats(file, elapsedMs);
      const image = previewable(el("img", { src: outputUrl(file), alt: title, loading: "lazy", draggable: false }), {
        title: t("{path} — double-click to view", { path: title }),
        open: thumb => this.openLargeSheetImage({ ...sheetCastFile(file), previewLabel: file.filename }, title, thumb,
          sheetResultStats(file, elapsedMs)),
      });
      if (!sheetResolution(file)) image.addEventListener("load", () => {
        if (!image.naturalWidth || !image.naturalHeight) return;
        Object.assign(file, { width: image.naturalWidth, height: image.naturalHeight });
        stats.querySelector('[data-sheet-metric="resolution"]').textContent = resolutionLabel(file);
      }, { once: true });
      gallery.appendChild(el("article", { class: "mmc-sheet-image-card " + (file.role === "view" ? "individual" : "wide") }, [
        image,
        el("div", { class: "mmc-sheet-result-meta" }, [el("div", {}, [el("strong", { text: title }),
          el("div", { class: "mmc-sheet-note mmc-sheet-run-filename", text: file.filename }),
          file.board ? el("div", { class: "mmc-sheet-note", text: file.board }) : null,
          stats]),
          el("div", { class: "mmc-sheet-buttons" }, [
            ...(allowed ? [toggle("Select for cast", detail.selected.has(key), checked => {
              if (checked) detail.selected.add(key); else detail.selected.delete(key);
              syncCast();
            })] : []),
            button("Save PNG…", () => this.saveFile(file)),
          ]),
        ]),
      ]));
    }
    result.appendChild(gallery);
    this.body.replaceChildren(result);
    if (returnFocus) back.focus({ preventScroll: true });
  }

  async saveFile(file) {
    try {
      const path = file.engine === "h3image" ? IMAGE_API : LEGACY_API;
      const answer = await request(path + "/export", { ...file, name: file.run, title: t("Save sheet PNG") });
      if (answer.saved) this.status(t("Saved to {path}", { path: answer.path }));
    } catch (error) { this.status(error, true); }
  }

  attachFiles(files, existing, anchor) {
    const peer = this.peer?.();
    if (!this.alive() || !files.length || !peer?.attachSheet) return;
    if (existing) {
      const choices = (peer.sheetCast?.() ?? []).map(row => ({ ...row, key: row.handle }));
      if (!choices.length) return;
      this.openPhotoCards(anchor, "Add to existing cast", choices, async row => {
        if (!(peer.sheetCast?.() ?? []).some(choice => choice.handle === row.handle)) {
          throw new Error(t("The selected cast member no longer exists."));
        }
        const result = await peer.attachSheet({ files: files.map(sheetCastFile), targetHandle: row.handle });
        if (this.alive()) { this.status(t("Added to @{handle}.", { handle: result?.handle ?? row.handle })); this.renderResults(); }
      }, { selected: choices[0].handle, confirm: true });
      return;
    }
    const name = input("subject", () => {});
    const notice = el("p", { class: "mmc-sheet-error", role: "alert" });
    const title = "New cast member";
    let closed = false, unmount;
    const close = () => {
      if (closed) return;
      closed = true;
      this.smallWindows.delete(close);
      unmount?.();
      if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    };
    const attach = button("Attach", async () => {
      if (!this.alive() || closed) return;
      attach.disabled = true;
      try {
        const descriptions = [...new Set(files.map(file => String(file.spec?.globalPrompt ?? file.spec?.global_prompt ?? "").trim()).filter(Boolean))];
        const result = await peer.attachSheet({ files: files.map(sheetCastFile),
          handle: name.value || "subject", description: descriptions.length === 1 ? descriptions[0] : "" });
        if (this.alive() && !closed) { close(); this.status(t("Added to @{handle}.", { handle: result?.handle ?? name.value })); this.renderResults(); }
      } catch (error) {
        if (this.alive() && !closed) { notice.textContent = localizeDiagnostic(t(error.message)); attach.disabled = false; }
      }
    }, { primary: true });
    const dialog = el("div", { class: "mmc-overlay mmc-image-sheet-overlay" }, [
      el("section", { class: "mmc-sheet-small", role: "dialog", "aria-modal": true, "aria-label": t(title) }, [
        el("h3", { text: t(title) }), field("Cast name", name),
        notice, el("div", { class: "mmc-sheet-buttons" }, [button("Close", close), attach]),
      ]),
    ]);
    unmount = mountSheetOverlay(dialog, close);
    this.smallWindows.add(close);
    name.focus();
  }
}
