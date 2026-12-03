import { el } from "./dom.js";

export function installLocationCameraStyle() {
  if (document.getElementById("mmc-loc-camera-style")) return;
  document.head.append(el("style",{id:"mmc-loc-camera-style",text:`
.mmc-overlay:has(> .mmc-loc-camera) {box-sizing:border-box;padding:clamp(4px,1vmin,12px)}
.mmc-loc-camera {box-sizing:border-box;container-type:inline-size;display:flex;flex-direction:column;min-width:0;width:100%;
  padding:0;overflow:hidden;background:var(--mmc-float);color:var(--mmc-text);border:1px solid var(--mmc-line-2);border-radius:15px;
  font:inherit;font-size:calc(13px * var(--mmc-type,1))}
.mmc-modal.mmc-loc-camera {width:100%;height:100%;max-width:none;max-height:100%;margin:0}
.mmc-loc-camera.embedded {flex:1 0 auto;border-radius:12px}
.mmc-loc-camera * {box-sizing:border-box}
.mmc-loc-camera [hidden] {display:none !important}
.mmc-loc-camera h2,.mmc-loc-camera h3,.mmc-loc-camera p {margin:0;font:inherit}
.mmc-loc-camera h2 {font-size:1.25em;font-weight:700}
.mmc-loc-camera h3 {font-weight:650}
.mmc-loc-camera-head,.mmc-loc-camera-foot {display:flex;align-items:center;justify-content:space-between;padding:12px 17px;gap:8px;flex:none}
.mmc-loc-camera-head {border-bottom:1px solid var(--mmc-line)}
.mmc-loc-camera-foot {border-top:1px solid var(--mmc-line)}
.mmc-loc-camera-foot>.mmc-location-btn,.mmc-loc-camera-foot>.mmc-loc-camera-group {flex:none}
.mmc-loc-camera-direction {min-width:0;flex:1;display:grid;gap:2px;padding:1px 5px}
.mmc-loc-camera-direction span {font-size:.8em;color:var(--mmc-dim)}
.mmc-loc-camera-direction textarea {display:block;width:100%;min-width:0;field-sizing:content;min-height:2.2em;max-height:6.7em;
  resize:none;padding:4px 7px;border:1px solid var(--mmc-line-2);border-radius:6px;background:var(--mmc-bg);color:var(--mmc-text);
  font:inherit;font-size:.92em;line-height:1.4;cursor:text;user-select:text;overflow-wrap:anywhere}
@container (max-width:760px) {
  .mmc-loc-camera-foot {flex-wrap:wrap}
  .mmc-loc-camera-direction {order:-1;flex:1 1 100%;padding:0}
}
.mmc-loc-camera-group,.mmc-loc-camera-tabs {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mmc-loc-camera-tabs {width:max-content;max-width:100%;gap:2px;flex-wrap:nowrap;padding:2px;border-radius:999px;
  border:1px solid var(--mmc-edge);background:var(--mmc-bg)}
.mmc-loc-camera-main {display:flex;flex-direction:column;gap:13px;padding:14px 17px;min-height:0}
.mmc-loc-camera.mmc-modal .mmc-loc-camera-main {flex:1;overflow:auto;overscroll-behavior:contain}
.mmc-loc-camera.embedded .mmc-loc-camera-main,.mmc-loc-camera.embedded .mmc-loc-camera-grid {flex:1 0 auto}
.mmc-loc-camera-toolbar {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.mmc-loc-camera-toolbar select {min-width:0;font:inherit;font-size:.92em;color:var(--mmc-text);border:1px solid var(--mmc-edge);
  border-radius:8px;padding:5px 8px;background:var(--mmc-surface);cursor:pointer}
.mmc-loc-camera-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto 1fr auto;gap:6px 14px}
.mmc-loc-camera-grid>section {display:grid;grid-row:span 3;grid-template-rows:subgrid;min-width:0}
.mmc-modal.mmc-loc-camera .mmc-loc-camera-grid {flex:1;min-height:min(270px,47dvh)}
.mmc-loc-camera-subhead {min-height:30px;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.mmc-loc-camera-stage {min-height:105px;position:relative;overflow:hidden;
  border:1px solid var(--mmc-line-2);border-radius:10px;background:#161b20}
.mmc-loc-camera.embedded .mmc-loc-camera-stage {contain:size;min-height:105px}
.mmc-loc-camera-stage.rig {background:radial-gradient(ellipse at 50% 57%,#272a2b,#17191b 75%)}
.mmc-loc-camera-stage.rig canvas {width:100%;height:100%;display:block;touch-action:none;cursor:grab}
.mmc-loc-camera-stage.rig canvas:active {cursor:grabbing}
.mmc-loc-camera-stage.output {display:flex;align-items:center;justify-content:center;background:#131517;touch-action:none;cursor:grab}
.mmc-loc-camera-stage.output:active {cursor:grabbing}
.mmc-location-gesture-rail {position:absolute;left:6px;bottom:6px;display:flex;align-items:center;gap:2px;
  padding:2px;border:1px solid #ffffff38;border-radius:999px;background:#18191be6;color:#ebebeb;touch-action:none}
.mmc-location-gesture-rail[hidden],.mmc-location-gesture-rail button[hidden],
.mmc-location-source-frame:not([data-direct-camera])>.mmc-location-gesture-rail {display:none}
.mmc-location-gesture-rail button {box-sizing:border-box;display:grid;place-items:center;margin:0;padding:0;
  width:27px;height:27px;min-width:0;min-height:0;border:1px solid transparent;border-radius:50%;
  color:inherit;background:none;cursor:grab;touch-action:none;user-select:none}
.mmc-location-gesture-rail button[aria-pressed=true] {color:var(--mmc-accent,#f4af43);background:#554127}
.mmc-location-gesture-rail svg {fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.mmc-location-gesture-rail button:hover {background:#ffffff20}
.mmc-location-gesture-rail button:focus-visible {outline:2px solid var(--mmc-accent,#f4af43)}
.mmc-location-gesture-rail button:active {cursor:grabbing}
.mmc-loc-camera-stage.output canvas {display:block;max-width:100%;max-height:100%;width:auto;height:auto;
  background:repeating-linear-gradient(135deg,#353a3d 0 1px,#292e30 1px 7px)}
.mmc-loc-camera-target {display:grid;place-items:center;width:100%;height:100%;background:#141619;cursor:crosshair;touch-action:none;user-select:none}
.mmc-loc-camera-target img {max-width:100%;max-height:100%;min-width:0;min-height:0;object-fit:contain;user-select:none;pointer-events:none}
.mmc-loc-camera-target i {position:absolute;display:block;pointer-events:none;width:16px;height:16px;border-radius:50%;border:2px solid #ffb74a;
  transform:translate(-50%,-50%);box-shadow:0 0 0 1px #242424,inset 0 0 0 1px #242424}
.mmc-loc-camera-target i::after {content:"";width:3px;height:3px;background:#feb23d;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);border-radius:50%}
.mmc-loc-camera .hint,.mmc-loc-camera .mmc-loc-camera-note {font-size:.9em;color:var(--mmc-dim);line-height:1.45}
.mmc-loc-camera .mmc-loc-camera-note {color:var(--mmc-warn,#efbe79)}
.mmc-loc-camera-main>.mmc-location-btn {align-self:start}
.mmc-loc-camera-settings {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.mmc-loc-camera-settings label {display:grid;grid-template-columns:1fr auto;align-items:center;gap:5px;
  padding:9px 11px;background:var(--mmc-surface);border:1px solid var(--mmc-line);border-radius:9px}
.mmc-loc-camera-settings output {color:var(--mmc-accent);font-variant-numeric:tabular-nums}
.mmc-loc-camera-settings input {grid-column:1/-1;width:100%;margin:2px 0 0;accent-color:var(--mmc-accent)}
.mmc-loc-camera button {font:inherit;cursor:pointer}
.mmc-loc-camera button:disabled {opacity:.48;cursor:default}
.mmc-loc-camera .mmc-location-btn {font-size:.92em;padding:5px 10px}
.mmc-loc-camera-tabs .mmc-location-btn {border-color:transparent;background:transparent;color:var(--mmc-dim)}
.mmc-loc-camera .mmc-loc-camera-tabs button[aria-pressed=true] {background:var(--mmc-wash-2);border-color:transparent;color:var(--mmc-accent)}
.mmc-loc-camera button[aria-pressed=true] {color:var(--mmc-accent);border-color:color-mix(in srgb,var(--mmc-accent) 60%,transparent)}
.mmc-loc-camera :focus-visible {outline:2px solid var(--mmc-accent);outline-offset:1px}
@container (max-width:610px) {
  .mmc-loc-camera .mmc-loc-camera-grid {flex:none;min-height:0;grid-template-columns:minmax(0,1fr);grid-template-rows:none;gap:9px}
  .mmc-loc-camera-grid>section {grid-row:auto;grid-template-rows:auto auto auto;gap:3px}
  .mmc-loc-camera .mmc-loc-camera-stage {height:clamp(115px,23dvh,250px)}
  .mmc-loc-camera.embedded .mmc-loc-camera-grid {grid-auto-rows:1fr}
  .mmc-loc-camera.embedded .mmc-loc-camera-grid>section {grid-template-rows:auto 1fr auto}
  .mmc-loc-camera.embedded .mmc-loc-camera-stage {height:auto}
  .mmc-loc-camera-main {padding:8px 11px;gap:8px}
  .mmc-loc-camera-subhead {min-height:25px}
  .mmc-loc-camera-settings {gap:5px}
  .mmc-loc-camera-settings label {padding:5px;gap:2px;font-size:.91em}
  .mmc-loc-camera-foot,.mmc-loc-camera-head {padding:8px 11px}
}
@container (max-width:400px) {
  .mmc-loc-camera-settings label {grid-template-columns:1fr}
  .mmc-loc-camera-settings output {grid-row:2}
}
`}));
}
