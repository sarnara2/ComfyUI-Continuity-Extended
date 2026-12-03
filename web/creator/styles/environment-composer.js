// Reflow and explicit result pages keep this composer free of nested scroll
// containers. The preview is a separate page, not a clipped side panel.
export const css = `
.mmc-overlay.mmc-environment-overlay { padding: 12px; box-sizing: border-box; align-items: flex-start; }
.mmc-overlay > .mmc-environment-dialog {
  width: min(calc(1180px * var(--mmc-type)), 100%); height: auto; max-height: none; overflow: visible;
  margin: auto; display: flex; flex-direction: column; box-sizing: border-box;
  background: var(--mmc-float); color: var(--mmc-text); border: 1px solid var(--mmc-line);
  border-radius: 16px; box-shadow: 0 30px 90px var(--mmc-shadow); font-size: calc(12px * var(--mmc-type));
}
.mmc-environment-head { padding: 12px 16px; gap: 12px; border-bottom: 1px solid var(--mmc-line); }
.mmc-environment-head > strong { flex: 1; font-size: calc(15px * var(--mmc-type)); }
.mmc-environment-tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 16px; border-bottom: 1px solid var(--mmc-line); }
.mmc-environment-panel { display: flex; flex-direction: column; gap: 12px; padding: 16px; min-width: 0; }
.mmc-environment-dialog .mmc-pill {
  height: auto; min-height: 27px; padding: 5px 10px; line-height: 1.35;
  font-size: calc(11px * var(--mmc-type)); white-space: normal; overflow-wrap: anywhere;
}
.mmc-environment-dialog .mmc-pill[aria-selected="true"],
.mmc-environment-dialog .mmc-pill[aria-pressed="true"] {
  color: var(--mmc-accent); border-color: var(--mmc-accent);
  background: color-mix(in srgb, var(--mmc-accent) 12%, var(--mmc-surface));
}
.mmc-environment-two { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 20px; min-width: 0; }
.mmc-environment-two.mmc-environment-single { grid-template-columns: minmax(0, 1fr); }
.mmc-environment-single > .mmc-environment-options { border-left: none; padding-left: 0; }
.mmc-environment-library, .mmc-environment-options { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.mmc-environment-options { border-left: 1px solid var(--mmc-line); padding-left: 20px; }
.mmc-environment-control { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.mmc-environment-label { color: var(--mmc-dim); }
.mmc-environment-pills { display: flex; flex-wrap: wrap; gap: 5px; align-items: flex-start; }
.mmc-environment-category-grid, .mmc-environment-source-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.mmc-environment-category-grid > .mmc-pill, .mmc-environment-source-grid > .mmc-pill { justify-content: flex-start; text-align: left; }
.mmc-environment-category-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.mmc-environment-dialog [hidden] { display: none !important; }
.mmc-environment-dialog input, .mmc-environment-dialog textarea, .mmc-environment-dialog select {
  width: 100%; min-width: 0; padding: 8px 10px; box-sizing: border-box; font: inherit;
  border: 1px solid var(--mmc-line); border-radius: 9px; background: var(--mmc-surface); color: var(--mmc-text);
}
.mmc-environment-dialog textarea { resize: none; line-height: 1.45; height: auto; overflow: visible; }
.mmc-environment-advanced { display: flex; flex-direction: column; gap: 9px; padding: 9px; border: 1px solid var(--mmc-line); border-radius: 10px; }
.mmc-environment-composition { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.mmc-environment-layer-list { display: flex; flex-direction: column; gap: 6px; }
.mmc-environment-layer-card {
  display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; gap: 4px;
  padding: 6px; border: 1px solid var(--mmc-line); border-radius: 10px; min-width: 0;
  background: color-mix(in srgb, var(--mmc-surface) 72%, transparent);
}
.mmc-environment-layer-card[data-selected="true"] { border-color: var(--mmc-accent); }
.mmc-environment-layer-name { text-align: left; justify-content: flex-start; }
.mmc-environment-layer-caption { grid-column: 1 / -1; color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type)); overflow-wrap: anywhere; }
.mmc-environment-pager { display: flex; justify-content: center; align-items: center; gap: 12px; }
.mmc-environment-caption { color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type)); }
.mmc-environment-note { margin: 0; line-height: 1.45; color: var(--mmc-dim); overflow-wrap: anywhere; font-size: calc(11px * var(--mmc-type)); }
.mmc-environment-preview {
  margin: 0; padding: 14px; min-height: 80px; white-space: pre-wrap; overflow-wrap: anywhere; overflow: visible;
  font: inherit; line-height: 1.7; border: 1px solid var(--mmc-line); border-radius: 11px; background: var(--mmc-surface);
}
.mmc-environment-combination-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mmc-environment-combination-card { display: flex; gap: 6px; min-width: 0; padding: 7px; border: 1px solid var(--mmc-line); border-radius: 10px; }
.mmc-environment-combination-name { flex: 1; justify-content: flex-start; text-align: left; }
.mmc-environment-save { display: flex; align-items: center; gap: 8px; }
.mmc-environment-save > input { flex: 1; }
.mmc-environment-status { padding: 0 16px; color: var(--mmc-dim); line-height: 1.4; overflow-wrap: anywhere; }
.mmc-environment-status:empty { display: none; }
.mmc-environment-footer { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 11px 16px; border-top: 1px solid var(--mmc-line); }
.mmc-environment-summary { flex: 1; color: var(--mmc-dim); min-width: 180px; }
.mmc-environment-acknowledge { display: flex; align-items: center; gap: 7px; width: 100%; }
.mmc-environment-acknowledge > input { width: auto; }
@media (max-height: 840px) {
  .mmc-environment-head { padding: 9px 14px; }
  .mmc-environment-tabs { padding: 7px 14px; }
  .mmc-environment-panel { padding: 12px 14px; gap: 9px; }
  .mmc-environment-library, .mmc-environment-options { gap: 8px; }
  .mmc-environment-dialog .mmc-pill { min-height: 24px; padding: 4px 8px; }
  .mmc-environment-control { gap: 4px; }
  .mmc-environment-footer { padding: 8px 14px; }
}
@media (max-width: 760px) {
  .mmc-environment-two { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .mmc-environment-options { border-left: none; border-top: 1px solid var(--mmc-line); padding-left: 0; padding-top: 12px; }
  .mmc-environment-category-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mmc-environment-combination-grid { grid-template-columns: minmax(0, 1fr); }
  .mmc-environment-save { flex-wrap: wrap; }
}
`;
