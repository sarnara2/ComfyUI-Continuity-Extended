export const css = `
.mmc-take-file-names { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0; }
.mmc-take-file { display: grid; gap: 3px; min-inline-size: 0; padding: 0 10px; }
.mmc-take-file:first-child { padding-inline-start: 0; }
.mmc-take-file + .mmc-take-file { border-inline-start: 1px solid var(--mmc-line); }
.mmc-take-file dt { color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type)); }
.mmc-take-file dd { margin: 0; font-size: calc(11px * var(--mmc-type)); overflow-wrap: anywhere; user-select: text; }
.mmc-tl-card > [data-mmc-take-files] .mmc-take-file { padding-inline: 10px; text-align: center; }
.mmc-tl-card > [data-mmc-take-files] .mmc-take-file:only-child { grid-column: 1 / -1; }

.mmc-overlay:is(.mmc-take-history-overlay, .mmc-video-edit-overlay) {
  padding: 12px; box-sizing: border-box; align-items: safe center; overflow-y: auto;
}
.mmc-card-takes-panel { inline-size: min(900px, 100%); block-size: auto; }
.mmc-card-takes-body { display: grid; grid-template-columns: minmax(148px, .36fr) minmax(0, 1fr);
  gap: 16px; padding: 16px; min-block-size: 0; }
.mmc-card-takes-list { display: flex; flex-direction: column; gap: 5px; min-block-size: 0;
  max-block-size: min(61dvh, 480px); overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.mmc-card-takes-list > .mmc-pill { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start;
  min-inline-size: 0; block-size: auto; min-block-size: var(--mmc-pill-h); box-sizing: border-box; flex: none;
  gap: 3px; border-radius: 9px; text-align: start; padding: 8px 10px; white-space: normal; overflow-wrap: anywhere; }
.mmc-card-takes-list > button[aria-pressed=true] { border-color: var(--mmc-accent);
  background: color-mix(in srgb, var(--mmc-accent) 12%, var(--mmc-surface)); }
.mmc-card-take-date { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-card-take-adopted { color: var(--mmc-accent); font-size: calc(10px * var(--mmc-type)); }
.mmc-card-take-selected { min-inline-size: 0; display: grid; align-content: start; gap: 12px; }
.mmc-card-takes-preview:empty, .mmc-card-takes-details:empty { display: none; }
.mmc-card-takes-preview .mmc-adopted-screen { max-block-size: clamp(125px, 34dvh, 340px); }
.mmc-card-takes-preview .mmc-adopted-segment { display: none; }
.mmc-take-details { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
  gap: 10px 14px; margin: 0; padding: 12px; border: 1px solid var(--mmc-line); border-radius: 9px; }
.mmc-take-details dt { margin-block-end: 3px; color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type)); }
.mmc-take-details dd { margin: 0; overflow-wrap: anywhere; font-size: calc(12px * var(--mmc-type));
  font-variant-numeric: tabular-nums; user-select: text; }
.mmc-card-takes-foot { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap;
  gap: 8px; padding-block-start: 4px; }
.mmc-card-takes-foot > span { flex: 1 1 140px; color: var(--mmc-dim); }
.mmc-card-takes-foot > span:empty { display: none; }
.mmc-card-takes-actions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.mmc-take-model-prompt { inline-size: min(800px, 100%); block-size: auto; }
.mmc-take-model-prompt-body { display: grid; gap: 10px; padding: 16px; min-block-size: 0; }
.mmc-take-model-prompt-body pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere;
  overflow: auto; max-block-size: 65dvh; user-select: text; background: var(--mmc-surface-2);
  border: 1px solid var(--mmc-line); border-radius: 8px; padding: 12px; font: inherit; }
.mmc-video-edit {
  display: grid; box-sizing: border-box; inline-size: min(1260px, 100%);
  block-size: min(900px, calc(100dvh - 24px));
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(54px, 1fr) auto auto auto;
}
.mmc-video-edit .mmc-trim-head-row > strong { white-space: nowrap; }
.mmc-video-edit .mmc-trim-head-row > .mmc-close { margin-inline-start: auto; }
.mmc-video-edit .mmc-crop-frame { min-height: 0; container-type: size; }
.mmc-video-edit .mmc-crop-canvas { max-inline-size: 100cqw; max-block-size: 100cqh; }
.mmc-video-edit-range { display: grid; gap: 7px; padding: 10px; border-radius: 10px;
  border: 1px solid var(--mmc-line); }
.mmc-video-edit-range .mmc-trim-inline { display: grid; gap: 6px; }
.mmc-video-edit-crop-label, .mmc-video-edit-range > strong { font-size: calc(12px * var(--mmc-type)); }
@media (max-height: 590px) {
  .mmc-card-takes-body { padding: 8px; }
  .mmc-card-take-selected { gap: 7px; }
  .mmc-card-takes-panel .mmc-modal-head { padding: 8px 12px; }
  .mmc-card-takes-preview .mmc-adopted-screen { max-block-size: 23dvh; }
  .mmc-video-edit { gap: 7px; padding: 9px; }
  .mmc-video-edit .mmc-trim-head-row .mmc-close { inline-size: 32px; block-size: 32px; min-block-size: 0; }
  .mmc-video-edit-range { gap: 4px; padding: 6px; }
  .mmc-video-edit-range .mmc-trim-inline { gap: 4px; }
  .mmc-video-edit .mmc-trim-foot :is(.mmc-plate-tool, .mmc-ghost, .mmc-add, .mmc-seg-opt),
  .mmc-video-edit .mmc-trim-inline-foot > button {
    block-size: auto; min-block-size: max(28px, calc(21px * var(--mmc-type))); padding-block: 3px;
  }
}
@media (max-width: 650px) {
  .mmc-card-takes-body { grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 8px; }
  .mmc-card-takes-list { max-block-size: 17dvh; }
  .mmc-take-details { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; padding: 8px; }
  .mmc-card-takes-preview .mmc-adopted-screen { max-block-size: 24dvh; }
  .mmc-video-edit .mmc-trim-foot { gap: 5px; }
  .mmc-video-edit .mmc-trim-foot > .mmc-seg { max-inline-size: 100%; }
  .mmc-video-edit .mmc-seg-opt { min-inline-size: 0; padding-inline: 7px; }
  .mmc-video-edit .mmc-crop-turns .mmc-crop-tool > span { display: none; }
}
@media (max-width: 650px) and (max-height: 590px) {
  .mmc-card-takes-list { max-block-size: 14dvh; }
  .mmc-card-takes-preview .mmc-adopted-screen { max-block-size: 20dvh; }
  .mmc-card-takes-actions > button { min-height: 32px; }
}
`;
