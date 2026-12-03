import { closeOwnedPopovers, el, icon, mountOverlay } from "./dom.js";
import { t, watchUiLocale } from "./i18n.js";
import { restrictionNote } from "./option-notes.js";
import { PromptBox } from "./prompt.js";
import { personalPromptButton } from "./personal-prompt-insert.js";
import { openDialogueComposer, openNonverbalComposer } from "./dialogue-composer.js";
import { composerButton, openSavedPromptChip, openTargetExpression } from "./technique-controls.js";
import { pieceFamily } from "./state.js";
import { techniqueContext } from "./technique-context.js";
import { serializeTechnique } from "./technique-syntax.js";
import { openEnvironmentComposer } from "./environment-composer.js";
import { openScreenTextComposer } from "./screen-text-composer.js";
import { normalizeSpeechRangeMap, writeSpeechRanges } from "./speech-ranges.js";

const FIELDS = {
  prompt: "Individual global prompts",
  soundscape: "Overall soundscape",
  music: "Non-diegetic music",
};
const FIELD_KEYS = Object.keys(FIELDS);
export const SHARED_PASS_NOTE = "Card prompt overrides require a separate generation pass for each card.";
const LOCKED_NOTE = "This card is locked and cannot be edited.";

// The Timeline's two-press N/A action, scoped to this card field.
function cardAudioAction({ label, getValue, getRanges, setValue, getResults, clearResults, restoreResults }) {
  let armed = null;
  let previous = null;
  let timer = null;
  let disposed = false;
  const message = el("span");
  const undoHost = el("div", { class: "mmc-card-globals-audio-undo", hidden: true, "aria-live": "polite" });
  const cancel = () => {
    armed = null;
    button.classList.remove("armed");
    button.textContent = "N/A";
    button.title = t("Set {field} to N/A", { field: label() });
    button.setAttribute("aria-label", button.title);
  };
  const clearUndo = (restoreFocus = false) => {
    clearTimeout(timer);
    timer = null;
    previous = null;
    if (restoreFocus && undoHost.contains(document.activeElement)) button.focus();
    undoHost.hidden = true;
  };
  const undo = el("button", { class: "mmc-card-globals-action", type: "button", onclick: () => {
    if (!previous || disposed || getValue() !== "N/A") { clearUndo(true); return; }
    const { value, ranges, results, currentResults } = previous;
    if (currentResults !== JSON.stringify(getResults?.())) { clearUndo(true); return; }
    clearUndo(true);
    if (results) restoreResults?.(results);
    setValue(value, ranges);
  } });
  const dismiss = el("button", { class: "mmc-card-globals-action", type: "button", text: "✕",
    onclick: () => clearUndo(true) });
  undoHost.append(message, undo, dismiss);
  const button = el("button", {
    class: "mmc-card-globals-action mmc-card-globals-na", type: "button", text: "N/A",
    onblur: cancel,
    onkeydown: event => {
      if (event.repeat && ["Enter", " "].includes(event.key)) event.preventDefault();
    },
    onpointerleave: event => {
      if (armed && button.closest(".mmc-card-globals-field-head")?.contains(event.relatedTarget)) return;
      cancel();
    },
    onclick: event => {
      event.stopPropagation();
      if (disposed) return;
      if (!armed) {
        const results = getResults?.();
        if (getValue() === "N/A" && !results?.refined && !results?.translation?.enabled) return;
        armed = { value: getValue(), ranges: getRanges(), results, previousResults: JSON.stringify(results) };
        button.classList.add("armed");
        button.textContent = t("Entered content will be deleted and replaced with N/A");
        button.title = button.textContent;
        button.setAttribute("aria-label", `${label()}: ${button.textContent}`);
        return;
      }
      const saved = armed;
      cancel();
      if (getValue() !== saved.value || JSON.stringify(getResults?.()) !== saved.previousResults) return;
      clearUndo();
      previous = saved;
      clearResults?.();
      previous.currentResults = JSON.stringify(getResults?.());
      setValue("N/A");
      message.textContent = t("{field} set to N/A", { field: label() });
      undoHost.hidden = false;
      const expire = () => {
        if (disposed || !previous) return;
        if (undoHost.contains(document.activeElement)) timer = setTimeout(expire, 1000);
        else clearUndo();
      };
      timer = setTimeout(expire, 8000);
    },
  });
  return {
    button, undoHost, cancel,
    edited: () => { cancel(); clearUndo(); },
    dispose: () => { disposed = true; cancel(); clearUndo(); },
    refreshLocale: () => {
      cancel();
      message.textContent = t("{field} set to N/A", { field: label() });
      undo.textContent = t("Undo");
      undo.title = t("Restore only this field's previous text");
      dismiss.title = t("Dismiss");
      dismiss.setAttribute("aria-label", t("Dismiss"));
    },
  };
}

