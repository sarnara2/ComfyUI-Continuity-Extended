import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import * as S from "./state.js";
import { rulesFor, framesForSeconds } from "./canvas.js";
import { uiSetting } from "./api.js";
import { personalPromptField } from "./personal-prompt-field.js";

export const FOOTAGE_MODES = {
  prepend: { label: "Extend before", hint: "Create a segment that leads into the selected clip." },
  bridge: { label: "Bridge clips", hint: "Create a segment between two neighboring clips." },
  loop: { label: "Close the loop", hint: "Connect the end of the last clip to the beginning of the chosen clip." },
};

export const MOTION_BRIDGE_NOTICE = "Differences in pose or camera angle can affect the connection. The larger the difference, the more the result may vary.";
export const MOTION_BRIDGE_PROMPT = "Continue the visible movement from the first clip into the opening motion of the next clip. Preserve the subjects and setting and match the direction and pace of the action at both joins.";
const DEFAULT_FOOTAGE_DURATION = 3;

function snapshot(card) {
  if (!card) return null;
  const clip = S.isClip(card), asset = clip ? card : S.takeOn(card);
  if (!asset?.filename || !Number.isFinite(asset.duration_s) || asset.duration_s <= 0) return null;
  const round = value => clip ? Math.round(value * 100) / 100 : value;
  return { card_id: card.card_id, filename: asset.filename, duration_s: round(asset.duration_s),
    ...(asset.trim ? { trim: { start: round(asset.trim.start), end: round(asset.trim.end) } } : {}),
    ...(asset.crop ? { crop: { ...asset.crop } } : {}),
    audio: asset.has_audio !== false && asset.sound !== false };
}

export function footageChoices(piece, mode, target = null) {
  if (S.pieceFamily(piece) !== "h3") return [];
  const passes = S.passes(piece);
  if (target && !passes.some(pass => pass.segments.length === 1 && pass.segments[0] === target)) return [];
  const source = pass => {
    const head = pass?.segments[0];
    const value = snapshot(head);
    return value ? { ...value, index: pass.start } : null;
  };
  const choices = [];
  const actual = target ? passes.filter(pass => pass.segments[0] !== target) : passes;
  if (mode === "loop") {
    const index = piece.segments.length - (target ? 1 : 0);
    if (target && piece.segments.indexOf(target) !== index) return [];
    const left = source(actual.at(-1));
    if (!left) return [];
    const right = source(actual[0]);
    if (right) choices.push({ index, left, right });
    if (actual.length > 1 || target?.seam_pin?.loop_target === "previous")
      choices.push({ index, left, right: left, loop_target: "previous" });
    return choices;
  }
  for (const [at, pass] of actual.entries()) {
    const right = source(pass);
    const left = source(actual[at - 1]);
    const index = pass.start;
    if (target && piece.segments.indexOf(target) !== index - 1) continue;
    if (!right || (mode !== "prepend" && !left)) continue;
    choices.push({ index: target ? piece.segments.indexOf(target) : index,
      ...(mode !== "prepend" ? { left } : {}), right });
  }
  return choices;
}

export function loopClosureRefusal(piece, missing = new Set()) {
  if (piece.segments.some(card => card.seam_pin?.mode === "loop"))
    return t("This timeline already has a loop card.");
  if (!footageChoices(piece, "loop").some(choice =>
    [choice.left, choice.right].every(source => !missing.has(source.filename))))
    return t("Loop creation needs an H3 timeline with playable video at each end.");
  return S.addSegmentRefusal({ ...piece, render: "chained" }, 1);
}

export function makeFootagePin(mode, choice, settings = {}) {
  const anchor = row => {
    const { index, audio, ...value } = row;
    return value;
  };
  return S.cleanSeamPin({ mode, loop_target: choice.loop_target, right: anchor(choice.right),
    ...(choice.left ? { left: anchor(choice.left) } : {}), ...settings });
}

