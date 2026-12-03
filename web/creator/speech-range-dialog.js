import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { parseDialogue, speechCandidates } from "./dialogue.js";
import { dialogueNodes } from "./dialogue-view.js";
import { parseTechniques } from "./technique-syntax.js";
import { attachPromptChipLayout } from "./technique-chip-layout.js";

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const boundary = (text, at) => !(at > 0 && at < text.length
  && /[\uD800-\uDBFF]/.test(text[at - 1]) && /[\uDC00-\uDFFF]/.test(text[at]));

/** Offsets are UTF-16 positions in the untouched pasted string. No text is
 * repaired or rewritten here: a choice only controls one visible/protected atom. */
export function selectedSpeechRange(text, start, end, kind = "auto") {
  if (typeof text !== "string" || !Number.isInteger(start) || !Number.isInteger(end)
      || start < 0 || end <= start || end > text.length || !boundary(text, start)
      || !boundary(text, end) || !text.slice(start, end).trim()) return null;
  const range = { start, end };
  if (parseTechniques(text).some(item => overlaps(range, item))) return null;
  const blocks = parseDialogue(text).filter(item => overlaps(range, item));
  if (blocks.some(item => !item.complete || item.start < start || item.end > end) || blocks.length > 1) return null;
  // A half-selected speaker/reference token cannot become an independent atom.
  const tokens = /\(S(?:@[A-Za-z][A-Za-z0-9_-]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_-]*)*|\d+(?:\s*,\s*S?\d+)*)\)|@[A-Za-z][A-Za-z0-9_-]*|<(?:Subject|Picture|Video|Audio) [1-9]\d*>/g;
  for (const match of text.matchAll(tokens)) {
    const token = { start: match.index, end: match.index + match[0].length };
    if (overlaps(range, token) && (token.start < start || token.end > end)) return null;
  }
  const actualKind = kind === "auto" ? blocks.length ? "dialogue" : "sound" : kind;
  if (actualKind === "dialogue" ? blocks.length !== 1
    : actualKind !== "sound" || blocks.length || /<\/?d\b/.test(text.slice(start, end))) return null;
  return { start, end, kind: actualKind, raw: text.slice(start, end) };
}

/** Confirmation is local to the pasted text. Apply returns exact ranges;
 * [] explicitly keeps it as text, and null leaves cancellation to the owner. */
