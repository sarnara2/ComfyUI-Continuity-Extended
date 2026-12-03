import { el } from "./dom.js";
import { t } from "./i18n.js";
import { clearButton } from "./clear.js";
import { PromptBox } from "./prompt.js";
import { personalPromptResultEditor } from "./personal-prompt-insert.js";
import { refineActivity, refineButton, refineField, withRefineOwner } from "./refine.js";
import { createTranslationActivity, translateButton, TranslationPanel } from "./translate.js";
import { normalizeSpeechRangeRecord } from "./speech-ranges.js";
import { localizeDiagnostic } from "./server-messages.js";
import { CARD_GLOBAL_FIELDS, cardGlobalLayer, cardGlobalSpeechRanges, effectiveCardGlobalLayer,
  cardGlobalRefinementEpoch } from "./card-global-result-state.js";
import * as S from "./state.js";

const LABELS = { prompt: "global_prompt", soundscape: "overall_soundscape", music: "non_diegetic_music" };
const runs = new WeakMap();

// A disposable one-card piece lets the ordinary global-field refiner reuse its
// speech/technique protections and this card's media without borrowing another card's text.
export function cardGlobalRefineData(timeline, segment) {
  const source = JSON.parse(S.serializeTimeline(timeline, { runtime: false }));
  const shot = source.segments[timeline.segments.indexOf(segment)];
  for (const key of ["merge", "hold", "take", "global_overrides", "continue", "continue_audio",
    "continue_from", "feather", "feather_pin", "storyboard"]) delete shot[key];
  for (const key of ["refined", "storyboard", "sound", "aspect_source", "prompt_sections",
    "retention_blocks", "retention_overrides"]) delete source[key];
  const values = S.cardGlobalOverrides(segment);
  source.render = "chained";
  source.segments = [shot];
  for (const field of CARD_GLOBAL_FIELDS) source[field] = values[field];
  // Local handles take precedence even when a piece reference uses the same name.
  // Feed local references through the refiner's global-field glossary without
  // changing the card's actual attachment scope or moving its keyframes.
  const local = (shot.assets ?? []).filter(asset => asset.role === "reference");
  const names = new Set(local.map(asset => asset.handle));
  source.assets = [...(source.assets ?? []).filter(asset => !names.has(asset.handle)), ...local];
  source.speech_ranges = cardGlobalSpeechRanges(segment.global_overrides, values);
  return source;
}

function fieldRun(segment, key) {
  if (!runs.has(segment)) runs.set(segment, new Map());
  const fields = runs.get(segment);
  if (!fields.has(key)) fields.set(key, { translation: createTranslationActivity(), message: "",
    views: new Set() });
  return fields.get(key);
}

export function translationTargetForCardGlobal(segment, key, { isCurrent, changed }) {
  const holder = segment.global_overrides;
  return {
    state: holder, field: key,
    read: () => cardGlobalLayer(holder, key),
    readSource: mode => cardGlobalLayer(holder, key, mode),
    speechRanges: value => value.owner?.speech_ranges?.[key],
    isCurrent: () => isCurrent() && segment.global_overrides === holder,
    changed: () => { if (isCurrent() && segment.global_overrides === holder) changed(); },
  };
}

