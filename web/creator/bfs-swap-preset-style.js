import { el } from "./dom.js";

export function installSwapPresetStyles() {
  if (document.getElementById("mmc-swap-preset-style")) return;
  document.head.append(el("style", { id: "mmc-swap-preset-style", text: `
.mmc-overlay:has(> .mmc-swap-room) { box-sizing:border-box; padding:clamp(6px,2vmin,18px); }
.mmc-modal.mmc-swap-room { box-sizing:border-box; width:min(1140px,100%); height:min(800px,100%); max-width:100%; max-height:100%;
  display:flex; flex-direction:column; padding:0; overflow:hidden; border:1px solid var(--mmc-line-2); border-radius:16px;
  background:var(--mmc-float); color:var(--mmc-text); font-size:calc(13px * var(--mmc-type,1)); }
.mmc-swap-room *, .mmc-swap-room *::before { box-sizing:border-box; }
.mmc-swap-room [hidden] { display:none !important; }
.mmc-swap-room h2,.mmc-swap-room h3,.mmc-swap-room p { margin:0; }
.mmc-swap-room h2 { font-size:1.22em; line-height:1.3; }
.mmc-swap-room h3 { font-size:1em; line-height:1.4; }
.mmc-swap-embedded { display:flex; flex-direction:column; flex:1; min-width:0; min-height:0; height:100%; }
.mmc-swap-kinds { display:flex; align-items:center; gap:5px; padding:9px 18px; border-bottom:1px solid var(--mmc-line); }
.mmc-swap-kinds [aria-pressed="true"] { color:var(--mmc-accent); border-color:var(--mmc-accent); }
.mmc-swap-reference-row { display:flex; align-items:stretch; gap:4px; }
.mmc-swap-reference-row .mmc-swap-target-picker { flex:1; }
.mmc-swap-room .mmc-swap-clear-ref { flex:none; min-width:30px; padding:0 6px; justify-content:center; }
.mmc-swap-replacement-description { display:grid; gap:4px; }
.mmc-swap-edit .mmc-swap-object-position { padding:8px 0; }
.mmc-swap-head,.mmc-swap-foot,.mmc-swap-targets,.mmc-swap-title,.mmc-swap-tabs,.mmc-swap-inline { display:flex; align-items:center; gap:8px; }
.mmc-swap-head,.mmc-swap-foot,.mmc-swap-targets { padding:12px 18px; flex:none; }
.mmc-swap-head,.mmc-swap-targets { border-bottom:1px solid var(--mmc-line); }
.mmc-swap-head { justify-content:space-between; }
.mmc-swap-title > svg { color:var(--mmc-accent); }
.mmc-swap-targets,.mmc-swap-tabs { flex-wrap:wrap; }
.mmc-swap-targets { background:var(--mmc-surface); gap:10px; align-items:center; }
.mmc-swap-targets > strong { color:var(--mmc-dim); font-size:.92em; }
.mmc-swap-room button { cursor:pointer; }
.mmc-swap-room button:disabled { cursor:default; }
.mmc-swap-room .mmc-swap-tab { min-width:4.6em; justify-content:center; }
.mmc-swap-room .mmc-swap-tab[aria-pressed="true"] { color:var(--mmc-accent); border-color:var(--mmc-accent); background:color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-surface)); }
.mmc-swap-person-actions { display:inline-flex; flex:none; align-items:stretch; }
.mmc-swap-person-actions .mmc-swap-tab { border-start-end-radius:0; border-end-end-radius:0; }
.mmc-swap-person-actions .mmc-swap-remove {
  display:inline-flex; align-items:center; justify-content:center; min-width:30px; padding-inline:7px;
  border-start-start-radius:0; border-end-start-radius:0; border-inline-start:0;
  border-color:var(--mmc-accent); color:var(--mmc-dim);
}
.mmc-swap-person-actions .mmc-swap-remove:hover { color:var(--mmc-danger,var(--mmc-text)); }
.mmc-swap-body { display:grid; grid-template-columns:minmax(0,1.45fr) minmax(250px,1fr); flex:1; min-height:0; }
.mmc-swap-edit,.mmc-swap-preview { min-width:0; overflow:auto; overscroll-behavior:contain; padding:18px; }
.mmc-swap-preview { border-inline-start:1px solid var(--mmc-line); background:var(--mmc-surface); }
.mmc-swap-preview h3 { margin-bottom:9px; }
.mmc-swap-pair,.mmc-swap-grid { display:grid; gap:12px; grid-template-columns:repeat(2,minmax(0,1fr)); }
.mmc-swap-pair { border-bottom:1px solid var(--mmc-line); padding-bottom:16px; margin-bottom:16px; }
.mmc-swap-field { min-width:0; display:flex; flex-direction:column; gap:5px; }
.mmc-swap-field-label { display:flex; justify-content:space-between; align-items:center; gap:6px; font-weight:600; }
.mmc-swap-target-picker { display:flex; align-items:center; gap:8px; width:100%; min-width:0; min-height:32px;
  padding:4px 9px; border:1px solid var(--mmc-line-2); border-radius:7px; font:inherit; font-size:.93em;
  text-align:start; color:var(--mmc-text); background:var(--mmc-surface-2); }
.mmc-swap-target-picker > span { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-swap-target-picker > svg { flex:none; color:var(--mmc-dim); }
.mmc-swap-target-picker:hover,.mmc-swap-target-picker[aria-expanded="true"] { border-color:var(--mmc-accent); }
.mmc-swap-room select,.mmc-swap-room input { width:100%; min-width:0; height:32px; padding:0 8px;
  font:inherit; font-size:.93em; color:var(--mmc-text); background:var(--mmc-surface-2); border:1px solid var(--mmc-line-2); border-radius:7px; }
.mmc-swap-room input::placeholder { color:var(--mmc-dim); opacity:.86; }
.mmc-swap-room button:focus-visible,.mmc-swap-room summary:focus-visible,.mmc-swap-room select:focus-visible,.mmc-swap-room input:focus-visible {
  outline:2px solid var(--mmc-accent); outline-offset:1px; }
.mmc-swap-custom-toggle { display:inline-flex; align-items:center; gap:3px; padding:2px 5px; border:0; background:transparent;
  border-radius:4px; color:var(--mmc-dim); font:inherit; font-weight:400; font-size:.84em; }
.mmc-swap-custom-toggle:hover,.mmc-swap-custom-toggle[aria-expanded="true"] { color:var(--mmc-accent); }
.mmc-swap-hint { color:var(--mmc-dim); font-size:.9em; line-height:1.45; }
.mmc-swap-edit > .mmc-swap-hint { margin:3px 0 12px; }
.mmc-swap-group { background:var(--mmc-surface); border:1px solid var(--mmc-line); border-radius:9px; margin:6px 0; }
.mmc-swap-group summary { display:flex; align-items:center; gap:8px; padding:9px 11px; cursor:pointer; list-style:none; }
.mmc-swap-group summary::-webkit-details-marker { display:none; }
.mmc-swap-group summary > strong { flex:none; }
.mmc-swap-group summary > span { color:var(--mmc-dim); font-size:.86em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-swap-group summary > svg { flex:none; margin-inline-start:auto; color:var(--mmc-dim); }
.mmc-swap-group[open] summary > svg { transform:rotate(180deg); }
.mmc-swap-group[open] summary { color:var(--mmc-accent); }
.mmc-swap-grid { padding:0 11px 12px; gap:10px; }
.mmc-swap-mappings { display:grid; gap:5px; margin-bottom:18px; }
.mmc-swap-map { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px; padding:7px 9px; border:1px solid var(--mmc-line); border-radius:7px; line-height:1.45; }
.mmc-swap-map[data-active="true"] { border-color:color-mix(in srgb,var(--mmc-accent) 56%,var(--mmc-line)); }
.mmc-swap-map span,.mmc-swap-map bdi,.mmc-swap-messages { overflow-wrap:anywhere; }
.mmc-swap-map bdi { color:var(--mmc-accent); font-weight:600; }
.mmc-swap-english { user-select:text; font:inherit; line-height:1.6; white-space:pre-wrap; overflow-wrap:anywhere; border-radius:9px;
  padding:12px; background:var(--mmc-bg); border:1px solid var(--mmc-line); }
.mmc-swap-messages { display:grid; gap:5px; margin-top:10px; color:var(--mmc-dim); font-size:.92em; line-height:1.45; }
.mmc-swap-messages .problem { color:var(--mmc-accent); }
.mmc-swap-foot { border-top:1px solid var(--mmc-line); justify-content:flex-end; }
.mmc-swap-room .mmc-swap-apply { background:var(--mmc-accent); color:#1c160d; font-weight:650; border-color:transparent; }
@media (max-width:840px) {
  .mmc-swap-body { grid-template-columns:minmax(0,1.3fr) minmax(235px,1fr); }
  .mmc-swap-edit,.mmc-swap-preview { padding:12px; }
  .mmc-swap-head,.mmc-swap-foot,.mmc-swap-targets { padding:9px 12px; }
}
@media (max-width:660px) {
  .mmc-swap-body { display:block; overflow:auto; overscroll-behavior:contain; }
  .mmc-swap-edit,.mmc-swap-preview { overflow:visible; }
  .mmc-swap-preview { border-inline:0; border-top:1px solid var(--mmc-line); }
  .mmc-swap-targets { gap:5px; }
  .mmc-swap-tabs { gap:4px; }
}
@media (max-width:420px) {
  .mmc-swap-grid,.mmc-swap-pair { grid-template-columns:minmax(0,1fr); }
  .mmc-swap-targets > strong { display:none; }
}
` }));
}
