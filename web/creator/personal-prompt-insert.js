import { el } from "./dom.js";
import { t } from "./i18n.js";
import { libraryLabel } from "./personal-prompt-library-labels.js";
import { serializeTechnique, unwrapTechniques } from "./technique-syntax.js";
import { rememberBfsTextInsertion } from "./bfs-swap-card.js";

export const PERSONAL_PROMPT_CHIP = "personal-prompt/";

export function personalPromptResultEditor(field, launcher = field.libraryButton) {
  if (!launcher) return field;
  return el("div", { class: "mmc-prompt-result-editor" }, [
    el("div", { class: "mmc-personal-prompt-field-tools" }, [launcher]), field,
  ]);
}

export function mayInsertPersonalPrompt(box) {
  const field = box?.root;
  return field?.isConnected && field.getAttribute("contenteditable") === "true"
    && field.getAttribute("aria-disabled") !== "true" && !field.closest("[inert], fieldset:disabled");
}

export function personalPromptButton(boxForField, { limit = Infinity, disabled = false,
  capture = box => box.captureInsertion() } = {}) {
  const label = t("Insert personal prompt") + " · " + libraryLabel("Replacement composer");
  let opening = false;
  return el("button", { type: "button", class: "mmc-pill mmc-personal-prompt-launch", text: "Aa",
    title: label, "aria-label": label, "aria-haspopup": "dialog", "aria-expanded": "false", disabled,
    onpointerdown: event => { if (event.button === 0) event.preventDefault(); event.stopPropagation(); },
    onclick: async event => {
      event.stopPropagation();
      const box = boxForField();
      if (opening || !mayInsertPersonalPrompt(box)) return;
      const original = box.getValue(), owner = box.hooks.techniqueOwner?.();
      const spot = capture(box);
      const current = () => mayInsertPersonalPrompt(box) && boxForField() === box
        && box.hooks.techniqueOwner?.() === owner && box.getValue() === original;
      const launcher = event.currentTarget;
      const reset = () => { opening = false; launcher.setAttribute("aria-expanded", "false"); };
      opening = true;
      launcher.setAttribute("aria-expanded", "true");
      try {
        const [{ openPersonalPromptLibrary }, { personalPromptContext }] = await Promise.all([
          import("./personal-prompt-library.js"), import("./personal-prompt-context.js"),
        ]);
        if (!current()) { reset(); return; }
        const { swapContext, signature } = personalPromptContext(box);
        const isInsertionCurrent = () => current() && personalPromptContext(box).signature === signature;
        openPersonalPromptLibrary({ swapContext, isInsertionCurrent, onClose: reset, onInsert: ({ mode, entry }) => {
          if (!current()) throw Error(t("This prompt changed. Open the library again."));
          const prompt = unwrapTechniques(entry.prompt);
          if (!prompt.trim()) return false;
          const authored = mode === "chip" ? serializeTechnique({ id: PERSONAL_PROMPT_CHIP + entry.id,
            title: entry.title.trim() || t("Personal prompt"), text: prompt }) : prompt;
          const after = original.slice(0, spot.start) + authored + original.slice(spot.end);
          if (limit !== Infinity && Array.from(unwrapTechniques(after)).length > limit) {
            throw Error(t("This field allows up to {count} characters.", { count: limit }));
          }
          if (mode === "text" && entry.id === "swap-composer") rememberBfsTextInsertion(owner, authored);
          box.replaceRange(spot, authored);
          if (mode === "chip" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const chip = [...box.root.querySelectorAll(".mmc-technique-chip")].find(node => node.dataset.say === authored);
            chip?.animate?.([{ opacity: 0.4, transform: "scale(.96)" }, { opacity: 1, transform: "scale(1)" }],
              { duration: 180, easing: "cubic-bezier(.2,.75,.3,1)" });
          }
          return true;
        } });
      } catch (error) {
        reset();
        throw error;
      }
    },
  });
}
