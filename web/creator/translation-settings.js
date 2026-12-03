import { localizeDiagnostic } from "./server-messages.js";
import { el, dismissable, placeNear } from "./dom.js";
import { t } from "./i18n.js";
import { uiSetting, patchSettings, primeSettings, settingsPrimed } from "./api.js";
import { stepperPill } from "./pills.js";
import { settings as refineSettings, chosenModel, LANGUAGES, listModels, listRemoteModels,
  remoteStatus, choiceList, TOKENS, takesSeed, seedControl } from "./refine.js";

const SOURCES = ["auto", "original", "refined"];

/** Start with the existing model, then keep translation choices independently. */
export function translationSettings() {
  const refiner = refineSettings(), stored = uiSetting("translator", {}) ?? {};
  const current = {
    backend: refiner.backend, model: refiner.model, remoteModel: refiner.remoteModel,
    temperature: Math.min(Number(refiner.temperature) || 0, 0.2), seed: refiner.seed,
    maxTokens: refiner.maxTokens, eject: refiner.eject,
    ...stored,
    language: LANGUAGES.includes(stored.language) ? stored.language : "Korean",
    source: SOURCES.includes(stored.source) ? stored.source : "auto",
  };
  // Initial translation choices stay conservative; explicit saved choices use
  // the same supported ranges as the refiner and the translation endpoint.
  const temperature = Number(current.temperature), budget = Number(current.maxTokens);
  current.temperature = Number.isFinite(temperature) ? Math.max(0, Math.min(2, temperature)) : 0.1;
  current.maxTokens = Number.isFinite(budget)
    ? Math.max(TOKENS.min, Math.min(TOKENS.max, Math.trunc(budget))) : 6144;
  current.seed = Number.isSafeInteger(current.seed) && current.seed >= -1 ? current.seed : -1;
  return current;
}

export function saveTranslationSettings(patch) {
  const save = () => patchSettings({ translator: { ...translationSettings(), ...patch } });
  if (settingsPrimed()) return save();
  return new Promise(resolve => primeSettings(() => resolve(save())));
}

