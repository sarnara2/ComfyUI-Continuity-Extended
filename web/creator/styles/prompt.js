export const css = `
/* A visual entry lane, not whitespace in the saved prompt. */
.mmc-prompt > .mmc-ref, .mmc-prompt > .mmc-say,
.mmc-prompt > .mmc-dialogue-incomplete, .mmc-prompt > .mmc-speaker-token { margin-left: 10px; }
.mmc-speaker-token { display: inline-block; white-space: nowrap; }
.mmc-say.mmc-dialogue {
  display: inline-block; max-width: calc(100% - 12px); box-sizing: border-box;
  vertical-align: baseline; padding: 2px 7px; margin-right: 2px;
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 36%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--mmc-accent) 12%, transparent);
  color: var(--mmc-text); white-space: pre-wrap; overflow-wrap: anywhere;
  box-decoration-break: clone; -webkit-box-decoration-break: clone;
  user-select: all; cursor: pointer;
}
.mmc-dialogue-icon { display: inline-flex; vertical-align: -.15em; margin-right: 4px; color: var(--mmc-accent); }
.mmc-dialogue-icon svg { width: .95em; height: .95em; }
.mmc-dialogue-language { color: var(--mmc-accent); font-size: .85em; margin-right: 6px; }
.mmc-dialogue-words { color: var(--mmc-text); }
.mmc-say.mmc-dialogue:hover, .mmc-say.mmc-dialogue:focus-visible {
  background: color-mix(in srgb, var(--mmc-accent) 22%, transparent); outline: none;
}
.mmc-dialogue-incomplete {
  display: inline-block; padding: 0 4px; border: 1px dashed var(--mmc-danger, #ef7777);
  border-radius: 6px; color: var(--mmc-danger, #ef7777); cursor: text;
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
.mmc-technique-chip:hover, .mmc-technique-chip:focus-visible {
  background: color-mix(in srgb, var(--mmc-technique-ink) 21%, transparent);
  outline: none;
}
.mmc-technique-chip:focus-visible { box-shadow: 0 0 0 1px var(--mmc-technique-ink); }
.mmc-technique-chip:not([role="button"]),
.mmc-prompt[contenteditable="false"] .mmc-technique-chip { cursor: default; }
`;
