export const css = `
.mmc-agent-data-project { display:grid; gap:6px; padding:12px 0; }
.mmc-agent-data-project-row { display:flex; align-items:end; gap:8px; flex-wrap:wrap; }
.mmc-agent-data-project-name { display:grid; gap:5px; flex:1 1 14rem; min-width:0; }
.mmc-agent-data-project-name select { width:100%; min-width:0; }
.mmc-agent-data-path { display:block; overflow-wrap:anywhere; color:var(--mmc-dim); }
.mmc-agent-data-note { margin:0; color:var(--mmc-dim); overflow-wrap:anywhere; }
.mmc-agent-data-note:empty { display:none; }
.mmc-agent-data-note.is-error { color:var(--mmc-warn); }
.mmc-agent-data-group { padding:10px 0; border-top:1px solid var(--mmc-line); }
.mmc-agent-data-group summary { cursor:pointer; padding:3px 0; }
.mmc-agent-data-group summary .mmc-agent-data-note { margin-inline-start:8px; }
.mmc-agent-data-group[open] > summary { margin-bottom:7px; }
.mmc-agent-data-list { padding:0; margin:7px 0 0; list-style:none; }
.mmc-agent-data-entry { display:flex; align-items:center; gap:10px; padding:7px 0; border-bottom:1px solid var(--mmc-line); }
.mmc-agent-data-item { display:flex; align-items:center; gap:8px; flex:1; min-width:0; }
.mmc-agent-data-item input { flex:none; accent-color:var(--mmc-accent); }
.mmc-agent-data-label { display:grid; gap:2px; min-width:0; }
.mmc-agent-data-label > * { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-agent-data-size, .mmc-agent-data-protected { flex:none; color:var(--mmc-dim); font-variant-numeric:tabular-nums; }
.mmc-agent-data-actions { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:10px; }
:is(.mmc-agent-data, .mmc-agent-data-confirm) button.mmc-pill {
  height:auto; min-height:30px; padding:5px 10px; white-space:normal; text-align:center;
}
:is(.mmc-agent-data, .mmc-agent-data-confirm) button.is-delete:not(:disabled) { color:var(--mmc-warn); }
.mmc-agent-data button.mmc-agent-data-delete { width:30px; flex:none; padding:3px; justify-content:center; }
.mmc-overlay.mmc-agent-data-confirm-overlay { padding:12px; box-sizing:border-box; align-items:safe center; overflow:auto; }
.mmc-overlay > .mmc-agent-data-confirm { width:min(440px, 100%); max-height:none; min-width:0; }
.mmc-agent-data-confirm-body { display:grid; gap:10px; padding:14px 16px; min-width:0; overflow-wrap:anywhere; }
.mmc-agent-data-confirm-info { display:grid; gap:6px; }
.mmc-agent-data-confirm-info p, .mmc-agent-data-confirm-body > p { margin:0; }
.mmc-agent-data-confirm-actions { justify-content:flex-end; margin-top:2px; }
.mmc-agent-data-confirm button.mmc-agent-data-confirm-button:not(:disabled) { border-color:var(--mmc-warn); }
`;
