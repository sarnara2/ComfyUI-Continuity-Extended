import { el } from "./dom.js";

// Callers identify actual requirements; translated prose is never classified by keywords.
export function restrictionNote(text, props = {}) {
  if (!text) return null;
  return el("div", { ...props, role: props.role || "note",
    class: [props.class, "mmc-option-restriction"].filter(Boolean).join(" ") }, [
    el("strong", { text }),
  ]);
}
