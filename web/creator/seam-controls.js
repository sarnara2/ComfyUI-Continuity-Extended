import { el, icon } from "./dom.js";
import { t } from "./i18n.js";
import { rulesFor } from "./canvas.js";
import { stepperPill } from "./pills.js";
import { restrictionNote } from "./option-notes.js";
import * as S from "./state.js";

const BLEND_NAMES = ["None", "Short", "Medium", "Long", "Extra long", "Longest"];

export function seamHint(message) {
  return el("p", { class: "mmc-seam-inline-hint", text: t(message) });
}

export function seamChoiceHint(key, buttons, messages, selected) {
  const hint = seamHint(messages[selected] ?? messages[0]);
  hint.id = `mmc-seam-hint-${key}`;
  const show = index => { hint.textContent = t(messages[index] ?? messages[selected] ?? messages[0]); };
  buttons.forEach((button, index) => {
    button.setAttribute("aria-describedby", hint.id);
    button.addEventListener("mouseenter", () => show(index));
    button.addEventListener("mouseleave", () => show(document.activeElement === button ? index : selected));
    button.addEventListener("focus", () => show(index));
    button.addEventListener("blur", () => show(selected));
  });
  return hint;
}

function section(kind, label, children, option = null) {
  return el("section", { class: "mmc-seam-basic", "data-seam-basic": kind, "data-seam-option": option }, [
    el("div", { class: "mmc-seam-option-title", text: label }), ...children,
  ]);
}

function toggle(key, active, labels, glyphs, blocked, name, hints, change) {
  const buttons = [false, true].map((value, i) => el("button", { class: "mmc-pill", type: "button",
      disabled: Boolean(blocked), "data-choice": String(value), "aria-pressed": String(active === value),
      onclick: () => { if (!blocked && active !== value) change(value); },
    }, [icon(glyphs[i], 16), el("span", { text: t(labels[i]) })]));
  return el("div", { class: "mmc-seam-choice-block" }, [
    el("div", { class: "mmc-seam-options-choices mmc-seam-mode", "data-seam-option": key,
      role: "group", "aria-label": name }, buttons),
    seamChoiceHint(key, buttons, hints, Number(active)),
  ]);
}

function continuationSourceControl(segment, index, earlier, donor, update) {
  const title = t("Segment {n} continues from", { n: index + 1 });
  const select = el("select", { class: "mmc-seam-select", "aria-label": title, disabled: earlier.length === 1, onchange: event => {
    if (earlier.length === 1) return;
    const selected = earlier.find(pass => pass.end === Number(event.target.value));
    if (!selected) return;
    update(() => {
      if (selected === earlier.at(-1)) delete segment.continue_from;
      else segment.continue_from = selected.end;
    });
  } }, earlier.map(pass => {
    const previous = pass === earlier.at(-1);
    const text = pass.segments.length > 1
      ? t(previous ? "segments {first}-{last}, one pass — previous" : "segments {first}-{last}, one pass",
        { first: pass.start + 1, last: pass.end })
      : t(previous ? "segment {n} — previous" : "segment {n}", { n: pass.end });
    return el("option", { value: pass.end, selected: pass === (donor ?? earlier.at(-1)), text });
  }));
  return section("source", t("Source card"), [select, seamHint("Choose which earlier card to carry forward.")], "continuation_source");
}

