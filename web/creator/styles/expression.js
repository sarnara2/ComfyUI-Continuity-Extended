// One active step keeps the editor compact even when an expression has many beats.
export const css = `
.mmc-overlay.mmc-expression-overlay { padding: 14px; box-sizing: border-box; overflow: auto; align-items: flex-start; }
.mmc-overlay > .mmc-expression-dialog {
  width: min(calc(770px * var(--mmc-type)), 100%); height: auto; max-height: none; overflow: visible;
  display: flex; flex-direction: column; margin: auto; border-radius: 18px; box-sizing: border-box;
  color: var(--mmc-text); background: var(--mmc-float); box-shadow: 0 30px 90px var(--mmc-shadow);
  border: 1px solid var(--mmc-line); font-size: calc(12px * var(--mmc-type)); line-height: 1.5;
}
.mmc-expression-dialog [hidden] { display: none; }
.mmc-expression-header { padding: 13px 16px; gap: 10px; border-bottom: 1px solid var(--mmc-line); }
.mmc-expression-header > strong { display: flex; align-items: center; gap: 8px; flex: 1; font-size: calc(15px * var(--mmc-type)); }
.mmc-expression-header > strong svg { color: var(--mmc-accent); flex: none; }
.mmc-expression-header .mmc-close { display: grid; place-items: center; flex: none; }
.mmc-expression-tabs, .mmc-expression-tools, .mmc-expression-footer { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.mmc-expression-tabs { padding: 10px 16px; border-bottom: 1px solid var(--mmc-line); }
.mmc-expression-editor, .mmc-expression-preview { display: grid; gap: 12px; min-width: 0; padding: 14px 16px; }
.mmc-expression-context, .mmc-expression-feature-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.mmc-expression-context > label:only-child { grid-column: 1 / -1; }
.mmc-expression-field { display: grid; gap: 4px; min-width: 0; color: var(--mmc-text); }
.mmc-expression-dialog select, .mmc-expression-dialog input[type="number"] {
  min-width: 0; width: 100%; min-height: 32px; padding: 5px 7px; box-sizing: border-box;
  border: 1px solid var(--mmc-line); border-radius: 8px; font: inherit; color: var(--mmc-text); background: var(--mmc-surface);
}
.mmc-expression-phase-controls { display: grid; grid-template-columns: 1fr 1.3fr .8fr .8fr; gap: 8px; }
.mmc-expression-phase-controls[data-timed="false"] { grid-template-columns: 1fr 1.3fr .8fr; }
.mmc-expression-fields { display: grid; gap: 9px; }
.mmc-expression-sequence { min-width: 0; }
.mmc-expression-steps { display: flex; gap: 6px; min-width: 0; }
.mmc-expression-dialog .mmc-pill { min-height: 27px; height: auto; padding: 4px 9px;
  font-size: calc(11px * var(--mmc-type)); line-height: 1.3; white-space: normal; }
.mmc-expression-dialog .mmc-pill[aria-pressed="true"], .mmc-expression-dialog .mmc-pill.active {
  color: var(--mmc-accent); border-color: var(--mmc-accent); background: color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-surface));
}
.mmc-expression-dialog .mmc-expression-step { display: grid; align-content: center; gap: 2px; flex: 1 1 0; min-width: 0;
  min-height: 39px; padding: 3px 7px; text-align: left; border-radius: 8px; }
.mmc-expression-step > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-expression-step > small, .mmc-expression-note, .mmc-expression-total { color: var(--mmc-dim); }
.mmc-expression-step > small { white-space: nowrap; }
.mmc-expression-tools .mmc-expression-add { margin-right: auto; }
.mmc-expression-dialog .mmc-expression-icon { display: grid; place-items: center; flex: 0 0 auto; min-width: 27px;
  padding: 2px 4px; font-size: calc(14px * var(--mmc-type)); }
.mmc-expression-details { padding: 8px 11px; background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 10px; min-width: 0; }
.mmc-expression-details > summary { cursor: pointer; }
.mmc-expression-details[open] > summary { margin-bottom: 6px; }
.mmc-expression-details .mmc-expression-feature-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); margin-top: 8px; }
.mmc-expression-note, .mmc-expression-status { margin: 0; overflow-wrap: anywhere; }
.mmc-expression-preview-text { margin: 0; padding: 10px 12px; border: 1px solid var(--mmc-line); border-radius: 10px;
  background: var(--mmc-surface); white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; user-select: text; }
.mmc-expression-status { margin: 0 16px 8px; color: var(--mmc-accent); }
.mmc-expression-ack { display: flex; align-items: flex-start; gap: 7px; margin: 0 16px 8px; }
.mmc-expression-footer { justify-content: flex-end; padding: 10px 16px; border-top: 1px solid var(--mmc-line); }
.mmc-expression-total { margin-right: auto; font-variant-numeric: tabular-nums; }
.mmc-expression-dialog button:focus-visible, .mmc-expression-dialog select:focus-visible,
.mmc-expression-dialog input:focus-visible, .mmc-expression-dialog summary:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
@media (max-width: 580px) {
  .mmc-overlay.mmc-expression-overlay { padding: 8px; }
  .mmc-expression-editor, .mmc-expression-preview { gap: 9px; padding: 10px 12px; }
  .mmc-expression-header, .mmc-expression-tabs, .mmc-expression-footer { padding: 8px 12px; }
  .mmc-expression-phase-controls, .mmc-expression-phase-controls[data-timed="false"],
  .mmc-expression-details .mmc-expression-feature-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mmc-expression-steps { flex-wrap: wrap; }
  .mmc-expression-dialog .mmc-expression-step { flex: 1 1 max(65px, calc(38% - 6px)); }
}
@media (max-width: 580px), (max-height: 590px) {
  .mmc-expression-editor:has(.mmc-expression-details[open]) > :not(.mmc-expression-details) { display: none; }
}
`;
