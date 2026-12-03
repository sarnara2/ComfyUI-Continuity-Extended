import { PromptBox } from "./prompt.js";
import { el } from "./dom.js";
import { personalPromptButton } from "./personal-prompt-insert.js";
import { unwrapTechniques } from "./technique-syntax.js";

/** A plain-field host can retain its .value and edit callback while storing atoms. */
export function personalPromptField(value, changed, { rows = 2, limit = Infinity, placeholder = "", disabled = false,
  singleLine = false, plainValue = false, className = "", ariaLabel = "", personalPromptMode = "generic" } = {}) {
  let accepted = String(value ?? "");
  const output = text => {
    const value = plainValue ? unwrapTechniques(text) : text;
    return singleLine ? value.replace(/[\r\n]+/g, " ") : value;
  };
  const box = new PromptBox({ citationOnly: true, editableChips: true, placeholder, singleLine, personalPromptMode,
    getState: () => ({ prompt: accepted, assets: [] }),
    onInput(text) {
      if (root.disabled || root.closest("fieldset:disabled") ||
          (limit !== Infinity && Array.from(unwrapTechniques(text)).length > limit)) {
        box.setValue(accepted);
        return;
      }
      accepted = text;
      changed?.(output(text), root);
    },
  });
  const root = box.root;
  const button = personalPromptButton(() => box, { limit });
  root.classList.add("mmc-personal-prompt-field");
  if (className) root.classList.add(...className.split(/\s+/).filter(Boolean));
  if (ariaLabel) root.setAttribute("aria-label", ariaLabel);
  if (singleLine) {
    root.classList.add("mmc-personal-prompt-single-line");
    root.setAttribute("aria-multiline", "false");
  }
  root.style.setProperty("--mmc-personal-prompt-rows", rows);
  root.libraryButton = button;
  root.promptBox = box;
  root.promptSelection = () => {
    const { start, end } = box.captureInsertion();
    const text = box.getValue();
    return { start: output(text.slice(0, start)).length, end: output(text.slice(0, end)).length };
  };
  Object.defineProperties(root, {
    value: { get: () => output(box.getValue()), set: text => { accepted = String(text ?? ""); box.setValue(accepted); } },
    placeholder: { set: text => { root.dataset.placeholder = text; } },
    disabled: { get: () => root.getAttribute("contenteditable") !== "true", set: value => {
      root.contentEditable = String(!value);
      root.setAttribute("aria-disabled", String(Boolean(value)));
      button.disabled = Boolean(value);
    } },
  });
  root.disabled = disabled;
  root.value = accepted;
  root.addEventListener("beforeinput", event => {
    if (root.closest("fieldset:disabled") || singleLine && /^(insertParagraph|insertLineBreak)$/.test(event.inputType)) {
      event.preventDefault();
    }
  });
  return root;
}

export function personalPromptControl(field, className = "") {
  return el("div", { class: `mmc-personal-prompt-control ${className}` }, [
    field, el("div", { class: "mmc-personal-prompt-field-tools" }, [field.libraryButton]),
  ]);
}
