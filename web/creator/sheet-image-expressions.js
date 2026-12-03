import { removeReferenceFiles } from "./delete-choice.js";
import { referenceMediaPaths } from "./reference-files.js";
import { viewUrl } from "./api.js";
import { dragsFiles, el, icon } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { EXPRESSION_GROUPS, stillExpressionPreset } from "./expression-data.js";
import { t as localize } from "./i18n.js";
import { openReferencePreview, previewable } from "./reference-preview.js";
import { imageSheetText as t } from "./sheet-image-style.js";
import { mountSheetOverlay } from "./sheet-image-choices.js";
import { personalPromptField } from "./personal-prompt-field.js";

const DEFAULTS = ["neutral and relaxed", "bright natural smile", "wide-eyed surprise", "tense angry frown"];
const DEFAULT_LABELS = ["Neutral", "Smile", "Wide-eyed surprise", "Frown"];
// This subset has cues that hold in one frame rather than changing through a shot.
const STILL_PRESETS = new Set(["neutral", "resolve", "smile", "joyful_grin", "tense", "freeze", "winced_pain",
  "pain_grimace", "asymmetric_pain", "sad", "after_crying", "restrained_anger", "anger", "disgust", "contempt",
  "skeptical", "awe", "relief"]);
const GROUPS = EXPRESSION_GROUPS.map(({ label, presets }) => [localize, label,
  presets.filter(row => STILL_PRESETS.has(row.id)).map(row => [row.id, row.label, stillExpressionPreset(row.id)]),
]).filter(([, , rows]) => rows.length);
GROUPS.push([t, "Eyes and mouth", [
  ["closed-eyes", "Eyes closed", "eyes gently closed, with smooth brows and a loose jaw"],
  ["lips-parted", "Lips parted", "lips resting slightly apart, with a relaxed lower jaw and a steady gaze"],
  ["crying", "Crying", "wet eyes, raised inner brows, tear tracks on the cheeks and downturned mouth corners"],
  ["laugh", "Laugh", "an open laugh with lifted cheeks, creases beside the eyes and visible upper teeth"],
  ["pout", "Pout", "slightly protruding lips and a light crease between the brows"],
  ["wink", "Wink", "one eyelid closed, the other eye open, with a slight asymmetric smile"],
  ["startled-still", "Wide-eyed surprise", "raised brows, widened eyes and a lightly dropped jaw"],
]]);

const PRESETS = GROUPS.flatMap(([translate, , rows]) => rows.map(([, label, prompt]) => ({ translate, label, prompt })));
const button = (label, onclick, props = {}) => el("button", {
  type: "button", class: "mmc-sheet-button", text: t(label), onclick, ...props,
});
const field = (label, control) => {
  const caption = t(label);
  if (!control.libraryButton) return el("label", { class: "mmc-sheet-field" }, [el("span", { text: caption }), control]);
  control.setAttribute("aria-label", caption);
  return el("div", { class: "mmc-sheet-field" }, [
    el("span", { class: "mmc-personal-prompt-field-label" }, [el("span", { text: caption }), control.libraryButton]), control,
  ]);
};

function expressionLabel(prompt) {
  const preset = PRESETS.find(item => item.prompt === prompt);
  return preset ? preset.translate(preset.label) : t("Custom expression");
}

export function sheetExpressionButtonSummary(settings = {}, rowDefaults = DEFAULTS) {
  const mainPhoto = Boolean(settings.expression_refs?.main?.path);
  const mainPrompt = typeof settings.sheet_expression === "string" ? settings.sheet_expression.trim() : "";
  const mainLabel = mainPhoto ? t("Expression reference photo") : mainPrompt ? expressionLabel(mainPrompt) : "";
  const rows = settings.faces === "expressions" ? DEFAULTS.map((fallback, index) => {
    const photo = Boolean(settings.expression_refs?.faces?.[index]?.path);
    const value = settings.expressions?.[index];
    const prompt = (typeof value === "string" && value.trim()) || fallback;
    const isDefault = prompt === fallback || prompt === rowDefaults?.[index];
    return { photo, label: photo ? t("Expression reference photo")
      : isDefault ? t(DEFAULT_LABELS[index]) : expressionLabel(prompt) };
  }) : [];
  const photos = Number(mainPhoto) + rows.filter(row => row.photo).length;
  const summary = [t("Facial expression")];
  if (mainLabel && !mainPhoto) summary.push(mainLabel);
  if (rows.length) summary.push(t("Expression slots: {n}", { n: rows.length }));
  if (photos) summary.push(t("Expression photos: {n}", { n: photos }));
  const details = [];
  if (mainLabel) details.push(`${t("Main sheet")} · ${mainLabel}`);
  if (rows.length) details.push(`${t("Face row")} · ${rows.map(row => row.label).join(" / ")}`);
  const label = summary.join(" · ");
  return { label, detail: details.join("\n") || label, active: Boolean(mainLabel || rows.length) };
}

