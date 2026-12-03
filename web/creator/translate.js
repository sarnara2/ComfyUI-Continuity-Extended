// Literal translations are a separate, saved reading layer. Only the explicit
// generation switch may change which prose reaches the compiler.
import { el, icon, spinner } from "./dom.js";
import { t, watchUiLocale } from "./i18n.js";
import { chosenModel, withRefineOwner } from "./refine.js";
import { run as runJob } from "./queue.js";
import { compiledTagNodes } from "./compiled-tags.js";
import { attachPromptChipLayout } from "./technique-chip-layout.js";
import { personalPromptResultEditor } from "./personal-prompt-insert.js";
import { translationSource } from "./translation-state.js";
import { translationSettings, openTranslationSettings } from "./translation-settings.js";
import { localizeDiagnostic } from "./server-messages.js";
import { sourceSpeechRangeRecord, normalizeSpeechRangeRecord } from "./speech-ranges.js";
import { automaticSpeechRanges } from "./dialogue.js";

export { translationSource } from "./translation-state.js";

const listeners = new WeakMap();
const activities = new WeakMap();
const epochs = new WeakMap();

export function createTranslationActivity() {
  return { busy: false, progress: null, error: null, empty: false, views: new Set() };
}

function notifyActivity(activity) {
  for (const reference of activity.views) {
    const view = reference.deref();
    if (view) view.paint(); else activity.views.delete(reference);
  }
}

function notify(state) {
  const views = listeners.get(state);
  if (!views) return;
  for (const reference of views) {
    const view = reference.deref();
    if (view) view.render(); else views.delete(reference);
  }
}

export function clearTranslations(states) {
  for (const state of new Set(states)) {
    epochs.set(state, (epochs.get(state) ?? 0) + 1);
    delete state.translations;
    notify(state);
  }
}

function readTarget(target, source = "auto") {
  if (target.field === "compiled") return target.read();
  if (target.readSource) return target.readSource(source);
  if (source === "original") return { text: String(target.original?.() ?? target.read().text), kind: "original" };
  if (source === "refined") {
    const value = translationSource(target.state, target.field, target.original?.() ?? "", { source });
    return value?.kind === "refined" ? value : null;
  }
  return target.read();
}

function fresh(target, record) {
  const value = readTarget(target, record.source_mode ?? "auto");
  return value?.text === record.source && value?.kind === record.source_kind;
}

function targetSpeechRecord(target, value) {
  return normalizeSpeechRangeRecord(target.speechRanges?.(value)
    ?? sourceSpeechRangeRecord(target.state, target.field, value.text, value.kind, automaticSpeechRanges), value.text);
}

const empty = text => !String(text ?? "").trim() || /^N\/A$/i.test(String(text).trim());

const ERRORS = new Set([
  "the model returned an empty translation", "the translation changed or dropped protected prompt syntax",
  "the translation invented protected placeholders", "the translation changed handles, tags, dialogue, times or numbers",
  "the model did not return the required translation JSON", "the model returned an invalid translation object",
  "the model returned duplicate translation fields", "choose a model in the translation settings",
]);

/** ComfyUI appends an empty tips line to execution errors. Localize the known
 * error itself rather than trying to match its transport newline verbatim. */
export function translationErrorMessage(error) {
  const raw = String(error?.message ?? error ?? "");
  const text = raw.replace(/\r\n/g, "\n").trim();
  const [first, ...tips] = text.split("\n");
  if (!ERRORS.has(first.trim())) return localizeDiagnostic(raw);
  return [localizeDiagnostic(first.trim()), ...tips.filter(line => line.trim())
    .map(line => localizeDiagnostic(line.trim()))].join("\n");
}

