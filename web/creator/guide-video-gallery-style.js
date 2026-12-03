export const guideVideoGalleryCss = `
.mmc-overlay.mmc-reference-gallery-overlay { padding: clamp(8px, 2vw, 24px); box-sizing: border-box; }
.mmc-modal.mmc-reference-gallery {
  width: min(1180px, 100%); height: min(800px, 100%); max-width: 100%; max-height: 100%;
  display: flex; flex-direction: column; overflow: hidden; padding: 0; box-sizing: border-box;
  color: var(--mmc-text); background: var(--mmc-float); border: 1px solid var(--mmc-line-2); border-radius: 16px;
}
.mmc-reference-gallery .mmc-modal-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 14px 18px; border-bottom: 1px solid var(--mmc-line); }
.mmc-reference-gallery .mmc-modal-head > svg { color: var(--mmc-accent); }
.mmc-reference-gallery .mmc-close { margin-inline-start: auto; }
.mmc-reference-gallery-list { flex: 1; min-height: 0; padding: 16px 18px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.mmc-reference-gallery-list section + section { margin-top: 24px; }
.mmc-reference-gallery-list h3 { margin: 0 0 9px; color: var(--mmc-text); font: inherit; font-weight: 600; font-size: calc(13px * var(--mmc-type, 1)); line-height: 1.4; }
.mmc-reference-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(210px, 100%), 1fr)); gap: 12px; }
.mmc-reference-gallery-tile {
  min-width: 0; padding: 0; display: flex; flex-direction: column; overflow: hidden;
  border: 1px solid var(--mmc-line-2); border-radius: 10px; background: var(--mmc-surface);
  color: var(--mmc-text); text-align: start; font: inherit; cursor: pointer;
}
.mmc-reference-gallery-tile:enabled:hover, .mmc-reference-gallery-tile:focus-visible { border-color: var(--mmc-accent); background: var(--mmc-surface-2); }
.mmc-reference-gallery-tile:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-reference-gallery-tile[aria-pressed="true"] { border-color: var(--mmc-accent); }
.mmc-reference-gallery-tile[aria-pressed="true"] .mmc-reference-gallery-name { color: var(--mmc-accent); }
.mmc-reference-gallery-tile:disabled { cursor: default; opacity: .65; }
.mmc-swap-target-gallery [hidden] { display: none; }
.mmc-swap-target-gallery .mmc-reference-gallery-art { aspect-ratio: 4 / 3; }
.mmc-reference-gallery-art {
  display: grid; place-items: center; align-self: stretch; aspect-ratio: 16 / 9; position: relative;
  overflow: hidden; background: #161616; color: var(--mmc-dim);
}
.mmc-reference-gallery-art > :is(img,video,canvas) { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.mmc-reference-gallery-art > [hidden] { display: none; }
.mmc-reference-gallery-check { position: absolute; top: 7px; right: 7px; display: grid; place-items: center; width: 21px; height: 21px; border-radius: 50%; color: #191919; background: var(--mmc-accent); z-index: 1; }
.mmc-guide-video-error { position: absolute; bottom: 6px; inset-inline: 6px; color: #fff; background: #171717dd; border-radius: 6px; padding: 3px 6px; font-size: calc(11px * var(--mmc-type,1)); }
.mmc-reference-gallery-name, .mmc-reference-gallery-detail { display: block; padding: 0 10px; max-width: 100%; box-sizing: border-box; overflow-wrap: anywhere; }
.mmc-reference-gallery-name { margin-top: 8px; font-size: calc(12px * var(--mmc-type,1)); font-weight: 600; line-height: 1.4; }
.mmc-reference-gallery-detail { margin-top: 2px; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type,1)); }
.mmc-reference-gallery-tile { padding-bottom: 8px; }
.mmc-reference-gallery-list > p { margin: 0; padding: 12px 0; color: var(--mmc-dim); }
@media (max-width: 620px) {
  .mmc-reference-gallery-list { padding: 12px; }
  .mmc-reference-gallery-grid { gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(148px, 100%), 1fr)); }
}
`;
