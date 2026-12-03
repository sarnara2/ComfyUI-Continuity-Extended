export const css = `
.mmc-overlay.mmc-camera-overlay { padding:18px; box-sizing:border-box; overflow:auto; align-items:flex-start; }
.mmc-overlay > .mmc-camera-dialog {
  width:min(calc(1640px * var(--mmc-type)),100%); height:auto; max-height:none; overflow:visible; margin:auto;
  display:flex; flex-direction:column; background:var(--mmc-float); color:var(--mmc-text);
  border:1px solid var(--mmc-line); border-radius:20px; box-shadow:0 30px 100px var(--mmc-shadow);
  box-sizing:border-box; font:calc(12px * var(--mmc-type))/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;
}
.mmc-camera-dialog *, .mmc-camera-dialog *::before, .mmc-camera-dialog *::after {box-sizing:border-box}
.mmc-camera-head {display:flex;gap:18px;padding:16px 22px;border-bottom:1px solid var(--mmc-line)}
.mmc-camera-head > div {flex:1;min-width:0}
.mmc-camera-head strong {font-size:calc(16px * var(--mmc-type))}
.mmc-camera-head p {margin:4px 0 0}
.mmc-camera-dialog .mmc-close {align-self:flex-start;flex:0 0 auto}
.mmc-camera-dialog .mmc-pill {height:auto;min-height:28px;padding:5px 11px;border-radius:999px;font-size:calc(11px * var(--mmc-type));line-height:1.35;white-space:normal}
.mmc-camera-dialog .mmc-pill[aria-pressed="true"],.mmc-camera-dialog .mmc-pill.active {
  border-color:var(--mmc-accent);color:var(--mmc-accent);background:color-mix(in srgb,var(--mmc-accent) 12%,var(--mmc-surface));
}
.mmc-camera-content {display:grid;grid-template-columns:minmax(330px,.92fr) minmax(0,1.3fr);gap:25px;padding:20px 22px;min-width:0;align-items:start}
.mmc-camera-catalog {display:flex;flex-direction:column;gap:13px;min-width:0;padding-right:23px;border-right:1px solid var(--mmc-line)}
.mmc-camera-groups,.mmc-camera-choices,.mmc-camera-field-footer {display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.mmc-camera-groups .mmc-pill {padding:5px 9px;font-size:calc(10.5px * var(--mmc-type))}
.mmc-camera-recipe-list {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.mmc-camera-recipe {display:flex;flex-direction:column;align-items:stretch;text-align:left;gap:6px;padding:7px;
  border:1px solid var(--mmc-line);border-radius:13px;color:var(--mmc-text);background:var(--mmc-surface);cursor:pointer;min-width:0;overflow:hidden;font:inherit}
.mmc-camera-recipe > strong {font-size:calc(11px * var(--mmc-type));padding:0 3px}
.mmc-camera-recipe-caption {font-size:calc(10px * var(--mmc-type));color:var(--mmc-dim);line-height:1.4;padding:0 3px 2px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mmc-camera-recipe[aria-pressed="true"] {border-color:var(--mmc-accent);background:color-mix(in srgb,var(--mmc-accent) 10%,var(--mmc-surface))}
.mmc-camera-recipe:hover {border-color:var(--mmc-accent)}
.mmc-camera-thumb {position:relative;display:flex;align-items:center;justify-content:center;min-width:0;height:calc(118px * var(--mmc-type));
  border-radius:8px;background:var(--mmc-ground);color:var(--mmc-dim);overflow:hidden}
.mmc-camera-thumb > img,.mmc-camera-thumb > video {position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
.mmc-camera-media-label {position:absolute;left:6px;bottom:5px;max-width:calc(100% - 12px);padding:2px 6px;border-radius:999px;
  background:#151515d9;color:#ededed;font-size:calc(9px * var(--mmc-type));line-height:1.35;pointer-events:none}
.mmc-camera-workspace {position:sticky;top:16px;display:flex;flex-direction:column;gap:15px;min-width:0}
.mmc-camera-selected {display:flex;flex-direction:column;gap:5px}
.mmc-camera-selected-head {display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}
.mmc-camera-selected-head > strong {font-size:calc(17px * var(--mmc-type));color:var(--mmc-accent)}
.mmc-camera-evidence {font-size:calc(10px * var(--mmc-type));color:var(--mmc-dim);border:1px solid var(--mmc-line);border-radius:999px;padding:4px 8px;overflow-wrap:anywhere;max-width:100%}
.mmc-camera-requirements {padding:9px 12px;border-left:2px solid color-mix(in srgb,var(--mmc-accent) 50%,var(--mmc-line));
  background:color-mix(in srgb,var(--mmc-accent) 5%,var(--mmc-surface));border-radius:0 9px 9px 0;display:flex;flex-direction:column;gap:4px}
.mmc-camera-requirements:empty {display:none}
.mmc-camera-form {display:flex;flex-direction:column;gap:13px;min-width:0}
.mmc-camera-fields,.mmc-camera-modifiers {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
.mmc-camera-fields:empty {display:none}
.mmc-camera-control {display:flex;flex-direction:column;gap:7px;min-width:0}
.mmc-camera-control > strong {font-size:calc(11px * var(--mmc-type))}
.mmc-camera-dialog input:not([type="checkbox"]) {min-width:0;width:100%;padding:9px 11px;border:1px solid var(--mmc-line);
  border-radius:11px;color:var(--mmc-text);background:var(--mmc-surface);font:inherit}
.mmc-camera-rich {min-height:42px;max-height:none !important;overflow:visible !important;white-space:pre-wrap;overflow-wrap:anywhere;
  padding:9px 11px;border-radius:11px;border:1px solid var(--mmc-line);background:var(--mmc-surface);line-height:1.6;font-size:calc(12px * var(--mmc-type))}
.mmc-camera-field-footer {justify-content:space-between}
.mmc-camera-preview-panel {display:flex;flex-direction:column;gap:9px;padding-top:14px;border-top:1px solid var(--mmc-line);min-width:0}
.mmc-camera-preview-head {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.mmc-camera-preview {min-height:120px}
.mmc-camera-note {color:var(--mmc-dim);font-size:calc(11px * var(--mmc-type));line-height:1.55;margin:0;overflow-wrap:anywhere}
.mmc-camera-advice {display:flex;flex-direction:column;gap:9px;min-width:0;padding:12px 0}
.mmc-camera-source-notes {border:1px solid var(--mmc-line);border-radius:11px;padding:0 12px}
.mmc-camera-source-notes > summary {cursor:pointer;padding:10px 0;font-weight:600;color:var(--mmc-dim)}
.mmc-camera-source-notes > a {display:inline-block;margin:0 0 12px}
.mmc-camera-source {color:var(--mmc-dim);text-decoration:none}
.mmc-camera-source:hover {color:var(--mmc-accent);text-decoration:underline}
.mmc-camera-dialog button:focus-visible,.mmc-camera-dialog input:focus-visible,.mmc-camera-rich:focus-visible,.mmc-camera-dialog a:focus-visible {
  outline:2px solid var(--mmc-accent);outline-offset:3px}
.mmc-camera-ack {display:flex;align-items:flex-start;gap:9px;margin:0;line-height:1.5}
.mmc-camera-dialog [hidden] {display:none !important}
.mmc-camera-status {padding:0;color:var(--mmc-dim);line-height:1.5}
.mmc-camera-status:empty {display:none}
.mmc-camera-footer {position:sticky;bottom:0;z-index:2;display:flex;flex-wrap:wrap;gap:9px;align-items:center;padding:13px 22px;
  border-top:1px solid var(--mmc-line);background:var(--mmc-float);border-radius:0 0 20px 20px}
.mmc-camera-count {color:var(--mmc-dim);font-size:calc(10px * var(--mmc-type));margin-right:auto}
@media(max-width:1000px) {
  .mmc-camera-content {grid-template-columns:minmax(270px,.9fr) minmax(0,1.15fr);gap:16px;padding:16px}
  .mmc-camera-catalog {padding-right:15px}
  .mmc-camera-fields,.mmc-camera-modifiers {grid-template-columns:minmax(0,1fr)}
  .mmc-camera-thumb {height:calc(100px * var(--mmc-type))}
}
@media(max-width:760px) {
  .mmc-overlay.mmc-camera-overlay {padding:8px}
  .mmc-camera-content {grid-template-columns:minmax(0,1fr);gap:18px}
  .mmc-camera-catalog {border-right:0;padding-right:0;padding-bottom:16px;border-bottom:1px solid var(--mmc-line)}
  .mmc-camera-workspace {position:static}
  .mmc-camera-head,.mmc-camera-footer {padding-left:16px;padding-right:16px}
}
`;