export function cardGlobalResultTools({ timeline, segment, isCurrent, changed }) {
  const views = new Map();
  const owner = () => segment.global_overrides;
  const getFieldResults = key => ({
    refined: owner()?.refined?.[key], translation: owner()?.translations?.[key],
  });
  const restoreFieldResults = (key, snapshot) => {
    const holder = owner();
    if (!isCurrent() || !holder) return;
    for (const [property, value] of [["refined", snapshot.refined], ["translations", snapshot.translation]]) {
      if (value) {
        holder[property] ??= {};
        holder[property][key] = value;
      } else if (holder[property]) {
        delete holder[property][key];
        if (!Object.keys(holder[property]).length) delete holder[property];
      }
    }
  };
  const fieldTools = ({ key, box, locked = false }) => {
    const current = fieldRun(segment, key);
    const status = el("div", { class: "mmc-tl-field-refine-status", role: "status", "aria-live": "polite", hidden: true });
    const refined = el("div", { class: "mmc-field-refined" });
    let resultBox = null;
    const displayStatus = () => {
      status.textContent = current.message.split("\n").map(localizeDiagnostic).join("\n");
      status.hidden = !current.message;
    };
    const say = message => {
      current.message = message;
      for (const refresh of current.views) refresh();
    };
    displayStatus();
    const result = () => owner()?.refined?.[key];
    const refineControl = refineButton({
      family: () => S.pieceFamily(timeline),
      className: "mmc-pill mmc-tl-field-refine",
      contextLabel: LABELS[key],
      activity: refineActivity(segment, `global:${key}`),
      title: () => t("Refine only {field}. Other fields stay unchanged.", { field: LABELS[key] }),
      run: async options => {
        const startOwner = owner(), raw = startOwner?.[key] ?? "";
        if (!isCurrent() || !raw.trim() || /^n\/a$/i.test(raw.trim())) return;
        const ranges = JSON.stringify(startOwner?.speech_ranges?.[key] ?? null);
        const prior = result(), priorValue = prior?.text;
        const epoch = cardGlobalRefinementEpoch(segment);
        const fresh = () => isCurrent() && owner() === startOwner && startOwner[key] === raw
          && cardGlobalRefinementEpoch(segment) === epoch
          && JSON.stringify(startOwner.speech_ranges?.[key] ?? null) === ranges
          && result() === prior && prior?.text === priorValue;
        say("");
        try {
          await withRefineOwner(timeline, async () => {
            const answer = await refineField({ kind: "timeline", data: cardGlobalRefineData(timeline, segment) }, key, options);
            if (!fresh()) { say("The field changed while refining. No fields were changed."); return; }
            if (answer.unchanged) return;
            const speech = normalizeSpeechRangeRecord(answer.speech_ranges?.[key], answer.body);
            startOwner.refined ??= {};
            startOwner.refined[key] = { text: answer.body, ...(speech ? { speech_ranges: { [key]: speech } } : {}) };
            changed();
            say((Array.isArray(answer.problems) ? answer.problems : []).join("\n"));
          });
        } catch (error) {
          if (error.cancelled || error.cancelFailed) throw error;
          if (isCurrent()) say(error.message ?? String(error));
        }
      },
    });
    const target = () => translationTargetForCardGlobal(segment, key, { isCurrent, changed });
    const empty = {};
    const panelTarget = () => ({ ...target(), state: owner() ?? empty });
    const translation = translateButton({ owner: () => timeline, targets: () => {
      return owner() && isCurrent() ? [target()] : [];
    }, className: "mmc-pill mmc-tl-field-translate", activity: current.translation });
    const resultInput = (layer, record, onInput) => {
      const input = new PromptBox({ ...box.hooks, techniqueLayer: layer, personalPrompts: true,
        chipSlot: record, getState: () => ({ ...box.hooks.getState(), prompt: record()?.text ?? "" }),
        onInput });
      input.root.classList.add("mmc-card-globals-result-input");
      return input;
    };
    const panel = new TranslationPanel({ target: panelTarget(), canApply: !locked, readOnly: locked,
      createPromptBox: ({ onInput }) => resultInput("translation", () => owner()?.translations?.[key], onInput) });
    const revert = clearButton({ written: true, compact: true, labelText: "Clear refinement",
      confirmText: "Confirm clear refinement",
      what: () => t("Discard only this field's refined result and use the original text."),
      getOwner: owner, getValue: () => result(),
      run: () => {
        if (!isCurrent() || !result()) return;
        delete owner().refined[key];
        if (!Object.keys(owner().refined).length) delete owner().refined;
        changed(); refresh();
      },
    });
    revert.classList.add("mmc-refined-revert");
    revert.querySelector(".mmc-clear-icon")?.remove();
    const refresh = () => {
      displayStatus();
      const holder = owner() ?? empty;
      if (panel.target.state !== holder) panel.setTarget(panelTarget());
      else panel.render();
      const record = result();
      if (!record) {
        resultBox?.dispose(); resultBox = null;
        refined.replaceChildren();
      } else {
        if (!resultBox) {
          resultBox = resultInput("refined", result, text => {
            if (!isCurrent() || !result()) return;
            result().text = text;
            changed(); refresh();
          });
          refined.append(el("div", { class: "mmc-refined-head" }, [
            el("span", { class: "mmc-refined-toggle on", text: t("refined") }), locked ? null : revert,
          ]), personalPromptResultEditor(resultBox.root, locked ? null : resultBox.libraryButton));
        }
        resultBox.root.setAttribute("aria-label", `${LABELS[key]}: ${t("refined")}`);
        resultBox.setValue(record.text);
      }
    };
    const paint = () => refresh();
    current.views.add(paint);
    refresh();
    const close = () => {
      current.views.delete(paint);
      revert.cancelClear?.();
      resultBox?.dispose(); panel.destroy(); translation.mmcTranslation.destroy();
      views.delete(key);
    };
    views.set(key, { refresh, close, active: () => {
      const layer = effectiveCardGlobalLayer(owner(), key).kind;
      if (!locked && layer === "translation" && owner().translations[key].collapsed) {
        owner().translations[key].collapsed = false;
        changed(); panel.render();
      }
      return (layer === "translation" ? panel.prompt : layer === "refined" ? resultBox : null) ?? box;
    } });
    return { actions: locked ? [] : [refineControl, translation], content: [status, refined, panel.root], refresh, close };
  };
  return {
    fieldTools,
    boxForField: key => views.get(key)?.active(),
    getFieldResults,
    clearField: key => {
      const { translation } = getFieldResults(key);
      restoreFieldResults(key, { translation: translation?.enabled
        ? { ...translation, enabled: false } : translation });
    },
    restoreFieldResults,
    destroy: () => { for (const view of views.values()) view.close(); },
  };
}
