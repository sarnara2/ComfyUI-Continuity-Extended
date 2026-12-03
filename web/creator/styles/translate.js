export const css = `
.mmc-translate-control { display: inline-flex; align-items: center; flex: 0 0 auto; min-width: 0; }
.mmc-translate-split { display: inline-flex; align-items: stretch; }
.mmc-translate-split > .mmc-pill { border-radius: 999px 0 0 999px; border-right: 0; }
.mmc-translate-more { display: inline-flex; align-items: center; justify-content: center; width: 22px;
  border: 1px solid var(--mmc-line); border-left: 0; border-radius: 0 999px 999px 0;
  background: var(--mmc-surface-2); color: var(--mmc-dim); cursor: pointer; padding: 0 5px; }
.mmc-translate-more:hover { color: var(--mmc-text); background: var(--mmc-surface-3); }
.mmc-translate-split.tool { position: relative; }
.mmc-translate-split.tool > .mmc-translate-more { position: absolute; left: 50%; top: calc(var(--mmc-tool-tile) - 20px);
  margin-left: calc(var(--mmc-tool-tile) / 2 - 20px); width: 18px; height: 18px; border: 0; border-radius: 6px;
  padding: 0; background: transparent; }
.mmc-editor-sheet-tools .mmc-translate-split.tool > .mmc-tool { border-radius: 20px 0 0 20px; border-right: 0; }
.mmc-editor-sheet-tools .mmc-translate-split.tool > .mmc-translate-more { position: static; width: 22px; height: auto;
  margin: 0; border: 1px solid var(--mmc-line); border-left: 0; border-radius: 0 20px 20px 0;
  background: var(--mmc-surface-2); }
.mmc-translate-split > .mmc-section-translate,
.mmc-translate-split > .mmc-tl-field-translate { height: 26px; min-height: 26px; max-height: 26px;
  padding: 0 9px; font-size: calc(11px * var(--mmc-type)); line-height: 1.2; box-sizing: border-box; }
.mmc-translate-split:has(> .mmc-section-translate) > .mmc-translate-more,
.mmc-translate-split:has(> .mmc-tl-field-translate) > .mmc-translate-more { width: 20px; height: 26px; box-sizing: border-box; }
.mmc-translation-status { display: block; box-sizing: border-box; margin: 6px 12px 8px; color: var(--mmc-warn); font-size: calc(11px * var(--mmc-type)); max-width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; }
.mmc-translation-status[hidden], .mmc-translated[hidden], .mmc-translated-text[hidden] { display: none; }
.mmc-translated { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--mmc-line);
  display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.mmc-translated-head { display: flex; align-items: center; flex-wrap: wrap; gap: 7px;
  font-size: calc(11px * var(--mmc-type)); }
.mmc-translated-label { color: var(--mmc-blue, #70b8ed); font-weight: 600; }
.mmc-translation-origin, .mmc-translation-note { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-translation-actions { margin-left: auto; display: inline-flex; flex-wrap: wrap; gap: 5px; }
.mmc-translation-actions > .mmc-pill { height: 26px; min-height: 26px; padding: 2px 8px;
  font-size: calc(11px * var(--mmc-type)); line-height: 1.2; }
.mmc-translation-actions > [aria-pressed="true"] { border-color: var(--mmc-blue, #70b8ed); color: var(--mmc-blue, #70b8ed); }
.mmc-translated.stale .mmc-translation-note { color: var(--mmc-accent); }
.mmc-translated-text { margin: 0; padding: 10px 12px; white-space: pre-wrap; overflow-wrap: anywhere;
  color: var(--mmc-text); background: var(--mmc-surface); border: 1px solid var(--mmc-line);
  border-radius: 10px; font-family: inherit; font-size: calc(12px * var(--mmc-type)); line-height: 1.65; user-select: text; }
.mmc-translation-options { width: 840px; max-width: calc(100vw - 24px); }
.mmc-translation-options .mmc-refine-model-page { grid-row: auto; }
.mmc-translation-controls { display: flex; flex-direction: column; gap: 10px; padding: 0 4px; }
.mmc-translation-controls > .mmc-refine-section:first-child { margin-top: 0; padding-top: 0; border: 0; }
.mmc-translation-controls > p { margin: 0; line-height: 1.6; }
.mmc-translation-model-head { display: flex; align-items: center; justify-content: space-between; padding: 0 8px 5px; }
.mmc-final-prompt-content { flex: 1; min-height: 0; overflow-y: auto; }
.mmc-final-prompt-content > .mmc-final-prompt-doc,
.mmc-final-prompt-content > .mmc-final-prompt-edits { flex: none; max-height: none; overflow: visible; }
.mmc-final-prompt-content > .mmc-translated { margin: 0 22px 20px; }
`;
