// Atomic presentation only. The exact inline syntax is saved in data-say;
// neither a translated label nor a visual line break can become model input.
import { el, icon } from "./dom.js";
import { t } from "./i18n.js";
import { parseTechniques } from "./technique-syntax.js";
import { PERSONAL_PROMPT_CHIP } from "./personal-prompt-insert.js";
import { tagIndex } from "./state.js";

const HANDLES = /(?:(?<![\w@])|(?<=\(S))@(?:([A-Za-z]+-\d+)(?::[a-z]+)?|([A-Za-z][A-Za-z0-9_]*))(?![A-Za-z0-9_-])/g;

export function techniqueChip(technique, { editable = true } = {}) {
  const handles = [...new Set([...technique.text.matchAll(HANDLES)].map(match => match[1] ?? match[2]))];
  const preview = technique.text.replace(/\s+/g, " ").trim();
  const kind = technique.recipe?.kind;
  const personal = technique.id.startsWith(PERSONAL_PROMPT_CHIP);
  const swap = technique.id === PERSONAL_PROMPT_CHIP + "swap-composer";
  const name = kind === "expression" ? t("Expression") : technique.title;
  const heading = kind === "environment" ? t("Environment sounds") : kind === "screen-text" ? t("Screen text") : null;
  const text = [
    el("span", { class: "mmc-technique-chip-title", text: name }),
    document.createTextNode(" "),
    ...(swap ? handles.map(handle => el("span", { class:`mmc-ref mmc-tag-${tagIndex(handle)}`,
      "data-swap-citation":handle, dir:"ltr", text:"@" + handle })) : []),
    el("span", { class: "mmc-technique-chip-preview", text: preview }),
  ];
  return el("span", {
    class: `mmc-technique-chip${personal ? " mmc-personal-prompt-chip" : ""}`, contenteditable: "false",
    "data-say": technique.raw, "data-technique": technique.id,
    "data-technique-instance": technique.instance,
    ...(handles.length ? { "data-technique-handles": handles.join(",") } : {}),
    title: `${heading ? `${editable ? t("Edit") + ": " : ""}${heading} — ${name}`
      : t(editable ? "Edit technique — {name}" : "Technique — {name}", { name })}\n${technique.text}`,
    "aria-label": heading ? `${heading} — ${name}` : t("Technique — {name}", { name }),
  }, [
    el("span", { class: "mmc-technique-chip-icon", "aria-hidden": "true" }, [
      personal ? "Aa" : icon(kind === "environment" ? "audio" : kind === "screen-text" ? "edit" : kind === "expression" ? "face" : "video"),
    ]),
    // Native inline wrapping keeps the whole text visible. The chip's frame
    // and contents fade together only at continuation edges.
    el("span", { class: "mmc-technique-chip-text" }, text),
  ]);
}

/** The caller renders only prose outside Technique spans. Its dialogue and
 * reference parsers never reinterpret literals inside the outermost atom. */
export function techniqueNodes(text, renderText = value => [document.createTextNode(value)], options = {}) {
  text = String(text ?? "");
  const out = [];
  let at = 0;
  for (const technique of parseTechniques(text)) {
    if (technique.start < at) continue;
    if (technique.start > at) out.push(...renderText(text.slice(at, technique.start), at));
    out.push(techniqueChip(technique, options));
    at = technique.end;
  }
  if (at < text.length) out.push(...renderText(text.slice(at), at));
  return out;
}