export function motionBridgeChoices(piece) {
  return footageChoices(piece, "bridge").filter(({ left, right }) => {
    const source = piece.segments[left.index];
    return left.card_id && right.card_id && S.isClip(piece.segments[right.index]) && (S.isClip(source) || S.isHeld(source));
  });
}

export function motionBridgeChoice(piece, leftId, rightId) {
  return motionBridgeChoices(piece).find(({ left, right }) => right.card_id === rightId
    && (!leftId || left.card_id === leftId)) ?? null;
}

export function motionBridgeFrames(piece, source) {
  const playable = source.trim ? source.trim.end - source.trim.start : source.duration_s;
  const maximum = Math.round(playable * rulesFor(S.pieceFamily(piece)).fps);
  return S.featherGridOf(piece).find(n => n > 1 && n <= maximum) ?? 1;
}

export function addBoundFootageCard(piece, index, seconds, pin, { cardId, prompt = "", automatic = false } = {}) {
  const card = S.emptySegment();
  card.duration_s = seconds;
  card.seam_pin = pin;
  card.prompt = prompt;
  if (automatic && pin.mode === "loop") S.setCardGlobalOverrides(card, { enabled: true });
  if (cardId) card.card_id = cardId;
  if (index === 0 && piece.segments[0]) delete piece.segments[0].merge;
  piece.segments.splice(index, 0, card);
  S.remapContinueFrom(piece, number => number > index ? number + 1 : number);
  S.ensureCardIds(piece);
  return card;
}

function windowKey(source) {
  const start = source.trim?.start ?? 0;
  const duration = source.trim ? source.trim.end - start : source.duration_s;
  const { x = 0, y = 0, w = 1, h = 1, turn = 0, mirror = "" } = source.crop ?? {};
  return [start, duration, x, y, w, h, turn, mirror];
}

export function footagePinStale(piece, segment) {
  const pin = S.cleanSeamPin(segment.seam_pin);
  if (!pin) return false;
  const choice = footageChoices(piece, pin.mode, segment).find(row => row.loop_target === pin.loop_target);
  if (!choice) return true;
  const fresh = makeFootagePin(pin.mode, choice, Object.fromEntries(
    Object.entries(pin).filter(([key]) => key.endsWith("_frames") || key.endsWith("_audio"))));
  return ["left", "right"].some(side => {
    const prev = pin[side], next = fresh?.[side];
    if (!prev || !next) return prev !== next;
    return prev.card_id !== next.card_id || prev.filename !== next.filename
      || JSON.stringify(windowKey(prev)) !== JSON.stringify(windowKey(next));
  });
}

export function footageReportMatches(cardId, pin, lineage) {
  if (!pin || pin.mode !== lineage?.mode || lineage.card_id !== cardId) return false;
  return ["left", "right"].every(side => {
    const source = pin[side], returned = lineage[side];
    if (!source || !returned) return !source && !returned;
    const clip = returned.clip;
    if (!clip || returned.card_id !== source.card_id || clip.filename !== source.filename
        || returned.frames !== (pin[`${side}_frames`] ?? 1)
        || returned.audio !== (pin[`${side}_audio`] === true)
        || source.sha256 && source.sha256 !== clip.pin_sha256) return false;
    const window = windowKey(source), detail = windowKey({ duration_s: clip.duration, crop: clip.crop });
    detail[0] = clip.start;
    return JSON.stringify(window) === JSON.stringify(detail);
  });
}

