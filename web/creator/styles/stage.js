// The satellite, its stage, and the weights control.
// No backticks or ${} anywhere in the CSS: each chunk is one template literal.
export const css = `
/* --- the satellite and its stage ------------------------------------------ */
/*
 * The live preview, finished media or error, with a persistent footer. It floats in a
 * satellite card beside the node (satellite.js), which sets translate+scale from
 * the node's graph position every frame — so inside here one CSS px is one graph
 * unit, and the card's height is the node's. Width comes from the picture: the
 * media keeps its own aspect at full card height, so a portrait render makes a
 * portrait card.
 */
.mmc-satellite {
  position: fixed; left: 0; top: 0; z-index: 100;
  transform-origin: 0 0; display: none;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
  color: var(--mmc-text);
}
.mmc-satellite.showing { display: block; }

.mmc-stage {
  /* The card's own floor matters when there is no media to size it — a failed
     render is a slate of text in an otherwise empty box, see below.

     A column, and it has to say display: the media row below is flex 1, and
     that is what stretches it to the card's height — the height the picture then
     fills. Without it the row is auto-height, the media's height 100% resolves
     against nothing and falls back to the file's own size, and the preview sits
     in the corner at whatever the decoder happened to produce. taeh3 decodes at
     ~480px and hid that for as long as it was the only preview there was;
     latent2rgb decodes the latent itself, which is 30x17 on an LTX canvas. */
  position: relative; height: 100%; min-width: 240px;
  display: flex; flex-direction: column; min-height: 0;
  border-radius: 16px; overflow: hidden;
  background: var(--mmc-media-bg); border: 1px solid var(--mmc-line);
  box-shadow: 0 8px 30px var(--mmc-shadow-soft);
}
/* The same running halo Comfy paints around the executing node: litegraph's
   "running" stroke style is a 3px line centered on a path 6px outside the node,
   covering 4.5–7.5px out. outline-offset 4.5px puts our 3px outline over the
   same band, so node and card keep the same silhouette while it runs — without
   it the card read as shorter than the node for the whole render. The ground,
   not the node's status green: the card is not reporting progress, only holding
   its edge, so this wants the colour behind the card rather than a colour of its
   own. It was a literal black for as long as that ground was black. */
.mmc-stage[data-state="sampling"] { outline: 3px solid var(--mmc-bg); outline-offset: 4.5px; }
/* Limit the measured picture's box, not the media inside it. A wide card
   capped only at the image left an oversized black frame; a portrait card's
   old minimum width did the same on both sides. The measured media ratio also
   handles previews whose decoded dimensions differ from the canvas label. */
/* The positioning wrapper can be taller than the picture. Only the visible
   stage should intercept pointer input on the graph. */
.mmc-stage[data-idle] { display: none; }
.mmc-satellite .mmc-stage { aspect-ratio: var(--mmc-media-ar, auto); pointer-events: auto; }
.mmc-satellite .mmc-stage[data-sized]:not([data-state="failed"]) {
  width: min(1200px, calc(var(--mmc-stage-height, 360px) * var(--mmc-media-arn, 1)));
  min-width: 0; height: auto; aspect-ratio: auto;
}
.mmc-satellite .mmc-stage[data-sized]:not([data-state="failed"]) > .mmc-stage-media {
  position: relative; flex: none; width: 100%; height: auto;
  aspect-ratio: var(--mmc-media-ar);
}
.mmc-satellite .mmc-stage[data-sized]:not([data-state="failed"]) > .mmc-stage-media > :is(.mmc-stage-img, .mmc-stage-video) {
  position: absolute; inset: 0; width: 100%; height: 100%;
  min-width: 0; max-width: none; object-fit: contain;
}
.mmc-stage-media { flex: 1; min-width: 0; min-height: 0; display: flex; }

/* --- the slate ------------------------------------------------------------- */
/*
 * The frame with no picture in it. The card keeps the black ground and the
 * rounded edge of a render and the reason is set across it like a title card:
 * a lead line saying which of the two things happened, then one block per
 * fault — where, in the warning colour, and what, in the card's own text.
 * The one place the card holds *reading* rather than a picture, so it takes the
 * width of a comfortable line rather than the picture's shape: on the satellite
 * the height is the node's, and the block sits at its vertical centre the way a
 * slate's line does. The footer is a separate row below it.
 */
.mmc-stage[data-state="failed"] { width: max-content; max-width: 460px; min-width: 300px; }
.mmc-stage-slate {
  flex: 1; min-height: 0; overflow: auto; pointer-events: auto;
  display: flex; flex-direction: column; justify-content: center; gap: 14px;
  padding: 22px;
  font-size: calc(13px * var(--mmc-type)); line-height: 1.45;
  color: var(--mmc-text); user-select: text; cursor: text;
}
/* A long list scrolls from the top rather than centring off both ends. */
.mmc-stage-slate > :first-child { margin-top: auto; }
.mmc-stage-slate > :last-child { margin-bottom: auto; }
.mmc-stage-slate-lead { font-weight: 600; letter-spacing: .005em; }
.mmc-stage-slate-where {
  color: var(--mmc-warn); font-weight: 500; margin-bottom: 2px;
}
.mmc-stage-slate-what {
  white-space: pre-wrap; overflow-wrap: anywhere;
  color: color-mix(in srgb, var(--mmc-text) 82%, transparent);
}
.mmc-stage-img, .mmc-stage-video {
  height: 100%; width: auto; min-height: 0; object-fit: contain;
  /* Until the media reports its size the card would be a sliver; until it is
     absurdly wide it may be as wide as it likes. Both bounds in graph units. */
  min-width: 240px; max-width: 1200px;
  display: block; background: var(--mmc-media-bg);
}

/* Progress follows the seam between the picture and its footer. */
.mmc-stage-rule {
  position: absolute; left: 0; right: 0; bottom: var(--mmc-stage-footer-height, 0px); height: 2px;
  background: var(--mmc-accent);
  transform-origin: left center; transform: scaleX(0);
  opacity: 0; transition: transform .3s linear, opacity .2s ease;
  pointer-events: none;
}
/* Historical stills retain their overlay. The live stage has a footer below. */
.mmc-stage-readout {
  position: absolute; left: 0; right: 0; bottom: 0;
  display: flex; align-items: flex-end; justify-content: space-between; gap: 10px;
  padding: 10px; pointer-events: none;
  font-size: calc(11px * var(--mmc-type)); font-variant-numeric: tabular-nums;
}
.mmc-stage-readout:empty { display: none; }
/* Wrapping, and upwards: a row of hand-off chips on a narrow portrait render is
   three lines, and they belong above the picture's edge rather than off it. */
.mmc-stage-side {
  display: flex; flex-wrap: wrap-reverse; align-items: flex-end; gap: 6px;
  min-width: 0;
}
.mmc-stage-side.end { justify-content: flex-end; }
.mmc-stage-chip {
  color: var(--mmc-text); border-radius: 999px; padding: 3px 9px;
  background: var(--mmc-scrim-2); border: 1px solid var(--mmc-line);
  white-space: nowrap;
}
.mmc-stage-chip.warn {
  color: var(--mmc-warn); border-color: color-mix(in srgb, var(--mmc-warn) 40%, transparent);
  white-space: normal; text-align: left;
}
/* The step count, while there are steps. By class rather than by position: the
   stall and refusal chips follow it in the row and want their own colour. */
.mmc-stage[data-state="sampling"] .mmc-stage-count {
  color: var(--mmc-accent); border-color: color-mix(in srgb, var(--mmc-accent) 35%, transparent);
}
/* Which segment the steps belong to — first in the row, before the count it is
   the context for. */
.mmc-stage-segment { font-weight: 500; }
/* Buttons in a readout remain clickable. */
.mmc-stage-gallery {
  pointer-events: auto; cursor: pointer; font: inherit;
}
.mmc-stage-gallery:hover { border-color: var(--mmc-edge-2); background: var(--mmc-scrim-3); }

/* The footer shares the media frame, but leaves the picture and its controls clear. */
:is(.mmc-stage, .mmc-fs-review-card[data-media="video"]) > .mmc-stage-readout {
  position: static; flex: none; box-sizing: border-box; width: 100%; min-width: 0;
  display: flex; flex-direction: column; align-items: stretch;
  justify-content: flex-start; gap: 7px; padding: 8px 10px;
  background: var(--mmc-media-bg); border-top: 1px solid var(--mmc-line);
  pointer-events: auto;
}
.mmc-fs-review-card[data-media="video"] > .mmc-stage-readout:empty { display: none; }
:is(.mmc-stage, .mmc-fs-review-card[data-media="video"]) .mmc-stage-side {
  flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 5px 7px;
}
:is(.mmc-stage, .mmc-fs-review-card[data-media="video"]) .mmc-stage-side > .mmc-stage-chip {
  max-width: 100%; box-sizing: border-box; white-space: normal; overflow-wrap: anywhere;
}
:is(.mmc-stage, .mmc-fs-review-card[data-media="video"]) .mmc-stage-actions + .mmc-stage-times {
  padding-top: 7px; border-top: 1px solid var(--mmc-line);
}
/* Labelled clocks also appear on a live picture or a finished still. Give
   those the same readable separator, without touching legacy text-only chips. */
.mmc-stage-clock:has(.mmc-stage-clock-value) {
  display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 2px 7px;
  min-width: 0; max-width: 100%; box-sizing: border-box; white-space: normal;
}
.mmc-stage-clock-label { min-width: 0; color: var(--mmc-dim); overflow-wrap: anywhere; }
.mmc-stage-clock-value {
  flex: none; white-space: nowrap; font-variant-numeric: tabular-nums;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
/* Fixed foregrounds keep the clocks readable against the dark media footer
   in both the graph and fullscreen. Only the running clock gets a glow. */
.mmc-stage-readout .mmc-stage-chip.mmc-stage-clock-live {
  color: #ffe0e7;
  background: #4d1724;
  border-color: #ea687c;
  box-shadow: 0 0 8px rgb(255 75 107 / 38%);
}
.mmc-stage-readout .mmc-stage-chip.mmc-stage-clock-done {
  color: #d5ebff;
  background: #142b42;
  border-color: #528ec5;
}
.mmc-stage-readout .mmc-stage-chip.mmc-stage-feature {
  color: #d5ebff;
  background: #142b42;
  border-color: #528ec5;
  font-weight: 600;
}
.mmc-stage-readout :is(.mmc-stage-clock-live, .mmc-stage-clock-done) .mmc-stage-clock-label {
  color: inherit;
}
.mmc-task-preview .mmc-task-preview-readout.mmc-stage-readout {
  position: static; justify-content: flex-start; pointer-events: auto; gap: 5px 8px;
}
.mmc-task-preview-progress:empty { display: none; }
.mmc-task-preview-times {
  display: flex; flex: 1 1 100%; min-width: 0; flex-wrap: wrap; align-items: center; gap: 5px 7px;
}

/* --- the weights control -------------------------------------------------- */
/* A required file nobody has picked. The same warm orange the resolution slider
   uses past 768 and for the same reason: it is a fact about the render, said
   before you queue instead of after. */
.mmc-weights.missing { border-color: color-mix(in srgb, var(--mmc-warn) 45%, transparent); color: var(--mmc-warn); }
.mmc-weights.missing:hover:not(:disabled) { border-color: color-mix(in srgb, var(--mmc-warn) 75%, transparent); }
/* Filenames get twice the old desktop room. The popover remains inside the
   viewport; long values travel inside a stationary one-line button. */
.mmc-weights-pop {
  width: 760px; max-width: calc(100vw - 16px); min-width: 0;
  padding: 8px; box-sizing: border-box;
}
.mmc-weight-row {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 3px 4px; box-sizing: border-box;
}
.mmc-weight-name { flex: none; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); width: 112px; }
.mmc-weight-file, .mmc-weight-device {
  background: none; border: 0; border-radius: 8px; padding: 5px 8px;
  color: var(--mmc-text); font-family: inherit; font-size: calc(13px * var(--mmc-type));
  text-align: left; cursor: pointer;
}
.mmc-weight-file:hover, .mmc-weight-device:hover { background: var(--mmc-surface-2); }
/* Names run to a folder-qualified minimax/h3_ref2va_fp8.safetensors, and the end
   of one is the part that identifies it — so this ellipsises from the *left*
   and keeps the filename rather than the folder. */
.mmc-weight-file {
  flex: 1; min-width: 0; overflow: hidden; white-space: nowrap;
  text-overflow: ellipsis; direction: rtl;
}
.mmc-weight-file.empty { color: var(--mmc-off); direction: ltr; }
.mmc-weight-row.missing .mmc-weight-file { color: var(--mmc-warn); }
.mmc-weights-pop .mmc-weight-name {
  width: calc(112px * var(--mmc-type)); max-width: 190px; min-width: 0;
  overflow-wrap: anywhere;
}
.mmc-weights-pop .mmc-weight-file {
  direction: ltr; white-space: nowrap; overflow: hidden;
  text-overflow: clip; line-height: 1.45;
}
.mmc-weights-pop .mmc-weight-file-label {
  display: block; width: max-content; white-space: nowrap;
}
/* With motion disabled the same full text can be read by horizontal scrolling
   (including Left/Right/Home/End while focused), or its complete tooltip. */
@media (prefers-reduced-motion: reduce) {
  .mmc-weights-pop .mmc-weight-file.mmc-weight-marquee { overflow-x: auto; scrollbar-width: thin; }
}
/* On compact screens the label/device share the first line and the filename
   gets the full second line, without changing which control owns the click. */
@media (max-width: 600px) {
  .mmc-weights-pop .mmc-weight-row {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px;
  }
  .mmc-weights-pop .mmc-weight-name { grid-column: 1; grid-row: 1; width: auto; max-width: none; }
  .mmc-weights-pop .mmc-weight-file { grid-column: 1 / -1; grid-row: 2; width: 100%; box-sizing: border-box; }
  .mmc-weights-pop .mmc-weight-device { grid-column: 2; grid-row: 1; }
}
/* The device this field's weights load on. Quiet at "auto", which is the answer
   on every single-GPU machine and most multi-GPU ones; lit once it is a decision
   somebody made, because which card a thing is on is worth seeing at a glance. */
.mmc-weight-device {
  flex: none; width: 72px; text-align: center; font-size: calc(11px * var(--mmc-type));
  color: var(--mmc-off); border: 1px solid transparent;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.mmc-weight-device.pinned {
  color: var(--mmc-blue); border-color: color-mix(in srgb, var(--mmc-blue) 35%, transparent);
}
/* A standing route, which is a decision rather than a default — and the reason
   the checkpoint below it may be greyed out. */
.mmc-weight-file.forced { color: var(--mmc-accent); }
/* A checkpoint the route has taken out of play. Still listed, so the setting is
   not thrown away, but visibly out of the run — the same treatment an idle LoRA
   gets on the asset row. */
.mmc-weight-row.idle { opacity: .45; }
/* The heading over an upscale backend's files. A hairline and a name, because
   what follows is a second architecture's weights rather than more of the
   piece's own — the rule is the whole of the device, and the note beside it
   says why the rows are there in one clause. */
.mmc-weight-group {
  display: flex; align-items: baseline; gap: 8px;
  margin: 8px 0 2px; padding: 8px 4px 0;
  border-top: 1px solid var(--mmc-line);
}
.mmc-weight-group-name { color: var(--mmc-text); font-size: calc(12px * var(--mmc-type)); }
.mmc-weight-group-note {
  color: var(--mmc-off); font-size: calc(11px * var(--mmc-type));
  min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
/* A route that will be refused: forcing FL2VA on a generation with references.
   Said on the badge rather than at queue time. */
.mmc-mode.bad { color: var(--mmc-warn); border-color: color-mix(in srgb, var(--mmc-warn) 45%, transparent); }
.mmc-mode.bad b, .mmc-mode.bad .mmc-pin { color: inherit; }

`;
