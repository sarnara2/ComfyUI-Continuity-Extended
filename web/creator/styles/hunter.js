export const css = `
.mmc-hunter-overlay { display: grid; place-items: center; padding: 12px; box-sizing: border-box; }
.mmc-hunter-dialog {
  inline-size: min(1280px, calc(100vw - 24px)); max-block-size: calc(100dvh - 24px);
  display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box;
  background: var(--mmc-float); color: var(--mmc-text);
  border: 1px solid var(--mmc-line); border-radius: 14px; box-shadow: 0 14px 54px #0006;
  font: inherit; font-size: calc(13px * var(--mmc-type,1)); --mmc-pill-h: 30px;
}
.mmc-hunter-dialog > header, .mmc-hunter-dialog > footer, .mmc-hunter-player, .mmc-hunter-footer-tools {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
}
.mmc-hunter-dialog > header, .mmc-hunter-dialog > footer { padding: 10px 16px; flex: 0 0 auto; }
.mmc-hunter-dialog > header { justify-content: space-between; border-bottom: 1px solid var(--mmc-line); }
.mmc-hunter-dialog > header .mmc-close { display: grid; place-items: center; flex: none; }
.mmc-hunter-dialog > footer { border-top: 1px solid var(--mmc-line); }
.mmc-hunter-footer-tools { margin-inline-start: auto; justify-content: flex-end; }
.mmc-hunter-dialog [hidden], .mmc-task-preview[hidden],
.mmc-task-preview > [hidden] { display: none !important; }
.mmc-task-preview:has(> .mmc-task-preview-frame[hidden]) { grid-template-rows: auto; }
.mmc-hunter-body {
  min-block-size: 0; overflow-y: auto; overscroll-behavior: contain;
  padding: 16px; display: grid; gap: 14px;
}
.mmc-hunter-dialog select {
  min-width: 0; width: 100%; box-sizing: border-box; min-height: var(--mmc-pill-h);
  color: var(--mmc-text); background: var(--mmc-surface-2);
  border: 1px solid var(--mmc-line); border-radius: 7px; padding: 5px 8px; font: inherit;
}
.mmc-hunter-field { display: grid; gap: 5px; min-width: 0; align-content: start; }
.mmc-hunter-field > span, .mmc-hunter-status { color: var(--mmc-dim); font-size: .92em; }
.mmc-hunter-options {
  display: grid; align-items: end; gap: 9px;
  grid-template-columns: minmax(54px,.44fr) minmax(100px,.68fr) minmax(215px,1fr) minmax(86px,.52fr)
    minmax(215px,1fr) minmax(124px,.74fr);
}
.mmc-hunter-steps-button { justify-content: center; min-block-size: var(--mmc-pill-h); gap: 5px; }
.mmc-hunter-step-overlay.mmc-overlay { padding: 12px; }
.mmc-hunter-step-modal {
  inline-size: min(448px,100%); min-inline-size: 0; box-sizing: border-box;
  display: grid; gap: 10px; padding: 13px;
  background: var(--mmc-float); color: var(--mmc-text);
  border: 1px solid var(--mmc-line); border-radius: 12px; box-shadow: 0 14px 48px var(--mmc-shadow);
  font: inherit; font-size: calc(13px * var(--mmc-type,1)); --mmc-pill-h: 30px;
}
.mmc-hunter-step-modal :is(header,footer,.mmc-hunter-step-presets) {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
}
.mmc-hunter-step-modal header { justify-content: space-between; }
.mmc-hunter-step-modal header .mmc-close { margin-inline-start: auto; flex: none; }
.mmc-hunter-step-modal footer { justify-content: flex-end; padding-block-start: 4px; }
.mmc-hunter-step-row { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: end; gap: 6px; }
.mmc-hunter-step-row input {
  inline-size: 100%; min-inline-size: 0; min-block-size: var(--mmc-pill-h); box-sizing: border-box;
  padding: 4px 8px; background: var(--mmc-surface-2); color: var(--mmc-text);
  border: 1px solid var(--mmc-line); border-radius: 7px; font: inherit;
}
.mmc-hunter-step-reset { min-block-size: var(--mmc-pill-h); padding-inline: 8px; }
.mmc-hunter-step-preset { max-inline-size: 100%; padding: 4px 8px; overflow-wrap: anywhere; white-space: normal; }
.mmc-hunter-step-preset[aria-pressed=true] {
  color: var(--mmc-accent); border-color: var(--mmc-accent);
  background: color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-surface-2));
}
.mmc-hunter-seed-pill {
  display: flex; align-items: center; gap: 0; padding: 0 4px; width: 100%;
  box-sizing: border-box; cursor: default;
}
.mmc-hunter-seed-pill .mmc-step { flex: none; height: calc(26px * var(--mmc-type)); }
.mmc-hunter-seed-pill .mmc-seed-input {
  flex: 1 1 16ch; width: 0; min-width: 0; max-width: none; font-size: calc(11px * var(--mmc-type));
}
.mmc-hunter-seed-mode {
  flex: none; min-height: calc(22px * var(--mmc-type)); padding: 0 7px; border: 0; border-radius: 999px;
  color: var(--mmc-dim); background: transparent; font: inherit; font-size: calc(11px * var(--mmc-type));
  line-height: 1.3; cursor: pointer;
}
.mmc-hunter-seed-mode:hover:not(:disabled) { color: var(--mmc-text); }
.mmc-hunter-seed-mode[aria-pressed=true] {
  color: var(--mmc-accent); background: color-mix(in srgb, var(--mmc-accent) 14%, transparent);
}
.mmc-hunter-seed-mode:disabled { cursor: default; }
.mmc-hunter-seed-pill > :focus-visible { outline: 1px solid var(--mmc-accent); outline-offset: -1px; }
.mmc-hunter-workspace { display: grid; grid-template-columns: minmax(158px, 20%) minmax(0,1fr); align-items: start; gap: 12px; }
.mmc-hunter-history {
  display: grid; gap: 7px; min-width: 0; padding: 10px;
  background: var(--mmc-surface-1); border: 1px solid var(--mmc-line); border-radius: 9px;
}
.mmc-hunter-history > strong { font-size: .94em; }
.mmc-hunter-history-list { display: grid; max-block-size: min(34dvh,320px); overflow-y: auto; gap: 5px; }
.mmc-hunter-history-list p { margin: 7px 2px; color: var(--mmc-dim); font-size: .9em; }
.mmc-hunter-history-group {
  min-inline-size: 0; background: var(--mmc-surface-2); border: 1px solid var(--mmc-line); border-radius: 8px;
}
.mmc-hunter-history-group:has([data-run-id][aria-pressed=true]) { border-color: var(--mmc-accent); }
.mmc-hunter-history-candidate {
  display: grid; min-width: 0; gap: 3px; padding: 7px 9px;
  border-top: 1px solid var(--mmc-line); overflow-wrap: anywhere; font-variant-numeric: tabular-nums;
}
.mmc-hunter-history-candidate strong { font-size: .9em; }
.mmc-hunter-history-candidate small { color: var(--mmc-dim); font-size: .86em; }
.mmc-hunter-apply-seed {
  justify-self: start; max-inline-size: 100%; min-block-size: 23px;
  padding: 2px 8px; font-size: .85em; white-space: normal; line-height: 1.25;
}
.mmc-hunter-history-entry {
  display: grid; gap: 3px; min-width: 0; width: 100%; padding: 8px 9px; border-radius: 7px; text-align: start;
  background: transparent; border: 0; color: var(--mmc-text);
  font: inherit; line-height: 1.3; overflow-wrap: anywhere; cursor: pointer;
}
.mmc-hunter-history-entry small { color: var(--mmc-dim); }
.mmc-hunter-history-entry[aria-pressed=true] { color: var(--mmc-accent); }
.mmc-hunter-history-entry:disabled { cursor: default; }
.mmc-hunter-comparison { min-width: 0; display: grid; gap: 8px; }
.mmc-hunter-stage {
  --mmc-hunter-picture-height: clamp(160px, 36dvh, 380px);
  min-width: 0; display: grid; gap: 8px; padding: 10px;
  background: var(--mmc-surface-1); border: 1px solid var(--mmc-line); border-radius: 10px;
}
.mmc-hunter-stage-head {
  display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap;
  gap: 4px 8px; padding-inline: 2px;
}
.mmc-hunter-candidates-total { color: var(--mmc-dim); font-size: .86em; font-variant-numeric: tabular-nums; }
.mmc-hunter-stage > .mmc-task-preview { padding: 0; }
.mmc-hunter-stage .mmc-task-preview-readout { padding: 7px 8px; font-size: .98em; }
.mmc-hunter-stage .mmc-task-preview-frame,
.mmc-hunter-frame { block-size: var(--mmc-hunter-picture-height); min-block-size: 0; }
.mmc-hunter-stage:has(> .mmc-hunter-grid:not([hidden])) > .mmc-task-preview { background: transparent; }
.mmc-hunter-grid { display: grid; grid-template-columns: repeat(var(--mmc-hunter-candidate-count, 1), minmax(0, 1fr)); gap: 6px; }
.mmc-hunter-candidate {
  min-width: 0; overflow: hidden; align-content: start; display: grid; container-type: inline-size;
  background: var(--mmc-surface-2); border: 1px solid var(--mmc-line); border-radius: 8px;
}
.mmc-hunter-candidate:has(.mmc-hunter-candidate-choice[aria-pressed=true]) {
  border-color: var(--mmc-accent); box-shadow: inset 0 0 0 1px var(--mmc-accent);
}
.mmc-hunter-candidate-choice {
  display: grid; min-width: 0; width: 100%; padding: 0; border: 0; border-radius: 0;
  font: inherit; color: inherit; background: transparent; text-align: start; cursor: pointer;
}
.mmc-hunter-candidate-choice:disabled { cursor: default; }
.mmc-hunter-mini-player:not(:fullscreen) { height: auto; }
.mmc-hunter-mini-player:fullscreen > .mmc-hunter-frame { block-size: auto; flex: 1 1 0; }
.mmc-hunter-mini-player .mmc-adopted-transport {
  grid-template-columns: auto minmax(22px,1fr) auto auto auto;
  padding: 3px 5px; gap: 3px 4px;
}
.mmc-hunter-mini-player .mmc-adopted-audio { position: relative; }
.mmc-hunter-mini-player .mmc-adopted-audio input:not(:disabled) {
  position: absolute; inset-inline-end: 0; bottom: 100%; z-index: 1;
}
.mmc-hunter-mini-player .mmc-adopted-transport :disabled { cursor: default; }
@container (max-width: 190px) {
  .mmc-hunter-mini-player .mmc-adopted-transport { grid-template-columns: auto minmax(12px,1fr) auto; }
  .mmc-hunter-mini-player .mmc-adopted-slider { grid-area: 1 / 2 / 2 / 4; }
  .mmc-hunter-mini-player .mmc-adopted-expand { grid-area: 2 / 1; }
  .mmc-hunter-mini-player .mmc-adopted-clock { grid-area: 2 / 2; justify-self: center; font-size: 10px; }
  .mmc-hunter-mini-player .mmc-adopted-audio { grid-area: 2 / 3; }
  .mmc-hunter-mini-player .mmc-adopted-transport button { min-width: 22px; width: 22px; height: 22px; }
}
@container (max-width: 105px) {
  .mmc-hunter-mini-player .mmc-adopted-clock { grid-area: 3 / 1 / 4 / 4; }
}
.mmc-hunter-frame { display: grid; place-items: center; background: #101010; color: #ccc; text-align: center; }
.mmc-hunter-frame > video { display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.mmc-hunter-caption { padding: 8px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; overflow-wrap: anywhere; font-size: .9em; }
.mmc-hunter-caption b { color: var(--mmc-accent); }
.mmc-hunter-caption small { margin-inline-start: auto; color: var(--mmc-dim); }
.mmc-hunter-audio-source, .mmc-hunter-take-duration { display: block; padding: 0 8px 7px; color: var(--mmc-dim); font-size: .86em; }
.mmc-hunter-player input { flex: 1; min-width: 72px; accent-color: var(--mmc-accent); }
.mmc-hunter-status { flex: 1 1 180px; overflow-wrap: anywhere; }
.mmc-hunter-choices { display: flex; flex-wrap: wrap; gap: 8px; }
.mmc-hunter-choice {
  flex: 1 1 240px; display: flex; flex-wrap: wrap; align-items: center; gap: 5px 9px;
  padding: 7px 8px; background: var(--mmc-surface-2); border: 1px solid var(--mmc-line); border-radius: 8px;
}
.mmc-hunter-choice small { flex: 1 1 115px; color: var(--mmc-dim); line-height: 1.4; }
.mmc-hunter-dialog .mmc-hunter-primary:not(:disabled) { background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-on-accent); }
.mmc-hunter-trigger { display: inline-flex; align-items: center; gap: 4px; }

.mmc-task-preview {
  min-width: 0; display: grid; grid-template-rows: minmax(0,1fr) auto; overflow: hidden;
  background: #101010; color: var(--mmc-text); border-radius: 8px;
}
.mmc-task-preview-frame { display: grid; place-items: center; min-height: clamp(96px,28dvh,260px); overflow: hidden; }
.mmc-task-preview-frame > :is(video,img) { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.mmc-task-preview-hint { color: var(--mmc-dim); padding: 8px; text-align: center; }
.mmc-task-preview-readout {
  display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 3px 8px; padding: 6px 8px;
  font-size: .86em; line-height: 1.35; background: var(--mmc-surface-2);
}
.mmc-task-preview-clock { color: var(--mmc-dim); font-variant-numeric: tabular-nums; }
@media (max-width: 960px) {
  .mmc-hunter-options { grid-template-columns: repeat(3,minmax(0,1fr)); }
}
@media (max-width: 760px) {
  .mmc-hunter-options { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .mmc-hunter-options > .mmc-hunter-seed { grid-column: 1 / -1; }
  .mmc-hunter-options > .mmc-hunter-step-field { grid-area: 4 / 1; }
  .mmc-hunter-options > :last-child { grid-area: 4 / 2; }
}
@media (max-width: 560px) {
  .mmc-hunter-workspace { grid-template-columns: minmax(0,1fr); }
  .mmc-hunter-history-list { max-block-size: min(21dvh,160px); }
  .mmc-hunter-stage { --mmc-hunter-picture-height: clamp(150px, 29dvh, 260px); }
  .mmc-hunter-stage > .mmc-task-preview:has(> .mmc-task-preview-frame:not([hidden])) { grid-template-rows: auto minmax(0,1fr); }
  .mmc-hunter-stage .mmc-task-preview-readout { grid-row: 1; }
}
@media (max-height: 520px) { .mmc-hunter-dialog > header, .mmc-hunter-dialog > footer { padding-block: 6px; } }
`;
