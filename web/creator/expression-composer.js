import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { buildExpression, EXPRESSION_FEATURES, EXPRESSION_GROUPS, EXPRESSION_INTENSITIES,
  MAX_EXPRESSION_PHASES } from "./expression-data.js";

const PAGE_SIZE = 4;
const MIN_SECONDS = 0.1;
const DEFAULT_PHASE = { preset: "neutral", intensity: "medium", seconds: 1, features: {} };
const GROUP_BY_PRESET = new Map(EXPRESSION_GROUPS.flatMap(group => group.presets.map(preset => [preset.id, group])));
const PRESET_LABEL = new Map(EXPRESSION_GROUPS.flatMap(group => group.presets.map(preset => [preset.id, preset.label])));
const niceSeconds = seconds => Number.isFinite(seconds) ? String(Math.round(seconds * 100) / 100) : "–";
const copyPhase = phase => ({ ...phase, features: { ...phase.features } });
const note = (text, props = {}) => el("p", { class: "mmc-expression-note", text: t(text), ...props });
const button = (label, onclick, props = {}) => el("button", { class: "mmc-pill", type: "button",
  text: t(label), onclick, ...props });
const option = (value, label, selected) => el("option", { value, text: t(label), selected: value === selected });
const field = (label, control) => el("label", { class: "mmc-expression-field" }, [
  el("span", { text: t(label) }), control,
]);

let activeClose = null;

