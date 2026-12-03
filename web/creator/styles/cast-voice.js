export const css = `
.mmc-cast-voice-row { display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin:12px 0 16px; }
.mmc-cast-voice-pill { display:inline-flex; align-items:center; justify-content:center; gap:7px; flex:none; border:1px solid var(--mmc-line-2); border-radius:999px; background:var(--mmc-surface); color:var(--mmc-text); font:inherit; font-size:calc(12px * var(--mmc-type)); line-height:1.4; padding:7px 13px; cursor:pointer; }
.mmc-cast-voice-pill:hover:not(:disabled) { border-color:var(--mmc-blue); background:var(--mmc-tint); }
.mmc-cast-voice-pill:disabled { opacity:.4; cursor:default; }
.mmc-cast-voice-pill.has-reference { border-color:color-mix(in srgb,var(--mmc-blue) 45%,transparent); color:var(--mmc-blue); }
.mmc-cast-voice-summary { color:var(--mmc-dim); font-size:calc(12px * var(--mmc-type)); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:min(520px,60%); }
.mmc-cast-voice-overlay { padding:16px; box-sizing:border-box; overflow-y:auto; align-items:safe center; }
.mmc-modal.mmc-cast-voice-dialog { width:min(640px,100%); max-height:none; min-height:0; flex:none; }
.mmc-cast-voice-head { display:flex; align-items:center; gap:14px; padding:22px 24px; border-bottom:1px solid var(--mmc-line); flex:none; }
.mmc-cast-voice-head>strong { font-size:calc(18px * var(--mmc-type)); }
.mmc-cast-voice-owner { color:var(--mmc-accent); font-size:calc(13px * var(--mmc-type)); overflow-wrap:anywhere; }
.mmc-cast-voice-close { display:flex; align-items:center; justify-content:center; margin-left:auto; flex:none; width:34px; height:34px; border:0; border-radius:50%; background:var(--mmc-tint); color:var(--mmc-text); cursor:pointer; }
.mmc-cast-voice-body { display:flex; flex-direction:column; gap:12px; padding:16px 20px; min-height:0; }
.mmc-cast-voice-note { color:var(--mmc-dim); font-size:calc(12px * var(--mmc-type)); line-height:1.6; margin:0; }
.mmc-cast-voice-choice { display:flex; gap:12px; align-items:center; min-width:0; flex:1; cursor:pointer; }
.mmc-cast-voice-choice input { flex:none; width:17px; height:17px; accent-color:var(--mmc-blue); }
.mmc-cast-voice-play,.mmc-cast-voice-remove { display:grid; place-items:center; width:34px; height:34px; border-radius:50%; border:1px solid var(--mmc-line-2); background:var(--mmc-surface); color:var(--mmc-text); cursor:pointer; flex:none; }
.mmc-cast-voice-remove:hover:not(:disabled) { border-color:var(--mmc-bad,#e98b82); color:var(--mmc-bad,#e98b82); }
.mmc-cast-voice-play:disabled,.mmc-cast-voice-remove:disabled { opacity:.4; cursor:default; }
.mmc-cast-voice-dialog :is(button,input):focus-visible { outline:2px solid var(--mmc-blue); outline-offset:2px; }
.mmc-cast-voice-file { display:flex; flex-direction:column; gap:5px; min-width:0; flex:1; font-size:calc(13px * var(--mmc-type)); }
.mmc-cast-voice-file>span { color:var(--mmc-dim); font-size:calc(12px * var(--mmc-type)); overflow-wrap:anywhere; }
.mmc-cast-voice-file>strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-cast-voice-pages { display:flex; align-items:center; justify-content:center; gap:12px; color:var(--mmc-dim); }
.mmc-cast-voice-list-head { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; font-size:calc(13px * var(--mmc-type)); }
.mmc-cast-voice-list { display:flex; flex-direction:column; gap:8px; }
.mmc-cast-voice-item { display:flex; align-items:center; gap:10px; border:1px solid var(--mmc-line); border-radius:12px; padding:7px 12px; min-width:0; }
.mmc-cast-voice-item.selected { border-color:color-mix(in srgb,var(--mmc-blue) 50%,transparent); background:color-mix(in srgb,var(--mmc-blue) 7%,transparent); }
.mmc-cast-voice-applied { flex:none; color:var(--mmc-blue); font-size:calc(11px * var(--mmc-type)); }
.mmc-cast-voice-warning { color:var(--mmc-bad,#e98b82)!important; font-weight:600; font-size:calc(12px * var(--mmc-type)); line-height:1.5; margin:0; }
.mmc-cast-voice-foot { display:flex; align-items:center; justify-content:space-between; gap:16px; border-top:1px solid var(--mmc-line); padding:16px 24px; flex:none; color:var(--mmc-dim); font-size:calc(12px * var(--mmc-type)); }
.mmc-cast-voice-dialog>.mmc-cast-voice-warning { margin:0 20px 10px; }
@media(max-width:620px) { .mmc-cast-voice-overlay{padding:8px} .mmc-cast-voice-head,.mmc-cast-voice-body,.mmc-cast-voice-foot{padding:12px} }
`;
