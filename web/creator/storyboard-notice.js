import { el } from "./dom.js";
import { restrictionNote } from "./option-notes.js";

export function storyboardGuidance(lines) {
  return el("div", { class: `mmc-storyboard-guidance${lines.length > 7 ? " mmc-storyboard-guidance-long" : ""}`, role: "note" },
    lines.map((line) => line?.restriction
      ? restrictionNote(line.text) : el("p", { text: typeof line === "string" ? line : line.text })));
}
