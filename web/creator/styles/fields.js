// One writing surface across prompts, reference notes and their result layers.
export const css = `
:root {
  --mmc-field-bg: var(--mmc-bg);
  --mmc-field-line: var(--mmc-line-2);
  --mmc-field-type: calc(13px * var(--mmc-type));
  --mmc-prompt-accent: #B89B72;
  --mmc-prompt-outline: color-mix(in srgb, var(--mmc-prompt-accent) 36%, var(--mmc-line));
  --mmc-prompt-header: color-mix(in srgb, var(--mmc-prompt-accent) 9%, var(--mmc-surface-2));
  --mmc-prompt-heading: color-mix(in srgb, var(--mmc-prompt-accent) 55%, var(--mmc-strong));
}
:is(.mmc-root, .mmc-overlay, .mmc-fs, .mmc-pop) :is(textarea, input:not([type]), input[type="text"], input[type="search"], input[type="url"], input[type="password"]):not(.mmc-seed-input, .mmc-pill-text, [inputmode="numeric"], [inputmode="decimal"]) {
  box-sizing: border-box; background: var(--mmc-field-bg); border: 1px solid var(--mmc-field-line);
  color: var(--mmc-text); font-size: var(--mmc-field-type); line-height: 1.6;
}
:is(.mmc-root, .mmc-overlay, .mmc-fs) .mmc-prompt,
.mmc-structured-editor .mmc-prompt,
.mmc-structured-editor .mmc-retention-text .mmc-prompt,
.mmc-ch-compose .mmc-prompt.mmc-ch-box,
.mmc-tl-prompt-frame .mmc-prompt,
.mmc-tl-modal .mmc-tl-section-body > .mmc-tl-prompt {
  box-sizing: border-box; background: var(--mmc-field-bg);
  border: 1px solid var(--mmc-field-line); border-radius: 12px;
  padding: 10px 12px; color: var(--mmc-text);
  font-size: var(--mmc-field-type); line-height: 1.6;
}
:is(.mmc-root, .mmc-overlay, .mmc-fs) .mmc-prompt:focus,
:is(.mmc-root, .mmc-overlay, .mmc-fs, .mmc-pop) :is(textarea, input[type="text"], input[type="search"], input[type="url"], input[type="password"]):not(.mmc-seed-input, .mmc-pill-text, [inputmode="numeric"], [inputmode="decimal"]):focus {
  border-color: var(--mmc-line-3);
}
.mmc-prompt.superseded { opacity: 1; color: var(--mmc-dim); }
.mmc-prompt.superseded:focus { opacity: 1; color: var(--mmc-text); }
:is(.mmc-root, .mmc-overlay, .mmc-fs, .mmc-pop) :is(textarea, input:not([type]), input[type="text"], input[type="search"], input[type="url"], input[type="password"]):not(.mmc-seed-input, .mmc-pill-text, [inputmode="numeric"], [inputmode="decimal"]):disabled {
  color: var(--mmc-dim); opacity: .65;
}
.mmc-fs .mmc-panel .mmc-prompt-fold .mmc-prompt { padding-right: 12px; }
.mmc-tl-prompt-frame,
.mmc-tl-modal .mmc-tl-section-body > .mmc-tl-prompt-frame,
.mmc-retention-text {
  padding: 0; border: 0; border-radius: 0; background: transparent;
}
.mmc-ch-compose { background: var(--mmc-field-bg); border-color: var(--mmc-field-line); }
.mmc-ch-compose .mmc-prompt.mmc-ch-box {
  border: 0; border-radius: 0; background: transparent; padding: 4px 6px;
}
.mmc-translated-text {
  background: var(--mmc-field-bg); border-color: var(--mmc-field-line);
  border-radius: 12px; font-size: var(--mmc-field-type); line-height: 1.6;
}
.mmc-refined-head, .mmc-editor-sheet-secondary .mmc-refined-head, .mmc-translated-head {
  align-items: center; flex-wrap: wrap; gap: 8px;
  font-size: calc(11px * var(--mmc-type)); line-height: 1.3;
}
.mmc-refined-toggle, .mmc-translated-label {
  font-size: calc(11px * var(--mmc-type)); font-weight: 600; line-height: 1.3;
}
.mmc-refined-toggle.on, .mmc-translated-label { color: var(--mmc-accent); }
.mmc-translation-actions {
  margin-left: 0; align-items: center; gap: 6px; order: 1;
}
.mmc-translation-origin { order: 2; }
.mmc-translation-actions > .mmc-pill {
  height: 24px; min-height: 24px; padding: 2px 9px;
  font-size: calc(11px * var(--mmc-type)); line-height: 1.3;
}
.mmc-tl-section.mmc-prompt-section,
.mmc-tl-section.mmc-prompt-section:focus-within,
.mmc-modal.mmc-final-prompt { border-color: var(--mmc-prompt-outline); }
.mmc-prompt-section > .mmc-tl-section-head,
.mmc-final-prompt > .mmc-modal-head { background: var(--mmc-prompt-header); }
.mmc-prompt-section > .mmc-tl-section-head:hover {
  background: color-mix(in srgb, var(--mmc-prompt-accent) 12%, var(--mmc-surface-2));
}
.mmc-prompt-section > .mmc-tl-section-head > .mmc-tl-section-toggle:hover { background: transparent; }
.mmc-prompt-section > .mmc-tl-section-head .mmc-tl-section-title,
.mmc-prompt-section > .mmc-tl-section-head .mmc-tl-section-arrow,
.mmc-final-prompt > .mmc-modal-head > .mmc-tab { color: var(--mmc-prompt-heading); }

/* The original is the parent; every result is one equally indented child.
   The connector is decorative and never takes caret or pointer input. */
:root { --mmc-result-indent: 28px; }
:is(.mmc-field-refined:not(:empty), .mmc-refined-result, .mmc-translated:not([hidden])) {
  position: relative; box-sizing: border-box; min-width: 0;
  margin-inline-start: var(--mmc-result-indent);
}
:is(.mmc-field-refined:not(:empty), .mmc-refined-result, .mmc-translated:not([hidden]))::before {
  content: ""; position: absolute; pointer-events: none;
  inset-inline-start: calc(8px - var(--mmc-result-indent)); top: 0;
  width: calc(var(--mmc-result-indent) - 12px); height: 18px;
  border-inline-start: 1px solid var(--mmc-line-3);
  border-block-end: 1px solid var(--mmc-line-3);
  border-end-start-radius: 4px;
}
.mmc-refined-result {
  display: flex; flex-direction: column; gap: 8px;
  padding-top: 10px; border-top: 1px solid var(--mmc-line);
}
.mmc-prompt-result-editor { min-width: 0; }
.mmc-prompt-result-editor > .mmc-personal-prompt-field-tools,
:is(.mmc-field-refined, .mmc-refined-result) .mmc-prompt-fold > .mmc-personal-prompt-field-tools {
  justify-content: flex-start;
}
/* The compiled document owns its existing inset before the child indent. */
.mmc-final-prompt-content { --mmc-final-source-inset: 26px; }
.mmc-final-prompt-content:has(> .mmc-final-prompt-edits:not([hidden])) { --mmc-final-source-inset: 24px; }
.mmc-final-guide {
  display: flex; gap: 6px 12px; align-items: center; flex-wrap: wrap;
  margin: 12px var(--mmc-final-source-inset) 0; color: var(--mmc-dim);
  font-size: calc(12px * var(--mmc-type));
}
.mmc-final-guide > .mmc-pill { max-width: 100%; min-width: 0; gap: 7px; }
.mmc-final-guide > .mmc-pill > :is(svg, strong) { flex: none; color: var(--mmc-blue); }
.mmc-final-guide-filename { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Prompt alias annotation lives outside the selectable compiler text. */
.mmc-compiled-guide-alias {
  margin-inline-start: .35em; padding: .15em .45em; border-radius: 5px;
  color: var(--mmc-blue); background: color-mix(in srgb, var(--mmc-blue) 15%, transparent);
  font-size: .9em; white-space: nowrap; user-select: none;
}
.mmc-compiled-guide-alias::before { content: attr(data-guide-alias); }
.mmc-final-prompt-content > .mmc-translated {
  margin-inline-start: calc(var(--mmc-final-source-inset) + var(--mmc-result-indent));
  margin-inline-end: var(--mmc-final-source-inset);
}
@media (max-width: 680px) {
  :root { --mmc-result-indent: 18px; }
  .mmc-final-prompt-content { --mmc-final-source-inset: 16px; }
  .mmc-final-prompt-content:has(> .mmc-final-prompt-edits:not([hidden])) { --mmc-final-source-inset: 24px; }
}
`;