export function cardGlobalControl({ enabled, shared, locked = false, label, onEdit, onToggle }) {
  const name = t(label ?? "Individual global prompts");
  const edit = t(locked ? "Individual global prompts" : "Edit individual global prompts");
  const toggle = t("Use individual global prompts");
  return el("div", { class: "mmc-card-globals-control", role: "group", "aria-label": name }, [
    el("button", {
      class: "mmc-card-globals-edit", type: "button", "aria-haspopup": "dialog",
      "aria-label": label ? name : edit, title: edit, onclick: onEdit,
    }, [icon("edit", 12), name]),
    el("button", {
      class: "mmc-card-globals-toggle", type: "button",
      "aria-label": toggle, "aria-pressed": enabled,
      title: locked ? t(LOCKED_NOTE) : shared ? t(SHARED_PASS_NOTE) : toggle,
      disabled: locked,
      text: t(enabled ? "On" : "Off"), onclick: locked ? null : onToggle,
    }),
  ]);
}

export function openCardGlobalPrompts({ initial, number, shared, locked = false, sources, isCurrent,
  save, onClose, returnFocus, getOwner, getValue, fieldTools, boxForField,
  getFieldResults, clearField, restoreFieldResults, castPiece, onCastCommit }) {
  const saved = { ...initial };
  const originalSpeech = { speech_ranges: normalizeSpeechRangeMap(getOwner?.()?.speech_ranges ?? initial.speech_ranges) };
  const fields = [];
  let closed = false;
  let closeTool = null;
  const current = () => !closed && !locked && isCurrent();
  const value = key => getValue?.(key) ?? saved[key] ?? "";
  const persist = (patch, force = false) => {
    if (!current()) return false;
    const ranges = normalizeSpeechRangeMap(originalSpeech.speech_ranges);
    for (const key of FIELD_KEYS) {
      if (ranges[key]?.text !== (patch[key] ?? value(key))) delete ranges[key];
    }
    const previous = getOwner?.()?.speech_ranges ?? saved.speech_ranges ?? {};
    if (!force && Object.entries(patch).every(([key, text]) => text === value(key))
        && JSON.stringify(ranges) === JSON.stringify(previous)) return true;
    save({ ...patch, speech_ranges: ranges });
    Object.assign(saved, patch, { speech_ranges: ranges });
    return true;
  };
  const close = () => {
    if (closed) return;
    closed = true;
    closeTool?.();
    closeOwnedPopovers(dialog);
    for (const { box, audio, tools } of fields) { audio?.dispose(); tools?.close?.(); box.dispose(); }
    stopLocaleWatch();
    detach();
    onClose();
    returnFocus()?.focus({ preventScroll: true });
  };
  const update = () => {
    for (const { key, clear, tools } of fields) {
      clear.disabled = !current() || !hasContent(key);
      tools?.refresh?.();
    }
    clearAll.disabled = !current() || !FIELD_KEYS.some(hasContent);
  };
  const hasContent = key => {
    const results = getFieldResults?.(key);
    return Boolean(value(key) || results?.refined || results?.translation?.enabled);
  };
  const clearFields = keys => {
    if (!current()) return;
    const patch = {};
    for (const { key, box, audio } of fields) {
      if (!keys.includes(key)) continue;
      audio?.edited();
      if (!hasContent(key)) continue;
      patch[key] = "";
      clearField?.(key);
      box.setValue("");
      delete originalSpeech.speech_ranges[key];
    }
    if (Object.keys(patch).length) persist(patch, true);
    fields.find(({ key }) => key === keys[0])?.box.root.focus();
    update();
  };

  const activeBox = (key, fallback) => boxForField?.(key) ?? fallback;
  const launch = (open) => {
    if (!current()) return;
    closeTool?.();
    const tool = open();
    closeTool = typeof tool === "function" ? tool : tool?.close ?? null;
  };
  const openSpeech = (key, anchor, box, soundOnly, detail = null) => {
    const snapshot = { ...sources.getState(), prompt: box.getValue(), refined: null, translations: null };
    const editor = {
      get state() {
        return current() && (detail || activeBox(key, box) === box)
          && (box.hooks.techniqueLayer !== "original" || value(key) === snapshot.prompt) ? snapshot : null;
      },
      prompt: box,
      castPiece,
      commit: onCastCommit,
      speakerOwner: sources.getState(),
      cardGlobal: true,
    };
    launch(() => soundOnly ? openNonverbalComposer(anchor, editor, detail)
      : openDialogueComposer(anchor, editor, detail));
  };
  const openTechnique = (key, box, kind, edit = null, anchor = box.root) => {
    const original = box.getValue(), point = box.captureInsertion();
    const isValid = () => current() && box.root.isConnected && box.getValue() === original
      && (box.hooks.techniqueLayer !== "original" || value(key) === original)
      && (Boolean(edit) || activeBox(key, box) === box);
    const context = techniqueContext({ ...sources, id: `card-global-${key}`,
      getState: () => ({ ...sources.getState(), prompt: box.getValue() }) });
    const reason = () => isValid() ? "" : t("This prompt target has changed. Reopen the technique library.");
    const target = {
      id: `card-global-${key}`, owner: sources.getState(), kind: "segment", label: t(FIELDS[key]),
      duration: sources.getState().duration_s,
      isValid, blockedReason: reason, getText: () => box.getValue(),
      get bindings() { return context.bindings(); },
      getPreviewHooks: () => context.previewHooks(),
      apply({ item, text, recipe, items }) {
        if (!isValid()) return { ok: false, reason: reason() };
        const entries = items ?? [{ item, text, recipe }];
        if (edit) {
          if (entries.length !== 1) return { ok: false, reason: reason() };
          const [entry] = entries;
          const replacement = serializeTechnique({ id: entry.item?.id ?? edit.id, instance: edit.instance,
            title: entry.item?.title ?? edit.title, text: entry.text, recipe: entry.recipe });
          return { ok: box.replaceTechnique(edit, replacement) };
        }
        const raw = entries.map(entry => serializeTechnique({ id: entry.item?.id, title: entry.item?.title,
          text: entry.text, recipe: entry.recipe })).join(" ");
        if (!raw) return { ok: false };
        const replaceNA = key === "soundscape" && /^n\/a$/i.test(original.trim());
        const at = replaceNA ? 0 : point.start;
        const before = original.slice(0, at), after = replaceNA ? "" : original.slice(at);
        const lead = before && !/\s$/.test(before) ? " " : "";
        const tail = after && !/^\s/.test(after) ? " " : "";
        box.replaceRange({ start: at, end: replaceNA ? original.length : at }, lead + raw + tail);
        return { ok: true };
      },
      remove({ instance }) {
        return { ok: Boolean(isValid() && edit?.instance === instance && box.replaceTechnique(edit, "")) };
      },
    };
    launch(() => {
      if (kind === "screen-text") return openScreenTextComposer({ target, edit });
      if (kind === "environment") return openEnvironmentComposer({ target, edit });
      if (kind === "expression") return openTargetExpression({ anchor, target, edit, piece: castPiece });
      if (edit) return openSavedPromptChip(target, edit);
    });
  };

  const title = el("h2", { id: "mmc-card-globals-title" });
  const headingCard = el("span", { class: "mmc-card-globals-number" });
  const dismiss = el("button", { class: "mmc-close", type: "button", onclick: close }, [icon("close", 16)]);
  const hint = el("p", { class: "mmc-card-globals-hint" });
  const mode = el("p", { class: "mmc-card-globals-hint" });
  const lockNotice = locked ? el("p", { class: "mmc-card-lock-notice", role: "status" }) : null;
  const note = shared ? restrictionNote(t(SHARED_PASS_NOTE)) : null;
  const grid = el("div", { class: "mmc-card-globals-fields" });

  for (const key of FIELD_KEYS) {
    const label = el("span", { id: `mmc-card-globals-${key}` });
    const clear = el("button", { class: "mmc-card-globals-action", type: "button",
      onclick: () => clearFields([key]) });
    const box = new PromptBox({
      ...sources,
      citationOnly: true,
      editableChips: !locked,
      readOnly: locked,
      getState: () => ({ ...sources.getState(), prompt: value(key) }),
      techniqueOwner: sources.getState,
      techniqueLayer: "original",
      techniqueField: key,
      chipSlot: () => originalSpeech,
      onTechniqueEdit: ({ box, technique }) => openTechnique(key, box, technique.recipe?.kind, technique),
      onDialogueEdit: detail => openSpeech(key, detail.box.root, detail.box, false, detail),
      onNonverbalEdit: detail => openSpeech(key, detail.box.root, detail.box, true, detail),
      onInput: text => {
        if (!current()) return;
        fields.find(field => field.key === key)?.audio?.edited();
        persist({ [key]: text });
        update();
      },
    });
    box.root.setAttribute("aria-labelledby", label.id);
    box.setValue(value(key));
    const audio = locked || key === "prompt" ? null : cardAudioAction({
      label: () => t(FIELDS[key]), getValue: () => value(key),
      getRanges: () => box.speechSnapshot(),
      getResults: getFieldResults && (() => getFieldResults(key)),
      clearResults: clearField && (() => current() && clearField(key)),
      restoreResults: restoreFieldResults && (snapshot => current() && restoreFieldResults(key, snapshot)),
      setValue: (text, ranges = []) => {
        if (!current()) return;
        writeSpeechRanges(box, text, ranges ?? []);
        box.setValue(text);
        persist({ [key]: text }, true);
        update();
      },
    });
    const tools = fieldTools?.({ key, box, locked });
    const currentBox = () => activeBox(key, box);
    const speech = (text, glyph, soundOnly) => {
      const button = composerButton(text, () => openSpeech(key, button, currentBox(), soundOnly), glyph);
      return button;
    };
    const composers = locked ? [] : key === "prompt" ? [
      composerButton("Screen text", () => openTechnique(key, currentBox(), "screen-text"), "edit"),
      speech("Dialogue & sounds", "speech", false),
      ...(castPiece && pieceFamily(castPiece) === "h3" ? [
        composerButton("Expression", anchor => openTechnique(key, currentBox(), "expression", null, anchor), "face"),
      ] : []),
      speech("Nonverbal sounds", "audio", true),
    ] : key === "soundscape" ? [
      composerButton("Environment sounds", () => openTechnique(key, currentBox(), "environment"), "audio"),
      speech("Nonverbal sounds", "audio", true),
    ] : [];
    fields.push({ key, label, clear, box, audio, tools });
    grid.append(el("div", { class: `mmc-card-globals-field mmc-prompt-section ${key}` }, [
      el("div", { class: "mmc-card-globals-field-head mmc-tl-section-head", onpointerleave: () => audio?.cancel() }, [
        label, el("div", { class: "mmc-card-globals-field-actions" }, locked
          ? [personalPromptButton(currentBox, { disabled: true })]
          : [...composers, personalPromptButton(currentBox), audio?.button, clear, ...(tools?.actions ?? [])]),
      ]),
      box.root,
      audio?.undoHost,
      ...(tools?.content ?? []),
    ]));
  }

  const clearAll = el("button", { class: "mmc-card-globals-action", type: "button",
    onclick: () => clearFields(FIELD_KEYS) });
  const done = el("button", { class: "mmc-card-globals-action", type: "button", onclick: close });
  const autosave = locked ? null : el("span", { class: "mmc-card-globals-hint" });
  const dialog = el("div", {
    class: "mmc-modal mmc-card-globals-dialog", role: "dialog", "aria-modal": "true",
    "aria-labelledby": title.id,
    onkeydown: event => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const focusable = [...dialog.querySelectorAll("button:not(:disabled), [role='textbox'][tabindex='0'], [contenteditable='true']")]
        .filter(node => node.getClientRects().length
          && (node.matches("[role='textbox']") || !node.closest("[contenteditable='false']")));
      const edge = event.shiftKey ? focusable.at(0) : focusable.at(-1);
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? focusable.at(-1) : focusable.at(0))?.focus();
    },
  }, [
    el("div", { class: "mmc-modal-head" }, [title, headingCard, dismiss]),
    el("div", { class: "mmc-card-globals-body" }, [lockNotice, mode, hint, note, grid]),
    el("div", { class: "mmc-card-globals-footer" }, [
      locked ? null : clearAll,
      el("div", { class: "mmc-card-globals-footer-actions" }, [autosave, done]),
    ]),
  ]);
  const overlay = el("div", {
    class: "mmc-overlay mmc-card-globals-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); },
  }, [dialog]);
  const localize = () => {
    title.textContent = t("Individual global prompts");
    headingCard.textContent = t("Segment {number}", { number });
    dismiss.setAttribute("aria-label", t("Close"));
    dismiss.title = t("Close");
    hint.textContent = t("When enabled, blank fields stay blank; they do not inherit the timeline's values.");
    mode.textContent = t(initial.enabled ? "These global prompts apply only to this card, replacing the timeline's global prompts." : "Off: this card uses the timeline's global prompts. Your individual values remain saved.");
    if (lockNotice) lockNotice.textContent = t(LOCKED_NOTE);
    if (note) note.firstElementChild.textContent = t(SHARED_PASS_NOTE);
    for (const { key, label, clear, audio, tools } of fields) {
      label.textContent = t(FIELDS[key]);
      clear.textContent = t("Clear");
      clear.setAttribute("aria-label", t("Clear {field}", { field: label.textContent }));
      audio?.refreshLocale();
      tools?.refresh?.();
    }
    clearAll.textContent = t("Clear all three");
    done.textContent = t("Close");
    if (autosave) autosave.textContent = t("Saved as you type");
  };
  update();
  localize();
  overlay.refreshLocale = localize;
  const stopLocaleWatch = watchUiLocale(overlay);
  const detach = mountOverlay(overlay, () => {
    const active = fields.find(({ box }) => box.menu);
    if (active) active.box.dismissMenu(false);
    else close();
  });
  fields[0].box.root.focus({ preventScroll: true });
  return close;
}
