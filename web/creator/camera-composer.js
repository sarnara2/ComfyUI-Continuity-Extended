// An isolated camera draft. Only target.apply can change the owning prompt.
import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { PromptBox } from "./prompt.js";
import { unwrapTechniques } from "./technique-syntax.js";
import { openTechniqueTargetPicker } from "./technique-target-picker.js";
import { installTechniqueStyles } from "./technique-styles.js";
import { css as cameraStyles } from "./styles/camera-composer.js";
import { LoraThumbnails } from "./lora-thumbnails.js";
import { loadCameraMedia } from "./camera-media.js";
import { CAMERA_SOURCE, CAMERA_GROUPS, CAMERA_RECIPES, cameraRecipeById,
  cameraConfig, cameraMissingFields, composeCamera } from "./camera-recipes.js";

const pill = (label, onclick, props = {}) => el("button", { type: "button", class: "mmc-pill",
  text: t(label), onclick, ...props });
const note = label => el("p", { class: "mmc-camera-note", text: t(label) });
const read = value => typeof value === "function" ? value() : value;
let activeClose = null;

function installCameraStyles() {
  if (document.getElementById("mmc-camera-composer-styles")) return;
  document.head.appendChild(el("style", { id: "mmc-camera-composer-styles", text: cameraStyles }));
}

