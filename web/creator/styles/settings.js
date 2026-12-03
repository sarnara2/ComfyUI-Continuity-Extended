// The settings page.
// No backticks or ${} anywhere in the CSS: each chunk is one template literal.
export const css = `
.mmc-set-card.mmc-set-language { padding-top: 20px; }
.mmc-set-prompt-colours { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px; }
.mmc-set-prompt-swatches { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 5px; }
.mmc-set-prompt-swatch {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  box-sizing: border-box; width: 30px; height: 30px; padding: 0; border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--swatch) 65%, var(--mmc-line-2));
  background: color-mix(in srgb, var(--swatch) 88%, var(--mmc-surface-2));
  cursor: pointer; color: #20242a;
}
.mmc-set-prompt-swatch[aria-pressed="true"] { outline: 2px solid var(--mmc-strong); outline-offset: 2px; }
.mmc-set-prompt-swatch:focus-visible { box-shadow: 0 0 0 6px var(--mmc-wash-2); }
.mmc-set-prompt-check { visibility: hidden; font: 700 14px/1 sans-serif; }
.mmc-set-prompt-swatch[aria-pressed="true"] .mmc-set-prompt-check { visibility: visible; }
.mmc-set-prompt-colour-name { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
/* --- settings page -------------------------------------------------------- */
.mmc-modal.mmc-settings {
  width: min(1300px, 100%); height: min(800px, 100%); min-width: 0; border-radius: 12px;
}
.mmc-storage-location { display: flex; flex-direction: column; gap: 10px; padding: 8px 0 4px; min-width: 0; }
.mmc-storage-caption { color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-storage-path { color: var(--mmc-text); font-size: calc(12px * var(--mmc-type)); line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; }
.mmc-storage-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.mmc-storage-actions > .mmc-pill { max-width: 100%; white-space: normal; min-height: 28px; height: auto; padding: 5px 12px; }
.mmc-storage-status { color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); line-height: 1.5; }
.mmc-storage-status:empty { display: none; }
.mmc-set-title { font-size: calc(15px * var(--mmc-type)); color: var(--mmc-strong); font-weight: 600; }
/* A shallow head: the title and the way out, and no band under it that the
   first row has to wait beneath. */
.mmc-settings .mmc-modal-head { gap: 16px; padding: 10px 24px; min-height: 48px; box-sizing: border-box; }
/* A bare glyph with a full hit target: a filled disc would be the one circle
   on a page of rounded rectangles. */
.mmc-settings .mmc-close { background: none; width: 36px; height: 36px; margin-right: -10px; color: var(--mmc-dim); }
.mmc-settings .mmc-close:hover { color: var(--mmc-strong); }
.mmc-set-body {
  display: grid; grid-template-columns: clamp(148px, 15vw, 192px) minmax(0,1fr); flex: 1; min-height: 0;
}
.mmc-set-category {
  display: grid; grid-template-columns: clamp(154px, 17vw, 225px) minmax(0,1fr); min-width: 0; min-height: 0;
}
.mmc-set-category.is-loading { grid-template-columns: 1fr; }
.mmc-set-category.is-loading > .mmc-set-section-rail { display: none; }
.mmc-set-rail { display: flex; flex-direction: column; min-height: 0; }
.mmc-set-index,.mmc-set-section-index {
  display: flex; flex-direction: column; gap: 3px; padding: 20px 12px 16px 16px;
}
.mmc-set-index { overflow-y: auto; scrollbar-width: thin; }
.mmc-set-section-rail {
  min-width: 0; min-height: 0; overflow-y: auto; scrollbar-width: thin;
  border-left: 1px solid var(--mmc-line); background: color-mix(in srgb,var(--mmc-surface) 45%,transparent);
}
.mmc-set-section-index { padding-inline: 10px; }
.mmc-set-all-defaults { display: flex; align-items: center; justify-content: center; gap: 7px;
  margin: auto 12px 16px 16px; min-height: 34px; flex: none; }
.mmc-set-ix,.mmc-set-section-link {
  position: relative; text-align: left; padding: 7px 11px; border-radius: 6px; border: 0; background: none;
  color: var(--mmc-dim); font-family: inherit; font-size: calc(13px * var(--mmc-type)); font-weight: 500;
  cursor: pointer; line-height: 1.35; min-height: 32px; overflow-wrap: anywhere; white-space: normal;
}
.mmc-set-ix:hover,.mmc-set-section-link:hover { color: var(--mmc-text); background: var(--mmc-wash); }
.mmc-set-ix[aria-selected="true"] { color: var(--mmc-strong); background: var(--mmc-wash-2); }
.mmc-set-section-link[aria-selected="true"] {
  color: var(--mmc-accent); background: color-mix(in srgb,var(--mmc-accent) 12%,transparent);
}
.mmc-set-ix[aria-selected="true"]::before {
  content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 2px; border-radius: 1px;
  background: var(--mmc-accent);
}
.mmc-set-ix:focus-visible,.mmc-set-section-link:focus-visible,.mmc-set-section-select:focus-visible {
  outline: 2px solid var(--mmc-blue); outline-offset: -2px;
}
.mmc-set-section-select {
  display: none; min-width: 0; width: 100%; padding: 7px 10px;
  color: var(--mmc-text); background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  border-radius: 7px; font-family: inherit; font-size: calc(13px * var(--mmc-type));
  font-weight: 500; line-height: 1.35;
}
/* The inventory is not a group of settings: a step of air sets it apart. */
.mmc-set-ix:last-child { margin-top: 20px; }
.mmc-set-page { overflow-y: auto; min-width: 0; min-height: 0; padding: 0 24px 48px; border-left: 1px solid var(--mmc-line); }
.mmc-set-page:focus-visible { outline: 1px solid var(--mmc-blue); outline-offset: -4px; }
/* A refusal, beside the title: the one place on a page this long that is
   always on screen. */
.mmc-set-problem { color: var(--mmc-warn); font-size: calc(12px * var(--mmc-type)); line-height: 1.45; flex: 1; }
.mmc-set-problem:empty { display: none; }
.mmc-set-wait { color: var(--mmc-dim); font-size: calc(13px * var(--mmc-type)); padding: 28px 0 24px; }

/* A group: its cards, each under a head. No boxes: the modal is the one border
   on the page, and inside it the grouping is done by the heads and the rules
   over them. */
.mmc-set-group { padding: 0; }
.mmc-set-card { padding: 0; }
/* Section titles share the timeline accent and scale with the body text. */
.mmc-set-card-name {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px;
  color: var(--mmc-accent); font-size: calc(16.9px * var(--mmc-type)); font-weight: 600;
  letter-spacing: 0; text-transform: none; line-height: 1.25;
  padding: 40px 0 10px; margin: 0 0 8px; border-bottom: 1px solid var(--mmc-line);
}
.mmc-set-card-name > span:first-child { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.mmc-set-subhead {
  margin: 14px 0 4px; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); font-weight: 600;
}
.mmc-set-card-name > .mmc-set-section-defaults { display: inline-grid; place-items: center; align-self: center;
  width: 25px; height: 25px; padding: 0; flex: none; color: var(--mmc-dim); }
.mmc-set-card-name > .mmc-set-section-defaults:hover:not(:disabled) { color: var(--mmc-accent); }
.mmc-set-card-action { margin-left: auto; align-self: center; }
.mmc-set-card-action > button { white-space: normal; }
.mmc-set-group:first-child > .mmc-set-card:first-child > .mmc-set-card-name { padding-top: 22px; }
.mmc-set-card-under {
  color: var(--mmc-dim); font-weight: 400; letter-spacing: 0; text-transform: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: calc(11.5px * var(--mmc-type));
  max-width: 100%; overflow-wrap: anywhere;
}
.mmc-set-card-desc {
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); line-height: 1.45;
  padding: 0 0 6px; max-width: 70ch;
}
.mmc-set-card-foot {
  color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); line-height: 1.5;
  padding: 10px 0 0; max-width: 78ch;
}
.mmc-set-card-foot code {
  font-family: ui-monospace, Menlo, monospace; font-size: calc(11px * var(--mmc-type));
}

/* A row: the name on the left, the control on the right, on one shared axis.
   Every row is the same 44px whatever it holds — a field, a track of answers,
   a button — and the reading that belongs to a name (crf 23, 112%) sits on the
   name's own line rather than pushing the row taller. What a row wants to say
   under the control (a store's size, a warning) is the one thing that adds
   height, and it is added under, never between. */
.mmc-set-row {
  display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 0 20px;
  align-items: center; min-height: 40px; padding: 0;
}
.mmc-set-what { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.mmc-set-name { font-size: calc(13px * var(--mmc-type)); font-weight: 500; color: var(--mmc-text); overflow-wrap: anywhere; }
/* The reading in force — crf 23, 8 GB, Extracted — at the far right of the
   row, so the readouts stack into one column down the page. */
.mmc-set-hint {
  color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums;
}
.mmc-set-ctl {
  display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px 12px; min-width: 0;
  justify-self: stretch; min-height: 40px;
}
/* A field is the one control that takes the column: it has nothing to be
   right-aligned against. */
.mmc-set-ctl > .mmc-neural-field { flex: 1; }
.mmc-set-note {
  grid-column: 2; color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); line-height: 1.5;
  max-width: 72ch; padding: 0 0 8px;
}
.mmc-set-note .over { color: var(--mmc-warn); }
.mmc-set-more { grid-column: 2; padding-top: 4px; }
.mmc-set-more .mmc-set-hint { max-width: 78ch; }
.mmc-set-sigma-input {
  color: var(--mmc-text); background: var(--mmc-bg); border: 1px solid var(--mmc-line);
  border-radius: 12px; font: inherit; line-height: 1.5;
}
.mmc-set-sigma-input:focus { outline: 1px solid var(--mmc-accent); outline-offset: 1px; }

.mmc-set-row[data-key="seam_defaults.audio_frames"],
.mmc-set-row[data-key="seam_defaults.join_match"],
.mmc-set-row[data-key="seam_defaults.diagnostics"] { margin-top: 8px; }
.mmc-set-seam-window { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.mmc-set-seam-window-slider { display: flex; align-items: center; gap: 12px; }
.mmc-set-seam-window-slider input { flex: 1; min-width: 48px; accent-color: var(--mmc-accent); }
.mmc-set-seam-window-slider output { flex: none; color: var(--mmc-text); font-size: calc(12px * var(--mmc-type)); white-space: nowrap; }

/* The answers: one track, one segment pressed. A choice, not a tab — the
   pressed one is a solid amber block with dark text, and that block is the
   only amber on the page besides the rail's mark. The track is a wash with no
   border: the pressed block is the chrome. */
.mmc-set-seg { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; max-width: 100%; }
.mmc-set-seg-row {
  display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 2px; border-radius: 15px;
  background: var(--mmc-bg); border: 1px solid var(--mmc-line);
}
.mmc-set-row[data-key="seam_defaults.video_handoff"] {
  grid-template-columns: minmax(0, 1fr); gap: 9px; padding: 5px 0 10px;
}
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-ctl,
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-seg { width: 100%; }
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-seg-row {
  width: 100%; max-width: 100%; flex-wrap: nowrap; gap: 6px; padding: 0;
  border: 0; border-radius: 0; background: none;
}
.mmc-set-seg-opt {
  display: flex; padding: 0; border: 0; background: none; color: var(--mmc-dim); font-family: inherit;
  font-size: calc(12px * var(--mmc-type)); white-space: nowrap; cursor: pointer;
}
.mmc-set-seg-in {
  display: inline-block; height: calc(26px * var(--mmc-type)); line-height: calc(26px * var(--mmc-type));
  padding: 0 14px; border-radius: 13px;
}
/* A button carrying a picture of its option in front of the word. */
.mmc-set-seg-marked { display: inline-flex; align-items: center; gap: 7px; padding-left: 10px; }
.mmc-set-seg-opt:hover:not(:disabled) { color: var(--mmc-text); }
.mmc-set-seg-opt[aria-pressed="true"] { color: var(--mmc-text); }
.mmc-set-seg-opt[aria-pressed="true"] .mmc-set-seg-in { background: var(--mmc-surface-3); }
.mmc-set-seg-opt:focus-visible { outline: none; }
.mmc-set-seg-opt:focus-visible .mmc-set-seg-in { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
/* Distinct pills, rather than a second line inside a single segmented track.
   On exceptionally narrow screens only the label may reflow inside its pill. */
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-seg-opt {
  flex: 1 1 auto; min-width: 0; align-items: stretch; white-space: normal;
}
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-seg-in {
  display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 100%;
  height: auto; min-height: calc(30px * var(--mmc-type)); padding: 5px 11px;
  line-height: 1.4; border: 1px solid var(--mmc-line-2); border-radius: 999px;
  background: var(--mmc-surface-2); overflow-wrap: anywhere; text-align: center;
}
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-seg-opt:hover:not(:disabled) .mmc-set-seg-in {
  border-color: color-mix(in srgb, var(--mmc-accent) 55%, var(--mmc-line-2));
}
.mmc-set-row[data-key="seam_defaults.video_handoff"] .mmc-set-seg-opt[aria-pressed="true"] .mmc-set-seg-in {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-accent-ink, #181818);
}
.mmc-set-seg-opt:disabled { cursor: default; }
.mmc-set-seg.off .mmc-set-seg-opt { color: var(--mmc-off); }
.mmc-set-seg.off .mmc-set-seg-opt[aria-pressed="true"] { color: var(--mmc-dim); }
/* A number on a scale: a step down, the value in mono, a step up. */
.mmc-set-stepper {
  display: inline-flex; align-items: center; height: calc(30px * var(--mmc-type)); border-radius: 15px;
  background: var(--mmc-surface-2); border: 1px solid var(--mmc-line); padding: 0 6px;
}
.mmc-set-step {
  width: 26px; height: 100%; border: 0; border-radius: 13px; background: none; color: var(--mmc-text);
  font-family: inherit; font-size: calc(14px * var(--mmc-type)); cursor: pointer;
}
.mmc-set-step:hover:not(:disabled) { color: var(--mmc-strong); }
.mmc-set-step:disabled { color: var(--mmc-off); cursor: default; }
.mmc-set-step-val {
  min-width: 6ch; text-align: center; color: var(--mmc-strong); font-variant-numeric: tabular-nums;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: calc(12px * var(--mmc-type));
}
/* The unit after the track — GB, px — in the reading type. */
.mmc-set-unit { color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.mmc-set-clear { margin-left: 6px; }

/* The one button the page has, wherever a press stands beside a field or a
   count: a hairline box in the text colour, quiet until hovered. */
.mmc-set-reset {
  height: calc(30px * var(--mmc-type)); padding: 0 14px; background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  border-radius: 15px; color: var(--mmc-text); font-family: inherit; font-size: calc(12.5px * var(--mmc-type));
  cursor: pointer; white-space: nowrap;
}
.mmc-set-reset:hover:not(:disabled) { background: var(--mmc-surface-3); color: var(--mmc-strong); }
.mmc-set-reset:disabled { cursor: default; color: var(--mmc-off); }
/* Inline in a note it is a word, not a box. */
.mmc-set-note .mmc-set-reset { height: auto; padding: 0; border: 0; color: var(--mmc-text); }
.mmc-set-note .mmc-set-reset:hover { background: none; text-decoration: underline; }

/* A destination: the family's name, the field beside it, the reading under
   both. The same grid the setting rows use, so the shelves line up with the
   quality row above them — a folder is one more answer per family. */
.mmc-set-dest {
  display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 0 20px;
  align-items: center; min-height: 40px; padding: 0;
}
.mmc-set-dest-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.mmc-set-dest-name { font-size: calc(13px * var(--mmc-type)); font-weight: 500; color: var(--mmc-text); }
.mmc-set-dest .mmc-set-reset { margin-left: auto; height: 22px; padding: 0 9px; background: none; border-color: transparent; color: var(--mmc-off); font-size: calc(11.5px * var(--mmc-type)); }
.mmc-set-dest .mmc-set-reset:hover { border-color: var(--mmc-line); color: var(--mmc-text); background: none; }
/* One box to the column's right edge: the output folder ghosted before the
   path, the counter and the extension after it, the path itself editable
   between. The box wears the border; the field inside it wears none. */
.mmc-set-path {
  display: flex; align-items: center; gap: 0; min-width: 0; justify-self: stretch; height: 30px;
  padding: 0 12px; border: 1px solid var(--mmc-line); border-radius: 15px; background: var(--mmc-surface);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: calc(12px * var(--mmc-type));
  cursor: text;
}
.mmc-set-path:focus-within { border-color: var(--mmc-accent); }
.mmc-set-path:has(.bad) { border-color: var(--mmc-warn); }
.mmc-set-path .mmc-out-ghost { color: var(--mmc-off); white-space: nowrap; flex: none; font-size: inherit; }
/* The suffix runs straight on from the stem; the box's remaining width is the
   path's to grow into. */
.mmc-set-path::after { content: ""; flex: 1 1 0; }
.mmc-set-dest .mmc-out-field {
  margin: 0; flex: 0 1 auto; min-width: 4ch; padding: 0; border: 0; border-radius: 0; background: none;
  font-size: inherit; font-weight: 400; line-height: 28px; height: 28px; color: var(--mmc-text);
  /* One line, scrolling under the caret rather than wrapping: a path that
     folds onto a second line reads as two paths. */
  white-space: pre; overflow-x: auto;
}
.mmc-set-dest .mmc-out-field:focus, .mmc-set-dest .mmc-out-field.bad { border: 0; outline: none; }
.mmc-set-dest .mmc-out-problem { grid-column: 2; padding: 2px 2px 8px; }
/* The token chips exist while the destination is being edited and not
   otherwise: at rest the card is a field per family and its reading, not
   sixteen buttons. :focus-within keeps them up while a chip itself is the click. */
.mmc-set-dest .mmc-out-tokens { display: none; grid-column: 2; padding: 2px 0 8px; }
.mmc-set-dest:focus-within .mmc-out-tokens { display: flex; }

/* The DLSS 5 refiner: the path in the same box the folders use, the one press
   after it, the verdict under both. */
.mmc-neural-field { flex: 1; min-width: 0; }
.mmc-neural-row { display: flex; gap: 8px; align-items: center; }
.mmc-neural-path {
  flex: 1; min-width: 0; height: 30px; padding: 0 12px; border-radius: 15px; box-sizing: border-box;
  border: 1px solid var(--mmc-line); background: var(--mmc-surface); color: var(--mmc-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: calc(12px * var(--mmc-type));
  text-overflow: ellipsis;
}
.mmc-neural-path:focus { outline: none; border-color: var(--mmc-accent); }
.mmc-neural-line { display: block; padding: 6px 0 8px; color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); line-height: 1.45; }
.mmc-neural-verdict {
  padding: 6px 0 8px; font-size: calc(11.5px * var(--mmc-type)); line-height: 1.45; color: var(--mmc-dim);
}
.mmc-neural-verdict.ok { color: var(--mmc-accent); }
.mmc-neural-verdict.bad { color: var(--mmc-warn); }

@media (max-width: 1050px) {
  .mmc-set-category { grid-template-columns: minmax(0,1fr); grid-template-rows: auto minmax(0,1fr); }
  .mmc-set-category.is-loading { grid-template-rows: minmax(0,1fr); }
  .mmc-set-section-rail { padding: 9px 14px; border-bottom: 1px solid var(--mmc-line); }
  .mmc-set-section-index { display: none; }
  .mmc-set-section-select { display: block; }
}
@media (max-width: 720px) {
  .mmc-set-body { grid-template-columns: minmax(0,1fr); grid-template-rows: auto minmax(0,1fr); }
  .mmc-set-rail { flex-direction: row; flex-wrap: wrap; align-items: center; border-bottom: 1px solid var(--mmc-line); }
  .mmc-set-index { flex: 1 1 auto; flex-direction: row; flex-wrap: wrap; padding: 6px 8px; }
  .mmc-set-all-defaults { flex: none; margin: 4px 12px 8px auto; }
  .mmc-set-ix:last-child { margin-top: 0; margin-left: auto; }
  .mmc-set-section-rail,.mmc-set-page { border-left: 0; }
  .mmc-set-page { padding-inline: 14px; }
  .mmc-set-row, .mmc-set-dest { grid-template-columns: minmax(0,1fr); }
  .mmc-set-ctl { justify-content: flex-start; max-width: 100%; }
  .mmc-set-seg-row { box-sizing: border-box; max-width: 100%; }
  .mmc-set-seg-opt { min-width: 0; max-width: 100%; white-space: normal; }
  .mmc-set-seg-in {
    display: inline-flex; align-items: center; box-sizing: border-box; max-width: 100%;
    height: auto; min-height: calc(26px * var(--mmc-type)); padding-block: 4px;
    line-height: 1.35; overflow-wrap: anywhere; text-align: center;
  }
  .mmc-set-note,.mmc-set-more { grid-column: 1; }
  .mmc-set-dest .mmc-out-problem, .mmc-set-dest .mmc-out-tokens { grid-column: 1; }
}


/* --- stored data ---------------------------------------------------------- */
/* The inventory, as a table: the name, what is behind it in the value column,
   and the press. One line per row, so the group reads as "what does this pack
   have of mine" without pressing anything; what a row holds waits on the
   pointer. The count is right-aligned against the button so the numbers stack
   into a column. */
.mmc-zone-row {
  display: grid; grid-template-columns: 1fr auto auto; gap: 0 16px;
  align-items: center; min-height: 40px; padding: 0; border-bottom: 1px solid var(--mmc-line);
}
.mmc-zone-row:last-child { border-bottom: 0; }
.mmc-zone-what { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.mmc-zone-name { font-size: calc(13px * var(--mmc-type)); font-weight: 500; color: var(--mmc-text); }
.mmc-zone-note { color: var(--mmc-dim); font-size: calc(11.5px * var(--mmc-type)); line-height: 1.45; max-width: 62ch; }
.mmc-zone-held {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: calc(11.5px * var(--mmc-type)); color: var(--mmc-dim);
  font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; min-width: 4ch;
}
/* A row holding nothing goes quiet all the way across, its press disabled
   and still there: the columns hold whatever the rows hold. */
.mmc-zone-row[data-empty="true"] .mmc-zone-name,
.mmc-zone-row[data-empty="true"] .mmc-zone-held { color: var(--mmc-off); }

.mmc-zone-go {
  height: calc(30px * var(--mmc-type)); padding: 0 14px; border-radius: 15px;
  border: 1px solid var(--mmc-line); background: var(--mmc-surface-2);
  color: var(--mmc-text); font-family: inherit; font-size: calc(12px * var(--mmc-type));
  white-space: nowrap; cursor: pointer;
  /* Wide enough for "Really remove?" from the start, so arming a row does not
     shove the count beside it sideways. */
  min-width: calc(112px * var(--mmc-type));
}
.mmc-zone-go:hover:not(:disabled) { color: var(--mmc-warn); border-color: var(--mmc-warn); }
.mmc-zone-go:disabled { color: var(--mmc-off); border-color: var(--mmc-line); cursor: not-allowed; }
/* Armed is the only red on the page. The gravity belongs to the second press —
   a page that is red before you have touched it has spent the warning early. */
.mmc-zone-go.armed,
.mmc-zone-go.armed:hover {
  background: var(--mmc-bad-solid); color: var(--mmc-strong); border-color: transparent;
}
.mmc-zone-all { width: auto; min-width: 0; margin: 6px 0 0; height: 30px; padding: 0 14px; }
@media (max-width: 520px) {
  .mmc-zone-row { grid-template-columns: 1fr auto; }
  .mmc-zone-what { grid-column: 1 / -1; }
}

/* Selected seam guidance has its own quiet reading surface. */
.mmc-seam-explanation {
  margin: 14px 0 4px; padding: 12px 14px 13px;
  border-top: 1px solid color-mix(in srgb, var(--mmc-accent) 23%, var(--mmc-line));
  border-left: 2px solid color-mix(in srgb, var(--mmc-accent) 35%, var(--mmc-line));
  border-radius: 0 0 10px 4px;
  background: color-mix(in srgb, var(--mmc-surface-2) 94%, var(--mmc-accent) 6%);
  color: var(--mmc-text); min-width: 0;
}
.mmc-seam-explanation-title {
  margin: 0 0 7px; color: var(--mmc-strong);
  font-size: calc(11.5px * var(--mmc-type)); font-weight: 600; line-height: 1.5;
}
.mmc-seam-explanation-line {
  margin: 5px 0 0; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.6; overflow-wrap: anywhere;
}
.mmc-set-card[data-seam-group] .mmc-seam-explanation { margin-top: 15px; }
.mmc-set-card[data-seam-group="audio"] .mmc-set-card-foot { padding-top: 10px; }

/* Prerequisites are separate from ordinary guidance, in every option surface. */
.mmc-option-restriction {
  box-sizing: border-box; display: block; min-width: 0; max-width: 100%;
  margin: 8px 0 0; padding: 7px 10px;
  border-left: 2px solid color-mix(in srgb, var(--mmc-warn) 65%, transparent);
  border-radius: 0 6px 6px 0;
  background: color-mix(in srgb, var(--mmc-warn) 5%, transparent);
  color: var(--mmc-warn); font-size: calc(11.5px * var(--mmc-type));
  line-height: 1.55; white-space: normal; overflow-wrap: anywhere;
}
.mmc-option-restriction > strong { color: inherit; font: inherit; font-weight: 700; }
.mmc-set-row > .mmc-option-restriction { grid-column: 1 / -1; }
.mmc-vsa-field > .mmc-option-restriction { flex-basis: 100%; }
.mmc-seam-explanation > .mmc-option-restriction { margin-top: 9px; }
.mmc-tl-problem > .mmc-option-restriction { margin-top: 0; flex: 1; }
.mmc-storyboard-guidance > .mmc-option-restriction { margin-top: 0; }
.mmc-set-note .over, .mmc-set-dest .mmc-out-problem { color: var(--mmc-warn); font-weight: 700; }
`;