export function openFootageEdit({ piece, anchor, initial = "prepend", target = null, motionBridge = null, missing = new Set(), onApply, onRemove }) {
  const loopDefaults = initial === "loop" && !target && !motionBridge ? uiSetting("loop_defaults", {}) : {};
  const creatingLoop = !target && initial === "loop";
  let mode = motionBridge ? "bridge" : target?.seam_pin?.mode ?? initial;
  let closed = false, binding = false, unmount = () => {};
  const pending = new AbortController();
  const close = () => {
    if (closed) return;
    closed = true; pending.abort(); unmount();
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
  };
  const tabs = el("div", { class: "mmc-adopted-modes", role: "group", "aria-label": t("Edit saved clips") });
  const settings = el("div", { class: creatingLoop ? "mmc-loop-settings" : "mmc-seam-pin-form" });
  const note = el("p", { class: "mmc-seam-option-status", role: "status" });
  const problem = el("p", { class: "mmc-seam-options-error", role: "alert", hidden: true });
  const submitLabel = motionBridge ? "Add motion bridge" : target ? "Update sources" : "Add draft card";
  const submit = el("button", { class: "mmc-pill on", type: "button", text: t(submitLabel) });
  const closeButton = el("button", { class: "mmc-close", type: "button", text: creatingLoop ? null : "×",
    "aria-label": t("Close"), onclick: close }, creatingLoop ? [icon("close", 15)] : []);
  const title = motionBridge ? "Connect motion" : target ? "Clip anchors" : creatingLoop ? "Close the loop" : "Edit saved clips";
  const loopPrompt = creatingLoop ? personalPromptField("", null, { rows: 10 }) : null;
  if (loopPrompt) {
    loopPrompt.classList.add("mmc-loop-prompt");
    loopPrompt.setAttribute("aria-label", t("Prompt"));
  }
  const modeButtons = creatingLoop ? ["Direct input", "Auto"].map((mode, index) =>
    el("button", { class: "mmc-set-seg-opt", type: "button", "aria-pressed": index === 0 },
      [el("span", { class: "mmc-set-seg-in", text: t(mode) })])) : [];
  const addedTime = creatingLoop ? el("small", { class: "mmc-loop-added-time", hidden: true }) : null;
  const loopEditor = creatingLoop ? el("div", { class: "mmc-loop-editor" }, [
    el("div", { class: "mmc-loop-prompt-head" }, [el("span", { text: t("Prompt") }), addedTime,
      el("div", { class: "mmc-set-seg-row", role: "group", "aria-label": t("Loop prompt mode") }, modeButtons), loopPrompt.libraryButton]),
    loopPrompt,
  ]) : null;
  const label = (text, field) => el("label", {}, [el("span", { text: t(text) }), field]);
  const footer = el("div", { class: creatingLoop ? "mmc-loop-footer" : "mmc-footage-edit-footer" }, [
    target && onRemove && !S.isHeld(target) ? el("button", { class: "mmc-pill", type: "button",
      text: t("Clear clip anchors"), onclick: () => { onRemove(); close(); } }) : null,
    creatingLoop ? el("button", { class: "mmc-pill", type: "button", text: t("Cancel"), onclick: close }) : null,
    submit,
  ]);
  const dialog = el("div", { class: `mmc-modal mmc-seam-options mmc-footage-edit${creatingLoop ? " mmc-loop-dialog" : ""}`, role: "dialog",
    "aria-modal": true, "aria-label": t(title) }, [
    el("div", { class: "mmc-modal-head" }, creatingLoop ? [
      el("span", { class: "mmc-loop-mark", "aria-hidden": true }, [icon("link", 20)]),
      el("div", { class: "mmc-loop-heading" }, [el("h2", { text: t(title) }), note]),
      closeButton,
    ] : [icon("video", 17), el("span", { class: "mmc-seam-options-title", text: t(title) }), closeButton]),
    el("div", { class: "mmc-seam-options-content" }, [motionBridge ? el("p", {
      class: "mmc-motion-bridge-notice", role: "status", text: t(MOTION_BRIDGE_NOTICE),
    }) : creatingLoop ? null : tabs, creatingLoop ? null : note, settings,
      loopEditor,
      problem, creatingLoop ? null : footer,
    ]),
    creatingLoop ? footer : null,
  ]);
  const overlay = el("div", { class: `mmc-overlay mmc-seam-options-overlay${creatingLoop ? " mmc-loop-overlay" : ""}`,
    onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);
  function render() {
    let choice = null;
    const pair = motionBridge && motionBridgeChoice(piece, motionBridge.leftId, motionBridge.rightId);
    const options = motionBridge ? (pair ? [pair] : []) : footageChoices(piece, mode, target)
      .filter(item => [item.left, item.right].every(source => !source || !missing.has(source.filename)));
    const rules = rulesFor(S.pieceFamily(piece));
    const previous = target?.seam_pin;
    const modes = Object.entries(FOOTAGE_MODES).filter(([key]) => key !== "loop" || target?.seam_pin?.mode === key);
    tabs.replaceChildren(...modes.map(([key, row]) =>
      el("button", { class: `mmc-pill${mode === key ? " on" : ""}`, type: "button",
        "aria-pressed": mode === key, text: t(row.label), disabled: Boolean(target && mode !== key),
        onclick: () => { mode = key; render(); tabs.querySelector('[aria-pressed="true"]')?.focus(); } })));
    const reference = el("select", { class: "mmc-seam-select", disabled: Boolean(motionBridge) }, options.map((item, value) =>
      el("option", { value, selected: Boolean(target && item.loop_target === previous?.loop_target), text: item.left
        ? `#${item.left.index + 1} → #${item.right.index + 1}` : t("Before segment {n}", { n: item.right.index + 1 }) })));
    const duration = el("input", { class: "mmc-seam-select", type: "number",
      min: motionBridge ? rules.minSeconds : 1, max: motionBridge ? rules.maxSeconds : null,
      step: .1, value: target?.duration_s ?? loopDefaults.duration_s ?? DEFAULT_FOOTAGE_DURATION,
      disabled: Boolean(target) || !options.length });
    note.textContent = t(!options.length ? "This action needs adjacent ready clips on the timeline." : FOOTAGE_MODES[mode].hint);
    function fields() {
      choice = options[reference ? Number(reference.value) : 0];
      if (!choice) { settings.replaceChildren(); submit.disabled = true; return; }
      const rows = choice.left ? ["left", "right"] : ["right"];
      const inputs = {};
      const independent = [];
      let manual = null, automatic = false;
      for (const side of rows) {
        const source = choice[side];
        const playable = source.trim ? source.trim.end - source.trim.start : source.duration_s;
        const frameOptions = S.featherGridOf(piece).filter(n => n <= Math.round(playable * rules.fps));
        const selected = previous?.[`${side}_frames`] ?? (motionBridge ? motionBridgeFrames(piece, source) : 1);
        const width = el("select", { class: "mmc-seam-select" }, frameOptions.map(n =>
          el("option", { value: n, selected: n === selected,
            text: n === 1 ? t("1 frame") : t("{n} frames", { n }) })));
        const sound = el("input", { type: "checkbox", disabled: !source.audio,
          checked: source.audio && previous?.[`${side}_audio`] === true });
        inputs[side] = { width, sound };
        if (rows.length > 1 || side === "right") {
          const overlap = label(side === "left" ? "Previous clip overlap" : "Next clip overlap", width);
          const audio = el("label", { class: creatingLoop ? "mmc-loop-audio" : null }, [sound, el("span", {
            text: t(side === "left" ? "Use previous clip audio" : "Use next clip audio"),
          })]);
          if (creatingLoop) independent.push(el("div", { class: "mmc-loop-end" }, [overlap, audio]));
          else independent.push(overlap, audio);
        }
      }
      const refusal = () => {
        const seconds = Number(duration.value);
        if (!Number.isFinite(seconds) || seconds < 1) return t("Choose a valid segment duration.");
        if (motionBridge && (seconds < rules.minSeconds || seconds > rules.maxSeconds))
          return t("Enter a duration between {min} and {max} seconds.", { min: rules.minSeconds, max: rules.maxSeconds });
        const context = rows.reduce((sum, side) => sum + (Number(inputs[side].width.value) > 1 ? Number(inputs[side].width.value) : 0), 0);
        if (context * 2 > framesForSeconds(seconds, rules)) return t("Lengthen the new segment or reduce the overlap.");
        return target ? null : S.addSegmentRefusal({ ...piece, render: "chained" }, seconds);
      };
      const validate = () => {
        const message = refusal();
        problem.textContent = message ?? ""; problem.hidden = !message;
        submit.disabled = binding || Boolean(message) || Boolean(target && S.isHeld(target));
      };
      function setAutomatic(next) {
        if (binding || next === automatic) return;
        automatic = next;
        if (automatic) {
          manual = { duration: duration.value, prompt: loopPrompt.value,
            widths: rows.map(side => inputs[side].width.value) };
          duration.value = String(DEFAULT_FOOTAGE_DURATION);
          for (const side of rows) inputs[side].width.value = String(motionBridgeFrames(piece, choice[side]));
          loopPrompt.value = "";
          loopPrompt.placeholder = t("The last and first frames guide the automatic loop.");
          const overlap = rows.reduce((sum, side) => {
            const frames = Number(inputs[side].width.value);
            return sum + (frames > 1 ? frames : 0);
          }, 0);
          const seconds = (framesForSeconds(DEFAULT_FOOTAGE_DURATION, rules) - overlap) / rules.fps;
          addedTime.textContent = t("Adds about {seconds} s", { seconds: seconds.toFixed(1) });
        } else {
          duration.value = manual.duration;
          for (const [index, side] of rows.entries()) inputs[side].width.value = manual.widths[index];
          loopPrompt.value = manual.prompt;
          loopPrompt.placeholder = "";
        }
        duration.disabled = loopPrompt.disabled = automatic;
        for (const side of rows) inputs[side].width.disabled = automatic;
        addedTime.hidden = !automatic;
        modeButtons.forEach((button, index) => button.setAttribute("aria-pressed", String(Boolean(index) === automatic)));
        validate();
      }
      for (const [index, button] of modeButtons.entries()) button.onclick = () => setAutomatic(index === 1);
      duration.oninput = validate;
      for (const { width } of Object.values(inputs)) width.onchange = validate;
      submit.onclick = async () => {
        if (closed || binding || refusal()) return;
        const options = {};
        for (const [side, { width, sound }] of Object.entries(inputs)) {
          options[`${side}_frames`] = Number(width.value) || 1;
          options[`${side}_audio`] = sound.checked;
        }
        const plan = makeFootagePin(mode, choice, options);
        if (!plan) return;
        binding = true; submit.disabled = true;
        modeButtons.forEach(button => { button.disabled = true; });
        submit.textContent = t("Bind clip anchors…");
        const seconds = Number(duration.value);
        try {
          if (await onApply({ index: choice.index, seconds, plan, prompt: automatic ? "" : loopPrompt?.value,
            automatic, signal: pending.signal })) close();
        } catch (error) {
          if (!closed && !pending.signal.aborted) {
            problem.textContent = t("The selected media changed. Open the preview again.");
            problem.hidden = false;
          }
        } finally {
          binding = false;
          modeButtons.forEach(button => { button.disabled = false; });
          submit.textContent = t(submitLabel);
          if (!closed) submit.disabled = Boolean(refusal());
        }
      };
      const length = label("New segment duration (s)", duration);
      if (creatingLoop) {
        const anchors = el("output", { class: "mmc-loop-anchors" }, [
          el("span", { class: "mmc-loop-anchor", text: `#${choice.left.index + 1}` }),
          el("span", { class: "mmc-loop-arrow", text: "→" }),
          el("span", { class: "mmc-loop-anchor", text: `#${choice.right.index + 1}` }),
        ]);
        settings.replaceChildren(el("div", { class: "mmc-loop-summary" }, [label("Anchor clips", options.length > 1 ? reference : anchors), length]),
          el("div", { class: "mmc-loop-ends" }, independent));
      } else {
        settings.replaceChildren(label("Anchor clips", reference), length, ...independent);
      }
      validate();
    }
    reference.addEventListener("change", () => {
      const auto = modeButtons[1]?.getAttribute("aria-pressed") === "true";
      if (auto) modeButtons[0].click();
      fields();
      if (auto) modeButtons[1].click();
    });
    fields();
    if (choice && loopDefaults.prompt_mode === "auto") modeButtons[1]?.click();
  }
  unmount = mountOverlay(overlay, close);
  render();
  closeButton.focus({ preventScroll: true });
  return close;
}