export function openSheetExpressions(anchor, { settings, mainAvailable, rowAvailable = true, photoAvailable, current, apply, onOpen, onClose,
                                               choosePhoto, uploadPhoto, mediaError }) {
  const originalMain = typeof settings.sheet_expression === "string" ? settings.sheet_expression : "";
  const originalRow = DEFAULTS.map((fallback, index) => typeof settings.expressions?.[index] === "string"
    ? settings.expressions[index] : fallback);
  let mainPrompt = originalMain;
  const rowPrompts = [...originalRow];
  const savedRefs = { main: settings.expression_refs?.main ?? null,
    faces: DEFAULTS.map((_, index) => settings.expression_refs?.faces?.[index] ?? null) };
  const refs = { main: savedRefs.main, faces: [...savedRefs.faces] };
  const photoMode = { main: Boolean(refs.main?.path), faces: refs.faces.map(ref => Boolean(ref?.path)) };
  let target = mainAvailable && settings.faces !== "expressions" ? "main" : "row";
  let slot = 0, closed = false, busy = false;
  let previewClose = null;
  let returnFocus = anchor;
  const lifetime = new AbortController();
  const targets = el("div", { class: "mmc-sheet-expression-targets", role: "group", "aria-label": t("Expression target") });
  const slots = el("div", { class: "mmc-sheet-expression-slots", role: "group", "aria-label": t("Expression slots") });
  const modes = el("div", { class: "mmc-sheet-expression-modes", role: "group", "aria-label": t("Expression source") });
  const controls = el("div", { class: "mmc-sheet-expression-controls" });
  const actions = el("div", { class: "mmc-sheet-expression-actions" });
  const subtitle = el("p", { class: "mmc-sheet-note" });
  const status = el("p", { class: "mmc-sheet-error mmc-sheet-expression-status", role: "status" });

  const usingPhoto = () => target === "main" ? photoMode.main : photoMode.faces[slot];
  const setPhotoMode = value => { if (target === "main") photoMode.main = value; else photoMode.faces[slot] = value; };
  const getRef = () => target === "main" ? refs.main : refs.faces[slot];
  const setRef = value => { if (target === "main") refs.main = value; else refs.faces[slot] = value; };
  const incomplete = () => photoMode.main && !refs.main?.path
    || photoMode.faces.some((mode, index) => mode && !refs.faces[index]?.path);

  function close() {
    if (closed) return;
    closed = true;
    lifetime.abort();
    previewClose?.();
    unmount();
    onClose(close);
    if (returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  }

  function save(useRow = false) {
    if (closed || !current() || busy || (photoAvailable && incomplete())) return;
    const changes = {};
    if (mainPrompt !== originalMain) changes.sheet_expression = mainPrompt;
    if (rowPrompts.some((value, index) => value !== originalRow[index])) changes.expressions = [...rowPrompts];
    const selected = { main: photoMode.main ? refs.main : null, faces: refs.faces.map((ref, index) => photoMode.faces[index] ? ref : null) };
    if (photoAvailable && (selected.main !== savedRefs.main || selected.faces.some((ref, index) => ref !== savedRefs.faces[index]))) {
      changes.expression_refs = selected;
    }
    if (useRow) changes.faces = "expressions";
    close();
    if (Object.keys(changes).length) apply(changes);
  }

  function removePhoto() {
    const selectedRef = getRef(), selectedTarget = target, selectedSlot = slot;
    if (!selectedRef?.path || closed || busy || !current()) return;
    return removeReferenceFiles({
      files: [selectedRef.path], label: t("Reference photo"),
      isCurrent: () => !closed && !busy && current(),
      keepPaths: () => referenceMediaPaths(refs, settings),
      detach: () => {
        if (selectedTarget !== target || selectedSlot !== slot || getRef() !== selectedRef) return false;
        detachPhoto();
      },
    });
  }

  function detachPhoto() {
    setRef(null);
    setPhotoMode(false);
    status.textContent = "";
    const saved = target === "main" ? savedRefs.main : savedRefs.faces[slot];
    if (saved?.path) {
      // Unlink only this saved photo. Other controls and slots still have their own draft changes.
      if (target === "main") savedRefs.main = null;
      else savedRefs.faces[slot] = null;
      const focus = apply({ expression_refs: { main: savedRefs.main, faces: [...savedRefs.faces] } }, { keepOpen: true });
      if (focus) returnFocus = focus;
    }
    render();
    modes.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  async function pick(work) {
    if (closed || busy || !current()) return;
    busy = true;
    status.textContent = "";
    render();
    try {
      const photo = await work();
      if (!closed && current() && photo?.path) setRef({ path: photo.path, crop: photo.crop ?? null });
    } catch (error) {
      if (!closed && current()) status.textContent = mediaError(error.message);
    } finally {
      busy = false;
      if (!closed && current()) render();
    }
  }

  function photoPreview(photo) {
    const caption = t("Expression reference photo");
    const thumb = el("img", { src: viewUrl(photo.path, { preview: true, crop: photo.crop }), alt: caption });
    return previewable(thumb, { title: t("{path} — double-click to view", { path: caption }), open: trigger => {
      if (closed || busy || !current()) return;
      previewClose?.();
      previewClose = openReferencePreview([{ filename: photo.path, kind: "image" }], {
        caption, returnFocus: trigger, large: true, originalImages: true,
        onClose: () => { previewClose = null; },
      });
    } });
  }

  function render() {
    const isMain = target === "main";
    const getPrompt = () => isMain ? mainPrompt : rowPrompts[slot];
    const setPrompt = value => { if (isMain) mainPrompt = value; else rowPrompts[slot] = value; };
    const fallback = isMain ? "" : DEFAULTS[slot];
    const pickTarget = key => {
      const changed = target !== key;
      target = key;
      status.textContent = "";
      render();
      targets.querySelector('[aria-pressed="true"]')?.focus();
      if (changed) revealContent(controls);
    };
    targets.hidden = !mainAvailable || !rowAvailable;
    targets.replaceChildren(...(!targets.hidden ? [["main", "Main sheet"], ["row", "Face row"]].map(([key, label]) =>
      button(label, () => pickTarget(key), { "aria-pressed": key === target, "data-sheet-expression-target": key, disabled: busy })) : []));
    slots.hidden = isMain;
    slots.replaceChildren(...(isMain ? [] : rowPrompts.map((_, index) => button("", () => {
      const changed = slot !== index;
      slot = index;
      status.textContent = "";
      render();
      slots.querySelector('[aria-pressed="true"]')?.focus();
      if (changed) revealContent(controls);
    }, { text: t("Expression {n}", { n: index + 1 }), "aria-pressed": slot === index,
      "data-sheet-expression-slot": String(index + 1), disabled: busy }))));
    subtitle.textContent = t(isMain ? "Use one expression wherever the face is visible in the main sheet."
      : "These four expressions are used in the expression face row, from left to right.");

    const imageMode = photoAvailable && usingPhoto();
    modes.hidden = !photoAvailable;
    modes.replaceChildren(...(photoAvailable ? [[false, "Preset or text"], [true, "Match photo expression"]].map(([mode, label]) =>
      button(label, () => {
        setPhotoMode(mode);
        status.textContent = "";
        render();
        modes.querySelector('[aria-pressed="true"]')?.focus();
        if (imageMode !== mode) revealContent(controls);
      }, { "aria-pressed": imageMode === mode, "data-sheet-expression-mode": mode ? "photo" : "preset", disabled: busy })) : []));
    if (imageMode) {
      const photo = getRef();
      const put = files => {
        if (!files?.length || busy) return;
        const file = files[0];
        if (files.length !== 1 || (file.type && !file.type.startsWith("image/"))) {
          status.textContent = t(files.length !== 1 ? "Choose one reference photo." : "Choose an image file.");
          return;
        }
        void pick(() => uploadPhoto(file));
      };
      const file = el("input", { type: "file", accept: "image/*", hidden: true, onchange: event => put(event.target.files) });
      const picture = el("div", { class: "mmc-sheet-expression-photo" + (photo?.path ? " has-photo" : ""),
        ondragover: event => { if (dragsFiles(event)) { event.preventDefault(); picture.classList.toggle("dragging", !busy); } },
        ondragleave: event => { if (!(event.relatedTarget instanceof Node) || !picture.contains(event.relatedTarget)) picture.classList.remove("dragging"); },
        ondrop: event => { if (dragsFiles(event)) { event.preventDefault(); event.stopPropagation();
          picture.classList.remove("dragging"); put(event.dataTransfer.files); } },
      }, photo?.path ? [photoPreview(photo)]
        : [icon("image", 24), el("span", { text: t("Drop one reference photo") })]);
      controls.replaceChildren(el("div", { class: "mmc-sheet-expression-photo-row" }, [picture,
        el("div", { class: "mmc-sheet-expression-photo-tools" }, [
          el("p", { class: "mmc-sheet-note", text: t("Use only the expression of the face in this photo.") }),
          el("div", { class: "mmc-sheet-buttons" }, [
            button(photo?.path ? "Replace photo" : "Choose photo", () => pick(() => choosePhoto(lifetime.signal)), { disabled: busy }),
            button("Upload photo", () => file.click(), { disabled: busy }),
            ...(photo?.path ? [button("Remove photo", removePhoto, { disabled: busy })] : []),
          ]), file,
        ]),
      ]));
    } else {
      const presetOptions = [{ translate: t, label: isMain ? "Keep the reference expression" : "Default expression", prompt: fallback }, ...PRESETS];
      const presetList = el("div", { class: "mmc-sheet-expression-presets", role: "group", "aria-label": t("Expression preset") });
      const prompt = personalPromptField(getPrompt(), () => {
          setPrompt(prompt.value);
          for (const item of presetList.querySelectorAll("button")) item.setAttribute("aria-pressed", String(item.dataset.prompt === prompt.value));
        }, { rows: 2, limit: 250, personalPromptMode: "image", placeholder: t("Enter an expression prompt"), disabled: busy });
      prompt.dataset.sheetExpressionPrompt = "";
      presetList.replaceChildren(...presetOptions.map((option, index) =>
        button("", event => {
          setPrompt(option.prompt);
          prompt.value = getPrompt();
          for (const item of presetList.querySelectorAll("button")) item.setAttribute("aria-pressed", String(item === event.currentTarget));
        }, { text: option.translate(option.label), title: option.prompt || option.translate(option.label), "data-sheet-expression-preset": index,
          "data-prompt": option.prompt, "aria-pressed": option.prompt === getPrompt() })));
      controls.replaceChildren(presetList, field("Expression prompt", prompt));
    }
    const canUseRow = !isMain && settings.faces !== "expressions";
    actions.replaceChildren(button("Cancel", close), button("Save expressions", () => save(), {
      "data-sheet-expression-save": true, disabled: busy || (photoAvailable && incomplete()), class: "mmc-sheet-button" + (canUseRow ? "" : " primary"),
    }), ...(canUseRow ? [button("Use expression row", () => save(true), {
      "data-sheet-expression-enable": true, disabled: busy || (photoAvailable && incomplete()), class: "mmc-sheet-button primary",
    })] : []));
  }

  const dialog = el("section", { class: "mmc-sheet-photo-menu mmc-sheet-expression-menu", role: "dialog", "aria-modal": true,
    "aria-label": t("Facial expression") }, [el("header", { class: "mmc-sheet-photo-menu-head" }, [
    el("h3", { text: t("Facial expression") }), button("Close", close, { class: "mmc-close", text: "✕", "aria-label": t("Close") }),
  ]), targets, subtitle, slots, modes, controls, status, actions]);
  const overlay = el("div", { class: "mmc-overlay mmc-image-sheet-overlay", onpointerdown: event => {
    if (event.target === overlay) close();
  } }, [dialog]);
  const unmount = mountSheetOverlay(overlay, close);
  onOpen(close);
  render();
  (targets.querySelector('[aria-pressed="true"]') ?? slots.querySelector('[aria-pressed="true"]') ?? dialog.querySelector("button"))?.focus();
}
