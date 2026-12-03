export const css = `
.mmc-project-strip { display:flex; align-items:center; gap:10px; min-width:0; flex:none; }
.mmc-root.hosting > .mmc-project-strip { padding:8px 12px 0; }
.mmc-project-workspace-kind { flex:none; font-size:calc(11px * var(--mmc-type)); font-weight:600;
  letter-spacing:.08em; text-transform:uppercase; color:var(--mmc-off); }
.mmc-project-current-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  font-size:calc(14px * var(--mmc-type)); color:var(--mmc-strong); }
.mmc-project-strip button { flex:none; max-width:44%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-project-strip:has(> .mmc-project-recovery-actions) { flex-wrap:wrap; }
.mmc-project-recovery-actions { display:flex; align-items:center; flex-wrap:wrap; gap:6px; flex:1 0 100%; min-width:0; }
.mmc-project-recovery-actions > button { max-width:100%; }
.mmc-project-recovery-actions .mmc-project-note { overflow-wrap:anywhere; }
.mmc-project-save { max-width:42%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  font-size:calc(11px * var(--mmc-type)); margin-inline-start:auto; color:var(--mmc-dim); }
.mmc-project-rail.mmc-rail { justify-content:flex-start; gap:10px; }
.mmc-project-rail > .mmc-project-tools { margin-inline-start:auto; justify-content:flex-end; max-width:100%; }
.mmc-project-local,.mmc-project-conflict { color:#e5b26a; }
.mmc-project-failed,.mmc-project-note { color:var(--mmc-error,#df817a); }
.mmc-overlay:has(> .mmc-project-dialog) { padding:12px; box-sizing:border-box; }
.mmc-project-dialog { width:min(720px,100%); height:auto; max-height:100%; box-sizing:border-box; padding:0; }
.mmc-project-dialog .mmc-modal-head { justify-content:space-between; gap:8px; padding:12px 18px; }
.mmc-project-dialog-content { display:flex; flex-direction:column; padding:16px; gap:12px; min-width:0; }
.mmc-project-dialog-content > button { align-self:flex-start; }
.mmc-project-label { display:grid; gap:4px; }
.mmc-project-field { min-width:0; width:100%; box-sizing:border-box; padding:8px 10px; color:var(--mmc-text); background:var(--mmc-surface-2); border:1px solid var(--mmc-line); border-radius:7px; }
.mmc-project-actions { display:flex; flex-wrap:wrap; gap:6px; }
.mmc-project-list { display:grid; gap:6px; max-height:min(52vh,450px); overflow:auto; }
.mmc-project-row { display:flex; align-items:center; gap:7px; flex-wrap:wrap; padding:8px 10px; border:1px solid var(--mmc-line); border-radius:8px; }
.mmc-project-details { display:grid; gap:2px; min-width:0; flex:1 1 180px; overflow-wrap:anywhere; }
.mmc-project-details small { color:var(--mmc-dim); }
.mmc-project-note:empty { display:none; }
.mmc-project-note[data-loading],.mmc-project-recovery-hint { color:var(--mmc-dim); }
.mmc-project-recovery-hint { margin:0; line-height:1.5; }
.mmc-project-version-hint { padding:10px 12px; border-radius:8px;
  background:color-mix(in srgb,var(--mmc-accent) 7%,var(--mmc-surface-2));
  border:1px solid color-mix(in srgb,var(--mmc-accent) 22%,var(--mmc-line)); color:var(--mmc-text); }
.mmc-project-landing { min-width:0; min-height:0; width:100%; height:100%; box-sizing:border-box;
  display:flex; flex-direction:column; gap:12px; padding:clamp(10px,2vw,20px); color:var(--mmc-text); overflow:auto; }
.mmc-widget-host:has(> .mmc-project-home > .mmc-project-landing),
.mmc-widget-host > .mmc-project-home:has(> .mmc-project-landing) { min-height:min-content; }
.mmc-widget-host > .mmc-project-home > .mmc-project-landing {
  flex:none; height:auto; overflow:visible;
}
.mmc-project-home-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;
  padding-block-end:10px; border-bottom:1px solid var(--mmc-line); }
.mmc-project-home-head strong { font-size:clamp(16px,1.2vw,20px); line-height:1.3; }
.mmc-project-browser { width:min(1220px,calc(100vw - 24px)); max-height:calc(100dvh - 24px); display:flex; flex-direction:column; }
.mmc-project-browser .mmc-project-dialog-content { min-height:0; overflow:auto; }
.mmc-project-landing,.mmc-project-browser .mmc-project-dialog-content { scrollbar-gutter:stable; overscroll-behavior:contain; }
.mmc-project-browser-content { display:grid; align-content:start; gap:16px; min-width:0; }
.mmc-project-gallery-toolbar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; }
.mmc-project-gallery-actions { display:flex; gap:clamp(8px,1.2vw,14px); flex-wrap:wrap; min-width:0; }
.mmc-project-gallery-toolbar .mmc-project-gallery-tool,
.mmc-fs .mmc-project-gallery-toolbar .mmc-project-gallery-tool { flex:0 0 auto; width:auto; min-width:68px; max-width:100%; gap:6px; font-size:12px; }
.mmc-project-gallery-tool .mmc-tool-icon { box-sizing:border-box; width:48px; height:48px;
  border-radius:13px; border:1px solid var(--mmc-line-2); background:var(--mmc-surface-2); }
.mmc-project-gallery-tool.is-primary { color:var(--mmc-accent); }
.mmc-project-gallery-tool.is-primary .mmc-tool-icon { border-color:color-mix(in srgb,var(--mmc-accent) 55%,transparent);
  background:color-mix(in srgb,var(--mmc-accent) 9%,var(--mmc-surface-2)); }
.mmc-project-view-slot { margin-inline-start:auto; min-width:0; max-width:100%; }
.mmc-project-view-slot .mmc-project-gallery-views { max-width:100%; flex-wrap:wrap; justify-content:flex-end; }
.mmc-project-view-slot .mmc-picker-view-opt { padding-inline:7px; white-space:nowrap; }
.mmc-project-grid { display:grid; align-items:stretch; grid-auto-rows:auto; gap:12px;
  grid-template-columns:repeat(auto-fill,minmax(min(100%,246px),1fr)); }
.mmc-project-grid[data-view="small"] { grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr)); }
.mmc-project-grid[data-view="details"] { grid-template-columns:minmax(0,1fr); gap:7px; }
.mmc-project-tile { display:flex; flex-direction:column; gap:4px; min-width:0; border-radius:12px;
  border:1px solid var(--mmc-line); background:var(--mmc-surface-2); }
.mmc-project-tile:has(> .mmc-project-card:is(:hover,[aria-current="true"])) { border-color:var(--mmc-accent); }
.mmc-project-tile > .mmc-pill { align-self:flex-start; margin:0 8px 6px; }
.mmc-project-card { display:grid; grid-template-columns:minmax(0,1fr); align-content:start; text-align:start; min-width:0;
  width:100%; flex:1; padding:0; border:0; border-radius:11px; overflow:hidden;
  background:transparent; color:var(--mmc-text); font:inherit; cursor:pointer; }
.mmc-project-card:disabled { cursor:default; }
.mmc-project-card:focus-visible,.mmc-project-card-tool:focus-visible { outline:2px solid var(--mmc-accent); outline-offset:-2px; }
.mmc-project-card-caption { display:grid; gap:2px; align-content:center; min-width:0; padding:9px 10px 3px; }
.mmc-project-card strong,.mmc-project-card small { display:block; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-project-card strong { font-size:calc(13px * var(--mmc-type)); line-height:1.5; color:var(--mmc-strong); }
.mmc-project-card small { font-size:calc(11px * var(--mmc-type)); line-height:1.5; color:var(--mmc-dim); direction:ltr; }
.mmc-project-line > span { display:inline-block; width:max-content; }
.mmc-project-line-overflow { text-overflow:clip; }
.mmc-project-line-overflow > span { animation:mmc-project-line-scroll var(--mmc-project-loop) linear infinite; }
@keyframes mmc-project-line-scroll {
  0%,10%,100% { transform:translateX(0); }
  50%,60% { transform:translateX(var(--mmc-project-travel)); }
}
@media (prefers-reduced-motion:reduce) {
  .mmc-project-line-overflow { text-overflow:ellipsis; }
  .mmc-project-line-overflow > span { display:inline; animation:none; }
}
.mmc-project-art { border-bottom:1px solid var(--mmc-line); background:var(--mmc-surface); color:var(--mmc-dim); }
.mmc-project-art > svg,.mmc-project-card-tool > svg { fill:none; stroke:currentColor; stroke-width:1.6;
  stroke-linecap:round; stroke-linejoin:round; }
.mmc-project-art .mmc-folder-preview-frame { height:75%; }
.mmc-project-card-tools { display:flex; align-items:center; flex-wrap:wrap; gap:4px; padding:0 8px 8px; }
.mmc-project-card-tool { display:grid; place-items:center; box-sizing:border-box; width:29px; height:29px; padding:0;
  border:1px solid var(--mmc-line); border-radius:7px; background:var(--mmc-surface); color:var(--mmc-dim); cursor:pointer; }
.mmc-project-card-tool:is(:hover,:focus-visible):not(:disabled) { background:var(--mmc-surface-3); color:var(--mmc-strong); }
.mmc-project-card-tool[aria-pressed="true"] { color:var(--mmc-accent); }
.mmc-project-card-tool[data-project-action="remove"] { margin-inline-start:auto; }
.mmc-project-card-tool[data-project-action="remove"]:hover:not(:disabled) { color:var(--mmc-warn); }
.mmc-project-card-tool:disabled { opacity:.5; cursor:default; }
.mmc-project-grid[data-view="small"] .mmc-project-card-tools { gap:3px; padding-inline:5px; }
.mmc-project-grid[data-view="small"] .mmc-project-card-tool { width:25px; height:25px; }
.mmc-project-workflow-card .mmc-project-card-caption { padding-block-end:10px; }
.mmc-project-grid[data-view="details"] .mmc-project-tile { display:grid; align-items:center; grid-template-columns:minmax(0,1fr) auto; }
.mmc-project-grid[data-view="details"] .mmc-project-card { grid-template-columns:clamp(54px,10vw,96px) minmax(0,1fr); align-items:center; }
.mmc-project-grid[data-view="details"] .mmc-project-art { border-bottom:0; border-inline-end:1px solid var(--mmc-line); }
.mmc-project-grid[data-view="details"] .mmc-project-art > svg { width:24px; height:24px; }
.mmc-project-grid[data-view="details"] .mmc-project-card-caption { padding:5px 9px; }
.mmc-project-grid[data-view="details"] .mmc-project-card-tools { padding:5px 7px 5px 0; }
.mmc-project-grid[data-view="details"] .mmc-project-tile > .mmc-pill { grid-column:1/-1; }
@media (max-width:440px) {
  .mmc-project-grid[data-view="details"] .mmc-project-tile { grid-template-columns:minmax(0,1fr); }
  .mmc-project-grid[data-view="details"] .mmc-project-card-tools { padding:0 7px 6px; }
}
.mmc-project-empty { color:var(--mmc-dim); font-size:13px; grid-column:1/-1; }
.mmc-project-actions .mmc-project-primary,.mmc-project-dialog-content > .mmc-project-primary {
  border-color:var(--mmc-accent); color:var(--mmc-accent); }
.mmc-project-location { display:flex; flex-wrap:wrap; align-items:end; gap:8px; }
.mmc-project-location > label { flex:1 1 210px; min-width:0; }
.mmc-project-default-path { min-width:0; margin-block-start:-5px; color:var(--mmc-dim);
  font-size:calc(11px * var(--mmc-type)); line-height:1.45; overflow-wrap:anywhere; }
.mmc-project-compact-dialog { width:min(470px,100%); }
.mmc-project-subtitle { overflow-wrap:anywhere; }
.mmc-project-dialog .mmc-project-browse-folder { display:inline-flex; align-items:center; gap:6px; min-height:34px; }
.mmc-project-dialog-content > .mmc-project-primary { align-self:flex-end; }

.mmc-overlay.mmc-card-import-overlay { box-sizing:border-box; padding:clamp(6px,2vmin,20px); }
.mmc-project-dialog.mmc-card-import {
  display:flex; flex-direction:column; width:min(1320px,100%); height:min(900px,100%);
  font-size:calc(12px * var(--mmc-type)); line-height:1.4;
}
.mmc-card-import > .mmc-modal-head { flex:none; }
.mmc-card-import > .mmc-modal-head strong { min-width:0; font-size:calc(15px * var(--mmc-type)); overflow-wrap:anywhere; }
.mmc-card-import .mmc-project-dialog-content { flex:1; min-height:0; gap:10px; }
.mmc-card-import .mmc-project-dialog-content > :not(.mmc-card-import-scroll) { flex:none; }
.mmc-card-import-nav { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; min-width:0; }
.mmc-card-import-crumb { min-width:0; overflow-wrap:anywhere; font-size:calc(13px * var(--mmc-type)); }
.mmc-card-import-scroll { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-gutter:stable; padding:2px; }
.mmc-card-import-scroll::-webkit-scrollbar { display:block; width:6px; }
.mmc-card-import-scroll::-webkit-scrollbar-thumb { border-radius:9px; background:var(--mmc-line-3); }
.mmc-card-import-nav > .mmc-project-view-slot[hidden] { display:none; }
.mmc-card-import-projects .mmc-project-card-caption { padding-block:10px; }
.mmc-card-import-projects[data-view="details"] .mmc-project-card-caption { padding-block:6px; }
.mmc-card-import-projects:not([data-view="details"]) .mmc-card-import-project-path { display:none; }
.mmc-card-import-cards { display:grid; align-content:start; gap:10px;
  grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr)); }
.mmc-card-import-tile { gap:0; overflow:hidden; }
.mmc-card-import-tile:has(.mmc-card-import-caption input:checked) { border-color:var(--mmc-accent);
  background:color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-surface-2)); }
.mmc-card-import-tile:has(.mmc-card-import-caption input:focus-visible),
.mmc-card-import-options label:has(input:focus-visible) { outline:2px solid var(--mmc-accent); outline-offset:-2px; }
.mmc-card-import-caption { display:flex; align-items:flex-start; gap:9px; padding:10px; min-height:44px; box-sizing:border-box; cursor:pointer; }
.mmc-card-import-caption > input,.mmc-card-import-options input { flex:none; accent-color:var(--mmc-accent); margin:2px 0 0; }
.mmc-card-import-caption > span { display:grid; gap:3px; min-width:0; }
.mmc-card-import-caption strong { font-size:calc(12px * var(--mmc-type)); }
.mmc-card-import-caption small { font-size:calc(10.5px * var(--mmc-type)); color:var(--mmc-dim); }
.mmc-card-import-caption :is(strong,small) { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mmc-card-import-media { min-width:0; background:var(--mmc-surface); border-bottom:1px solid var(--mmc-line); }
.mmc-card-import-still-box { position:relative; }
.mmc-card-import-media .mmc-card-preview { margin:0; padding:0; border:0; }
.mmc-card-import-media :is(.mmc-card-preview-stage,.mmc-card-import-still-box) { aspect-ratio:16 / 9 !important; border-radius:0; }
.mmc-card-import-media .mmc-card-preview-controls { padding:0 6px 4px; margin-top:0; }
.mmc-card-import-media .mmc-card-preview-shared { padding:3px 6px; margin:0; }
.mmc-card-import-still-box,.mmc-card-import-empty { display:grid; place-items:center; color:var(--mmc-dim); }
.mmc-card-import-empty { min-height:0; aspect-ratio:16 / 9; display:flex; flex-direction:column; justify-content:center; gap:6px;
  padding:8px; text-align:center; font-size:calc(10.5px * var(--mmc-type)); }
.mmc-card-import-media :is(.mmc-card-preview-poster,.mmc-card-import-still) {
  position:absolute; inset:0; width:100%; height:100%; object-fit:contain; pointer-events:none;
}
.mmc-card-import-media :is(.mmc-card-preview-poster,.mmc-card-import-still)[hidden],
.mmc-card-import [hidden] { display:none; }
.mmc-card-import-load { position:absolute; inset:0; margin:auto; width:32px; height:32px; display:grid; place-items:center;
  border:1px solid var(--mmc-line); border-radius:50%; background:var(--mmc-surface-2); color:var(--mmc-text); cursor:pointer; }
.mmc-card-import-footer { display:grid; align-items:center; grid-template-columns:minmax(0,1fr) auto; gap:12px;
  padding-top:10px; border-top:1px solid var(--mmc-line); }
.mmc-card-import-footer > button { grid-column:2; justify-self:end; }
.mmc-card-import-footer > button:not(:disabled) { border-color:var(--mmc-accent); color:var(--mmc-accent); }
.mmc-card-import-options { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; max-width:660px; }
.mmc-card-import-options .mmc-project-row { display:grid; grid-template-columns:auto minmax(0,1fr); gap:8px;
  align-items:center; padding:8px 10px; cursor:pointer; }
.mmc-card-import-options .mmc-project-row:has(input:checked) { border-color:var(--mmc-accent); }
.mmc-card-import-options .mmc-project-row > span { display:grid; gap:2px; min-width:0; overflow-wrap:anywhere; }
.mmc-card-import-options strong { color:var(--mmc-strong); font-size:calc(12px * var(--mmc-type)); }
.mmc-card-import-options small,.mmc-card-import-hint { color:var(--mmc-dim); font-size:calc(11px * var(--mmc-type)); }
.mmc-card-import-hint { margin:0 0 10px; overflow-wrap:anywhere; }
.mmc-card-import-hint summary { width:fit-content; max-width:100%; cursor:pointer; color:var(--mmc-text); }
.mmc-card-import-hint p { margin:3px 0; }
@media(max-width:600px) {
  .mmc-card-import-footer { grid-template-columns:minmax(0,1fr); gap:6px; }
  .mmc-card-import-footer > button { grid-column:1; }
}
@media(max-height:490px), (max-width:400px) {
  .mmc-card-import > .mmc-modal-head { padding:6px 10px; }
  .mmc-card-import .mmc-project-dialog-content { gap:5px; padding:8px; }
  .mmc-card-import-options { gap:5px; }
  .mmc-card-import-options .mmc-project-row { padding:4px 6px; gap:5px; }
  .mmc-card-import-footer { padding-top:5px; }
  .mmc-card-import :is(.mmc-modal-head,.mmc-card-import-nav,.mmc-card-import-footer) > .mmc-pill { min-height:0; padding:5px 10px; }
}
`;
