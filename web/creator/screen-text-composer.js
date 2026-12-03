import { personalPromptControl, personalPromptField } from "./personal-prompt-field.js";
import { unwrapTechniques } from "./technique-syntax.js";
// Prompt authoring only: no raster overlay, font download, or render settings.
import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { PromptBox } from "./prompt.js";
import { openTechniqueTargetPicker } from "./technique-target-picker.js";

export const SCREEN_TEXT_OPTIONS = {
  surface: ["Sign", "Shop sign", "Billboard", "Poster", "Road sign", "Neon sign", "Screen", "Phone screen", "Computer display", "Book cover", "Product label", "Package", "Clothing", "Wall lettering", "Title card", "Subtitle", "Floating title", "Holographic display"],
  position: ["Above the entrance", "On the door", "On the wall", "On the window", "On the object", "In the foreground", "In the background", "Upper left", "Upper center", "Upper right", "Center left", "Center", "Center right", "Lower left", "Lower center", "Lower right", "Along the bottom edge", "Along the top edge"],
  font: ["Simple sans serif", "Classic serif", "Bold display lettering", "Thin elegant lettering", "Handwritten lettering", "Brush lettering", "Monospaced lettering", "Rounded lettering", "Condensed lettering", "Retro lettering", "Futuristic lettering", "Traditional calligraphy"],
  size: ["Small", "Medium", "Large", "Very large"],
  weight: ["Regular", "Light", "Bold", "Heavy"],
  color: ["White", "Black", "Warm white", "Amber", "Red", "Blue", "Green", "Silver", "Gold", "Pastel pink", "Turquoise", "Purple"],
  finish: ["Plain lettering", "Thin outline", "Soft shadow", "Raised lettering", "Engraved lettering", "Painted lettering", "Glowing neon", "Illuminated lettering", "Metal lettering", "Worn lettering", "Translucent lettering"],
  entrance: ["Visible from the start", "Appears at the chosen time", "Fades in", "Drops from above", "Rises slowly from below", "Slides in from the left", "Slides in from the right", "Types on letter by letter", "Reveals behind the camera movement", "Lights up gradually"],
  hold: ["Stays fixed in place", "Stops at the chosen position", "Moves slowly left to right", "Moves slowly right to left", "Scrolls upward", "Follows the referenced surface", "Gentle floating motion"],
  exit: ["Visible until the end", "Disappears at the chosen time", "Fades out", "Slides out of frame", "Lights switch off"],
};
const WORDS = {
  "Sign":"a sign", "Shop sign":"a shop sign", "Simple sans serif":"simple sans-serif lettering",
  "Above the entrance":"above the entrance", "Visible from the start":"visible from the start",
};
const clean = value => String(value ?? "").trim().replace(/<\/?mmc-technique\b[^>]*>/gi, "");
const phrase = value => WORDS[value] ?? clean(value).toLowerCase();
export function screenTextRecipe(input = {}, duration = null) {
  const finite = value => typeof value === "number" && Number.isFinite(value);
  const limit = finite(duration) && duration > 0 ? duration : null;
  const cfg = { kind: "screen-text", version: 1, literal: "", surface: "Sign", position: "Above the entrance",
    font: "Simple sans serif", size: "Medium", weight: "Regular", color: "White", finish: "Plain lettering",
    entrance: "Visible from the start", hold: "Stays fixed in place", exit: "Visible until the end",
    start: 0, end: null, spacing: "", custom: "", target: "", ...input };
  for (const key of ["literal", "surface", "position", "font", "size", "weight", "color", "finish", "entrance", "hold", "exit", "spacing", "custom", "target"]) cfg[key] = clean(cfg[key]);
  cfg.kind = "screen-text"; cfg.version = 1;
  cfg.start = Math.max(0, finite(cfg.start) ? cfg.start : 0);
  cfg.end = finite(cfg.end) ? Math.max(0, cfg.end) : null;
  if (limit != null) { cfg.start = Math.min(cfg.start, limit); if (cfg.end != null) cfg.end = Math.min(cfg.end, limit); }
  return cfg;
}
export function buildScreenText(input, duration = null) {
  const cfg = screenTextRecipe(input, duration);
  if (!cfg.literal || cfg.end != null && cfg.end <= cfg.start) return "";
  // Official screen text syntax quotes the exact inscription. JSON escaping
  // keeps user newlines and quotation marks from swallowing the instruction.
  const literal = JSON.stringify(cfg.literal);
  return `On-screen text: ${literal}. Display the exact quoted text as ${phrase(cfg.surface)} ${phrase(cfg.position)}${cfg.target ? ` on ${cfg.target}` : ""}. `
    + `Use ${phrase(cfg.size)}, ${phrase(cfg.weight)}, ${phrase(cfg.color)} ${phrase(cfg.font)}, ${phrase(cfg.finish)}${cfg.spacing ? `, ${cfg.spacing}` : ""}. `
    + `Timing: ${cfg.start === 0 ? "from the beginning" : `from ${cfg.start} seconds`}${cfg.end == null ? " until the video ends" : ` until ${cfg.end} seconds`}. `
    + `${phrase(cfg.entrance)}; ${phrase(cfg.hold)}; ${phrase(cfg.exit)}.${cfg.custom ? ` ${cfg.custom}` : ""}`;
}

