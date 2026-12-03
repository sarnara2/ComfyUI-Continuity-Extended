import { el } from "./dom.js";

export function installLocationSheetStyles() {
  if (document.getElementById("mmc-location-sheet-style")) return;
  document.head.append(el("style", { id: "mmc-location-sheet-style", text: `
.mmc-overlay:has(> .mmc-location-room) { box-sizing:border-box; padding:clamp(6px,1vmin,12px); }
.mmc-modal.mmc-location-room { box-sizing:border-box; width:100%; height:100%; max-width:none; max-height:100%;
  display:flex; flex-direction:column; overflow:hidden; padding:0; border:1px solid var(--mmc-line-2); border-radius:16px;
  color:var(--mmc-text); background:var(--mmc-float); font:inherit; font-size:calc(13px * var(--mmc-type,1)); }
.mmc-location-room *, .mmc-location-room *::before, .mmc-location-room *::after { box-sizing:border-box; }
.mmc-location-room [hidden] { display:none !important; }
.mmc-location-room h2,.mmc-location-room h3,.mmc-location-room p,.mmc-location-room figure { margin:0; }
.mmc-location-room h2 { font:inherit; font-size:1.3em; font-weight:700; }
.mmc-location-room h3 { font:inherit; font-size:1.04em; font-weight:650; }
.mmc-location-head,.mmc-location-foot,.mmc-location-section-heading,.mmc-location-view-heading,.mmc-location-title,.mmc-location-nav {
  display:flex; align-items:center; gap:10px; }
.mmc-location-head,.mmc-location-foot,.mmc-location-section-heading,.mmc-location-view-heading { justify-content:space-between; }
.mmc-location-head { flex:none; border-bottom:1px solid var(--mmc-line); padding:15px 20px; }
.mmc-location-title { min-width:0; }
.mmc-location-mark { width:32px; height:32px; flex:none; display:grid; place-items:center; border-radius:9px;
  background:color-mix(in srgb,var(--mmc-accent) 13%,transparent); color:var(--mmc-accent); }
.mmc-location-engine,.mmc-location-note,.mmc-location-count,.mmc-location-source-caption { color:var(--mmc-dim); font-size:.9em; }
.mmc-location-engine { display:block; margin-top:2px; }
.mmc-location-main { flex:1; padding:18px 20px; min-height:0; overflow:auto; overscroll-behavior:contain; }
.mmc-location-main > .mmc-location-run-preview { padding:0; margin-top:14px; }
.mmc-location-grid { display:grid; min-height:100%; grid-template-columns:clamp(230px,25%,450px) minmax(0,1fr); align-items:start;
  grid-template-areas:"photo views" "options views" ". views"; grid-template-rows:max-content max-content 1fr; gap:12px 20px; }
.mmc-location-original,.mmc-location-options,.mmc-location-views,.mmc-location-view-list { display:flex; flex-direction:column; min-width:0; gap:10px; }
.mmc-location-original { grid-area:photo; }
.mmc-location-options { grid-area:options; container-type:inline-size; }
.mmc-location-views { grid-area:views; align-self:stretch; }
.mmc-location-source-frame { position:relative; min-width:0; }
.mmc-location-source { display:grid; width:100%; min-height:160px; aspect-ratio:16/10; max-height:40vh;
  place-items:center; overflow:hidden; border:1px dashed var(--mmc-edge-2); border-radius:11px;
  color:var(--mmc-dim); background:var(--mmc-bg); cursor:pointer; font:inherit; transition:border-color .14s,background .14s; }
.mmc-location-source:hover:not(:disabled),.mmc-location-source.dragging { border-color:var(--mmc-accent); background:color-mix(in srgb,var(--mmc-accent) 5%,var(--mmc-bg)); }
.mmc-location-source.has-image { border:1px solid var(--mmc-line-2); padding:0; background:#101011; }
.mmc-location-source-frame[data-direct-camera] .mmc-location-source.has-image:enabled { touch-action:none; user-select:none; cursor:grab; }
.mmc-location-source-frame[data-direct-camera] .mmc-location-source.has-image:enabled:active { cursor:grabbing; }
.mmc-location-source img { width:100%; height:100%; min-height:0; object-fit:contain; }
.mmc-location-empty { display:flex; align-items:center; justify-content:center; flex-direction:column; gap:12px; }
.mmc-location-empty svg { color:var(--mmc-accent); }
.mmc-location-actions { display:flex; flex-wrap:wrap; align-items:center; gap:7px; }
.mmc-location-source-caption { overflow-wrap:anywhere; }
.mmc-location-room button { cursor:pointer; }
.mmc-location-btn { display:inline-flex; gap:6px; align-items:center; justify-content:center; border:1px solid var(--mmc-edge);
  padding:6px 12px; border-radius:999px; background:var(--mmc-tint); color:var(--mmc-text); font:inherit; font-size:.91em; }
.mmc-location-btn:hover:enabled { background:var(--mmc-wash-2); border-color:var(--mmc-edge-2); }
.mmc-location-btn.primary { background:var(--mmc-accent); color:#211609; border-color:transparent; font-weight:650; }
.mmc-location-btn.primary:hover:enabled { background:color-mix(in srgb,var(--mmc-accent) 86%,white); }
.mmc-location-room button:disabled { cursor:default; }
.mmc-location-btn:disabled { opacity:.48; }
.mmc-location-room :focus-visible { outline:2px solid var(--mmc-accent); outline-offset:2px; }
.mmc-location-view,.mmc-location-video,.mmc-location-loras { border:1px solid var(--mmc-line); border-radius:10px; background:var(--mmc-surface); padding:11px 13px; }
.mmc-location-loras { display:grid; justify-items:start; gap:8px; }
.mmc-location-options > .mmc-location-seed { margin:0; min-width:0; padding:10px 12px;
  border:1px solid var(--mmc-line); border-radius:10px; background:var(--mmc-surface); }
.mmc-location-image-settings { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px 10px; margin-bottom:8px; }
.mmc-location-image-settings label { display:grid; min-width:0; gap:2px; }
.mmc-location-image-settings :is(select,input) { box-sizing:border-box; width:6em; min-width:0; padding:3px 6px;
  border:1px solid var(--mmc-line); border-radius:6px; background:var(--mmc-bg); color:inherit; font:inherit; }
.mmc-location-image-settings select { width:100%; }
.mmc-location-image-settings input { width:4.5em; }
@container (max-width:320px) {
  .mmc-location-image-settings { grid-template-columns:1fr; }
  .mmc-location-image-settings label:last-child { display:flex; align-items:center; gap:6px; }
}
.mmc-location-loras > .mmc-location-section-heading { width:100%; }
.mmc-location-lora-files { display:flex; flex-wrap:wrap; max-width:100%; gap:5px; }
.mmc-location-lora-files > span { display:inline-flex; align-items:center; gap:6px; min-width:0; max-width:100%; border:1px solid var(--mmc-line);
  border-radius:8px; padding:3px 8px; background:var(--mmc-bg); font-size:.9em; }
.mmc-location-lora-files > span > span { overflow-wrap:anywhere; }
.mmc-location-lora-files b { color:var(--mmc-accent); font-variant-numeric:tabular-nums; }
.mmc-location-view-actions { display:flex; align-items:center; gap:5px; }
.mmc-location-view-actions .mmc-location-btn { padding:3px 7px; }
.mmc-location-view-actions .mmc-location-remove { padding:4px; border-color:transparent; color:var(--mmc-dim); }
.mmc-location-view-actions .mmc-location-remove:hover:enabled { color:var(--mmc-warn); }
.mmc-location-view-heading,.mmc-location-section-heading { flex-wrap:wrap; }
.mmc-location-view { transition:border-color .14s,background .14s; }
.mmc-location-view.selected { border-color:color-mix(in srgb,var(--mmc-accent) 48%,var(--mmc-line)); }
.mmc-location-select { display:flex; gap:9px; align-items:center; cursor:pointer; }
.mmc-location-select input { width:15px; height:15px; margin:0; flex:none; accent-color:var(--mmc-accent); }
.mmc-location-select strong { font-weight:650; }
.mmc-location-description { display:block; margin-top:2px; color:var(--mmc-dim); font-size:.88em; }
.mmc-location-room .mmc-location-input { flex:none; width:100%; min-width:0; min-height:3.4em; max-height:8em; padding:7px 9px; margin-top:8px;
  overflow:auto; border:1px solid var(--mmc-line-2); border-radius:7px; background:var(--mmc-bg); font:inherit; font-size:.92em; line-height:1.4; }
.mmc-location-room .mmc-location-input:empty::before { color:color-mix(in srgb,var(--mmc-text) 70%,var(--mmc-bg)); opacity:1; }
.mmc-location-room .mmc-location-input[aria-disabled=true] { cursor:default; opacity:1; color:var(--mmc-dim);
  border-color:var(--mmc-line); background:var(--mmc-float); }
.mmc-location-video p:not([hidden]) { margin-top:6px; }
.mmc-location-views .mmc-location-section-heading,.mmc-location-original > h3 { min-height:23px; }
.mmc-location-count { white-space:nowrap; }
.mmc-location-camera-tabs { justify-content:flex-start; gap:6px; }
.mmc-location-camera-tabs .mmc-location-btn[aria-pressed=true],.mmc-location-presets .mmc-location-btn[aria-pressed=true] {
  color:var(--mmc-accent); border-color:color-mix(in srgb,var(--mmc-accent) 65%,transparent);
  background:color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-surface)); }
.mmc-location-camera-pane,.mmc-location-camera-host { display:flex; flex-direction:column; min-width:0; }
.mmc-location-camera-pane:has(.mmc-loc-camera.embedded),.mmc-location-camera-host { flex:1 0 auto; }
.mmc-location-current-instructions { margin-top:5px; min-width:0; color:var(--mmc-dim); font-size:.92em; }
.mmc-location-current-instructions summary { cursor:pointer; width:fit-content; padding:3px 0; }
.mmc-location-current-instructions[open] { display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center; }
.mmc-location-current-instructions .mmc-location-input { grid-column:1/-1; }
.mmc-location-camera-empty { display:grid; place-content:center; justify-items:center; gap:12px; text-align:center;
  min-height:clamp(160px,38dvh,440px); padding:16px; border:1px solid var(--mmc-line); border-radius:12px;
  background:var(--mmc-bg); color:var(--mmc-dim); }
.mmc-location-camera-empty svg { color:var(--mmc-accent); }
.mmc-location-presets { display:grid; gap:14px; padding:15px; background:var(--mmc-surface); border:1px solid var(--mmc-line); border-radius:12px; }
.mmc-location-presets fieldset { display:block; min-width:0; margin:0; padding:0; border:0; }
.mmc-location-presets legend { margin:0 0 7px; padding:0; color:var(--mmc-dim); font-weight:650; }
.mmc-location-preset-options { display:flex; flex-wrap:wrap; gap:6px; }
.mmc-location-view-list { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr)); align-items:start; }
.mmc-location-view-list:not(:has(> :not([hidden]))) { display:none; }
.mmc-location-foot { border-top:1px solid var(--mmc-line); padding:12px 20px; gap:8px; flex-wrap:wrap; flex:none; }
.mmc-location-status { min-width:0; flex:1; color:var(--mmc-dim); font-size:.91em; overflow-wrap:anywhere; }
.mmc-location-status.problem,.mmc-location-requirements { color:var(--mmc-warn,#e7ad68); }
.mmc-location-requirements { font-size:.88em; line-height:1.45; overflow-wrap:anywhere; }
.mmc-location-foot .primary { margin-inline-start:auto; padding:8px 15px; }
.mmc-location-foot [data-location-run]:not([hidden]) + [data-location-current-run] { margin-inline-start:0; }
.mmc-location-nav { gap:3px; margin-inline-start:auto; }
.mmc-location-nav .mmc-location-btn[aria-pressed=true] { border-color:var(--mmc-accent); color:var(--mmc-accent); }
.mmc-location-result-list { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,156px),1fr));
  align-content:start; gap:7px; padding:3px; }
.mmc-location-result-empty { display:grid; place-items:center; min-height:min(160px,28dvh); padding:15px; text-align:center;
  border:1px dashed var(--mmc-edge); border-radius:10px; }
.mmc-location-result { display:grid; align-content:start; min-width:0; gap:5px; padding:6px; border:1px solid var(--mmc-line);
  border-radius:8px; background:var(--mmc-surface); color:var(--mmc-text); font:inherit; text-align:start; overflow-wrap:anywhere; }
.mmc-location-result:is(:hover,:focus-visible) { border-color:var(--mmc-accent); }
.mmc-location-result-thumb { position:relative; display:grid; place-items:center; height:min(92px,22dvh);
  background:var(--mmc-bg); border-radius:4px; overflow:hidden; }
.mmc-location-result-thumb img { display:block; width:100%; height:100%; min-height:0; object-fit:contain; }
.mmc-location-result-thumb svg { position:absolute; inset:auto 4px 4px auto; box-sizing:content-box;
  padding:3px; border-radius:50%; background:#111b; color:white; }
.mmc-location-main:has(> .mmc-location-results.detail:not([hidden])) { display:flex; flex-direction:column; }
.mmc-location-results.detail { flex:1; min-width:0; min-height:0; display:grid; grid-template-rows:auto minmax(0,1fr); gap:8px; }
.mmc-location-result-head { display:flex; flex-wrap:wrap; align-items:center; gap:6px 12px; }
.mmc-location-result-name { flex:1 1 140px; min-width:0; display:grid; gap:2px; overflow-wrap:anywhere; }
.mmc-location-result-stage { min-width:0; min-height:0; display:grid; grid-template:minmax(0,1fr)/minmax(0,1fr); place-items:center;
  background:var(--mmc-bg); border:1px solid var(--mmc-line); border-radius:9px; }
.mmc-location-result-stage img,.mmc-location-result-stage video { display:block; width:auto; height:auto; max-width:100%; max-height:100%; object-fit:contain; }
@media (max-width:720px) {
  .mmc-overlay:has(> .mmc-location-room) { padding:6px; }
  .mmc-location-grid { grid-template-columns:minmax(0,1fr); grid-template-rows:auto 1fr auto; grid-template-areas:"photo" "views" "options"; gap:16px; }
  .mmc-location-head,.mmc-location-foot { padding:10px 12px; }
  .mmc-location-main { padding:12px; }
  .mmc-location-source { max-height:215px; min-height:108px; }
  .mmc-location-original:has(.has-image) { display:grid; grid-template-columns:minmax(0,30%) minmax(0,1fr); align-items:center; gap:6px 10px; }
  .mmc-location-original:has(.has-image) h3 { grid-column:2; }
  .mmc-location-source-frame:has(.has-image) { grid-column:1; grid-row:1 / span 3; align-self:stretch; }
  .mmc-location-original .has-image { min-height:64px; height:100%; max-height:110px; }
  .mmc-location-original .mmc-location-requirements { grid-column:1/-1; }
  .mmc-location-title { gap:6px; }
}
@media (max-width:460px) {
  .mmc-location-head { flex-wrap:wrap; }
  .mmc-location-nav:not([hidden]) { order:3; width:100%; margin-inline:0; }
}
@media (prefers-reduced-motion:reduce) { .mmc-location-view,.mmc-location-source { transition:none; } }
` }));
}
