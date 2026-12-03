// This confirmation can hold many pasted utterances. The outer overlay scrolls
// as a page; neither the candidate list nor the text preview gets a tiny scroller.
export const css = `
.mmc-overlay.mmc-speech-range-overlay { padding: 22px; align-items: flex-start; overflow-y: auto; box-sizing: border-box; }
.mmc-overlay > .mmc-speech-range-dialog {
  width: min(1160px, 100%); max-width: none; height: auto; max-height: none; overflow: visible;
  margin: auto; background: var(--mmc-float); color: var(--mmc-text); border: 1px solid var(--mmc-line);
  border-radius: 18px; box-shadow: 0 30px 90px var(--mmc-shadow); font-size: calc(13px * var(--mmc-type));
}
.mmc-speech-range-head { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--mmc-line); }
.mmc-speech-range-head > strong { flex: 1; font-size: calc(16px * var(--mmc-type)); }
.mmc-speech-range-body { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; min-width: 0; }
.mmc-speech-range-note { margin: 0; color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); line-height: 1.6; }
.mmc-speech-range-list { display: grid; grid-template-columns: repeat(auto-fit,minmax(240px,1fr)); gap: 10px; }
.mmc-speech-range-item { padding: 12px; border: 1px solid var(--mmc-line); border-radius: 12px; background: var(--mmc-surface); min-width: 0; }
.mmc-speech-range-item.active { border-color: color-mix(in srgb,var(--mmc-accent) 65%,var(--mmc-line)); }
.mmc-speech-range-toggle { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.mmc-speech-range-toggle input { accent-color: var(--mmc-accent); margin: 0; }
.mmc-speech-range-excerpt { margin: 10px 0; font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; }
.mmc-speech-range-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.mmc-speech-range-actions > strong { margin-right: 6px; }
.mmc-speech-range-dialog .mmc-pill { min-height: 28px; height: auto; padding: 5px 11px; font-size: calc(11.5px * var(--mmc-type)); }
.mmc-speech-range-dialog .mmc-pill[aria-pressed="true"] { color: var(--mmc-accent); border-color: var(--mmc-accent); }
.mmc-speech-range-manual { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; padding-top: 18px; border-top: 1px solid var(--mmc-line); }
.mmc-speech-range-source,.mmc-speech-range-preview,.mmc-speech-range-selection {
  padding: 13px 15px; margin: 0; min-width: 0; background: var(--mmc-surface); border: 1px solid var(--mmc-line);
  border-radius: 12px; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.85;
}
.mmc-speech-range-source { user-select: text; cursor: text; }
.mmc-speech-range-source:focus-visible { outline: 1px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-speech-range-mark { color: inherit; background: color-mix(in srgb,var(--mmc-accent) 18%,transparent); border-radius: 3px; }
.mmc-speech-range-source::selection,.mmc-speech-range-source *::selection { background: color-mix(in srgb,var(--mmc-accent) 45%,transparent); }
.mmc-speech-range-selection { color: var(--mmc-dim); }
.mmc-speech-range-status { color: var(--mmc-accent); line-height: 1.6; }
.mmc-speech-range-status:empty { display: none; }
.mmc-speech-range-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--mmc-line); }
.mmc-speech-range-footer > :first-child { margin-right: auto; }
@media(max-width:620px) { .mmc-overlay.mmc-speech-range-overlay { padding: 10px; } .mmc-speech-range-list { grid-template-columns: minmax(0,1fr); } }
`;