/** target is a snapshot-owned adapter supplied by the prompt owner. */
export function openCameraComposer({ target, edit = null } = {}) {
  if (!target || typeof target.apply !== "function") return null;
  activeClose?.();
  installTechniqueStyles();
  installCameraStyles();
  const returnFocus = document.activeElement;
  let config = cameraConfig(edit?.recipe ?? {});
  let selected = cameraRecipeById(config.shot);
  let group = selected.group, query = "";
  let closed = false, applying = false, generated = composeCamera(config), modified = false;
  let unmount = () => {}, closePicker = null;
  const editors = new Set(), drafts = new Map();
  const thumbnails = new LoraThumbnails();
  let mediaMap = new Map(), mediaFailed = false;
  const previousText = edit?.text ?? config.previewText;
  let text = previousText || generated;
  modified = text !== generated;
  const currentBindings = () => {
    try { return (read(target.bindings) ?? []).filter(row => row?.id && typeof row.handle === "string"); }
    catch { return []; }
  };
  const valid = () => {
    try { return !closed && (typeof target.isValid !== "function" || target.isValid()); }
    catch { return false; }
  };
  const blocked = () => {
    if (!valid()) return "This prompt target changed. Reopen the camera composer.";
    try { return target.blockedReason?.() ?? null; }
    catch { return "This prompt target changed. Reopen the camera composer."; }
  };
  const needsAcknowledgement = () => {
    try { return Boolean(target.requiresRefineAcknowledgement?.()); } catch { return true; }
  };
  const previewHooks = () => target.getPreviewHooks?.() ?? {};
  const rich = (getValue, onInput, label) => {
    const hooks = () => previewHooks();
    let box;
    box = new PromptBox({
      // Reuse the reference vocabulary, but the draft owns no attachments.
      getState: () => {
        const state = hooks().getState?.() ?? {};
        const rows = [...(hooks().getPool?.() ?? []), ...(state.assets ?? [])];
        const assets = [...new Map(rows.filter(row => row?.handle && row.filename)
          .map(row => [row.handle, row])).values()];
        return { ...state, assets, prompt: box?.getValue() ?? getValue() };
      },
      getCast: () => hooks().getCast?.() ?? read(target.subjects) ?? [],
      getScreens: () => hooks().getScreens?.() ?? [],
      attachBlocked: () => t("Choose an existing reference tag"),
      onAttach: () => null,
      attachedLabel: () => hooks().attachedLabel?.() ?? t("Attached"),
      placeholder: t("Type a description or @ to cite registered material"),
      onInput,
    });
    box.root.setAttribute("aria-label", t(label));
    box.root.classList.add("mmc-camera-rich");
    box.setValue(getValue());
    return box;
  };
  const previewBox = rich(() => text, value => {
    if (applying || closed) return;
    text = unwrapTechniques(value);
    modified = text !== generated;
    refreshState();
  }, "Editable camera preview");
  const opening = el("input", { type: "text", value: config.opening,
    "aria-label": t("Opening composition"), oninput: event => {
      config.opening = event.currentTarget.value;
      update();
    } });
  previewBox.root.classList.add("mmc-camera-preview");
  const content = el("div", { class: "mmc-camera-content" });
  const status = el("div", { class: "mmc-camera-status", role: "status", "aria-live": "polite" });
  const previewStatus = el("p", { class: "mmc-camera-note", "aria-live": "polite" });
  const acknowledgement = el("input", { type: "checkbox", onchange: refreshState });
  const acknowledgementRow = el("label", { class: "mmc-camera-ack" }, [acknowledgement,
    el("span", { text: t("Use the written prompt for generation and keep existing refinement and translation results") })]);
  const applyButton = pill(edit ? "Save technique chip" : "Add to prompt", apply, { class: "mmc-pill active" });
  const sourceLink = el("a", { href: `${CAMERA_SOURCE}/blob/main/.claude/skills/h3-camera-shots/shots/${selected.id}.md`,
    target: "_blank", rel: "noopener noreferrer", text: t("Source recipe"), class: "mmc-camera-source" });
  const dialog = el("div", { class: "mmc-modal mmc-camera-dialog", role: "dialog", "aria-modal": true,
    "aria-label": t(edit ? "Edit camera technique" : "Camera technique composer"), tabindex: "-1" }, [
    el("div", { class: "mmc-modal-head mmc-camera-head" }, [
      el("div", {}, [el("strong", { text: t(edit ? "Edit camera technique" : "Camera technique composer") }),
        el("p", { class: "mmc-camera-note", text: t("Camera directions for {target}", { target: target.label ?? "" }) })]),
      pill("Close", close, { class: "mmc-close", text: "×", "aria-label": t("Close") }),
    ]), content,
    el("div", { class: "mmc-camera-footer" }, [
      el("span", { class: "mmc-camera-count", text: t("30 camera recipes + 1 experiment note") }),
      pill("Cancel", close), applyButton]),
  ]);
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab" || closePicker) return;
    const controls = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), [contenteditable='true'], a[href]")]
      .filter(node => !node.closest("[hidden]") && node.getClientRects().length);
    if (!controls.length) return;
    const at = controls.indexOf(document.activeElement);
    if (event.shiftKey && at <= 0) { event.preventDefault(); controls.at(-1).focus(); }
    else if (!event.shiftKey && (at < 0 || at === controls.length - 1)) { event.preventDefault(); controls[0].focus(); }
  });
  const overlay = el("div", { class: "mmc-overlay mmc-camera-overlay", onpointerdown: event => {
    if (event.target === overlay && !applying) close();
  } }, [dialog]);

  function close() {
    if (closed) return;
    closed = true;
    closePicker?.();
    thumbnails.close();
    for (const editor of editors) editor.closeMenu();
    editors.clear();
    previewBox.closeMenu();
    unmount();
    if (activeClose === close) activeClose = null;
    if (returnFocus?.isConnected) returnFocus.focus?.({ preventScroll: true });
  }
  function saveDraft() {
    drafts.set(config.shot, { config: cameraConfig({ ...config, previewText: text, generatedText: generated }), text });
  }
  function choose(id) {
    if (applying || id === config.shot) return;
    saveDraft();
    selected = cameraRecipeById(id);
    const previous = drafts.get(id);
    config = previous?.config ?? cameraConfig({ shot: id,
      subjectKind: config.subjectKind,
      values: { subject: config.values.subject },
      bindingSelections: { subject: config.bindingSelections.subject ?? [] },
    });
    generated = composeCamera(config);
    text = previous?.text ?? generated;
    modified = text !== generated;
    previewBox.setValue(text);
    group = selected.group; status.textContent = "";
    paintList(); render();
  }
  function update() {
    const next = composeCamera(config);
    // A manual preview is an authored draft. Control changes never silently
    // replace it; the explicit refresh control performs that replacement.
    if (!modified) { text = next; previewBox.setValue(text); }
    generated = next;
    refreshState();
  }
  function staleSelection() {
    const rows = currentBindings();
    for (const [key, selectedRows] of Object.entries(config.bindingSelections)) {
      for (const selectedRow of selectedRows) {
        const used = new RegExp(`@${selectedRow.handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_-])`).test(`${config.values[key] ?? ""}\n${text}`);
        if (used && !rows.some(row => row.id === selectedRow.id && row.handle === selectedRow.handle)) return true;
      }
    }
    return false;
  }
  function refreshState() {
    const reason = blocked(), missing = cameraMissingFields(config);
    applyButton.disabled = applying || Boolean(reason) || selected.informational || !text.trim()
      || missing.length > 0 || staleSelection() || needsAcknowledgement() && !acknowledgement.checked;
    applyButton.textContent = t(applying ? "Applying…" : edit ? "Save technique chip" : "Add to prompt");
    acknowledgementRow.hidden = !needsAcknowledgement();
    previewBox.root.contentEditable = String(!applying);
    opening.disabled = applying;
    for (const editor of editors) {
      editor.root.contentEditable = String(!applying);
    }
    previewStatus.textContent = t(modified ? "Your preview edits are preserved. Refresh from controls only when you want to replace them."
      : "The preview follows your controls. You can edit it directly before applying.");
    if (reason) status.textContent = t(reason);
    else if (staleSelection()) status.textContent = t("A selected reference is no longer available. Choose the target again.");
    else if (missing.length) status.textContent = t("Complete these fields: {fields}", { fields: missing.map(field => t(field.label)).join(", ") });
    else if (!applying) status.textContent = "";
    sourceLink.href = `${CAMERA_SOURCE}/blob/main/.claude/skills/h3-camera-shots/shots/${selected.id}.md`;
  }
  function control(label, children) {
    return el("section", { class: "mmc-camera-control" }, [el("strong", { text: t(label) }), ...children]);
  }
  function selectControl(label, options, chosen, change) {
    return control(label, [el("div", { class: "mmc-camera-choices" }, options.map(([id, name]) =>
      pill(name, () => { if (!applying) change(id); }, { "aria-pressed": String(chosen === id) })))]);
  }
  function inputField(field) {
    if (field.type === "choice") return selectControl(field.label, field.options, config.values[field.key], value => {
      config.values[field.key] = value; update(); render();
    });
    const key = field.key;
    let lastSpot = null;
    const editor = rich(() => config.values[key] ?? "", value => {
      config.values[key] = unwrapTechniques(value); update();
    }, field.label);
    editors.add(editor);
    const setInput = value => { config.values[key] = unwrapTechniques(value); editor.setValue(value); update(); };
    const remember = () => { lastSpot = editor.captureInsertion(); };
    editor.root.addEventListener("keyup", remember);
    editor.root.addEventListener("pointerup", remember);
    const picker = pill("Choose by tag", () => {
      if (applying || closed) return;
      closePicker?.();
      editor.closeMenu(); previewBox.closeMenu();
      const original = editor.getValue(), originalShot = config.shot;
      const current = currentBindings();
      const found = [...original.matchAll(/@(?:[A-Za-z]+-\d+(?::[a-z]+)?|[A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_-])/g)];
      const pure = !original.trim() || found.length > 0 && !original.replace(/@(?:[A-Za-z]+-\d+(?::[a-z]+)?|[A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_-])/g, "").replace(/\band\b|[\s,]/g, "");
      const selectedIds = pure ? found.map(match => current.find(row => row.handle === match[0].slice(1).split(":")[0])?.id).filter(Boolean) : [];
      const spot = lastSpot ?? editor.captureInsertion();
      closePicker = openTechniqueTargetPicker({
        getBindings: () => valid() && config.shot === originalShot ? currentBindings() : [],
        selectedIds, allowEmpty: pure, returnFocus: picker,
        onClose: () => { closePicker = null; },
        onSelect: chosen => {
          if (closed || applying || !valid() || config.shot !== originalShot || !editor.root.isConnected || editor.getValue() !== original) return false;
          const joined = chosen.map(row => found.find(match => match[0].slice(1).split(":")[0] === row.handle)?.[0] ?? `@${row.handle}`).join(", ");
          if (pure) setInput(joined);
          else {
            if (!joined) return false;
            const at = Math.max(0, Math.min(original.length, spot?.start ?? original.length));
            const before = original.slice(0, at), after = original.slice(at);
            setInput(before + (before && !/\s$/.test(before) ? " " : "") + joined + (after && !/^\s/.test(after) ? " " : "") + after);
          }
          config.bindingSelections[key] = chosen.map(({ id, handle }) => ({ id, handle }));
          refreshState();
          return true;
        },
      });
    }, { "aria-haspopup": "dialog", onpointerdown: event => { if (event.button === 0) { remember(); event.preventDefault(); } } });
    const row = control(field.label, [editor.root,
      el("div", { class: "mmc-camera-field-footer" }, [picker,
        el("span", { class: "mmc-camera-note", text: t(field.required ? "Required" : "Optional") })])]);
    row.dataset.cameraField = key;
    return row;
  }
  function evidence() {
    const children = [el("strong", { text: t("Source observations") }), note(selected.evidence),
      ...selected.notes.map(note)];
    if (selected.frames) children.push(note(selected.frames === 192
      ? "The source used 192 frames at 24 fps, about 8 seconds. This does not change your segment duration."
      : "The source used 124 frames at 24 fps, about 5.2 seconds. This does not change your segment duration."));
    const duration = Number(read(target.duration));
    if (selected.frames === 192 && duration > 0 && duration < 8) children.push(note("This segment is shorter than the source example. Several ordered phases may need more time."));
    if (config.subjectKind !== "person") children.push(note("The source tested people. Animal, bird and object wording is an unverified adaptation, not a restriction on your target."));
    if (config.values.direction === "left" || config.values.rotation === "clockwise") children.push(note("This mirrored direction was not tested in the source examples."));
    return el("aside", { class: "mmc-camera-advice" }, children);
  }
  const list = el("div", { class: "mmc-camera-recipe-list", "aria-label": t("Choose technique") });
  const search = el("input", { type: "search", class: "mmc-search", placeholder: t("Search camera techniques"),
    "aria-label": t("Search camera techniques"), value: query, oninput: () => { query = search.value; paintList(); } });
  const groups = el("div", { class: "mmc-camera-groups", "aria-label": t("Camera technique categories") });
  const mediaNote = note("Motion examples show the camera idea, not the output of this recipe.");
  const catalog = el("section", { class: "mmc-camera-catalog" }, [search, groups, list, mediaNote]);
  const workspace = el("section", { class: "mmc-camera-workspace", "aria-label": t("Compose camera technique") });
  content.append(catalog, workspace);
  function paintList() {
    if (closed) return;
    thumbnails.release(list);
    groups.replaceChildren(...CAMERA_GROUPS.map(row => pill(row.label, () => {
      group = row.id; query = ""; search.value = ""; paintList();
    }, { "aria-pressed": String(!query.trim() && group === row.id), "data-camera-group": row.id })));
    const needle = query.trim().toLocaleLowerCase();
    const matches = CAMERA_RECIPES.filter(row => (!needle ? row.group === group
      : `${row.id} ${row.name} ${t(row.name)} ${t(row.description)}`.toLocaleLowerCase().includes(needle)));
    list.replaceChildren(...(matches.length ? matches.map(row => {
      const media = mediaMap.get(row.id);
      const frame = el("span", { class: "mmc-camera-thumb", "aria-hidden": "true" }, [icon("video", 24)]);
      if (media) {
        const visual = thumbnails.create(media.video ? "video" : "image", media.video ?? media.thumbnail, { root: overlay });
        if (media.video) {
          visual.poster = media.thumbnail;
          visual.addEventListener("error", () => {
            if (closed || !frame.isConnected || !frame.contains(visual)) return;
            thumbnails.release(visual); visual.remove();
            const fallback = thumbnails.create("image", media.thumbnail, { root: overlay });
            frame.insertBefore(fallback, frame.firstChild); thumbnails.sync();
          }, { once: true });
        }
        frame.append(visual, el("span", { class: "mmc-camera-media-label", text: t(media.similar ? "Similar motion" : "Motion example") }));
      } else frame.append(el("span", { class: "mmc-camera-media-label", text: t(mediaFailed ? "Example unavailable" : "Camera direction") }));
      return el("button", { type: "button", class: "mmc-camera-recipe", "aria-pressed": String(row.id === selected.id),
        "data-camera-recipe": row.id, onclick: () => choose(row.id) }, [frame,
        el("strong", { text: t(row.name) }), el("span", { class: "mmc-camera-recipe-caption", text: t(row.description) })]);
    }) : [note("No matching camera techniques.")]));
    thumbnails.sync();
  }
  function render() {
    for (const editor of editors) editor.closeMenu();
    editors.clear();
    previewBox.closeMenu();
    const heading = el("div", { class: "mmc-camera-selected" }, [
      el("div", { class: "mmc-camera-selected-head" }, [el("strong", { text: t(selected.name) }),
        el("span", { class: "mmc-camera-evidence", text: t(selected.evidence) })]), note(selected.description),
    ]);
    const details = el("details", { class: "mmc-camera-source-notes" }, [
      el("summary", { text: t("Notes & source") }), evidence(), sourceLink,
    ]);
    if (selected.informational) {
      workspace.replaceChildren(heading, evidence(), status, pill("Use 360 orbit instead", () => choose("orbit-360")));
    } else {
      if (opening.value !== config.opening) opening.value = config.opening;
      const fields = el("div", { class: "mmc-camera-fields" }, selected.fields.map(inputField));
      const form = el("div", { class: "mmc-camera-form" }, [inputField({ key: "subject", label: "Camera target", type: "target", required: true }),
        selectControl("Target kind", [["person", "Person"], ["animal", "Animal"], ["bird", "Bird"], ["object", "Object"]], config.subjectKind, value => { config.subjectKind = value; update(); render(); }),
        control("Opening composition", [opening, note("Opening framing is part of the camera request; it does not replace your existing prompt fields.")]),
        ...(selected.fields.length ? [fields] : []),
      ]);
      if (selected.modifiers) form.append(el("div", { class: "mmc-camera-modifiers" }, [
        selectControl("Motion amplitude", [["default", "Recipe default / unspecified"], ["small", "Small"], ["large", "Large"]], config.amplitude, value => { config.amplitude = value; update(); render(); }),
        selectControl("Motion speed", [["default", "Recipe default / unspecified"], ["slow", "Slow"], ["fast", "Fast"]], config.speed, value => { config.speed = value; update(); render(); }),
      ]));
      const preview = el("section", { class: "mmc-camera-preview-panel" }, [
        el("div", { class: "mmc-camera-preview-head" }, [el("strong", { text: t("Editable camera preview") }),
          pill("Refresh preview from controls", () => { if (!applying) { generated = composeCamera(config); text = generated; modified = false; previewBox.setValue(text); refreshState(); } })]),
        previewBox.root, previewStatus,
      ]);
      workspace.replaceChildren(heading,
        el("div", { class: "mmc-camera-requirements" }, selected.requirements.map(note)), form, acknowledgementRow, preview, status, details);
    }
    refreshState();
  }
  async function apply() {
    if (applying || selected.informational) return;
    const reason = blocked();
    if (reason) { status.textContent = t(reason); return; }
    if (cameraMissingFields(config).length || staleSelection() || !text.trim()) { refreshState(); return; }
    if (needsAcknowledgement() && !acknowledgement.checked) return;
    const approved = { item: { id: `camera/${selected.id}`, title: t(selected.name) }, text,
      recipe: cameraConfig({ ...config, previewText: text, generatedText: generated }),
      allowRefined: acknowledgement.checked, ...(edit?.instance ? { instance: edit.instance } : {}) };
    applying = true; refreshState();
    let failure = "";
    for (const control of dialog.querySelectorAll("button, input, select")) control.disabled = true;
    try {
      const result = await target.apply(approved);
      if (result === false || result?.ok === false) throw new Error(t(result?.reason ?? "The prompt was not changed."));
      close();
    } catch (error) {
      failure = t("Could not apply technique — {error}", { error: error?.message ?? String(error) });
    } finally {
      applying = false;
      if (!closed) {
        for (const control of dialog.querySelectorAll("button, input, select")) control.disabled = false;
        render(); status.textContent = failure || t("The prompt was not changed.");
      }
    }
  }
  paintList(); render();
  unmount = mountOverlay(overlay, () => { if (!applying) close(); });
  loadCameraMedia().then(media => { if (!closed) { mediaMap = media; paintList(); } }, () => {
    if (!closed) { mediaFailed = true; mediaNote.textContent = t("Examples could not be loaded. You can still compose a technique."); paintList(); }
  });
  activeClose = close;
  search.focus({ preventScroll: true });
  return close;
}