/** The owning prompt supplies the target checks and the atomic chip transaction. */
export function openExpressionComposer(anchor, { actors = [], cards = null, cardId = null, duration = null, recipe = null,
  build = buildExpression, apply, current = () => true, onClose = null, requiresAcknowledgement = () => false } = {}) {
  if (typeof apply !== "function") return null;
  activeClose?.();
  const whole = Array.isArray(cards);
  const editing = Boolean(recipe);
  const title = editing ? "Edit facial expression" : "Facial expression";
  const originalPhases = recipe?.phases?.length ? recipe.phases.map(copyPhase) : [copyPhase(DEFAULT_PHASE)];
  let actor = recipe?.actor ?? actors[0]?.handle ?? "";
  let boundCard = whole ? recipe?.card_id ?? "" : cardId;
  const phaseSets = {
    timed: !whole || boundCard ? originalPhases.map(phase => ({ ...copyPhase(phase),
      seconds: phase.seconds ?? DEFAULT_PHASE.seconds })) : null,
    untimed: whole && !boundCard ? [{ ...copyPhase(originalPhases[0]), seconds: null }] : null,
  };
  let active = 0, tab = "edit", details = false, closed = false, applying = false, applyError = "";
  let groupId = GROUP_BY_PRESET.get(originalPhases[0].preset)?.id ?? EXPRESSION_GROUPS[0].id;
  let unmount = () => {};
  const timed = () => !whole || Boolean(boundCard);
  const phases = () => timed() ? phaseSets.timed : phaseSets.untimed;
  const selectedCard = () => whole ? cards.find(row => row.id === boundCard) : null;
  const limit = () => selectedCard()?.duration ?? duration;
  const total = () => phases().reduce((sum, row) => sum + (row.seconds ?? 0), 0);
  const valid = () => !closed && current();
  const readDraft = () => ({
    kind: "expression", version: 1, actor, card_id: whole && boundCard ? boundCard : null,
    phases: phases().map(copyPhase),
  });

  const context = el("div", { class: "mmc-expression-context" });
  const phaseBar = el("div", { class: "mmc-expression-sequence" });
  const phaseFields = el("div", { class: "mmc-expression-fields" });
  const advanced = el("details", { class: "mmc-expression-details", ontoggle: event => { details = event.target.open; } });
  const editor = el("section", { class: "mmc-expression-editor" }, [context, phaseBar, phaseFields, advanced]);
  const previewText = el("pre", { class: "mmc-expression-preview-text", "aria-label": t("Prompt preview") });
  const preview = el("section", { class: "mmc-expression-preview", hidden: true }, [
    previewText, note("Expression timing is a prompt cue and may vary in the rendered video."),
  ]);
  const status = el("p", { class: "mmc-expression-status", role: "status", "aria-live": "polite", hidden: true });
  const count = el("span", { class: "mmc-expression-total", "aria-live": "polite" });
  const acknowledgement = el("input", { type: "checkbox", onchange: update });
  const confirmLayer = el("label", { class: "mmc-expression-ack", hidden: true }, [acknowledgement,
    el("span", { text: t("Use the written prompt for generation and keep existing refinement and translation results") })]);
  const submit = button(editing ? "Save technique chip" : "Add to prompt", submitRecipe, { class: "mmc-pill active" });
  const tabs = el("div", { class: "mmc-expression-tabs", role: "group", "aria-label": t("Expression controls") });
  const dialog = el("div", { class: "mmc-modal mmc-expression-dialog", role: "dialog", "aria-modal": true,
    "aria-label": t(title), onkeydown: trapFocus }, [
    el("div", { class: "mmc-modal-head mmc-expression-header" }, [
      el("strong", {}, [icon("face", 17), t(title)]),
      button("Close", close, { class: "mmc-close", text: "", "aria-label": t("Close") }),
    ]),
    tabs, editor, preview, status, confirmLayer,
    el("div", { class: "mmc-expression-footer" }, [count, button("Cancel", close), submit]),
  ]);
  dialog.querySelector(".mmc-close").append(icon("close", 15));
  const overlay = el("div", { class: "mmc-overlay mmc-expression-overlay", onpointerdown: event => {
    if (event.target === overlay && !applying) close();
  } }, [dialog]);

  function trapFocus(event) {
    event.stopPropagation();
    if (event.key !== "Tab") return;
    const controls = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), summary")]
      .filter(control => control.getClientRects().length);
    if (!controls.length) return;
    const index = controls.indexOf(document.activeElement);
    if (event.shiftKey && index <= 0) { event.preventDefault(); controls.at(-1).focus(); }
    else if (!event.shiftKey && (index < 0 || index === controls.length - 1)) {
      event.preventDefault(); controls[0].focus();
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    unmount();
    if (activeClose === close) activeClose = null;
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    onClose?.();
  }

  function showTab(next) {
    tab = next;
    editor.hidden = tab !== "edit";
    preview.hidden = tab !== "preview";
    for (const toggle of tabs.children) toggle.setAttribute("aria-pressed", String(toggle.dataset.tab === tab));
    update();
  }

  function selectControl(values, value, onchange, props = {}) {
    return el("select", { onchange: event => onchange(event.target.value), ...props },
      values.map(row => option(row.id, row.label, value)));
  }

  function renderContext() {
    const people = [{ id: "", label: "Choose a cast member" },
      ...actors.map(row => ({ id: row.handle, label: row.label && row.label !== row.handle
        ? `${row.label} · @${row.handle}` : `@${row.handle}` }))];
    const choices = [{ id: "", label: "Where this cast member appears" },
      ...(cards ?? []).map(row => ({ id: row.id, label: row.label ?? t("Card") }))];
    if (actor && !actors.some(row => row.handle === actor)) people.push({ id: actor, label: `@${actor}` });
    if (whole && boundCard && !selectedCard()) choices.push({ id: boundCard, label: "Card unavailable" });
    context.replaceChildren(
      field("Expression cast member", selectControl(people, actor, value => { actor = value; changed(); }, {
        disabled: !actors.length,
      })),
      ...(whole ? [field("Expression target", selectControl(choices, boundCard, value => {
        const first = phases()[0];
        boundCard = value;
        if (timed() && !phaseSets.timed) phaseSets.timed = [{ ...copyPhase(first), seconds: DEFAULT_PHASE.seconds }];
        if (!timed() && !phaseSets.untimed) phaseSets.untimed = [{ ...copyPhase(first), seconds: null }];
        active = Math.min(active, phases().length - 1);
        groupId = GROUP_BY_PRESET.get(phases()[active].preset)?.id ?? EXPRESSION_GROUPS[0].id;
        renderPhase();
      }))] : []),
    );
  }

  function renderPhaseBar() {
    if (!timed()) { phaseBar.replaceChildren(); phaseBar.hidden = true; return; }
    phaseBar.hidden = false;
    const list = phases();
    const start = Math.floor(active / PAGE_SIZE) * PAGE_SIZE;
    let end = 0;
    const slots = list.flatMap((phase, index) => {
      const begin = end;
      end = end + (Number.isFinite(phase.seconds) ? phase.seconds : 0);
      if (index < start || index >= start + PAGE_SIZE) return [];
      const name = t(PRESET_LABEL.get(phase.preset) ?? "Facial expression");
      const control = button(name, () => selectActive(index), {
        class: "mmc-pill mmc-expression-step", text: "", "aria-pressed": String(active === index),
        "aria-label": t("Expression step {step}", { step: index + 1 }),
        "data-step": index,
      });
      control.append(el("span", { text: `${index + 1}. ${name}` }),
        el("small", { text: t("{start}–{end} s", { start: niceSeconds(begin), end: niceSeconds(end) }) }));
      return [control];
    });
    const navigate = (index, label) => button(label, () => selectActive(index), {
      class: "mmc-pill mmc-expression-icon", text: "", "aria-label": t(label),
    });
    const controls = [];
    if (start > 0) {
      const previous = navigate(start - 1, "Previous expression steps");
      previous.append(el("span", { text: "‹", "aria-hidden": "true" }));
      controls.push(previous);
    }
    controls.push(...slots);
    if (start + PAGE_SIZE < list.length) {
      const next = navigate(start + PAGE_SIZE, "Next expression steps");
      next.append(el("span", { text: "›", "aria-hidden": "true" }));
      controls.push(next);
    }
    phaseBar.replaceChildren(el("div", { class: "mmc-expression-steps", role: "group",
      "aria-label": t("Expression sequence") }, controls));
  }

  function focusPhase() {
    phaseBar.querySelector(`[data-step="${active}"]`)?.focus({ preventScroll: true });
  }

  function changed(repaintSteps = false) {
    applyError = "";
    if (repaintSteps) renderPhaseBar();
    update();
  }

  function renderPhase() {
    const list = phases(), phase = list[active];
    const group = EXPRESSION_GROUPS.find(row => row.id === groupId) ?? GROUP_BY_PRESET.get(phase.preset);
    renderPhaseBar();
    const family = selectControl(EXPRESSION_GROUPS, group.id, value => {
      groupId = value;
      const next = EXPRESSION_GROUPS.find(row => row.id === value);
      if (!next.presets.some(row => row.id === phase.preset)) phase.preset = next.presets[0].id;
      renderPhase();
      phaseFields.querySelector("select")?.focus({ preventScroll: true });
    });
    const preset = selectControl(group.presets, phase.preset, value => { phase.preset = value; changed(true); });
    const intensity = selectControl(EXPRESSION_INTENSITIES, phase.intensity, value => { phase.intensity = value; changed(); });
    const seconds = timed() ? field("Hold (seconds)", el("input", {
      type: "number", min: MIN_SECONDS, step: MIN_SECONDS, value: Number.isFinite(phase.seconds) ? phase.seconds : "",
      oninput: event => { phase.seconds = event.target.valueAsNumber; changed(true); },
    })) : null;
    const tools = timed() ? el("div", { class: "mmc-expression-tools" }, [
      button("Add expression step", () => insertPhase(false), { class: "mmc-pill mmc-expression-add",
        text: `+ ${t("Next expression")}`, disabled: list.length >= MAX_EXPRESSION_PHASES }),
      ...[
        ["Move step earlier", "↑", active === 0, () => movePhase(-1)],
        ["Move step later", "↓", active === list.length - 1, () => movePhase(1)],
        ["Duplicate step", "⧉", list.length >= MAX_EXPRESSION_PHASES, () => insertPhase(true)],
        ["Remove step", "×", list.length < 2, removePhase],
      ].map(([label, glyph, disabled, action]) => button(label, action, {
        class: "mmc-pill mmc-expression-icon", text: glyph, title: t(label), "aria-label": t(label), disabled,
      })),
    ]) : null;
    phaseFields.replaceChildren(el("div", { class: "mmc-expression-phase-controls", "data-timed": String(timed()) }, [
      field("Expression family", family), field("Expression preset", preset), field("Intensity", intensity), seconds,
    ]), ...(tools ? [tools] : []));
    advanced.open = details;
    advanced.replaceChildren(
      el("summary", { text: t("Fine-tune facial features") }),
      note("Left and right are from the cast member’s perspective."),
      el("div", { class: "mmc-expression-feature-grid" }, EXPRESSION_FEATURES.map(feature => field(feature.label,
        selectControl([{ id: "", label: "Use preset" }, ...feature.options], phase.features[feature.id] ?? "", value => {
          if (value) phase.features[feature.id] = value;
          else delete phase.features[feature.id];
          changed();
        })))),
    );
    changed();
  }

  function selectActive(index) {
    active = index;
    groupId = GROUP_BY_PRESET.get(phases()[active].preset)?.id ?? EXPRESSION_GROUPS[0].id;
    renderPhase();
    focusPhase();
  }

  function insertPhase(duplicate) {
    const list = phases();
    if (list.length >= MAX_EXPRESSION_PHASES) return;
    const left = Number.isFinite(limit()) ? Math.round((limit() - total()) * 10) / 10 : 1;
    const next = duplicate ? copyPhase(list[active]) : { ...copyPhase(DEFAULT_PHASE), seconds: left > 0 ? Math.min(1, left) : 1 };
    list.splice(active + 1, 0, next);
    selectActive(active + 1);
  }

  function movePhase(offset) {
    const next = active + offset;
    if (next < 0 || next >= phases().length) return;
    const list = phases();
    [list[active], list[next]] = [list[next], list[active]];
    selectActive(next);
  }

  function removePhase() {
    if (phases().length < 2) return;
    phases().splice(active, 1);
    selectActive(Math.min(active, phases().length - 1));
  }

  function assess() {
    if (!valid()) return { issue: t("This prompt target changed. Reopen the expression composer.") };
    if (!actors.some(row => row.handle === actor)) return { issue: t(actors.length
      ? "Choose a cast member" : "Add a cast member to direct an expression.") };
    if (whole && boundCard && !selectedCard()) return { issue: t("Choose an available card for timed expressions.") };
    if (timed() && phases().some(row => !Number.isFinite(row.seconds) || row.seconds < MIN_SECONDS)) {
      return { issue: t("Enter a positive hold time for every expression step.") };
    }
    if (timed() && Number.isFinite(limit()) && total() - limit() > 1e-6) {
      return { issue: t("The expression sequence is longer than this card.") };
    }
    try {
      const input = readDraft(), body = build(input);
      if (typeof body === "string" && body.trim()) return { input, body };
      return { issue: t("Could not build the expression prompt.") };
    } catch (error) {
      return { issue: t(error?.message || "Could not build the expression prompt.") };
    }
  }

  function update() {
    const state = assess();
    const needsAck = Boolean(requiresAcknowledgement());
    count.textContent = timed() ? Number.isFinite(limit())
      ? t("{total} / {max} s", { total: niceSeconds(total()), max: niceSeconds(limit()) })
      : t("{time} s total", { time: niceSeconds(total()) })
      : t("Untimed expression");
    previewText.textContent = state.body ?? "";
    const problem = applyError || state.issue;
    status.hidden = !problem;
    status.textContent = problem ?? "";
    confirmLayer.hidden = !needsAck;
    submit.disabled = applying || Boolean(state.issue) || needsAck && !acknowledgement.checked;
  }

  async function submitRecipe() {
    const state = assess();
    if (!state.input) { update(); return; }
    if (submit.disabled) return;
    applying = true;
    applyError = "";
    update();
    try {
      const result = await apply(state.input, state.body, { acknowledged: acknowledgement.checked });
      if (result === false || result?.ok === false) {
        applyError = t(result?.reason || "This prompt target changed. Reopen the expression composer.");
      } else close();
    } catch (error) {
      applyError = t(error?.message || "Could not apply the expression prompt.");
    } finally {
      applying = false;
      if (!closed) update();
    }
  }

  for (const [id, label] of [["edit", "Expression sequence"], ["preview", "Prompt preview"]]) {
    tabs.append(button(label, () => showTab(id), { "aria-pressed": String(tab === id), "data-tab": id }));
  }
  renderContext();
  renderPhase();
  unmount = mountOverlay(overlay, () => { if (!applying) close(); });
  activeClose = close;
  (context.querySelector("select:not(:disabled)") ?? dialog.querySelector(".mmc-close")).focus({ preventScroll: true });
  return close;
}