export function openScreenTextComposer({ target, edit = null }) {
  let cfg = screenTextRecipe(edit?.recipe, target.duration), closed = false, unmount = () => {};
  const oldFocus = document.activeElement;
  const close = () => { if (closed) return; closed = true; targetBox.dispose?.(); unmount(); if (oldFocus?.isConnected) oldFocus.focus?.(); };
  const notice = el("div", { class: "mmc-composer-notice", role: "status", "aria-live": "polite" });
  let previewEdited = false;
  const preview = personalPromptField("", () => { previewEdited = true; },
    { className: "mmc-composer-preview", rows: 6, plainValue: true, ariaLabel: t("Text to insert") });
  function update() { previewEdited = false; preview.value = buildScreenText(cfg, target.duration); }
  function textField(label, key, multiline = false) {
    const input = personalPromptField(cfg[key], value => { cfg[key] = value; update(); },
      { rows: multiline ? 3 : 1, singleLine: !multiline, plainValue: true, ariaLabel: t(label) });
    return el("div", { class: "mmc-composer-field" }, [el("strong", { text: t(label) }), personalPromptControl(input)]);
  }
  function choice(label, key) {
    const input = personalPromptField(cfg[key], value => { cfg[key] = value; paint(); update(); },
      { singleLine: true, plainValue: true, ariaLabel: `${t(label)} · ${t("Custom value")}` });
    const pills = SCREEN_TEXT_OPTIONS[key].map(value => el("button", { type: "button", class: "mmc-pill",
      text: t(value), onclick: () => { cfg[key] = value; input.value = value; paint(); update(); } }));
    const paint = () => pills.forEach((button, index) => { const on = cfg[key] === SCREEN_TEXT_OPTIONS[key][index]; button.classList.toggle("active", on); button.setAttribute("aria-pressed", String(on)); });
    paint();
    return el("section", { class: "mmc-composer-choice" }, [el("strong", { text: t(label) }), el("div", { class: "mmc-composer-pills" }, pills), personalPromptControl(input)]);
  }
  let authoredTarget = cfg.target;
  const targetBox = new PromptBox({ ...target.getPreviewHooks(), citationOnly: true, editableChips: true, personalPrompts: true,
    placeholder: t("Type a description or @ to cite registered material"),
    getState: () => ({ ...(target.getPreviewHooks().getState?.() ?? { assets: [] }), prompt: authoredTarget }),
    onInput: value => { authoredTarget = value; cfg.target = unwrapTechniques(value); update(); } });
  targetBox.root.setAttribute("aria-label", t("Referenced surface (optional)"));
  targetBox.setValue(authoredTarget);
  const targetChoose = el("button", { class: "mmc-pill", type: "button", text: t("Choose by tag"), onclick: () => openTechniqueTargetPicker({
    getBindings: () => target.bindings, selectedIds: [], onSelect: rows => {
      authoredTarget = rows.map(row => `@${row.handle}`).join(" and ");
      cfg.target = authoredTarget; targetBox.setValue(authoredTarget); update();
    }, returnFocus: targetChoose,
  }) });
  const timing = el("section", { class: "mmc-composer-choice" }, [el("strong", { text: t("Appearance time") })]);
  const start = el("input", { type: "number", min: "0", step: "0.1", value: String(cfg.start), "aria-label": t("Start time (seconds)") });
  const end = el("input", { type: "number", min: "0", step: "0.1", value: cfg.end == null ? "" : String(cfg.end), placeholder: t("Video end"), "aria-label": t("End time (seconds)") });
  if (Number.isFinite(target.duration) && target.duration > 0) { start.max = end.max = String(target.duration); }
  const sync = () => { cfg = screenTextRecipe({ ...cfg, start: Number(start.value), end: end.value.trim() ? Number(end.value) : null }, target.duration); start.value = String(cfg.start); end.value = cfg.end == null ? "" : String(cfg.end); update(); };
  start.addEventListener("change", sync); end.addEventListener("change", sync);
  const presets = [["Whole video", 0, null], ["Beginning", 0, Number.isFinite(target.duration) ? target.duration / 3 : null],
    ["Middle", Number.isFinite(target.duration) ? target.duration / 3 : 1, Number.isFinite(target.duration) ? target.duration * 2 / 3 : null],
    ["Near the end", Number.isFinite(target.duration) ? target.duration * 2 / 3 : 2, null]];
  timing.append(el("div", { class: "mmc-composer-pills" }, presets.map(([label, from, to]) => el("button", { type: "button", class: "mmc-pill", text: t(label), onclick: () => { start.value = String(from); end.value = to == null ? "" : String(to); sync(); } }))),
    el("div", { class: "mmc-composer-time" }, [el("label", {}, [el("span", { text: t("Start time (seconds)") }), start]), el("label", {}, [el("span", { text: t("End time (seconds)") }), end])]));
  const apply = () => {
    const problem = target.blockedReason?.();
    if (!target.isValid?.() || problem) { notice.textContent = problem || t("This prompt target has changed. Reopen the technique library."); return; }
    const text = clean(preview.value);
    if (!cfg.literal || !text || cfg.end != null && cfg.end <= cfg.start) { notice.textContent = t("Enter text and choose an end time after the start time."); return; }
    const answer = target.apply({ item: { id: "screen-text", title: t("Screen text") }, text,
      recipe: { ...cfg, ...(previewEdited ? { customPreview: text } : {}) }, instance: edit?.instance, allowRefined: acknowledge.checked });
    if (answer?.ok) close(); else notice.textContent = t(answer?.reason || "The technique chip could not be changed.");
  };
  const acknowledge = el("input", { type: "checkbox" });
  const sections = [textField("Exact screen text", "literal", true),
    choice("Text surface", "surface"), choice("Position", "position"),
    el("section", { class: "mmc-composer-choice" }, [el("strong", { text: t("Referenced surface (optional)") }), targetBox.frame, targetChoose]),
    choice("Lettering style", "font"), choice("Lettering size", "size"), choice("Lettering weight", "weight"),
    choice("Lettering color", "color"), choice("Lettering appearance", "finish"), textField("Spacing or extra appearance", "spacing"),
    timing, choice("Entrance", "entrance"), choice("While visible", "hold"), choice("Exit", "exit"), textField("Additional instructions", "custom", true),
    el("p", { class: "mmc-hint", text: t("This writes a video prompt, not a graphic overlay. Exact fonts, spelling and timing depend on the model.") }),
    el("div", { class: "mmc-composer-field" }, [el("strong", { text: t("Text to insert") }), personalPromptControl(preview)]),
    ...(target.requiresRefineAcknowledgement?.() ? [el("label", {}, [acknowledge, document.createTextNode(t("Use this original field instead of its active result"))])] : [])];
  const content = el("div", { class: "mmc-composer-main" });
  const tabs = el("nav", { class: "mmc-composer-tabs", role: "tablist", "aria-label": t("Screen text") });
  const pages = [["Text surface", 0, 4], ["Lettering appearance", 4, 10], ["Appearance time", 10, 15], ["Preview", 15, sections.length]];
  function showPage(page) {
    content.replaceChildren(...sections.slice(pages[page][1], pages[page][2]));
    tabs.replaceChildren(...pages.map(([label], index) => el("button", { class: "mmc-pill" + (page === index ? " active" : ""), type: "button", role: "tab", "aria-selected": String(index === page), text: t(label), onclick: () => showPage(index) })));
  }
  const dialog = el("div", { class: "mmc-modal mmc-screen-text-composer", role: "dialog", "aria-modal": "true", "aria-label": t("Screen text") }, [
    el("header", { class: "mmc-composer-header" }, [el("strong", { text: t("Screen text") }), el("span", { class: "mmc-hint", text: target.label }), el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"), onclick: close }, [icon("close", 18)])]), tabs, notice, content,
    el("footer", { class: "mmc-composer-footer" }, [el("button", { type: "button", class: "mmc-pill", text: t("Cancel"), onclick: close }),
      el("button", { type: "button", class: "mmc-pill active", text: t(edit ? "Save changes" : "Add chip"), onclick: apply })])]);
  const overlay = el("div", { class: "mmc-overlay mmc-screen-text-overlay" }, [dialog]);
  overlay.addEventListener("pointerdown", event => { if (event.target === overlay) close(); });
  unmount = mountOverlay(overlay, close); update(); showPage(edit ? 3 : 0);
  if (edit?.recipe?.customPreview) { preview.value = edit.recipe.customPreview; previewEdited = true; }
  content.querySelector("[contenteditable='true']")?.focus();
  return { close };
}
