import { api } from "../../../scripts/api.js";
import { JSON_HEADERS, outputUrl, thumbUrl, upload, viewUrl } from "./api.js";
import { dragsFiles, el, icon, releaseVideo } from "./dom.js";
import { imageResolutionLabel, megapixelLabel } from "./image-resolution-label.js";
import { openLocationCamera } from "./location-camera.js";
import { locationCameraDepth } from "./location-camera-depth.js";
import { LocationRunPreview } from "./location-run-preview.js";
import { locationPresets } from "./location-presets.js";
import { pickerLocationLibrary } from "./location-result-library.js";
import { installLocationSheetStyles } from "./location-sheet-style.js";
import { locationText as L } from "./location-sheet-text.js";
import { outputReference } from "./output-path.js";
import { personalPromptField } from "./personal-prompt-field.js";
import { openPicker } from "./picker.js";
import { uploadProjectFile } from "./project-editor.js";
import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { roundHalfEven } from "./screenspec.js";
import { mountSheetOverlay } from "./sheet-image-choices.js";
import { openSheetLoras } from "./sheet-image-loras.js";
import { drawSheetSeed, sheetSeedControls, sheetSeedForRender, sheetSeedSettings } from "./sheet-image-seed.js";
import { imageSheetText } from "./sheet-image-style.js";

const endpoint = "/continuity/location_sheet";
const maxCustomId = 99;
const videoViewLimit = 8; // The source occupies the first H3 video reference slot.
const sheetResolutions = [4, 8, 16];
function locationResolutionLabel(mp, source) {
  if (!source?.naturalWidth || !source.naturalHeight) return mp + " MP";
  // Match location_sheet._canvas, including the model's aspect limits and 32px alignment.
  const ratio = Math.max(9 / 21, Math.min(21 / 9, source.naturalWidth / source.naturalHeight));
  const h = Math.sqrt(mp * 1048576 / ratio);
  const width = roundHalfEven(h * ratio / 32, 0) * 32;
  const height = roundHalfEven(h / 32, 0) * 32;
  const actual = imageResolutionLabel(width, height);
  return megapixelLabel(width, height) === mp + " MP" ? actual : L("Target {mp} MP", { mp }) + " · " + actual;
}
function validImageValue(key, value) {
  return key === "megapixels" ? sheetResolutions.includes(value) : Number.isInteger(value) && value >= 1 && value <= 200;
}
const customLabel = id => L("Custom view {n}", { n: id.slice("custom-".length) });
const cameraSummary = pose => pose.mode === "free" ? L("Free position · Pan {a}° · Tilt {e}°", {
  a: Math.round(pose.azimuth), e: Math.round(pose.elevation),
}) : L("Horizontal {a}° · Elevation {e}° · Distance {d}×", {
  a: Math.round(pose.azimuth), e: Math.round(pose.elevation), d: Number(pose.distance.toFixed(2)),
});
const autoPrompt = "Leave blank to let the model infer this view from your original photo.";
const sessions = new WeakMap();
let opened;

async function request(path, body, signal) {
  const response = await api.fetchApi(path, body === undefined ? { signal } : {
    method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body), signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.ok === false) throw Object.assign(
    new Error(data?.error || L("Request failed ({status})", { status: response.status })),
    { code: data?.code, detail: data?.detail, status: response.status });
  return data;
}

function draftFor(node, projectId, user) {
  if (!sessions.has(node)) sessions.set(node, new Map());
  const states = sessions.get(node);
  const key = JSON.stringify([user, projectId]);
  if (!states.has(key)) states.set(key, { source: "", views: {}, loras: [], finalVideo: false, videoPrompt: "", files: [] });
  const draft = states.get(key);
  draft.imageSettings = node.properties?.continuity_location_image_settings?.[JSON.stringify(user)] ?? {};
  draft.randomSeed ??= drawSheetSeed();
  draft.seedSettings = sheetSeedSettings(node.properties?.continuity_location_seeds?.[JSON.stringify(user)] ?? {});
  // Project/workflow switching restores this node property from its own PreStage snapshot.
  // Read it afresh on open so loading an earlier saved version also restores its LoRAs.
  const rows = node.properties?.continuity_location_loras?.[JSON.stringify(user)];
  draft.loras = Array.isArray(rows) ? rows.map(row => ({ ...row })) : [];
  return draft;
}

function button(label, action, name, primary = false) {
  return el("button", { type: "button", class: "mmc-location-btn" + (primary ? " primary" : ""), onclick: action },
    [name && icon(name, 14), el("span", { text: L(label) })]);
}

export function prepareLocationFrame(options) {
  const { node, project } = options;
  const user = api.user ?? "default";
  const projectId = project?.session?.current?.id ?? null;
  const key = JSON.stringify([user, projectId]);
  const lookup = () => sessions.get(node)?.get(key);
  const previous = lookup()?.source || "";
  const ready = () => {
    const draft = lookup();
    return Boolean(node.graph) && !project?.disposed && (api.user ?? "default") === user
      && (project?.session?.current?.id ?? null) === projectId && (draft?.source || "") === previous
      && !draft?.submitting && !draft?.active && !(opened && opened.draft === draft && opened.busy());
  };
  return {
    previous, ready,
    apply(path) {
      if (!path || !ready()) return null;
      const room = openLocationSheet(options);
      node.mmcBody.locationSheetRoom = room;
      return room.useCapturedSource(path);
    },
  };
}