export function openSpeechRangeDialog({ text, candidates = speechCandidates(text), returnFocus, onApply }) {
  text = String(text ?? "");
  const defaults = [];
  for (const candidate of candidates ?? []) {
    const range = selectedSpeechRange(text, candidate?.start, candidate?.end, candidate?.kind);
    if (range && !defaults.some(item => overlaps(item, range))) defaults.push(range);
  }
  defaults.sort((a, b) => a.start - b.start);
  let rows = defaults.map(range => ({ ...range, enabled: true }));
  let active = -1, pending = null, closed = false, unmount = () => {};
  const button = (label, action, attrs = {}) => el("button", {
    type: "button", class: "mmc-pill", text: t(label), onclick: action, ...attrs,
  });
  const note = key => el("p", { class: "mmc-speech-range-note", text: t(key) });
  const list = el("div", { class: "mmc-speech-range-list" });
  const source = el("div", { class: "mmc-speech-range-source", tabindex: "0", role: "region",
    "aria-label": t("Select text to adjust a range") });
  const selectionText = el("pre", { class: "mmc-speech-range-selection", text: t("No text selected.") });
  const preview = el("div", { class: "mmc-speech-range-preview", "aria-label": t("Selection preview") });
  const chipLayout = attachPromptChipLayout(preview);
  const status = el("div", { class: "mmc-speech-range-status", role: "status", "aria-live": "polite" });
  const selectedRanges = () => rows.filter(row => row.enabled)
    .map(({ start, end, kind, raw }) => ({ start, end, kind, raw })).sort((a, b) => a.start - b.start);
  const finish = value => {
    if (closed) return;
    closed = true; chipLayout.destroy(); unmount();
    if (returnFocus?.isConnected) returnFocus.focus?.();
    onApply?.(value);
  };
  const useSelection = button("Use selection", () => {
    if (!pending) return;
    const range = selectedSpeechRange(text, pending.start, pending.end);
    if (!range) { status.textContent = t("Choose one complete dialogue block or an unbroken sound description."); return; }
    if (rows.some((row, index) => index !== active && row.enabled && overlaps(row, range))) {
      status.textContent = t("Selected ranges cannot overlap."); return;
    }
    if (active >= 0 && rows[active]) rows[active] = { ...range, enabled: true };
    else { rows.push({ ...range, enabled: true }); active = rows.length - 1; }
    pending = null; status.textContent = ""; paint();
  }, { disabled: true });
  const newRange = button("New range", () => { active = -1; status.textContent = ""; paintList(); });
  function captureSelection() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (!source.contains(range.startContainer) || !source.contains(range.endContainer)) return;
    const before = range.cloneRange(); before.selectNodeContents(source); before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length, end = start + range.toString().length;
    if (start === end) return;
    pending = { start, end };
    selectionText.textContent = text.slice(start, end);
    useSelection.disabled = false;
    status.textContent = "";
  }
  source.addEventListener("pointerup", captureSelection);
  source.addEventListener("keyup", captureSelection);
  function paintList() {
    list.replaceChildren();
    if (!rows.length) list.append(note("No dialogue or sound ranges detected."));
    rows.forEach((row, index) => {
      const label = t(row.kind === "dialogue" ? "Dialogue {index}" : "Sound {index}", { index: index + 1 });
      const check = el("input", { type: "checkbox", "aria-label": label,
        onchange: event => {
          if (event.target.checked && rows.some((other, at) => at !== index && other.enabled && overlaps(other, row))) {
            event.target.checked = false; status.textContent = t("Selected ranges cannot overlap."); return;
          }
          row.enabled = event.target.checked; status.textContent = ""; paint();
        } });
      check.checked = row.enabled;
      list.append(el("div", { class: "mmc-speech-range-item" + (active === index ? " active" : "") }, [
        el("label", { class: "mmc-speech-range-toggle" }, [check, el("strong", { text: label })]),
        el("pre", { class: "mmc-speech-range-excerpt", text: row.raw }),
        el("div", { class: "mmc-speech-range-actions" }, [
          button("Adjust range", () => { active = index; paintList(); source.focus(); }),
          button("Remove", () => { rows.splice(index, 1); active = -1; paint(); }),
        ]),
      ]));
    });
    newRange.setAttribute("aria-pressed", String(active < 0));
  }
  function paintSource() {
    const nodes = [], ranges = selectedRanges(); let at = 0;
    for (const range of ranges) {
      if (range.start > at) nodes.push(document.createTextNode(text.slice(at, range.start)));
      nodes.push(el("mark", { class: "mmc-speech-range-mark", text: range.raw }));
      at = range.end;
    }
    if (at < text.length) nodes.push(document.createTextNode(text.slice(at)));
    source.replaceChildren(...nodes);
  }
  function paint() {
    paintList(); paintSource();
    selectionText.textContent = pending ? text.slice(pending.start, pending.end) : t("No text selected.");
    useSelection.disabled = !pending;
    preview.replaceChildren(...dialogueNodes(text, undefined, null, { ranges: selectedRanges() }));
  }
  const dialog = el("div", { class: "mmc-modal mmc-speech-range-dialog", role: "dialog", "aria-modal": "true",
    "aria-label": t("Choose dialogue and sound ranges"), onkeydown: event => {
      event.stopPropagation();
      if (event.key !== "Tab") return;
      const controls = [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')]
        .filter(node => node.getClientRects().length);
      const at = controls.indexOf(document.activeElement);
      if (!controls.length) return;
      if (event.shiftKey && at <= 0) { event.preventDefault(); controls.at(-1).focus(); }
      else if (!event.shiftKey && (at < 0 || at === controls.length - 1)) { event.preventDefault(); controls[0].focus(); }
    } }, [
    el("div", { class: "mmc-modal-head mmc-speech-range-head" }, [
      el("strong", { text: t("Choose dialogue and sound ranges") }),
      el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"), onclick: () => finish(null) }, [icon("close")]),
    ]),
    el("div", { class: "mmc-speech-range-body" }, [
      note("The pasted text stays unchanged. Choose only the words that belong in each chip."),
      el("strong", { text: t("Detected ranges") }), list,
      el("div", { class: "mmc-speech-range-manual" }, [
        el("div", { class: "mmc-speech-range-actions" }, [el("strong", { text: t("Select text to adjust a range") }), newRange]),
        note("Drag across the original text below, then use the selection."), source,
        el("div", { class: "mmc-speech-range-actions" }, [el("strong", { text: t("Selected text") }), useSelection]), selectionText,
      ]),
      el("strong", { text: t("Selection preview") }), preview, status,
    ]),
    el("div", { class: "mmc-speech-range-footer" }, [
      button("Reset ranges", () => { rows = defaults.map(range => ({ ...range, enabled: true })); active = -1; pending = null; status.textContent = ""; paint(); }),
      button("Keep as text", () => finish([])), button("Cancel", () => finish(null)),
      button("Apply selected ranges", () => finish(selectedRanges()), { class: "mmc-pill mmc-primary" }),
    ]),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-speech-range-overlay", onpointerdown: event => {
    if (event.target === overlay) { event.preventDefault(); finish(null); }
  } }, [dialog]);
  paint(); unmount = mountOverlay(overlay, () => finish(null));
  dialog.querySelector("button")?.focus();
  return () => finish(null);
}