export function soundControls(piece, segment, index, update) {
  const on = S.continuesAudio(segment);
  const isClip = S.isClip(segment);
  const blocked = isClip ? S.clipSeamBlocked(piece, index, "continue_audio") : !on && S.blockedReason(segment, "continue_audio");
  const tail = stepperPill({ value: Number(piece.audio_tail_s), min: 0.1, max: S.MAX_AUDIO_TAIL_S, step: 0.1,
    width: "52px", iconName: "audio", title: t("Shared by sound seams without a video blend. A longer tail can increase sampling time."),
    format: n => t("{n}s tail", { n: n.toFixed(1) }), onChange: value => update(() => { piece.audio_tail_s = value; }),
  });
  const buttons = tail.querySelectorAll("button");
  buttons[0].setAttribute("aria-label", t("Shorten the project sound tail"));
  buttons[1].setAttribute("aria-label", t("Lengthen the project sound tail"));
  const mode = t("Sound carryover · this seam");
  const guide = S.alignedGuideSeam(piece, index);
  const earlier = guide && on ? S.passes(piece).filter(pass => pass.end <= index) : [];
  const from = S.continueSource(segment, index);
  const donor = earlier.find(pass => from > pass.start && from <= pass.end);
  return [
    section("mode", mode, [toggle("continue_audio", on, ["Off", "On"], ["mute", "audio"], blocked, mode,
      ["Start the sound for this card separately.", "Carry the previous card's sound into this one."],
      value => update(() => { segment.continue_audio = value; })), blocked ? restrictionNote(blocked) : null]),
    ...(earlier.length ? [continuationSourceControl(segment, index, earlier, donor, update)] : []),
    section("tail", t("Project-wide sound tail"), [
      tail, seamHint("Set how much previous sound to use when there is no video blend."),
      on && S.pictureSeamFrames(piece, index, guide) > 1
      ? el("p", { class: "mmc-seam-option-hint", text: t(isClip ? "This seam uses its video blend instead."
        : "This seam uses its blend or its separate audio window instead.") }) : null]),
  ];
}

export function pictureControls(piece, segment, index, update, extras) {
  const on = S.continues(segment), isClip = S.isClip(segment);
  const blocked = isClip ? S.clipSeamBlocked(piece, index, "continue") : !on && S.blockedReason(segment, "continue");
  const mode = t("Video continuation");
  const controls = [section("mode", mode, [toggle("continue", on, ["cut", isClip ? "runs in" : "continues"], ["scissors", "link"], blocked, mode,
    ["Start this shot independently.", "Pick up the picture from the source card."],
    value => update(() => { segment.continue = value; })), blocked ? restrictionNote(blocked) : null])];
  const earlier = S.passes(piece).filter(pass => pass.end <= index);
  const from = S.continueSource(segment, index);
  const donor = earlier.find(pass => from > pass.start && from <= pass.end);
  if (!isClip && (on || S.continuesAudio(segment)) && earlier.length) {
    controls.push(continuationSourceControl(segment, index, earlier, donor, update));
  }
  if (!on) return controls;
  const max = isClip ? S.maxClipFeather(piece, index) : S.maxFeather(segment, piece);
  if (isClip && max <= 1) return controls;
  const width = S.feather(segment, piece);
  const grid = S.featherGridOf(piece);
  const rules = rulesFor(S.pieceFamily(piece));
  const title = isClip ? t("Blend into this clip") : t("Blend into segment {n}", { n: index + 1 });
  const source = donor?.segments[0];
  const unavailable = !isClip && source && S.isHeld(source) && !S.takeOn(source)
    ? "The previous card has no generated video." : !isClip && S.isHeld(segment) && !S.takeOn(segment)
      ? "This card is excluded from generation." : "";
  const picker = el("select", { class: "mmc-seam-select", "aria-label": title, disabled: Boolean(unavailable), onchange: event => {
    const value = Number(event.target.value);
    if (unavailable || !grid.includes(value) || value > max) return;
    update(() => {
      if (value > 1) segment.feather = value;
      else { delete segment.feather; delete segment.feather_pin; }
    });
  } }, grid.filter(value => value <= max).map(value => el("option", {
    value, selected: value === Math.min(width, max), text: value === 1
      ? t(isClip ? "None — arrive on the clip's first frame" : "None — start from the last frame")
      : t("{name} · {s} s of motion", { name: t(BLEND_NAMES[grid.indexOf(value)] ?? "Blend"), s: (value / rules.fps).toFixed(1) }),
  })));
  controls.push(section("blend", t("Blend"), [picker,
    seamHint("Choose how much motion to carry across the join."),
    unavailable ? restrictionNote(t(unavailable)) : extras?.(width, update)], "video_blend"));
  return controls;
}
