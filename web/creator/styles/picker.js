// Picker modal, shelves, organize mode.
// No backticks or ${} anywhere in the CSS: each chunk is one template literal.
export const css = `
/* The file explorer fills the viewport; other library dialogs keep their sizes. */
.mmc-overlay:has(> .mmc-picker) {
  padding: 12px; box-sizing: border-box;
}
.mmc-modal.mmc-picker {
  width: 100%; height: 100%;
  max-width: 100%; max-height: 100%; min-width: 0; min-height: 0;
  box-sizing: border-box; border-radius: 16px;
}

/* --- picker modal --------------------------------------------------------- */
.mmc-overlay {
  position: fixed; inset: 0; z-index: 1400; background: var(--mmc-scrim-2);
  display: flex; align-items: center; justify-content: center; padding: 40px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
}
.mmc-modal {
  background: var(--mmc-float); border: 1px solid var(--mmc-line); border-radius: 22px;
  width: min(1100px, 100%); height: min(760px, 100%);
  display: flex; flex-direction: column; color: var(--mmc-text); overflow: hidden;
  box-shadow: 0 30px 80px var(--mmc-shadow);
}
.mmc-modal-head {
  display: flex; align-items: center; gap: 22px; padding: 20px 24px 14px;
  border-bottom: 1px solid var(--mmc-line);
}
.mmc-tab {
  background: none; border: 0; padding: 4px 0; color: var(--mmc-dim);
  font-size: calc(17px * var(--mmc-type)); font-family: inherit; cursor: pointer;
}
.mmc-tab[aria-selected="true"] { color: var(--mmc-strong); font-weight: 500; }
.mmc-close {
  margin-left: auto; width: calc(34px * var(--mmc-type)); height: calc(34px * var(--mmc-type)); border-radius: 50%;
  background: var(--mmc-surface-2); border: 0; color: var(--mmc-text); cursor: pointer; font-size: calc(16px * var(--mmc-type));
}
.mmc-modal-bar { display: flex; gap: 10px; padding: 16px 24px; align-items: center; }
.mmc-search {
  flex: 1 1 0; min-width: 120px; height: calc(40px * var(--mmc-type)); border-radius: 12px; background: var(--mmc-surface);
  border: 1px solid var(--mmc-line); color: var(--mmc-text); padding: 0 14px;
  font-size: calc(14px * var(--mmc-type)); font-family: inherit; outline: none;
}
.mmc-upload {
  height: calc(40px * var(--mmc-type)); padding: 0 18px; border-radius: 20px; background: var(--mmc-ink); border: 0;
  color: var(--mmc-on-ink); font-size: calc(14px * var(--mmc-type)); font-weight: 500; font-family: inherit; cursor: pointer;
  flex: none; white-space: nowrap;
}
/* padding-bottom clears the floating Add/Cancel bar, which is positioned over
   the grid — without it the last row sits underneath and cannot be clicked. */
.mmc-grid {
  flex: 1; min-height: 0; overflow-y: auto; padding: 4px 24px 96px;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 14px;
  align-content: start;
  /* The grid is a flex child with a definite height, and implicit auto rows in
     one get fitted into that height rather than sized to their contents: with
     more rows than fit, every row is squeezed and the cards clip. max-content
     pins each row to the cards in it and lets the grid scroll, which is what
     overflow-y is here for. */
  grid-auto-rows: max-content;
}
/* The lazy-load sentinel takes a full grid row of its own: left in the normal
   flow it would sit beside the last cells and be "visible" from the start. */
.mmc-grid-sentinel { grid-column: 1 / -1; height: 1px; }
/* Page numbers for a folder too large to scroll end to end. Floats bottom-left,
   mirroring the foot bottom-right; hidden while everything fits on one page. */
.mmc-pager {
  position: absolute; bottom: 34px; left: 44px;
  display: flex; align-items: center; gap: 4px; padding: 8px 10px;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 14px;
  box-shadow: 0 12px 32px var(--mmc-shadow-soft);
}
.mmc-page {
  min-width: calc(28px * var(--mmc-type)); height: calc(28px * var(--mmc-type)); padding: 0 6px; border-radius: 8px;
  background: none; border: 0; color: var(--mmc-dim);
  font-size: calc(12px * var(--mmc-type)); font-family: inherit; cursor: pointer;
}
.mmc-page:hover { color: var(--mmc-text); background: var(--mmc-surface-2); }
.mmc-page[aria-current="true"] { background: var(--mmc-surface-3); color: var(--mmc-strong); }
.mmc-page:disabled { opacity: .35; cursor: default; background: none; }
.mmc-page-gap { color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); padding: 0 2px; }
/* The square is height:0 + padding-bottom:100%, not aspect-ratio, and the media
   is positioned out of flow.
   With aspect-ratio and in-flow media, thumbnails rendered at their natural
   height and spilled over the rows above and below. Whatever the host page does
   to img/video sizing, an absolutely positioned child cannot push its
   container taller, so the cell stays square and clips. */
.mmc-cell {
  position: relative; display: block; box-sizing: border-box;
  height: 0; padding: 0 0 100%;
  border-radius: 12px; overflow: hidden;
  background: var(--mmc-surface); border: 2px solid transparent; cursor: pointer;
}
.mmc-cell[aria-selected="true"] { border-color: var(--mmc-strong); }
.mmc-cell:hover:not([aria-selected="true"]) { border-color: var(--mmc-edge); }
.mmc-cell:focus-visible, .mmc-cell:has(:focus-visible) {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
/* Focus keeps a ring of its own: it must not erase the selection border/check.
   Only the pack's scrollable grids and choice popovers override hidden bars. */
.mmc-modal .mmc-grid, body > .mmc-pop, .mmc-pop .mmc-pop-scroll,
.mmc-overlay .mmc-handle-list, .mmc-pop .mmc-handle-list, .mmc-modal .mmc-move-menu {
  scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-modal .mmc-grid::-webkit-scrollbar, body > .mmc-pop::-webkit-scrollbar,
.mmc-pop .mmc-pop-scroll::-webkit-scrollbar, .mmc-overlay .mmc-handle-list::-webkit-scrollbar,
.mmc-pop .mmc-handle-list::-webkit-scrollbar, .mmc-modal .mmc-move-menu::-webkit-scrollbar { display: block; width: 6px; height: 6px; }
.mmc-modal .mmc-grid::-webkit-scrollbar-thumb, body > .mmc-pop::-webkit-scrollbar-thumb,
.mmc-pop .mmc-pop-scroll::-webkit-scrollbar-thumb, .mmc-overlay .mmc-handle-list::-webkit-scrollbar-thumb,
.mmc-pop .mmc-handle-list::-webkit-scrollbar-thumb, .mmc-modal .mmc-move-menu::-webkit-scrollbar-thumb { background: var(--mmc-line-3); border-radius: 3px; }
.mmc-modal .mmc-grid::-webkit-scrollbar-track, body > .mmc-pop::-webkit-scrollbar-track,
.mmc-pop .mmc-pop-scroll::-webkit-scrollbar-track, .mmc-overlay .mmc-handle-list::-webkit-scrollbar-track,
.mmc-pop .mmc-handle-list::-webkit-scrollbar-track, .mmc-modal .mmc-move-menu::-webkit-scrollbar-track { background: transparent; }
/* File facts float beside the current tile, not in every thumbnail. Mouse and
   keyboard read the same existing metadata, and the panel never catches clicks. */
.mmc-file-info {
  position: absolute; z-index: 8; pointer-events: none;
  box-sizing: border-box; width: 320px; max-width: calc(100% - 16px);
  max-height: calc(100% - 16px); overflow: hidden;
  padding: 12px 14px; border: 1px solid var(--mmc-line-3); border-radius: 12px;
  background: var(--mmc-surface); color: var(--mmc-text);
  box-shadow: 0 12px 32px var(--mmc-shadow-soft);
  font-size: calc(12px * var(--mmc-type)); line-height: 1.45;
}
.mmc-file-info[hidden] { display: none; }
.mmc-file-info-name { color: var(--mmc-strong); font-weight: 500; overflow-wrap: anywhere; }
.mmc-file-info dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; margin: 8px 0; }
.mmc-file-info dt { color: var(--mmc-dim); }
.mmc-file-info dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.mmc-file-info-hint { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-cell img, .mmc-cell video, .mmc-cell-fallback {
  position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box;
}
.mmc-cell img, .mmc-cell video { object-fit: cover; display: block; }
.mmc-cell-fallback {
  display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 8px; color: var(--mmc-dim);
  font-size: calc(11px * var(--mmc-type)); padding: 8px; text-align: center; word-break: break-all;
}
.mmc-cell-fallback svg { width: 26px; height: 26px; stroke: currentColor; fill: none; stroke-width: 1.5; }
.mmc-check {
  position: absolute; top: 8px; right: 8px; width: 22px; height: 22px;
  border-radius: 50%; background: var(--mmc-blue); display: none;
  align-items: center; justify-content: center;
}
.mmc-cell[aria-selected="true"] .mmc-check { display: flex; }
.mmc-check::after {
  content: ""; width: 5px; height: 10px; border: solid var(--mmc-strong);
  border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-1px,-1px);
}
/* The segment badge. Invisible until the cell is hovered, focused or selected,
   unless it carries a setting — an untouched grid should look untouched. */
.mmc-cell-trim {
  position: absolute; top: 8px; left: 8px; display: none;
  align-items: center; gap: 5px; max-width: calc(100% - 44px);
  padding: 3px 8px 3px 6px; border-radius: 9px; border: 1px solid var(--mmc-line);
  background: var(--mmc-scrim-3); color: var(--mmc-text);
  font-size: calc(10px * var(--mmc-type)); font-family: inherit; cursor: pointer;
  white-space: nowrap; overflow: hidden;
}
.mmc-cell:hover .mmc-cell-trim,
.mmc-cell:focus-visible .mmc-cell-trim,
.mmc-cell[aria-selected="true"] .mmc-cell-trim,
.mmc-cell-trim.set { display: flex; }
.mmc-cell-trim.set { background: color-mix(in srgb, var(--mmc-blue) 90%, transparent); border-color: transparent; }
.mmc-cell-trim:hover { background: var(--mmc-scrim-3); }
.mmc-cell-trim.set:hover { background: var(--mmc-blue); }
.mmc-cell-trim svg { width: 12px; height: 12px; flex: none; stroke: currentColor; fill: none;
  stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
/* The framing badge: the segment badge's twin, in the same corner on a still
   and one row under it on a clip. The star has the other corner. */
.mmc-cell-trim + .mmc-cell-crop { top: 36px; }

.mmc-picker-reference { display: flex; align-items: center; gap: 6px; }
.mmc-picker-reference > span { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-reference-field {
  min-width: 0; max-width: calc(132px * var(--mmc-type)); height: calc(28px * var(--mmc-type));
  padding: 0 7px; border-radius: 9px; border: 1px solid var(--mmc-line);
  background: var(--mmc-surface); color: var(--mmc-text);
  font-size: calc(11px * var(--mmc-type)); font-family: inherit; cursor: pointer;
}
.mmc-reference-field[name="ref_size"] { width: calc(70px * var(--mmc-type)); }
.mmc-reference-field:focus-visible { outline: 1px solid var(--mmc-accent); }
.mmc-cell-reference {
  position: absolute; left: 5px; right: 5px; bottom: 25px; display: none; gap: 4px;
  padding: 4px; border-radius: 9px; background: var(--mmc-scrim-3);
}
.mmc-cell[aria-selected="true"] .mmc-cell-reference { display: flex; }
.mmc-cell-reference .mmc-reference-field { flex: 1; width: 0; padding: 0 3px; font-size: calc(10px * var(--mmc-type)); }
.mmc-cell-reference .mmc-reference-field[name="ref_size"] { flex: 0 0 60px; }
.mmc-cell[aria-selected="true"]:has(.mmc-cell-reference) .mmc-cell-home { bottom: 67px; }
.mmc-reference-foot { max-width: calc(100% - 48px); flex-wrap: wrap; }
@media (max-width: 640px) {
  .mmc-reference-foot .mmc-picker-reference { flex: 1 1 100%; }
  .mmc-reference-foot .mmc-picker-reference > span { margin-right: auto; }
}

/* --- shelves -------------------------------------------------------------- */
.mmc-shelves { display: flex; flex: none; gap: 10px; align-items: center; min-width: 0; }
.mmc-picker .mmc-shelves { flex: 1 1 250px; }
.mmc-shelf {
  display: flex; align-items: center; gap: 6px; height: calc(30px * var(--mmc-type)); padding: 0 12px; flex: none;
  max-width: calc(220px * var(--mmc-type));
  border-radius: 15px; background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); font-family: inherit; cursor: pointer;
  transition: background .12s ease, color .12s ease, transform .12s ease;
}
.mmc-shelf-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Turned a quarter: a chip with folders of its own is a way in, not a filter. */
.mmc-shelf-into { transform: rotate(-90deg); opacity: .5; margin-right: -3px; }

/* The trail. It never scrolls away — leaving a folder is one click from any
   depth — so it takes only the width it needs and truncates the long names. */
.mmc-picker-sort-control { flex: none; display: flex; align-items: center; max-width: 175px; }
.mmc-picker-sort {
  height: calc(30px * var(--mmc-type)); max-width: 100%; min-width: 0;
  padding: 0 8px; border: 1px solid var(--mmc-line); border-radius: 10px;
  background: var(--mmc-surface); color: var(--mmc-dim); font-family: inherit;
  font-size: calc(12px * var(--mmc-type)); cursor: pointer;
}
.mmc-picker-sort:hover { color: var(--mmc-text); border-color: var(--mmc-line-3); }
.mmc-picker-sort:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-crumbs { display: flex; align-items: center; gap: 1px; flex: 0 1 auto; min-width: 0; max-width: 45%; }
.mmc-crumb {
  display: block; max-width: calc(130px * var(--mmc-type)); padding: 0 8px; height: calc(28px * var(--mmc-type)); flex: 0 1 auto;
  border-radius: 8px; background: none; border: 0; color: var(--mmc-dim);
  font-size: calc(12px * var(--mmc-type)); font-family: inherit; cursor: pointer;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-crumb:hover { color: var(--mmc-text); background: var(--mmc-surface-2); }
/* Where you are keeps its full name; the steps above it give up the width. */
.mmc-crumb[aria-selected="true"] { color: var(--mmc-text); font-weight: 600; flex: none; max-width: 220px; }
.mmc-crumb.drop { color: var(--mmc-text); background: var(--mmc-surface-3); box-shadow: inset 0 0 0 1px var(--mmc-accent); }
.mmc-crumb-sep { transform: rotate(-90deg); opacity: .35; flex: none; }
.mmc-crumbs + .mmc-shelf-strip { border-left: 1px solid var(--mmc-line); padding-left: 10px; }

/* The strip of what is inside. Fixed height, sideways scroll, and a fade on
   whichever end still has chips past it. */
.mmc-shelf-strip {
  display: flex; align-items: center; gap: 8px; flex: 1 1 0; min-width: 0;
  overflow-x: auto; overflow-y: hidden; padding: 3px 0;
  scroll-behavior: smooth; overscroll-behavior-x: contain;
}
.mmc-shelf-strip.more-r { mask-image: linear-gradient(90deg, #000 calc(100% - 40px), transparent); }
.mmc-shelf-strip.more-l { mask-image: linear-gradient(90deg, transparent, #000 40px); }
.mmc-shelf-strip.more-l.more-r {
  mask-image: linear-gradient(90deg, transparent, #000 40px, #000 calc(100% - 40px), transparent);
}
.mmc-shelf:hover { color: var(--mmc-text); background: var(--mmc-surface-3); }
.mmc-shelf[aria-selected="true"],
.mmc-shelf[aria-pressed="true"] { color: var(--mmc-bg); background: var(--mmc-accent); border-color: var(--mmc-accent); }
.mmc-shelf svg { width: 13px; height: 13px; flex: none; }
.mmc-shelf-n { font-size: calc(10px * var(--mmc-type)); opacity: .7; }
/* A chip with cargo hovering over it: swell and light up. The one place the
   picker spends motion. */
.mmc-shelf.drop {
  transform: scale(1.08); color: var(--mmc-text);
  background: var(--mmc-surface-3); border-color: var(--mmc-accent);
}
/* While a cell is riding, the chips announce they are drop targets. */
.mmc-modal.dragging .mmc-shelf { border-style: dashed; }
.mmc-shelf-new { font-size: calc(15px * var(--mmc-type)); line-height: 1; }
/* Throwing an empty shelf away. Quiet until it is armed — it sits at the end of
   a row you click along, and a red chip beside the "+" would read as the danger
   being the row rather than the second press. */
.mmc-shelf-drop { color: var(--mmc-dim); }
.mmc-shelf-drop:hover { color: var(--mmc-warn); border-color: var(--mmc-warn); }
.mmc-shelf-drop.armed,
.mmc-shelf-drop.armed:hover {
  color: var(--mmc-strong); background: var(--mmc-bad-solid); border-color: transparent;
}
.mmc-shelf-input {
  height: calc(30px * var(--mmc-type)); width: calc(140px * var(--mmc-type)); border-radius: 15px; background: var(--mmc-surface);
  border: 1px solid var(--mmc-accent); color: var(--mmc-text); padding: 0 12px;
  font-size: calc(12px * var(--mmc-type)); font-family: inherit; outline: none;
}

/* The star. Same quiet-until-hover rule as the segment badge — an untouched
   grid stays untouched — but a set star stays lit. Steps left when the
   selection check needs the corner. */
.mmc-cell-star {
  position: absolute; top: 8px; right: 8px; width: 24px; height: 24px;
  display: none; align-items: center; justify-content: center;
  border: 0; border-radius: 50%; background: var(--mmc-scrim-2);
  color: var(--mmc-text); cursor: pointer; padding: 0;
}
.mmc-cell:hover .mmc-cell-star,
.mmc-cell:focus-visible .mmc-cell-star,
.mmc-cell-star.on { display: flex; }
.mmc-cell-star.on { color: var(--mmc-accent); }
.mmc-cell-star.on svg { fill: currentColor; }
.mmc-cell-star svg { width: 13px; height: 13px; }
.mmc-cell[aria-selected="true"] .mmc-cell-star { right: 36px; }
/* Download, the star's neighbour on the star's terms, one place further in. */
.mmc-cell-save {
  position: absolute; top: 8px; right: 36px; width: 24px; height: 24px;
  display: none; align-items: center; justify-content: center;
  border: 0; border-radius: 50%; background: var(--mmc-scrim-2);
  color: var(--mmc-text); cursor: pointer; padding: 0;
}
.mmc-cell:hover .mmc-cell-save,
.mmc-cell:focus-visible .mmc-cell-save { display: flex; }
.mmc-cell-save svg { width: 13px; height: 13px; }
.mmc-cell[aria-selected="true"] .mmc-cell-save { right: 64px; }
/* What made it: a render's third button, on the same terms. */
.mmc-cell-made {
  position: absolute; top: 8px; right: 64px; width: 24px; height: 24px;
  display: none; align-items: center; justify-content: center;
  border: 0; border-radius: 50%; background: var(--mmc-scrim-2);
  color: var(--mmc-text); cursor: pointer; padding: 0;
}
.mmc-cell:hover .mmc-cell-made,
.mmc-cell:focus-visible .mmc-cell-made { display: flex; }
.mmc-cell-made:hover { color: var(--mmc-accent); }
.mmc-cell-made svg { width: 13px; height: 13px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.mmc-cell[aria-selected="true"] .mmc-cell-made { right: 92px; }
/* Where a file lives — worth a caption only on the All shelf, where everything
   is mixed together. Sits above the name gradient. */
.mmc-cell-home {
  position: absolute; left: 6px; bottom: 22px; max-width: calc(100% - 12px);
  padding: 2px 8px; border-radius: 8px; background: var(--mmc-scrim-2);
  color: var(--mmc-text); font-size: calc(10px * var(--mmc-type)); pointer-events: none;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

/* One picker, three views: actions stay on the original cells in every mode. */
.mmc-picker-view-modes {
  display: flex; flex: none; align-items: center; gap: 2px; padding: 3px;
  border: 1px solid var(--mmc-line); border-radius: 18px; background: var(--mmc-surface);
}
.mmc-picker-view-opt {
  height: calc(28px * var(--mmc-type)); padding: 0 9px; border: 0; border-radius: 15px;
  background: none; color: var(--mmc-dim); font-family: inherit;
  font-size: calc(11px * var(--mmc-type)); white-space: nowrap; cursor: pointer;
}
.mmc-picker-view-opt:hover { color: var(--mmc-text); background: var(--mmc-surface-2); }
.mmc-picker-view-opt[aria-pressed="true"] { color: var(--mmc-strong); background: var(--mmc-surface-3); }
.mmc-picker-view-opt:focus-visible, .mmc-picker-folder:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
/* Navigation and actions keep their own rows around the two scrollable panes. */
.mmc-picker > :not(.mmc-picker-workspace) { flex: none; min-width: 0; }
.mmc-picker .mmc-modal-head { padding: 14px 20px 12px; gap: 10px; }
.mmc-picker-tabs { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: center;
  gap: 5px 18px; min-width: 0; }
.mmc-picker .mmc-picker-search { flex: 0 1 288px; width: 288px; min-width: 110px; max-width: 48%;
  height: calc(36px * var(--mmc-type)); }
.mmc-picker .mmc-picker-search:focus-visible { outline: 1px solid var(--mmc-accent); }
.mmc-picker .mmc-modal-head .mmc-close { display: grid; flex: none; place-items: center; margin: 0; }
.mmc-picker-breadcrumbs { display: flex; flex: none; align-items: center; gap: 4px; min-width: 0;
  margin: 10px 20px 0;
  min-height: calc(36px * var(--mmc-type)); padding: 0 9px; border-radius: 10px;
  border: 1px solid var(--mmc-line); background: var(--mmc-surface); color: var(--mmc-dim);
  overflow: auto hidden; white-space: nowrap; scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent; }
.mmc-picker-breadcrumbs > svg { flex: none; }
.mmc-picker-crumb { flex: none; display: inline-block; min-height: calc(27px * var(--mmc-type));
  max-width: min(340px, 65vw); overflow: hidden; text-overflow: ellipsis;
  padding: 4px 6px; box-sizing: border-box; border: 0; border-radius: 5px; background: none;
  font: inherit; font-size: calc(12px * var(--mmc-type)); color: var(--mmc-text); line-height: 1.45; }
button.mmc-picker-crumb { cursor: pointer; }
button.mmc-picker-crumb:hover { background: var(--mmc-surface-3); color: var(--mmc-strong); }
.mmc-picker-crumb[aria-current] { color: var(--mmc-strong); font-weight: 600; }
.mmc-picker-crumb-divider { transform: rotate(-90deg); opacity: 0.7; }
.mmc-picker-folder-nav { display: flex; flex: none; align-items: center; gap: 4px;
  padding-inline-end: 9px; border-inline-end: 1px solid var(--mmc-line-2); }
.mmc-picker-folder-step { display: grid; place-items: center; flex: none;
  width: calc(28px * var(--mmc-type)); height: calc(28px * var(--mmc-type)); padding: 0;
  border: 0; border-radius: 7px; color: var(--mmc-text); background: transparent; cursor: pointer; }
.mmc-picker-folder-step:hover:not(:disabled) { background: var(--mmc-surface-3); color: var(--mmc-strong); }
.mmc-picker-folder-step:disabled { opacity: 0.3; cursor: default; }
.mmc-picker-folder-step:focus-visible, .mmc-picker-crumb:focus-visible {
  outline: 1px solid var(--mmc-accent); outline-offset: -1px; }
.mmc-picker-arrow-back { transform: rotate(-90deg); }
.mmc-picker-arrow-forward { transform: rotate(90deg); }
.mmc-picker .mmc-modal-bar { flex-wrap: wrap; padding: 12px 20px; }
.mmc-picker .mmc-modal-bar .mmc-picker-sort-control { max-width: 190px; }
.mmc-picker .mmc-modal-bar .mmc-picker-sort { height: calc(36px * var(--mmc-type)); }
.mmc-picker-favorites-label {
  flex: 0 1 auto; min-width: 0; max-width: 45%; color: var(--mmc-dim);
  font-size: calc(12px * var(--mmc-type)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-picker .mmc-shelves > .mmc-shelf-strip { position: relative; overflow: clip; }
.mmc-shelves .off-strip { visibility: hidden; }
.mmc-picker-favorite-more {
  justify-content: center; min-width: calc(46px * var(--mmc-type)); padding-inline: 8px;
  color: var(--mmc-text); font-variant-numeric: tabular-nums;
}
.mmc-picker-favorite-more[hidden] { display: none; }
.mmc-pop.mmc-picker-favorite-menu {
  display: flex; flex-direction: column; gap: 8px; box-sizing: border-box;
  width: min(350px, calc(100vw - 16px)); min-width: 0;
  max-height: min(390px, calc(100dvh - 16px)); overflow: hidden;
  padding: 12px; font-size: calc(12px * var(--mmc-type));
}
.mmc-picker-favorite-menu > .mmc-search { flex: none; box-sizing: border-box; width: 100%; min-width: 0; }
.mmc-picker-favorite-list {
  display: grid; gap: 4px; min-height: 0; overflow: auto; overscroll-behavior: contain;
  scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-picker-favorite-list .mmc-shelf {
  width: 100%; max-width: none; height: auto; min-height: calc(30px * var(--mmc-type)); padding-block: 5px;
}
.mmc-picker-favorite-list .mmc-shelf-name { white-space: normal; overflow-wrap: anywhere; }
.mmc-shelf-strip > .mmc-picker-tree-empty { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-picker .mmc-modal-foot {
  position: static; margin: 8px 20px 12px; min-width: 0; max-width: none;
  flex-wrap: wrap; gap: 8px; box-sizing: border-box;
}
.mmc-picker .mmc-pager {
  position: static; align-self: flex-start; margin: 6px 20px 0;
  min-width: 0; max-width: calc(100% - 40px); overflow-x: auto;
  scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-picker .mmc-pager > * { flex: none; }
.mmc-picker-workspace {
  --mmc-picker-split-size: 16px;
  --mmc-picker-folder-default: clamp(280px, 22vw, 320px);
  --mmc-picker-folder-min: 264px;
  --mmc-picker-folder-max: 560px;
  --mmc-picker-files-min: 340px;
  flex: 1 1 0; min-width: 0; min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--mmc-picker-split-size)
    clamp(var(--mmc-picker-folder-min), var(--mmc-picker-folder-width, var(--mmc-picker-folder-default)),
      min(var(--mmc-picker-folder-max), calc(100% - var(--mmc-picker-files-min) - var(--mmc-picker-split-size))));
  border-top: 1px solid var(--mmc-line);
}
.mmc-picker-folder-split {
  position: relative; cursor: col-resize; touch-action: none; user-select: none;
  background: var(--mmc-surface-2);
}
.mmc-picker-folder-split::before,
.mmc-picker-folder-split::after {
  content: ""; position: absolute; left: 50%; transform: translateX(-50%);
  border-radius: 4px; background: var(--mmc-line-3);
  transition: background .16s ease, box-shadow .16s ease;
}
.mmc-picker-folder-split::before { inset-block: 10px; width: 1px; }
.mmc-picker-folder-split::after { top: calc(50% - 17px); width: 4px; height: 34px; }
.mmc-picker-folder-split:is(:hover, :focus-visible, .dragging)::before {
  background: var(--mmc-accent);
  box-shadow: 0 0 8px color-mix(in srgb, var(--mmc-accent) 48%, transparent);
}
.mmc-picker-folder-split:is(:hover, :focus-visible, .dragging)::after {
  background: var(--mmc-accent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--mmc-accent) 55%, transparent);
}
.mmc-picker-folder-split:focus-visible { outline: 1px solid var(--mmc-accent); outline-offset: -2px; }
@media (prefers-reduced-motion: reduce) {
  .mmc-picker-folder-split::before, .mmc-picker-folder-split::after { transition: none; }
}
.mmc-picker-main {
  display: flex; flex-direction: column; flex: 1 1 0;
  min-width: 0; min-height: 0; overflow: hidden;
}
.mmc-picker-main > .mmc-pager,
.mmc-picker-main > .mmc-modal-foot { flex: none; }
.mmc-picker .mmc-grid {
  min-width: 0; padding: 16px 20px;
  grid-template-columns: repeat(auto-fill, minmax(min(238px, 100%), 1fr)); gap: 16px;
  align-items: start;
}
.mmc-picker-sidebar {
  display: flex; flex-direction: column; min-width: 0; min-height: 0;
  background: var(--mmc-surface-2);
}
.mmc-picker-tree-head {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; flex: none; gap: 8px;
  min-width: 0; padding: 14px 14px 10px; color: var(--mmc-text);
  font-size: calc(12px * var(--mmc-type)); font-weight: 500;
}
.mmc-picker-tree-head > strong { flex: 1; }
.mmc-picker-tree-head .mmc-add-folder {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  min-height: calc(28px * var(--mmc-type)); padding: 3px 10px;
  border: 1px solid var(--mmc-accent); border-radius: 999px;
  background: transparent; color: var(--mmc-text); font: inherit; cursor: pointer;
}
.mmc-picker-tree-head .mmc-add-folder:hover { background: color-mix(in srgb, var(--mmc-accent) 12%, transparent); }
.mmc-picker-tree-head .mmc-add-folder:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-picker-tree-head .mmc-add-folder:disabled { opacity: .5; cursor: wait; }
.mmc-picker-folder-tools {
  display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 6px;
  min-width: 0; padding: 0 14px 8px;
}
.mmc-picker-folder-tools[hidden] { display: none; }
.mmc-picker-folder-tools .mmc-shelf-input { flex: 1 1 120px; min-width: 0; max-width: 100%; }
.mmc-picker-tree {
  --mmc-tree-step: 16px;
  flex: 1 1 0; min-height: 0; min-width: 0; overflow: auto; padding: 0 8px 12px;
  scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
}
.mmc-picker-tree::-webkit-scrollbar, .mmc-picker-sidebar::-webkit-scrollbar { display: block; width: 6px; height: 6px; }
.mmc-picker-tree::-webkit-scrollbar-thumb, .mmc-picker-sidebar::-webkit-scrollbar-thumb { background: var(--mmc-line-3); border-radius: 3px; }
.mmc-picker-tree-row {
  position: relative; display: flex; align-items: center; gap: 2px; min-width: 0;
  padding-left: calc(var(--mmc-tree-depth, 0) * var(--mmc-tree-step)); border-radius: 8px;
}
.mmc-picker-tree-branches { position: absolute; inset: 0; pointer-events: none; color: var(--mmc-line-3); }
.mmc-picker-tree-stem, .mmc-picker-tree-elbow {
  position: absolute; inset-block: 0;
  inset-inline-start: calc(var(--mmc-tree-lane) * var(--mmc-tree-step) + 9px);
  border-inline-start: 1px solid currentColor;
}
.mmc-picker-tree-elbow.last { inset-block-end: 50%; }
.mmc-picker-tree-elbow::after {
  content: ""; position: absolute; inset-inline-start: 0; inset-block-start: 50%;
  inline-size: max(5px, calc(var(--mmc-tree-step) - 5px)); border-block-start: 1px solid currentColor;
}
.mmc-picker-tree-elbow.last::after { inset-block-start: 100%; }
.mmc-picker-tree-row[data-on-path] > .mmc-picker-tree-link:not([aria-current]) { color: var(--mmc-text); }
.mmc-picker-tree-row[data-on-path] > .mmc-picker-tree-branches .mmc-picker-tree-elbow {
  color: color-mix(in srgb, var(--mmc-accent) 55%, var(--mmc-line-3)); }
.mmc-picker-tree-toggle, .mmc-picker-tree-link, .mmc-picker-tree-star {
  display: flex; align-items: center; gap: 7px; min-width: 0;
  height: calc(32px * var(--mmc-type)); padding: 0 7px; border: 0; border-radius: 7px;
  background: transparent; color: var(--mmc-dim); font-family: inherit;
  font-size: calc(12px * var(--mmc-type)); text-align: left; cursor: pointer;
}
.mmc-picker-tree-toggle { flex: none; width: 24px; justify-content: center; padding: 0; }
.mmc-picker-tree-toggle svg { width: 12px; height: 12px; transform: rotate(-90deg); }
.mmc-picker-tree-toggle[aria-expanded="true"] svg { transform: rotate(0); }
@media (prefers-reduced-motion: no-preference) {
  .mmc-picker-tree-toggle[data-tree-toggled=""][aria-expanded="true"] svg { animation: mmc-picker-expand .15s ease-out; }
  .mmc-picker-tree-toggle[data-tree-toggled=""][aria-expanded="false"] svg { animation: mmc-picker-collapse .15s ease-out; }
}
@keyframes mmc-picker-expand { from { transform: rotate(-90deg); } }
@keyframes mmc-picker-collapse { from { transform: rotate(0); } }
.mmc-picker-tree-toggle:disabled { visibility: hidden; }
.mmc-picker-tree-link { flex: 1 1 0; }
.mmc-picker-tree-star { flex: none; width: 28px; justify-content: center; padding: 0; }
.mmc-picker-tree-delete, .mmc-picker-cell-delete {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  width: calc(28px * var(--mmc-type)); height: calc(28px * var(--mmc-type));
  padding: 0; border: 1px solid transparent; border-radius: 8px; color: var(--mmc-dim);
  background: transparent; cursor: pointer;
}
.mmc-picker-cell-delete { background: var(--mmc-surface); }
.mmc-picker-reference-delete:hover:not(:disabled) {
  color: var(--mmc-warn); background: color-mix(in srgb, var(--mmc-warn) 12%, transparent);
  border-color: color-mix(in srgb, var(--mmc-warn) 38%, transparent);
}
.mmc-picker-reference-delete:focus-visible { outline: 2px solid var(--mmc-warn); outline-offset: -2px; }
.mmc-picker-reference-delete:disabled { opacity: .38; cursor: default; }
.mmc-picker-relink {
  flex: none; padding: 3px 7px; border: 1px solid var(--mmc-line); border-radius: 999px;
  font: inherit; font-size: calc(10px * var(--mmc-type)); color: var(--mmc-dim);
  background: var(--mmc-surface); cursor: pointer;
}
.mmc-picker-relink:hover, .mmc-picker-relink:focus-visible { color: var(--mmc-text); border-color: var(--mmc-accent); }
.mmc-picker-relink:disabled { cursor: wait; }
.mmc-picker-relink-result {
  flex: 0 1 auto; min-height: 0; max-height: 35%; overflow: auto; margin: 0 12px 8px;
  padding: 8px 10px; border: 1px solid var(--mmc-line); border-radius: 9px;
  background: var(--mmc-surface); color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type));
  line-height: 1.5; overflow-wrap: anywhere;
}
.mmc-picker-relink-head { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; color: var(--mmc-text); }
.mmc-picker-relink-result summary { cursor: pointer; }
.mmc-picker-relink-result details div { padding-inline-start: 12px; white-space: pre-line; }
.mmc-picker-tree-star svg { width: 13px; height: 13px; }
.mmc-picker-tree-star[aria-pressed="true"] { color: var(--mmc-accent); }
.mmc-picker-tree-star[aria-pressed="true"] svg { fill: currentColor; }
.mmc-picker-tree-link > svg { flex: none; width: 15px; height: 15px; }
.mmc-picker-tree-name { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-picker-tree-count { flex: none; color: var(--mmc-dim); font-size: calc(10px * var(--mmc-type)); }
.mmc-picker-tree-toggle:hover, .mmc-picker-tree-link:hover, .mmc-picker-tree-star:hover { color: var(--mmc-text); background: var(--mmc-surface-3); }
.mmc-picker-tree-row[aria-current="location"], .mmc-picker-tree-link[aria-current="location"] { color: var(--mmc-strong); background: var(--mmc-surface-3); font-weight: 500; }
.mmc-picker-tree-row[aria-current="location"] .mmc-picker-tree-link { color: var(--mmc-strong); font-weight: 500; }
.mmc-picker-tree-row.drop, .mmc-picker-tree-link.drop { box-shadow: inset 0 0 0 1px var(--mmc-accent); background: var(--mmc-surface-3); }
.mmc-picker-tree-toggle:focus-visible, .mmc-picker-tree-link:focus-visible, .mmc-picker-tree-star:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
.mmc-picker-tree-empty { padding: 12px 8px; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); overflow-wrap: anywhere; }
.mmc-picker-tree-refresh {
  appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: calc(28px * var(--mmc-type)); padding: 4px 10px;
  border: 1px solid var(--mmc-line); border-radius: 14px;
  background: var(--mmc-surface); color: var(--mmc-dim); font-family: inherit;
  font-size: calc(12px * var(--mmc-type)); line-height: 1.3; cursor: pointer;
}
.mmc-picker-tree-refresh { flex: none; width: calc(28px * var(--mmc-type)); padding: 4px; }
.mmc-picker-tree-refresh svg { flex: none; }
.mmc-picker-tree-refresh:hover { color: var(--mmc-text); border-color: var(--mmc-line-3); background: var(--mmc-surface-3); }
.mmc-picker-tree-refresh:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-picker-tree-refresh:disabled { opacity: .65; cursor: wait; }
.mmc-picker-tree-status {
  min-width: 0; padding: 4px 8px 6px; margin-left: calc(24px + var(--mmc-tree-depth, 0) * var(--mmc-tree-step));
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type));
}
.mmc-picker-tree-loading { display: inline-flex; align-items: center; gap: 7px; min-height: 28px; }
.mmc-picker-spinner {
  flex: none; width: 12px; height: 12px; box-sizing: border-box;
  border: 2px solid var(--mmc-line-3); border-top-color: var(--mmc-accent); border-radius: 50%;
  animation: mmc-picker-spin .8s linear infinite;
}
.mmc-picker-tree-refresh[aria-busy="true"] svg { animation: mmc-picker-spin .8s linear infinite; }
@keyframes mmc-picker-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .mmc-picker-spinner, .mmc-picker-tree-refresh[aria-busy="true"] svg { animation: none; }
}
.mmc-picker-folder {
  display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 10px;
  aspect-ratio: 4 / 3; min-width: 0; padding: 12px; border: 1px solid var(--mmc-line);
  border-radius: 12px; background: var(--mmc-surface-2); color: var(--mmc-text);
  font-family: inherit; font-size: calc(12px * var(--mmc-type)); cursor: pointer;
}
.mmc-picker-folder svg { flex: none; width: 32px; height: 32px; color: var(--mmc-accent); }
.mmc-picker-folder span { max-width: 100%; overflow-wrap: anywhere; }
.mmc-picker-folder:hover { background: var(--mmc-surface-3); border-color: var(--mmc-line-3); }
.mmc-picker-folder.mmc-folder-preview { gap: 8px; aspect-ratio: auto; padding: 12px; }
.mmc-folder-preview-art {
  position: relative; display: grid; place-items: center; flex: none;
  width: 100%; aspect-ratio: 1.7; isolation: isolate; overflow: hidden;
}
.mmc-folder-preview-frame {
  position: absolute; width: 69%; height: 82%; border-radius: 8px;
  border: 1px solid var(--mmc-line-3); overflow: hidden; background: var(--mmc-surface);
  box-shadow: 0 3px 10px #0005;
}
.mmc-folder-preview-frame-0 { z-index: 3; transform: translate(10%, 3%) rotate(3deg); }
.mmc-folder-preview-frame-1 { z-index: 2; transform: translate(-11%, -2%) rotate(-5deg); }
.mmc-folder-preview-frame-2 { z-index: 1; transform: translate(0, -7%) rotate(-1deg); }
.mmc-folder-preview-frame img { display: block; width: 100%; height: 100%; object-fit: cover; }
.mmc-folder-preview-video {
  position: absolute; right: 5px; bottom: 5px; display: grid; place-items: center;
  border-radius: 5px; padding: 3px; background: #0009;
}
.mmc-folder-preview-video svg { width: 12px; height: 12px; color: #fff; }
.mmc-folder-preview-badge {
  position: absolute; z-index: 4; right: 2px; bottom: 2px; display: grid; place-items: center;
  border-radius: 7px; padding: 5px; background: var(--mmc-surface-2); border: 1px solid var(--mmc-line-3);
}
.mmc-folder-preview-badge svg { width: 15px; height: 15px; }
.mmc-folder-preview-info { display: flex; flex-direction: column; align-items: center; gap: 5px; width: 100%; }
.mmc-folder-preview-info .mmc-picker-folder-name {
  font-weight: 600; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2;
  -webkit-box-orient: vertical; overflow: hidden;
}
.mmc-folder-preview-counts { font-size: calc(11px * var(--mmc-type)); color: var(--mmc-text); line-height: 1.45; }
.mmc-folder-preview-scope { font-size: calc(10px * var(--mmc-type)); color: var(--mmc-dim); line-height: 1.35; }
/* Media is a clear double-click target. Tools and reference fields live below it. */
.mmc-picker .mmc-cell {
  display: flex; flex-direction: column; height: auto; min-width: 0; padding: 0;
}
.mmc-picker-cell-art {
  position: relative; flex: none; min-width: 0; aspect-ratio: 4 / 3; overflow: hidden;
  background: inherit; border-bottom: 1px solid var(--mmc-line);
}
.mmc-picker .mmc-check { pointer-events: none; z-index: 1; }
.mmc-picker .mmc-cell-name {
  position: static; order: 1; flex: none; padding: 8px 8px 0; min-width: 0;
  background: none; font-size: calc(12px * var(--mmc-type)); line-height: 1.4;
}
.mmc-picker .mmc-cell-home {
  position: static; order: 2; flex: none; margin: 5px 8px 0; padding: 0;
  max-width: calc(100% - 16px); background: none; color: var(--mmc-dim);
}
.mmc-picker-cell-tools {
  display: flex; align-items: center; flex-wrap: wrap; gap: 5px;
  order: 4; min-width: 0; padding: 8px;
}
.mmc-picker-cell-tools .mmc-cell-trim,
.mmc-picker-cell-tools .mmc-cell-mod,
.mmc-picker-cell-tools .mmc-cell-sheet {
  position: static; display: inline-flex; align-items: center; flex: 0 1 auto;
  min-width: 0; max-width: 100%; min-height: calc(28px * var(--mmc-type));
  box-sizing: border-box; padding: 4px 7px;
}
.mmc-picker-cell-tools .mmc-cell-trim > span {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-picker-cell-tools .mmc-cell-trim > svg { flex: none; }
.mmc-picker .mmc-cell-star, .mmc-picker .mmc-cell-save {
  position: static; display: inline-flex; flex: none;
  width: calc(28px * var(--mmc-type)); height: calc(28px * var(--mmc-type));
  border-radius: 8px;
}
.mmc-picker .mmc-cell-reference {
  position: static; display: flex; visibility: hidden; order: 5; min-width: 0;
  margin: 0 8px 8px; max-width: none; background: var(--mmc-surface-2);
}
.mmc-picker .mmc-cell[aria-selected="true"] .mmc-cell-reference { visibility: visible; }
.mmc-picker .mmc-cell-reference .mmc-reference-field {
  flex: 1 1 0; width: 0; min-width: 0; max-width: none;
}
.mmc-picker .mmc-cell-reference .mmc-reference-field[name="ref_size"] { flex: 0 1 70px; }
.mmc-picker-view-small .mmc-grid { grid-template-columns: repeat(auto-fill, minmax(min(calc(150px * var(--mmc-type)), 100%), 1fr)); gap: 10px; }
.mmc-picker-view-small .mmc-picker-cell-tools { flex-wrap: nowrap; gap: 3px; padding: 5px; }
.mmc-picker-view-small .mmc-picker-cell-tools .mmc-cell-trim { padding-inline: 4px; }
.mmc-picker-view-small .mmc-picker-cell-tools:has(.mmc-cell-trim ~ .mmc-cell-trim) .mmc-cell-trim > span { display:none; }
.mmc-picker-view-small .mmc-picker-cell-tools:has(.mmc-cell-trim ~ .mmc-cell-trim) > button {
  justify-content:center; flex:1 1 0; min-width:0; max-width:calc(28px * var(--mmc-type)); padding-inline:0; box-sizing:border-box;
}
.mmc-picker-view-small .mmc-picker-cell-tools .mmc-cell-sheet { position:absolute; inset:5px auto auto 5px; z-index:1; pointer-events:none; }
.mmc-picker-view-small .mmc-picker-cell-tools .mmc-cell-mod { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mmc-picker-view-small .mmc-cell-reference { margin: 0 6px 6px; flex-wrap: wrap; }
.mmc-picker-view-small .mmc-cell-reference .mmc-reference-field { flex-basis: 64px; }
.mmc-picker-view-small .mmc-cell-reference .mmc-reference-field[name="ref_size"] { flex: 1 1 54px; }
.mmc-picker-view-details .mmc-grid { grid-template-columns: minmax(0, 1fr); gap: 8px; }
.mmc-picker-view-details .mmc-picker-folder {
  aspect-ratio: auto; min-height: calc(48px * var(--mmc-type)); flex-direction: row;
  justify-content: flex-start; padding: 8px 14px;
}
.mmc-picker-view-details .mmc-picker-folder svg { width: 24px; height: 24px; }
.mmc-picker-view-details .mmc-folder-preview-art { width: 100px; height: 64px; }
.mmc-picker-view-details .mmc-folder-preview-info { align-items: flex-start; flex: 1; min-width: 0; }
.mmc-picker-view-details .mmc-folder-preview-video svg { width: 12px; height: 12px; }
.mmc-picker.mmc-picker-view-details .mmc-cell {
  min-height: calc(108px * var(--mmc-type)); padding: 12px 12px 12px 152px;
  flex-direction: row; align-items: center; flex-wrap: wrap; gap: 6px;
}
.mmc-picker-view-details .mmc-picker-cell-art {
  position: absolute; inset: 12px auto auto 40px; width: 96px; height: 72px;
  border: 0; border-radius: 7px;
}
.mmc-picker-view-details .mmc-cell-fallback { padding: 4px; }
.mmc-picker-view-details .mmc-cell-fallback > span { display: none; }
.mmc-picker-view-details .mmc-check { display: none; }
.mmc-picker-check {
  position: absolute; left: 12px; top: 30px; width: 17px; height: 17px;
  margin: 0; accent-color: var(--mmc-blue); cursor: pointer;
}
.mmc-picker-view-details .mmc-cell-name {
  position: static; flex: 1 1 100%; padding: 0; min-width: 0; background: none;
  font-size: calc(12px * var(--mmc-type)); font-weight: 500; order: 0;
}
.mmc-picker-detail-meta {
  display: grid; grid-template-columns: repeat(3, auto minmax(0, 1fr)); gap: 3px 8px;
  flex: 1 1 100%; min-width: 0; margin: 0; order: 1;
  font-size: calc(10.5px * var(--mmc-type)); line-height: 1.45;
}
.mmc-picker-detail-label { color: var(--mmc-dim); }
.mmc-picker-detail-value { margin: 0; min-width: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.mmc-picker-view-details .mmc-picker-cell-tools { flex: 1 1 100%; padding: 2px 0; order: 2; }
.mmc-picker-view-details .mmc-cell-reference {
  order: 3; flex: 1 1 100%; margin: 0; max-width: 100%; background: var(--mmc-surface-2);
}
.mmc-picker-view-details .mmc-cell-reference .mmc-reference-field { flex: 0 1 132px; width: auto; padding: 0 7px; }
.mmc-picker-view-details .mmc-cell-home { display: none; }
@media (max-width: 1000px) {
  .mmc-picker-workspace { --mmc-picker-folder-default: 264px; }
}
@media (max-width: 760px) {
  .mmc-picker-tabs { gap: 2px 9px; }
  .mmc-picker .mmc-modal-head .mmc-tab { flex: none; white-space: nowrap; }
  .mmc-picker .mmc-modal-bar { flex-wrap: wrap; }
  .mmc-picker .mmc-shelves { flex-basis: 100%; }
  .mmc-picker .mmc-modal-bar .mmc-picker-sort-control { flex: 1 1 140px; }
  .mmc-picker-view-modes { max-width: 100%; flex-wrap: wrap; }
  .mmc-picker-detail-meta { grid-template-columns: auto minmax(0, 1fr); }
  .mmc-picker-workspace { --mmc-picker-files-min: 320px; }
  .mmc-picker .mmc-grid { padding: 12px; gap: 12px; }
  .mmc-picker-tree-head { padding: 10px; }
  .mmc-picker-tree { --mmc-tree-step: 12px; }
}
@media (max-width: 640px) {
  .mmc-picker .mmc-modal-head {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; padding: 8px 12px; gap: 5px 8px;
  }
  .mmc-picker-tabs {
    grid-column: 1 / -1; grid-row: 2; flex-wrap: nowrap; overflow-x: auto;
    scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
  }
  .mmc-picker .mmc-modal-head .mmc-close { grid-column: 2; grid-row: 1; }
  .mmc-picker .mmc-modal-bar {
    flex: none; max-height: 20vh; box-sizing: border-box; overflow-y: auto;
    scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
  }
  .mmc-picker .mmc-picker-search {
    grid-column: 1; grid-row: 1; box-sizing: border-box; width: 100%; max-width: none;
    min-width: 0; height: calc(30px * var(--mmc-type)); font-size: calc(12px * var(--mmc-type));
  }
  .mmc-picker .mmc-modal-foot {
    margin: 8px 12px 12px; padding: 10px;
  }
  .mmc-picker .mmc-modal-foot .mmc-slots { flex: 1 1 100%; }
  .mmc-picker .mmc-pager { margin: 6px 12px 0; max-width: calc(100% - 24px); }
  .mmc-picker-workspace { display: flex; flex-direction: column-reverse; }
  .mmc-picker-folder-split { display: none; }
  .mmc-picker-sidebar {
    flex: 0 1 auto; max-height: min(24vh, 160px); border-left: 0; border-bottom: 1px solid var(--mmc-line);
    overflow: hidden;
  }
  .mmc-picker-tree-head { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 6px; padding: 6px 12px; }
  .mmc-picker-tree-head > strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mmc-picker-tree-head .mmc-add-folder { padding-inline: 8px; white-space: nowrap; }
  .mmc-picker-tree { flex: 1 1 auto; padding-bottom: 6px; }
  .mmc-picker .mmc-grid { flex: 1 1 0; }
  .mmc-picker.mmc-picker-view-details .mmc-cell { padding: 96px 10px 12px; gap: 8px; }
  .mmc-picker-view-details .mmc-cell-reference { flex-wrap: wrap; }
  .mmc-picker-view-details .mmc-cell-reference .mmc-reference-field { flex: 1 1 70px; }
  .mmc-picker-detail-meta { grid-template-columns: minmax(0, 40%) minmax(0, 1fr); }
  .mmc-picker-detail-label { overflow-wrap: anywhere; }
}
@media (max-width: 480px) {
  .mmc-overlay:has(> .mmc-picker) { padding: 6px; }
  .mmc-picker .mmc-modal-head { padding: 12px; }
  .mmc-picker .mmc-modal-bar {
    flex: none; max-height: 22vh; overflow-y: auto; padding: 12px;
    scrollbar-width: thin; scrollbar-color: var(--mmc-line-3) transparent;
  }
  .mmc-picker-view-modes { flex: 1 1 100%; flex-wrap: nowrap; overflow-x: auto; }
  .mmc-picker-view-opt { flex: none; }
  .mmc-picker-breadcrumbs { margin-inline: 12px; }
}

/* --- organize mode --------------------------------------------------------- */
/* The bar toggle. Outlined next to the solid Upload button — a mode you enter,
   not an action you fire — and lit like a selected shelf while it is on. */
.mmc-organize {
  display: flex; align-items: center; gap: 7px; height: calc(40px * var(--mmc-type)); padding: 0 16px;
  border-radius: 20px; background: none; border: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-size: calc(14px * var(--mmc-type)); font-family: inherit; cursor: pointer;
  white-space: nowrap; flex: none;
}
.mmc-organize:hover { color: var(--mmc-text); background: var(--mmc-surface-2); }
.mmc-organize[aria-pressed="true"] {
  color: var(--mmc-bg); background: var(--mmc-accent); border-color: var(--mmc-accent);
}
.mmc-organize svg { width: 14px; height: 14px; flex: none; }
.mmc-external-folder { position: relative; flex: none; }
.mmc-external-folder .mmc-shelf { padding-right: 30px; }
.mmc-external-forget {
  position: absolute; right: 5px; top: 50%; transform: translateY(-50%);
  width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%;
  background: transparent; color: var(--mmc-dim); cursor: pointer;
  font-size: calc(15px * var(--mmc-type)); font-family: inherit;
}
.mmc-external-forget:hover { color: var(--mmc-warn); background: var(--mmc-surface-3); }
.mmc-picker-tree-row > .mmc-external-forget { position: static; flex: none; transform: none; }
.mmc-external-folder:has(.mmc-shelf[aria-selected="true"]) .mmc-external-forget { color: var(--mmc-bg); }
@media (max-width: 760px) {
  .mmc-modal-bar { flex-wrap: wrap; gap: 8px; }
  .mmc-modal-bar .mmc-search { flex-basis: 100%; min-width: 0; }
  .mmc-organize, .mmc-upload { height: 34px; padding: 0 12px; font-size: calc(12px * var(--mmc-type)); }
}
/* Delete reads as danger from the start, and arming it turns it solid: the
   second press is the one that removes files. */
.mmc-del {
  background: none; border: 0; color: var(--mmc-warn); font-size: calc(14px * var(--mmc-type));
  font-family: inherit; cursor: pointer; white-space: nowrap;
}
.mmc-del:hover { color: var(--mmc-warn); }
.mmc-del:disabled { color: var(--mmc-off); cursor: not-allowed; }
.mmc-del.armed {
  height: 36px; padding: 0 14px; border-radius: 10px;
  background: var(--mmc-bad-solid); color: var(--mmc-strong);
}
.mmc-del.armed:hover { color: var(--mmc-strong); background: var(--mmc-bad-solid-hover); }
.mmc-overlay.mmc-picker-delete-overlay { padding: 12px; box-sizing: border-box; }
.mmc-picker-delete-dialog { width: min(440px,100%); height: auto; box-sizing: border-box; padding: 18px;
  gap: 9px; border-radius: 16px; color: var(--mmc-text); }
.mmc-picker-delete-dialog strong { font-size: calc(15px * var(--mmc-type)); color: var(--mmc-strong); }
.mmc-picker-delete-dialog p { margin: 0; color: var(--mmc-dim); overflow-wrap: anywhere;
  font-size: calc(12px * var(--mmc-type)); line-height: 1.5; }
.mmc-picker-delete-dialog .mmc-picker-delete-name { color: var(--mmc-strong); font-weight: 600; }
.mmc-picker-delete-dialog .mmc-picker-delete-error { color: var(--mmc-warn); }
.mmc-picker-delete-error:empty { display: none; }
.mmc-picker-delete-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 3px; }
.mmc-picker-delete-actions button { min-height: 34px; }
.mmc-picker-delete-actions button:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-remove-dialog .mmc-remove-option {
  display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 12px;
  border: 1px solid var(--mmc-line); border-radius: 10px; background: var(--mmc-bg);
  color: var(--mmc-text); text-align: start; cursor: pointer;
}
.mmc-remove-dialog .mmc-remove-option span { display: grid; gap: 3px; min-width: 0; }
.mmc-remove-dialog .mmc-remove-option strong { font-size: calc(13px * var(--mmc-type)); }
.mmc-remove-dialog .mmc-remove-option small { color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-remove-option[data-mode="local"] svg { color: var(--mmc-bad); }
.mmc-remove-dialog .mmc-remove-option:hover:not(:disabled), .mmc-remove-dialog .mmc-remove-option:focus-visible { border-color: var(--mmc-accent); }
.mmc-remove-dialog .mmc-remove-option:disabled { opacity: .55; cursor: default; }
.mmc-remove-dialog .mmc-picker-delete-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-remove-targets { display:flex; align-items:center; gap:5px; min-width:0; }
.mmc-remove-targets p { flex:1; min-width:0; }
.mmc-remove-targets button { flex:none; padding:0 8px; }
.mmc-picker-delete-actions .mmc-del:disabled { opacity: .65; cursor: wait; }
/* The Move to… popover, pinned above the footer it opened from. */
.mmc-move-menu {
  position: absolute; right: 44px; bottom: 100px; z-index: 5;
  display: flex; flex-direction: column; gap: 2px;
  min-width: 210px; max-height: 320px; overflow-y: auto; padding: 8px;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 12px;
  box-shadow: 0 12px 32px var(--mmc-shadow-soft);
}
.mmc-move-opt {
  display: flex; align-items: center; gap: 8px; padding: 8px 10px;
  border-radius: 8px; background: none; border: 0; color: var(--mmc-text);
  font-size: calc(13px * var(--mmc-type)); font-family: inherit; cursor: pointer; text-align: left;
}
.mmc-move-opt:hover { background: var(--mmc-surface-3); }
.mmc-move-opt svg { width: 13px; height: 13px; flex: none; }
.mmc-move-menu .mmc-shelf-input { margin-top: 6px; width: auto; }


/* --- the sheet editor ------------------------------------------------------
   Its own modal over the picker: the composite exactly as the model will see
   it, the panels in layout order, and the button that takes it — see
   picker.openSheet. */
.mmc-overlay.mmc-plate-overlay {
  padding: clamp(8px, 1.4vw, 18px); box-sizing: border-box;
  align-items: safe center; overflow-y: auto;
}
.mmc-plate-edit {
  width: min(1520px, 100%); height: min(1100px, 100%);
  min-width: 0; min-height: 0; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 10px;
  padding: 18px 22px; border-radius: 16px;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line-3);
  box-shadow: 0 18px 50px var(--mmc-shadow);
}
.mmc-plate-edit > :not(.mmc-plate-stage-wrap) { flex: none; min-width: 0; }
.mmc-plate-title {
  font-size: calc(15px * var(--mmc-type)); font-weight: 600;
  color: var(--mmc-strong); overflow-wrap: anywhere;
}
.mmc-plate-foot {
  display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px;
}
.mmc-plate-format, .mmc-plate-format-group {
  display: flex; align-items: center; flex-wrap: wrap; min-width: 0;
}
.mmc-plate-format {
  gap: 6px 16px; padding-bottom: 10px; border-bottom: 1px solid var(--mmc-line);
  --mmc-plate-control-accent: var(--mmc-accent);
}
.mmc-plate-format-group { gap: 5px; }
.mmc-plate-format-label {
  margin-inline-end: 3px; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type));
}
.mmc-plate-edit .mmc-pill, .mmc-crop .mmc-pill.mmc-plate-tool {
  display: inline-flex; justify-content: center; box-sizing: border-box;
  min-height: calc(30px * var(--mmc-type)); height: auto; max-width: 100%;
  padding: 5px 11px; border-radius: 999px; gap: 6px;
  font-size: calc(12px * var(--mmc-type)); line-height: 1.2;
  white-space: normal; overflow-wrap: anywhere;
}
.mmc-plate-edit .mmc-pill:is([aria-pressed="true"], .on),
.mmc-crop .mmc-pill.mmc-plate-tool:is([aria-pressed="true"], .on) {
  --mmc-plate-selected: var(--mmc-plate-control-accent, var(--mmc-blue));
  border-color: color-mix(in srgb, var(--mmc-plate-selected) 60%, var(--mmc-line));
  background: color-mix(in srgb, var(--mmc-plate-selected) 16%, var(--mmc-surface-2));
  color: var(--mmc-strong);
}
.mmc-plate-edit button:focus-visible, .mmc-crop .mmc-plate-tool:focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
.mmc-plate-edit .mmc-pill svg, .mmc-crop .mmc-plate-tool svg { flex: none; width: 14px; height: 14px; }
.mmc-crop-turns { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
/* The viewport budgets the stage only after the controls and strip are laid
   out. The same aspect and fractional panel placement drive the actual sheet. */
.mmc-plate-stage-wrap {
  flex: 1 1 0; min-width: 0; min-height: 0; container-type: size;
  display: flex; align-items: center; justify-content: center;
}
.mmc-plate-stage {
  position: relative; flex: none;
  width: min(100%, calc(100cqh * var(--mmc-plate-ratio, 1.77778)));
  box-sizing: border-box; overflow: hidden;
  border: 1px solid var(--mmc-line-3); border-radius: 8px;
  touch-action: none;
}
@media (max-width: 700px), (max-height: 700px) {
  .mmc-plate-edit { gap: 7px; padding: 12px; }
  .mmc-plate-format { gap: 6px 10px; padding-bottom: 7px; }
  .mmc-plate-edit .mmc-pill { padding-inline: 8px; }
}
@media (max-height: 460px) {
  .mmc-plate-edit { min-height: 420px; }
}
@media (max-width: 480px) and (max-height: 560px) {
  .mmc-plate-edit { min-height: 530px; }
}
.mmc-plate-stage.clicking .mmc-st-panel { cursor: crosshair; }
.mmc-st-panel {
  position: absolute; cursor: grab; user-select: none;
}
.mmc-st-panel:active { cursor: grabbing; }
.mmc-st-panel.picked { outline: 1px solid var(--mmc-blue); outline-offset: -1px; }
.mmc-st-img {
  width: 100%; height: 100%; object-fit: contain; display: block;
  pointer-events: none;
}
.mmc-st-no {
  position: absolute; top: 2px; left: 3px; padding: 0 4px; border-radius: 5px;
  background: var(--mmc-scrim-3); color: var(--mmc-strong);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: calc(9.5px * var(--mmc-type)); line-height: 1.5;
  pointer-events: none;
}
/* The resize grip, on the panel's bottom-right corner. Visible on the picked
   panel only: nine of them at once is a stage of thumbtacks. */
.mmc-st-grip {
  position: absolute; right: -5px; bottom: -5px; width: 12px; height: 12px;
  border-radius: 3px; cursor: nwse-resize; display: none;
  background: var(--mmc-blue); border: 1px solid var(--mmc-strong);
}
.mmc-st-panel.picked .mmc-st-grip { display: block; }
/* A SAM click: where it landed on the picture, and which way it counts.
   Centred on the spot; blue keeps, red leaves out. */
.mmc-st-dot {
  position: absolute; width: 11px; height: 11px; padding: 0;
  transform: translate(-50%, -50%); border-radius: 50%; cursor: pointer;
  background: var(--mmc-blue); border: 1.5px solid var(--mmc-strong);
}
.mmc-st-dot.out { background: var(--mmc-bad-solid); }
/* The editor's own tools: click-to-pick, forget clicks, auto-arrange. */
.mmc-plate-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mmc-tool.on { border-color: var(--mmc-blue); color: var(--mmc-strong); }
.mmc-plate-say {
  padding: 0 14px; text-align: center; color: var(--mmc-text); overflow-wrap: anywhere;
  font-size: calc(11.5px * var(--mmc-type)); line-height: 1.45;
  text-shadow: 0 1px 3px rgba(0, 0, 0, .8);
}
.mmc-plate-say.bad { color: var(--mmc-bad); }
/* Laying out: a rule that sweeps the bottom edge of the frame. A picture being
   composited is not an indeterminate wait for something elsewhere, it is this
   frame filling in — so the sign of it belongs on the frame. */
.mmc-plate-scan {
  position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
  background: linear-gradient(90deg, transparent, var(--mmc-blue), transparent);
  animation: mmc-plate-sweep 1.1s ease-in-out infinite;
}
@keyframes mmc-plate-sweep {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
@media (prefers-reduced-motion: reduce) {
  .mmc-plate-scan { animation: none; opacity: .6; }
}
/* What the sheet is, in numbers: panels, the grid they landed in, the canvas it
   was built at. Tabular figures so the line does not shuffle sideways as the
   numbers change under it. */
.mmc-plate-caliper {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums; letter-spacing: .04em;
  font-size: calc(10.5px * var(--mmc-type)); color: var(--mmc-dim);
  overflow-wrap: anywhere; min-height: 1em;
}
.mmc-plate-strip {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding-bottom: 3px;
}
.mmc-pl-cell {
  position: relative; flex: none; width: 62px; height: 62px; border-radius: 8px;
  overflow: hidden; border: 1px solid var(--mmc-line-2); background: var(--mmc-surface-2);
}
@media (max-width: 700px), (max-height: 700px) {
  .mmc-pl-cell { width: 52px; height: 52px; }
}
.mmc-pl-cell.cut { border-color: var(--mmc-blue); }
.mmc-pl-cell.picked { outline: 1px solid var(--mmc-blue); outline-offset: 1px; }
.mmc-pl-thumb { width: 100%; height: 100%; object-fit: cover; display: block; }
/* Which cell of the sheet this is. The number is the citation — panel 3 in the
   caption is this one — so it is set in the same tabular face the caliper is. */
.mmc-pl-no {
  position: absolute; top: 2px; left: 3px; padding: 0 4px; border-radius: 5px;
  background: var(--mmc-scrim-3); color: var(--mmc-strong);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: calc(9.5px * var(--mmc-type)); line-height: 1.5;
}
.mmc-pl-cut {
  position: absolute; bottom: 3px; left: 3px; width: 20px; height: 20px;
  display: flex; align-items: center; justify-content: center; padding: 0;
  border: 0; border-radius: 6px; cursor: pointer;
  background: var(--mmc-scrim-3); color: var(--mmc-faint);
}
.mmc-pl-cut svg { width: 12px; height: 12px; }
.mmc-pl-cut:hover { color: var(--mmc-text); }
.mmc-pl-cut.on { background: var(--mmc-blue); color: var(--mmc-strong); }
.mmc-pl-x {
  position: absolute; top: 2px; right: 3px; width: 18px; height: 18px;
  display: flex; align-items: center; justify-content: center; padding: 0;
  border: 0; border-radius: 5px; cursor: pointer;
  background: var(--mmc-scrim-3); color: var(--mmc-faint);
  font-size: calc(10px * var(--mmc-type)); font-family: inherit;
}
.mmc-pl-x:hover { color: var(--mmc-strong); background: var(--mmc-bad-solid); }
/* A panel is dragged to rearrange, and the cursor says so. */
.mmc-pl-cell { cursor: grab; }
/* Paired: this grid cell is a panel of the connected sheet, and the number is
   where it sits — the numbering the sheet editor and the caption share. */
.mmc-cell-sheet {
  position: absolute; top: 8px; left: 8px; padding: 0 5px; border-radius: 5px;
  background: var(--mmc-blue); color: var(--mmc-strong);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: calc(9.5px * var(--mmc-type)); line-height: 1.6;
  pointer-events: none;
}

/* The paired badge owns the corner where both appear; the picture editor's
   badge moves down. */
.mmc-cell-sheet ~ .mmc-cell-crop { top: 34px; }
/* A cut cell is showing the cutout itself, contain-fitted — cover would crop
   the subject against a field whose whole point is showing all of it. The
   field's grey is set inline; only the family knows which one. */
.mmc-cell.cutout img { object-fit: contain; }

/* Keep | Drop: what the next click means, said out loud. One of the two is
   always on — this is a reading of the pointer, not a pair of actions — so it
   gets the segmented chrome the ghost style does not have. Worn by the
   picture editor (picture.js), which is where the clicks are made. */
.mmc-subject-pol { display: flex; flex-wrap: wrap; gap: 5px; }
.mmc-subject-pol .mmc-tool {
  padding: 3px 14px; border: 1px solid var(--mmc-line-3); border-radius: 0;
  font-size: calc(12.5px * var(--mmc-type));
}
.mmc-subject-pol .mmc-tool:first-child { border-radius: 7px 0 0 7px; }
.mmc-subject-pol .mmc-tool:last-child { border-radius: 0 7px 7px 0; margin-left: -1px; }
.mmc-subject-pol .mmc-tool.on {
  background: var(--mmc-blue); border-color: var(--mmc-blue);
  color: var(--mmc-strong);
}

/* What a panel's toolbar is acting on, named in the strip's own numbering. */
.mmc-plate-which {
  min-width: 58px; color: var(--mmc-dim);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: calc(10.5px * var(--mmc-type));
}
`;