export async function translateTargets(owner, targets, options = {}, jobOptions = {}) {
  const current = translationSettings(), model = chosenModel(current);
  const language = options.language ?? current.language;
  const source = options.source ?? current.source;
  const pending = targets.map((target, index) => {
    const sourceMode = target.field === "compiled" ? "auto" : source;
    const value = readTarget(target, sourceMode);
    return { target, value, sourceMode, id: String(index), prior: target.state.translations?.[target.field],
      speechRecord: value ? targetSpeechRecord(target, value) : null, epoch: epochs.get(target.state) ?? 0 };
  }).filter(({ target, value }) => value && !empty(value.text) && target.isCurrent?.() !== false);
  if (!pending.length) return { count: 0 };
  if (!model) throw new Error(t("Choose a model in the translation settings before translating."));
  return await withRefineOwner(owner, async () => {
    const result = await runJob("/continuity/translate", {
      model, backend: current.backend === "remote" ? "remote" : "local",
      seed: current.seed, temperature: current.temperature,
      max_tokens: current.maxTokens, eject: current.backend === "remote" && current.eject === true,
      language, items: pending.map(({ id, value, speechRecord }) => {
        return { id, text: value.text, ...(speechRecord ? { speech_ranges: speechRecord } : {}) };
      }),
    }, jobOptions);
    if (result?.language !== language || !Array.isArray(result?.items)
        || result.items.length !== pending.length) throw new Error(t("The translator returned an invalid result. No fields were changed."));
    const outputs = new Map();
    for (const item of result.items) {
      if (!item || typeof item.id !== "string" || typeof item.text !== "string" || !item.text.trim()
          || outputs.has(item.id) || !pending.some(row => row.id === item.id)) {
        throw new Error(t("The translator returned an invalid result. No fields were changed."));
      }
      const input = pending.find(row => row.id === item.id);
      const ranges = normalizeSpeechRangeRecord(item.speech_ranges, item.text)
        ?? (input?.speechRecord && item.text === input.value.text ? input.speechRecord : null);
      if (input?.speechRecord && !ranges) {
        throw new Error(t("The translator returned an invalid result. No fields were changed."));
      }
      outputs.set(item.id, { text: item.text, speech_ranges: ranges });
    }
    // Validate the entire reply before storing any field. A late reply cannot
    // resurrect a removed result or land in a different card with the same tag.
    let count = 0;
    for (const { target, value, sourceMode, id, prior, epoch, speechRecord } of pending) {
      const now = readTarget(target, sourceMode);
      if (target.isCurrent?.() === false || now?.text !== value.text || now?.kind !== value.kind
          || (epochs.get(target.state) ?? 0) !== epoch
          || JSON.stringify(targetSpeechRecord(target, now)) !== JSON.stringify(speechRecord)
          || target.state.translations?.[target.field] !== prior) continue;
      target.state.translations ??= {};
      const output = outputs.get(id);
      target.state.translations[target.field] = {
        text: output.text, source: value.text, source_kind: value.kind, source_mode: sourceMode, language, model,
        ...(output.speech_ranges ? { speech_ranges: { [target.field]: output.speech_ranges } } : {}),
      };
      count++; target.changed?.({ generation: prior?.enabled === true }); notify(target.state);
    }
    return { count };
  });
}

