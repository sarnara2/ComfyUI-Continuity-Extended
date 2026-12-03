// Timeline, timeline node body, sampler pills.
// No backticks or ${} anywhere in the CSS: each chunk is one template literal.
export const css = `
/* Timeline uses the full app work area from every entry point, not a window. */
.mmc-overlay.mmc-tl-overlay { padding: 0; align-items: stretch; justify-content: stretch; }
.mmc-overlay.mmc-tl-overlay > .mmc-modal.mmc-tl-modal {
  width: 100%; height: 100%; max-width: none; max-height: none;
  border: 0; border-radius: 0; box-shadow: none; margin: 0;
}
.mmc-tl-card > [data-mmc-take-files]:empty { display: none; }
.mmc-tl-card .mmc-hunter-trigger {
  min-height: calc(26px * var(--mmc-type)); height: auto; padding-inline: calc(9px * var(--mmc-type));
  font-family: inherit; font-size: calc(11px * var(--mmc-type)); font-weight: 500; line-height: 1.3;
}
.mmc-tl-card-edit-tools > .mmc-tl-edit {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
}
.mmc-tl-navigation .mmc-tl-preview-button {
  color: var(--mmc-blue); border-color: color-mix(in srgb, var(--mmc-blue) 50%, var(--mmc-line-2));
}
.mmc-tl-navigation .mmc-tl-preview-button[aria-pressed="true"],
.mmc-tl-navigation .mmc-tl-preview-button:hover {
  background: color-mix(in srgb, var(--mmc-blue) 12%, var(--mmc-surface));
}
/* --- timeline ------------------------------------------------------------- */

/* The strip face's pre-stage toggle now wears a rail tile. Its active state
   stays readable without changing any of the other bodies' tool styling. */
.mmc-root > .mmc-rail .mmc-tool.mmc-prestage-toggle.on { color: var(--mmc-accent); }
.mmc-root > .mmc-rail .mmc-tool.mmc-prestage-toggle.on .mmc-tool-icon {
  border-color: var(--mmc-accent);
  background: color-mix(in srgb, var(--mmc-accent) 10%, var(--mmc-surface-2));
}

/* The continuation switch, on a segment's pill row. Lit when on, because a
   segment that inherits its first frame is not the default and should not
   look like it. */
.mmc-continue.on { border-color: var(--mmc-accent); color: var(--mmc-accent); }

/* Past the ~5-15 s the weights were trained on. The same warm orange the
   resolution slider uses above 768: a statement about distribution, not a
   refusal, so it marks rather than disables. */
.mmc-pill-group.off-distribution { border-color: color-mix(in srgb, var(--mmc-warn) 40%, transparent); }
.mmc-pill-group.off-distribution > span { color: var(--mmc-warn); }
.mmc-tl-dur.off-distribution { color: var(--mmc-warn); }

/* Almost the whole screen, like the shot window: the strip is the one thing in
   this pack that is genuinely wide — a ten-card piece is a metre of film — and
   every pixel not given to it is a card you have to scroll for. The overlay's
   40px inset is what keeps it a window rather than a page. */
.mmc-tl-modal { width: min(1800px, 100%); height: 100%; }
/* Keep the window controls visible when the settings take more room. */
.mmc-tl-modal .mmc-tl-header {
  --mmc-pill-h: max(32px, calc(34px * var(--mmc-type)));
  --mmc-tl-rail-inset: 3px;
  display: grid; grid-template-columns: max-content 1px minmax(104px, 1fr) minmax(0, max-content);
  align-items: start; gap: 4px clamp(8px, 1vw, 16px);
  padding: 6px clamp(12px, 1.4vw, 24px); flex: none; min-width: 0;
}
.mmc-tl-heading-group {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; min-width: 0;
  margin-top: var(--mmc-tl-rail-inset);
}
.mmc-tl-heading-group > .mmc-tl-heading {
  margin: 0; padding: 0; line-height: var(--mmc-pill-h);
  font-size: calc(14px * var(--mmc-type)); font-weight: 650;
  white-space: nowrap; cursor: default;
}
.mmc-tl-layout {
  box-sizing: border-box; min-width: 0; min-height: var(--mmc-pill-h);
  display: inline-flex; align-items: stretch; gap: 4px; padding: 3px; border: 1px solid var(--mmc-line);
  background: var(--mmc-surface); border-radius: var(--mmc-pill-r, 22px);
}
.mmc-tl-header .mmc-tl-layout > .mmc-pill {
  border: 0; box-shadow: none; padding-inline: 10px; white-space: nowrap;
  min-height: 0; height: auto; line-height: 1.25;
  background: transparent; color: var(--mmc-text);
}
.mmc-tl-header .mmc-tl-layout > .mmc-pill:hover {
  background: var(--mmc-surface-3); color: var(--mmc-strong);
}
.mmc-tl-header .mmc-tl-layout > .mmc-pill[aria-pressed="true"] {
  background: var(--mmc-accent); color: var(--mmc-on-accent);
}
.mmc-tl-header-divider {
  width: 1px; height: 24px;
  margin-top: calc(var(--mmc-tl-rail-inset) + (var(--mmc-pill-h) - 24px) / 2);
  background: linear-gradient(180deg, transparent,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 15%,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 85%, transparent);
  pointer-events: none;
}
.mmc-tl-header > .mmc-tl-bar {
  min-width: 0; gap: 7px; padding: var(--mmc-tl-rail-inset); flex-wrap: nowrap;
  overflow: auto hidden; overscroll-behavior-inline: contain; scrollbar-width: thin;
  scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-tl-header > .mmc-tl-bar::-webkit-scrollbar { display: block; height: 6px; }
.mmc-tl-header > .mmc-tl-bar::-webkit-scrollbar-thumb { background: var(--mmc-line-3); border-radius: 3px; }
.mmc-tl-header > .mmc-tl-bar > * { flex: 0 0 auto; }
.mmc-tl-header > .mmc-tl-bar > :is(button, .mmc-pill, .mmc-tl-render),
.mmc-tl-header-actions > .mmc-pill {
  box-sizing: border-box; min-height: var(--mmc-pill-h); height: var(--mmc-pill-h);
}
.mmc-tl-header > .mmc-tl-bar > .mmc-tl-render { align-items: stretch; }
.mmc-tl-header .mmc-tl-render > .mmc-tl-render-opt { display: grid; place-items: center; padding-block: 0; }
.mmc-tl-header :is(.mmc-tl-layout, .mmc-tl-bar, .mmc-tl-header-actions) button {
  font-size: calc(12px * var(--mmc-type));
}
.mmc-tl-header :is(.mmc-tl-bar, .mmc-tl-header-actions) .mmc-pill svg { flex: 0 0 auto; }
.mmc-overlay.mmc-tl-tools-overlay {
  padding: 12px; align-items: flex-start; justify-content: flex-start;
  overflow: auto; overscroll-behavior: contain;
}
.mmc-tl-tools-overlay > .mmc-tl-tools-dialog {
  box-sizing: border-box; width: min(590px, 100%); height: auto;
  margin: auto; border-radius: 16px; flex: 0 0 auto; overflow: visible;
}
.mmc-tl-tools-overlay > .mmc-tl-canvas-dialog { width: min(750px, 100%); }
.mmc-tl-tools-dialog > .mmc-modal-head { gap: 12px; padding: 10px 14px; }
.mmc-tl-tools-dialog > .mmc-modal-head > h2 {
  margin: 0; font-size: calc(15px * var(--mmc-type)); font-weight: 650;
}
.mmc-tl-tools-dialog .mmc-close { display: grid; place-items: center; padding: 0; flex: none; }
.mmc-tl-tools-content, .mmc-tl-canvas-grid { display: grid; gap: 10px; }
.mmc-tl-tools-content { padding: 12px; }
.mmc-tl-canvas-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
.mmc-tl-tool-section {
  min-width: 0; display: grid; gap: 9px; align-content: start; padding: 12px;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 12px;
}
.mmc-tl-tool-section > h3 {
  margin: 0; font-size: calc(13px * var(--mmc-type)); font-weight: 650; color: var(--mmc-strong);
}
.mmc-tl-tool-section > [hidden] { display: none; }
.mmc-tl-tool-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-start; min-width: 0; }
.mmc-tl-tools-dialog .mmc-translate-control { display: inline-flex; align-items: flex-start; flex-direction: column; min-width: 0; }
.mmc-tl-tools-dialog .mmc-translation-status { max-width: 100%; margin: 0; overflow-wrap: anywhere; }
.mmc-tl-tools-dialog .mmc-tl-canvas-resolution { width: auto; padding: 12px; }
.mmc-tl-canvas-resolution .mmc-slider-read { flex-wrap: wrap; column-gap: 8px; }
.mmc-tl-canvas-resolution .mmc-twopass { margin-top: 0; }
@media (max-width: 630px) {
  .mmc-tl-canvas-grid { grid-template-columns: minmax(0, 1fr); }
}
.mmc-tl-header-actions {
  display: flex; align-items: center; justify-self: end; gap: 6px; margin-top: var(--mmc-tl-rail-inset);
  min-width: 0; max-width: 100%;
}
.mmc-tl-header-actions > .mmc-pill {
  display: inline-flex; flex: none; min-width: var(--mmc-pill-h);
  align-items: center; gap: 6px; padding: 0 12px;
}
.mmc-tl-header-actions > .mmc-pill[hidden] { display: none; }
.mmc-tl-header-actions > .mmc-pill > span { white-space: nowrap; }
.mmc-tl-header-actions.icon-only > .mmc-pill,
.mmc-tl-header > .mmc-tl-bar.icon-only > .mmc-pill:has(> .mmc-tl-bar-label) {
  width: var(--mmc-pill-h); padding: 0; justify-content: center;
}
.mmc-tl-header-actions.icon-only > .mmc-pill > span,
.mmc-tl-header > .mmc-tl-bar.icon-only > .mmc-pill > .mmc-tl-bar-label { display: none; }
.mmc-tl-header-actions > .mmc-close {
  display: grid; place-items: center; flex: none; width: var(--mmc-pill-h); height: var(--mmc-pill-h);
  margin: 0; padding: 0; color: var(--mmc-accent); font-size: calc(19px * var(--mmc-type));
  font-weight: 600; line-height: 1;
}
@media (560px < width <= 1200px) {
  .mmc-tl-heading-group > .mmc-tl-heading { display: none; }
  .mmc-tl-heading-group { flex-wrap: nowrap; }
  .mmc-tl-header .mmc-tl-layout > .mmc-pill { padding-inline: 6px; }
  .mmc-tl-layout { gap: 3px; padding-inline: 2px; }
  .mmc-tl-header-actions > .mmc-pill { padding-inline: 8px; }
}
@media (max-width: 840px) {
  .mmc-tl-modal .mmc-tl-header { grid-template-columns: minmax(min(35%, 15rem), 1fr) minmax(0, max-content); }
  .mmc-tl-heading-group, .mmc-tl-header-actions { margin-top: 0; }
  .mmc-tl-header-divider { display: none; }
  .mmc-tl-header-actions { grid-column: 2; grid-row: 1; }
  .mmc-tl-header > .mmc-tl-bar { grid-column: 1 / -1; }
}
@media (max-width: 720px) {
  .mmc-tl-modal .mmc-tl-header { --mmc-pill-h: 32px; }
  .mmc-tl-header-actions > .mmc-close { width: 32px; min-height: 32px; height: 32px; }
  .mmc-tl-heading-group > .mmc-tl-heading { line-height: 32px; overflow: hidden; text-overflow: ellipsis; }
}
@media (max-width: 560px) {
  .mmc-tl-modal .mmc-tl-header { grid-template-columns: minmax(0, 1fr) minmax(0, max-content); }
  .mmc-tl-heading-group { display: contents; }
  .mmc-tl-heading-group > .mmc-tl-heading { grid-row: 1; grid-column: 1; min-width: 0; margin-top: 0; }
  .mmc-tl-layout { grid-row: 2; grid-column: 1 / -1; justify-self: start; }
  .mmc-tl-header > .mmc-tl-bar { grid-row: 3; }
}
.mmc-tl-modal .mmc-tl-navigation {
  --mmc-reel-control-height: max(30px, calc(34px * var(--mmc-type)));
}
.mmc-tl-modal .mmc-tl-navigation > button,
.mmc-tl-modal .mmc-tl-lock-actions > button {
  box-sizing: border-box; min-height: var(--mmc-reel-control-height);
  font-size: calc(12px * var(--mmc-type)); line-height: 1.3;
}
.mmc-tl-body {
  display: flex; flex-direction: column; gap: 16px;
  padding: 18px 24px 24px; overflow: auto; flex: 1; min-height: 0;
}
/* The full Timeline already scrolls here; reveal its native right-edge rail
   instead of the pack-wide hidden scrollbar. Match the picker/popover rail,
   reserve its space before disclosures or ready previews grow, and leave
   nested editors and the cards' horizontal strip unchanged. */
.mmc-tl-modal > .mmc-tl-body {
  scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
  scrollbar-gutter: stable;
}
.mmc-tl-modal > .mmc-tl-body::-webkit-scrollbar { display: block; width: 6px; height: 6px; }
.mmc-tl-modal > .mmc-tl-body::-webkit-scrollbar-thumb { background: var(--mmc-line-3); border-radius: 3px; }
.mmc-tl-modal > .mmc-tl-body::-webkit-scrollbar-track { background: transparent; }

.mmc-tl-modal :is(.mmc-tl-strip, .mmc-reel-workspace, .mmc-reel-rail, .mmc-reel-notice)[hidden] { display: none; }
.mmc-tl-pinned {
  flex: none; display: grid; gap: 9px; padding: 10px 24px; container: timeline-tools / inline-size;
  min-width: 0; border-bottom: 1px solid var(--mmc-line); background: var(--mmc-bg);
}
.mmc-tl-pinned[hidden] { display: none; }
.mmc-tl-pinned.mmc-tl-pinned-animating { box-sizing: border-box; min-block-size: 0; overflow: clip; }
.mmc-tl-header-actions > .mmc-tl-header-toggle { justify-content: center; padding: 0; }
.mmc-tl-header-toggle svg { transition: transform 180ms ease-in-out; }
.mmc-tl-header-toggle[aria-expanded="true"] svg { transform: rotate(180deg); }
@media (prefers-reduced-motion: reduce) {
  .mmc-tl-header-toggle svg { transition: none; }
}
.mmc-tl-modal.mmc-pw-open:has(> .mmc-tl-pinned) {
  grid-template-rows: auto auto minmax(0,1fr);
}
.mmc-tl-modal.mmc-pw-open > .mmc-tl-pinned { grid-area: 2 / 1; }
.mmc-tl-modal.mmc-pw-open:has(> .mmc-tl-pinned) > .mmc-tl-body { grid-area: 3 / 1; }
.mmc-tl-modal.mmc-pw-open:has(> .mmc-tl-pinned) > :is(.mmc-pw-split,.mmc-pw) { grid-row: 2 / 4; }
.mmc-tl-body { container-type: inline-size; }
.mmc-reel-workspace {
  display: grid; grid-template-columns: var(--mmc-list-width, minmax(0,.8fr)) 12px minmax(0,1fr);
  align-items: start; min-width: 0;
}
.mmc-reel-divider {
  align-self: stretch; display: grid; place-items: center; min-height: 44px;
  touch-action: none; cursor: col-resize; user-select: none;
}
.mmc-reel-divider::before {
  content: ""; display: block; width: 3px; height: clamp(28px,15%,64px);
  background: var(--mmc-line-3); border-radius: 2px;
}
.mmc-reel-divider:is(:hover,:focus-visible,.dragging)::before { background: var(--mmc-accent); }
.mmc-reel-divider:focus-visible { outline: 1px solid var(--mmc-accent); outline-offset: -1px; }
.mmc-tl-strip.mmc-scrub-follow { container-type: inline-size; }
.mmc-tl-strip.mmc-scrub-follow::before, .mmc-tl-strip.mmc-scrub-follow::after {
  content: ""; grid-row: 1 / -1; width: 50cqw; pointer-events: none;
}
.mmc-reel-player :is(.mmc-card-preview,.mmc-card-preview-stage,.mmc-adopted-player,.mmc-adopted-screen,canvas,video) {
  border-radius: 0;
}
.mmc-tl-modal .mmc-reel-player .mmc-card-preview { border-radius: 0; margin: 0; }
.mmc-reel-rail { flex: none; }
@media (max-width: 1000px), (max-height: 620px) {
  .mmc-tl-modal .mmc-tl-pinned { padding: 6px 10px; gap: 5px; }
}
@container timeline-tools (max-width: 1000px) {
  .mmc-tl-modal .mmc-tl-pinned .mmc-tl-summary-tools {
    display: flex; align-items: center; flex-direction: row; flex-wrap: nowrap;
    overflow-x: auto; scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent; gap: 12px;
  }
  .mmc-tl-pinned .mmc-tl-summary-tools > :is(.mmc-tl-summary-row,.mmc-tl-navigation) {
    flex: 0 0 auto; width: max-content; max-width: none; flex-wrap: nowrap; padding-block: 0;
  }
  .mmc-tl-modal .mmc-tl-pinned :is(.mmc-tl-lock-actions,.mmc-tl-total,.mmc-tl-navigation) {
    white-space: nowrap; flex-wrap: nowrap;
  }
  .mmc-tl-modal .mmc-tl-pinned .mmc-tl-navigation button {
    white-space: nowrap; flex: none; flex-wrap: nowrap;
  }
  .mmc-tl-modal .mmc-tl-pinned .mmc-tl-reference-launchers > button {
    height: auto; min-height: 32px; flex-wrap: nowrap; white-space: nowrap;
  }
  .mmc-tl-modal .mmc-tl-pinned .mmc-tl-reference-launchers > button > span {
    white-space: nowrap; text-overflow: ellipsis; overflow: hidden;
  }
}
.mmc-reel-script-panel, .mmc-reel-side, .mmc-reel-rail {
  min-width: 0; border: 1px solid var(--mmc-line); border-radius: var(--mmc-round, 12px);
  background: var(--mmc-surface); padding: 10px;
}
.mmc-reel-script-panel {
  align-self: stretch; display: grid; grid-template-rows: minmax(0, 1fr) auto;
  contain: size; min-height: 0; padding: 0;
}
.mmc-reel-script {
  --mmc-reel-script-thumb: color-mix(in srgb, var(--mmc-ink) 48%, var(--mmc-bg));
  --mmc-reel-script-track: color-mix(in srgb, var(--mmc-ink) 8%, var(--mmc-bg));
  display: grid; grid-auto-rows: max-content; align-content: start; gap: 4px;
  min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 10px;
  overscroll-behavior-y: contain; scrollbar-width: thin; scrollbar-gutter: stable;
  scrollbar-color: var(--mmc-reel-script-thumb) var(--mmc-reel-script-track);
}
.mmc-reel-script::-webkit-scrollbar { display: block; width: 8px; }
.mmc-reel-script::-webkit-scrollbar-thumb { background: var(--mmc-reel-script-thumb); border-radius: 6px; }
.mmc-reel-script::-webkit-scrollbar-track { background: var(--mmc-reel-script-track); }
.mmc-reel-script:focus-visible { outline: 1px solid var(--mmc-accent); outline-offset: -2px; }
.mmc-reel-script-row {
  display: grid; gap: 4px; text-align: start; min-width: 0; overflow: hidden; cursor: pointer;
  color: var(--mmc-text); background: transparent; border: 1px solid var(--mmc-line);
  border-radius: var(--mmc-round, 8px); padding: 8px 10px;
  font: inherit; font-size: calc(13px * var(--mmc-type));
}
.mmc-reel-script-row:hover, .mmc-reel-script-row[aria-current="true"] {
  border-color: color-mix(in srgb, var(--mmc-accent) 58%, var(--mmc-line));
  background: var(--mmc-surface-2);
}
.mmc-reel-script-row small {
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--mmc-muted);
  font-size: calc(11px * var(--mmc-type));
}
.mmc-reel-side {
  --mmc-reel-control-height: max(30px, calc(30px * var(--mmc-type)));
  display: grid; padding: 0;
}
.mmc-reel-controls { min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.mmc-reel-controls button { min-height: 28px; max-width: 100%; }
.mmc-reel-render-pick[aria-pressed="true"],
.mmc-reel-script-row.mmc-render-selected {
  border-color: var(--mmc-accent);
  color: var(--mmc-accent);
}
.mmc-reel-shot-select.mmc-render-selected { box-shadow: inset 0 0 0 2px var(--mmc-accent); z-index: 1; }
.mmc-reel-shot-select.mmc-render-selected::after {
  content: ""; position: absolute; inset: 0; border: 2px solid var(--mmc-accent); pointer-events: none;
}
.mmc-reel-script-actions { border-top: 1px solid var(--mmc-line); padding: 7px 10px; }
.mmc-reel-script-actions > .mmc-pill { font-size: calc(12px * var(--mmc-type)); }
.mmc-reel-player-tools {
  justify-content: space-between; gap: 8px 12px; padding: 8px 10px; border-bottom: 1px solid var(--mmc-line);
}
.mmc-reel-preview-modes, .mmc-reel-preview-run {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0;
}
.mmc-reel-preview-modes {
  gap: 4px; padding: 2px; border: 1px solid var(--mmc-line); border-radius: 10px;
  background: var(--mmc-surface);
}
.mmc-reel-preview-run { gap: 8px; }
.mmc-aligned-guide-run {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
  min-inline-size: 0; max-inline-size: 100%; max-block-size: calc(72px * var(--mmc-type));
  overflow-y: auto;
}
.mmc-aligned-guide-run[hidden] { display: none; }
.mmc-aligned-guide-run-card {
  display: flex; align-items: center; gap: 4px; min-inline-size: 0; max-inline-size: 100%;
}
.mmc-aligned-guide-run-number {
  color: var(--mmc-muted); font-size: calc(10px * var(--mmc-type)); white-space: nowrap;
}
.mmc-reel-player-tools .mmc-pill {
  min-height: var(--mmc-reel-control-height); height: auto;
  padding: 4px 9px; font-size: calc(12px * var(--mmc-type)); line-height: 1.25;
}
.mmc-reel-preview-modes > .mmc-pill {
  border: 0; border-radius: 7px; background: transparent; color: var(--mmc-text);
}
.mmc-reel-preview-modes > .mmc-pill:hover { background: var(--mmc-surface-2); }
.mmc-reel-preview-modes > .mmc-pill[aria-pressed="true"] {
  background: color-mix(in srgb, var(--mmc-accent) 15%, var(--mmc-surface)); color: var(--mmc-accent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mmc-accent) 45%, transparent);
}
.mmc-reel-preview-run > .mmc-reel-render { background: var(--mmc-accent); color: var(--mmc-on-accent); }
.mmc-reel-run-summary, .mmc-reel-notice, .mmc-reel-inspector-head > span {
  color: var(--mmc-muted); font-size: calc(11px * var(--mmc-type)); overflow-wrap: anywhere;
}
.mmc-reel-notice { padding: 6px 10px; }
.mmc-reel-player {
  background: var(--mmc-media-bg); overflow: hidden;
  min-width: 0; position: relative;
}
.mmc-reel-player > :is(img, video) { display: block; width: 100%; max-height: 36vh; object-fit: contain; }
.mmc-reel-player .mmc-card-preview-stage { max-height: 38vh; }
.mmc-reel-player .mmc-adopted-screen { max-height: 38vh; }
.mmc-reel-player :is(.mmc-card-preview-controls, .mmc-adopted-transport) {
  background: var(--mmc-surface); padding: 5px 9px; border-top: 1px solid var(--mmc-line);
}
.mmc-reel-player .mmc-adopted-transport { gap: 6px; }
.mmc-reel-player :is(.mmc-card-preview-controls, .mmc-adopted-transport) button {
  display: grid; place-items: center; box-sizing: border-box; min-width: 28px; width: 28px; height: 28px; padding: 0; line-height: 1;
}
.mmc-reel-player .mmc-card-preview-controls {
  grid-template-columns: 28px minmax(0, 1fr) auto 28px; gap: 6px; margin: 0;
}
.mmc-reel-player .mmc-card-preview-controls:has(.mmc-card-preview-handoff) {
  grid-template-columns: 28px minmax(0, 1fr) auto 28px 28px;
}
.mmc-reel-player .mmc-card-preview-clock {
  grid-column: 3; grid-row: 1; font-size: calc(11px * var(--mmc-type)); font-variant-numeric: tabular-nums;
}
.mmc-reel-player .mmc-card-preview-mute { grid-column: 4; }
.mmc-reel-player .mmc-card-preview-handoff { grid-column: 5; }
.mmc-reel-empty {
  display: grid; place-items: center; padding: 14px; min-height: clamp(84px, 14vh, 132px); text-align: center;
  color: #ddd; font-size: calc(12px * var(--mmc-type)); overflow-wrap: anywhere;
}
.mmc-reel-live-status { min-height: 0; padding: 7px 10px; }
.mmc-reel-inspector { display: grid; gap: 8px; min-width: 0; padding: 10px; border-top: 1px solid var(--mmc-line); }
.mmc-reel-inspector-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; overflow-wrap: anywhere; }
.mmc-reel-inspector-head strong { min-width: 0; font-size: calc(14px * var(--mmc-type)); font-weight: 650; }
.mmc-reel-inspector-head > [data-mmc-take-files] { min-width: 0; }
.mmc-reel-card-state { display: flex; align-items: center; gap: 4px; color: var(--mmc-muted); font-size: calc(11px * var(--mmc-type)); }
.mmc-reel-actions:not([hidden]) { display: flex; flex-wrap: wrap; align-items: center; gap: 7px 9px; min-width: 0; }
.mmc-reel-action-group, .mmc-reel-zoom-controls {
  display: inline-flex; align-items: center; flex-wrap: wrap; gap: 2px; min-width: 0;
  border: 1px solid var(--mmc-line); border-radius: 9px; padding: 2px;
  background: var(--mmc-surface-2);
}
.mmc-reel-action-group.mmc-reel-sequence { margin-inline-start: auto; }
.mmc-tl-modal .mmc-reel-action-group :is(.mmc-reel-action, .mmc-pill), .mmc-tl-modal .mmc-reel-icon-action {
  appearance: none; box-sizing: border-box; min-height: var(--mmc-reel-control-height, 30px);
  border: 0; border-radius: 6px; color: var(--mmc-text); background: transparent; cursor: pointer;
}
.mmc-tl-modal .mmc-reel-action-group :is(.mmc-reel-action, .mmc-pill) {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  padding: 3px 7px; height: auto; max-width: 100%; overflow-wrap: anywhere;
  font: inherit; font-size: calc(12px * var(--mmc-type)); line-height: 1.25;
}
.mmc-tl-modal .mmc-reel-action-group .mmc-aligned-guide-controls { margin: 0; gap: 2px; max-inline-size: 100%; }
.mmc-tl-modal .mmc-reel-action-group .mmc-aligned-guide-active { color: var(--mmc-accent); }
.mmc-tl-modal .mmc-reel-icon-action {
  display: grid; place-items: center; grid-template: 1fr / minmax(0, 1fr);
  min-width: var(--mmc-reel-control-height, 30px); width: var(--mmc-reel-control-height, 30px);
  padding: 0; margin: 0; line-height: 1;
}
.mmc-tl-modal :is(.mmc-reel-action, .mmc-reel-icon-action, .mmc-reel-action-group > .mmc-pill):hover:not(:disabled) {
  background: var(--mmc-surface-3); color: var(--mmc-strong);
}
.mmc-tl-modal .mmc-reel-action-group > :is(.mmc-pill, .mmc-reel-action).on,
.mmc-tl-modal .mmc-reel-action-group > .mmc-reel-action.primary,
.mmc-tl-modal .mmc-reel-icon-action[aria-pressed="true"] {
  background: color-mix(in srgb, var(--mmc-accent) 15%, transparent); color: var(--mmc-accent);
}
.mmc-tl-modal :is(.mmc-reel-action, .mmc-reel-icon-action):disabled { opacity: .45; cursor: default; }
.mmc-tl-modal .mmc-reel-icon-action > svg, .mmc-reel-action > svg { display: block; flex: none; }
.mmc-card-move { position: relative; }
.mmc-card-move.earlier > svg { transform: rotate(90deg); }
.mmc-card-move.later > svg { transform: rotate(-90deg); }
.mmc-card-move-edge::before {
  content: ""; position: absolute; top: 32%; bottom: 32%; width: 1px;
  border-radius: 1px; background: currentColor; pointer-events: none;
}
.mmc-card-move-edge.earlier::before { left: 25%; }
.mmc-card-move-edge.later::before { right: 25%; }
.mmc-card-move-edge.earlier > svg { margin-left: 2px; }
.mmc-card-move-edge.later > svg { margin-right: 2px; }
.mmc-tl-modal .mmc-card-move-edge[aria-pressed="true"] {
  background: color-mix(in srgb, var(--mmc-accent) 16%, transparent);
  color: var(--mmc-accent); border-radius: 6px;
}
.mmc-card-removal-layer {
  position: fixed; z-index: 6; overflow: hidden; pointer-events: none;
}
.mmc-card-removal-layer * { transition: none !important; animation: none !important; }
.mmc-tl-modal .mmc-reel-icon-action:is(.armed, .mmc-card-action-confirm) {
  width: auto; padding: 4px 8px; color: var(--mmc-bad); font: inherit; font-size: calc(11px * var(--mmc-type));
}
.mmc-tl-modal .mmc-reel-action-group .mmc-card-globals-control { flex: 0 1 auto; max-width: 100%; min-width: 0; }
.mmc-tl-modal .mmc-reel-action-group .mmc-card-globals-control > button {
  min-height: calc(var(--mmc-reel-control-height) - 2px); font-size: calc(12px * var(--mmc-type));
}
.mmc-reel-prompt > summary, .mmc-reel-prompt > .mmc-compiled { display: none; }
.mmc-reel-prompt .mmc-prompt { max-height: min(22vh, 180px); min-height: 62px; overflow: auto; }
.mmc-reel-rail { display: grid; gap: 6px; }
.mmc-tl-pinned > .mmc-reel-rail { padding: 6px 10px; }
.mmc-reel-rail-tools { padding-inline: 6px; justify-content: flex-start; gap: 10px; }
.mmc-reel-fold[aria-expanded="false"] svg { transform: rotate(-90deg); }
.mmc-reel-fold svg { transition: transform .18s ease-in-out; }
@media (prefers-reduced-motion: reduce) {
  .mmc-reel-fold svg { transition: none; }
}
.mmc-reel-rail-tools > .mmc-reel-clock { flex: none; margin-inline: 0 8px; }
.mmc-reel-zoom-controls { flex-wrap: nowrap; }
.mmc-reel-locate { height: auto; padding: 2px 8px; font-size: calc(11px * var(--mmc-type)); }
.mmc-reel-locate[hidden] { display: none; }
.mmc-reel-clock { font: 600 calc(13px * var(--mmc-type))/1.3 ui-monospace, monospace; margin-inline-end: auto; }
.mmc-reel-scroll {
  min-width: 0; overflow-x: auto; padding: 0 12px 5px; scrollbar-width: thin;
  scrollbar-color: var(--mmc-line-3) transparent; overscroll-behavior-inline: contain;
}
.mmc-reel-scroll::-webkit-scrollbar { display: block; height: 7px; }
.mmc-reel-scroll::-webkit-scrollbar-thumb { background: var(--mmc-line-3); border-radius: 5px; }
.mmc-reel-axis {
  position: relative; min-width: 100%; height: calc(56px + var(--mmc-reel-film-height, 60px));
  width: max(calc(100% * var(--mmc-reel-scale, 1)), calc(var(--mmc-reel-length) * var(--mmc-reel-scale, 1)));
}
.mmc-reel-ruler {
  display: block; position: relative; width: 100%; height: 25px; cursor: ew-resize; touch-action: none; text-align: left;
  border: 0; background: transparent; color: var(--mmc-muted); padding: 0;
  font: 500 calc(11px * var(--mmc-type))/1.25 ui-monospace, monospace;
}
.mmc-reel-ruler span { position: absolute; bottom: 0; padding: 0 0 4px 3px; border-inline-start: 1px solid var(--mmc-line-3); }
.mmc-reel-film {
  position: relative; height: var(--mmc-reel-film-height, 60px); background: var(--mmc-bg); border-radius: var(--mmc-round, 5px);
}
.mmc-reel-shot { position: absolute; height: 100%; }
.mmc-reel-shot.collapsed { min-width: 3px; }
.mmc-reel-shot-select {
  position: relative; display: flex; align-items: flex-end; justify-content: space-between; gap: 3px;
  min-width: 0; overflow: hidden; width: 100%; height: 100%; cursor: grab;
  padding: 5px; border: 1px solid var(--mmc-line-3); border-radius: var(--mmc-round, 5px);
  color: var(--mmc-strong); background: var(--mmc-surface-3); font-size: calc(11px * var(--mmc-type));
}
.mmc-reel-shot-select[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--mmc-accent); z-index: 1; }
.mmc-reel-shot-select.drop-target { box-shadow: inset 3px 0 var(--mmc-accent); }
.mmc-reel-shot-select.drop-target::after {
  content: attr(data-drop); position: absolute; top: 3px; left: 3px;
  padding: 2px 5px; border-radius: 4px; background: var(--mmc-float); color: var(--mmc-strong);
  white-space: nowrap;
}
.mmc-reel-handle {
  position: absolute; z-index: 2; bottom: 3px; width: 9px; top: 26px; touch-action: none;
  border: 0; border-radius: 3px; padding: 0; background: transparent; cursor: ew-resize;
}
.mmc-reel-handle.tail { right: 0; }
.mmc-reel-handle.blend { left: 0; z-index: 3; }
.mmc-reel-handle:is(:hover, :focus-visible, .dragging) { background: var(--mmc-accent); outline: 1px solid var(--mmc-float); }
.mmc-reel-handle.blend:is(:hover, :focus-visible, .dragging) { background: var(--mmc-blue, #6cbaf5); }
.mmc-reel-handle.dragging::after {
  content: attr(data-value); position: absolute; bottom: 100%; right: 0; padding: 2px 5px;
  border-radius: 4px; background: var(--mmc-float); color: var(--mmc-strong); white-space: nowrap;
}
.mmc-reel-shot.shared .mmc-reel-shot-select { border-top-color: var(--mmc-blue); }
.mmc-reel-shot.unshot .mmc-reel-shot-select {
  background: repeating-linear-gradient(140deg, var(--mmc-surface) 0 6px, var(--mmc-surface-2) 6px 12px);
}
.mmc-reel-shot-select img { position: absolute; inset: 0; object-fit: cover; height: 100%; width: 100%; pointer-events: none; }
.mmc-reel-shot-select span { position: relative; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mmc-reel-shot-select:has(img) :is(span, svg) { position: relative; color: #fff; filter: drop-shadow(0 1px 2px #000); }
.mmc-reel-shot-select svg { flex: none; }
.mmc-reel-join {
  display: grid; place-items: center; grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  box-sizing: border-box; padding: 0; margin: 0; line-height: 1; position: absolute; transform: translate(-50%, -50%);
  z-index: 3; width: 22px; height: 22px; left: 0; top: 15px; border-radius: 50%;
  background: var(--mmc-float); border: 1px solid var(--mmc-line-3); color: var(--mmc-text); cursor: pointer;
}
.mmc-reel-join > svg { display: block; width: 12px; height: 12px; pointer-events: none; }
.mmc-reel-join.video.linked { color: var(--mmc-blue, #6cbaf5); }
.mmc-reel-join.audio { top: 50%; color: var(--mmc-muted); }
.mmc-reel-join.audio.linked { color: var(--mmc-accent); }
.mmc-reel-blend {
  position: absolute; top: -4px; height: calc(var(--mmc-reel-film-height, 60px) + 1px); z-index: 2; pointer-events: none;
  border-top: 2px solid var(--mmc-blue, #6cbaf5); overflow: hidden; white-space: nowrap;
  background: repeating-linear-gradient(90deg, #4686b558 0 3px, transparent 3px 6px);
  color: #fff; text-shadow: 0 0 4px #000; font-size: 10px;
}
.mmc-reel-audio {
  position: relative; height: 23px; margin-top: 5px; background: var(--mmc-bg); border-radius: var(--mmc-round, 5px);
}
.mmc-reel-audio-clip { position: absolute; inset-block: 5px; background: var(--mmc-accent); border-radius: 5px; }
.mmc-reel-playhead {
  position: absolute; z-index: 4; width: 2px; inset-block: 6px 5px; transform: translateX(-50%);
  background: var(--mmc-accent); box-shadow: 0 0 2px var(--mmc-bg); pointer-events: none;
}
.mmc-reel-playhead-handle {
  position: absolute; inset: -6px -8px auto; height: 22px; pointer-events: auto;
  cursor: ew-resize; touch-action: none;
}
.mmc-reel-playhead-handle::before {
  content: ""; position: absolute; inset: 0 2px auto; height: 11px;
  background: var(--mmc-accent); clip-path: polygon(0 0, 100% 0, 50% 100%);
}
.mmc-tl-card.mmc-tl-reel-selected, .mmc-tl-clip.mmc-tl-reel-selected {
  outline: 1px solid color-mix(in srgb, var(--mmc-accent) 65%, transparent); outline-offset: -1px;
}
@container (max-width: 720px) {
  .mmc-reel-workspace { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .mmc-reel-divider { display: none; }
  .mmc-reel-script-panel { contain: none; }
  .mmc-reel-script { max-height: max(108px, 28vh); }
  .mmc-reel-action-group.mmc-reel-sequence { margin-inline-start: 0; }
}
@media (max-height: 620px) {
  .mmc-tl-pinned > .mmc-reel-rail { --mmc-reel-film-height: 44px; padding: 4px 8px; gap: 3px; }
}
.mmc-tl-prompt {
  width: 100%; box-sizing: border-box; min-height: calc(84px * var(--mmc-type)); max-height: 30vh; resize: vertical;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 14px;
  color: var(--mmc-text); font-family: inherit; font-size: calc(14px * var(--mmc-type)); line-height: 1.5;
  padding: 14px 16px; outline: none;
}
.mmc-tl-prompt:focus { border-color: var(--mmc-line-2); }
.mmc-tl-prompt::placeholder { color: var(--mmc-off); }

/* The global prompt is the same rich box a segment's is — chips and the @ menu
   — so it is a contenteditable in a frame rather than a textarea, and the frame
   is what wears the field skin the two audio boxes beside it wear. Bounded for
   the reason .mmc-prompt is: a long prompt scrolls inside the modal instead of
   pushing the strip off the bottom of it. */
.mmc-tl-prompt-frame {
  background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 14px;
  padding: 14px 16px; flex: 0 0 auto;
}
.mmc-tl-prompt-frame:focus-within { border-color: var(--mmc-line-2); }
.mmc-tl-prompt-frame .mmc-prompt {
  font-size: calc(14px * var(--mmc-type)); line-height: 1.5; min-height: calc(56px * var(--mmc-type)); max-height: 26vh;
}

/* The two Context-IR audio fields, side by side under the prompt. They wrap to
   one column when the modal is too narrow to give each a readable measure. */
.mmc-tl-audio {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px;
}
/* Each audio bubble keeps its own height; opening its grid neighbour must not
   stretch a closed outline. This changes presentation, not disclosure state. */
.mmc-tl-modal .mmc-tl-audio { align-items: start; }
/* Presentation-only folding; the editors stay mounted. Action buttons are
   siblings of the wide toggle so their click cannot collapse the section. */
.mmc-tl-section { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 0 0 auto; }
.mmc-tl-section-head { display: flex; align-items: stretch; gap: 8px; flex-wrap: wrap; min-width: 0; }
.mmc-tl-section-toggle {
  display: flex; flex: 1 1 220px; min-width: 0; gap: 8px; align-items: center;
  padding: 8px 10px; border: 1px solid var(--mmc-line); border-radius: 7px;
  background: var(--mmc-surface); color: var(--mmc-text); font-family: inherit;
  text-align: left; cursor: pointer;
}
.mmc-tl-section-toggle:hover { background: var(--mmc-surface-2); border-color: var(--mmc-line-2); }
.mmc-tl-section-toggle:active { background: var(--mmc-line); }
.mmc-tl-section-toggle:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-tl-section-arrow { flex: 0 0 12px; text-align: center; font-size: 15px; }
.mmc-tl-section-copy { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; min-width: 0; }
.mmc-tl-section-title { font-family: inherit; font-size: calc(13px * var(--mmc-type)); font-weight: 600; word-break: keep-all; overflow-wrap: anywhere; }
.mmc-tl-section-hint { font-size: calc(11px * var(--mmc-type)); font-weight: 400; color: var(--mmc-dim); word-break: normal; overflow-wrap: anywhere; }
.mmc-tl-section-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; flex: 0 1 auto; min-width: 0; }
.mmc-tl-section-actions:empty { display: none; }
.mmc-tl-section-actions button { white-space: normal; }
.mmc-tl-section-head-inline {
  flex-wrap: nowrap; align-items: center; gap: 2px;
  border: 1px solid var(--mmc-line); border-radius: 7px;
  background: var(--mmc-surface); cursor: pointer;
}
.mmc-tl-section-head-inline:hover { background: var(--mmc-surface-2); border-color: var(--mmc-line-2); }
.mmc-tl-section-head-inline .mmc-tl-section-toggle {
  flex: 0 1 auto; border: 0; background: transparent;
}
.mmc-tl-section-head-inline .mmc-tl-section-actions { flex: 0 0 auto; margin-right: 8px; }
.mmc-pill.mmc-tl-na { height: 24px; min-height: 0; padding: 0 9px; }
.mmc-tl-section-body { min-width: 0; }
.mmc-tl-section-body[hidden], .mmc-tl-pool[hidden] { display: none; }
.mmc-tl-section-warning .mmc-tl-section-hint { color: var(--mmc-warn); }
/* Summary-only headers do not grow into paragraphs or compete with N/A.
   The real inputs, reference instructions and their font sizes stay as before. */
.mmc-tl-section-summary .mmc-tl-section-copy { flex: 1; flex-wrap: nowrap; overflow: hidden; }
.mmc-tl-section-summary .mmc-tl-section-title { flex: 0 1 auto; min-width: 0; }
.mmc-tl-section-summary .mmc-tl-section-hint {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-tl-section-summary[data-open="true"] .mmc-tl-section-hint { display: none; }
.mmc-tl-section-summary .mmc-tl-section-head-inline .mmc-tl-section-toggle { flex: 1 1 0; min-width: 0; }

/* The Timeline's foldable areas are one bubble, not a bordered header above
   another bordered input. Scope to this modal so node-face/editor controls keep
   their existing shape. Visible overflow keeps existing reference/@ menus free. */
.mmc-tl-modal .mmc-tl-section {
  position: relative; gap: 0; border: 1px solid var(--mmc-line); border-radius: 20px;
  background: var(--mmc-surface); overflow: visible;
}
.mmc-tl-modal .mmc-tl-section:focus-within { border-color: var(--mmc-line-2); }
.mmc-tl-modal .mmc-tl-section-head {
  /* One small surface step separates only disclosure headers from the body. */
  align-items: center; border: 0; border-radius: 20px; background: var(--mmc-surface-2);
}
.mmc-tl-modal .mmc-tl-section[data-open="true"] > .mmc-tl-section-head {
  border-radius: 20px 20px 0 0;
}
.mmc-tl-modal .mmc-tl-section-toggle {
  border: 0; border-radius: 20px; background: transparent; padding: 8px 12px;
}
.mmc-tl-modal .mmc-tl-section-toggle:hover,
.mmc-tl-modal .mmc-tl-section-head-inline:hover { background: var(--mmc-surface-2); }
.mmc-tl-modal .mmc-tl-section-toggle:focus-visible { outline-offset: -3px; }
.mmc-tl-modal .mmc-tl-section-actions { padding: 5px 10px 5px 0; margin-right: 0; }
.mmc-tl-modal .mmc-tl-section-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mmc-tl-modal .mmc-tl-section-summary .mmc-tl-section-title { flex-shrink: 0; max-width: 100%; }
.mmc-tl-modal .mmc-tl-section-body { padding: 4px 12px 12px; overflow: visible; }
.mmc-tl-modal .mmc-tl-section-body > .mmc-tl-prompt,
.mmc-tl-modal .mmc-tl-section-body > .mmc-tl-prompt-frame {
  border: 0; border-radius: 0; background: transparent; padding: 8px 4px 0;
}
.mmc-tl-modal .mmc-tl-section > .mmc-cast-section-warning:not([hidden]) { margin: 0 12px 12px; }
/* Timeline-only reference shelves share a muted blue header and outline. */
.mmc-tl-modal :is(.mmc-tl-pool, .mmc-tl-cast > .mmc-cast) > .mmc-tl-section {
  --mmc-reference-tint: #8ba2bf;
  border-color: color-mix(in srgb, var(--mmc-reference-tint) 35%, var(--mmc-line));
}
.mmc-tl-modal :is(.mmc-tl-pool, .mmc-tl-cast > .mmc-cast) > .mmc-tl-section > .mmc-tl-section-head {
  background: color-mix(in srgb, var(--mmc-reference-tint) 12%, var(--mmc-surface-2));
}
.mmc-tl-modal :is(.mmc-tl-pool, .mmc-tl-cast > .mmc-cast) > .mmc-tl-section > .mmc-tl-section-head:hover {
  background: color-mix(in srgb, var(--mmc-reference-tint) 17%, var(--mmc-surface-2));
}
.mmc-tl-modal :is(.mmc-tl-pool, .mmc-tl-cast > .mmc-cast) > .mmc-tl-section > .mmc-tl-section-head .mmc-tl-section-toggle:hover {
  background: transparent;
}
.mmc-tl-modal :is(.mmc-tl-pool, .mmc-tl-cast > .mmc-cast) > .mmc-tl-section > .mmc-tl-section-head
  :is(.mmc-tl-section-title, .mmc-tl-section-arrow) {
  color: color-mix(in srgb, var(--mmc-reference-tint) 55%, var(--mmc-strong));
}
/* Soft separators use the space already between prompt, audio, references and
   cast. They never steal a pointer or introduce another framed input. */
.mmc-tl-modal .mmc-tl-body > .mmc-tl-section,
.mmc-tl-modal .mmc-tl-body > .mmc-tl-audio,
.mmc-tl-modal .mmc-tl-body > .mmc-tl-pool,
.mmc-tl-modal .mmc-tl-body > .mmc-tl-cast { position: relative; }
.mmc-tl-modal .mmc-tl-body > .mmc-tl-section::after,
.mmc-tl-modal .mmc-tl-body > .mmc-tl-audio::after,
.mmc-tl-modal .mmc-tl-body > .mmc-tl-pool::after,
.mmc-tl-modal .mmc-tl-body > .mmc-tl-cast::after {
  content: ""; position: absolute; height: 1px; left: 20px; right: 20px; bottom: -9px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--mmc-line) 60%, transparent) 12%,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 88%, transparent);
  pointer-events: none;
}
/* One row replaces both expanded shelves; hidden storage occupies no space. */
.mmc-tl-reference-launchers { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; flex:none; }
.mmc-tl-reference-launchers > :is(button,.mmc-pill) { min-width:0; margin:0; }
.mmc-tl-reference-launchers > button > span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
@media (max-width:480px) {
  .mmc-tl-reference-launchers { gap:4px; }
  .mmc-tl-reference-launchers > button { padding-inline:6px; }
}
.mmc-tl-reference-storage[hidden] { display:none !important; }
.mmc-tl-reference-launcher { display:flex; align-items:center; gap:8px; min-width:0; width:100%; padding:8px 12px; border-radius:20px; border:1px solid color-mix(in srgb,#8ba2bf 35%,var(--mmc-line)); background:color-mix(in srgb,#8ba2bf 12%,var(--mmc-surface-2)); color:var(--mmc-text); font-size:calc(13px * var(--mmc-type)); font-weight:600; text-align:left; cursor:pointer; }
.mmc-tl-reference-launcher:hover { background:color-mix(in srgb,#8ba2bf 17%,var(--mmc-surface-2)); }
.mmc-tl-reference-launcher.mmc-tl-reference-warning { border-color:var(--mmc-error,#dd7777); }
.mmc-tl-reference-manager { width:min(1600px,96vw); height:min(850px,92vh); display:flex; flex-direction:column; overflow:hidden; }
.mmc-tl-reference-manager > .mmc-modal-head { display:flex; align-items:center; justify-content:space-between; padding:18px 24px; flex:none; }
.mmc-tl-reference-manager-body { flex:1; min-height:0; overflow:auto; padding:16px 24px 24px; }
.mmc-tl-reference-manager-body > :is(.mmc-tl-pool,.mmc-tl-cast) { margin:0; min-width:0; }
.mmc-tl-reference-manager .mmc-tl-section-toggle:disabled { opacity:1; cursor:default; }
.mmc-tl-reference-manager .mmc-tl-section-fixed-open > .mmc-tl-section-head > .mmc-tl-section-toggle > .mmc-tl-section-arrow { display:none; }
@media(max-width:640px) {
  .mmc-tl-reference-manager { width:calc(100vw - 24px); }
  .mmc-tl-reference-manager > .mmc-modal-head { padding:14px 12px; }
  .mmc-tl-reference-manager-body { padding:12px; }
}
.mmc-tl-audio-undo {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px;
  padding: 8px 12px; border-radius: 9px; background: var(--mmc-surface-2);
  color: var(--mmc-text); font-size: calc(12px * var(--mmc-type));
}
.mmc-tl-audio-undo[hidden] { display: none; }
.mmc-tl-audio-undo > span { min-width: 0; overflow-wrap: anywhere; }
.mmc-pill.mmc-tl-na-undo { height: 26px; min-height: 0; padding: 0 10px; }
.mmc-tl-na-dismiss { margin-left: auto; }
@media (max-width: 640px) {
  .mmc-tl-modal .mmc-tl-section-toggle { align-items: flex-start; }
  .mmc-tl-modal .mmc-tl-section-arrow { line-height: calc(18px * var(--mmc-type)); }
  .mmc-tl-section-summary .mmc-tl-section-copy { flex-direction: column; align-items: stretch; gap: 2px; }
  .mmc-tl-section-summary .mmc-tl-section-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mmc-tl-section-summary .mmc-tl-section-head-inline { flex-wrap: wrap; }
  .mmc-tl-section-summary .mmc-tl-section-head-inline .mmc-tl-section-toggle { flex-basis: 100%; }
  .mmc-tl-section-summary .mmc-tl-section-head-inline .mmc-tl-section-actions { margin-left: 30px; margin-bottom: 6px; }
}
/* Only opted-in Timeline sections place their independent actions between the
   title and hint. Node-face/library headers retain their existing arrangement. */
.mmc-tl-modal .mmc-tl-section-head-leading {
  flex-wrap: wrap; align-items: center; gap: 6px; padding-right: 12px;
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-toggle {
  flex: 0 1 auto; max-width: 100%; padding-right: 0; align-items: center;
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions {
  position: relative; flex: 0 1 auto; max-width: 100%; padding: 5px 0; margin: 0; gap: 6px;
}
/* The leading title and its first control need the same quiet separation as
   the control/count boundary. The rule is visual only, never a click target. */
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions:not(:empty) {
  margin-left: 4px; padding-left: 12px;
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions:not(:empty)::before {
  content: ""; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 1px; height: 20px; pointer-events: none;
  background: linear-gradient(180deg, transparent,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 15%,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 85%, transparent);
}
/* Field-local Refine shares the header's compact pill scale, not the main
   timeline-bar height. The joined settings corner remains independently usable. */
.mmc-tl-modal .mmc-tl-section-actions > .mmc-refine-split.pill { max-width: 100%; }
.mmc-tl-modal .mmc-tl-section-actions > .mmc-refine-split.pill > .mmc-tl-field-refine {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  height: 26px; min-height: 26px; max-height: 26px; padding: 0 9px;
  font-family: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
  box-sizing: border-box; border-radius: 999px 0 0 999px; border-right: 0;
}
.mmc-tl-modal .mmc-tl-section-actions > .mmc-refine-split.pill > .mmc-tl-field-refine > .mmc-tool-icon {
  width: auto; height: auto; background: none; border: 0; border-radius: 0;
}
.mmc-tl-modal .mmc-tl-section-actions > .mmc-refine-split.pill > .mmc-tl-field-refine > .mmc-tool-icon svg {
  width: 13px; height: 13px;
}
.mmc-tl-modal .mmc-tl-section-actions > .mmc-refine-split.pill .mmc-refine-more {
  height: 26px; min-height: 26px; max-height: 26px; width: 20px; flex: 0 0 20px;
  border-radius: 0 999px 999px 0;
}
.mmc-tl-field-refine-status {
  padding: 0 14px 10px; white-space: pre-wrap; overflow-wrap: anywhere;
  font-size: calc(11px * var(--mmc-type)); color: var(--mmc-bad);
}
.mmc-tl-field-refine-status[hidden] { display: none; }
.mmc-tl-modal .mmc-tl-section-head-leading > .mmc-tl-section-hint {
  flex: 1 1 160px; min-width: 0; padding: 5px 0;
}
/* Separate interactive actions from the read-only file-count group. The rule
   cannot become a flex item or steal a click from the existing header. */
.mmc-tl-modal .mmc-tl-section-head-leading:has(> .mmc-tl-section-actions:not(:empty))
  > .mmc-tl-section-hint:has(> .mmc-media-counts) {
  position: relative; padding-left: 14px; margin-left: 4px;
}
.mmc-tl-modal .mmc-tl-section-head-leading:has(> .mmc-tl-section-actions:not(:empty))
  > .mmc-tl-section-hint:has(> .mmc-media-counts)::before {
  content: ""; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 1px; height: 20px; pointer-events: none;
  background: linear-gradient(180deg, transparent,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 15%,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 85%, transparent);
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions > button {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  height: 26px; min-height: 0; max-width: 100%; padding: 0 9px;
  border-radius: 999px;
  font-family: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions > button.mmc-ghost {
  border: 1px solid var(--mmc-line); background: var(--mmc-surface-2); color: var(--mmc-text);
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions > button.mmc-ghost:hover:not(:disabled) {
  border-color: var(--mmc-line-2); background: var(--mmc-surface-3);
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions > button.mmc-ghost:disabled {
  color: var(--mmc-off); cursor: not-allowed;
}
.mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions > button:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
/* The full warning is the second-press target, not a tiny central hot spot.
   It wraps naturally on narrow headers without clipping or nesting controls. */
.mmc-tl-modal .mmc-tl-section-actions > button.mmc-tl-na.armed,
.mmc-tl-modal .mmc-tl-section-actions > button.mmc-tl-prompt-clear.armed {
  box-sizing: border-box; min-width: 0; max-width: 100%; height: auto; min-height: 26px;
  padding: 4px 9px; white-space: normal; overflow-wrap: anywhere; text-align: left;
  color: var(--mmc-bad); border-color: color-mix(in srgb, var(--mmc-bad) 60%, transparent);
  background: color-mix(in srgb, var(--mmc-bad) 10%, var(--mmc-surface-2));
}
.mmc-tl-modal .mmc-tl-section-actions > button.mmc-tl-na.armed:hover:not(:disabled),
.mmc-tl-modal .mmc-tl-section-actions > button.mmc-tl-prompt-clear.armed:hover:not(:disabled) {
  background: color-mix(in srgb, var(--mmc-bad) 14%, var(--mmc-surface-2));
}
@media (max-width: 640px) {
  .mmc-tl-modal .mmc-tl-section-head-leading > .mmc-tl-section-hint { flex-basis: 100%; padding-left: 32px; }
  .mmc-tl-modal .mmc-tl-section-head-leading .mmc-tl-section-actions { margin-left: 12px; }
  /* Counts occupy their own row here; no orphaned vertical rule is needed. */
  .mmc-tl-modal .mmc-tl-section-head-leading:has(> .mmc-tl-section-actions:not(:empty))
    > .mmc-tl-section-hint:has(> .mmc-media-counts) { padding-left: 32px; margin-left: 0; }
  .mmc-tl-modal .mmc-tl-section-head-leading:has(> .mmc-tl-section-actions:not(:empty))
    > .mmc-tl-section-hint:has(> .mmc-media-counts)::before { display: none; }
}
.mmc-tl-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
/* Named for the field they become, not prettified: the value goes into the
   prompt under exactly this key, and someone comparing against MiniMax's guide
   should be able to find it by the same word. */
.mmc-tl-field-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: calc(11px * var(--mmc-type)); color: var(--mmc-dim); letter-spacing: .02em;
}
.mmc-tl-small { min-height: calc(64px * var(--mmc-type)); font-size: calc(13px * var(--mmc-type)); padding: 10px 12px; }

/* The piece's reference pool: a shelf between the audio fields and the bar.
   Chips reuse the editor's asset row; what is ours here is only the head line
   and the "used in segments 2, 4" readout. */
.mmc-tl-pool { display: flex; flex-direction: column; gap: 8px; container-type: inline-size; }
/* Each file and its two note fields form one card. DOM order stays unchanged:
   the shelf reads left-to-right, then down, without moving focused editors. */
.mmc-tl-pool-references {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px;
  min-width: 0; align-items: start;
}
.mmc-piece-reference-row {
  display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 12px;
  box-sizing: border-box; border: 1px solid var(--mmc-line-2); border-radius: 16px;
  background: var(--mmc-surface-3);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--mmc-shadow-soft) 22%, transparent);
}
.mmc-piece-reference-head { min-width: 0; }
.mmc-piece-reference-head > .mmc-asset {
  width: 100%; min-width: 0; box-sizing: border-box;
  flex-direction: column; align-items: stretch; gap: 8px;
}
.mmc-piece-reference-head .mmc-tl-pool-summary,
.mmc-piece-reference-head .mmc-tl-pool-actions {
  display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%;
}
.mmc-piece-reference-head .mmc-tl-pool-summary .mmc-tl-pool-identity { flex: 0 0 auto; }
.mmc-piece-reference-head .mmc-tl-pool-summary .mmc-tl-pool-owners { flex: 1 1 0; }
.mmc-piece-reference-head .mmc-tl-pool-actions { flex-wrap: wrap; gap: 6px; }
.mmc-piece-reference-head .mmc-tl-pool-actions .mmc-tl-pool-group {
  flex-wrap: nowrap; padding-inline-start: 0; border: 0;
}
.mmc-piece-reference-head .mmc-tl-pool-actions .mmc-tl-pool-reference-options {
  flex-wrap: wrap;
}
.mmc-piece-reference-head .mmc-tl-pool-actions .mmc-tl-pool-group:not(:empty)
  ~ .mmc-tl-pool-group:not(:empty) {
  padding-inline-start: 8px; border-inline-start: 1px solid var(--mmc-line-2);
}
.mmc-piece-reference-head .mmc-tl-pool-group {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
  min-width: 0; max-width: 100%; box-sizing: border-box;
  padding-inline-start: 8px; border-inline-start: 1px solid var(--mmc-line-2);
}
.mmc-piece-reference-head .mmc-tl-pool-identity { padding-inline-start: 0; border: 0; }
.mmc-piece-reference-head .mmc-tl-pool-group:empty { display: none; }
.mmc-piece-reference-head .mmc-asset button {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 0; max-width: 100%; min-height: 24px; height: auto; padding: 3px 8px;
  box-sizing: border-box; border: 1px solid var(--mmc-line-2); border-radius: 999px;
  background: var(--mmc-surface); line-height: 1.4; white-space: normal; overflow-wrap: anywhere;
}
.mmc-piece-reference-head .mmc-asset button:hover { background: var(--mmc-surface-3); }
.mmc-piece-reference-head .mmc-asset button:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
.mmc-piece-reference-head .mmc-tl-pool-where {
  min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere;
}
.mmc-piece-reference-head .mmc-asset-handle { max-width: 100%; overflow-wrap: anywhere; }
.mmc-piece-reference-fields { width: 100%; margin-top: 0; }
.mmc-piece-reference-fields .mmc-cast-preset-label { white-space: normal; overflow-wrap: anywhere; }
.mmc-piece-reference-cast-note {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0;
  padding: 9px 10px; border: 1px solid var(--mmc-line); border-radius: 14px;
  background: var(--mmc-surface-2); color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.5;
}
.mmc-piece-reference-cast-copy { flex: 1 1 260px; min-width: 0; overflow-wrap: anywhere; }
.mmc-piece-reference-cast-actions { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; max-width: 100%; }
.mmc-piece-reference-cast-actions > button {
  min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere;
  height: auto; min-height: 28px; padding: 5px 9px; box-sizing: border-box;
  font-size: inherit; line-height: 1.4;
}
.mmc-tl-modal .mmc-piece-reference-extra-linked { border-radius: 14px; }
.mmc-tl-modal .mmc-piece-reference-extra-linked > .mmc-tl-section-head { border-radius: 14px; }
.mmc-tl-modal .mmc-piece-reference-extra-linked[data-open="true"] > .mmc-tl-section-head {
  border-radius: 14px 14px 0 0;
}
.mmc-tl-modal .mmc-piece-reference-extra-linked .mmc-tl-section-toggle { padding: 6px 9px; border-radius: 14px; }
.mmc-tl-modal .mmc-piece-reference-extra-linked .mmc-tl-section-copy { flex: 1; gap: 4px 6px; }
.mmc-tl-modal .mmc-piece-reference-extra-linked .mmc-tl-section-title {
  font-size: calc(11px * var(--mmc-type)); font-weight: 500; white-space: normal;
  overflow: visible; overflow-wrap: anywhere;
}
.mmc-tl-modal .mmc-piece-reference-extra-linked .mmc-tl-section-hint { white-space: normal; overflow-wrap: anywhere; }
.mmc-tl-modal .mmc-piece-reference-extra-linked > .mmc-tl-section-body { padding: 9px; }
.mmc-piece-reference-extra-linked .mmc-piece-reference-fields { border: 0; padding: 0; background: transparent; }
.mmc-tl-modal .mmc-piece-reference-extra:not(.mmc-piece-reference-extra-linked) {
  border: 0; border-radius: 0; background: transparent;
}
.mmc-tl-modal .mmc-piece-reference-extra:not(.mmc-piece-reference-extra-linked) > .mmc-tl-section-body { padding: 0; }
.mmc-piece-reference-extra-count {
  display: inline-flex; max-width: 100%; padding: 2px 6px;
  border: 1px solid var(--mmc-line-2); border-radius: 999px;
  color: var(--mmc-accent); font-size: calc(10px * var(--mmc-type)); line-height: 1.4;
  white-space: normal; overflow-wrap: anywhere;
}
.mmc-piece-reference-cast-note[hidden], .mmc-piece-reference-extra[hidden],
.mmc-piece-reference-extra-count[hidden], .mmc-piece-reference-extra > .mmc-tl-section-head[hidden] { display: none; }
@container (max-width: 1030px) {
  .mmc-tl-pool-references { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 650px) {
  .mmc-tl-pool-references { grid-template-columns: minmax(0, 1fr); }
}
.mmc-tl-pool-head { display: flex; gap: 10px; align-items: center; min-width: 0; }
.mmc-tl-pool-hint {
  font-size: calc(11px * var(--mmc-type)); color: var(--mmc-off); flex: 1; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-tl-pool-add { display: inline-flex; gap: 5px; align-items: center; }
.mmc-tl-pool-where { font-size: calc(11px * var(--mmc-type)); color: var(--mmc-dim); white-space: nowrap; }
/* The handle edits its citation; the file has its own action. */
.mmc-tl-pool-file-edit { font-size: calc(11px * var(--mmc-type)); }
.mmc-tl-pool-rename {
  display: grid; gap: 8px; box-sizing: border-box; padding: 12px;
  width: min(340px, calc(100vw - 16px)); min-width: 0;
}
.mmc-tl-pool-rename .mmc-pop-title { padding: 0; color: var(--mmc-strong); font-weight: 600; }
.mmc-tl-pool-rename input { width: 100%; min-width: 0; box-sizing: border-box; }
.mmc-tl-pool-rename-preview {
  color: var(--mmc-accent); font-size: calc(11px * var(--mmc-type)); overflow-wrap: anywhere;
}
.mmc-tl-pool-rename-preview.warn { color: var(--mmc-warn); }
.mmc-tl-pool-rename-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.mmc-tl-pool-cite {
  background: none; border: 0; padding: 0; font: inherit; cursor: pointer;
}
.mmc-tl-pool-cite:hover { text-decoration: underline; }
/* What the shelf's last scissors press ran into — a missing matte model,
   mostly. One line, the shelf's own red. */
.mmc-tl-pool-bad { font-size: calc(11px * var(--mmc-type)); color: var(--mmc-bad); }

/* The cast shelf sits between the pool and the bar, in a host of its own. The
   shelf itself is mounted from cast.js and wears the stylesheet next door,
   because the same shelf is mounted on the node face. */
.mmc-tl-cast { min-width: 0; }

.mmc-tl-bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.mmc-tl-modal .mmc-tl-summary-tools {
  display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px; min-width: 0;
}
.mmc-tl-modal .mmc-tl-summary-row {
  display: flex; gap: 8px 12px; align-items: center; flex-wrap: wrap; min-width: 0; max-width: 100%;
}
.mmc-tl-modal .mmc-tl-summary-row > .mmc-tl-total { margin-left: 0; }
.mmc-tl-modal .mmc-tl-summary-row > .mmc-tl-problem,
.mmc-tl-modal .mmc-tl-summary-row > .mmc-warn { max-width: 100%; overflow-wrap: anywhere; }
.mmc-tl-modal .mmc-tl-navigation {
  position: relative; display: flex; justify-content: flex-start; align-items: center;
  flex: 0 1 auto; min-width: 0; max-width: 100%; box-sizing: border-box; flex-wrap: wrap; gap: 8px;
}
.mmc-tl-modal .mmc-tl-navigation[hidden] { display: none; }
.mmc-tl-summary-row:not(:empty) + .mmc-tl-navigation { padding-inline-start: 15px; }
.mmc-tl-summary-row:not(:empty) + .mmc-tl-navigation::before,
.mmc-tl-navigation-divider {
  width: 2px; height: 24px; border-radius: 2px;
  background: var(--mmc-line-3); pointer-events: none;
}
.mmc-tl-summary-row:not(:empty) + .mmc-tl-navigation::before {
  content: ""; position: absolute; inset-inline-start: 0; top: 50%; transform: translateY(-50%);
}
.mmc-tl-lock-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; max-width: 100%; min-width: 0; }
.mmc-tl-navigation-divider { flex: none; margin-inline: 6px 5px; }
@media (max-width: 1100px) {
  .mmc-tl-modal .mmc-tl-summary-tools { flex-direction: column; align-items: flex-start; }
  .mmc-tl-summary-row:not(:empty) + .mmc-tl-navigation { padding-inline-start: 0; padding-top: 10px; }
  .mmc-tl-summary-row:not(:empty) + .mmc-tl-navigation::before {
    top: 0; transform: none; width: 32px; height: 2px;
  }
}
/* Match the input/navigation hairlines at the card strip's sound boundary. */
.mmc-tl-modal .mmc-tl-body > .mmc-snd { position: relative; padding-top: 14px; }
.mmc-tl-modal .mmc-tl-body > .mmc-snd::before {
  content: ""; position: absolute; height: 1px; left: 20px; right: 20px; top: 0;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--mmc-line) 60%, transparent) 12%,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 88%, transparent);
  pointer-events: none;
}
.mmc-tl-modal .mmc-tl-navigation .mmc-tl-jump,
.mmc-tl-modal .mmc-tl-navigation .mmc-tl-jump-select { max-width: 100%; }
@media (max-width: 640px) {
  .mmc-tl-navigation > .mmc-pill, .mmc-tl-lock-actions > .mmc-pill {
    min-width: 0; max-width: 100%; height: auto; min-height: var(--mmc-pill-h);
    box-sizing: border-box; flex-wrap: wrap; white-space: normal; padding: 6px 12px;
  }
  .mmc-tl-modal .mmc-tl-summary-row .mmc-tl-total { flex-wrap: wrap; margin-left: 0; }
}
.mmc-tl-jump { display: inline-flex; min-width: 0; position: relative; }
.mmc-tl-jump-select {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: var(--mmc-pill-h); max-width: 100%; box-sizing: border-box;
  padding: 0 14px; border: 1px solid var(--mmc-line); border-radius: 19px;
  background: var(--mmc-surface-2); color: var(--mmc-text); font: inherit;
  font-size: calc(13px * var(--mmc-type)); cursor: pointer;
}
.mmc-tl-jump-chevron { display: inline-flex; align-items: center; flex: none; }
.mmc-tl-jump-chevron svg {
  fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round;
}
@media (max-width: 640px) {
  .mmc-tl-modal .mmc-tl-navigation .mmc-tl-jump-select {
    height: auto; min-height: var(--mmc-pill-h); padding: 6px 12px; white-space: normal;
  }
  .mmc-tl-jump-select > span:first-child { min-width: 0; overflow-wrap: anywhere; }
}
.mmc-tl-jump-select:hover { border-color: var(--mmc-line-2); background: var(--mmc-surface-2); }
.mmc-tl-jump-select:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
/* The picker list is this pack's rounded popover, not the native select menu.
   Only this list scrolls, so long pieces keep every card reachable. */
.mmc-pop.mmc-tl-jump-menu {
  min-width: min(220px, calc(100vw - 24px)); max-width: calc(100vw - 24px);
  max-height: min(640px, calc(100dvh - 32px)); box-sizing: border-box;
  border-radius: 20px; padding: 6px; overflow-y: auto;
  scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-tl-jump-menu > .mmc-tl-jump-option {
  display: block; width: 100%; box-sizing: border-box; padding: 8px 12px;
  border: 0; border-radius: 12px; background: none; color: var(--mmc-text);
  font-family: inherit; font-size: calc(13px * var(--mmc-type)); text-align: left;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
}
.mmc-tl-jump-menu > .mmc-tl-jump-option:hover,
.mmc-tl-jump-menu > .mmc-tl-jump-option:focus-visible {
  background: var(--mmc-wash-2);
}
.mmc-tl-jump-menu > .mmc-tl-jump-option:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
.mmc-tl-jump-status {
  position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap;
}
.mmc-tl-card.mmc-tl-jump-target { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
/* The global stack, under the pill that counts it. Empty when there is none —
   and then it must take no room at all, or the bar and the strip sit a gap
   apart for a feature nobody used. */
.mmc-tl-loras:empty { display: none; }
.mmc-pill.on { border-color: var(--mmc-line-2); }
/* An accelerator that is doing something. Lit rather than merely outlined,
   because a render with one on is not a native render and that is worth seeing
   without reading the pill. */
.mmc-pill.accel-on { border-color: color-mix(in srgb, var(--mmc-role-motion) 45%, transparent); color: var(--mmc-role-motion); }
.mmc-pill.accel-on:hover:not(:disabled) { border-color: color-mix(in srgb, var(--mmc-role-motion) 70%, transparent); }
/* A lit stepper lights all the way through: the turbo lead-in's +/- are part
   of the same control as the number between them, and .mmc-step's own
   --mmc-text left them reading as two grey buttons flanking a blue value.
   Inherit, the rule .mmc-turbo-main and .mmc-turbo-pick already follow. The
   :not() keeps a stepper at the end of its range dim, which is the arrow
   saying it has nowhere left to go. */
.mmc-pill.accel-on .mmc-step:not(:disabled) { color: inherit; }
/* An architecture that is not settled yet. Dashed rather than coloured: this
   says "the output may not be good", which is a different statement from the
   accelerator blue's "this render is not native". */
.mmc-pill.mmc-experimental { border-style: dashed; border-color: color-mix(in srgb, var(--mmc-accent) 50%, transparent); }
.mmc-pill.mmc-experimental:hover:not(:disabled) { border-color: color-mix(in srgb, var(--mmc-accent) 80%, transparent); }
/* A sweep choice inside the dev popover: the same on/off reading as the turbo
   stops, on ordinary pills because the lists are of no fixed length. */
.mmc-pill[aria-pressed="true"] { border-color: color-mix(in srgb, var(--mmc-role-motion) 45%, transparent); color: var(--mmc-role-motion); }
/* The turbo switch: the seed pill's shape — one pill, a big half that throws
   it and a small half that picks what it throws. Both inherit the group's
   colour so the accelerator blue lights the whole pill, chevron included.
   The VDN-H3 switch (sampling.js) wears the same two classes: it is the same
   shape making the same kind of decision, and a second name would be a second
   place for the shape to drift. */
.mmc-turbo-main {
  display: flex; align-items: center; gap: 7px; height: 100%; padding: 0 2px 0 12px;
  background: none; border: 0; color: inherit; font-size: calc(13px * var(--mmc-type));
  font-family: inherit; cursor: pointer; white-space: nowrap;
}
.mmc-turbo-pick {
  display: flex; align-items: center; justify-content: center; width: 26px; color: inherit;
}
.mmc-pill.mmc-vdn { min-width: 0; max-width: 100%; box-sizing: border-box; }
.mmc-vdn > .mmc-turbo-main {
  justify-content: center; min-width: 0; padding: 0 8px; line-height: 1;
}
.mmc-vdn > .mmc-turbo-main > svg { display: block; flex: 0 0 16px; }
.mmc-vdn > .mmc-turbo-main > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.mmc-vdn > .mmc-turbo-pick { flex-shrink: 0; }
/* The turbo pill: the switch, then its quality stops and the lead-in, each
   behind a hairline. One pill holding three mutually exclusive answers, like
   the trim editor's track switch — three loose pills would read as independent
   toggles, and draft/med/good are one dial; and the switch that puts them there
   belongs in front of them, not two chips away. Lit in the accelerator blue,
   because that is the family it belongs to. The stops keep their own grey
   until pressed: the pill's colour says turbo is on, a stop's says which.

   This pill is the prototype the shared segmented pill (.mmc-pill-set, styles/
   editor.js) is drawn after. It keeps its own rules: it was right before there
   was a general one and nothing about it is up for negotiation with it. */
.mmc-pill.mmc-turbo-seg { gap: 0; padding: 0; overflow: hidden; }
.mmc-turbo-opt {
  display: flex; align-items: center; gap: 5px; height: 100%; padding: 0 12px;
  background: none; border: 0; border-left: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-size: calc(13px * var(--mmc-type)); font-family: inherit; cursor: pointer;
}
.mmc-turbo-opt:first-child { border-left: 0; }
.mmc-turbo-opt:hover { color: var(--mmc-text); }
.mmc-turbo-seg > .mmc-pill-seg { border-left: 1px solid var(--mmc-line); }
.mmc-turbo-opt[aria-pressed="true"] { background: color-mix(in srgb, var(--mmc-role-motion) 14%, transparent); color: var(--mmc-role-motion); }
.mmc-turbo-opt[aria-pressed="true"] .mmc-pill-sub { color: color-mix(in srgb, var(--mmc-role-motion) 75%, transparent); }
.mmc-tl-total { display: flex; gap: 8px; align-items: baseline; margin-left: auto; font-size: calc(13px * var(--mmc-type)); }
.mmc-tl-total span { color: var(--mmc-dim); }
.mmc-tl-total { flex-wrap: wrap; align-items: stretch; gap: 10px 20px; min-width: 0; }
.mmc-tl-summary-pill {
  position: relative; display: flex; align-items: center; flex-wrap: wrap;
  gap: 4px 6px; min-width: 0; max-width: 100%; box-sizing: border-box;
  padding: 5px 10px; border: 1px solid var(--mmc-line-2); border-radius: 999px;
  background: var(--mmc-surface-2); color: var(--mmc-text); cursor: default;
}
.mmc-tl-summary-pill > * { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.mmc-tl-summary-pill:not(.row-start)::before {
  content: ""; position: absolute; left: -11px; top: 50%; transform: translateY(-50%);
  width: 1px; height: 16px; background: var(--mmc-line-3); pointer-events: none;
}
.mmc-tl-summary-pill b { color: var(--mmc-text); }
.mmc-tl-summary-new b { color: var(--mmc-accent); }

/* Chained / one pass. A segmented control rather than two pills, because they
   are one choice with two answers and every other pill on this bar is a value
   you set independently. It leads the bar for the same reason: it is the one
   control that changes what all the others mean. */
.mmc-tl-render {
  display: flex; gap: 2px; padding: 2px; border-radius: 10px;
  background: var(--mmc-surface-3); border: 1px solid var(--mmc-line);
}
/* Laid out rather than left to the button's own centring, because the middle
   position is a span and an inline box would sit its text a couple of pixels
   above the two buttons' — which is exactly what it looked like. */
.mmc-tl-render-opt {
  display: flex; align-items: center; justify-content: center;
  height: calc(24px * var(--mmc-type)); padding: 0 10px; border: 0; border-radius: 8px; background: none;
  color: var(--mmc-dim); font-family: inherit; font-size: calc(12px * var(--mmc-type)); line-height: 1; cursor: pointer;
}
.mmc-tl-render-opt:hover { color: var(--mmc-text); }
.mmc-tl-render-opt.on { background: var(--mmc-surface); color: var(--mmc-text); }

/* A refusal compile.py would raise, said while the shots are still editable.
   Reads as a note rather than an alarm — the timeline is still saveable, and
   switching back to chained makes it correct again. */
.mmc-tl-problem {
  display: flex; gap: 8px; align-items: baseline;
  font-size: calc(11px * var(--mmc-type)); line-height: 1.4; color: var(--mmc-warn);
}
.mmc-tl-problem .mmc-note-key { color: inherit; opacity: .8; }

/* Laid out left to right and scrolled, not wrapped: a timeline that wraps onto
   a second line stops reading as time.
 *
 * Three rows shared by everything on it: the pass rails, the cards, and the
 * notes underneath. One grid rather than one height per column, because a rail
 * that only some columns have and a note that only one column carries used to
 * push their own cards up and down — cards ended up at three different heights
 * on the same strip. On the grid every rail sits on one line, every card top
 * and bottom on another, and a note under one pass moves nothing above it.
 * Columns are min-content so a card's set width is what sizes its column, and
 * a long note wraps into that width instead of stretching the pass to fit it.
 */
.mmc-tl-strip {
  position: relative;
  display: grid; grid-auto-flow: column; grid-auto-columns: min-content;
  grid-template-rows: auto 1fr auto; row-gap: 6px;
  margin-top: 12px;
  overflow-x: auto; padding-bottom: 10px; min-height: 190px;
  /* Never squeezed to make the modal fit. The body is a flex column that
     scrolls, and a child that may shrink is shrunk *before* the body scrolls
     — which left the strip a hundred pixels shorter than its cards, and since
     a horizontal scroller clips on the vertical too, that was a second
     scrollbar down the side of the strip with the cards' own buttons under
     it. The strip is as tall as its cards; the body scrolls. */
  flex: none;
}
/* The exception to base.js's no-scrollbar rule: off the end of this strip
   there is more, nothing else says so, and the hairline is the one thing a
   mouse-wheel user can drag. The pseudo-element has to be turned back on
   before it can be sized. */
.mmc-tl-strip { scrollbar-width: thin; scrollbar-color: var(--mmc-line) transparent; }
.mmc-tl-strip::-webkit-scrollbar { display: block; height: 6px; }
.mmc-tl-strip::-webkit-scrollbar-thumb { background: var(--mmc-line); border-radius: 3px; }
.mmc-tl-receiving-pass {
  grid-row: 1 / -1; display: grid; grid-template-rows: subgrid;
  grid-template-columns: calc(32px * var(--mmc-type)) min-content min-content;
  position: relative; isolation: isolate;
}
.mmc-tl-receiving-pass::before {
  content: ""; grid-area: 2 / 2 / 3 / 4; min-width: 0;
  margin: 2px 0 0 -2px; border: 1px solid var(--mmc-line); border-radius: 18px;
  background: color-mix(in srgb, var(--mmc-surface-2) 45%, transparent);
  pointer-events: none; z-index: -1;
}
.mmc-tl-receiving-pass > .mmc-tl-seam { grid-column: 2; padding-top: 6px; }
.mmc-tl-receiving-pass > .mmc-tl-pass { grid-column: 3; }
.mmc-tl-seam-link {
  grid-area: 2 / 1; align-self: center; justify-self: center;
  display: flex; flex-direction: column; align-items: center; gap: 3px;
  color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type));
}
.mmc-tl-seam-link.adjacent { color: var(--mmc-accent); }
/* The cards row, which is all a seam or the add button occupies: they have no
   rail above them and nothing to say underneath. */
.mmc-tl-seam, .mmc-tl-add { grid-row: 2; }
.mmc-tl-card {
  flex: 0 0 auto; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 8px;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line);
  border-radius: 14px; padding: 12px; font-size: calc(12px * var(--mmc-type)); cursor: default;
}
.mmc-tl-card:hover { border-color: var(--mmc-line-2); }
.mmc-tl-card-head { display: flex; align-items: center; gap: 8px; }
.mmc-tl-card-head > .mmc-pill:is(.mmc-tl-card-compiled, .mmc-card-history-button, .mmc-tl-card-density-button) {
  display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
  flex: 0 0 24px; width: 24px; height: 24px; min-width: 24px; min-height: 24px;
  padding: 0; gap: 0; border-radius: 50%;
  border-color: color-mix(in srgb, var(--mmc-accent) 36%, var(--mmc-line));
  background: transparent; color: var(--mmc-accent);
}
.mmc-tl-card-head > .mmc-pill:is(.mmc-tl-card-compiled, .mmc-card-history-button, .mmc-tl-card-density-button):hover:not(:disabled) {
  background: color-mix(in srgb, var(--mmc-accent) 12%, var(--mmc-surface));
  border-color: var(--mmc-accent);
}
.mmc-tl-card-head > .mmc-pill:is(.mmc-tl-card-compiled, .mmc-card-history-button) > svg { width: 13px; height: 13px; }
.mmc-tl-card-head > .mmc-tl-card-density-button[hidden] { display: none; }
.mmc-tl-card-head > .mmc-pill.mmc-tl-card-density-button[aria-pressed="true"] {
  background: color-mix(in srgb, var(--mmc-accent) 14%, var(--mmc-surface));
}
@media (prefers-reduced-motion: no-preference) {
  .mmc-tl-card-head > .mmc-tl-card-density-button { transition: background-color 150ms ease, scale 150ms ease; }
  .mmc-tl-card-head > .mmc-tl-card-density-button:active { scale: .9; }
}
/* The view label uses the old seconds lane. Only its text may ellipsize;
   the ordinal, model route and explicit lock keep their own hitboxes. */
.mmc-tl-card-name { flex: 1 1 0; min-width: 0; display: flex; }
.mmc-tl-card-name-button,
.mmc-tl-card-name-input {
  box-sizing: border-box; width: 100%; min-width: 0;
  font: inherit; font-weight: 500; color: var(--mmc-text); text-align: left;
}
.mmc-tl-card-name-button {
  border: 0; background: none; padding: 0; cursor: text;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mmc-tl-card-name-button:hover { color: var(--mmc-accent); }
.mmc-tl-card-name-button:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 3px; border-radius: 4px;
}
.mmc-tl-card-name-input {
  border: 1px solid var(--mmc-accent); border-radius: 6px;
  background: var(--mmc-surface); padding: 2px 4px; outline: none;
}
.mmc-tl-index {
  width: calc(20px * var(--mmc-type)); height: calc(20px * var(--mmc-type)); border-radius: 50%;
  background: var(--mmc-accent); color: var(--mmc-on-accent); cursor: default;
  display: flex; align-items: center; justify-content: center; font-size: calc(11px * var(--mmc-type)); flex: 0 0 auto;
}
.mmc-tl-dur { color: var(--mmc-text); font-weight: 500; }
.mmc-tl-mode { color: var(--mmc-accent); font-size: calc(11px * var(--mmc-type)); margin-left: auto; }
.mmc-tl-card-prompt {
  /* Do not absorb the shared strip's spare height. Preview aspect ratios may
     change card height, but the facts and controls above them stay in place. */
  flex: 0 0 auto; color: var(--mmc-text); line-height: 1.45; overflow: hidden;
  display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical;
}
.mmc-tl-card-prompt.empty { color: var(--mmc-off); font-style: italic; }
/* The card keeps showing the typed sentence because that is what the shot is
   recognised by — dimmed, because it is not what the shot queues. */
.mmc-tl-card-prompt.superseded { opacity: .42; }
/* Segment cards show one exact input count, never a prompt excerpt. Clip
   filenames retain their separate existing prompt/name presentation. */
.mmc-tl-card-count {
  display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 2px 8px;
  flex: 0 0 auto; min-width: 0; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.45; white-space: nowrap;
  text-align: center; contain: inline-size;
}
.mmc-tl-card-count > span { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
/* Reference counts must not compete with non-shrinking take/repair badges.
   On a narrow card that gave CJK labels only one character of room. */
.mmc-tl-card-refs {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  display: flex; align-items: center; justify-content: flex-end; gap: 8px;
  text-align: right; white-space: nowrap;
}
.mmc-tl-card .mmc-tl-card-refs > .mmc-tl-dur {
  flex: none; font-size: calc(12px * var(--mmc-type));
}
/* Generated cards keep the three facts in one bounded row. Long CJK frame
   labels wrap inside their own fact; the two opaque separators stay inert. */
.mmc-tl-card:not(.clip) .mmc-tl-card-refs { flex-wrap: wrap; gap: 4px 0; min-width: 0; }
.mmc-tl-card:not(.mmc-tl-clip) > .mmc-tl-card-refs { justify-content: center; text-align: center; }
.mmc-tl-card-frame-fact {
  flex: 0 1 auto; min-width: 0; white-space: normal; overflow-wrap: anywhere;
  line-height: 1.35;
}
.mmc-tl-generation-time { display: inline-flex; align-items: center; gap: 4px; flex: none; font-variant-numeric: tabular-nums; }
.mmc-tl-card-pass-done {
  color: var(--mmc-role-motion); flex: none;
}
.mmc-tl-card-pass-badge {
  display: inline-block; padding: 2px 6px; border-radius: 999px; line-height: 1.2;
  background: color-mix(in srgb, var(--mmc-role-motion) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--mmc-role-motion) 28%, transparent);
}
.mmc-tl-card-frame-fact, .mmc-tl-card-frame-fact + .mmc-tl-dur,
.mmc-tl-card-pass-done + .mmc-tl-card-pass-done, .mmc-tl-card-pass-done + .mmc-tl-card-ref-count {
  position: relative; padding-left: 8px; margin-left: 8px;
}
.mmc-tl-card-frame-fact::before, .mmc-tl-card-frame-fact + .mmc-tl-dur::before,
.mmc-tl-card-pass-done + .mmc-tl-card-pass-done::before, .mmc-tl-card-pass-done + .mmc-tl-card-ref-count::before {
  content: ""; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 1px; height: 12px; background: var(--mmc-line-3); pointer-events: none;
}
.mmc-tl-card-generation-times {
  display: flex; flex-wrap: wrap; justify-content: center; align-items: center;
  gap: 5px 0; min-width: 0; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.4;
}
.mmc-tl-card-generation-times > .mmc-tl-generation-time {
  flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere;
}
.mmc-tl-card-generation-times > .mmc-tl-generation-time + .mmc-tl-generation-time {
  position: relative; padding-left: 8px; margin-left: 8px;
}
.mmc-tl-card-generation-times > .mmc-tl-generation-time + .mmc-tl-generation-time::before {
  content: ""; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 1px; height: 12px; background: var(--mmc-line-3); pointer-events: none;
}
.mmc-tl-card-meta {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
}
.mmc-tl-card-meta > span { min-width: 0; overflow-wrap: anywhere; }
/* Caption facts and the full-width status row share the card's center line. */
.mmc-tl-card:not(.mmc-tl-clip) > .mmc-tl-card-meta {
  justify-content: center; text-align: center;
}
/* Keep take/repair states on one centered row, even when a switch changes
   label or a conditional badge is absent. */
.mmc-tl-card-status {
  display: flex; align-items: center; justify-content: center;
  flex-wrap: nowrap; gap: 6px; width: 100%;
  min-width: 0;
}
.mmc-tl-card-status > * {
  flex: none; margin: 0; min-height: calc(20px * var(--mmc-type)); box-sizing: border-box;
}
.mmc-tl-card-status > .mmc-tl-card-state { margin-left: 0; margin-right: 0; }
.mmc-tl-card-status > .mmc-tl-card-motion,
.mmc-tl-card-status > .mmc-tl-card-face { margin-left: 0; }
.mmc-tl-card:has(.mmc-tl-card-status > .mmc-tl-card-state):has(.mmc-tl-card-status > .mmc-tl-card-motion) {
  min-width: calc(62px + 202px * var(--mmc-type));
}
.mmc-tl-card:has(.mmc-tl-card-status > .mmc-tl-card-state):has(.mmc-tl-card-status > .mmc-tl-card-face) {
  min-width: calc(62px + 252px * var(--mmc-type));
}
/* The existing seed control, sized for the strip rather than a modal's full
   sampler row. Short shots and larger text still need space for its buttons;
   long seed values scroll inside the editable input, never over the footer. */
/* Insets do not scale with text. Keep them outside the multiplier so a short
   card still fits translated mode labels at the smallest supported type. */
.mmc-tl-card:has(> .mmc-tl-card-seed) { min-width: calc(26px + 170px * var(--mmc-type)); }
/* Short generated shots still need one readable refs/FPS/seconds line at
   enlarged CJK type. This text-only minimum does not depend on preview aspect
   or source media; longer/unbounded labels retain their bounded wrap fallback. */
.mmc-tl-card:not(.clip):has(> .mmc-tl-card-refs > .mmc-tl-card-frame-fact):has(> .mmc-tl-card-seed) {
  min-width: calc(58px + 300px * var(--mmc-type));
}
.mmc-tl-card-seed {
  display: flex; align-items: center; justify-content: center; flex-wrap: wrap;
  gap: 6px; min-width: 0;
}
.mmc-tl-card-guide-tools {
  display: inline-flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 4px;
  min-inline-size: 0; max-inline-size: 100%;
}
.mmc-tl-card-guide-tools .mmc-aligned-guide-controls {
  margin: 0; gap: 4px; min-inline-size: 0; max-inline-size: 100%;
}
.mmc-tl-card-guide-tools:has(> .mmc-tl-card-guide-source) {
  flex: 1 1 100%; gap: 3px 6px;
}
.mmc-tl-card-guide-tools:has(> .mmc-tl-card-guide-source) > .mmc-aligned-guide-controls {
  gap: 0; flex-wrap: nowrap;
}
.mmc-tl-card-guide-tools:has(> .mmc-tl-card-guide-source) :is(.mmc-aligned-guide-controls > .mmc-pill, .mmc-guide-binding > .mmc-aligned-guide-active, .mmc-hunter-trigger) {
  padding-inline: calc(4px * var(--mmc-type)); gap: 3px;
}
.mmc-tl-card-guide-tools .mmc-aligned-guide-active:not(:last-child) {
  border-start-end-radius: 0; border-end-end-radius: 0;
}
.mmc-tl-card-guide-tools .mmc-guide-binding:not(:last-child) > .mmc-guide-remove {
  border-start-end-radius:0; border-end-end-radius:0;
}
.mmc-tl-card-guide-tools .mmc-guide-binding + .mmc-pill {
  border-start-start-radius: 0; border-end-start-radius: 0; border-inline-start: 0;
}
.mmc-tl-card-guide-source {
  flex: 0 1 100%; min-inline-size: 0; max-inline-size: 100%; text-align: center;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden; overflow-wrap: anywhere; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); line-height: 1.35;
}
.mmc-tl-card-recovery {
  display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 3px;
  min-width: 0; max-width: 100%;
}
.mmc-tl-card-seed-pair {
  display: flex; align-items: center; justify-content: center; flex-wrap: wrap;
  flex: 0 0 calc(100% + 12px); gap: 4px; margin-inline: -6px; min-width: 0; contain: inline-size;
}
.mmc-tl-card-seed-pair > .mmc-card-globals-control { flex: 0 1 auto; min-width: 0; }
.mmc-tl-card-seed-pair > .mmc-segment-seed { flex: 0 1 auto; }
.mmc-tl-card-seed-pair .mmc-card-globals-edit { white-space: nowrap; flex: 0 0 auto; }
.mmc-tl-card-recovery > button.mmc-tl-restore-seed,
.mmc-tl-card-recovery > button.mmc-tl-restore-settings,
.mmc-tl-card > .mmc-seam-pin-actions > .mmc-pill {
  flex: none; min-height: calc(24px * var(--mmc-type)); padding: 3px 12px;
  font-family: inherit; font-size: calc(10px * var(--mmc-type)); line-height: 1.3;
  white-space: nowrap;
}
.mmc-tl-card-recovery > .mmc-tl-restore-settings.armed {
  --mmc-card-confirm: #47a46b;
  color: color-mix(in oklab, var(--mmc-card-confirm) 45%, var(--mmc-ink));
  background: color-mix(in srgb, var(--mmc-card-confirm) 16%, var(--mmc-surface));
  border-color: color-mix(in srgb, var(--mmc-card-confirm) 62%, var(--mmc-line));
}
.mmc-tl-card-recovery > .mmc-tl-restore-settings.restoring:disabled {
  opacity: 1; cursor: progress; color: var(--mmc-ink);
  background: color-mix(in srgb, #74ae9d 12%, var(--mmc-surface));
  border-color: color-mix(in srgb, #74ae9d 48%, var(--mmc-line));
}
.mmc-tl-card-recovery > :is(.mmc-tl-restore-settings, .mmc-tl-restore-seed).restored:disabled {
  opacity: 1; color: color-mix(in oklab, #82cda5 70%, var(--mmc-ink));
  background: color-mix(in srgb, #47a46b 12%, var(--mmc-surface));
  border-color: color-mix(in srgb, #47a46b 50%, var(--mmc-line));
  cursor: default;
}
.mmc-restore-orbit {
  display: inline-block; position: relative; width: 13px; height: 13px;
  border-radius: 50%; animation: mmc-restore-orbit 1s linear infinite;
}
.mmc-restore-orbit::before {
  content: ""; position: absolute; inset: 0; border-radius: inherit;
  background: conic-gradient(from 0deg, transparent 15%, #8ac5b080 65%, #b4e4d4);
  mask: radial-gradient(transparent 48%, #000 55%); filter: blur(.25px);
}
.mmc-restore-orbit::after {
  content: ""; position: absolute; top: 0; left: 5px; width: 3px; height: 3px;
  border-radius: 50%; background: #d1f1e5; box-shadow: 0 0 3px #8ac5b090;
}
@keyframes mmc-restore-orbit { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .mmc-restore-orbit { animation: none; } }
.mmc-tl-card-seed:has(.mmc-card-action-confirm) .mmc-tl-card-recovery > :is(.mmc-tl-restore-seed, .mmc-tl-restore-settings) { visibility: hidden; }
.mmc-segment-seed { position: relative; }
.mmc-segment-seed > .mmc-step { position: static; }
.mmc-card-globals-control {
  display: inline-flex; align-items: stretch; flex: none; max-width: 100%; box-sizing: border-box;
  border: 1px solid var(--mmc-line); border-radius: 999px; background: var(--mmc-surface);
}
.mmc-card-globals-control > button {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  min-height: calc(26px * var(--mmc-type)); padding: 0 8px; border: 0;
  font: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.3; color: var(--mmc-dim);
  background: none; cursor: pointer;
}
.mmc-card-globals-control > .mmc-card-globals-edit {
  min-width: 0; color: var(--mmc-text); border-start-start-radius: 999px; border-end-start-radius: 999px;
  white-space: normal; overflow-wrap: anywhere;
}
.mmc-card-globals-edit svg { flex: none; }
.mmc-card-globals-control > .mmc-card-globals-toggle {
  flex: none; min-width: calc(40px * var(--mmc-type)); border-inline-start: 1px solid var(--mmc-line);
  border-start-end-radius: 999px; border-end-end-radius: 999px;
}
.mmc-card-globals-control > button:hover { color: var(--mmc-strong); background: var(--mmc-surface-3); }
.mmc-card-globals-control > .mmc-card-globals-toggle[aria-pressed="true"] {
  background: color-mix(in srgb, var(--mmc-accent) 19%, var(--mmc-surface));
  color: var(--mmc-accent); font-weight: 600;
}
.mmc-card-globals-control > button:focus-visible,
.mmc-card-globals-action:focus-visible {
  outline: 2px solid var(--mmc-blue); outline-offset: -2px;
}
.mmc-overlay.mmc-card-globals-overlay {
  box-sizing: border-box; padding: clamp(10px, 3vw, 32px); overflow-y: auto; align-items: flex-start;
}
.mmc-modal.mmc-card-globals-dialog {
  flex: none; box-sizing: border-box; margin: auto; width: min(1680px, 100%);
  height: auto; max-height: none; overflow: visible;
}
.mmc-card-globals-dialog .mmc-modal-head { gap: 12px; align-items: center; flex-wrap: wrap; }
.mmc-card-globals-dialog .mmc-modal-head h2 {
  margin: 0; font-size: calc(17px * var(--mmc-type)); color: var(--mmc-strong);
}
.mmc-card-globals-dialog .mmc-close { flex: none; display: grid; place-items: center; }
.mmc-card-globals-number, .mmc-card-globals-hint {
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); line-height: 1.5;
}
.mmc-card-globals-body {
  display: flex; flex-direction: column; gap: 8px; padding: 14px 24px 20px;
}
.mmc-card-globals-hint { margin: 0; }
.mmc-card-globals-fields {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 10px;
}
.mmc-card-globals-field {
  min-width: 0; display: grid; align-content: start; gap: 10px; padding: 14px;
  border: 1px solid var(--mmc-line); border-radius: 13px; background: var(--mmc-surface-2);
}
.mmc-card-globals-field.prompt { grid-column: 1 / -1; }
.mmc-card-globals-field-head {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
  color: var(--mmc-strong); font-size: calc(13px * var(--mmc-type)); font-weight: 600;
}
.mmc-card-globals-field-head > span { min-width: 0; overflow-wrap: anywhere; }
.mmc-card-globals-field-actions {
  display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap;
  gap: 6px; min-width: 0; max-width: 100%; margin-left: auto;
}
.mmc-card-globals-action.mmc-card-globals-na.armed {
  color: var(--mmc-warn, #e08b83);
  border-color: color-mix(in srgb, var(--mmc-warn, #e08b83) 45%, transparent);
  background: color-mix(in srgb, var(--mmc-warn, #e08b83) 12%, var(--mmc-surface));
  max-width: 100%; white-space: normal; overflow-wrap: anywhere;
}
.mmc-card-globals-audio-undo {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
}
.mmc-card-globals-audio-undo[hidden] { display: none; }
.mmc-card-globals-dialog .mmc-card-globals-field > .mmc-prompt {
  box-sizing: border-box; min-width: 0; min-height: calc(190px * var(--mmc-type)); max-height: none;
  overflow: visible; overflow-wrap: anywhere; padding: 9px 10px; border: 1px solid var(--mmc-line);
  border-radius: 9px; background: var(--mmc-surface); font-size: calc(13px * var(--mmc-type));
}
.mmc-card-globals-dialog .mmc-card-globals-field.prompt > .mmc-prompt { min-height: calc(280px * var(--mmc-type)); }
.mmc-card-globals-dialog .mmc-card-globals-field > .mmc-prompt:focus { border-color: var(--mmc-blue); }
.mmc-card-globals-footer, .mmc-card-globals-footer-actions {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
}
.mmc-card-globals-footer { justify-content: space-between; padding: 12px 24px 16px; border-top: 1px solid var(--mmc-line); }
.mmc-card-globals-footer-actions { margin-inline-start: auto; }
.mmc-card-globals-action {
  min-height: calc(30px * var(--mmc-type)); padding: 3px 12px; border: 1px solid var(--mmc-line);
  border-radius: 999px; background: var(--mmc-surface-2); color: var(--mmc-text); cursor: pointer;
  font: inherit; font-size: calc(12px * var(--mmc-type));
}
.mmc-card-globals-action.primary { background: var(--mmc-ink); color: var(--mmc-on-ink); font-weight: 600; }
.mmc-card-globals-action:disabled { opacity: .45; cursor: default; }
@media (max-width: 640px) {
  .mmc-card-globals-fields { grid-template-columns: minmax(0, 1fr); }
  .mmc-card-globals-dialog .mmc-modal-head, .mmc-card-globals-body, .mmc-card-globals-footer {
    padding-inline: 14px;
  }
}
.mmc-tl-card-seed .mmc-pill {
  box-sizing: border-box; max-width: 100%; min-width: 0;
  height: calc(28px * var(--mmc-type)); padding: 0 4px; position: relative;
}
.mmc-tl-card-seed .mmc-aligned-guide-controls :is(.mmc-aligned-guide-active, .mmc-guide-remove),
.mmc-tl-card-seed .mmc-aligned-guide-controls > .mmc-pill {
  min-height: calc(26px * var(--mmc-type)); height: auto; padding-inline: calc(9px * var(--mmc-type));
  font-size: calc(11px * var(--mmc-type)); font-weight: 500; line-height: 1.3;
}
.mmc-tl-card-seed .mmc-guide-binding > button.mmc-guide-remove { padding-inline: 4px; }
.mmc-tl-card-seed .mmc-step {
  flex: none; width: calc(22px * var(--mmc-type)); height: calc(26px * var(--mmc-type));
  position: static; font-family: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.3;
}
.mmc-tl-card-seed .mmc-seed-input {
  min-width: 0; flex-shrink: 1; font-size: calc(11px * var(--mmc-type));
}
.mmc-tl-card-seed .mmc-seed-mode { flex: none; }
.mmc-tl-card-seed .mmc-seed-apply { width: auto; padding-inline: 8px; white-space: nowrap; }
.mmc-tl-card-seed .mmc-seed-apply[hidden] { display: none; }
.mmc-segment-seed:has(> .mmc-card-action-confirm) > :not(.mmc-card-action-confirm),
.mmc-segment-seed .mmc-card-action-confirm > .mmc-seed-apply-label { visibility: hidden; }
.mmc-segment-seed .mmc-seed-confirm,
.mmc-tl-duplicate-confirm {
  position: absolute; inset-inline-end: 0; top: 0; z-index: 1; box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center;
  width: max-content; min-width: 100%; height: 100%; padding: 0 8px;
  font-family: inherit; font-size: calc(11px * var(--mmc-type)); font-weight: 400; line-height: 1.3;
  white-space: nowrap; border-radius: 999px;
}
.mmc-segment-seed .mmc-seed-confirm,
.mmc-tl-card .mmc-tl-duplicate-confirm {
  --mmc-card-confirm: #47a46b;
  color: color-mix(in oklab, var(--mmc-card-confirm) 45%, var(--mmc-ink));
  background: color-mix(in srgb, var(--mmc-card-confirm) 16%, var(--mmc-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mmc-card-confirm) 62%, var(--mmc-line));
}
.mmc-card-action-confirm:focus-visible > :is(.mmc-seed-confirm, .mmc-tl-duplicate-confirm) {
  outline: 2px solid var(--mmc-blue); outline-offset: -2px;
}
/* This shot's half of the face pass, and its motion fix. Unlit while the shot
   is opted out, so a strip tells you at a glance which cards are being
   repaired. */
.mmc-tl-card-face, .mmc-tl-card-motion {
  border: 0; padding: 1px 6px; border-radius: 6px; cursor: pointer;
  background: var(--mmc-surface-3); color: var(--mmc-dim);
  font-size: calc(10px * var(--mmc-type)); font-family: inherit; margin-left: auto;
  /* Badges wrap as whole controls; their labels neither shrink nor break. */
  flex: none; white-space: nowrap;
}
.mmc-tl-card-face.on, .mmc-tl-card-motion.on { background: color-mix(in srgb, var(--mmc-blue) 18%, transparent); color: var(--mmc-blue); }
.mmc-tl-card-face:hover, .mmc-tl-card-motion:hover { filter: brightness(1.25); }
.mmc-tl-card-motion[aria-disabled="true"] { cursor: not-allowed; filter: none; }
/* Both repair controls use identical outline-pill geometry in either state. */
.mmc-tl-card-motion, .mmc-tl-card-face {
  min-height: calc(20px * var(--mmc-type)); box-sizing: border-box;
  border: 1px solid var(--mmc-line-2); border-radius: 999px; padding: 2px 8px;
}
.mmc-tl-card-motion.on, .mmc-tl-card-face.on { border-color: var(--mmc-blue); }
/* Keep edit tools and move/delete actions on separate rows. */
.mmc-tl-card-foot {
  display: flex; flex-direction: column; align-items: flex-end; gap: 6px; min-width: 0;
}
.mmc-tl-card-foot-generated { align-items: center; }
.mmc-tl-card-foot-generated > :is(.mmc-tl-card-transport, .mmc-tl-card-edit-tools) { margin-inline: 0; }
.mmc-tl-card-foot-generated > .mmc-tl-card-transport { justify-content: center; }
/* The confirmation floats into the neighbouring controls' reserved space.
   The card and the original click target stay the same size. */
.mmc-tl-card-transport > .mmc-asset-x { position: relative; overflow: visible; }
.mmc-tl-remove-confirm {
  position: absolute; inset-inline-end: 0; top: 0; box-sizing: border-box;
  height: 100%; min-width: 100%; padding: 0 calc(6px * var(--mmc-type));
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--mmc-warn); font-size: calc(11px * var(--mmc-type)); white-space: nowrap;
  border: 1px solid color-mix(in srgb, var(--mmc-warn) 40%, transparent); border-radius: 999px;
  background: color-mix(in srgb, var(--mmc-warn) 10%, var(--mmc-surface-3));
  touch-action: manipulation;
}
.mmc-tl-card-transport:has(> .mmc-asset-x.armed) > .mmc-ghost { visibility: hidden; }
.mmc-tl-card-transport > .mmc-ghost.mmc-card-action-confirm { position: relative; z-index: 1; }
.mmc-tl-card-transport:has(> .mmc-card-action-confirm) > :not(.mmc-card-action-confirm) { visibility: hidden; }
.mmc-tl-edit {
  height: calc(26px * var(--mmc-type)); padding: 0 12px; border-radius: 8px; background: var(--mmc-surface-3);
  border: 0; color: var(--mmc-text); font-size: calc(12px * var(--mmc-type)); font-family: inherit; cursor: pointer;
  margin-right: auto;
}
.mmc-tl-edit:hover { background: var(--mmc-surface-3); }
/* A clip card has two of them, Trim and Crop, side by side on the left; the
   gap that pushes the rest right belongs after the last one. Lit when set,
   the way the sound button is. */
.mmc-tl-edit + .mmc-tl-edit { margin-left: 6px; }
.mmc-tl-edit:has(+ .mmc-tl-edit) { margin-right: 0; }
.mmc-tl-edit.on { box-shadow: inset 0 0 0 1px var(--mmc-blue); }
/* Generated and supplied-clip editing actions share one roomy pill. Labels
   may wrap inside their own segment at large type rather than being clipped. */
.mmc-tl-card-edit-tools {
  display: inline-flex; align-items: stretch; flex: none; max-width: 100%; box-sizing: border-box;
  margin-left: auto; border: 1px solid var(--mmc-line-2); border-radius: 999px;
  overflow: hidden; background: var(--mmc-surface-3);
}
.mmc-tl-card-edit-tools > .mmc-tl-edit {
  flex: 0 1 auto; min-width: 0; margin: 0; padding: 0 calc(9px * var(--mmc-type));
  height: auto; min-height: calc(26px * var(--mmc-type)); line-height: 1.3;
  border-radius: 0; background: none; white-space: normal; overflow-wrap: anywhere;
}
/* Reuse the Card label's existing typography for either card kind. */
.mmc-tl-card-edit-tools > .mmc-tl-edit,
.mmc-tl-card-seed .mmc-seed-mode {
  font-family: inherit; font-size: calc(11px * var(--mmc-type));
}
.mmc-tl-card-edit-tools > .mmc-tl-edit.mmc-tl-card-edit-action {
  color: var(--mmc-accent); font-weight: 600;
}
.mmc-tl-card-edit-tools > .mmc-tl-edit + .mmc-tl-edit {
  margin-left: 0; border-left: 1px solid var(--mmc-line-2);
}
.mmc-tl-card-edit-tools > .mmc-tl-edit:hover { background: var(--mmc-wash); }
.mmc-tl-card-edit-tools > .mmc-tl-edit:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: -2px;
}
.mmc-tl-card-transport {
  display: inline-flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 4px;
  min-height: calc(26px * var(--mmc-type)); max-width: 100%; margin-left: auto;
}
.mmc-tl-card-foot .mmc-ghost { padding: 0 4px; font-size: calc(12px * var(--mmc-type)); }
.mmc-tl-card-transport > .mmc-ghost,
.mmc-tl-card-transport > .mmc-asset-x {
  display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto;
  width: calc(26px * var(--mmc-type)); height: calc(26px * var(--mmc-type));
  padding: 0; box-sizing: border-box; line-height: 1;
}
.mmc-tl-clip-sound.on { color: var(--mmc-bad); }
/* Only the unarmed remove glyph changes colour; its confirmation stays intact. */
.mmc-tl-card-transport > .mmc-asset-x:not(.armed) { color: var(--mmc-warn); }
.mmc-tl-card-foot button:disabled { opacity: .3; cursor: not-allowed; }

/* The seam between two cards. It is a control, so it is wide enough to hit. */
.mmc-tl-join {
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  background: none; border: 0; color: var(--mmc-off); cursor: pointer;
  font-family: inherit; font-size: calc(10px * var(--mmc-type)); line-height: 1.25; padding: 4px 2px;
  border-radius: 8px;
}
.mmc-tl-join span:first-child { font-size: calc(15px * var(--mmc-type)); line-height: 1; }
.mmc-tl-join:hover:not(:disabled) { color: var(--mmc-text); background: var(--mmc-surface-2); }
.mmc-tl-join.on { color: var(--mmc-accent); }
.mmc-tl-join:disabled { cursor: not-allowed; opacity: .5; }

/* Picture above, sound below — the two switches on one seam. Stacked rather
   than side by side so the seam stays as narrow as it was.
 *
 * The cards start 6px into their enclosure; 14px puts these controls 8px below
 * their top edge. Keep the same total vertical padding so the shared strip's
 * height and scrollbar stay put when the controls move up. */
.mmc-tl-seam {
  width: 78px; box-sizing: border-box; padding: 14px 3px 52px;
  display: flex; flex-direction: column; align-items: stretch; gap: 8px;
}
/* A source/blend pair is one shared-options group; storyboard is independent.
   Empty optional groups are never rendered, so they cannot leave ghost rules. */
.mmc-tl-seam-group { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.mmc-tl-seam-group + .mmc-tl-seam-group { border-top: 1px solid var(--mmc-line); padding-top: 8px; }
.mmc-tl-seam-controls {
  display: flex; flex-direction: column; gap: 8px; min-width: 0;
  padding: 7px 8px; border: 1px solid var(--mmc-line-2); border-radius: 12px;
  background: var(--mmc-surface);
}
.mmc-tl-seam-group + .mmc-tl-seam-controls { margin-top: 6px; }
.mmc-tl-seam-controls:empty { display: none; }
.mmc-tl-seam-controls > .mmc-tl-join-merge {
  border-top: 1px solid var(--mmc-line); padding-top: 8px;
}
.mmc-tl-seam-group > .mmc-tl-join { padding: 4px 2px; min-width: 0; overflow-wrap: anywhere; }
.mmc-tl-seam-group > .mmc-tl-join:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 1px; }
.mmc-tl-seam.has-settings-summary { width: calc(144px * var(--mmc-type)); flex-shrink: 0; }
.mmc-tl-seam > .mmc-tl-seam-settings {
  align-items: stretch; gap: 0; padding: 0 9px 3px;
  border: 1px solid var(--mmc-line-2); border-radius: 12px; background: var(--mmc-surface);
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); text-align: center;
  white-space: normal; word-break: keep-all; overflow-wrap: break-word;
}
.mmc-tl-seam-settings:hover:not(:disabled), .mmc-tl-seam-settings:focus-visible { border-color: var(--mmc-accent); }
.mmc-tl-join.mmc-tl-seam-settings span { font-size: inherit; line-height: 1.35; }
.mmc-tl-seam-settings > .mmc-tl-seam-settings-head {
  display: flex; align-items: center; justify-content: center; gap: 5px;
  padding: 8px 0; font-weight: 600; color: var(--mmc-text);
}
.mmc-tl-seam-settings-head svg { flex: none; }
.mmc-tl-seam-settings > .mmc-tl-seam-state { padding: 0 0 7px; font-weight: 600; }
.mmc-tl-seam-settings > .mmc-tl-seam-state.active { color: var(--mmc-accent); }
.mmc-tl-seam-settings > .mmc-tl-seam-setting {
  display: flex; flex-direction: column; align-items: center; gap: 3px;
  min-width: 0; padding: 7px 0; border-top: 1px solid var(--mmc-line);
}
.mmc-tl-join.mmc-tl-seam-settings .mmc-tl-seam-setting-label {
  color: var(--mmc-dim); font-weight: 400; font-size: calc(10px * var(--mmc-type));
}
.mmc-tl-seam-settings .mmc-tl-seam-setting-value { color: var(--mmc-text); font-weight: 600; }
.mmc-tl-seam-setting.active > .mmc-tl-seam-setting-value { color: var(--mmc-accent); }
.mmc-tl-seam-setting.off > .mmc-tl-seam-setting-value { color: var(--mmc-dim); font-weight: 400; }
.mmc-tl-seam-setting.waiting > .mmc-tl-seam-setting-value { color: var(--mmc-dim); }
.mmc-seam-basic { display: grid; align-content: start; gap: 6px; min-width: 0; }
.mmc-seam-context-fields { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,230px),1fr)); gap: 9px; min-width: 0; }
.mmc-seam-basic[data-seam-basic="tail"] { grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: 5px 12px; }
.mmc-seam-basic > .mmc-seam-option-hint, .mmc-seam-basic > .mmc-option-restriction,
.mmc-seam-basic > details { grid-column: 1 / -1; margin: 0; }
.mmc-seam-blend-extra > summary {
  display: inline-flex; align-items: center; gap: 7px; box-sizing: border-box;
  max-width: 100%; min-height: calc(25px * var(--mmc-type)); padding: 3px 10px;
  border: 1px solid var(--mmc-line-2); border-radius: 999px;
  background: var(--mmc-surface); color: var(--mmc-text); cursor: pointer;
  font-size: calc(12px * var(--mmc-type)); font-weight: 600; line-height: 1.3;
}
.mmc-seam-blend-extra > summary::-webkit-details-marker { display: none; }
.mmc-seam-blend-extra > summary::before {
  content: ""; flex: none; width: 5px; height: 5px;
  border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg);
}
.mmc-seam-blend-extra[open] > summary::before { transform: rotate(45deg); }
.mmc-seam-blend-extra > summary:hover { background: var(--mmc-surface-3); }
.mmc-seam-blend-extra[open] > summary { border-color: var(--mmc-accent); }
.mmc-seam-blend-extra > summary:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-seam-blend-extra > :not(summary) { margin-top: 8px; }
.mmc-seam-select {
  width: 100%; min-width: 0; max-width: 100%; min-height: calc(34px * var(--mmc-type)); box-sizing: border-box;
  border: 1px solid var(--mmc-line-2); border-radius: 9px; padding: 5px 9px;
  background: var(--mmc-surface); color: var(--mmc-text); font: inherit;
  font-size: calc(12px * var(--mmc-type)); line-height: 1.4; text-overflow: ellipsis;
}
.mmc-seam-select:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 1px; }
.mmc-seam-select:disabled { color: var(--mmc-dim); }
.mmc-seam-options-overlay { padding: 18px; box-sizing: border-box; overflow-y: auto; }
.mmc-modal.mmc-seam-options {
  width: min(calc(900px * var(--mmc-type)), 100%); height: auto; max-height: none; overflow: visible; flex: none;
  margin: auto; border-radius: 18px; box-sizing: border-box;
}
.mmc-seam-options .mmc-modal-head { gap: 9px; padding: 11px 15px; }
.mmc-seam-options .mmc-modal-head > svg,.mmc-seam-options .mmc-modal-head > .mmc-close { flex: none; }
.mmc-seam-options-title { flex: 1; min-width: 0; font-size: calc(15px * var(--mmc-type)); font-weight: 600; line-height: 1.4; }
.mmc-seam-options .mmc-seam-apply-defaults, .mmc-seam-options .mmc-seam-apply-video-default { flex: none; height: 28px; min-height: 28px; padding: 0 10px; font-size: calc(11px * var(--mmc-type)); }
.mmc-seam-options .mmc-modal-head > .mmc-close { margin-left: 0; }
.mmc-seam-options-content { display: grid; gap: 8px; padding: 12px 14px 14px; }
.mmc-seam-options-intro { margin: 0; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); line-height: 1.45; }
.mmc-seam-options-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mmc-seam-option-card {
  display: grid; align-content: start; gap: 6px; min-width: 0;
  padding: 9px 10px; border: 1px solid var(--mmc-line); border-radius: 10px;
  background: var(--mmc-surface);
}
.mmc-seam-option-video > .mmc-seam-option-title { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.mmc-seam-option-title { color: var(--mmc-strong); font-size: calc(13px * var(--mmc-type)); font-weight: 600; }
.mmc-seam-option-hint, .mmc-seam-option-status {
  margin: 0; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); line-height: 1.45;
  overflow-wrap: anywhere;
}
.mmc-seam-option-card > .mmc-option-restriction { margin: 0; }
.mmc-seam-options-choices { display: flex; flex-wrap: wrap; gap: 6px; }
.mmc-seam-choice-block { display: grid; gap: 5px; min-width: 0; justify-items: start; }
.mmc-seam-choice-block > .mmc-seam-options-choices { justify-self: stretch; }
.mmc-seam-inline-hint {
  margin: 0; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  line-height: 1.4; overflow-wrap: anywhere;
}
.mmc-seam-preview-tools .mmc-seam-option-title {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.mmc-seam-options-choices .mmc-pill, .mmc-seam-toggle {
  height: auto; min-height: calc(27px * var(--mmc-type)); padding: 4px 11px;
  font-size: calc(11px * var(--mmc-type)); line-height: 1.35; white-space: normal;
}
.mmc-seam-options-choices .mmc-pill[aria-pressed="true"], .mmc-seam-toggle[aria-pressed="true"] {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-accent-ink, #181818);
}
.mmc-seam-options-choices .mmc-pill:disabled { opacity: .45; cursor: not-allowed; }
.mmc-seam-toggle { justify-self: start; }
.mmc-seam-options-choices.mmc-seam-mode { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 6px; }
.mmc-seam-mode .mmc-pill {
  justify-content: center; gap: 7px; min-width: 0; min-height: calc(40px * var(--mmc-type));
  border-radius: 9px; font-size: calc(13px * var(--mmc-type)); font-weight: 600; text-align: center;
}
.mmc-seam-mode .mmc-pill > svg { flex: none; }
.mmc-seam-disclosure { min-width: 0; margin: 0; padding: 5px 2px; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-seam-disclosure > summary { cursor: pointer; font-weight: 600; line-height: 1.5; }
.mmc-seam-disclosure > summary:hover { color: var(--mmc-text); }
.mmc-seam-disclosure > :not(summary) { margin-top: 6px; }
.mmc-seam-clown-source { display: grid; gap: 5px; color: var(--mmc-text); }
.mmc-seam-duration { display: flex; align-items: center; gap: 8px; margin-top: 7px; }
.mmc-seam-duration input { flex: 1; min-width: 40px; accent-color: var(--mmc-accent); }
.mmc-seam-duration-value { flex: none; color: var(--mmc-text); font: inherit; font-size: calc(12px * var(--mmc-type)); font-variant-numeric: tabular-nums; }
.mmc-seam-options-error { margin: 0; color: var(--mmc-bad); font-size: calc(12px * var(--mmc-type)); }
.mmc-modal.mmc-seam-activation { width: min(560px, 100%); height: auto; max-height: none; border-radius: 16px; }
.mmc-seam-activation .mmc-modal-head { padding: 16px 22px; color: var(--mmc-strong); font-size: calc(15px * var(--mmc-type)); font-weight: 600; }
.mmc-seam-activation-copy { padding: 3px 22px; color: var(--mmc-text); font-size: calc(12px * var(--mmc-type)); line-height: 1.65; }
.mmc-seam-activation-copy p + p { color: var(--mmc-dim); }
.mmc-seam-activation-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 22px 20px; }
.mmc-seam-activation-actions .mmc-pill { min-height: 32px; padding: 5px 16px; }
.mmc-seam-report { border-top: 1px solid var(--mmc-line); padding-top: 8px; }
.mmc-seam-report-values { display: grid; grid-template-columns: 1fr auto 1fr auto; gap: 6px 14px; margin: 10px 0 0; font-size: calc(11px * var(--mmc-type)); }
.mmc-seam-report-values dt { color: var(--mmc-dim); }
.mmc-seam-report-values dd { margin: 0; color: var(--mmc-text); font-variant-numeric: tabular-nums; }
@media (max-width: 680px), (max-height: 780px) {
  .mmc-seam-options-overlay { padding: 10px; }
  .mmc-seam-options .mmc-modal-head { padding: 9px 11px; }
  .mmc-seam-options-content { padding: 9px 10px 11px; }
  .mmc-seam-option-title { font-size: calc(12px * var(--mmc-type)); }
  .mmc-seam-report-values { gap: 4px 8px; }
}
@media (max-width: 520px) {
  .mmc-seam-options-grid { grid-template-columns: minmax(0, 1fr); }
  .mmc-seam-report-values { grid-template-columns: 1fr auto; }
}
/* The join inside a pass. Not the seam's two switches, because there is no seam
   to switch: what it shows is the cut time the description will carry, and what
   clicking it does is split the pass back apart. Narrow, and without the seam's
   breathing room on either side — the cards it separates are one piece of film
   and should look it. */
.mmc-tl-cut {
  flex: 0 0 auto; align-self: stretch;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  width: 52px; padding: 0; border: 0; border-left: 1px dashed color-mix(in srgb, var(--mmc-accent) 32%, transparent);
  background: none; color: color-mix(in srgb, var(--mmc-accent) 55%, transparent); font-family: inherit; font-size: calc(9px * var(--mmc-type));
  font-variant-numeric: tabular-nums; cursor: pointer;
}
.mmc-tl-cut span:first-child { font-size: calc(13px * var(--mmc-type)); }
.mmc-tl-cut:hover { color: var(--mmc-accent); border-left-color: var(--mmc-accent); }

/* --- a piece shot a pass at a time ----------------------------------------

   A card is in the next render, or it is not. When it is not, the difference
   worth drawing is whether the film exists yet — so the two off states borrow
   the two marks this strip already had for exactly those facts, and nothing new
   is invented and no new colour is spent.

   None of it draws on a strip that has never held anything back, which is every
   strip anyone has rendered so far. */

/* A card playing the take it already has. Solid, which is the clip card's skin
   and for the clip card's stated reason: the difference worth seeing at a
   glance is that this stretch of the piece already exists. Deliberately no
   accent — a kept card is the one thing on the strip that will cost nothing,
   and what deserves the eye is what is about to run. */
.mmc-tl-card.mmc-tl-kept { background: var(--mmc-surface-3); }

/* A card that has not been shot yet: raw stock. A perforation rail across the
   top of the card, which in this pack means film that has not been through the
   gate. Emptied of its fill rather than faded out: everything on it is still
   set, still readable and still editable, which is the whole of what holding a
   card is for. */
.mmc-tl-card.mmc-tl-unshot {
  position: relative; background: none; border-color: var(--mmc-wash);
}
.mmc-tl-card.mmc-tl-unshot::before {
  content: ""; position: absolute; left: 10px; right: 10px; top: 5px; height: 4px;
  background-image: repeating-linear-gradient(90deg,
    var(--mmc-surface-3) 0 8px, transparent 8px 20px);
}
.mmc-tl-card.mmc-tl-unshot .mmc-tl-card-prompt,
.mmc-tl-card.mmc-tl-unshot .mmc-tl-dur { color: var(--mmc-dim); }
/* On a family with a duration head the seconds are a switch, so the chip is a
   button — stripped back to the text it already was, since what says it can be
   clicked is the hover and the lit state, not a box around a number. Lit in the
   accent the shot editor's own auto switch uses. After the unshot rule and at its
   specificity: a card on auto that has not been shot is still on auto. */
.mmc-tl-card button.mmc-tl-dur {
  border: 0; padding: 0; background: none; font: inherit; cursor: pointer;
}
.mmc-tl-card button.mmc-tl-dur:hover { color: var(--mmc-accent); }
.mmc-tl-card .mmc-tl-dur.auto { color: var(--mmc-accent); }

/* What a locked card is locked as, in the row that already carries what the
   card costs. The word is a readout — the lock beside the mode badge is the
   switch that changes it — and the only thing it can be clicked for is to stop
   having a take at all. Absent while the card is simply in the render with
   nothing rendered yet, because that is the ordinary state and a mark every
   card carries says nothing. */
.mmc-tl-card-state {
  --mmc-take-tone: var(--mmc-dim, #a9afb8);
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 7px; border-radius: 999px; margin-left: auto;
  border: 1px solid color-mix(in srgb, var(--mmc-take-tone) 50%, transparent);
  background: color-mix(in srgb, var(--mmc-take-tone) 20%, transparent);
  color: var(--mmc-take-tone); line-height: 1.35;
  font-size: calc(10px * var(--mmc-type)); flex: none; white-space: nowrap;
}
/* A take that came back and has not been ruled on. Amber, the strip's own
   colour for what the piece is made of, because an undecided take is the one
   thing here that is waiting on the user. */
.mmc-tl-card-state.ready { --mmc-take-tone: var(--mmc-accent, #f0a63c); }
/* A selected take uses the same badge as an edited take, in blue. */
.mmc-tl-card-state.kept { --mmc-take-tone: var(--mmc-blue, #78b7e8); }
/* ...and a kept take the card has stopped describing. The warm orange the
   off-distribution marks wear, meaning what it means there: a statement about
   what will happen, not a refusal. The take still plays. */
.mmc-tl-card-state.stale { --mmc-take-tone: var(--mmc-warn, #e08b83); }
/* ...and a kept take whose file is gone. The error colour, because this one
   is a refusal: the card cannot play and the render will say so. The ✕ beside
   it is the way out, and the pill by the locks forgets them all at once. */
.mmc-tl-card-state.missing { --mmc-take-tone: var(--mmc-bad, #ed8686); }

/* Looking at a take and deciding against it is half of shooting a piece in
   parts, and it is the one thing the strip had no word for: the way to reject a
   take was to render over it. This is that word, kept to a hairline and given
   no colour of its own — it inherits whatever the chip beside it is wearing, so
   the control is tinted by the state it acts on rather than adding a fourth
   colour to a 10px row.

   Out of sight until the card is under the pointer or the keyboard reaches it.
   A strip of finished takes should read as film rather than as a row of things
   to delete, and this is only wanted at the moment somebody has decided. */
.mmc-tl-take-x {
  border: 0; background: none; padding: 0; margin: 0 -2px 0 0;
  font: inherit; line-height: 1; color: inherit; cursor: pointer;
  opacity: 0; transition: opacity .12s ease;
}
.mmc-tl-card:hover .mmc-tl-take-x,
.mmc-tl-pass-head:hover .mmc-tl-take-x,
.mmc-tl-card:focus-within .mmc-tl-take-x,
.mmc-tl-pass-head:focus-within .mmc-tl-take-x { opacity: .55; }
.mmc-tl-take-x:hover, .mmc-tl-take-x:focus-visible { opacity: 1; }
.mmc-tl-card-state .mmc-tl-take-x:disabled { opacity: .3; cursor: default; }
/* The confirmation occupies the take pill itself and lets crowded rows wrap. */
.mmc-tl-card-status:has(.mmc-tl-take-x.armed) { flex-wrap: wrap; }
.mmc-tl-card-state:has(> .mmc-tl-take-x.armed) {
  --mmc-take-tone: var(--mmc-bad, #ed8686);
  max-width: 100%; box-sizing: border-box; padding: 0;
}
.mmc-tl-card-state:has(> .mmc-tl-take-x.armed) > span { display: none; }
.mmc-tl-card-state .mmc-tl-take-x.armed {
  opacity: 1; margin: 0; padding: 2px 7px; min-width: 0;
  line-height: 1.35; white-space: normal; overflow-wrap: anywhere; border-radius: inherit;
}
/* A pointer that cannot hover has no way to reveal it, so there it simply is. */
@media (hover: none) { .mmc-tl-take-x { opacity: .55; } }
@media (prefers-reduced-motion: reduce) { .mmc-tl-take-x { transition: none; } }

/* Lock all and Unlock all sit with Refine all and Revert all, and are the same
   shape of thing: one press for a gesture that is otherwise one press per card,
   offered only while it has something to do. */
.mmc-tl-holdall svg { stroke: currentColor; fill: none; stroke-width: 1.8;
  stroke-linecap: round; stroke-linejoin: round; }
.mmc-tl-holdall[disabled] { opacity: .45; cursor: not-allowed; }

/* The switch, in the card's head with the rest of what the card *is*. One
   control, one question — is this card in the next render — drawn as the one
   metaphor for it nobody has to be taught: a padlock, open or shut. Clicking a
   card that has just rendered is how a take is kept, because keeping is
   locking; there is no second button for it.

   Bigger than the glyphs beside it and given room to be hit. This is the
   control the whole feature is, and at the 10px a ghost button would otherwise
   draw it at, a lock is a smudge. */
.mmc-tl-hold {
  display: flex; align-items: center; justify-content: center;
  width: 22px; height: 20px; padding: 0; flex: 0 0 auto;
}
.mmc-tl-hold svg {
  width: 15px; height: 15px; stroke: currentColor; fill: none;
  stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round;
}
/* Shut on a card whose film exists, and shut on one that has not been shot. The
   lock says only that the card is out of the render — which of the two it is
   the card's own skin says, and its chip names. */
.mmc-tl-hold.kept { color: var(--mmc-text); }
/* Dim, not off: what it marks is quiet, but the control is live and --mmc-off
   in this pack is what a dead button wears. */
.mmc-tl-hold.unshot { color: var(--mmc-dim); }

/* A pass of several shots wears it as one piece of film, because that is what
   it is: one generation, one take, one answer. The casing takes the skin the
   lone card takes, and the switch sits on the rail with the other things a pass
   has one of. */
.mmc-tl-pass.on.mmc-tl-kept .mmc-tl-pass-cards { background: var(--mmc-surface-3); }
/* An unshot held pass keeps its outline and loses the fill that signalled a take. */
.mmc-tl-pass.on.mmc-tl-unshot .mmc-tl-pass-cards { position: relative; background: none; }
.mmc-tl-pass.on.mmc-tl-unshot .mmc-tl-pass-cards::before {
  content: ""; position: absolute; left: 12px; right: 12px; top: 3px; height: 4px;
  background-image: repeating-linear-gradient(90deg,
    var(--mmc-surface-3) 0 8px, transparent 8px 20px);
}
.mmc-tl-pass.on.mmc-tl-unshot .mmc-tl-card-prompt,
.mmc-tl-pass.on.mmc-tl-unshot .mmc-tl-dur { color: var(--mmc-dim); }
.mmc-tl-pass-head .mmc-tl-hold { flex: 0 0 auto; }

/* What this queue will make, when that is not the whole piece. Left of the
   total it is measured against, and in the strip's own amber: it is a fact
   about the piece's structure, like the pass casings and the cut marks, and it
   is the one number on this bar that changes with every click of a hold. */
.mmc-tl-next { color: var(--mmc-accent); }

/* --- passes --------------------------------------------------------------- */

/* Every card sits in one of these whether or not it shares it, so the cards
   line up whatever the runs look like. Only a pass holding more than one draws
   itself. It takes all three of the strip's rows and hands them straight to its
   rail, its cards and its note, so those line up across passes too. */
.mmc-tl-pass { grid-row: 1 / -1; display: grid; grid-template-rows: subgrid; }
/* Fills the enclosure so the cards inside go on stretching to the strip's
   height, which is what they did when they were its direct children. It carries
   the casing's inset and border whether or not the casing is drawn, so a card
   that shares a pass and a card that is one are the same box either way — the
   alternative was every merged card sitting 6 px shorter than its neighbours. */
.mmc-tl-pass-cards {
  display: flex; align-items: stretch; min-height: 0;
  padding: 5px; border: 1px solid transparent; border-radius: 16px;
}
/* The rail costs nothing until the strip has a pass in it — an untouched
   timeline is the strip it always was, with no empty band above the cards.
   Emptied rather than removed: it is the row every column is measured against,
   and a pass that dropped it would slide its cards up into the rail's line. */
.mmc-tl-pass-head { display: flex; height: 0; align-items: center; gap: 8px; padding: 0 4px; overflow: hidden; }
.mmc-tl-strip.has-pass .mmc-tl-pass-head { height: 20px; }
.mmc-tl-strip.has-pass .mmc-tl-pass-head:has(.mmc-tl-take-x.armed) {
  height: auto; min-height: 20px; min-width: 0; flex-wrap: wrap; overflow: visible;
}

/* The casing: one generation, drawn as one piece of film. The cards inside give
   up their own borders and become panels of it. */
.mmc-tl-pass.on .mmc-tl-pass-cards {
  background: var(--mmc-surface-2); border-color: color-mix(in srgb, var(--mmc-accent) 32%, transparent);
}
.mmc-tl-pass.on .mmc-tl-card { background: none; border-color: transparent; }
.mmc-tl-pass.on .mmc-tl-card:hover { border-color: var(--mmc-wash-2); }
.mmc-tl-card.mmc-tl-card-locked:not(.mmc-tl-reference-overflow) {
  border-color: color-mix(in srgb, var(--mmc-blue) 64%, var(--mmc-line));
  box-shadow: 0 0 7px color-mix(in srgb, var(--mmc-blue) 22%, transparent);
}
.mmc-tl-pass-name {
  display: flex; align-items: center; gap: 5px; color: var(--mmc-accent); font-size: calc(11px * var(--mmc-type));
}
.mmc-tl-pass-name svg { width: 13px; height: 13px; stroke: currentColor; fill: none;
  stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
/* The rail is as wide as the shots under it, which for a pass of two short ones
   is not much. The length is what gives first: the name says what the enclosure
   is and Split is the way out of it, and neither is worth losing to a number
   that is also on the bar. */
.mmc-tl-pass-name, .mmc-tl-pass-split { flex: 0 0 auto; }
.mmc-tl-pass-len {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-tl-pass-len.off-distribution { color: var(--mmc-warn); }
.mmc-tl-pass-head .mmc-tl-mode { margin-left: 0; }
.mmc-tl-pass-split { margin-left: auto; font-size: calc(11px * var(--mmc-type)); }
/* The refusals compile.py would raise, under the pass they are about. */
.mmc-tl-pass .mmc-tl-problem { padding: 0 4px; }

/* Keep the one-pass action in the same flow as the other seam controls. Card
   previews may grow the strip, but must not push this action down on its own. */
.mmc-tl-join-merge {
  margin-top: 0; padding-top: 6px; border-top: 1px solid var(--mmc-line);
  border-radius: 0 0 8px 8px;
}
.mmc-tl-join-merge span:first-child { font-size: calc(12px * var(--mmc-type)); }
.mmc-tl-join-merge:hover:not(:disabled) { color: var(--mmc-accent); }

/* Reported, not offered: some seams merged and some not is a real state of the
   strip, but there is nothing for clicking it to do. So it is not dressed as
   the selected one of the two answers either — it wears the accent the merged
   passes below it wear, and reads as a readout wedged between them. */
.mmc-tl-render-opt.mmc-tl-render-mixed {
  cursor: default; color: var(--mmc-accent); background: color-mix(in srgb, var(--mmc-accent) 14%, transparent);
}

/* The storyboard chip: what this card is shown of the strip before it. Drawn
   like the sound switch — a small glyph over a word — and on every seam,
   because unlike the seam's own chips it means something on a hard cut. */
.mmc-tl-join-board { padding-top: 0; }
.mmc-tl-seam:has(.mmc-tl-join-board-global) { min-width: calc(112px * var(--mmc-type)); }
.mmc-tl-join.mmc-tl-join-board-global:disabled {
  align-items: center; justify-content: center; gap: 4px; text-align: center;
  color: var(--mmc-blue); opacity: 1; cursor: default;
  text-shadow: 0 0 6px color-mix(in srgb, var(--mmc-blue) 50%, transparent);
}
.mmc-tl-join.mmc-tl-join-board-global > span {
  font-size: calc(10px * var(--mmc-type)); line-height: 1.35; white-space: nowrap;
}
.mmc-tl-join-board svg { width: 13px; height: 13px; stroke: currentColor; fill: none;
  stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }

/* The sheet, in the chip's popover: nine cells carrying the number of the card
   each is filled from, in the order the frames land. A picture of the layout
   rather than the layout — the frames do not exist until the shots have
   rendered — so it is small and reads as a diagram: the canvas's own shape,
   sources told apart by two tones of the accent, the number in each cell. */
.mmc-board {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px;
  width: 132px; aspect-ratio: 16 / 9; margin: 8px 10px 4px; padding: 2px;
  border-radius: 6px; background: var(--mmc-ground);
}
.mmc-board-cell {
  display: flex; align-items: center; justify-content: center;
  border-radius: 2px; font-size: calc(9px * var(--mmc-type)); line-height: 1;
  color: var(--mmc-strong); background: color-mix(in srgb, var(--mmc-accent) 34%, var(--mmc-surface-2));
}
.mmc-board-cell.alt { background: color-mix(in srgb, var(--mmc-accent) 14%, var(--mmc-surface-2)); }
/* The row of earlier shots to draw the sheet on, as toggles. Lit ones are in. */
.mmc-board-picks { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 10px 2px; }
.mmc-board-pick {
  border: 1px solid var(--mmc-line); border-radius: 6px; padding: 3px 8px;
  background: var(--mmc-surface-2); color: var(--mmc-dim); cursor: pointer;
  font-family: inherit; font-size: calc(11px * var(--mmc-type));
}
.mmc-board-pick:hover { color: var(--mmc-text); border-color: var(--mmc-line-2); }
.mmc-board-pick[aria-checked="true"] {
  color: var(--mmc-accent); border-color: color-mix(in srgb, var(--mmc-accent) 50%, transparent);
  background: color-mix(in srgb, var(--mmc-accent) 14%, transparent);
}
.mmc-board-pick:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 1px; }

/* How firmly the sheet holds, under the storyboard pill's answers (issue #96).
   As wide as the popover the answers above already make it, and never so
   narrow that the line below reads as a column of words. The popover it sits
   in is a choice list, capped short for long lists of samplers; this one is
   three rows and a section, and is let run to the screen's own limit on
   .mmc-pop instead of hiding its sentence under a scroll. */
.mmc-board-hold-sect { min-width: 300px; box-sizing: border-box; }
.mmc-pop-scroll:has(.mmc-storyboard-guidance) {
  box-sizing: border-box; max-width: calc(100vw - 16px);
}
.mmc-pop-scroll:has(.mmc-board-hold-sect) { max-height: calc(100vh - 16px); }
.mmc-pop.mmc-board-local-pop {
  width: min(1200px, calc(100vw - 16px)); min-width: 0; max-height: none; overflow: visible;
  box-sizing: border-box; padding: 16px;
}
.mmc-board-local-titlebar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.mmc-board-local-titlebar > span { flex: 1; min-width: 0; font-size: calc(13px * var(--mmc-type)); font-weight: 600; overflow-wrap: anywhere; }
.mmc-board-local-titlebar .mmc-close { flex: none; }
.mmc-board-local-header {
  display: flex; align-items: center; gap: 14px; padding: 14px 0; margin-bottom: 14px;
  border-bottom: 1px solid var(--mmc-line);
}
.mmc-board-local-toggle { flex: none; gap: 10px; }
.mmc-board-local-toggle::after, .mmc-board-exclude-toggle::after {
  content: ""; display: inline-block; width: 26px; height: 14px; flex: none;
  border-radius: 999px; border: 1px solid var(--mmc-line-2);
  background: radial-gradient(circle at 7px 50%, var(--mmc-dim) 4px, transparent 5px) var(--mmc-ground);
}
.mmc-board-local-toggle[aria-checked="true"]::after, .mmc-board-exclude-toggle[aria-checked="true"]::after {
  border-color: color-mix(in srgb, var(--mmc-accent) 55%, var(--mmc-line));
  background: radial-gradient(circle at 19px 50%, var(--mmc-accent) 4px, transparent 5px)
    color-mix(in srgb, var(--mmc-accent) 12%, var(--mmc-ground));
}
.mmc-board-local-toggle[aria-checked="true"], .mmc-board-exclude-toggle[aria-checked="true"] {
  color: var(--mmc-accent); border-color: color-mix(in srgb, var(--mmc-accent) 50%, var(--mmc-line));
  background: color-mix(in srgb, var(--mmc-accent) 8%, var(--mmc-surface));
}
.mmc-board-local-status {
  margin: 0; min-width: 0; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type));
  line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text;
}
.mmc-board-local-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.mmc-board-local-sources, .mmc-board-local-detail { min-width: 0; }
.mmc-board-local-sources > .mmc-opt-label, .mmc-board-local-custom > .mmc-opt-label {
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); line-height: 1.5; margin-bottom: 8px;
}
.mmc-board-local-presets { display: flex; flex-direction: column; gap: 6px; }
.mmc-board-local-presets .mmc-opt {
  box-sizing: border-box; align-items: center; gap: 12px; padding: 10px 12px;
  border: 1px solid var(--mmc-line); border-radius: 999px; font-size: calc(13px * var(--mmc-type));
}
.mmc-board-local-presets .mmc-opt > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.mmc-board-local-presets .mmc-opt-col { display: flex; }
.mmc-board-local-presets .mmc-opt[aria-checked="true"] {
  border-color: color-mix(in srgb, var(--mmc-accent) 45%, var(--mmc-line));
  background: color-mix(in srgb, var(--mmc-accent) 8%, var(--mmc-surface));
}
.mmc-board-local-custom { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--mmc-line); }
.mmc-board-local-custom .mmc-board-picks { gap: 6px; padding: 0; }
.mmc-board-local-custom .mmc-board-pick { border-radius: 999px; padding: 5px 10px; }
.mmc-board-local-custom .mmc-board-pick:disabled { cursor: default; opacity: .5; }
.mmc-board-local-custom > .mmc-opt-sub, .mmc-board-local-advanced > .mmc-opt-sub {
  margin: 8px 0 0; line-height: 1.45; overflow-wrap: anywhere;
}
.mmc-board-local-pages {
  display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px;
  margin-top: 10px; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
}
.mmc-board-local-pages .mmc-pill {
  height: auto; min-height: calc(30px * var(--mmc-type)); padding: 5px 12px;
  font-size: inherit; white-space: normal;
}
.mmc-board-local-detail { padding-left: 16px; border-left: 1px solid var(--mmc-line); }
.mmc-board-local-detail .mmc-board-hold-sect { min-width: 0; padding: 0; border: 0; }
.mmc-board-retention-scope { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.mmc-board-local-detail .mmc-board { margin: 0 0 12px; width: 156px; max-width: 100%; }
.mmc-board-local-detail .mmc-storyboard-guidance { padding: 10px 12px; gap: 7px; line-height: 1.5; }
.mmc-board-local-advanced { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--mmc-line); }
.mmc-board-local-advanced > summary {
  width: fit-content; color: var(--mmc-dim); cursor: pointer; font-size: calc(12px * var(--mmc-type));
  line-height: 1.5; user-select: none;
}
.mmc-board-local-advanced[open] > summary { margin-bottom: 10px; }
.mmc-board-exclude-toggle { gap: 10px; white-space: normal; height: auto; min-height: var(--mmc-pill-h); }
.mmc-board-local-pop button:focus-visible, .mmc-board-local-advanced > summary:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
@media (min-width: 681px) and (max-height: 800px) {
  .mmc-pop.mmc-board-local-pop { padding: 12px; }
  .mmc-board-local-header { padding: 10px 0; margin-bottom: 10px; }
  .mmc-board-local-layout { gap: 12px; }
  .mmc-board-local-presets { gap: 4px; }
  .mmc-board-local-custom { margin-top: 10px; padding-top: 8px; }
  .mmc-board-local-detail .mmc-storyboard-guidance { gap: 6px; }
  .mmc-board-local-advanced { margin-top: 10px; padding-top: 8px; }
  .mmc-board-local-advanced[open] > summary { margin-bottom: 8px; }
}
@media (max-width: 680px) {
  .mmc-pop.mmc-board-local-pop { padding: 12px; }
  .mmc-board-local-header { flex-wrap: wrap; gap: 8px; padding: 8px 0; margin-bottom: 8px; }
  .mmc-board-local-status { flex: 1 1 250px; }
  .mmc-board-local-layout { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .mmc-board-local-custom .mmc-board-pick { padding: 3px 8px; }
  .mmc-board-local-pages { margin-top: 8px; }
  .mmc-board-local-pages .mmc-pill { min-height: 32px; padding: 4px 12px; }
  .mmc-board-local-detail { border-left: 0; border-top: 1px solid var(--mmc-line); padding: 10px 0 0; }
  .mmc-board-local-detail .mmc-board { width: 132px; margin-bottom: 8px; }
  .mmc-board-local-detail .mmc-storyboard-guidance { padding: 8px 10px; gap: 6px; }
  .mmc-board-local-advanced { margin-top: 8px; padding-top: 8px; }
  .mmc-board-local-advanced[open] > summary { margin-bottom: 8px; }
}
.mmc-board-hold-head { padding: 4px 10px 0; }
.mmc-board-hold-note { line-height: 1.4; }
/* The three holds are the shot toggles above in the same row shape, split
   evenly, each led by a strength gauge: three bars, two, one. */
.mmc-board-holds { flex-wrap: nowrap; }
.mmc-board-hold { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; }
.mmc-board-hold:disabled, .mmc-board-retention-scope .mmc-board-pick:disabled { opacity: .5; cursor: default; }
.mmc-board-hold-bars { display: inline-flex; align-items: flex-end; gap: 1.5px; height: 9px; }
.mmc-board-hold-bars i { width: 2.5px; border-radius: 1px; background: currentColor; opacity: .22; }
.mmc-board-hold-bars i:nth-child(1) { height: 4px; }
.mmc-board-hold-bars i:nth-child(2) { height: 6.5px; }
.mmc-board-hold-bars i:nth-child(3) { height: 9px; }
.mmc-board-hold-bars i.on { opacity: 1; }

/* The line, drawn as the model reads it in retention_analysis: the marker in
   the accent, then the sentence, which is the part that edits. One frame
   around both, so they read as one statement and the caret lands in the
   sentence wherever the frame is clicked. */
.mmc-board-line {
  display: block; margin: 8px 10px 0; padding: 8px 10px 6px; cursor: text;
  border: 1px solid var(--mmc-line); border-radius: 10px; background: var(--mmc-ground);
}
.mmc-board-line:focus-within { border-color: color-mix(in srgb, var(--mmc-accent) 60%, transparent); }
.mmc-board-line-marker {
  display: block; color: var(--mmc-accent); font-weight: 600;
  font-size: calc(11.5px * var(--mmc-type)); margin-bottom: 3px;
}
.mmc-board-line-text {
  display: block; width: 100%; box-sizing: border-box; margin: 0; padding: 0;
  background: none; border: 0; outline: 0; resize: vertical;
  color: var(--mmc-text); font: inherit; font-size: calc(12.5px * var(--mmc-type)); line-height: 1.45;
}
.mmc-board-line-foot {
  display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
  padding: 5px 10px 2px;
}
.mmc-board-line-reset {
  background: none; border: 0; padding: 0; cursor: pointer; font: inherit;
  font-size: calc(11px * var(--mmc-type)); color: var(--mmc-accent);
}
.mmc-board-line-reset:hover { text-decoration: underline; }
.mmc-board-line-reset[hidden] { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .mmc-board-line { transition: border-color .12s ease; }
}

.mmc-tl-add {
  width: 108px; box-sizing: border-box; margin: 6px 0 6px 12px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  background: none; border: 1px dashed var(--mmc-line); border-radius: 14px;
  color: var(--mmc-accent); font-family: inherit; font-size: calc(13px * var(--mmc-type)); cursor: pointer;
}
.mmc-tl-add span:first-child { font-size: calc(20px * var(--mmc-type)); }
.mmc-tl-add:hover:not(:disabled) { color: var(--mmc-accent); border-color: var(--mmc-line-2); }
.mmc-tl-add:disabled { cursor: not-allowed; opacity: .4; }

.mmc-tl-add-pair { grid-row: 2; display: flex; flex-direction: column; gap: 6px; }
.mmc-tl-add-pair .mmc-tl-add { margin: 0 0 0 12px; flex: 1 1 0; min-height: 0; }
.mmc-tl-add-pair .mmc-tl-add:first-child { margin-top: 6px; }
.mmc-tl-add-pair .mmc-tl-add:last-child { margin-bottom: 6px; }
.mmc-tl-add-pair .mmc-tl-add span:first-child { font-size: calc(16px * var(--mmc-type)); }
.mmc-tl-add-clip { border-style: solid; }

/* The piece-view toggle: which face this node is wearing while it holds one
   shot. Amber, because that is the strip's colour everywhere else in here — the
   lane's ticks, the pass casing, the cut marks — and pointedly not the
   accelerator blue the generic aria-pressed rule above would otherwise give it.
   Blue in this pack means "this render is not native", and a control that only
   decides what you are looking at has nothing to say about the render.

   Three classes, so it beats that rule wherever the two land in the cascade. */
.mmc-pill.mmc-piece-toggle.on {
  border-color: color-mix(in srgb, var(--mmc-accent) 45%, transparent); color: var(--mmc-accent);
}
.mmc-pill.mmc-piece-toggle.on:hover:not(:disabled) { border-color: var(--mmc-accent); }
/* Held: the strip is showing and cannot be left while the piece carries
   fields the shot face has no slot for. Still lit — the view it names is the
   one on screen — but dimmed and dead, with the reason in its tooltip. */
.mmc-pill.mmc-piece-toggle.on:disabled { opacity: .55; cursor: not-allowed; }

/* --- the next shot -------------------------------------------------------- */
/* Where a piece of one shot grows a second one. It lives in the tail of the
   pill row, with the route badge and the Timeline pill: the one part of the
   panel that is about the piece rather than about this shot.

   It was a dashed perforation rail across the whole body — a horizon line spent
   on one quiet button, which the fullscreen shell then hid outright rather than
   draw. Quiet is still right (most renders are one shot), so it is quiet the way
   a pill is quiet: dimmed until you are on it, with only the mark taking the
   accent. Loud enough to find in a row you already read, small enough to be
   wrong nine times out of ten without being in the way. */
.mmc-grow-shot { color: var(--mmc-dim); }
.mmc-grow-shot:hover:not(:disabled) { color: var(--mmc-text); }
.mmc-grow-mark {
  font-size: calc(14px * var(--mmc-type)); line-height: 1; color: var(--mmc-off);
  transition: color .12s ease;
}
.mmc-grow-shot:hover:not(:disabled) .mmc-grow-mark { color: var(--mmc-accent); }

/* A clip card. Solid where a shot's card is not, because the difference worth
   seeing at a glance is that this stretch of the piece already exists. */
.mmc-tl-clip {
  background: var(--mmc-surface-3);
  /* Four square transport controls, three gaps and the fixed card insets.
     This is a text/hit-target minimum, independent of preview media ratio. */
  min-width: calc(38px + 104px * var(--mmc-type));
}
.mmc-tl-clip-tag { color: var(--mmc-dim); }
.mmc-tl-clip-name {
  font-style: normal; color: var(--mmc-text);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-tl-seam-clip .mmc-tl-join.on { border-style: dashed; }

/* The segment editor, over the strip, is the editor sheet — see styles/editor.js.
   Its body is the Creator node's, unchanged, and so is the window around it. */

/* --- timeline node body --------------------------------------------------- */

.mmc-tl-summary { gap: 14px; flex: 1; min-height: 0; }
/* The room grows; the text does not. On a tall node the room soaks up the
   panel's free height so the stats and the pills dock at the bottom, next to
   the sampler rows — the shot face's silhouette. On a node sized by content
   the room is only as tall as the clamped text, so nothing balloons. */
.mmc-tl-summary-room {
  display: flex; flex-direction: column;
  flex: 1 1 auto; min-height: 40px; cursor: text;
}
/* Clamped by lines, not by its flex parent: the node body takes its height from
   what is in it, so "fill the room and hide the rest" gives a prompt of any
   length all the room it asks for — flex against a parent that grows is not
   a bound at all, and a pasted log made the node taller than the canvas. The
   max-height is the bound. Six lines at this size and leading is what the
   summary is for; the modal holds the rest. */
.mmc-tl-summary-prompt {
  font-size: calc(13px * var(--mmc-type)); line-height: 1.5; color: var(--mmc-text);
  flex: 1 1 auto; min-height: calc(40px * var(--mmc-type)); max-height: calc(117px * var(--mmc-type)); overflow: hidden; word-break: break-word;
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 26px), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 26px), transparent);
}
.mmc-tl-summary-prompt.empty { color: var(--mmc-off); }
.mmc-tl-node-stats { margin-left: 0; flex: 0 0 auto; }

/* Where the Creator puts its mode badge: the right end of the pill row. */
.mmc-tl-open {
  margin-left: auto; height: var(--mmc-pill-h); padding: 0 14px; display: flex; align-items: center; gap: 8px;
  border-radius: 999px; background: var(--mmc-surface-3); border: 1px solid var(--mmc-line);
  color: var(--mmc-text); font-family: inherit; font-size: calc(13px * var(--mmc-type)); cursor: pointer;
}
.mmc-tl-open:hover { background: var(--mmc-surface-3); border-color: var(--mmc-line-2); }
.mmc-tl-open svg { width: 16px; height: 16px; stroke: currentColor; fill: none;
  stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }

/* --- sampler pills -------------------------------------------------------- */

/* A pill that only reports. Same shape, no hover lift — it is not a control. */
.mmc-pill-static { cursor: default; }
.mmc-pill-static:hover { background: var(--mmc-surface-2); }
.mmc-pill-static svg { color: var(--mmc-dim); }
/* The seed pill's two icon buttons — the die that rolls it, the arrow that puts
   the last one back — under one rule, because they sit side by side and any
   difference between them reads as a mistake rather than as a distinction. The
   arrow inherited neither: an SVG in a button with no flex sits on the text
   baseline, so it rode above the die, and .mmc-pill svg drew it a pixel larger
   at 16. Centred both ways and the same 15px for both. */
.mmc-seed-dice, .mmc-seed-last {
  display: flex; align-items: center; justify-content: center;
  /* Narrower than a stepper's +/-, which is what .mmc-step is sized for: two
     34px boxes around 15px of glyph put 68px of nothing in front of the digits.
     Still a 26px target, and the row's rhythm is set by the ink, not the box. */
  width: 22px; padding: 0 2px;
}
.mmc-seed-dice svg, .mmc-seed-last svg {
  width: 15px; height: 15px; stroke: currentColor; fill: none;
  stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round;
}
/* The die is a closed square and the arrow an open arc, so at equal stroke the
   arrow reads lighter than its neighbour. A hair more weight, not a larger
   glyph — the boxes stay identical. */
.mmc-seed-last svg { stroke-width: 1.85; }
/* The seed is an identifier, not a quantity — nobody reads it as one billion
   and something, they compare it against another one and copy it. So it is set
   the way the sheet sets a hash: mono, tabular, every digit in its own column,
   which is what makes "is this the same seed" answerable at a glance. The width
   comes from the digit count (see samplingBar) and one ch is one digit in this
   face; the bounds below are guard rails, not the size. */
.mmc-seed-input {
  background: none; border: 0; outline: none; color: var(--mmc-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: calc(12.5px * var(--mmc-type)); text-align: center; padding: 0;
  min-width: 5ch; max-width: 21ch;
}
/* A typed value inside a pill: the manifest's "text" control, whose one user so
   far is the block list LTX's detail guidance degrades. The seed field's face —
   mono, so a comma-separated list reads as a list — with its own bounds, since
   what is in it is names rather than a fixed count of digits. */
.mmc-pill-text {
  background: none; border: 0; outline: none; color: var(--mmc-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: calc(12.5px * var(--mmc-type)); text-align: center; padding: 0;
  min-width: 3ch; max-width: 18ch;
}
/* The seed as one small pill (sampling.seedPill): two halves, like the set
   beside it — a die that rolls it, and the seed's own mark. Hidden by default —
   only the simple view shows it, and that rule is the shell's
   (styles/fullscreen.js), since which face has folded the sampler row away is
   the shell's to know. */
.mmc-seed-pill { display: none; gap: 0; padding: 0; overflow: hidden; cursor: default; }
/* One half: the same box whichever glyph it holds, on the pill or on the ghost,
   so the four glyphs land on two centres and the ghost is the pill's twin. */
.mmc-seed-cell {
  display: flex; align-items: center; justify-content: center; flex: none;
  width: 34px; height: 100%; padding: 0; background: none; border: 0;
  color: var(--mmc-dim); font: inherit;
}
.mmc-seed-cell + .mmc-seed-cell { border-left: 1px solid var(--mmc-line); }
.mmc-seed-cell > svg {
  width: 20px; height: 20px; stroke: currentColor; fill: none;
  stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round;
}
.mmc-seed-roll, .mmc-seed-id { cursor: pointer; }
/* Each half answers on its own, so both press-targets show before a click. A
   wash of ink rather than a surface: the simple view paints the pill in the
   surface a hover would otherwise reach for. */
.mmc-seed-roll:hover { color: var(--mmc-strong); background: color-mix(in srgb, var(--mmc-strong) 7%, transparent); }
.mmc-seed-roll svg { transition: transform .18s ease; }
.mmc-seed-roll:active svg { transform: rotate(90deg); }
/* The ink is the state. White: a glyph like any other, and the next render
   rolls again. Accent on a lit half: this seed, every render — the pressed
   stop of a set, in the pack's own colour for a thing that is held. Hovering
   a fresh mark shows the accent it would take. */
.mmc-seed-id { color: var(--mmc-strong); }
.mmc-seed-id:hover { color: var(--mmc-accent); background: color-mix(in srgb, var(--mmc-strong) 7%, transparent); }
.mmc-seed-pill[data-mode="kept"] .mmc-seed-id {
  color: var(--mmc-accent); background: color-mix(in srgb, var(--mmc-accent) 14%, transparent);
}
.mmc-seed-pill[data-mode="kept"] .mmc-seed-id:hover { background: color-mix(in srgb, var(--mmc-accent) 24%, transparent); }
/* The mark: five by five, mirrored, in whatever ink its holder has. Fill
   only — the pill's rule strokes every svg at 1.7, which in a 5-unit box is a
   third of a cell and welds the mark into one solid square. */
.mmc-seed-mark { display: flex; }
.mmc-seed-mark svg { display: block; width: 14px; height: 14px; stroke: none; }
.mmc-seed-fieldrow .mmc-seed-mark svg { width: 16px; height: 16px; }
.mmc-seed-mark rect { fill: currentColor; stroke: none; }
/* The last render's seed, as a ghost beside the pill — the pill's own two
   halves, in dim ink, with no fill and a dashed line, because it is an offer
   and not a state; drawn only while it differs from the seed on the pill
   (sampling.seedPill decides). Press it and it is the seed, kept. */
.mmc-seed-ghost {
  display: none; gap: 0; padding: 0; overflow: hidden; background: none;
  border: 1px dashed var(--mmc-line-2); color: var(--mmc-dim);
}
.mmc-seed-ghost .mmc-seed-cell + .mmc-seed-cell { border-left-style: dashed; border-left-color: var(--mmc-line-2); }
.mmc-seed-ghost:hover { border-style: solid; background: none; }
.mmc-seed-ghost:hover .mmc-seed-cell { color: var(--mmc-strong); }
/* The editor under the mark: the number, typeable, with its mark beside it
   following the keys, and the two ways a seed can go after a render. */
/* As wide as its two ways need, never narrower than the field wants: at a
   larger text size a fixed 250 broke "Fresh every render" onto two lines. */
.mmc-seed-pop { width: max-content; min-width: 250px; padding: 10px; }
.mmc-seed-fieldrow {
  display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 10px 0 9px;
  background: var(--mmc-bg); border: 1px solid var(--mmc-line); border-radius: 12px;
  color: var(--mmc-strong);
}
.mmc-seed-fieldrow .mmc-seed-mark { flex: none; }
.mmc-seed-field {
  flex: 1; min-width: 0; max-width: none; text-align: left;
  font-size: calc(14px * var(--mmc-type)); letter-spacing: .03em; color: var(--mmc-strong);
}
.mmc-seed-ways {
  display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 3px; margin-top: 8px;
  background: var(--mmc-bg); border: 1px solid var(--mmc-line); border-radius: 12px;
}
.mmc-seed-way {
  height: 28px; padding: 0 12px; border: 0; border-radius: 9px; background: none; color: var(--mmc-dim);
  font: inherit; font-size: calc(12.5px * var(--mmc-type)); cursor: pointer; white-space: nowrap;
}
.mmc-seed-way:hover { color: var(--mmc-text); }
.mmc-seed-way[aria-checked="true"] { background: var(--mmc-surface-3); color: var(--mmc-strong); }

/* Dim on "fixed" — the default, and the state where nothing happens to the seed
   between queues. The three that do move it read at full strength. */
.mmc-seed-mode { font-size: calc(11px * var(--mmc-type)); padding: 0 8px 0 4px; color: var(--mmc-off); }
.mmc-seed-mode.on { color: var(--mmc-text); }
/* Sampler lists are long; the popover scrolls rather than running off screen. */
.mmc-pop-scroll { max-height: 320px; overflow-y: auto; min-width: 190px; }


/* ---- the sound lane -------------------------------------------------------

   Four rows that share one axis: a header, the piece drawn to scale, the band,
   and the clock. The strip above them is not on that axis and cannot be — see
   sound.js — which is exactly why the reel is here: it is the bridge between
   the storyboard's reading and the clock's.

   The reel says which shot, the ruler says which second, and the cut guides
   carry the first answer down through the second so a cue can be seen crossing
   a boundary rather than measured against one.

   Everything inside the tracks is positioned as a percentage of the whole, so
   the lane survives the modal being resized without measuring anything. */
.mmc-snd { display: flex; flex-direction: column; gap: 6px; }
/* Sound shares the Cast disclosure's title/action grammar. Its zoom is one
   independent native viewport, never the card strip or the workflow clock. */
.mmc-snd .mmc-tl-section { min-width: 0; }
.mmc-snd .mmc-tl-section-head { background: var(--mmc-surface-2); }
.mmc-snd-content { min-width: 0; }
.mmc-snd-viewport {
  max-width: 100%; min-width: 0; overflow-x: auto; overflow-y: hidden;
  padding-bottom: 5px; scrollbar-width: thin;
  scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-snd-viewport::-webkit-scrollbar { height: 6px; }
.mmc-snd-viewport::-webkit-scrollbar-thumb { background: var(--mmc-line-3); border-radius: 3px; }
.mmc-snd-viewport::-webkit-scrollbar-track { background: transparent; }
.mmc-snd-viewport:focus-visible { outline: 1px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-snd-axis { display: flex; flex-direction: column; gap: 6px; width: 100%; min-width: 100%; }
.mmc-snd-axis > .mmc-snd-lane { box-sizing: border-box; width: 100%; flex: none; }
.mmc-snd-viewport.zoom-tool, .mmc-snd-viewport.zoom-tool * { cursor: ew-resize; }
.mmc-snd-viewport.zooming { user-select: none; }
.mmc-snd-zoom-controls { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.mmc-snd .mmc-tl-header-action {
  display: inline-flex; align-items: center; justify-content: center;
  box-sizing: border-box; min-width: 26px; max-width: 100%; height: 26px; min-height: 0;
  padding: 0 9px; border: 1px solid var(--mmc-line); border-radius: 999px;
  background: var(--mmc-surface-2); color: var(--mmc-text);
  font-family: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
}
.mmc-snd .mmc-tl-header-action:hover:not(:disabled) { border-color: var(--mmc-line-2); background: var(--mmc-surface-3); }
.mmc-snd-zoom-read {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  min-width: 4ch; text-align: center; font-variant-numeric: tabular-nums;
}
/* BEGIN Sound header button feedback */
.mmc-tl-modal .mmc-snd button.mmc-ghost.mmc-tl-header-action[aria-pressed="true"]:not(:disabled),
.mmc-tl-modal .mmc-snd button.mmc-ghost.mmc-tl-header-action:active:not(:disabled) {
  color: var(--mmc-blue); border-color: var(--mmc-blue);
  background: color-mix(in srgb, var(--mmc-blue) 18%, var(--mmc-surface-2));
}
/* END Sound header button feedback */
/* An author rule that sets display beats the user agent's hidden-attribute rule
   whatever the specificity, so the lane this hides (timeline.js, for a family
   that supplies no audio) stayed on screen with the attribute set. The spinner
   in base.js carries the same line for the same reason. */
.mmc-snd[hidden] { display: none; }
.mmc-snd-head {
  display: flex; align-items: center; gap: 10px;
  font-size: calc(11px * var(--mmc-type));
}
.mmc-snd-head .mmc-snd-name { color: var(--mmc-text); font-weight: 500; }
.mmc-snd-hint { color: var(--mmc-dim); flex: 1; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The only line that names the gestures. Dimmer than the count beside it — it
   is there to be found once and then stopped being read. */
.mmc-snd-how { color: var(--mmc-off); flex: 0 1 auto; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* At the header's own size, not .mmc-ghost's 14px — the same override the
   pass rail's Split button makes, for the same reason. */
.mmc-snd-add { flex: none; font-size: calc(11px * var(--mmc-type)); }

/* The piece to scale. Deliberately slight — it is a ruler, not a second strip,
   and anything taller starts competing with the cards it is explaining. */
.mmc-snd-reel { position: relative; height: calc(17px * var(--mmc-type)); }
.mmc-snd-pass {
  position: absolute; top: 0; bottom: 0;
  display: flex; align-items: center; justify-content: center;
  background: var(--mmc-surface-3); border-radius: 3px;
  color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type));
  /* The gap between passes is the cut, and it is drawn by inset rather than by
     a margin so the block's own left edge stays the true frame it starts on —
     which is what the lane below snaps to. */
  box-shadow: inset 1px 0 0 var(--mmc-bg), inset -1px 0 0 var(--mmc-bg);
  overflow: hidden;
}
/* Supplied footage: solid, because that film exists — the same statement the
   strip makes about a clip card. */
.mmc-snd-pass.clip { background: var(--mmc-wash-2); color: var(--mmc-text); }
.mmc-snd-pass.kept { background: var(--mmc-wash-2); }
.mmc-snd-pass.unshot { background: none; box-shadow: inset 0 0 0 1px var(--mmc-line); }
/* Pointing at a shot is a question about where it is, and the lane answers. */
.mmc-snd-pass:hover { color: var(--mmc-text); background: var(--mmc-wash-3); }

/* The lane holds two zones that share its axis and must never overlap: the band,
   which is placed in time, and the gutter, which belongs to the cards. A
   reference drawn across a block would read as being *under* it — as though it
   were the sound there — which is the one thing this surface must not imply. */
.mmc-snd-lane {
  position: relative; height: calc(52px * var(--mmc-type));
  border-radius: 8px; background: var(--mmc-surface); overflow: hidden;
  border: 1px solid var(--mmc-line);
}
.mmc-snd-lane.has-refs { height: calc(68px * var(--mmc-type)); }

/* Where the shots cut, drawn through the sound rather than beside it. Dashed
   so it reads as a guide and not as an edge of something — the only solid
   vertical lines in this lane are the ends of blocks, and a cut is not one. */
/* Over the band rather than under it. Under, a cut vanished the moment a block
   or a gap's own fill was laid across it — which is every cut worth seeing.
   Stopped at the gutter, because a reference belongs to a shot and drawing the
   shot's own boundary through it would say it was placed in time. */
.mmc-snd-cuts { position: absolute; inset: 0; z-index: 2; pointer-events: none; }
.mmc-snd-lane.has-refs .mmc-snd-cuts { bottom: calc(16px * var(--mmc-type)); }
.mmc-snd-cut {
  position: absolute; top: 0; bottom: 0; width: 1px; margin-left: -1px;
  background: repeating-linear-gradient(180deg,
    color-mix(in srgb, var(--mmc-ink) 42%, transparent) 0 4px, transparent 4px 8px);
}
/* The stretch one shot owns, lit while its block in the reel is pointed at.
   Bracketed at both ends, because the question being asked is where it starts
   and stops and a wash alone answers neither precisely. */
.mmc-snd-shot {
  position: absolute; top: 0; bottom: 0; opacity: 0; pointer-events: none;
  background: var(--mmc-wash-2); transition: opacity .12s ease;
  box-shadow: inset 1px 0 0 var(--mmc-line-3), inset -1px 0 0 var(--mmc-line-3);
}
.mmc-snd-shot.on { opacity: 1; }
/* The band. Always full: what is not a block is a gap, and a gap is the model
   writing the sound rather than an absence. */
.mmc-snd-band { position: absolute; left: 0; right: 0; top: 0; bottom: 0; }
.mmc-snd-lane.has-refs .mmc-snd-band { bottom: calc(16px * var(--mmc-type)); }
.mmc-snd-refs {
  position: absolute; left: 0; right: 0; bottom: 0;
  height: calc(16px * var(--mmc-type));
  border-top: 1px solid var(--mmc-line);
  background: var(--mmc-bg);
}
/* The perforations, in a layer of their own under the band. A drag redraws them
   on every move — the block it is carrying leaves one stretch and covers
   another — and it cannot redraw the list the block itself is in without
   pulling the pointer out of the document with it. */
.mmc-snd-gaps { position: absolute; left: 0; right: 0; top: 0; bottom: 0; }
.mmc-snd-lane.has-refs .mmc-snd-gaps { bottom: calc(16px * var(--mmc-type)); }

/* Perforated, in the same grammar the strip uses for film that does not exist
   yet. The label is dim and small: it names the state, it does not advertise
   it. */
.mmc-snd-gap {
  position: absolute; top: 0; bottom: 0;
  display: flex; align-items: center; justify-content: center;
  background-image: repeating-linear-gradient(90deg,
    var(--mmc-surface-3) 0 7px, transparent 7px 17px);
  color: var(--mmc-off); font-size: calc(9px * var(--mmc-type));
  letter-spacing: .04em; pointer-events: none;
}
.mmc-snd-gap span { background: var(--mmc-surface); padding: 0 6px; border-radius: 4px; }

/* A laid-down track. The blue is the trim bar's, on purpose: what you drag here
   is the same act as what you drag in the trim modal, and a second accent for
   it would say they were different things. */
.mmc-snd-block {
  position: absolute; top: 3px; bottom: 3px;
  container-type: inline-size;
  border-radius: 6px; overflow: hidden; cursor: grab;
  background: color-mix(in srgb, var(--mmc-blue) 26%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mmc-blue) 55%, transparent);
}
.mmc-snd-block:active { cursor: grabbing; }
.mmc-snd-block:hover { background: color-mix(in srgb, var(--mmc-blue) 34%, transparent); }
.mmc-snd-block:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 1px; }
/* Lifted over its neighbours while it is being dragged, so a block butted up
   against a wall still reads as the one in hand. */
.mmc-snd-block.dragging {
  z-index: 3; background: color-mix(in srgb, var(--mmc-blue) 40%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mmc-blue) 85%, transparent),
              0 2px 10px var(--mmc-shadow-soft);
}
.mmc-snd-wave {
  position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;
}
/* Inset past the grips at both ends, so the name never sits on a handle. The
   shadow is what keeps it readable over a loud waveform — a scrim box behind it
   would cut a hole in the very thing the block is drawn to show. */
.mmc-snd-label {
  position: absolute; left: 13px; right: 13px; top: 4px;
  display: flex; gap: 6px; align-items: baseline; justify-content: space-between;
  pointer-events: none;
  font-size: calc(10px * var(--mmc-type)); overflow: hidden; white-space: nowrap;
  text-shadow: 0 1px 3px var(--mmc-bg), 0 0 6px var(--mmc-bg);
}
.mmc-snd-file { color: var(--mmc-text); overflow: hidden; text-overflow: ellipsis; }
.mmc-snd-len { color: var(--mmc-dim); flex: none; font-variant-numeric: tabular-nums; }

/* Wide enough to grab on a trackpad, narrow enough not to eat a short block.
   Drawn at rest, unlike the rest of this pack's handles: the whole complaint
   about this lane was that nothing said a block could be trimmed, and a handle
   that only exists once you are already on top of it says it too late. Faint
   until then, so six tracks do not read as a fence. */
.mmc-snd-grip {
  position: absolute; top: 0; bottom: 0; width: 11px; border: 0; padding: 0;
  background: none; cursor: ew-resize; opacity: .5;
  transition: opacity .12s ease;
}
.mmc-snd-grip.head { left: 0; }
.mmc-snd-grip.tail { right: 0; }
.mmc-snd-block:hover .mmc-snd-grip,
.mmc-snd-block.dragging .mmc-snd-grip,
.mmc-snd-grip:focus-visible { opacity: 1; }
.mmc-snd-grip::after {
  content: ""; position: absolute; top: 4px; bottom: 4px; left: 4px; width: 3px;
  border-radius: 2px; background: var(--mmc-blue);
  box-shadow: 0 0 0 1px var(--mmc-scrim-2);
}
.mmc-snd-grip:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }

/* Takes the track off the lane. Bottom right, because the label runs along the
   top and the grips hold both ends — this is the one corner of a block nothing
   else is using, on a block as narrow as the shortest one the lane allows.
   Drawn at rest on the grips' terms and faint like them, so a lane of six
   tracks is not a row of crosses.

   The box is always this size and only ever paints when the block is under the
   pointer. That split is the whole control: the target has to be constant or
   the press lands on a cross that grew after the aim, and the chrome has to be
   conditional or every block wears a button it is not being asked about. What
   is left at rest is a faint mark, which is all the resting state has to say —
   there is something here — and what arrives on hover is a chip solid enough to
   read over a waveform's loudest stretch, which is what this corner is. */
.mmc-snd-drop {
  position: absolute; right: 11px; bottom: 2px; z-index: 2;
  display: grid; place-items: center; width: 18px; height: 18px;
  border: 1px solid transparent; border-radius: 5px; padding: 0;
  background: none; cursor: pointer; color: var(--mmc-text); opacity: .5;
  transition: opacity .12s ease, background .12s ease, border-color .12s ease;
}
.mmc-snd-drop svg {
  width: 11px; height: 11px; stroke: currentColor; fill: none;
  stroke-width: 2; stroke-linecap: round;
  /* The mark carries its own legibility at rest, when it has no chip behind it
     and the peaks it is drawn over are whatever the file happens to be loud at. */
  filter: drop-shadow(0 1px 2px var(--mmc-bg)) drop-shadow(0 0 4px var(--mmc-bg));
}
.mmc-snd-block:hover .mmc-snd-drop, .mmc-snd-drop:focus-visible {
  opacity: 1; background: var(--mmc-scrim-2);
  border-color: color-mix(in srgb, var(--mmc-blue) 55%, transparent);
}
.mmc-snd-block:hover .mmc-snd-drop svg, .mmc-snd-drop:focus-visible svg { filter: none; }
.mmc-snd-drop:hover {
  color: var(--mmc-warn);
  background: color-mix(in srgb, var(--mmc-warn) 18%, var(--mmc-scrim-2));
  border-color: color-mix(in srgb, var(--mmc-warn) 65%, transparent);
}
.mmc-snd-drop:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 1px; }
/* Nothing to remove mid-drag, and a cross under the pointer during one is a
   target the gesture can end on by accident. */
.mmc-snd-block.dragging .mmc-snd-drop { opacity: 0; pointer-events: none; }

/* Beside delete, outside the trim grips. The existing clip's visual width and
   drag geometry do not change; exceptionally tiny clips keep a vertical pair. */
.mmc-snd-magnet {
  position: absolute; right: 35px; bottom: 2px; z-index: 2;
  display: grid; place-items: center; width: 18px; height: 18px;
  border: 1px solid transparent; border-radius: 5px; padding: 0;
  background: none; cursor: pointer; color: var(--mmc-text); opacity: .5;
}
.mmc-snd-magnet svg {
  width: 12px; height: 12px; stroke: currentColor; fill: none;
  stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
  filter: drop-shadow(0 1px 2px var(--mmc-bg));
}
.mmc-snd-block:hover .mmc-snd-magnet,
.mmc-snd-magnet:focus-visible, .mmc-snd-magnet[aria-pressed="true"] {
  opacity: 1; background: var(--mmc-scrim-2);
  border-color: color-mix(in srgb, var(--mmc-blue) 55%, transparent);
}
.mmc-snd-magnet[aria-pressed="true"] { color: var(--mmc-accent); }
.mmc-snd-magnet:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 1px; }
.mmc-snd-block.dragging .mmc-snd-magnet { opacity: 0; pointer-events: none; }
@container (max-width: 58px) {
  .mmc-snd-drop { right: 2px; width: 14px; }
  .mmc-snd-magnet { right: 21px; width: 14px; }
}
@container (max-width: 36px) {
  .mmc-snd-drop { height: 14px; }
  .mmc-snd-magnet { right: 2px; bottom: 19px; height: 14px; }
  .mmc-snd-label { visibility: hidden; }
}

/* Where the block has got to, while it is being moved or trimmed. The piece's
   clock, not the file's: a drag is a question about the cut. Clamped off the
   lane's own edges so a block at 0:00 still reads its numbers in full. */
.mmc-snd-read {
  position: absolute; top: 50%; z-index: 4; transform: translate(-50%, -50%);
  /* Built with the lane and moved by the drag, so it has to be invisible until
     there is a drag to talk about. */
  opacity: 0;
  display: flex; gap: 7px; align-items: baseline; pointer-events: none;
  padding: 3px 8px; border-radius: 5px; white-space: nowrap;
  background: var(--mmc-float); border: 1px solid var(--mmc-line-2);
  box-shadow: 0 2px 10px var(--mmc-shadow-soft);
  font-size: calc(10px * var(--mmc-type)); font-variant-numeric: tabular-nums;
}
.mmc-snd-read.on { opacity: 1; }
.mmc-snd-read-at { color: var(--mmc-text); }
.mmc-snd-read-len { color: var(--mmc-accent); }

/* The clock. Ticks only where a number is written — a ruler with minor marks
   between them would out-detail the band it is measuring. */
.mmc-snd-ruler {
  position: relative; height: calc(15px * var(--mmc-type));
  font-size: calc(9px * var(--mmc-type)); color: var(--mmc-off);
  font-variant-numeric: tabular-nums;
}
.mmc-snd-tick { position: absolute; top: 0; }
.mmc-snd-tick::before {
  content: ""; position: absolute; top: 0; left: -1px; width: 1px; height: 4px;
  background: var(--mmc-line-3);
}
.mmc-snd-tick span {
  position: absolute; top: 5px; left: 0; transform: translateX(-50%);
  white-space: nowrap;
}
.mmc-snd-tick.first span { transform: none; }
/* The length of the piece, hung inside its own end so it cannot be clipped. */
.mmc-snd-tick.last span { transform: translateX(-100%); }
.mmc-snd-tick.last { color: var(--mmc-dim); }

/* An imitation reference, under the card it is attached to. A hairline because
   it is not placed in time — the shot decides where it is — and dashed because
   what it asks for is a resemblance rather than a signal. */
.mmc-snd-ref {
  position: absolute; top: 2px; bottom: 2px;
  display: flex; align-items: center; padding: 0 6px; overflow: hidden;
  border-radius: 3px;
  border: 1px dashed color-mix(in srgb, var(--mmc-ink) 22%, transparent);
  color: var(--mmc-off); font-size: calc(9px * var(--mmc-type));
  white-space: nowrap; cursor: help;
}
/* The one take that is not imitation never draws as a hairline — it is the
   signal itself and appears as a block. Named here so the rule is visible
   rather than only implied by sound.js filtering it out. */
.mmc-snd-ref.take-copy { display: none; }

/* Why a drag stopped where it did. One hairline in the accent, which is the
   pack's word for "here". */
.mmc-snd-snap {
  position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px;
  z-index: 5; background: var(--mmc-accent); opacity: 0; pointer-events: none;
}
.mmc-snd-snap.on { opacity: .9; }
/* Read-only feedback for the existing magnet. Its line stays on the exact
   boundary; the caption is clamped inside the lane and never takes pointer input. */
.mmc-snd-snap-hint {
  position: absolute; top: 3px; z-index: 7; display: flex; flex-direction: column;
  gap: 1px; width: max-content; max-width: calc(100% - 12px); box-sizing: border-box;
  padding: 3px 7px; border: 1px solid var(--mmc-accent); border-radius: 6px;
  background: var(--mmc-scrim-3); color: var(--mmc-text);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
  pointer-events: none; transform: translateX(-50%); opacity: 0;
}
.mmc-snd-snap-hint.on { opacity: 1; }
.mmc-snd-snap-labels { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.mmc-snd-snap-time { color: var(--mmc-dim); white-space: nowrap; }

/* --- compact cards without ready previews --- */
/* With media hidden, size each card from its readable controls rather than
   its duration or the tallest neighbouring seam. Names still occupy one
   ellipsized line, but must not dictate the card's intrinsic width. */
.mmc-tl-strip:not(.individual-preview) .mmc-tl-pass-cards {
  align-items: flex-start;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-pass-cards > .mmc-tl-card {
  width: max-content !important; min-width: 0 !important; align-self: flex-start;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-card-name,
.mmc-tl-strip:not(.individual-preview) .mmc-tl-clip-name {
  contain: inline-size;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-clip-name {
  display: block;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-clip > .mmc-tl-card-meta {
  contain: inline-size; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-card-frame-fact {
  flex: none; white-space: nowrap; overflow-wrap: normal;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-card-edit-tools > .mmc-tl-edit {
  white-space: nowrap; overflow-wrap: normal;
}
/* Caption facts occupy their own centered row, without contributing a
   long label to the intrinsic width of the controls below them. */
.mmc-tl-strip:not(.individual-preview) .mmc-tl-card:not(.mmc-tl-clip) > .mmc-tl-card-meta {
  flex-direction: column; align-items: stretch;
}
.mmc-tl-strip:not(.individual-preview) .mmc-tl-card:not(.mmc-tl-clip) > .mmc-tl-card-meta > span {
  flex: none; contain: inline-size; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; overflow-wrap: normal;
}
/* --- end compact cards without ready previews --- */

/* BEGIN looping card titles */
.mmc-tl-title-loop {
  display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.mmc-tl-title-track {
  display: inline-block; position: relative; vertical-align: bottom; white-space: nowrap;
}
.mmc-tl-title-loop.scrolling { text-overflow: clip; }
.mmc-tl-title-loop.scrolling > .mmc-tl-title-track {
  animation: mmc-title-loop var(--mmc-title-duration) linear infinite;
  animation-delay: 1s;
}
.mmc-tl-title-loop.scrolling > .mmc-tl-title-track::after {
  content: attr(data-mmc-loop-title); position: absolute; left: calc(100% + 48px); top: 0;
}
.mmc-tl-title-loop:focus-visible > .mmc-tl-title-track { animation-play-state: paused; }
@keyframes mmc-title-loop {
  0% { transform: translateX(0); }
  100% { transform: translateX(calc(-1 * var(--mmc-title-distance))); }
}
@media (prefers-reduced-motion: reduce) {
  .mmc-tl-title-loop.scrolling { text-overflow: ellipsis; }
  .mmc-tl-title-loop.scrolling > .mmc-tl-title-track { animation: none; }
  .mmc-tl-title-loop.scrolling > .mmc-tl-title-track::after { content: none; }
}
/* END looping card titles */

/* A delivered-file preview grows the existing card, not a second bordered
   card. The optional large viewer reuses the same read-only controls. */

.mmc-timeline-preview-summary, .mmc-timeline-preview-status {
  flex: none; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); line-height: 1.5;
}
.mmc-timeline-preview-status { color: var(--mmc-bad); }
.mmc-timeline-preview .mmc-reference-preview-foot { align-items: center; }
.mmc-adopted-toolbar, .mmc-adopted-modes, .mmc-adopted-actions,
.mmc-adopted-working {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
}
.mmc-adopted-toolbar { justify-content: space-between; gap: 8px 12px; }
.mmc-adopted-toolbar[hidden], .mmc-adopted-warning[hidden],
.mmc-adopted-report[hidden] { display: none; }
.mmc-adopted-modes {
  background: var(--mmc-inset, #171717); border: 1px solid var(--mmc-line);
  border-radius: 999px; padding: 3px;
}
.mmc-adopted-modes .mmc-pill:not(.on) { background: transparent; border-color: transparent; }
.mmc-adopted-actions .mmc-pill { display: inline-flex; align-items: center; gap: 5px; }
.mmc-adopted-warning {
  font-size: calc(11px * var(--mmc-type)); line-height: 1.55; color: var(--mmc-dim);
  border-left: 2px solid var(--mmc-accent, #f2ab46); padding: 2px 8px;
  max-height: 4.8em; overflow: auto;
}
.mmc-adopted-player {
  width: 100%; height: 100%; min-width: 0; min-height: 0; display: flex; flex-direction: column;
}
.mmc-adopted-screen {
  width: 100%; flex: 1; min-height: 0; display: grid; place-items: center;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr); overflow: hidden; background: #101010;
}
.mmc-adopted-picture { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.mmc-adopted-transport {
  display: grid; align-items: center; grid-template-columns: auto minmax(48px, 1fr) auto auto auto;
  gap: 8px; padding: 6px 10px; background: var(--mmc-panel, #222);
  border-top: 1px solid var(--mmc-line);
}
.mmc-adopted-play { min-width: 30px; font-size: 12px; }
.mmc-adopted-slider { min-width: 0; width: 100%; accent-color: var(--mmc-accent, #f2ab46); }
.mmc-adopted-clock, .mmc-adopted-segment, .mmc-adopted-working {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.mmc-adopted-segment {
  padding: 3px 7px; border-radius: 999px; border: 1px solid var(--mmc-line);
}
.mmc-adopted-spinner {
  width: 12px; height: 12px; box-sizing: border-box; border: 2px solid var(--mmc-line);
  border-right-color: var(--mmc-accent, #f2ab46); border-radius: 50%;
  animation: mmc-adopted-spin .75s linear infinite;
}
@keyframes mmc-adopted-spin { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .mmc-adopted-spinner { animation: none; } }
.mmc-adopted-report {
  display: grid; gap: 4px; max-height: min(20vh, 160px); overflow: auto; scrollbar-width: thin;
}
.mmc-adopted-report-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px;
  background: var(--mmc-inset, #171717); border: 1px solid var(--mmc-line); border-radius: 8px;
  padding: 5px 9px; color: inherit; text-align: left; cursor: pointer; font: inherit;
}
.mmc-adopted-report-row:hover { border-color: var(--mmc-accent, #f2ab46); }
.mmc-adopted-report-row strong { min-width: 72px; font-size: calc(11px * var(--mmc-type)); }
.mmc-adopted-metrics {
  display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 6px; row-gap: 2px;
  margin: 0; font-size: calc(11px * var(--mmc-type));
}
.mmc-adopted-metrics dt { color: var(--mmc-dim); }
.mmc-adopted-metrics dd { margin: 0 8px 0 0; font-variant-numeric: tabular-nums; }
/* Reserve the media area at the same size before the first frame arrives. */
.mmc-overlay.mmc-joint-overlay {
  box-sizing: border-box; padding: clamp(8px, 2vw, 20px);
  align-items: safe center; overflow: auto; overscroll-behavior: contain;
}
.mmc-modal.mmc-joint-dialog {
  --mmc-joint-frame-height: clamp(108px, 43dvh, 410px);
  box-sizing: border-box; flex: none; width: min(820px, 100%); height: auto;
  min-width: 0; border-radius: 16px; font-size: calc(12px * var(--mmc-type)); line-height: 1.45;
}
.mmc-joint-dialog .mmc-modal-head { gap: 9px; padding: 10px 14px; }
.mmc-joint-dialog h2 { margin: 0; color: var(--mmc-strong); font-size: 1.25em; overflow-wrap: anywhere; }
.mmc-joint-dialog .mmc-close { display: grid; place-items: center; flex: none; padding: 0; }
.mmc-joint-glyph {
  display: grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 8px;
  color: var(--mmc-accent); background: color-mix(in srgb, var(--mmc-accent) 12%, transparent);
}
.mmc-joint-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 12px 14px; }
.mmc-joint-detail, .mmc-joint-settings {
  display: grid; grid-template-columns: minmax(0, 1fr); border: 1px solid var(--mmc-line);
  border-radius: 10px; background: var(--mmc-tint);
}
.mmc-joint-detail { gap: 3px; padding: 9px 11px; color: var(--mmc-dim); overflow-wrap: anywhere; }
.mmc-joint-detail strong { color: var(--mmc-strong); }
.mmc-joint-detail.blocked {
  border-color: color-mix(in srgb, var(--mmc-warn) 38%, var(--mmc-line)); color: var(--mmc-text);
}
.mmc-joint-detail > button { justify-self: start; }
.mmc-joint-card-status { min-width: 0; }
.mmc-joint-card-heading, .mmc-joint-page, .mmc-joint-cards, .mmc-joint-cards li {
  display: flex; align-items: center; gap: 5px;
}
.mmc-joint-card-heading { justify-content: space-between; margin-bottom: 4px; }
.mmc-joint-cards { flex-wrap: wrap; list-style: none; padding: 0; margin: 0; }
.mmc-joint-cards li {
  max-width: 100%; flex-wrap: wrap; border: 1px solid var(--mmc-line); padding: 3px 8px;
  border-radius: 999px; background: var(--mmc-tint); color: var(--mmc-dim);
}
.mmc-joint-cards strong { color: var(--mmc-text); }
.mmc-joint-cards [data-status="processing"] { border-color: var(--mmc-accent); color: var(--mmc-accent); }
.mmc-joint-cards [data-status="stale"] { color: var(--mmc-warn); }
.mmc-joint-cards [data-status="completed"] { color: var(--mmc-strong); }
.mmc-joint-setting, .mmc-joint-setting-controls {
  display: flex; align-items: center; flex-wrap: wrap; gap: 5px 8px;
}
.mmc-joint-setting { justify-content: space-between; padding: 7px 10px; }
.mmc-joint-setting + .mmc-joint-setting { border-top: 1px solid var(--mmc-line); }
.mmc-joint-setting > span { flex: 1 1 160px; min-width: 0; overflow-wrap: anywhere; }
.mmc-joint-setting-controls { margin-inline-start: auto; }
.mmc-joint-setting > .mmc-set-seg-row { margin-inline-start: auto; }
.mmc-joint-dialog .mmc-pill {
  height: auto; min-height: calc(28px * var(--mmc-type)); white-space: normal; padding: 4px 11px;
}
.mmc-joint-reset {
  display: grid; place-items: center; width: calc(28px * var(--mmc-type)); height: calc(28px * var(--mmc-type));
  padding: 0; border: 1px solid var(--mmc-line); border-radius: 50%;
  background: var(--mmc-surface); color: var(--mmc-dim); cursor: pointer;
}
.mmc-joint-reset:hover:not(:disabled), .mmc-joint-reset:focus-visible { color: var(--mmc-accent); }
.mmc-joint-settings button:disabled { cursor: default; opacity: .55; }
.mmc-joint-actions {
  display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px;
  padding: 8px 14px; border-top: 1px solid var(--mmc-line);
}
.mmc-joint-destination { align-self: center; margin-inline-end: auto; color: var(--mmc-dim); font-size: 1em; }
.mmc-joint-actions .mmc-joint-start:not(:disabled) {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-on-accent);
}
.mmc-joint-actions .mmc-joint-start:hover:not(:disabled) { filter: brightness(1.08); }
.mmc-joint-dialog .mmc-task-preview { min-height: 0; padding: 0; border-radius: 10px; }
.mmc-joint-dialog .mmc-task-preview-frame,
.mmc-joint-result .mmc-adopted-screen { height: var(--mmc-joint-frame-height); min-height: 0; flex: none; }
.mmc-joint-dialog .mmc-task-preview-frame { background: #101010; }
.mmc-joint-result:not([hidden]) ~ .mmc-task-preview { grid-template-rows: auto; }
.mmc-joint-result:not([hidden]) ~ .mmc-task-preview .mmc-task-preview-frame { display: none; }
.mmc-joint-result {
  min-width: 0; overflow: hidden; border: 1px solid var(--mmc-line); border-radius: 10px;
}
.mmc-joint-result .mmc-adopted-player:fullscreen .mmc-adopted-screen { height: auto; flex: 1; }
.mmc-joint-file { padding: 6px 9px; overflow-wrap: anywhere; color: var(--mmc-dim); }
.mmc-joint-activity { color: var(--mmc-dim); overflow-wrap: anywhere; line-height: 1.4; }
.mmc-joint-dialog [hidden] { display: none !important; }
@media (max-height: 620px) {
  .mmc-modal.mmc-joint-dialog { --mmc-joint-frame-height: clamp(76px, 25dvh, 150px); }
}
@media (max-width: 520px) {
  .mmc-adopted-transport { grid-template-columns: auto minmax(24px, 1fr) auto auto; gap: 4px; }
  .mmc-adopted-transport .mmc-adopted-segment { display: none; }
}
.mmc-seam-preview-tools { display: grid; gap: 6px; }
@media (min-width: 801px) {
  .mmc-seam-video-adjustments:has(.mmc-seam-preview-tools) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 800px) {
  .mmc-seam-video-adjustments > .mmc-seam-preview-tools { grid-column: 1 / -1; }
}
.mmc-seam-pin-actions { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.mmc-tl-card > .mmc-seam-pin-actions { justify-content: center; text-align: center; }
.mmc-tl-card > .mmc-seam-pin-actions > .mmc-pill { height: calc(28px * var(--mmc-type)); }
.mmc-tl-card-small :is(.mmc-aligned-guide-controls, .mmc-tl-card-guide-source) { display: none; }
.mmc-tl-card > .mmc-tl-card-guide-filename { display: none; }
.mmc-tl-card.mmc-tl-card-small > .mmc-tl-card-guide-filename {
  display: block; align-self: center; max-inline-size: 100%; overflow: hidden; white-space: nowrap;
  text-overflow: ellipsis; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
}
.mmc-seam-pin-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); gap: 8px; }
.mmc-seam-pin-form label { display: grid; align-content: start; gap: 4px; }
.mmc-seam-pin-form label:has(input[type="checkbox"]) { display: flex; align-items: center; }
.mmc-seam-pin-form input[type="number"] { width: 100%; }
.mmc-footage-edit { max-width: min(640px, 100%); }
.mmc-loop-overlay { overscroll-behavior: contain; }
.mmc-modal.mmc-loop-dialog { width: min(880px, 100%); max-width: none; }
.mmc-loop-dialog .mmc-modal-head { gap: 12px; padding: 14px 18px; }
.mmc-loop-mark {
  display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 10px;
  color: var(--mmc-accent); background: color-mix(in srgb, var(--mmc-accent) 13%, transparent);
}
.mmc-loop-heading { flex: 1; min-width: 0; display: grid; gap: 3px; }
.mmc-loop-heading h2 { margin: 0; color: var(--mmc-strong); font-size: calc(16px * var(--mmc-type)); line-height: 1.3; }
.mmc-loop-dialog .mmc-close { display: grid; place-items: center; padding: 0; }
.mmc-loop-dialog .mmc-seam-options-content { gap: 14px; padding: 14px 18px; }
.mmc-loop-settings { display: grid; gap: 10px; }
.mmc-loop-summary, .mmc-loop-ends { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mmc-loop-summary { grid-template-columns: minmax(0, 1fr) minmax(126px, 1fr); align-items: end; }
.mmc-loop-summary > label, .mmc-loop-end > label:first-child, .mmc-loop-editor { display: grid; min-width: 0; gap: 6px; }
.mmc-loop-summary > label > span, .mmc-loop-end > label:first-child > span, .mmc-loop-prompt-head > span {
  color: var(--mmc-strong); font-size: calc(12px * var(--mmc-type)); font-weight: 600; line-height: 1.35;
}
.mmc-loop-anchors {
  min-width: 0; min-height: calc(34px * var(--mmc-type)); box-sizing: border-box; display: flex;
  align-items: center; flex-wrap: wrap; gap: 5px 8px; padding: 4px 8px; border-radius: 9px;
  border: 1px solid var(--mmc-line); background: var(--mmc-tint);
  font-size: calc(12px * var(--mmc-type)); font-weight: 600; line-height: 1.3;
}
.mmc-loop-anchor {
  padding: 2px 7px; border-radius: 6px; color: var(--mmc-accent);
  background: color-mix(in srgb, var(--mmc-accent) 11%, transparent);
  font-variant-numeric: tabular-nums;
}
.mmc-loop-arrow { color: var(--mmc-dim); }
.mmc-loop-end {
  display: grid; align-content: start; gap: 8px; min-width: 0; padding: 9px 11px;
  border: 1px solid var(--mmc-line); border-radius: 10px; background: var(--mmc-tint);
}
.mmc-loop-audio {
  display: flex; align-items: center; gap: 6px; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.35;
}
.mmc-loop-audio input { margin: 0; flex: none; accent-color: var(--mmc-accent); }
.mmc-loop-prompt-head { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 10px; }
.mmc-loop-prompt-head .mmc-set-seg-row { margin-inline-start: auto; }
.mmc-loop-added-time { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-loop-editor .mmc-loop-prompt {
  display: block; height: 348px; min-height: 108px; padding: 10px 12px;
  font-size: calc(13px * var(--mmc-type)); line-height: 1.55; resize: vertical;
}
.mmc-loop-editor .mmc-loop-prompt:disabled {
  background: var(--mmc-tint); border-color: var(--mmc-line); color: var(--mmc-dim); resize: none; cursor: default;
}
.mmc-loop-prompt:disabled::placeholder { color: var(--mmc-dim); opacity: 1; }
.mmc-loop-footer {
  display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding: 10px 18px;
  border-top: 1px solid var(--mmc-line);
}
.mmc-loop-footer .mmc-pill { height: auto; min-height: calc(32px * var(--mmc-type)); padding: 4px 13px; }
.mmc-loop-footer .mmc-pill.on:not(:disabled) {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-on-accent);
}
.mmc-loop-footer .mmc-pill.on:hover:not(:disabled) { filter: brightness(1.08); }
@media (max-height: 720px) {
  .mmc-loop-editor .mmc-loop-prompt { height: clamp(160px, 40dvh, 348px); }
}
@media (max-width: 500px) {
  .mmc-loop-dialog .mmc-modal-head, .mmc-loop-dialog .mmc-seam-options-content,
  .mmc-loop-footer { padding-inline: 11px; }
  .mmc-loop-ends { grid-template-columns: minmax(0, 1fr); }
}
.mmc-motion-bridge-notice {
  margin: 0; padding: 9px 11px; border-left: 2px solid var(--mmc-accent);
  border-radius: 4px; color: var(--mmc-text); background: var(--mmc-wash);
  line-height: 1.45; font-size: calc(12px * var(--mmc-type));
}
.mmc-tl-seam .mmc-tl-motion-bridge {
  display: flex; justify-content: center; gap: 3px; min-width: 0; white-space: normal;
  padding: 5px 4px; color: var(--mmc-accent); border-color: var(--mmc-line-2);
}
.mmc-tl-motion-bridge:disabled { color: var(--mmc-dim); }
.mmc-footage-edit .mmc-adopted-modes { align-self: flex-start; }
.mmc-footage-edit-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.mmc-tl-strip.individual-preview .mmc-tl-pass-cards { align-items: flex-start; }
.mmc-card-preview {
  width: 100%; min-width: 0; box-sizing: border-box; margin-top: 10px;
  padding-top: 10px; border-top: 1px solid var(--mmc-line);
}
.mmc-card-preview-stage {
  position: relative; width: 100%; min-width: 0; overflow: hidden;
  border-radius: 8px; background: #111; cursor: pointer;
}
.mmc-card-preview-stage:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-card-preview-media { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.mmc-card-preview-frame { display: block; width: 100%; height: 100%; object-fit: contain; }
.mmc-card-preview-controls {
  display: grid; grid-template-columns: 24px minmax(0, 1fr) 24px;
  align-items: center; gap: 2px 5px; margin-top: 5px; min-width: 0;
}
.mmc-card-preview-controls:has(.mmc-card-preview-handoff) { grid-template-columns: 24px minmax(0, 1fr) 24px 24px; }
.mmc-card-preview-handoff { grid-column: 4; grid-row: 1; }
.mmc-card-preview-controls button {
  display: inline-grid; place-items: center;
  flex: 0 0 auto; border: 0; border-radius: 50%; background: transparent;
  color: var(--mmc-text); min-width: 24px; min-height: 24px; padding: 2px;
  font: inherit; cursor: pointer;
}
.mmc-card-preview-controls button:hover { background: var(--mmc-surface-3); }
.mmc-card-preview-controls button:disabled { opacity: .45; cursor: default; }
.mmc-card-preview-scrub { grid-column: 2; grid-row: 1; width: 100%; min-width: 0; accent-color: var(--mmc-accent); margin: 0; }
.mmc-card-preview-mute { grid-column: 3; grid-row: 1; }
/* Preview volume is a body-portal choice, clear of the cards' clipping strip.
   A native vertical range puts 100% at the top and 0% at the bottom. */
.mmc-pop.mmc-card-preview-volume-pop {
  min-width: 0; width: min(calc(72px * var(--mmc-type)), calc(100vw - 16px));
  max-height: calc(100vh - 16px); box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; gap: 10px;
  padding: 12px 10px; border-radius: 18px; overflow: hidden;
}
.mmc-card-preview-volume-slider {
  writing-mode: vertical-lr; direction: rtl; margin: 0;
  width: calc(22px * var(--mmc-type));
  height: min(calc(150px * var(--mmc-type)), calc(100vh - 96px));
  min-height: 48px; accent-color: var(--mmc-accent); cursor: pointer;
}
.mmc-card-preview-volume-slider:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 3px; border-radius: 999px;
}
.mmc-card-preview-volume-read {
  font-family: inherit; font-size: calc(11px * var(--mmc-type));
  color: var(--mmc-text); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mmc-card-preview-clock {
  grid-column: 1 / -1; grid-row: 2; text-align: center; color: var(--mmc-dim);
  font-size: calc(9px * var(--mmc-type)); white-space: nowrap;
}
.mmc-card-preview-shared, .mmc-card-preview-status, .mmc-card-preview-unavailable {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); line-height: 1.4;
  white-space: normal; overflow-wrap: anywhere;
}
.mmc-card-preview-shared { margin-bottom: 5px; }
.mmc-card-preview-status { margin-top: 5px; }
.mmc-card-preview-unavailable { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--mmc-line); }
.mmc-tl-card.mmc-tl-reference-overflow,
.mmc-tl-pass.on .mmc-tl-card.mmc-tl-reference-overflow {
  border-color: var(--mmc-bad-solid);
}
.mmc-tl-reference-overflow > [data-mmc-preview-empty] { display: none; }
.mmc-tl-card-reference-warning {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px;
  min-height: 32px; margin-top: 6px; padding-top: 9px;
  border-top: 1px solid var(--mmc-line);
  color: var(--mmc-dim); overflow-wrap: anywhere;
}
.mmc-tl-card-reference-warning[hidden] { display: none; }
.mmc-tl-strip:not(.individual-preview) .mmc-tl-card-reference-warning { contain: inline-size; }
.mmc-tl-card-reference-warning > strong {
  color: var(--mmc-strong); font-size: calc(15px * var(--mmc-type)); font-weight: 700;
}
.mmc-tl-card-reference-warning > span { font-variant-numeric: tabular-nums; }
.mmc-reference-preview-stage > .mmc-card-preview {
  margin-top: 0; padding-top: 0; border-top: 0; max-width: 100%;
  height: 100%; min-height: 0; display: flex; flex-direction: column; gap: 8px;
}
.mmc-reference-preview-stage > .mmc-card-preview .mmc-card-preview-stage {
  flex: 1 1 0; height: 0; min-height: 0; max-height: none; width: 100%; margin: 0;
}
.mmc-reference-preview-stage > .mmc-card-preview .mmc-card-preview-controls,
.mmc-reference-preview-stage > .mmc-card-preview .mmc-card-preview-shared,
.mmc-reference-preview-stage > .mmc-card-preview .mmc-card-preview-status { flex: none; margin: 0; }

@media (prefers-reduced-motion: reduce) {
  .mmc-snd-block, .mmc-snd-grip, .mmc-snd-shot { transition: none; }
}

/* BEGIN ready portrait segment card width */
/* Equal display-aspect classes share a width across clips and generated cards.
   Source pixels, duration and canvas backing dimensions never size this UI. */
.mmc-tl-strip.individual-preview .mmc-tl-pass-cards > .mmc-tl-card:has(> .mmc-card-preview) {
  width: max(420px, calc(58px + 300px * var(--mmc-type))) !important;
  min-width: max(420px, calc(58px + 300px * var(--mmc-type)));
}
.mmc-tl-strip.individual-preview .mmc-tl-pass-cards > .mmc-tl-card:has(> .mmc-card-preview.mmc-card-preview-portrait) {
  width: max(338px, calc(38px + 300px * var(--mmc-type))) !important;
  min-width: max(338px, calc(38px + 300px * var(--mmc-type)));
}
.mmc-tl-strip.individual-preview .mmc-tl-pass-cards > .mmc-tl-card:has(> .mmc-card-preview.mmc-card-preview-wide) {
  width: max(520px, calc(58px + 300px * var(--mmc-type))) !important;
  min-width: max(520px, calc(58px + 300px * var(--mmc-type)));
}
/* A custom ellipsized name or canvas intrinsic pixels must not size the card. */
.mmc-tl-card:has(> .mmc-card-preview) > .mmc-tl-card-head > .mmc-tl-card-name,
.mmc-tl-card > .mmc-card-preview {
  contain: inline-size;
}
.mmc-tl-strip.individual-preview .mmc-tl-card:has(> .mmc-card-preview) > .mmc-tl-card-refs > .mmc-tl-card-frame-fact,
.mmc-tl-strip.individual-preview .mmc-tl-card:has(> .mmc-card-preview) .mmc-tl-card-edit-tools > .mmc-tl-edit {
  flex: none; white-space: nowrap;
}
/* END ready portrait segment card width */

/* Change the card box without remounting the player or shrinking any text. */
.mmc-tl-strip .mmc-tl-pass-cards:has(> .mmc-tl-card-small) {
  align-items: flex-start;
}
.mmc-tl-strip[data-card-density] .mmc-tl-card {
  interpolate-size: allow-keywords;
  transition: width 200ms ease-in-out, min-width 200ms ease-in-out;
}
.mmc-tl-strip .mmc-tl-pass-cards > .mmc-tl-card.mmc-tl-card-small {
  --mmc-card-full-width: max(420px, calc(58px + 300px * var(--mmc-type)));
  --mmc-card-preview-width: calc((var(--mmc-card-full-width) - 26px) * .666667);
  width: max(calc(204px * var(--mmc-type)), calc(var(--mmc-card-preview-width) + 26px)) !important;
  min-width: 0 !important;
}
.mmc-tl-strip .mmc-tl-pass-cards > .mmc-tl-card.mmc-tl-card-small:has(> .mmc-card-preview-portrait) {
  --mmc-card-full-width: max(338px, calc(38px + 300px * var(--mmc-type)));
}
.mmc-tl-strip .mmc-tl-pass-cards > .mmc-tl-card.mmc-tl-card-small:has(> .mmc-card-preview-wide) {
  --mmc-card-full-width: max(520px, calc(58px + 300px * var(--mmc-type)));
}
.mmc-tl-strip.individual-preview .mmc-tl-pass-cards > .mmc-tl-card.mmc-tl-card-small:has(> .mmc-card-preview) {
  width: max(calc(272px * var(--mmc-type)), calc(var(--mmc-card-full-width) * .84)) !important;
}
.mmc-tl-card-small .mmc-tl-card-head { gap: 5px; }
.mmc-tl-card-small > .mmc-tl-card-refs { flex-wrap: wrap; justify-content: center; }
.mmc-tl-card-small > :is(.mmc-seam-pin-actions, .mmc-tl-card-meta, .mmc-tl-card-seed, .mmc-tl-card-foot):not(.mmc-tl-density-folding) {
  display: none;
}
.mmc-tl-card > .mmc-tl-density-folding { min-block-size: 0; overflow: clip; }
/* A landscape player fills its card in either density. Only the taller
   portrait preview keeps a separate width limit to reduce its height. */
.mmc-tl-card > .mmc-card-preview-portrait {
  max-width: 100%; margin-inline: auto;
}
.mmc-tl-strip[data-card-density] .mmc-tl-card > .mmc-card-preview-portrait {
  transition: max-width 200ms ease-in-out;
}
.mmc-tl-card-small > .mmc-card-preview-portrait {
  max-width: var(--mmc-card-preview-width);
}
.mmc-tl-strip[data-card-density] .mmc-tl-receiving-pass {
  transition: grid-template-columns 200ms ease-in-out;
}
.mmc-tl-strip[data-card-density] .mmc-tl-seam {
  interpolate-size: allow-keywords; overflow: clip;
  transition: width 200ms ease-in-out, min-width 200ms ease-in-out, block-size 200ms ease-in-out,
    padding 200ms ease-in-out, opacity 160ms ease-in-out, visibility 200ms;
}
.mmc-tl-receiving-pass.mmc-tl-seam-small {
  grid-template-columns: calc(23px * var(--mmc-type)) min-content min-content;
}
.mmc-tl-receiving-pass.mmc-tl-seam-small > .mmc-tl-seam {
  width: 0; min-width: 0; block-size: 0; min-block-size: 0; padding: 0;
  opacity: 0; visibility: hidden; overflow: clip;
}
.mmc-tl-seam-compact {
  display: none; grid-area: 2 / 2; align-self: start;
  inline-size: max-content; min-inline-size: calc(57px * var(--mmc-type)); box-sizing: border-box;
  gap: 4px; color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type));
}
.mmc-tl-strip:is([data-card-density="manual"], [data-card-density="hover"]) .mmc-tl-seam-compact {
  display: grid; block-size: 0; padding-inline: 4px; overflow: clip; opacity: 0; visibility: hidden;
  transition: opacity 150ms ease-in-out, visibility 150ms;
}
.mmc-tl-strip[data-card-density] .mmc-tl-seam-small > .mmc-tl-seam-compact {
  block-size: auto; padding: 9px 4px 4px; opacity: 1; visibility: visible;
}
.mmc-tl-seam-compact > span {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 4px; border-radius: 5px;
  background: var(--mmc-surface); line-height: 1.2; white-space: nowrap;
}
.mmc-tl-seam-compact > span.active { color: var(--mmc-accent); }
.mmc-tl-seam-compact svg { flex: none; }
@media (prefers-reduced-motion: reduce) {
  .mmc-tl-strip[data-card-density]
  :is(.mmc-tl-card, .mmc-tl-receiving-pass, .mmc-tl-seam, .mmc-tl-seam-compact, .mmc-card-preview-portrait) { transition: none; }
}

/* BEGIN forgiving Timeline scrollbars */
/* These siblings paint and accept drags only in the reserved empty gutters,
   leaving a gap between the horizontal rails and the card controls.
   The vertical rail and its thumb sit 6px inside the body's outer wall. */
.mmc-tl-modal.mmc-tl-scrollbars { position: relative; }
.mmc-tl-strip.mmc-tl-scroll-managed { margin-top: 86px; padding-bottom: 86px; }
.mmc-tl-modal > .mmc-tl-body.mmc-tl-scroll-managed,
.mmc-tl-strip.mmc-tl-scroll-managed { scrollbar-color: transparent transparent; }
.mmc-tl-modal > .mmc-tl-body.mmc-tl-scroll-managed::-webkit-scrollbar-thumb,
.mmc-tl-strip.mmc-tl-scroll-managed::-webkit-scrollbar-thumb { background: transparent; }
.mmc-tl-scroll-rail {
  position: absolute; z-index: 2; touch-action: none; user-select: none;
  cursor: default; outline: none;
}
.mmc-tl-scroll-rail[hidden] { display: none; }
.mmc-tl-scroll-rail.vertical { width: 24px; }
.mmc-tl-scroll-rail.horizontal { height: 70px; background: rgb(184 155 114 / .10); }
.mmc-tl-scroll-rail.horizontal::before,
.mmc-tl-scroll-rail.horizontal::after {
  content: ""; position: absolute; inset-inline: 0; height: 1px;
  background: rgb(255 255 255 / .16); pointer-events: none;
}
.mmc-tl-scroll-rail.horizontal::before { top: 0; }
.mmc-tl-scroll-rail.horizontal::after { bottom: 0; }
.mmc-tl-scroll-thumb {
  position: absolute; border-radius: 6px; pointer-events: none;
  background: var(--mmc-line-3);
  transition: width 180ms ease, height 180ms ease, background-color 180ms ease;
}
.mmc-tl-scroll-rail.vertical > .mmc-tl-scroll-thumb { right: 0; width: 6px; }
.mmc-tl-scroll-rail.horizontal > .mmc-tl-scroll-thumb { top: 50%; transform: translateY(-50%); height: 6px; }
.mmc-tl-scroll-rail.near > .mmc-tl-scroll-thumb,
.mmc-tl-scroll-rail.dragging > .mmc-tl-scroll-thumb,
.mmc-tl-scroll-rail:focus-visible > .mmc-tl-scroll-thumb { background: color-mix(in srgb, var(--mmc-ink) 50%, transparent); }
.mmc-tl-scroll-rail.vertical.near > .mmc-tl-scroll-thumb,
.mmc-tl-scroll-rail.vertical.dragging > .mmc-tl-scroll-thumb,
.mmc-tl-scroll-rail.vertical:focus-visible > .mmc-tl-scroll-thumb { width: 10px; }
.mmc-tl-scroll-rail.horizontal.near > .mmc-tl-scroll-thumb,
.mmc-tl-scroll-rail.horizontal.dragging > .mmc-tl-scroll-thumb,
.mmc-tl-scroll-rail.horizontal:focus-visible > .mmc-tl-scroll-thumb { height: 10px; background: var(--mmc-accent); }
.mmc-tl-scroll-rail.horizontal.top[aria-disabled="true"] {
  pointer-events: none; background: rgb(184 155 114 / .055);
}
.mmc-tl-scroll-rail.horizontal.top[aria-disabled="true"] > .mmc-tl-scroll-thumb {
  height: 4px; background: color-mix(in srgb, var(--mmc-line-3) 68%, transparent);
}
.mmc-tl-scroll-card-indicator {
  position: absolute; z-index: 1; bottom: calc(50% + 8px); transform: translate(-50%, 4px) scale(.94);
  max-width: calc(100% - 6px); padding: 3px 10px; border-radius: 999px;
  background: var(--mmc-float); border: 1px solid var(--mmc-accent); color: var(--mmc-accent);
  box-shadow: 0 4px 12px #0008; font-size: calc(12px * var(--mmc-type)); font-weight: 600;
  font-variant-numeric: tabular-nums; line-height: 1.4; white-space: nowrap;
  opacity: 0; pointer-events: none; transition: transform .14s ease, opacity .14s ease;
}
.mmc-tl-scroll-card-indicator::after {
  content: ""; position: absolute; width: 6px; height: 6px; bottom: -4px; left: calc(50% - 3px);
  transform: rotate(45deg); border: solid var(--mmc-accent); border-width: 0 1px 1px 0;
  background: var(--mmc-float);
}
.mmc-tl-scroll-card-indicator.visible { opacity: 1; transform: translate(-50%, 0) scale(1); }
@media (prefers-reduced-motion: reduce) {
  .mmc-tl-scroll-thumb, .mmc-tl-scroll-card-indicator { transition: none; }
}
/* END forgiving Timeline scrollbars */


.mmc-seam-visual-group, .mmc-seam-audio-group {
  display: grid; grid-template-columns: minmax(0,1fr); gap: 8px; min-width: 0;
  box-sizing: border-box; padding: 10px;
  border: 1px solid var(--mmc-line-3); border-radius: 13px; background: var(--mmc-surface-2);
}
.mmc-seam-visual-group { row-gap: 15px; }
@media (max-width: 680px), (max-height: 600px) {
  .mmc-seam-visual-group { row-gap: 12px; }
}
.mmc-seam-options-choices[data-seam-option="seam_video_handoff"] { flex-wrap: wrap; gap: 6px; }
.mmc-seam-options-choices[data-seam-option="seam_video_handoff"] .mmc-pill {
  flex: 1 1 auto; min-width: 0; min-height: calc(30px * var(--mmc-type)); padding: 5px 11px; justify-content: center;
  font-size: calc(12px * var(--mmc-type)); line-height: 1.4; border-radius: 999px;
  border: 1px solid var(--mmc-line-2); background: var(--mmc-surface-2);
  word-break: keep-all; overflow-wrap: break-word; text-align: center;
}
.mmc-seam-options-choices[data-seam-option="seam_video_handoff"] .mmc-pill:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--mmc-accent) 55%, var(--mmc-line-2));
}
.mmc-seam-options-choices[data-seam-option="seam_video_handoff"] .mmc-pill[aria-pressed="true"] {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-accent-ink, #181818);
}
.mmc-seam-audio-group .mmc-seam-options-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (max-width: 720px) {
  .mmc-seam-audio-group .mmc-seam-options-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mmc-seam-audio-group .mmc-seam-option-card:last-child { grid-column: 1 / -1; }
}
@media (max-width: 520px) {
  .mmc-seam-audio-group .mmc-seam-options-grid { grid-template-columns: minmax(0, 1fr); }
  .mmc-seam-mode .mmc-pill { min-height: 36px; }
}

/* The three standing fields live in a single, reusable editor dialog. */
.mmc-tl-modal .mmc-tl-global-fields-storage[hidden] { display: none !important; }
.mmc-tl-modal .mmc-tl-global-prompts-open {
  --mmc-global-tint: #c9b88d;
  align-self: stretch; display: flex; align-items: center; justify-content: flex-start; gap: 8px;
  flex: 0 0 auto; width: 100%; min-width: 0; height: auto; min-height: var(--mmc-pill-h); box-sizing: border-box;
  padding: 8px 12px; border-radius: 20px; font-size: calc(13px * var(--mmc-type)); font-weight: 600; text-align: left;
  border-color: color-mix(in srgb, var(--mmc-global-tint) 35%, var(--mmc-line));
  background: color-mix(in srgb, var(--mmc-global-tint) 12%, var(--mmc-surface-2));
  color: color-mix(in srgb, var(--mmc-global-tint) 55%, var(--mmc-strong));
}
.mmc-tl-modal .mmc-tl-global-prompts-open:hover:not(:disabled) {
  background: color-mix(in srgb, var(--mmc-global-tint) 17%, var(--mmc-surface-2));
}
.mmc-tl-modal .mmc-tl-global-prompts-open:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -3px; }
.mmc-tl-modal .mmc-tl-global-prompts-open > svg { display: block; width: 12px; height: 12px; flex: 0 0 12px; }
.mmc-tl-modal .mmc-tl-global-prompts-open > span { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.mmc-modal.mmc-tl-global-prompts-dialog {
  width: min(1680px, 100%); height: auto; min-height: 0; max-height: none; overflow: visible;
}
.mmc-tl-global-prompts-dialog > .mmc-modal-head { display: flex; justify-content: space-between; padding: 18px 24px; }
.mmc-tl-global-prompts-fields { gap: 16px; }
.mmc-tl-global-prompts-fields > .mmc-tl-section { margin: 0; }
.mmc-tl-global-prompts-fields .mmc-tl-prompt-frame .mmc-prompt { min-height: 150px; max-height: none; }
.mmc-tl-global-prompts-fields > .mmc-tl-section > .mmc-tl-section-body > .mmc-tl-prompt-frame .mmc-prompt { min-height: 240px; }
.mmc-tl-global-prompts-dialog .mmc-card-globals-footer { justify-content: flex-end; }
.mmc-card-globals-field.mmc-prompt-section { border-color: var(--mmc-prompt-outline); }
.mmc-card-globals-field-head.mmc-tl-section-head { border-radius: 8px; padding: 4px 7px; }
.mmc-card-globals-field-head > span:first-child { color: var(--mmc-prompt-heading); }
@media (max-width: 640px) {
  .mmc-tl-global-prompts-dialog > .mmc-modal-head { padding: 14px; }
}
`;
