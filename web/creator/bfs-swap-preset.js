import { el, icon, mountOverlay } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { uiLocale } from "./i18n.js";
import { SWAP_FIELDS, swapLabel, composeObjectSwapPrompt, composeSwapPrompt, newSwapRow, normalizeSwapRows } from "./bfs-swap-prompt.js";
import { installSwapPresetStyles } from "./bfs-swap-preset-style.js";
import { openSwapTargetGallery } from "./swap-target-gallery.js";
import { missingProjectReference } from "./project-reference-status.js";
import { tagIndex } from "./state.js";
import { swapText as t } from "./bfs-swap-preset-text.js";

const groups = [
  ["Age and role", ["age", "role"]],
  ["Starting position", ["x", "y", "depth", "order"]],
  ["Hair", ["hairLength", "hairTexture", "hairStyle", "hairColor", "hairColor2", "colorMode"]],
  ["Top", ["top", "topSleeves", "topMaterial", "topColor"]],
  ["Outerwear", ["outer", "outerSleeves", "outerMaterial", "outerColor"]],
  ["Bottoms", ["bottom", "bottomMaterial", "bottomColor"]],
  ["Pose and action", ["pose", "support", "action"]],
];
const fields = new Map(SWAP_FIELDS.map(field => [field.id, field]));
const labelOf = item => swapLabel(item, uiLocale());
const option = (value, text) => el("option", { value, text });
const objectPositionFields = ["x", "y", "depth"];

function fieldValue(row, id) {
  const choice = fields.get(id)?.options.find(item => item.id === row[id]);
  return [choice && labelOf(choice), row.custom?.[id]?.trim()].filter(Boolean).join(" · ");
}

function selectedDetails(row, ids) {
  const parts = [];
  for (const id of ids) {
    if (id === "colorMode") continue;
    let value = fieldValue(row, id);
    if (id === "hairColor" && value && ids.includes("hairColor2") && fieldValue(row, "hairColor2")) {
      const join = row.colorMode === "blend" ? " + " : " / ";
      value += join + fieldValue(row, "hairColor2");
    }
    if (id === "hairColor2" && ids.includes("hairColor") && fieldValue(row, "hairColor")) continue;
    if (value) parts.push(value);
  }
  return parts.join(" · ");
}

const problemText = {
  "invalid-count": "Check the number of people to replace.",
  "missing-tag": "Choose an available cast member or photo for person {n}.",
  "invalid-tag": "Choose an available cast member or photo for person {n}.",
  "missing-source": "Add a distinguishing detail for person {n}.",
  "ambiguous-source": "People {n} and {m} have the same identifying details.",
  "source-tag": "Choose the replacement reference for person {n} using Choose cast or photo.",
  "incompatible-sleeves": "Check the sleeves for person {n}. Choose sleeveless or clear the sleeve length.",
  "incompatible-motion": "Check the pose and action for person {n}. Choose how they appear at the start of the shot.",
};

/** Draft changes belong to this dialog until the owner accepts Apply. */
export function openBfsSwapPreset({ anchor, rows, targets = [], guideTag = "", onApply, onClose, isCurrent = () => true }) {
  return renderSwapComposer({ anchor, rows, targets, guideTag, onApply, onClose, isCurrent, mode:"video" });
}

export function mountSwapComposer(host, { targets = [], mode = "generic", guideTag = "", rows, onInsert, isCurrent = () => true, onError } = {}) {
  return renderSwapComposer({ host, targets, mode, guideTag, rows, onInsert, isCurrent, onError });
}

