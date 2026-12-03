import { el, icon } from "./dom.js";
import { t, uiLocale } from "./i18n.js";
import { seedMark } from "./sampling.js";

const labels = {
  en: ["Fixed", "Random", "Use the same seed for each generation.", "Draw a new seed for each generation.", "Roll a new seed and keep it"],
  ko: ["고정", "무작위", "생성할 때마다 이 시드를 사용합니다.", "생성할 때마다 새 시드를 뽑습니다.", "새 시드를 뽑아 고정"],
  ja: ["固定", "ランダム", "生成ごとに同じシードを使います。", "生成ごとに新しいシードを選びます。", "新しいシードを選んで固定"],
  zh: ["固定", "随机", "每次生成都使用同一个种子。", "每次生成都使用新的种子。", "抽取并固定一个新种子"],
};

function seedValue(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function sheetSeedSettings(settings = {}) {
  const seed = seedValue(settings.seed);
  const { seed_mode: mode } = settings;
  if (mode === "fixed" || mode === "random") return { seed, seed_mode: mode };
  // Early sheet settings copied the backend's sample seed without recording a mode.
  return seed === null || seed === 20261014 ? { seed: null, seed_mode: "random" } : { seed, seed_mode: "fixed" };
}

export function drawSheetSeed(previous = null) {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  const seed = (high & 0x1fffff) * 0x100000000 + low;
  return seed === previous ? (seed + 1) % (Number.MAX_SAFE_INTEGER + 1) : seed;
}

export function sheetUsesRandomSeed(settings) {
  return sheetSeedSettings(settings).seed_mode === "random";
}

export function sheetSeedForRender(settings, randomSeed) {
  const current = sheetSeedSettings(settings);
  return current.seed_mode === "random" ? randomSeed : current.seed ?? 0;
}

export function sheetSeedControls({ settings, randomSeed, disabled = false, onChange }) {
  const [fixedLabel, randomLabel, fixedHint, randomHint, rollLabel] = labels[uiLocale()] ?? labels.en;
  let current = sheetSeedSettings(settings);
  const label = t("Seed");
  const seed = el("input", {
    class: "mmc-sheet-seed-input", type: "text", inputmode: "numeric", maxlength: "16",
    autocomplete: "off", "aria-label": label, disabled,
    oninput: () => {
      if (!/^\d+$/.test(seed.value)) return;
      const value = seedValue(Number(seed.value));
      if (value !== null && save("fixed", value)) paint({ keepInput: true });
    },
    onblur: () => paint(),
  });
  const mark = el("span", { class: "mmc-sheet-seed-mark", "aria-hidden": "true" });
  const roll = el("button", {
    type: "button", class: "mmc-sheet-seed-action mmc-sheet-seed-dice",
    title: rollLabel, "aria-label": rollLabel, disabled,
    onclick: () => {
      if (save("fixed", drawSheetSeed(current.seed))) paint();
    },
  }, [icon("dice", 15)]);
  const switchMode = (mode, text, title) => el("button", {
    type: "button", class: "mmc-sheet-seed-action", text, title, disabled, "data-sheet-seed-mode": mode,
    onclick: () => { if (save(mode, mode === "fixed" ? current.seed ?? randomSeed : current.seed)) paint(); },
  });
  const fixed = switchMode("fixed", fixedLabel, fixedHint);
  const random = switchMode("random", randomLabel, randomHint);

  function save(mode, value) {
    if (current.seed_mode === mode && current.seed === value) return true;
    const next = { seed_mode: mode, seed: value };
    if (onChange(next, document.activeElement) === false) return false;
    current = next;
    return true;
  }

  function paint({ keepInput = false } = {}) {
    const kept = current.seed_mode === "fixed";
    fixed.setAttribute("aria-pressed", String(kept));
    random.setAttribute("aria-pressed", String(!kept));
    const shown = kept ? current.seed ?? 0 : randomSeed;
    seed.readOnly = !kept;
    if (!keepInput) seed.value = String(shown);
    seed.title = kept ? `${label} ${current.seed ?? 0}` : randomHint;
    mark.replaceChildren(seedMark(shown, 12));
  }

  paint();
  return el("div", { class: "mmc-sheet-field mmc-sheet-seed wide", "data-sheet-seed": "" }, [
    el("span", { text: label }),
    el("div", { class: "mmc-sheet-seed-pill", role: "group", "aria-label": label }, [
      roll, mark, seed, el("div", { class: "mmc-sheet-seed-modes" }, [fixed, random]),
    ]),
  ]);
}
