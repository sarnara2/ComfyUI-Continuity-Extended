export const css = `
.mmc-prompt .mmc-ref-action { cursor: pointer; }
/* A visual entry lane, not whitespace in the saved prompt. */
.mmc-prompt > .mmc-ref, .mmc-prompt > .mmc-say,
.mmc-prompt > .mmc-dialogue-incomplete, .mmc-prompt > .mmc-speaker-token { margin-left: 10px; }
.mmc-speaker-token { display: inline-block; white-space: nowrap; }
.mmc-say.mmc-dialogue, .mmc-say.mmc-nonverbal {
  display: inline; box-sizing: border-box;
  vertical-align: baseline; padding: 2px 7px; margin-right: 2px;
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 36%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--mmc-accent) 12%, transparent);
  /* All authored atoms continue inline without clipping their words. The
     common fragment mask fades their complete frame only at visual joins. */
  color: var(--mmc-text); white-space: normal; overflow-wrap: anywhere; word-break: normal;
  overflow: visible; box-decoration-break: slice; -webkit-box-decoration-break: slice;
  -webkit-mask-image: var(--mmc-chip-mask, none); mask-image: var(--mmc-chip-mask, none);
  -webkit-mask-origin: border-box; mask-origin: border-box;
  -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
  line-height: calc(1.6em + 6px * var(--mmc-type)); font-size: inherit; user-select: all; cursor: pointer;
}
.mmc-speech-chip-text { display: inline; box-decoration-break: slice; -webkit-box-decoration-break: slice; }
.mmc-dialogue-icon { display: inline-flex; vertical-align: -.15em; margin-right: 4px; color: var(--mmc-accent); }
.mmc-dialogue-icon svg { width: .95em; height: .95em; }
.mmc-dialogue-language { color: var(--mmc-accent); font-size: .85em; margin-right: 6px; }
.mmc-dialogue-words, .mmc-nonverbal-words { color: var(--mmc-text); }
.mmc-say.mmc-dialogue:hover, .mmc-say.mmc-dialogue:focus-visible,
.mmc-say.mmc-nonverbal:hover, .mmc-say.mmc-nonverbal:focus-visible {
  background: color-mix(in srgb, var(--mmc-accent) 22%, transparent); outline: none;
}
.mmc-dialogue-incomplete {
  display: inline-block; padding: 0 4px; border: 1px dashed var(--mmc-danger, #ef7777);
  border-radius: 6px; color: var(--mmc-danger, #ef7777); cursor: text;
}
.mmc-prompt .mmc-chip-removable { position: relative; }
.mmc-prompt .mmc-chip-remove {
  position: static; display: inline-grid; place-items: center; vertical-align: middle;
  width: 17px; height: 17px; min-width: 17px; min-height: 17px; box-sizing: border-box;
  padding: 0; margin: 0 0 0 5px; border: 1px solid color-mix(in srgb, currentColor 24%, transparent);
  border-radius: 50%; color: var(--mmc-dim); background: var(--mmc-surface);
  font: inherit; line-height: 1; cursor: pointer; user-select: none;
  transition: color 120ms ease, background-color 120ms ease, border-color 120ms ease;
}
.mmc-prompt .mmc-chip-remove svg { width: 10px; height: 10px; pointer-events: none; }
.mmc-prompt .mmc-chip-remove:hover, .mmc-prompt .mmc-chip-remove:focus-visible {
  color: var(--mmc-text); background: var(--mmc-surface-2); border-color: var(--mmc-line-3);
}
.mmc-prompt .mmc-chip-remove:focus-visible { outline: 2px solid var(--mmc-prompt-accent, var(--mmc-accent)); outline-offset: 1px; }
.mmc-prompt[contenteditable="false"] .mmc-chip-remove,
.mmc-prompt[aria-disabled="true"] .mmc-chip-remove,
.mmc-speech-drag-layer .mmc-chip-remove { display: none; }
/* Floating speech syntax never joins the editable DOM or saved text. */
.mmc-speech-moving { opacity: .35; }
.mmc-speech-drag-layer {
  position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;
  user-select: none;
}
.mmc-speech-drag-lens {
  position: fixed; display: grid; grid-template-columns: minmax(0, 1fr) 13px minmax(0, 1fr);
  align-items: center; width: min(340px, calc(100vw - 16px)); box-sizing: border-box;
  min-height: 42px; padding: 8px 14px; border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 55%, var(--mmc-line));
  background: var(--mmc-float, #252525); color: var(--mmc-strong, #fff);
  font-size: 1.22em; line-height: 1.35; box-shadow: 0 6px 18px #0007;
}
.mmc-speech-drag-lens[hidden] { display: none; }
.mmc-speech-drag-lens > :is(.before, .after) {
  display: flex; overflow: hidden; white-space: pre;
}
.mmc-speech-drag-lens > .before { justify-content: flex-end; }
.mmc-speech-drag-lens::after {
  content: ""; position: absolute; width: 8px; height: 8px;
  left: var(--mmc-lens-tip); bottom: -5px; transform: translateX(-50%) rotate(45deg);
  border: solid color-mix(in srgb, var(--mmc-accent) 55%, var(--mmc-line));
  border-width: 0 1px 1px 0; background: inherit;
}
.mmc-speech-drag-lens.below::after { top: -5px; bottom: auto; transform: translateX(-50%) rotate(225deg); }
.mmc-speech-drag-marker {
  width: 11px; height: 2px; margin-inline: auto; align-self: end; margin-bottom: 1px;
  border-radius: 3px; background: var(--mmc-accent, #f1aa42);
  animation: mmc-speech-lens-blink .9s ease-in-out infinite alternate;
}
@keyframes mmc-speech-lens-blink { 60%, 100% { opacity: .28; } }
.mmc-speech-drag-layer .mmc-speech-drag-ghost {
  position: fixed; left: var(--mmc-drag-x);
  top: calc(var(--mmc-drag-tip-y) + var(--mmc-drag-line) + 8px);
  transform: translate(-50%, -50%); margin: 0; max-width: min(520px, 80vw);
  display: inline-flex; align-items: center; white-space: nowrap; overflow: hidden; opacity: .62;
  color: var(--mmc-drag-ink); background: var(--mmc-drag-fill);
  border-color: var(--mmc-drag-edge); box-shadow: 0 4px 16px #0004;
  transition: opacity 100ms ease;
}
.mmc-speech-drag-ghost .mmc-speech-chip-text {
  display: block; min-width: 0; overflow: hidden; white-space: nowrap;
}
.mmc-speech-drag-caret {
  position: fixed; width: 12px; height: 2px; background: var(--mmc-accent, #f1aa42); border-radius: 2px;
  box-shadow: 0 0 4px color-mix(in srgb, var(--mmc-accent) 35%, transparent);
}
.mmc-speech-drag-invalid .mmc-speech-drag-ghost { opacity: .55; }
@media (prefers-reduced-motion: reduce) {
  .mmc-prompt .mmc-chip-remove,
  .mmc-speech-drag-layer .mmc-speech-drag-ghost { transition: none; }
  .mmc-speech-drag-marker { animation: none; }
}
/* Technique atoms share speech drag geometry but own their quiet prompt hue. */
.mmc-technique-prompt-actions { display: flex; align-items: center; gap: 6px; padding: 4px 0 7px; }
.mmc-technique-open { display: inline-flex; align-items: center; gap: 5px; }
.mmc-prompt > .mmc-technique-chip { margin-left: 10px; }
.mmc-technique-chip {
  --mmc-technique-ink: var(--mmc-prompt-accent, var(--mmc-accent));
  display: inline; box-sizing: border-box;
  vertical-align: baseline; padding: 2px 7px; margin-right: 2px;
  border: 1px solid color-mix(in srgb, var(--mmc-technique-ink) 40%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--mmc-technique-ink) 12%, transparent);
  color: var(--mmc-text); white-space: normal; overflow: visible;
  overflow-wrap: anywhere; word-break: normal; user-select: all; cursor: pointer;
  box-decoration-break: slice; -webkit-box-decoration-break: slice;
  -webkit-mask-image: var(--mmc-chip-mask, var(--mmc-technique-mask, none));
  mask-image: var(--mmc-chip-mask, var(--mmc-technique-mask, none));
  -webkit-mask-origin: border-box; mask-origin: border-box;
  -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
  line-height: calc(1.6em + 6px * var(--mmc-type)); font-size: inherit;
}
.mmc-technique-chip-icon { display: inline-flex; vertical-align: -.12em; margin-inline-end: 6px;
  color: var(--mmc-technique-ink); }
.mmc-technique-chip-icon svg { width: .95em; height: .95em; }
.mmc-technique-chip-title { font-weight: 600; color: var(--mmc-technique-ink); }
.mmc-technique-chip-preview { color: var(--mmc-text); opacity: .82; }
/* One continuous chip: text, background and outline fade together only where
   a visual line continues. The first/last endpoints stay fully opaque. */
.mmc-technique-chip-text {
  display: inline; box-decoration-break: slice; -webkit-box-decoration-break: slice;
}
.mmc-prompt .mmc-technique-chip.mmc-chip-removable { padding-right: 7px; }
.mmc-prompt .mmc-technique-chip > .mmc-chip-remove {
  position: static; display: inline-grid; vertical-align: middle; margin-inline-start: 5px;
}
.mmc-prompt[contenteditable="false"] .mmc-technique-chip > .mmc-chip-remove,
.mmc-prompt[aria-disabled="true"] .mmc-technique-chip > .mmc-chip-remove { display: none; }
.mmc-speech-drag-layer .mmc-technique-chip.mmc-speech-drag-ghost {
  display: inline-flex; align-items: center; white-space: nowrap; overflow: hidden;
  box-decoration-break: slice; -webkit-box-decoration-break: slice;
}
.mmc-speech-drag-ghost .mmc-technique-chip-icon { flex: 0 0 auto; }
.mmc-speech-drag-ghost .mmc-technique-chip-text { display: block; min-width: 0; overflow: hidden; white-space: nowrap; }
.mmc-technique-chip:hover, .mmc-technique-chip:focus-visible {
  background: color-mix(in srgb, var(--mmc-technique-ink) 21%, transparent);
  outline: none;
}
.mmc-technique-chip:focus-visible { box-shadow: 0 0 0 1px var(--mmc-technique-ink); }
.mmc-technique-chip:not([role="button"]),
.mmc-prompt[contenteditable="false"] .mmc-technique-chip { cursor: default; }
.mmc-overlay.mmc-prepared-overlay { padding: 20px; box-sizing: border-box; overflow-y: auto; align-items: flex-start; }
.mmc-modal.mmc-prepared-dialog { box-sizing: border-box; width: min(1260px, 100%); height: auto;
  min-height: 0; max-height: none; margin: auto; flex: none; overflow: visible; }
.mmc-prepared-dialog > .mmc-modal-head { gap: 14px; padding: 17px 22px; }
.mmc-prepared-dialog > .mmc-modal-head > strong { flex: 1; }
.mmc-prepared-content { padding: 18px 22px 22px; display: flex; flex-direction: column; gap: 14px; }
.mmc-prepared-status { border: 1px solid var(--mmc-line); border-radius: 12px; padding: 12px 14px;
  display: flex; gap: 6px 14px; flex-wrap: wrap; align-items: baseline; }
.mmc-prepared-status[data-status="prepared"] { border-color: color-mix(in srgb, var(--mmc-blue) 40%, var(--mmc-line)); }
.mmc-prepared-status > span { color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-prepared-status > p { flex-basis: 100%; margin: 0; color: var(--mmc-dim); line-height: 1.5; }
.mmc-prepared-select { width: 100%; min-width: 0; box-sizing: border-box; padding: 9px 12px;
  background: var(--mmc-bg); color: var(--mmc-text); border: 1px solid var(--mmc-line); border-radius: 9px; }
.mmc-prepared-handles { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mmc-prepared-handles > .mmc-pill { cursor: default; }
.mmc-prepared-pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.mmc-prepared-pair > section { min-width: 0; border: 1px solid var(--mmc-line); border-radius: 12px; padding: 12px; }
.mmc-prepared-pair h3 { font-size: calc(13px * var(--mmc-type)); margin: 0 0 12px; font-weight: 600; }
.mmc-prepared-media { min-height: 130px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.mmc-prepared-media > img, .mmc-prepared-media > video { display: block; width: 100%; max-height: min(45vh, 460px);
  object-fit: contain; background: #101112; border-radius: 7px; }
.mmc-prepared-media > audio { width: 100%; margin-block: auto; }
.mmc-prepared-note { margin: 0; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); line-height: 1.5; }
.mmc-prepared-media > .mmc-prepared-note { width: 100%; }
.mmc-prepared-details { border-top: 1px solid var(--mmc-line); padding-top: 12px; }
.mmc-prepared-details > summary { cursor: pointer; color: var(--mmc-text); font-size: calc(12px * var(--mmc-type)); }
.mmc-prepared-details-list { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 18px;
  font-size: calc(12px * var(--mmc-type)); line-height: 1.5; }
.mmc-prepared-details-list > dt { color: var(--mmc-dim); }
.mmc-prepared-details-list > dd { margin: 0; overflow-wrap: anywhere; }
.mmc-prepared-focus-guard { position: absolute; width: 1px; height: 1px; overflow: hidden; }
@media (max-width: 760px) {
  .mmc-overlay.mmc-prepared-overlay { padding: 10px; }
  .mmc-prepared-content { padding: 14px; }
  .mmc-prepared-pair { grid-template-columns: minmax(0, 1fr); }
  .mmc-prepared-details-list { grid-template-columns: minmax(0, 1fr); gap: 3px; }
  .mmc-prepared-details-list > dd { margin-bottom: 8px; }
}
`;
