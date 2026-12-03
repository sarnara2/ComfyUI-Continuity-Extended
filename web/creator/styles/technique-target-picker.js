// Shared tag picker, also used by the screen-text composer.
export const css = `
.mmc-tech-target-modal .mmc-tech-modes { display: flex; flex-wrap: wrap; gap: 7px; }
.mmc-tech-target-modal .mmc-tech-modes button {
  border: 1px solid var(--mmc-line); border-radius: 999px; background: var(--mmc-surface);
  padding: 7px 11px; line-height: 1.3; font-size: calc(12px * var(--mmc-type)); white-space: nowrap;
}
.mmc-tech-target-modal .mmc-tech-modes button[aria-pressed="true"] { background: var(--mmc-surface-3); border-color: var(--mmc-accent); color: var(--mmc-strong); }
.mmc-tech-target-grid .mmc-tech-empty { grid-column: 1 / -1; padding: 28px 15px; color: var(--mmc-dim); line-height: 1.6; }
.mmc-overlay.mmc-tech-target-overlay { padding: 24px; box-sizing: border-box; }
.mmc-modal.mmc-tech-target-modal { width: min(1040px, 100%); height: min(800px, 100%); min-height: 0; max-height: 100%; box-sizing: border-box; }
.mmc-tech-target-modal button, .mmc-tech-target-modal input { font: inherit; color: var(--mmc-text); box-sizing: border-box; }
.mmc-tech-target-modal button { cursor: pointer; }
.mmc-tech-target-modal button:focus-visible, .mmc-tech-target-modal input:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-tech-target-modal [hidden] { display: none !important; }
.mmc-tech-target-modal .mmc-modal-head { flex-shrink: 0; gap: 14px; }
.mmc-tech-target-modal .mmc-modal-head > strong { flex: 1; font-size: calc(17px * var(--mmc-type)); }
.mmc-tech-target-modal .mmc-close { flex-shrink: 0; }
.mmc-tech-target-toolbar { display: flex; flex-direction: column; gap: 12px; padding: 16px 20px; flex-shrink: 0; }
.mmc-tech-target-toolbar p { margin: 0; font-size: calc(12px * var(--mmc-type)); color: var(--mmc-dim); line-height: 1.5; }
.mmc-tech-target-toolbar .mmc-search { flex: none; width: 100%; min-width: 0; }
.mmc-tech-target-body { flex: 1; min-height: 0; overflow: auto; border-top: 1px solid var(--mmc-line); }
.mmc-tech-target-grid { display: grid;
  grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: 14px; align-content: start;
  padding: 16px 20px; }
.mmc-tech-target-card { display: flex; flex-direction: column; gap: 5px; padding: 0 0 12px;
  min-width: 0; text-align: left; border: 1px solid var(--mmc-line); border-radius: 12px;
  background: var(--mmc-surface); overflow: hidden; position: relative; }
.mmc-tech-target-card:hover { border-color: var(--mmc-line-3); background: var(--mmc-surface-2); }
.mmc-tech-target-card[aria-pressed="true"] { border-color: var(--mmc-accent); box-shadow: inset 0 0 0 1px var(--mmc-accent); }
.mmc-tech-target-thumb { display: grid; place-items: center; aspect-ratio: 4 / 3; width: 100%; position: relative;
  margin-bottom: 4px; background: var(--mmc-scrim); overflow: hidden; }
.mmc-tech-target-thumb img, .mmc-tech-target-thumb video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.mmc-tech-target-order { position: absolute; top: 8px; right: 8px; display: grid; place-items: center;
  min-width: 25px; height: 25px; padding: 0 5px; box-sizing: border-box; border-radius: 999px;
  background: var(--mmc-accent); color: var(--mmc-on-accent); font-size: calc(12px * var(--mmc-type));
  font-weight: 600; box-shadow: 0 2px 6px var(--mmc-shadow); }
.mmc-tech-target-selection { padding: 12px 20px; background: var(--mmc-surface); border-bottom: 1px solid var(--mmc-line); }
.mmc-tech-target-selection-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.mmc-tech-target-selection-count { color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-tech-target-selection-chips { display: flex; flex-wrap: wrap; gap: 7px; }
.mmc-tech-target-selection-chips:not(:empty) { margin-top: 10px; }
.mmc-tech-target-selection-chip { display: inline-flex; align-items: center; gap: 7px; padding: 5px 9px;
  max-width: 100%; background: var(--mmc-prompt-header); border: 1px solid var(--mmc-prompt-outline);
  border-radius: 999px; font-size: calc(12px * var(--mmc-type)) !important; }
.mmc-tech-target-selection-chip > span { overflow-wrap: anywhere; }
.mmc-tech-target-selection-chip > svg { flex-shrink: 0; }
.mmc-tech-target-footer { flex: none; padding: 12px 20px; border-top: 1px solid var(--mmc-line);
  display: flex; justify-content: flex-end; gap: 10px; }
.mmc-tech-target-modal button:disabled { opacity: .45; cursor: default; }
.mmc-tech-target-fallback { display: flex; align-items: center; flex-direction: column; gap: 10px;
  padding: 12px; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); text-align: center; }
.mmc-tech-target-tag { margin: 0 12px; align-self: flex-start; max-width: calc(100% - 24px); box-sizing: border-box;
  padding: 2px 7px; border-radius: 6px; background: var(--mmc-prompt-header); color: var(--mmc-prompt-heading);
  font-size: calc(13px * var(--mmc-type)); line-height: 1.5; overflow-wrap: anywhere; }
.mmc-tech-target-scope, .mmc-tech-target-file { margin: 0 12px; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.5; }
.mmc-tech-target-file { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mmc-tech-target-notice { flex-shrink: 0; color: var(--mmc-accent); font-size: calc(12px * var(--mmc-type));
  line-height: 1.5; padding: 12px 20px; border-top: 1px solid var(--mmc-line); }
.mmc-tech-target-notice:empty { display: none; }
@media (max-width: 620px) {
  .mmc-overlay.mmc-tech-target-overlay { padding: 10px; }
  .mmc-tech-target-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 12px; gap: 10px; }
  .mmc-tech-target-toolbar { padding: 12px; }
  .mmc-tech-target-modal .mmc-modal-head { padding: 14px; }
}
`;