export function openLocationSheet({ node, project = null, anchor = null, getPreStageModels }) {
  opened?.close();
  installLocationSheetStyles();
  const projectId = project?.session?.current?.id ?? null;
  const user = api.user ?? "default";
  const draft = draftFor(node, projectId, user);
  const presets = locationPresets();
  const presetById = new Map(presets.map(preset => [preset.id, preset]));
  const life = new AbortController();
  let caps = null, picking = false, pollTimer = null;
  let tab = "settings";
  const fields = new Map();
  const selected = () => [...viewsPanel.children].map(row => row.dataset.locationView)
    .filter(id => draft.views[id].selected).map(id => [id, draft.views[id]]);
  const ownerMatches = () => !project?.disposed
    && (api.user ?? "default") === user && (project?.session?.current?.id ?? null) === projectId;
  const current = () => !life.signal.aborted && ownerMatches();
  const busy = () => Boolean(draft.submitting || draft.active || picking);
  const title = L("Location sheet");
  const engine = el("small", { class: "mmc-location-engine", text: "MiniMax H3 Image" });
  const status = el("div", { class: "mmc-location-status", role: "status", "data-location-status": "" });
  const imageMissing = el("p", { class: "mmc-location-requirements", hidden: true });
  const videoMissing = el("p", { class: "mmc-location-requirements", hidden: true });
  const retry = button("Retry", () => {
    retry.hidden = true; message();
    if (draft.active) poll(draft.active); else loadCapabilities();
  });
  retry.hidden = true;
  function message(value = "", error = false) {
    if (!current()) return;
    status.classList.toggle("problem", error);
    if (error) {
      const raw = value?.message || String(value);
      const translated = L(raw);
      renderDiagnostic(status, value, { message: translated !== raw ? translated : localizeDiagnostic(value) });
    }
    else status.textContent = value;
  }

  const uploadInput = el("input", { type: "file", accept: "image/*", hidden: true, "data-location-upload": "",
    onchange: () => { const files = [...uploadInput.files]; uploadInput.value = ""; chooseSource(files); } });
  const sourceStage = el("button", { type: "button", class: "mmc-location-source", "data-location-source": "",
    "aria-label": L("Choose photo"), onclick: () => chooseSource() });
  const sourceFrame = el("div", { class: "mmc-location-source-frame",
    ondragover: event => { if (dragsFiles(event)) { event.preventDefault(); sourceStage.classList.toggle("dragging", !busy()); } },
    ondragleave: () => sourceStage.classList.remove("dragging"), ondrop: event => {
      if (!dragsFiles(event)) return;
      event.preventDefault(); event.stopPropagation(); sourceStage.classList.remove("dragging");
      chooseSource([...event.dataTransfer.files]);
    } }, [sourceStage]);
  const photoCaption = el("p", { class: "mmc-location-source-caption" });
  const pick = button("Choose photo", () => chooseSource(), "folderOpen");
  const uploadButton = button("Upload photo", () => uploadInput.click(), "plus");
  function showSource() {
    const filename = draft.source.split(/[\\/]/).at(-1);
    sourceStage.classList.toggle("has-image", Boolean(draft.source));
    sourceStage.replaceChildren(draft.source ? el("img", { src: viewUrl(draft.source), alt: L("Source location photo"), draggable: "false",
      onload: () => { if (current()) updateResolutionLabels(); } })
      : el("span", { class: "mmc-location-empty" }, [icon("image", 32), el("span", { text: L("Drop a location photo here") })]));
    updateResolutionLabels();
    photoCaption.textContent = filename || "";
    photoCaption.hidden = !filename;
    pick.lastChild.textContent = L(draft.source ? "Replace photo" : "Choose photo");
    updateSourceHint();
  }
  function updateSourceHint() {
    const label = draft.source ? "Replace photo" : "Choose photo";
    sourceStage.setAttribute("aria-label", L(label));
    sourceStage.title = L(draft.source && sourceFrame.hasAttribute("data-direct-camera")
      ? "Drag to adjust the camera. Click to replace the photo." : label);
  }
  async function chooseSource(files) {
    if (!current() || busy()) return;
    if (files && !files.length) return;
    picking = true; sync();
    try {
      let row;
      if (files) {
        if (files.length !== 1 || (files[0].type && !files[0].type.startsWith("image/"))) throw Error(L("Choose one location photo."));
        message(L("Uploading reference photo…"));
        row = projectId ? await uploadProjectFile(projectId, files[0]) : await upload(files[0], "continuity/location_sheets/references");
      } else {
        const rows = await openPicker({ selectionPurpose: "prestage-location-sheet-source", only: "image", kind: "image",
          kinds: ["image", "renders"], single: true, projectOwner: project, browse: !projectId, signal: life.signal });
        row = rows?.[0];
      }
      if (!current() || !row) return;
      if (row.kind !== "image" || !row.path) throw Error(L("Choose one location photo."));
      setSource(row.path);
    } catch (error) { message(error, true); }
    finally { picking = false; sync(); }
  }
  function setSource(path) {
    if (path !== draft.source) {
      for (const [id, item] of Object.entries(draft.views)) {
        if (!item.camera) continue;
        item.guide = null;
        item.guidePath = null;
        item.sourceChanged = true;
        updateCameraCaption(id);
      }
      draft.source = path;
      mountCamera();
    }
    showSource(); message();
  }

  const count = el("span", { class: "mmc-location-count" });
  const viewsPanel = el("div", { class: "mmc-location-view-list" });
  const emptyViews = el("p", { class: "mmc-location-note" });
  const cameraHost = el("div", { class: "mmc-location-camera-host", "data-location-camera-host": "" });
  const noPhoto = el("div", { class: "mmc-location-camera-empty" }, [
    icon("cube", 30), el("span", { text: L("Choose a location photo to position the camera.") })]);
  const currentPrompt = personalPromptField(draft.cameraPrompt ?? "", value => { draft.cameraPrompt=value; }, {
    placeholder:L(autoPrompt), personalPromptMode:"image", plainValue:true, rows:2, limit:4000, className:"mmc-location-input",
    ariaLabel:L("Additional instructions (optional)") });
  currentPrompt.dataset.locationCurrentPrompt="";
  const promptDetails=el("details",{class:"mmc-location-current-instructions"},[
    el("summary",{text:L("Additional instructions (optional)")}),
    currentPrompt.libraryButton,currentPrompt]);
  const cameraPane = el("div", { class: "mmc-location-camera-pane" }, [noPhoto, cameraHost,promptDetails]);
  const presetPane = el("div", { class: "mmc-location-presets", "data-location-presets": "", hidden: true });
  const presetButtons = new Map();
  const cameraTab = button("Direct camera", () => switchPane(false), "cube");
  const presetTab = button("Choose presets", () => switchPane(true), "gallery");
  cameraTab.dataset.locationDirect = "";
  presetTab.dataset.locationPresetPicker = "";
  let cameraLife,captureCurrent=null;
  function switchPane(usePresets) {
    cameraTab.setAttribute("aria-pressed", String(!usePresets));
    presetTab.setAttribute("aria-pressed", String(usePresets));
    cameraPane.hidden = usePresets;
    presetPane.hidden = !usePresets;
    sourceFrame.toggleAttribute("data-direct-camera", !usePresets);
    updateSourceHint();
    sync();
  }
  function mountCamera() {
    cameraLife?.abort();
    captureCurrent=null;
    cameraHost.replaceChildren();
    noPhoto.hidden = Boolean(draft.source);
    cameraHost.hidden = !draft.source;
    if (!draft.source) return;
    const source = draft.source;
    cameraLife = new AbortController();
    const signal = cameraLife.signal;
    openLocationCamera({ host: cameraHost, sourceControl: sourceStage, sourceUrl: viewUrl(source), signal, runButton:goCurrent,
      onCaptureChange:capture => { if (!signal.aborted && current()) { captureCurrent=capture;sync(); } },
      loadDepth: signal => locationCameraDepth(source, signal),
      onSave: result => {
        if (!signal.aborted && current() && !busy() && draft.source === source) addCustomView(result);
      } }).catch(error => { if (!signal.aborted) message(error, true); });
  }
  let previousGroup, groupOptions;
  for (const preset of presets) {
    if (preset.group !== previousGroup) {
      groupOptions = el("div", { class: "mmc-location-preset-options" });
      presetPane.append(el("fieldset", {}, [el("legend", { text: preset.group }), groupOptions]));
      previousGroup = preset.group;
    }
    const choice = el("button", { type: "button", class: "mmc-location-btn", text: preset.label,
      title: preset.description, "data-location-preset": preset.id, onclick: () => {
        if (busy()) return;
        let item = draft.views[preset.id];
        if (!item) {
          item = draft.views[preset.id] = { prompt: "", selected: false };
          addViewRow(preset.id, preset.label, preset.description);
        }
        item.selected = !item.selected;
        sync();
      } });
    groupOptions.append(choice);
    presetButtons.set(preset.id, choice);
  }
  function addViewRow(id, label, desc) {
    const item = draft.views[id];
    const check = el("input", { type: "checkbox", checked: item.selected, "aria-label": label,
      onchange: () => {
        item.selected = check.checked; sync();
        if (!item.selected && !item.camera) presetTab.focus({ preventScroll: true });
      } });
    const field = personalPromptField(item.prompt, value => { item.prompt = value; }, {
      placeholder: L(autoPrompt), personalPromptMode: "image", plainValue: true, rows: 2, limit: 4000, className: "mmc-location-input", ariaLabel: label,
    });
    const caption = el("small", { class: "mmc-location-description", text: desc });
    const actions = el("div", { class: "mmc-location-view-actions" });
    if (item.camera) {
      const edit = button("Adjust camera", event => editCamera(id, event.currentTarget), "edit");
      edit.dataset.locationCameraEdit = id;
      const remove = el("button", { type: "button", class: "mmc-location-btn mmc-location-remove",
        "data-location-camera-remove": id, "aria-label": L("Remove {view}", { view: label }), title: L("Remove {view}", { view: label }),
        onclick: () => {
          if (busy()) return;
          field.promptBox.dispose(); row.remove(); fields.delete(id); delete draft.views[id]; sync();
          cameraTab.focus({ preventScroll: true });
        } }, [icon("trash", 14)]);
      actions.append(edit, remove);
    }
    actions.append(field.libraryButton);
    const row = el("section", { class: "mmc-location-view", "data-location-view": id }, [
      el("div", { class: "mmc-location-view-heading" }, [
        el("label", { class: "mmc-location-select" }, [check, el("span", {}, [
          el("strong", { text: label }), caption])]), actions]), field]);
    fields.set(id, { field, check, row, caption });
    const order = key => key.startsWith("custom-") ? presets.length + Number(key.slice(7))
      : presets.findIndex(preset => preset.id === key);
    const next = [...viewsPanel.children].find(sibling => order(sibling.dataset.locationView) > order(id));
    viewsPanel.insertBefore(row, next || null);
    if (item.camera) updateCameraCaption(id);
  }
  function cameraSettings(result) {
    return { camera: result.camera, cameraInstruction:result.cameraInstruction ?? "", useDepth: Boolean(result.useDepth), guide: result.guide,
      guidePath: null, sourceChanged: false };
  }
  function addCustomView(result) {
    const numbers = Object.keys(draft.views).filter(key => key.startsWith("custom-")).map(key => Number(key.slice(7)));
    let number = Math.max(0, ...numbers) + 1;
    if (number > maxCustomId) {
      number = 1;
      while (number <= maxCustomId && draft.views["custom-" + number]) number++;
    }
    if (number > maxCustomId) { message(L("You can add up to 99 custom views."), true); return; }
    const key = "custom-" + number;
    draft.views[key] = { selected: true, prompt: draft.cameraPrompt ?? "", ...cameraSettings(result) };
    addViewRow(key, customLabel(key), "");
    sync();
    message(L("Added {view}.", { view: customLabel(key) }));
  }
  function updateCameraCaption(id) {
    const item = draft.views[id];
    const caption = fields.get(id).caption;
    caption.textContent = cameraSummary(item.camera);
    if (item.sourceChanged) caption.append(" · " + L("Photo changed. Check the camera target."));
  }
  async function editCamera(id, opener) {
    if (!current() || busy() || !draft.source) return;
    const source = draft.source;
    const item = draft.views[id];
    picking = true; sync();
    try {
      const result = await openLocationCamera({ sourceUrl: viewUrl(source), initial: item.camera, initialDepth: item.useDepth,
        initialInstruction:item.cameraInstruction,
        signal: life.signal, anchor: opener, loadDepth: signal => locationCameraDepth(source, signal) });
      if (!result || !current() || draft.source !== source) return;
      Object.assign(item, cameraSettings(result));
      updateCameraCaption(id);
    } catch (error) { message(error, true); }
    finally { picking = false; sync(); if (current() && opener.isConnected) opener.focus({ preventScroll: true }); }
  }
  for (const { id, label, description } of presets) if (draft.views[id]) addViewRow(id, label, description);
  for (const [id, item] of Object.entries(draft.views)) if (item.camera) addViewRow(id, customLabel(id), "");

  const loraCount = el("span", { class: "mmc-location-count" });
  const seedPanel = el("fieldset", { class: "mmc-location-seed mmc-image-sheet-overlay" });
  const resolution = el("select", { "data-location-megapixels": "", onchange: () => changeImageSetting("megapixels", resolution) },
    sheetResolutions.map(mp => el("option", { value: String(mp), text: mp + " MP" })));
  const steps = el("input", { type: "number", min: "1", max: "200", step: "1", "data-location-steps": "",
    onchange: () => changeImageSetting("steps", steps) });
  const imageSettingsRow = el("div", { class: "mmc-location-image-settings" }, [
    el("label", {}, [el("span", { text: imageSheetText("Sheet resolution") }), resolution]),
    el("label", {}, [el("span", { text: L("Steps") }), steps]),
  ]);
  function updateResolutionLabels() {
    const photo = sourceStage.querySelector("img");
    for (const option of resolution.options) option.textContent = locationResolutionLabel(Number(option.value), photo);
  }
  function imageValue(key) {
    const saved = draft.imageSettings[key];
    if (caps?.image_defaults && validImageValue(key, saved)) return saved;
    return caps?.image_defaults?.[key] ?? (key === "megapixels" ? 16 : 8);
  }
  function changeImageSetting(key, control) {
    if (!current() || busy() || !caps?.image_defaults) return;
    const value = Number(control.value);
    if (!validImageValue(key, value)) {
      control.value = String(imageValue(key));
      return;
    }
    draft.imageSettings = { ...draft.imageSettings, [key]: value };
    node.properties ??= {};
    node.properties.continuity_location_image_settings = { ...node.properties.continuity_location_image_settings, [JSON.stringify(user)]: draft.imageSettings };
    if (node.mmcBody?.commitSheet) node.mmcBody.commitSheet("location-sheet-image-settings");
    else node.graph?.setDirtyCanvas?.(true, true);
  }
  let shownRandomSeed;
  function syncSeed(locked) {
    seedPanel.disabled = locked;
    resolution.disabled = steps.disabled = !caps?.image_defaults;
    resolution.value = String(imageValue("megapixels"));
    if (document.activeElement !== steps) steps.value = String(imageValue("steps"));
    const randomSeed = draft.active?.seed ?? draft.randomSeed;
    if (randomSeed === shownRandomSeed) return;
    shownRandomSeed = randomSeed;
    seedPanel.replaceChildren(imageSettingsRow, sheetSeedControls({ settings: draft.seedSettings, randomSeed, onChange: next => {
      if (!current() || busy()) return false;
      draft.seedSettings = next;
      node.properties ??= {};
      node.properties.continuity_location_seeds = { ...node.properties.continuity_location_seeds, [JSON.stringify(user)]: next };
      if (node.mmcBody?.commitSheet) node.mmcBody.commitSheet("location-sheet-seed");
      else node.graph?.setDirtyCanvas?.(true, true);
    } }));
  }
  const loraFiles = el("div", { class: "mmc-location-lora-files", "data-location-lora-files": "" });
  const manageLoras = button("Manage LoRAs", async event => {
    if (!current() || busy()) return;
    const opener = event.currentTarget;
    picking = true; sync();
    try {
      await openSheetLoras({ rows: draft.loras, signal: life.signal, anchor: opener, onChange: rows => {
        if (!current()) return;
        draft.loras = rows;
        node.properties ??= {};
        const table = { ...node.properties.continuity_location_loras };
        const key = JSON.stringify(user);
        if (rows.length) table[key] = rows;
        else delete table[key];
        if (Object.keys(table).length) node.properties.continuity_location_loras = table;
        else delete node.properties.continuity_location_loras;
        if (node.mmcBody?.commitSheet) node.mmcBody.commitSheet("location-sheet-loras");
        else node.graph?.setDirtyCanvas?.(true, true);
        drawLoras();
      } });
    } catch (error) { message(error, true); }
    finally { picking = false; sync(); if (current()) opener.focus({ preventScroll: true }); }
  }, "plus");
  manageLoras.dataset.locationLoras = "";
  function drawLoras() {
    const active = draft.loras.filter(row => row?.name && row.enabled !== false && Number(row.strength ?? 1) !== 0);
    loraCount.textContent = L("{n} applied", { n: active.length });
    loraFiles.hidden = !active.length;
    loraFiles.replaceChildren(...active.map(row => el("span", { title: row.name }, [
      el("span", { text: row.name.split(/[\\/]/).at(-1) }), el("b", { text: String(row.strength ?? 1) })])));
  }
  drawLoras();
  const loraSection = el("section", { class: "mmc-location-loras" }, [
    el("div", { class: "mmc-location-section-heading" }, [el("h3", { text: L("H3 Image LoRAs") }), loraCount]),
    manageLoras, loraFiles]);
  const videoCheck = el("input", { type: "checkbox", checked: draft.finalVideo, "aria-label": L("Final video"), "data-location-video": "",
    onchange: () => { draft.finalVideo = videoCheck.checked; sync(); } });
  const videoField = personalPromptField(draft.videoPrompt, value => { draft.videoPrompt = value; }, {
    placeholder: L("Optional camera movement or action"), plainValue: true, rows: 2, limit: 4000,
    className: "mmc-location-input", ariaLabel: L("Video prompt") });
  const videoSection = el("section", { class: "mmc-location-video" }, [
    el("div", { class: "mmc-location-view-heading" }, [el("label", { class: "mmc-location-select" }, [
      videoCheck, el("span", {}, [el("strong", { text: L("Final video") }),
        el("small", { class: "mmc-location-description", text: L("Make a clip from the source and selected views.") })])]),
      videoField.libraryButton]), videoField, videoMissing]);
  const settings = el("div", { class: "mmc-location-grid" }, [
    el("div", { class: "mmc-location-original" }, [el("h3", { text: L("Source location photo") }), sourceFrame, photoCaption,
      el("div", { class: "mmc-location-actions" }, [pick, uploadButton, uploadInput]), imageMissing]),
    el("div", { class: "mmc-location-views" }, [
      el("div", { class: "mmc-location-section-heading mmc-location-camera-tabs" }, [cameraTab, presetTab]),
      cameraPane, presetPane, el("div", { class: "mmc-location-section-heading" }, [
        el("h3", { text: L("Camera views") }), count]), emptyViews, viewsPanel]),
    el("div", {class:"mmc-location-options"}, [loraSection, seedPanel, videoSection])]);
  const results = el("div", { class: "mmc-location-results", "data-location-results": "" });
  let archive = new Map();
  let archiveCursor = null, archiveLoading = false, archiveStarted = false, archiveError = null;
  let pickerPage = null, pageObserver = null;
  const emptyResults = el("p", { class: "mmc-location-note mmc-location-result-empty", role: "status" });
  const go = button("Generate selected views", () => submit(false), "play", true);
  go.dataset.locationRun = "";
  const goCurrent=button("Generate current view",()=>submit(true),"play",true);
  goCurrent.dataset.locationCurrentRun="";
  const settingsTab = button("View settings", () => show("settings"));
  const resultsTab = button("Results", () => show("results"));
  const nav = el("nav", { class: "mmc-location-nav", "aria-label": title }, [settingsTab, resultsTab]);
  const dismiss = el("button", { type: "button", class: "mmc-close", "aria-label": L("Close"), title: L("Close"),
    onclick: close }, [icon("close", 15)]);
  const preview = new LocationRunPreview({ isCurrent: current, openResults: () => show("results"), getActive: () => draft.active });
  preview.root.tabIndex = -1;
  const jump = button(imageSheetText("Sheet generation preview"), () => {
    preview.root.scrollIntoView({ block: "start" });
    preview.root.focus({ preventScroll: true });
  }, "image");
  jump.dataset.locationPreviewJump = "";
  const main = el("div", { class: "mmc-location-main" }, [settings, preview.root, results]);
  const dialog = el("div", { class: "mmc-modal mmc-location-room", role: "dialog", "aria-modal": true, "aria-label": title }, [
    el("header", { class: "mmc-location-head" }, [el("div", { class: "mmc-location-title" }, [
      el("span", { class: "mmc-location-mark" }, [icon("locationPin", 20)]), el("div", {}, [el("h2", { text: title }), engine])]),
      nav, dismiss]), main, el("footer", { class: "mmc-location-foot" }, [status, retry, jump, go,goCurrent])]);
  const overlay = el("div", { class: "mmc-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);
  const unmount = mountSheetOverlay(overlay, close);
  function close() {
    if (life.signal.aborted) return;
    life.abort(); cameraLife?.abort(); clearTimeout(pollTimer);
    preview.dispose();
    pageObserver?.disconnect();
    for (const video of results.querySelectorAll("video")) releaseVideo(video);
    for (const { field } of fields.values()) field.promptBox.dispose();
    videoField.promptBox.dispose(); currentPrompt.promptBox.dispose(); unmount();
    if (opened?.close === close) opened = null;
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
  }
  function show(next) {
    for (const video of results.querySelectorAll("video")) video.pause();
    if (next === "settings" && results.classList.contains("detail")) drawResults();
    tab = next; main.scrollTop = 0; sync();
    if (next === "results" && !archiveStarted) loadArchive();
  }
  function sync() {
    if (!current()) return;
    const locked = busy(), views = selected();
    syncSeed(locked);
    const direct=!cameraPane.hidden;
    promptDetails.hidden=!draft.source;
    currentPrompt.disabled=locked;
    currentPrompt.libraryButton.disabled=locked;
    emptyViews.textContent=L(direct?"Add views here to generate several together.":"Choose at least one view.");
    for (const [id, { field, check, row }] of fields) {
      const selectedView = draft.views[id].selected;
      row.hidden = !selectedView && !draft.views[id].camera;
      check.checked = selectedView;
      check.disabled = locked; field.disabled = locked || !selectedView;
      for (const button of row.querySelectorAll("[data-location-camera-edit],[data-location-camera-remove]")) button.disabled = locked;
      row.classList.toggle("selected", selectedView);
    }
    count.textContent = L("{n} selected", { n: views.length });
    emptyViews.hidden = [...fields.values()].some(({ row }) => !row.hidden);
    for (const [id, choice] of presetButtons) {
      choice.disabled = locked;
      choice.setAttribute("aria-pressed", String(Boolean(draft.views[id]?.selected)));
    }
    // Keep the submitted instruction available for selection and copying during a run.
    for (const controls of cameraHost.querySelectorAll("[data-camera-controls]")) controls.inert = locked;
    const instruction = cameraHost.querySelector("[data-camera-direction]");
    if (instruction) instruction.readOnly = locked;
    sourceFrame.inert = locked;
    pick.disabled = uploadButton.disabled = sourceStage.disabled = locked;
    manageLoras.disabled = locked || !caps?.available;
    videoCheck.disabled = locked || !caps?.video_available;
    videoCheck.checked = draft.finalVideo;
    videoField.disabled = locked || !draft.finalVideo; videoField.hidden = videoField.libraryButton.hidden = !draft.finalVideo;
    if (!draft.files.length) {
      const text = L(archiveLoading ? "Loading saved location sheets…" :
        draft.submitting || draft.active ? "Results will appear here when generation finishes." : "No location sheet results yet.");
      if (emptyResults.textContent !== text) emptyResults.textContent = text;
    }
    settingsTab.setAttribute("aria-pressed", String(tab === "settings"));
    resultsTab.setAttribute("aria-pressed", String(tab === "results"));
    settings.hidden = tab !== "settings"; results.hidden = tab !== "results";
    preview.root.hidden = settings.hidden;
    jump.hidden = settings.hidden || !(draft.active || draft.submitting);
    go.hidden=settings.hidden || (direct && !views.length);
    go.classList.toggle("primary",!direct);
    goCurrent.hidden=settings.hidden || !direct;
    goCurrent.disabled=locked || !draft.source || !captureCurrent || !caps?.available || (draft.finalVideo && !caps.video_available);
    const tooMany = draft.finalVideo && views.length > videoViewLimit;
    go.disabled = locked || !caps?.available || !draft.source || !views.length || (draft.finalVideo && !caps.video_available) || tooMany;
    go.title = !draft.source ? L("Choose one location photo.") : !views.length ? L("Choose at least one view.")
      : tooMany ? L("Select up to eight views for a final video.") : "";
    videoMissing.hidden = !caps || (caps.video_available && (!tooMany || direct));
    if (caps) videoMissing.textContent = tooMany ? go.title : [L("Video generation requires"), ...(caps.video_missing ?? [])].join(" · ");
  }
  async function loadCapabilities() {
    try {
      const models = getPreStageModels?.() ?? {};
      const info = await request(endpoint + "/capabilities", Object.keys(models).length ? { models } : undefined, life.signal);
      if (!current()) return;
      caps = info;
      imageMissing.hidden = Boolean(info.available);
      imageMissing.textContent = [L("Image generation requires"), ...(info.missing ?? [])].join(" · ");
      videoMissing.hidden = Boolean(info.video_available);
      videoMissing.textContent = [L("Video generation requires"), ...(info.video_missing ?? [])].join(" · ");
      if (!info.video_available && !draft.active && !draft.submitting) draft.finalVideo = false;
      sync();
    } catch (error) {
      if (current()) { message(error, true); retry.hidden = false; }
    }
  }
  const resultKey = file => [file.run || file.subfolder?.split("/").at(-1), file.filename].join("/");
  async function loadArchive() {
    if (archiveLoading || !current()) return;
    archiveStarted = archiveLoading = true;
    archiveError = null;
    sync();
    try {
      let page;
      if (!pickerPage) {
        try {
          const suffix = archiveCursor ? "?cursor=" + encodeURIComponent(archiveCursor) : "";
          page = await request(endpoint + "/library" + suffix, undefined, life.signal);
        } catch (error) {
          if (archiveCursor || ![404, 405].includes(error.status)) throw error;
          pickerPage = await pickerLocationLibrary(request, endpoint, life.signal, presetById);
        }
      }
      if (pickerPage) page = await pickerPage(archiveCursor);
      if (!current()) return;
      for (const file of page.files ?? []) archive.set(resultKey(file), file);
      archiveCursor = page.next_cursor || null;
    } catch (error) {
      if (current()) archiveError = error;
    } finally {
      archiveLoading = false;
      if (current()) {
        sync();
        if (!results.classList.contains("detail")) drawResults();
      }
    }
  }
  function drawResults(focusKey, scroll = main.scrollTop) {
    pageObserver?.disconnect();
    const previousFocus = document.activeElement;
    if (!focusKey && results.contains(previousFocus) && previousFocus?.dataset.locationFilename)
      focusKey = [previousFocus.dataset.locationRunId, previousFocus.dataset.locationFilename].join("/");
    for (const video of results.querySelectorAll("video")) releaseVideo(video);
    const recent = new Map(draft.files.map(file => [resultKey(file), file]));
    const files = [...draft.files.filter(file => !archive.has(resultKey(file))),
      ...[...archive.values()].map(file => ({ ...recent.get(resultKey(file)), ...file }))];
    const gallery = el("div", { class: "mmc-location-result-list" });
    let listScroll = 0;
    function resultName(file) {
      if (file.currentCamera) return L("Current camera view");
      if (file.kind === "video") return L("Final video");
      return file.view?.startsWith("custom-") ? customLabel(file.view) : presetById.get(file.view)?.label ?? file.filename;
    }
    function fileCaption(file) {
      const run = file.run || file.subfolder?.split("/").at(-1);
      const when = file.run_mtime ? new Date(file.run_mtime * 1000).toLocaleString() : run?.slice(0, 8);
      return [file.filename, when].filter(Boolean).join(" · ");
    }
    function showDetail(index, focusAction = "back") {
      const file = files[index];
      const name = resultName(file);
      const back = button("← Back to list", () => drawResults(resultKey(file), listScroll));
      back.dataset.locationResultBack = "";
      const head = el("div", { class: "mmc-location-result-head" }, [back, el("div", { class: "mmc-location-result-name" }, [
        el("strong", { text: name }), el("small", { class: "mmc-location-note", text: fileCaption(file) })])]);
      let focus = back;
      if (files.length > 1) {
        const previous = button("Previous", () => showDetail(index - 1, "previous"));
        const next = button("Next", () => showDetail(index + 1, "next"));
        previous.disabled = index === 0; next.disabled = index === files.length - 1;
        if (focusAction === "previous") focus = previous.disabled ? next : previous;
        if (focusAction === "next") focus = next.disabled ? previous : next;
        head.append(el("div", { class: "mmc-location-actions" }, [previous, next]));
      }
      const src = outputUrl(file);
      const media = file.kind === "video"
        ? el("video", { src, controls: true, playsinline: true, preload: "metadata", "aria-label": name })
        : el("img", { src, alt: name, decoding: "async" });
      for (const video of results.querySelectorAll("video")) releaseVideo(video);
      results.classList.add("detail");
      results.replaceChildren(head, el("div", { class: "mmc-location-result-stage" }, [media]));
      main.scrollTop = 0;
      focus.focus({ preventScroll: true });
    }
    for (const [index, file] of files.entries()) {
      const name = resultName(file);
      const thumb = el("img", { alt: "", loading: "lazy", decoding: "async" });
      const frame = el("div", { class: "mmc-location-result-thumb" }, [thumb]);
      if (file.kind === "video") frame.append(icon("play", 18));
      thumb.addEventListener("error", () => {
        if (file.kind === "video") thumb.hidden = true;
        else thumb.src = outputUrl(file);
      }, { once: true });
      thumb.src = thumbUrl(outputReference(file));
      gallery.append(el("button", { type: "button", class: "mmc-location-result", "data-location-result": file.kind,
        "data-location-run-id": file.run || file.subfolder?.split("/").at(-1), "data-location-filename": file.filename,
        onclick: () => { listScroll = main.scrollTop; showDetail(index); } }, [frame, el("strong", { text: name }),
        el("small", { class: "mmc-location-note", text: fileCaption(file) })]));
    }
    results.classList.remove("detail");
    results.replaceChildren(files.length ? gallery : emptyResults);
    emptyResults.hidden = Boolean(archiveError);
    if (archiveError) {
      const diagnostic = el("div", { role: "status", class: "mmc-location-status problem" });
      renderDiagnostic(diagnostic, archiveError);
      results.append(diagnostic, button("Retry", loadArchive));
    } else if (archiveCursor) {
      const end = el("div", { "aria-hidden": true });
      results.append(end);
      pageObserver = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && end.isConnected && tab === "results") loadArchive();
      }, { root: main, rootMargin: "200px" });
      pageObserver.observe(end);
    }
    main.scrollTop = scroll;
    if (focusKey) gallery.children[files.findIndex(file => resultKey(file) === focusKey)]?.focus({ preventScroll: true });
  }
  async function poll(job) {
    clearTimeout(pollTimer);
    if (!current() || draft.active !== job) return;
    preview.expectJob(job);
    try {
      const historyPath = "/history/" + encodeURIComponent(job.prompt_id);
      const [history, queue] = await Promise.all([request(historyPath, undefined, life.signal), request("/queue", undefined, life.signal)]);
      if (!current() || draft.active !== job) return;
      const running = queue.queue_running?.some(row => row[1] === job.prompt_id);
      const waiting = queue.queue_pending?.some(row => row[1] === job.prompt_id);
      const record = history[job.prompt_id];
      if (!record && (waiting || running || !job.missingOnce)) {
        job.missingOnce = !waiting && !running;
        if (running || waiting) preview.queueState(Boolean(running));
        message(L(running ? "Generating selected views…" : "Location sheet queued"));
        pollTimer = setTimeout(() => poll(job), 1300);
        return;
      }
      const { files } = await request(endpoint + "/results", { name: job.name }, life.signal);
      if (!current() || draft.active !== job) return;
      preview.finishJob(job, record, files ?? []);
      draft.lastPreview = { phase: preview.preview.phase, elapsedMs: job.elapsed_ms, waitMs: job.wait_ms };
      draft.active = null;
      if (files?.length) {
        // Preserve jobs completed since this dialog's archive request, even if a different run is selected.
        archive = new Map([...draft.files.map(file => [resultKey(file), file]), ...archive]);
        draft.files = files.map(file => ({ ...file, run: job.name, run_mtime: Date.now() / 1000,
          currentCamera: Boolean(job.currentCamera && file.view === "custom-1") }));
        // A run can finish while the user is viewing an older image or playing a clip.
        if (tab !== "results" || !results.classList.contains("detail")) { drawResults(); show("results"); }
      }
      const failure = record?.status?.messages?.find(([type]) => type === "execution_error" || type === "execution_interrupted");
      if (failure || record?.status?.status_str === "error") message(failure?.[1]?.exception_message || L("the job failed"), true);
      else if (!files?.length) message(L(record ? "No saved results for this run." : "The job is no longer in the queue."), true);
      else if (files.length < job.expected) message(L("Some selected outputs are missing."), true);
      else message(L("Location sheet complete"));
    } catch (error) {
      if (current()) { message(error, true); retry.hidden = false; }
    } finally { sync(); }
  }
  async function resumeSubmission() {
    try {
      await draft.submitting;
      if (current() && draft.active) await poll(draft.active);
    } catch (error) { if (current()) { preview.end("failed"); message(error, true); } }
    finally { sync(); }
  }
  async function prepareView([id, item]) {
    const view = { id, prompt: item.prompt.trim() };
    if (!item.camera) return view;
    view.camera = { ...item.camera };
    if (item.cameraInstruction) view.camera_instruction=item.cameraInstruction;
    if (item.guide && !item.guidePath) {
      const form = new FormData();
      const random = crypto.getRandomValues(new Uint32Array(3)).join("-");
      form.append("image", item.guide, id + "-" + random + ".png");
      form.append("type", "temp");
      form.append("subfolder", "continuity/location_sheets/guides");
      const response = await api.fetchApi("/upload/image", { method: "POST", body: form });
      if (!response.ok) throw Error(L("Could not upload the camera guide ({status}).", { status: response.status }));
      const file = await response.json();
      if (!file?.name) throw Error(L("The camera guide could not be prepared."));
      item.guidePath = [file.subfolder, file.name].filter(Boolean).join("/") + " [temp]";
    }
    if (item.guidePath) view.guide = item.guidePath;
    return view;
  }
  function submit(currentCamera) {
    const action=currentCamera?goCurrent:go;
    if (!current() || action.disabled || action.hidden || busy()) return;
    const entries = currentCamera?[]:selected();
    const currentPromptText=draft.cameraPrompt ?? "";
    const body = { source: draft.source, models: { ...getPreStageModels?.() }, loras: draft.loras.map(row => ({ ...row })), final_video: draft.finalVideo, client_id: api.clientId,
      seed: sheetSeedForRender(draft.seedSettings, draft.randomSeed),
      ...(caps?.image_defaults ? { image_settings: { megapixels: imageValue("megapixels"), steps: imageValue("steps") } } : {}),
      ...(draft.finalVideo && draft.videoPrompt.trim() ? { video_prompt: draft.videoPrompt.trim() } : {}),
      ...(projectId ? { project_id: projectId } : {}) };
    const expected = (currentCamera?1:entries.length) + Number(draft.finalVideo);
    const submittedAt = Date.now();
    preview.arm();
    // Retain the receipt if the user closes and reopens while the POST is in flight.
    draft.submitting = (async () => {
      if (currentCamera) {
        const result=await captureCurrent();
        entries.push(["custom-1",{...cameraSettings(result),prompt:currentPromptText}]);
      }
      body.views = [];
      for (const entry of entries) {
        if (!ownerMatches()) throw Error(L("The project changed before the location sheet was queued."));
        body.views.push(await prepareView(entry));
      }
      if (!ownerMatches()) throw Error(L("The project changed before the location sheet was queued."));
      const { prompt_id, name, width, height } = await request(endpoint + "/run", body);
      if (!name || !prompt_id) throw Error(L("the server queued nothing"));
      draft.active = { prompt_id, name, width, height, expected, currentCamera, submittedAt, seed: body.seed };
      if (draft.seedSettings.seed_mode === "random") draft.randomSeed = drawSheetSeed(body.seed);
    })().catch(error => {
      // ComfyUI may have cleaned its temp folder between separate runs.
      for (const [, item] of entries) if (item.guide) item.guidePath = null;
      throw error;
    }).finally(() => { draft.submitting = null; });
    retry.hidden = true; message(L("Submitting location sheet…")); sync(); resumeSubmission();
  }
  opened = { close, draft, busy, useCapturedSource(path) {
    if (!current() || busy()) return null;
    setSource(path);
    sync();
    return sourceStage;
  } };
  showSource(); switchPane(false); mountCamera(); drawResults(); sync(); loadCapabilities();
  if (draft.submitting) { preview.arm(); message(L("Submitting location sheet…")); resumeSubmission(); }
  else if (draft.active) poll(draft.active);
  else if (draft.lastPreview?.phase === "completed") {
    preview.restore(draft.files.find(file => file.kind === "image"), draft.lastPreview.elapsedMs, draft.lastPreview.waitMs);
  } else if (draft.lastPreview) preview.end(draft.lastPreview.phase);
  dismiss.focus({ preventScroll: true });
  return opened;
}
