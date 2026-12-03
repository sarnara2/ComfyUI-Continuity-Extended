export const libraryCss = `
.mmc-overlay.mmc-library-overlay { box-sizing:border-box; padding:clamp(6px,2vw,22px); }
.mmc-library-overlay:has(> .mmc-library) { padding:clamp(6px,1vmin,12px); }
.mmc-modal.mmc-library { display:flex; flex-direction:column; width:min(1770px,100%); height:min(1230px,100%); max-height:100%;
  padding:0; box-sizing:border-box; color:var(--mmc-text); font-size:calc(13px * var(--mmc-type,1)); line-height:1.45; }
.mmc-library *, .mmc-library-form * { box-sizing:border-box; }
.mmc-library-head,.mmc-library-form header,.mmc-library-form footer,.mmc-library-bar,.mmc-library-actions,.mmc-library-row,.mmc-library-confirm {
  display:flex; align-items:center; flex-wrap:wrap; gap:6px; min-width:0; }
.mmc-library-head,.mmc-library-form header { flex:none; justify-content:space-between; padding:12px 16px; border-bottom:1px solid var(--mmc-line); }
.mmc-library-head strong,.mmc-library-form header strong { font-size:calc(16px * var(--mmc-type,1)); color:var(--mmc-strong); }
.mmc-library-head-tools { display:flex; flex-wrap:wrap; align-items:center; justify-content:flex-end; gap:7px; min-width:0; max-width:100%; margin-inline-start:auto; }
.mmc-library-head-tools .mmc-picker-view-modes { flex:0 1 auto; flex-wrap:wrap; overflow:visible; max-width:100%; }
.mmc-library-tabs { display:flex; align-items:center; gap:4px; flex-wrap:wrap; }
.mmc-library-tabs [role=tab][aria-selected=true] { color:var(--mmc-accent); background:color-mix(in srgb,var(--mmc-accent) 10%,transparent); border-color:currentColor; }
.mmc-library-tab-panel,.mmc-library-swap-host { display:flex; flex:1; flex-direction:column; min-width:0; min-height:0; }
.mmc-library [data-library-panel][hidden],.mmc-library-head-tools [hidden] { display:none; }
.mmc-library-body { flex:1; min-height:0; display:grid; grid-template-columns:minmax(185px,29%) minmax(0,1fr); }
.mmc-library-pane { display:flex; flex-direction:column; min-width:0; min-height:0; padding:12px; gap:9px; }
.mmc-library-pane + .mmc-library-pane { border-inline-start:1px solid var(--mmc-line); }
.mmc-library-bar { flex:none; }
.mmc-library-bar > strong { flex:1 1 64px; color:var(--mmc-strong); overflow-wrap:anywhere; }
.mmc-library-list { display:flex; flex-direction:column; gap:6px; flex:1; overflow:auto; scrollbar-gutter:stable; overscroll-behavior:contain;
  min-height:0; min-width:0; padding:2px; }
.mmc-library-row,.mmc-library-entry { flex:none; border:1px solid var(--mmc-line); border-radius:8px; background:var(--mmc-surface-2); }
.mmc-library-row { padding:5px; gap:3px; }
.mmc-library-row[data-selected] { border-color:var(--mmc-accent); }
.mmc-library .mmc-library-select { display:flex; align-items:center; gap:7px; flex:1 1 45px; min-width:0; padding:5px;
  border:0; color:var(--mmc-text); border-radius:5px; background:transparent; font:inherit; text-align:start; cursor:pointer; }
.mmc-library-select svg { flex:none; }
.mmc-library-select span { overflow-wrap:anywhere; min-width:0; }
.mmc-library .mmc-library-icon { min-width:29px; width:29px; height:29px; padding:3px; display:inline-grid; place-items:center; }
.mmc-library .mmc-library-icon[data-down] svg { transform:rotate(180deg); }
.mmc-library [aria-pressed="true"] { color:var(--mmc-accent); border-color:var(--mmc-accent); }
.mmc-library .mmc-library-icon[aria-pressed="true"] svg { fill:currentColor; }
.mmc-library button:focus-visible,.mmc-library-form :is(input,textarea,button):focus-visible { outline:2px solid var(--mmc-accent); outline-offset:-2px; }
.mmc-library-entry { overflow:hidden; }
.mmc-library-entry > .mmc-library-row { border:0; border-radius:0; background:transparent; }
.mmc-library-entry[open] { border-color:var(--mmc-line-3,var(--mmc-line)); }
.mmc-library-select[aria-expanded="false"] .mmc-library-name > svg { transform:rotate(-90deg); }
.mmc-library-name { display:flex; align-items:center; gap:7px; width:100%; min-width:0; }
.mmc-library-name > span:last-child { min-width:0; }
.mmc-library-entries:is([data-view="small"],[data-view="large"]) {
  display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%, var(--library-tile-width, 185px)),1fr)); align-content:start;
}
.mmc-library-entries[data-view="large"] { --library-tile-width:300px; }
.mmc-library-entries > :is([open],.mmc-library-empty) { grid-column:1 / -1; }
.mmc-library-tile > .mmc-library-row { align-content:start; }
.mmc-library-tile .mmc-library-select { flex:1 0 100%; flex-direction:column; align-items:stretch; padding:2px 2px 4px; gap:5px; }
.mmc-library-cover { display:grid; place-items:center; width:100%; height:clamp(54px,11dvh,105px); overflow:hidden;
  border:1px solid var(--mmc-line); border-radius:5px; color:var(--mmc-dim); background:var(--mmc-surface); }
.mmc-library-entries[data-view="large"] .mmc-library-cover { height:clamp(92px,20dvh,195px); }
.mmc-library-cover > .mmc-library-mini { width:100%; height:100%; border-radius:0; object-fit:contain; }
.mmc-library-summary { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;
  color:var(--mmc-dim); font-weight:400; font-size:.85em; white-space:normal; }
.mmc-library-entry-body { display:grid; grid-template-columns:minmax(0,1fr); gap:8px; padding:4px 10px 10px; }
.mmc-library-entry-body:has(> .mmc-library-media) { grid-template-columns:minmax(120px,30%) minmax(0,1fr); }
.mmc-library-entry-body > .mmc-library-actions { grid-column:1 / -1; }
.mmc-library-media { width:100%; max-height:210px; border-radius:6px; object-fit:contain; align-self:start; background:var(--mmc-surface); }
.mmc-library-mini { width:50px; height:34px; object-fit:cover; flex:none; border-radius:4px; background:var(--mmc-surface); }
.mmc-library-copy { min-width:0; }
.mmc-library-copy p { overflow-wrap:anywhere; white-space:pre-wrap; margin:0; }
.mmc-library-copy p + p { margin-top:9px; color:var(--mmc-dim); }
.mmc-library-empty,.mmc-library-source { color:var(--mmc-dim); margin:3px 0; overflow-wrap:anywhere; }
.mmc-library-source { display:block; font-weight:400; font-size:.85em; }
.mmc-library-status { display:flex; align-items:center; flex-wrap:wrap; gap:7px; padding:0 12px; color:var(--mmc-error,#e5938c); overflow-wrap:anywhere; }
.mmc-library-status:empty { display:none; }
.mmc-library-form { display:flex; flex-direction:column; box-sizing:border-box; width:min(660px,100%); height:auto; max-height:100%; padding:0; }
.mmc-library-fields { padding:12px 16px; display:grid; gap:9px; min-width:0; }
.mmc-library-prompt-field { display:grid; gap:3px; min-width:0; }
.mmc-library-prompt-field > .mmc-prompt { width:100%; min-width:0; }
.mmc-library-fields label { display:grid; gap:3px; color:var(--mmc-text); }
.mmc-library-fields label > :is(input,textarea) { width:100%; min-width:0; font:inherit; color:var(--mmc-text); background:var(--mmc-surface-2);
  border:1px solid var(--mmc-line); border-radius:5px; padding:6px 8px; }
.mmc-library-fields textarea { min-height:2.1em; height:clamp(2.7em,9dvh,6em); resize:vertical; }
.mmc-library-form footer { justify-content:flex-end; border-top:1px solid var(--mmc-line); padding:8px 16px; }
.mmc-library-form .mmc-library-media { width:auto; max-width:min(200px,100%); max-height:11dvh; }
.mmc-library-confirm { padding:10px 16px; overflow-wrap:anywhere; }
.mmc-library [hidden],.mmc-library-form [hidden] { display:none; }
@media(max-width:650px) {
 .mmc-library-head-tools { justify-content:flex-start; margin-inline-start:0; }
 .mmc-library-head-tools .mmc-picker-view-opt { height:calc(25px * var(--mmc-type)); padding-inline:6px; }
 .mmc-library-entries[data-view="small"] { --library-tile-width:145px; }
 .mmc-library-body { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(96px,30%) minmax(0,1fr); }
 .mmc-library-pane { padding:6px 9px; gap:4px; }
 .mmc-library-pane + .mmc-library-pane { border-inline-start:0; border-top:1px solid var(--mmc-line); }
 .mmc-library-entry-body:has(> .mmc-library-media) { grid-template-columns:minmax(0,1fr); }
 .mmc-library-mini { width:36px; height:27px; }
}
@media(max-height:470px) {
 .mmc-library-form .mmc-library-fields { grid-template-columns:repeat(2,minmax(0,1fr)); padding:5px 10px; gap:4px 7px; }
 .mmc-library-form :is(header,footer) { padding:4px 10px; }
 .mmc-library-head { padding:4px 10px; }
 .mmc-library-fields textarea { height:2.6em; }
}
@media(max-height:600px) and (max-width:520px) {
 .mmc-library-form :is(header,footer) { padding:5px 9px; }
 .mmc-library-form .mmc-library-fields { grid-template-columns:minmax(0,1fr); padding:6px 9px; gap:6px; }
 .mmc-library-fields label { grid-template-columns:minmax(0,4.2em) minmax(0,1fr); align-items:start; }
 .mmc-library-fields textarea { height:2.8em; }
 .mmc-library-form .mmc-pill { min-height:0; padding:5px 8px; line-height:1.25; }
 .mmc-library-form .mmc-library-actions { display:grid; grid-template-columns:minmax(0,1fr) auto; }
 .mmc-library-form .mmc-library-actions:has(.mmc-library-media) { grid-template-columns:auto minmax(0,1fr) auto; }
 .mmc-library-form .mmc-library-media { max-width:54px; max-height:44px; align-self:center; }
}
`;