export function translateButton({ owner, targets, label = "Translate", className = "mmc-pill", title, context = "field", activity = null }) {
  let closeSettings = null;
  let control, statusObserver = null;
  let state = activity ?? createTranslationActivity(), reference;
  const tool = className.split(/\s+/).includes("mmc-tool");
  const status = el("span", { class: "mmc-translation-status", role: "status", hidden: true });
  const say = message => {
    status.textContent = message; status.hidden = !message;
    statusObserver?.disconnect(); statusObserver = null;
    if (!message || !control?.isConnected) return;
    const row = control.closest(".mmc-rail") ?? control.closest(".mmc-tl-section-head")
      ?? control.closest(".mmc-modal-head") ?? control.closest(".mmc-tl-bar");
    if (row) {
      row.after(status);
      statusObserver = new MutationObserver(() => {
        if (!control.isConnected) { status.remove(); statusObserver.disconnect(); statusObserver = null; }
      });
      statusObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
  };
  const idleLabel = () => typeof label === "function" ? label() : t(label);
  const idleTitle = () => (typeof title === "function" ? title() : title)
    ?? t("Translate the selected text without rewriting its meaning.");
  const text = el("span", { text: idleLabel() }), ring = spinner();
  const button = el("button", { type: "button", class: `${className} mmc-translate-run`,
    title: idleTitle(),
    onclick: async event => {
      event.stopPropagation(); event.preventDefault();
      const holder = typeof owner === "function" ? owner() : owner;
      if (!holder) return;
      if (state.busy || activities.has(holder)) {
        say(t("Another translation is running for this piece. Wait until it finishes.")); return;
      }
      const running = state;
      activities.set(holder, running); closeSettings?.();
      running.busy = true; running.progress = null; running.error = null; running.empty = false;
      notifyActivity(running);
      try {
        const result = await translateTargets(holder, targets(), context === "compiled" ? { source: "auto" } : {}, {
          onProgress: (_fraction, step, total) => {
            running.progress = total ? { step, total } : null; notifyActivity(running);
          },
        });
        running.empty = !result.count;
      } catch (error) {
        running.error = error;
      } finally {
        if (activities.get(holder) === running) activities.delete(holder);
        running.busy = false; running.progress = null; notifyActivity(running);
      }
    },
  }, [...(tool ? [el("span", { class: "mmc-tool-icon" }, [icon("globe")])] : []), text]);
  const more = el("button", { type: "button", class: "mmc-translate-more",
    "aria-label": t("Translation settings"), "aria-haspopup": "dialog", "aria-expanded": "false",
    title: t("Translation settings"), onclick: event => {
      event.stopPropagation(); event.preventDefault();
      if (closeSettings) { closeSettings(); return; }
      more.setAttribute("aria-expanded", "true");
      closeSettings = openTranslationSettings(more, () => {
        closeSettings = null; more.setAttribute("aria-expanded", "false");
      }, { context });
    },
  }, [icon("chevron", 12)]);
  control = el("span", { class: "mmc-translate-control" }, [
    el("span", { class: `mmc-translate-split ${tool ? "tool" : "pill"}` }, [button, more]), status,
  ]);
  const view = { refreshLocale() { this.paint(); }, paint() {
    button.disabled = state.busy; button.classList.toggle("busy", state.busy);
    button.setAttribute("aria-busy", String(state.busy));
    if (state.busy) button.prepend(ring); else ring.remove();
    text.textContent = state.busy ? state.progress
      ? `${t("Translating…")} ${state.progress.step}/${state.progress.total}` : t("Translating…") : idleLabel();
    button.title = idleTitle();
    more.title = t("Translation settings"); more.setAttribute("aria-label", t("Translation settings"));
    say(state.error ? translationErrorMessage(state.error)
      : state.empty ? t("No text to translate, or the source changed.") : "");
  } };
  const bind = next => {
    state.views.delete(reference); state = next;
    reference = new WeakRef(view); state.views.add(reference); view.paint();
  };
  const stopLocaleWatch = watchUiLocale(view);
  control.mmcTranslation = { setActivity: bind, destroy() {
    stopLocaleWatch(); state.views.delete(reference); statusObserver?.disconnect(); statusObserver = null;
    closeSettings?.(); closeSettings = null; status.remove();
  } };
  // Keep the view alive exactly while its DOM control is alive.
  control.mmcTranslationView = view;
  bind(state);
  return control;
}

export class TranslationPanel {
  constructor({ target, canApply = true, createPromptBox = null, readOnly = false }) {
    this.canApply = canApply;
    this.createPromptBox = createPromptBox;
    this.readOnly = readOnly;
    this.prompt = null; this.promptRecord = null;
    this.root = el("div", { class: "mmc-translated", "data-translated-field": target.field, hidden: true });
    this.reference = new WeakRef(this); this.setTarget(target);
  }

  setTarget(target) {
    if (this.target !== target) this.releasePrompt();
    listeners.get(this.listenState)?.delete(this.reference);
    this.target = target; this.listenState = target.state;
    if (!listeners.has(target.state)) listeners.set(target.state, new Set());
    listeners.get(target.state).add(this.reference); this.render();
  }

  render() {
    const target = this.target, record = target.state.translations?.[target.field];
    if (this.promptRecord !== record) this.releasePrompt();
    this.root.hidden = !record || (!this.createPromptBox && !record.text?.trim());
    if (this.root.hidden) { this.root.replaceChildren(); return; }
    const stale = !fresh(target, record);
    const save = (generation = false) => { target.changed?.({ generation }); notify(target.state); };
    const button = (label, action, props = {}) => el("button", {
      type: "button", class: "mmc-pill", text: t(label),
      onclick: event => { event.stopPropagation(); action(); }, ...props,
    });
    const controls = [button("Copy", async () => {
      try { await navigator.clipboard.writeText(record.text); }
      catch { this.note.textContent = t("Select the prompt text and copy it with Ctrl+C."); }
    })];
    if (this.canApply) controls.push(button(record.enabled ? "Stop using for generation" : "Use for generation", () => {
      record.enabled = !record.enabled; save(true);
    }, { disabled: stale && !record.enabled, "aria-pressed": record.enabled === true && !stale,
      title: t("Uses this translation for this field only. Turn it off to return to the original or refined text.") }));
    if (!this.canApply && typeof target.applyTranslation === "function" && target.canApplyTranslation?.() === true) {
      controls.push(button("Apply to Force edit", () => {
        if (target.state.translations?.[target.field] !== record || !fresh(target, record)
            || target.canApplyTranslation?.() !== true || target.isCurrent?.() === false) return;
        target.applyTranslation(record.text, record);
      }, { disabled: stale }));
    }
    if (!this.readOnly) {
      controls.push(button(record.collapsed ? "Expand" : "Collapse", () => {
        record.collapsed = !record.collapsed; save();
      }));
      controls.push(button("Delete", () => {
        delete target.state.translations[target.field]; save(record.enabled === true && !stale);
      }));
    }
    this.note = el("span", { class: "mmc-translation-note", role: "status",
      text: stale ? t("Source changed · translate again") : record.enabled
        ? t("Used for generation") : t("For reading only"),
    });
    const head = el("div", { class: "mmc-translated-head" }, [
      el("span", { class: "mmc-translated-label", text: t("Translated"),
        title: record.model ? t("Translated with {model}", { model: record.model }) : null }),
      el("span", { class: "mmc-translation-origin", text: t("{language} · {source}", {
        language: t(record.language), source: t(target.field === "compiled" ? "What the model reads"
          : record.source_kind === "refined" ? "Refined result" : "Original text"),
      }) }),
      el("span", { class: "mmc-translation-actions" }, controls),
    ]);
    let body;
    if (this.createPromptBox) {
      if (!this.prompt) {
        this.promptRecord = record;
        this.prompt = this.createPromptBox({
          personalPrompts: true,
          getState: () => ({ ...target.state, prompt: record.text ?? "" }),
          onInput: value => {
            if (this.target !== target || this.promptRecord !== record
                || target.state.translations?.[target.field] !== record || target.isCurrent?.() === false) return;
            record.text = value;
            save(record.enabled === true);
          },
        });
        this.prompt.root.classList.add("mmc-translated-text");
        this.promptEditor = personalPromptResultEditor(this.prompt.root,
          this.readOnly ? null : this.prompt.libraryButton);
      }
      this.prompt.root.setAttribute("aria-label", `${t("Translated")} · ${target.field}`);
      this.prompt.setValue(record.text ?? "");
      body = this.promptEditor;
      this.prompt.root.hidden = body.hidden = !this.readOnly && record.collapsed === true;
      if (body.hidden) this.prompt.closeMenu();
    } else {
      this.chipLayout ??= attachPromptChipLayout(this.root);
      body = el("pre", { class: "mmc-translated-text", hidden: record.collapsed === true });
      body.append(...compiledTagNodes(record.text, target.tags?.() ?? [], null,
        { ranges: normalizeSpeechRangeRecord(record.speech_ranges?.[target.field], record.text)?.ranges }));
    }
    this.root.classList.toggle("stale", stale);
    if (body.parentElement === this.root) {
      this.root.children[0].replaceWith(head);
      this.root.children[1].replaceWith(this.note);
    } else this.root.replaceChildren(head, this.note, body);
  }

  releasePrompt() {
    this.prompt?.dispose();
    this.prompt = null; this.promptEditor = null; this.promptRecord = null;
  }

  destroy() {
    this.chipLayout?.destroy();
    this.releasePrompt();
    listeners.get(this.listenState)?.delete(this.reference); this.root.remove();
  }
}
