export const css = `
.mmc-overlay.mmc-voice-overlay {
  box-sizing: border-box;
  align-items: safe center;
  padding: 12px;
  overflow: auto;
}
.mmc-overlay .mmc-voice-clone {
  box-sizing: border-box;
  width: min(690px, 100%);
  height: auto;
  flex: none;
  border-radius: 16px;
  font-size: calc(12px * var(--mmc-type,1));
}
.mmc-voice-clone .mmc-modal-head { gap: 9px; padding: 10px 15px; }
.mmc-voice-clone .mmc-modal-head h2 { margin: 0; font-size: 1.25em; color: var(--mmc-strong); }
.mmc-voice-clone .mmc-modal-head .mmc-close { margin-inline-start: auto; flex: none; }
.mmc-voice-clone .mmc-voice-glyph {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 8px;
  color: var(--mmc-accent);
  background: color-mix(in srgb, var(--mmc-accent) 12%, transparent);
}
.mmc-voice-clone .mmc-voice-body {
  padding: 12px 14px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.mmc-voice-clone .mmc-voice-card {
  min-width: 0;
  border: 1px solid var(--mmc-line);
  border-radius: 10px;
  background: var(--mmc-tint);
  padding: 8px 9px;
  display: grid;
  gap: 6px;
}
.mmc-voice-clone .mmc-voice-source { align-content: start; }
.mmc-voice-clone :is(.mmc-voice-settings, .mmc-voice-result) { grid-column: 1 / -1; }
.mmc-voice-clone [hidden] { display: none !important; }
.mmc-voice-clone :is(.mmc-voice-card-head, .mmc-voice-actions, .mmc-voice-footer) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
}
.mmc-voice-clone :is(.mmc-voice-card-head, .mmc-voice-footer) { justify-content: space-between; }
.mmc-voice-clone .mmc-voice-card h3 {
  margin: 0;
  color: var(--mmc-strong);
  font-size: 1em;
  line-height: 1.4;
}
.mmc-voice-clone .mmc-voice-actions { justify-content: flex-end; }
.mmc-voice-clone .mmc-voice-footer { border-top: 1px solid var(--mmc-line); padding: 8px 14px; }
.mmc-voice-clone .mmc-voice-footer .mmc-voice-actions { margin-inline-start: auto; }
.mmc-voice-clone :is(.mmc-voice-source-name, .mmc-voice-result-name) {
  min-width: 0;
  color: var(--mmc-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mmc-voice-clone .mmc-voice-result-name { text-align: end; flex: 1 1 150px; }
.mmc-voice-clone audio { display: block; width: 100%; height: 34px; }
.mmc-voice-clone label { display: grid; gap: 4px; min-width: 0; color: var(--mmc-dim); }
.mmc-voice-clone .mmc-voice-dialogue label { grid-template-rows: auto minmax(0, 1fr); color: var(--mmc-strong); font-weight: 600; }
.mmc-voice-clone .mmc-voice-dialogue textarea { font-weight: 400; }
.mmc-voice-clone .mmc-voice-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 8px; }
.mmc-voice-clone .mmc-voice-grid.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mmc-voice-clone :is(input:not([type=checkbox]), textarea, select) {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 5px 7px;
  font: inherit;
  color: var(--mmc-text);
  background: var(--mmc-bg);
  border: 1px solid var(--mmc-line-2);
  border-radius: 7px;
}
.mmc-voice-clone :is(input, textarea, select):focus-visible { outline: 1px solid var(--mmc-accent); }
.mmc-voice-clone textarea { min-height: 61px; resize: vertical; }
.mmc-voice-clone summary { width: fit-content; cursor: pointer; color: var(--mmc-dim); }
.mmc-voice-clone .mmc-voice-advanced { border-top: 1px solid var(--mmc-line); padding-top: 6px; }
.mmc-voice-clone details[open] > summary, .mmc-voice-clone .mmc-voice-advanced > label { margin-block: 5px; }
.mmc-voice-clone .mmc-voice-turbo { display: flex; align-items: center; gap: 7px; }
.mmc-voice-clone .mmc-voice-result a { text-decoration: none; }
.mmc-voice-clone .mmc-voice-status { flex: 1 1 150px; min-width: 0; margin: 0; color: var(--mmc-dim); overflow-wrap: anywhere; }
.mmc-voice-clone .mmc-voice-status.error { color: var(--mmc-bad); }
@media (max-width: 520px) {
  .mmc-voice-clone .mmc-voice-body { grid-template-columns: minmax(0, 1fr); padding: 8px; gap: 6px; }
  .mmc-voice-clone .mmc-modal-head, .mmc-voice-clone .mmc-voice-footer { padding: 6px 9px; }
  .mmc-voice-clone .mmc-voice-card { padding: 6px 8px; }
  .mmc-voice-clone .mmc-voice-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mmc-voice-clone textarea { height: 60px; min-height: 48px; }
}
`;
