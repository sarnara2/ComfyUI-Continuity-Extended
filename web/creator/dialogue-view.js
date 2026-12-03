import { el, icon } from "./dom.js";
import { t } from "./i18n.js";
import { parseDialogue, parseNonverbal, automaticSpeechRanges } from "./dialogue.js";
import { hasExperimentalSpeechEffects } from "./speech-advanced.js";

export function dialogueChip(span, onEdit = null, { speech = null, prefix = [], suffix = [] } = {}) {
  if (!span.complete) return el("span", { class: "mmc-dialogue-incomplete",
    "data-say": span.raw, contenteditable: "false", text: span.raw,
    title: t("Unfinished dialogue: add </d> after the spoken words.") });
  const language = t(span.language || "Language not set");
  return el("span", { class: "mmc-say mmc-dialogue", contenteditable: "false",
    "data-say": speech?.raw ?? span.raw, "data-language": span.language,
    title: onEdit ? t("Edit dialogue — {language}", { language }) : t("Dialogue — {language}", { language }),
    ...(onEdit ? { role: "button", tabindex: "0",
      onclick: (event) => { event.preventDefault(); event.stopPropagation(); onEdit(span); },
      onkeydown: (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation(); onEdit(span);
      } } : {}),
  }, [el("span", { class: "mmc-speech-chip-text" }, [...prefix,
    el("span", { class: "mmc-dialogue-icon", "aria-hidden": "true" }, [icon("speech")]),
    el("span", { class: "mmc-dialogue-language", text: language }),
    ...(hasExperimentalSpeechEffects(span.words) ? [el("span", {
      class: "mmc-dialogue-experimental", text: t("Experimental"),
    })] : []),
    el("span", { class: "mmc-dialogue-words", text: span.words }), ...suffix])]);
}

export function nonverbalChip(span, renderText = value => [document.createTextNode(value)], onEdit = null) {
  return el("span", { class: "mmc-say mmc-nonverbal", contenteditable: "false",
    "data-say": span.raw, "data-nonverbal": "",
    ...(span.who.length ? { "data-speakers": span.who.join(",") } : {}),
    title: t(onEdit ? "Edit nonverbal sound" : "Nonverbal sound"),
    ...(onEdit ? { role: "button", tabindex: "0",
      onclick: event => { event.preventDefault(); event.stopPropagation(); onEdit(span); },
      onkeydown: event => {
        if (!["Enter", " "].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation(); onEdit(span);
      } } : {}),
  }, [el("span", { class: "mmc-speech-chip-text" }, [
    ...renderText(span.raw.slice(0, span.phraseStart - span.start - Number(span.bounded))),
    el("span", { class: "mmc-dialogue-icon", "aria-hidden": "true" }, [icon("audio")]),
    el("span", { class: "mmc-nonverbal-words", text: span.phrase })])]);
}

export function dialogueNodes(text, renderText = (value) => [document.createTextNode(value)], onEdit = null, options = {}) {
  const out = [];
  let at = 0;
  const explicit = Array.isArray(options.ranges);
  const chosen = explicit ? options.ranges : automaticSpeechRanges(text);
  const dialogues = parseDialogue(text), sounds = parseNonverbal(text);
  const ranges = chosen.filter(range => Number.isInteger(range?.start) && Number.isInteger(range?.end)
    && range.start >= 0 && range.end > range.start && range.end <= text.length
    && range.raw === text.slice(range.start, range.end)).flatMap(range => {
    const { start, end } = range;
    if (range.kind === "sound") {
      const span = sounds.find(item => item.start === start && item.end === end) ?? {
        ...range, complete: true, who: [], compiled: true, bounded: false,
        markerStart: start, markerEnd: start, phraseStart: start, phraseEnd: end, phrase: range.raw,
      };
      return [{ span, start, end, sound: true }];
    }
    if (range.kind !== "dialogue") return [];
    const contained = dialogues.filter(span => span.complete && span.start >= start && span.end <= end);
    if (contained.length !== 1 || dialogues.some(span => span.start < end && span.end > start
        && (span.start < start || span.end > end || !span.complete))) return [];
    return [{ span: contained[0], speech: range, start, end, sound: false }];
  });
  if (!explicit) ranges.push(...dialogues.filter(span => !span.complete)
    .map(span => ({ span, start: span.start, end: span.end, sound: false })));
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  for (const { span, speech, start, end, sound } of ranges) {
    if (start < at) continue;
    if (start > at) out.push(...renderText(text.slice(at, start)));
    const chip = sound ? nonverbalChip(span, renderText) : dialogueChip(span, onEdit, { speech,
      prefix: speech ? renderText(text.slice(start, span.start)) : [],
      suffix: end > span.end ? renderText(text.slice(span.end, end)) : [],
    });
    if (explicit) chip.setAttribute("data-speech-explicit", "true");
    out.push(chip);
    at = end;
  }
  if (at < text.length) out.push(...renderText(text.slice(at)));
  return out;
}