function renderSwapComposer({ host, anchor, rows, targets, guideTag, onApply, onInsert, onClose, isCurrent, onError, mode }) {
  function reportStaleField() {
    if (host?.isConnected) onError?.(Error(t("The selected field is no longer available.")));
  }
  if (!isCurrent()) { reportStaleField(); onClose?.(); return () => {}; }
  installSwapPresetStyles();
  const choices = targets.filter(target => target.tag && !target.unavailable);
  const initialTag = host ? "" : choices[0]?.tag || "@subject";
  const recipes = {
    person: rows?.length ? normalizeSwapRows(rows, { allowDescription:Boolean(host) }) : [newSwapRow(initialTag)],
    object: [{ source:"", tag:"" }],
  };
  const activeByKind = { person:0, object:0 };
  let kind = "person", draft = recipes.person;
  let active = 0, closed = false, closeTargets = null;
  const opened = new WeakMap();
  const tabs = el("div", { class: "mmc-swap-tabs" });
  const capacity = el("small", { dir: "ltr" });
  const addLabel = el("span");
  const add = el("button", { type: "button", class: "mmc-pill", onclick: () => {
    if (draft.length >= 4) return;
    const unused = choices.find(target => !draft.some(row => row.tag === target.tag));
    const tag = host ? "" : unused?.tag ?? "";
    draft.push(kind === "object" ? { tag, source:"" } : newSwapRow(tag));
    selectPerson(draft.length - 1);
  } }, [icon("plus", 13), addLabel, capacity]);
  const remove = el("button", { type: "button", class: "mmc-pill mmc-swap-remove", onclick: () => {
      if (draft.length <= 1) return;
      draft.splice(active, 1);
      selectPerson(Math.min(active, draft.length - 1));
    } }, [icon("trash", 14)]);
  const targetLabel = el("strong");
  const targetBar = el("nav", { class: "mmc-swap-targets" }, [targetLabel, tabs, add]);
  const kindBar = host && el("div", { class:"mmc-swap-kinds", role:"group", "aria-label":t("Swap type") },
    ["person","object"].map(value => el("button", { class:"mmc-pill", type:"button", "data-swap-kind":value,
      "aria-pressed":value === kind, text:t(value === "person" ? "Person swap" : "Object swap"), onclick:() => {
        if (kind === value) return;
        closeTargets?.();
        activeByKind[kind] = active;
        kind = value;
        draft = recipes[kind];
        active = activeByKind[kind];
        for (const button of kindBar.children) button.setAttribute("aria-pressed", String(button.dataset.swapKind === kind));
        drawTabs();
        drawEditor();
        editor.scrollTop = 0;
        revealContent(editor);
      } })));
  const editor = el("div", { class: "mmc-swap-edit" });
  const mapping = el("div", { class: "mmc-swap-mappings" });
  const english = el("p", { class: "mmc-swap-english", lang: "en", dir: "ltr" });
  const messages = el("div", { class: "mmc-swap-messages", "aria-live": "polite" });
  const preview = el("section", { class: "mmc-swap-preview", "aria-label": t("Swap preview") }, [
    el("h3", { text: t("Swap preview") }), mapping, el("h3", { text: t(host ? "Composed prompt" : "English prompt") }), english, messages,
  ]);
  function compose() {
    const build = kind === "object" ? composeObjectSwapPrompt : composeSwapPrompt;
    return build(draft, { medium:mode, allowDescription:Boolean(host), guideTag });
  }
  function tagAvailable(tag) {
    return choices.some(target => target.tag === tag && target.filename && !missingProjectReference(target.filename));
  }
  function hasReplacement(row) {
    return row.tag ? tagAvailable(row.tag) : Boolean(host && row.replacement?.trim());
  }
  function tagChip(tag) {
    const handle = tag.slice(1);
    const target = targets.find(item => item.tag === tag);
    const missing = tag !== guideTag && !tagAvailable(tag);
    return el("span", { class:`mmc-ref mmc-tag-${tagIndex(handle)}${missing ? " mmc-ref-missing" : ""}`,
      "data-handle":handle, text:tag, dir:"ltr", title:target?.label });
  }
  function submit(insertion) {
    if (closed) return;
    if (!isCurrent()) { reportStaleField(); close(); return; }
    const result = compose();
    if (!result.text || result.issues.length || !draft.every(hasReplacement)) { refreshPreview(); return; }
    if (host) {
      try { onInsert?.({mode:insertion, text:result.text}); }
      catch (error) { if (onError) onError(error); else throw error; }
    } else if (onApply(draft, result.text) !== false) close();
  }
  const apply = el("button", { type:"button", class:"mmc-pill mmc-swap-apply", "data-insert-mode":host ? "text" : undefined,
    text:t(host ? "Insert as text" : "Apply to card"), onclick:() => submit("text") });
  const chip = host && el("button", { type:"button", class:"mmc-pill", "data-insert-mode":"chip",
    text:t("Insert as chip"), onclick:() => submit("chip") });
  const cancel = el("button", { type: "button", class: "mmc-pill", text: t("Cancel"), onclick: close });
  const closeButton = el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"), onclick: close }, [icon("close", 14)]);
  const body = el("div", { class:"mmc-swap-body" }, [editor, preview]);
  const dialog = host ? el("section", { class:"mmc-swap-room mmc-swap-embedded", "aria-label":t("Swap preset") }, [
    kindBar, targetBar, body, el("footer", { class:"mmc-swap-foot" }, [apply, chip]),
  ]) : el("section", { class: "mmc-modal mmc-swap-room", role: "dialog", "aria-modal": true,
    "aria-label": t("Swap preset"), onkeydown: event => {
      if (event.key !== "Tab") return;
      const last = apply.disabled ? cancel : apply;
      if (event.shiftKey && document.activeElement === closeButton) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); closeButton.focus(); }
    } }, [
    el("header", { class: "mmc-swap-head" }, [
      el("div", { class: "mmc-swap-title" }, [icon("sliders", 18), el("h2", { text: t("Swap preset") })]), closeButton,
    ]),
    targetBar,
    body,
    el("footer", { class: "mmc-swap-foot" }, [cancel, apply]),
  ]);
  let unmount;
  if (host) {
    host.append(dialog);
    unmount = () => dialog.remove();
  } else {
    const overlay = el("div", { class:"mmc-overlay", onpointerdown:event => { if (event.target === overlay) close(); } }, [dialog]);
    unmount = mountOverlay(overlay, close, { abovePopovers:true });
  }
  const observer = new MutationObserver(() => {
    if (!dialog.isConnected) close();
    else if (!host && !isCurrent()) close();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  function close() {
    if (closed) return;
    closed = true;
    observer.disconnect();
    closeTargets?.();
    unmount();
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    onClose?.();
  }

  function issueMessage(code) {
    if (host) {
      if (["missing-tag","missing-replacement","invalid-tag"].includes(code)) return "Choose an available reference or describe a replacement for item {n}.";
      if (code === "invalid-replacement" || code === "source-tag") return "Select tagged references using the picker.";
      if (code === "ambiguous-replacement") return "Choose a reference or enter a description for item {n}.";
      if (kind === "object") {
        if (code === "missing-source") return "Describe original object {n}.";
        if (code === "ambiguous-source") return "Add a distinguishing detail for objects {n} and {m}.";
        return "Check the details for object {n}.";
      }
    }
    return problemText[code] ?? "Check the details for person {n}.";
  }

  function refreshPreview() {
    const result = compose();
    if (result.text) {
      english.replaceChildren(...result.text.split(/(@[A-Za-z][\w-]*)/gu).map(part => part.startsWith("@") ? tagChip(part) : part));
    } else {
      english.textContent = t(host ? "Choose the original and its replacement to preview the prompt." : "Choose each original person and replacement tag to preview the prompt.");
    }
    english.lang = result.text ? "en" : uiLocale();
    english.classList.toggle("mmc-swap-hint", !result.text);
    const unavailable = draft.filter(row => row.tag && !tagAvailable(row.tag));
    apply.disabled = !result.text || Boolean(result.issues.length || unavailable.length) || !draft.every(hasReplacement) || Boolean(host && !onInsert);
    if (chip) chip.disabled = apply.disabled;
    mapping.replaceChildren(...draft.map((row, index) => {
      const summary = kind === "object" ? [row.source, selectedDetails(row, objectPositionFields)].filter(Boolean).join(" · ") || t("Original object")
        : selectedDetails(row, [...fields.keys()]) || t(draft.length === 1 ? "Person" : "Choose an identifying detail");
      return el("div", { class: "mmc-swap-map", "data-active": index === active ? "true" : "false" }, [
        el("span", { text: summary }), el("span", { text: "→", "aria-hidden": true }),
        row.tag ? tagChip(row.tag) : el("bdi", {text:row.replacement || t("Not selected")}),
      ]);
    }));
    const notices = result.issues.map(issue => el("p", { class: "problem",
      text: t(issueMessage(issue.code), { n: issue.row + 1, m: issue.other + 1 }) }));
    if (!notices.length) {
      const used = new Map();
      draft.forEach((row, index) => {
        if (!row.tag) return;
        if (used.has(row.tag)) notices.push(el("p", { text: t(kind === "object" ? "Items {n} and {m} use the same replacement tag." : "People {n} and {m} use the same replacement tag.",
          { n: used.get(row.tag) + 1, m: index + 1 }) }));
        else used.set(row.tag, index);
      });
    }
    for (const row of unavailable) notices.push(el("p", { class: "problem",
      text: t(host ? "Choose an available reference or describe a replacement for item {n}." : "Choose an available cast member or photo for person {n}.", { n: draft.indexOf(row) + 1 }) }));
    // Unchanged warnings stay quiet while typing in another field.
    if (notices.map(node => node.textContent).join("\n") !== [...messages.children].map(node => node.textContent).join("\n")) {
      messages.replaceChildren(...notices);
    }
    for (const section of editor.querySelectorAll("[data-detail-group]")) {
      const ids = groups[Number(section.dataset.detailGroup)][1];
      section.querySelector("summary span").textContent = selectedDetails(draft[active], ids);
    }
    const secondColor = editor.querySelector('[data-field="hairColor2"]');
    const colorMode = editor.querySelector('[data-field="colorMode"]');
    if (secondColor && colorMode) {
      const row = draft[active];
      secondColor.hidden = !fieldValue(row, "hairColor") && !fieldValue(row, "hairColor2");
      colorMode.hidden = !fieldValue(row, "hairColor") || !fieldValue(row, "hairColor2");
    }
  }

  function makeField(row, id, title) {
    const field = fields.get(id), label = title || labelOf(field);
    const select = el("select", { "aria-label": label, onchange: () => {
      if (select.value) row[id] = select.value; else delete row[id];
      refreshPreview();
    } }, [...(["colorMode", "person"].includes(id) ? [] : [option("", t("Not selected"))]),
      ...field.options.map(item => option(item.id, labelOf(item)))]);
    select.value = row[id] || (id === "colorMode" ? "either" : id === "person" ? "person" : "");
    if (kind === "object") {
      return el("label", { class:"mmc-swap-field", "data-field":id }, [el("span", {class:"mmc-swap-field-label", text:label}), select]);
    }
    const customLabel = t("Custom {field}", { field: labelOf(field) });
    const custom = el("input", { type: "text", autocomplete: "off", "aria-label": customLabel,
      placeholder: t("Enter a detail (English recommended)"), value: row.custom?.[id] ?? "", hidden: !row.custom?.[id],
      oninput: () => {
        row.custom ??= {};
        if (custom.value) row.custom[id] = custom.value; else delete row.custom[id];
        refreshPreview();
      } });
    const toggle = el("button", { type: "button", class: "mmc-swap-custom-toggle", title: customLabel,
      "aria-label": customLabel, "aria-expanded": !custom.hidden, onclick: () => {
        custom.hidden = !custom.hidden;
        toggle.setAttribute("aria-expanded", String(!custom.hidden));
        if (!custom.hidden) { revealContent(custom); custom.focus(); }
      } }, [icon("edit", 11), t("Add a detail")]);
    return el("div", { class: "mmc-swap-field", "data-field": id }, [
      el("div", { class: "mmc-swap-field-label" }, [el("span", { text: label }), toggle]), select, custom,
    ]);
  }

  function referenceField(row) {
    const label = t(host ? "Replacement" : "Replace with");
    const caption = el("span");
    const description = host && el("input", { type:"text", autocomplete:"off", value:row.replacement ?? "",
      "aria-label":t("Replacement description"), placeholder:t("Describe the replacement (English recommended)"),
      oninput:() => {
        if (description.value) {
          row.replacement = description.value;
          row.tag = "";
        } else delete row.replacement;
        paint();
        refreshPreview();
      } });
    const clear = host && el("button", { type:"button", class:"mmc-pill mmc-swap-clear-ref", title:t("Clear selected reference"),
      "aria-label":t("Clear selected reference"), onclick:() => {
        row.tag = "";
        paint(); refreshPreview(); description.focus();
      } }, [icon("close",12)]);
    const pick = el("button", { type: "button", class: "mmc-swap-target-picker", "aria-haspopup": "dialog",
      "aria-expanded": false, "aria-label": t("Choose cast or photo"), disabled:Boolean(host && !targets.length), onclick: () => {
        if (closeTargets) return;
        if (!isCurrent()) { reportStaleField(); close(); return; }
        pick.setAttribute("aria-expanded", "true");
        closeTargets = openSwapTargetGallery({ anchor: pick, targets, selected: row.tag,
          isCurrent: () => !closed && draft[active] === row && pick.isConnected && (Boolean(host) || isCurrent()),
          onSelect: target => {
            if (closed || draft[active] !== row || !choices.includes(target)) return false;
            if (!isCurrent()) { reportStaleField(); close(); return false; }
            row.tag = target.tag;
            if (description) { delete row.replacement; description.value = ""; }
            paint(); refreshPreview();
            return true;
          },
          onClose: () => { closeTargets = null; pick.setAttribute("aria-expanded", "false"); },
        });
      } }, [icon("folder", 14), caption, icon("chevron", 12)]);
    function paint() {
      const selected = choices.find(target => target.tag === row.tag);
      caption.textContent = selected ? [selected.tag, selected.label !== selected.tag && selected.label].filter(Boolean).join(" · ")
        : row.tag || t("Choose cast or photo");
      pick.title = caption.textContent;
      if (clear) clear.hidden = !row.tag;
    }
    paint();
    return el("div", { class: "mmc-swap-field", "data-field": "tag" }, [
      el("div", { class: "mmc-swap-field-label", text: label }), host
        ? el("div", {class:"mmc-swap-reference-row"}, [pick, clear]) : pick,
      description && el("label", {class:"mmc-swap-replacement-description", "data-field":"replacement"}, [
        el("span", {class:"mmc-swap-hint", text:t("Or describe the replacement")}), description,
      ]),
    ]);
  }
  function drawEditor() {
    const row = draft[active];
    if (kind === "object") {
      const source = el("input", { type:"text", autocomplete:"off", value:row.source ?? "", "aria-label":t("Original object"),
        placeholder:t("Describe the object in the original"), oninput:() => { row.source = source.value; refreshPreview(); } });
      const position = objectPositionFields.map(id => makeField(row, id));
      editor.replaceChildren(el("div", {class:"mmc-swap-pair"}, [
        el("label", {class:"mmc-swap-field", "data-field":"source"}, [el("span", {class:"mmc-swap-field-label", text:t("Original object")}), source]),
        referenceField(row),
      ]), el("h3", {text:t("Object position (optional)")}), el("div", {class:"mmc-swap-grid mmc-swap-object-position"}, position));
      refreshPreview();
      return;
    }
    const openGroups = opened.get(row) || new Set();
    opened.set(row, openGroups);
    const sections = groups.map(([heading, ids], index) => {
      const grid = el("div", { class: "mmc-swap-grid" }, ids.map(id => makeField(row, id)));
      const details = el("details", { class: "mmc-swap-group", "data-detail-group": index, open: openGroups.has(index),
        ontoggle: () => {
          if (!details.isConnected || !editor.contains(details)) return;
          if (details.open) { openGroups.add(index); revealContent(grid); }
          else openGroups.delete(index);
        } }, [el("summary", {}, [el("strong", { text: t(heading) }), el("span"), icon("chevron", 14)]), grid]);
      return details;
    });
    editor.replaceChildren(el("div", { class: "mmc-swap-pair" }, [
      makeField(row, "person", t(mode === "video" ? "Person in the guide video" : "Original person")), referenceField(row),
    ]), el("h3", { text: t("Optional identifying details") }),
    el("p", { class: "mmc-swap-hint", text: t("Choose only the details you need to identify this person.") }), ...sections);
    refreshPreview();
  }
  function drawTabs() {
    targetLabel.textContent = t(kind === "object" ? "Objects to replace" : "People to replace");
    targetBar.setAttribute("aria-label", targetLabel.textContent);
    addLabel.textContent = t(kind === "object" ? "Add object" : "Add person");
    tabs.replaceChildren(...draft.map((row, index) => {
      const label = t(kind === "object" ? "Object {n}" : "Person {n}", {n:index + 1});
      const tab = el("button", { class: "mmc-pill mmc-swap-tab", type: "button",
        "aria-pressed": index === active, text: label, onclick: () => {
          if (active !== index) selectPerson(index);
        } });
      if (index !== active || draft.length === 1) return tab;
      remove.title = label + " · " + t(kind === "object" ? "Remove this object" : "Remove this person");
      remove.setAttribute("aria-label", remove.title);
      return el("span", { class: "mmc-swap-person-actions", role: "group", "aria-label": label }, [tab, remove]);
    }));
    add.disabled = draft.length >= 4;
    capacity.textContent = draft.length + "/4";
  }
  function selectPerson(index) {
    active = index;
    drawTabs();
    drawEditor();
    editor.scrollTop = 0;
    revealContent(editor);
    tabs.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  drawTabs();
  drawEditor();
  if (!host) tabs.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  return close;
}