let sequence = 0;
export function openTranslationSettings(anchor, onClose, { context = "field" } = {}) {
  let closed = false, frame = 0, revision = 0, currentPage = 0;
  const id = `mmc-translator-${++sequence}`;
  const pop = el("div", { class: "mmc-pop mmc-refine-pop mmc-translation-options", role: "dialog",
    "aria-label": t("Translation settings") });
  const backend = el("div", { class: "mmc-refine-seg" });
  const modelHost = el("div", { class: "mmc-refine-models" });
  const controls = el("div", { class: "mmc-translation-controls" });
  const pages = [
    el("section", { class: "mmc-refine-settings-page mmc-refine-model-page" }, [modelHost]),
    el("section", { class: "mmc-refine-settings-page mmc-refine-prompt-page" }, [controls]),
  ];
  const tabs = el("div", { class: "mmc-refine-settings-tabs", role: "tablist" });
  function showPage(index) {
    currentPage = index;
    pages.forEach((page, n) => {
      page.classList.toggle("active", n === index);
      tabs.children[n].setAttribute("aria-selected", String(n === index));
      tabs.children[n].tabIndex = n === index ? 0 : -1;
    });
    scheduleFit();
  }
  ["Model", "Translation settings"].forEach((label, index) => {
    pages[index].id = `${id}-page-${index}`;
    pages[index].setAttribute("role", "tabpanel");
    pages[index].setAttribute("aria-labelledby", `${id}-tab-${index}`);
    tabs.append(el("button", { type: "button", class: "mmc-chip", role: "tab", id: `${id}-tab-${index}`,
      "aria-controls": pages[index].id, text: t(label), onclick: () => showPage(index),
      onkeydown: event => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return; event.preventDefault(); showPage((currentPage + step + pages.length) % pages.length);
        tabs.children[currentPage].focus();
      },
    }));
  });
  async function write(patch, models = false) {
    if (!await saveTranslationSettings(patch)) return;
    if (closed) return;
    drawBackend(); drawControls(); if (models) drawModels();
  }
  function drawBackend() {
    const current = translationSettings();
    backend.replaceChildren(...[["this ComfyUI", "local"], ["a server", "remote"]].map(([label, value]) =>
      el("button", { type: "button", class: "mmc-refine-seg-btn", text: t(label),
        "aria-checked": current.backend === value, onclick: () => write({ backend: value }, true) })));
  }
  function drawControls() {
    const current = translationSettings();
    const dial = (label, control, wide = false) => el("div", {
      class: "mmc-refine-dial" + (wide ? " wide" : ""),
    }, [el("span", { class: "mmc-note-key", text: t(label) }), control]);
    const chips = (items, selected, change) => el("div", { class: "mmc-chips" }, items.map(([label, value]) =>
      el("button", { type: "button", class: "mmc-chip", text: t(label), "aria-checked": value === selected,
        onclick: () => change(value) })));
    controls.replaceChildren(
      el("div", { class: "mmc-refine-section" }, [
        el("span", { class: "mmc-note-key", text: t("Translation language") }),
        chips(LANGUAGES.map(name => [name, name]), current.language, language => write({ language })),
      ]),
      ...(context === "compiled" ? [] : [el("div", { class: "mmc-refine-section" }, [
        el("span", { class: "mmc-note-key", text: t("Translation source") }),
        chips([["Currently used text", "auto"], ["Original text", "original"], ["Refined result", "refined"]],
          current.source, source => write({ source })),
      ]),
      el("p", { class: "mmc-refine-hint", text: t("The translation model is saved separately. Refiner model choices stay unchanged.") }),
      el("p", { class: "mmc-refine-hint", text: t("Translates wording without adding details. Reference images and writing skills are not sent. Dialogue, tags and speaker numbers stay unchanged.") }),
      el("p", { class: "mmc-refine-hint", text: t("Translations are for reading until you choose Use for generation.") })]),
      el("div", { class: "mmc-refine-dials" }, [
        dial("reply length", stepperPill({
          value: current.maxTokens, ...TOKENS, width: "62px",
          title: t("Maximum output length, not a target length. 6k means 6,144 tokens. "
            + "The model can stop earlier. A larger limit can reserve more memory."),
          format: n => t("{n}k tokens", { n: Math.round(n / 1024) }),
          onChange: maxTokens => write({ maxTokens }),
        })),
        dial("temperature", stepperPill({
          value: current.temperature, min: 0, max: 2, step: 0.05, width: "58px",
          title: t("Controls randomness when choosing words. Lower values reduce variation; "
            + "0 chooses the most likely next token. This does not guarantee accuracy or instruction following."),
          format: n => n.toFixed(2), onChange: temperature => write({ temperature }),
        })),
        dial("seed", takesSeed(current) ? seedControl(() => {}, {
          random: t("A new seed is used for each translation. Click to fix the seed."),
          fixed: t("Reuse this seed for translation. Click to use a new seed each time."),
        }, { read: translationSettings, write })
          : el("span", { class: "mmc-refine-hint", text: t("this server takes none") }), true),
      ]),
    );
  }
  async function drawModels(force = false) {
    const version = ++revision, current = translationSettings();
    modelHost.replaceChildren(el("div", { class: "mmc-refine-hint", text: t("Looking for models…") }));
    let names = [], note = "";
    if (current.backend === "remote") {
      const status = await remoteStatus({ force });
      if (!status.url) note = t("Connect a server in the refiner settings first. Translation uses the same server connection with its own model choice.");
      else {
        const answer = await listRemoteModels({ force }); names = answer.names;
        note = answer.error || t("Translation uses the server connection configured in the refiner settings.");
      }
    } else names = await listModels({ force });
    if (closed || version !== revision) return;
    const chosen = chosenModel(current);
    const title = el("div", { class: "mmc-translation-model-head" }, [
      el("span", { class: "mmc-note-key", text: t("Translation model") }),
      el("button", { type: "button", class: "mmc-ghost", text: t("Refresh"), onclick: () => drawModels(true) }),
    ]);
    const list = names.length ? choiceList(names.map(name => el("button", { type: "button", class: "mmc-opt",
      "aria-checked": name === chosen, title: name,
      onclick: () => write({ [current.backend === "remote" ? "remoteModel" : "model"]: name }, true),
    }, [el("span", { class: "mmc-opt-label mmc-refine-name", text: name }), el("span", { class: "mmc-radio" })])),
    "mmc-refine-list", null) : el("div", { class: "mmc-refine-empty", text: localizeDiagnostic(note) || t("No text encoders found.") });
    modelHost.replaceChildren(title, list, ...(note && names.length ? [el("p", { class: "mmc-refine-hint", text: localizeDiagnostic(note) })] : []));
    scheduleFit();
  }
  function fit() {
    frame = 0; if (closed || !pop.isConnected) return;
    const available = window.innerHeight - 24;
    while (pop.getBoundingClientRect().height > available) {
      const lists = [...pop.querySelectorAll(".mmc-refine-choice-list")].filter(node => node.getClientRects().length);
      if (lists.map(node => node.mmcRefineList.shrink()).some(Boolean)) continue;
      if (!pop.classList.contains("paged")) { pop.classList.add("paged"); continue; }
      break;
    }
    pop.querySelectorAll(".mmc-refine-choice-list").forEach(node => node.mmcRefineList.reveal());
  }
  function scheduleFit() { if (!closed && !frame) frame = requestAnimationFrame(fit); }
  const resize = () => {
    pop.classList.toggle("paged", window.innerWidth < 760);
    pop.querySelectorAll(".mmc-refine-choice-list").forEach(node => node.mmcRefineList.reset()); scheduleFit();
  };
  pop.append(el("div", { class: "mmc-refine-head" }, [
    el("span", { class: "mmc-pop-title", text: t("Translator") }), backend,
  ]), tabs, el("div", { class: "mmc-refine-settings-grid" }, pages));
  document.body.append(pop); pop.classList.toggle("paged", window.innerWidth < 760); placeNear(pop, anchor);
  const observer = new ResizeObserver(scheduleFit); observer.observe(pop); window.addEventListener("resize", resize);
  showPage(0); drawBackend(); drawControls(); drawModels();
  primeSettings(() => { if (!closed) { drawBackend(); drawControls(); drawModels(); } });
  let anchorPointer = false;
  const anchorGesture = event => { anchorPointer = anchor.contains(event.target); };
  const endAnchorGesture = () => { anchorPointer = false; };
  document.addEventListener("pointerdown", anchorGesture, true);
  document.addEventListener("pointerup", endAnchorGesture, true);
  document.addEventListener("pointercancel", endAnchorGesture, true);
  return dismissable(pop, () => {
    closed = true; observer.disconnect(); window.removeEventListener("resize", resize);
    document.removeEventListener("pointerdown", anchorGesture, true);
    document.removeEventListener("pointerup", endAnchorGesture, true);
    document.removeEventListener("pointercancel", endAnchorGesture, true);
    if (frame) cancelAnimationFrame(frame); onClose?.();
  }, { suspended: () => anchorPointer });
}
