// Tool rail, attached assets, prompt + pills, @ mention menu.
// No backticks or ${} anywhere in the CSS: each chunk is one template literal.
export const css = `
/* --- tool rail ------------------------------------------------------------ */
/* Every icon comes from ICONS, and every path in there is drawn rather than
   filled. Set once, before any component rule, because forgetting it renders a
   stroke-only path as a solid black blob — which is what a missing per-component
   rule looks like, not a missing icon. Components still override the size and
   weight; equal specificity, so the later rule wins. */
.mmc-root svg, .mmc-overlay svg, .mmc-pop svg, .mmc-mention svg {
  fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round;
}

.mmc-aligned-guide-controls {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-inline-size: 0; max-inline-size: 100%;
}
.mmc-pill.mmc-aligned-guide-open, .mmc-pill.mmc-aligned-guide-active {
  display: inline-flex; gap: 5px; max-inline-size: 100%; min-inline-size: 0;
}
.mmc-pill.mmc-aligned-guide-active {
  color: var(--mmc-blue); border-color: color-mix(in srgb, var(--mmc-blue) 42%, var(--mmc-line));
}
:is(.mmc-aligned-guide-open, .mmc-aligned-guide-active) > svg { flex: none; }
:is(.mmc-aligned-guide-open, .mmc-aligned-guide-active) > span { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; }
.mmc-aligned-guide-selection > button.mmc-guide-remove {
  position: relative; flex: none; margin: 0; min-width: 24px; padding: 0 4px; justify-content: center;
}
.mmc-aligned-guide-selection > button.mmc-guide-remove[hidden] { display: none; }
.mmc-aligned-guide-selection > button.mmc-guide-remove.armed {
  background: var(--mmc-bad, #d44); color: #fff; border-color: var(--mmc-bad, #d44);
}
.mmc-guide-remove > span:last-child { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
.mmc-overlay.mmc-aligned-guide-overlay { padding: clamp(8px, 2.5vmin, 22px); overflow-y: auto; }
.mmc-modal.mmc-aligned-guide-dialog {
  width: min(520px, 100%); height: auto; flex: none; border-radius: 16px;
  margin: auto; font-size: calc(13px * var(--mmc-type));
}
.mmc-aligned-guide-dialog .mmc-modal-head { gap: 8px; padding: 13px 16px; }
.mmc-aligned-guide-dialog .mmc-modal-head svg { flex: none; color: var(--mmc-accent); }
.mmc-aligned-guide-copy { display: grid; gap: 9px; padding: 13px 16px; }
.mmc-aligned-guide-copy p { margin: 0; line-height: 1.45; overflow-wrap: anywhere; }
.mmc-aligned-guide-recommended { color: var(--mmc-accent); font-weight: 600; }
.mmc-aligned-guide-source {
  display: grid; grid-template-columns: repeat(2, minmax(0, max-content)); align-items: center; gap: 6px;
  padding: 8px 10px; background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 9px;
}
.mmc-aligned-guide-selection { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; }
.mmc-aligned-guide-file { flex: 1; min-inline-size: 0; overflow-wrap: anywhere; color: var(--mmc-dim); }
.mmc-aligned-guide-source button[aria-expanded="true"] { color: var(--mmc-accent); }
.mmc-aligned-guide-dialog .mmc-modal-foot {
  position: static; display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 6px;
  padding: 9px 16px; border: 0; border-top: 1px solid var(--mmc-line); border-radius: 0;
  background: transparent; box-shadow: none;
}
.mmc-aligned-guide-off { margin-inline-end: auto; }
.mmc-pill.mmc-aligned-guide-confirm:not(:disabled) {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-bg); font-weight: 600;
}
.mmc-pill.mmc-aligned-guide-confirm:hover:not(:disabled) {
  background: color-mix(in srgb, var(--mmc-accent) 86%, var(--mmc-strong));
}
@media (max-height: 570px) {
  .mmc-overlay.mmc-aligned-guide-overlay { padding: 6px; }
  .mmc-aligned-guide-overlay .mmc-modal-head { padding: 6px 12px; }
  .mmc-aligned-guide-overlay .mmc-aligned-guide-copy { gap: 4px; padding: 6px 12px; }
  .mmc-aligned-guide-overlay .mmc-aligned-guide-copy p { line-height: 1.35; }
  .mmc-aligned-guide-overlay .mmc-aligned-guide-source {
    grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; padding: 5px 7px;
  }
  .mmc-aligned-guide-overlay .mmc-aligned-guide-source > .mmc-pill {
    justify-content: center; white-space: normal; text-align: center;
  }
  .mmc-aligned-guide-overlay .mmc-aligned-guide-file {
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .mmc-aligned-guide-overlay .mmc-modal-foot { padding: 4px 12px; }
  .mmc-aligned-guide-overlay .mmc-modal-foot > .mmc-pill { padding-inline: 8px; }
  .mmc-aligned-guide-overlay :is(.mmc-aligned-guide-source, .mmc-modal-foot) > .mmc-pill {
    min-height: 32px; padding-block: 4px;
  }
}
@media (max-height: 400px) {
  .mmc-overlay.mmc-aligned-guide-overlay { padding-block: 2px; }
  .mmc-aligned-guide-overlay .mmc-aligned-guide-copy { padding-block: 4px; }
}

/* Two clusters: generation tools left, the machine's pair (Gallery, Settings)
   at the far edge. space-between does the split; on a node too narrow for both,
   the right cluster wraps under and keeps its edge. */
.mmc-rail { display: flex; gap: 10px 24px; flex-wrap: wrap; justify-content: space-between; }
.mmc-rail-group { display: flex; gap: 10px; flex-wrap: wrap; }
.mmc-rail-group:last-child { margin-left: auto; }
/* The strip's leading view door is separate from its piece-editing tools.
   Only that optional door creates this decorative, non-interactive hairline. */
.mmc-root .mmc-rail-group > .mmc-tool-view-divider {
  display: block; flex: 0 0 1px; width: 1px; height: var(--mmc-tool-tile);
  align-self: flex-start; pointer-events: none;
  background: linear-gradient(to bottom, transparent, var(--mmc-line-2) 20%, var(--mmc-line-2) 80%, transparent);
}
.mmc-fs .mmc-root .mmc-rail-group > .mmc-tool-view-divider { display: none; }
.mmc-tool {
  display: flex; flex-direction: column; align-items: center; gap: 6px;
  background: none; border: 0; padding: 0; cursor: pointer;
  color: var(--mmc-dim); font-size: 12px; font-family: inherit;
}
.mmc-tool-icon {
  width: var(--mmc-tool-tile); height: var(--mmc-tool-tile); border-radius: 14px;
  background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  display: flex; align-items: center; justify-content: center;
  transition: background .12s ease;
}
.mmc-tool:hover:not(:disabled) .mmc-tool-icon { background: var(--mmc-surface-3); }
.mmc-tool:hover:not(:disabled) { color: var(--mmc-text); }
.mmc-tool:disabled { cursor: not-allowed; color: var(--mmc-off); }
.mmc-tool:disabled .mmc-tool-icon { opacity: .45; }
.mmc-tool svg { width: 22px; height: 22px; stroke: currentColor; fill: none;
  stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }

/* Clear, the one tool in the rail that takes something away. Idle it is a
   sibling of the rest — a rail where one tile shouts would be a rail that reads
   as a warning — and it declares itself only under the pointer, in the same red
   the picker's Delete uses for files. Armed, the second press is the one that
   empties the piece, so the tile goes solid and the label asks. */
.mmc-tool.mmc-tool-danger:hover:not(:disabled) { color: var(--mmc-warn); }
.mmc-tool.mmc-tool-danger:hover:not(:disabled) .mmc-tool-icon {
  background: color-mix(in srgb, var(--mmc-warn) 14%, transparent); border-color: color-mix(in srgb, var(--mmc-warn) 45%, transparent);
}
.mmc-tool.mmc-tool-danger.armed { color: var(--mmc-warn); }
.mmc-tool.mmc-tool-danger.armed .mmc-tool-icon,
.mmc-tool.mmc-tool-danger.armed:hover:not(:disabled) .mmc-tool-icon {
  background: var(--mmc-bad-solid); border-color: var(--mmc-bad-solid); color: var(--mmc-strong);
}
.mmc-tool:focus-visible { outline: none; }
.mmc-tool:focus-visible .mmc-tool-icon { border-color: var(--mmc-accent); }

/* --- attached assets ------------------------------------------------------ */
.mmc-assets { display: flex; gap: 8px; flex-wrap: wrap; }
/* On a node face the chips are the other thing that used to grow the node: nine
   references wrap to three rows and push the pills off the bottom. Two rows,
   then it scrolls — the face is a preview, and everything in it is bounded. */
.mmc-root .mmc-assets { max-height: 84px; overflow-y: auto; }
/* ...but not in a window, where there is room and nothing to protect. */
.mmc-tl-modal .mmc-assets, .mmc-editor-sheet .mmc-assets {
  max-height: none; overflow: visible;
}
.mmc-asset {
  display: flex; align-items: center; gap: 8px; padding: 4px 8px 4px 4px;
  background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  border-radius: 10px; font-size: calc(12px * var(--mmc-type));
}
.mmc-project-reference-pending {
  display: inline-flex; align-items: center; flex: none;
  padding: 2px 6px; border: 1px solid color-mix(in srgb, var(--mmc-warn) 43%, transparent);
  border-radius: 999px; color: var(--mmc-warn); white-space: nowrap;
  font-size: calc(10px * var(--mmc-type)); font-weight: 600;
}
.mmc-project-reference-pending[hidden] { display: none !important; }
.mmc-asset-frame-row { flex-wrap: wrap; box-sizing: border-box; max-width: 100%; }
.mmc-asset .mmc-asset-frame {
  flex: none; min-height: 25px; height: 25px; gap: 0; padding: 0; white-space: nowrap;
}
.mmc-asset-frame .mmc-pill-seg {
  justify-content: center; padding-inline: 8px; font-size: calc(11px * var(--mmc-type));
}
.mmc-asset-frame .mmc-asset-frame-selected { color: var(--mmc-accent); }
.mmc-asset-frame .mmc-asset-frame-clear { padding-inline: 6px; }
.mmc-asset-thumb {
  width: 30px; height: 30px; border-radius: 7px; object-fit: cover;
  background: var(--mmc-surface-3); display: flex; align-items: center; justify-content: center;
  color: var(--mmc-dim); flex: none;
  /* The identity ring: paints the asset's hue onto the actual picture, which is
     what the same-hued chip in the prompt points back to. Transparent when the
     row carries no tag (LoRA chips share this class). */
  box-shadow: 0 0 0 2px var(--tag, transparent);
}
/* A thumbnail you can click is a thumbnail that swaps the file under the chip's
   handle. Said with the pointer and a lit ring rather than another button in a
   row that already has four — the picture is the affordance. */
.mmc-asset-swap { cursor: pointer; }
.mmc-asset-swap:hover, .mmc-asset-swap:focus-visible {
  filter: brightness(1.3);
  box-shadow: 0 0 0 2px var(--mmc-accent);
  outline: none;
}
.mmc-asset-handle { color: var(--tag, var(--mmc-accent)); font-weight: 500; }
.mmc-editor-bfs-guide {
  box-sizing: border-box; max-width: 100%; min-width: 0;
  border-color: color-mix(in srgb, var(--mmc-blue) 42%, var(--mmc-line));
}
.mmc-editor-bfs-guide :is(.mmc-asset-handle, .mmc-asset-role) { white-space: nowrap; }
.mmc-editor-bfs-filename { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-editor-bfs-thumb {
  position: relative; overflow: hidden; border: 0; padding: 0; cursor: pointer;
}
.mmc-editor-bfs-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.mmc-editor-bfs-thumb:focus-visible { outline: 2px solid var(--mmc-blue); outline-offset: 2px; }
/* A reference's handle is a door: it opens the card holding everything about
   that reference (see .mmc-refsheet). Drawn as the label it has always been —
   no chrome, the tag's own colour — with the pointer and an underline on hover
   as the only tell, because a row of chips that each grew a button would be the
   crowding this card was made to undo. */
.mmc-asset-door {
  background: none; border: 0; padding: 0; font: inherit; font-weight: 500;
  color: var(--tag, var(--mmc-accent)); cursor: pointer; line-height: inherit;
}
.mmc-asset-door:hover, .mmc-asset-door:focus-visible {
  text-decoration: underline; text-underline-offset: 3px; outline: none;
}
/* What somebody set on this reference, and only that — "style", "0:00–0:08",
   "sound off". Read, not pressed: the four buttons this replaces were four
   places to click on a chip whose name is now the one place. Dim, because the
   handle is what identifies the chip and this is a footnote to it. */
.mmc-asset-said { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
/* The scissors a chip wears when its one picture was cut out. The picker styles
   this class as a button pinned into the corner of a 62px cell; on a chip it is
   a mark in a row, so the position and the chrome come off and the colour is
   the whole of it. */
.mmc-asset .mmc-pl-cut {
  position: static; width: auto; height: auto; padding: 0;
  background: none; color: var(--mmc-blue); cursor: default;
}
/* The same scissors as a live control: on any single picture that could be
   cut, the badge is the press itself — off is faint, on is the blue the badge
   always wore, and the hand plus the hover is what says it does something. */
.mmc-asset .mmc-asset-scissors { border: 0; cursor: pointer; display: inline-flex; }
.mmc-asset .mmc-asset-scissors:not(.on) { color: var(--mmc-faint); }
.mmc-asset .mmc-asset-scissors:hover { color: var(--mmc-strong); }
/* How many pictures a plate holds. The one fact about a sheet that is worth
   reading off the card, set in the tabular face its panel numbers are in. */
.mmc-asset-panels {
  color: var(--mmc-faint);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums; letter-spacing: .03em;
  font-size: calc(10px * var(--mmc-type));
}
/* The LoRA chip's name, which is its mute switch. A button that has to keep
   reading as the label it replaced: no chrome, and the pointer plus the hover
   is what says it does something. */
.mmc-asset-name {
  background: none; border: 0; padding: 0; font: inherit; font-weight: 500;
  cursor: pointer; line-height: inherit;
}
.mmc-asset-name:hover, .mmc-asset-name:focus-visible { color: var(--mmc-text); outline: none; }
.mmc-asset-role { color: var(--mmc-dim); }
/* The one role that is a decision: on an edit family the first picture is the
   thing being changed by default and need not be, so the word is the switch.
   Drawn as the label it replaced until it is hovered — the same trade
   .mmc-asset-name makes. */
.mmc-asset-role-pick {
  background: none; border: 0; padding: 0 2px; font: inherit; cursor: pointer;
  line-height: inherit; border-radius: 5px;
}
.mmc-asset-role-pick.on { color: var(--mmc-accent); }
.mmc-asset-role-pick:hover, .mmc-asset-role-pick:focus-visible {
  background: var(--mmc-surface-3); color: var(--mmc-text); outline: none;
}
/* A reference the compile will refuse, drawn rather than dropped: the blob
   keeps every picture it was given, so the chip is where the cap is said. Read
   as struck out, because the file is still attached and still recoverable by
   moving the cap rather than by finding the picture again. */
.mmc-asset-refused {
  border-color: color-mix(in srgb, var(--mmc-bad) 55%, transparent);
  color: var(--mmc-off);
}
.mmc-asset-refused .mmc-asset-handle, .mmc-asset-refused .mmc-asset-role {
  text-decoration: line-through;
}
/* ...and the softer one: attached, read, and a shape the adapter was not
   trained to hold against this canvas. A worse render, not a refused one, so it
   is the warning colour and nothing is struck. */
.mmc-asset-offshape { border-color: color-mix(in srgb, var(--mmc-warn) 55%, transparent); }
.mmc-asset-offshape .mmc-asset-role { color: var(--mmc-warn); }
.mmc-asset-x {
  background: none; border: 0; color: var(--mmc-off); cursor: pointer;
  font-size: calc(15px * var(--mmc-type)); line-height: 1; padding: 2px 3px; font-family: inherit;
}
.mmc-asset-x:hover { color: var(--mmc-text); }
/* The pin on an open chip: the version pin's weight, shown on hover so a row
   of four controls does not become five at rest. Lit when it is the unpin. */
.mmc-asset-pin { display: inline-flex; align-items: center; opacity: 0; }
.mmc-asset:hover .mmc-asset-pin, .mmc-asset-pin:focus-visible, .mmc-asset-pin.on { opacity: 1; }
.mmc-asset-pin.on { color: var(--mmc-accent); }
.mmc-asset-pin.on svg { fill: currentColor; }

/* --- pinned: the tack ----------------------------------------------------- */
/* A pinned LoRA is the chip's tile alone — 30px, in the accent, wearing the
   pin and three letters of the file — with the whole chip folded under it.
   Hover or focus unfolds the chip over the row rather than into it, so the
   row never reflows for a look. The tack is the height of a chip so the row's
   baseline holds either way. */
.mmc-tack { position: relative; display: flex; align-items: center; height: calc(40px * var(--mmc-type)); flex: none; }
.mmc-tack-stub {
  width: 30px; height: 30px; border-radius: 7px; border: 0; padding: 0; cursor: pointer;
  background: var(--mmc-accent); color: #2a1c05;
  display: flex; align-items: center; justify-content: center; position: relative; flex: none;
}
.mmc-tack-stub svg { fill: currentColor; }
.mmc-tack-stub:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-tack-mono {
  position: absolute; right: -4px; bottom: -4px; padding: 2px 3px; border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9px; line-height: 1; letter-spacing: .02em;
  background: var(--mmc-surface); color: var(--mmc-accent); border: 1px solid var(--mmc-accent);
}
.mmc-tack.off .mmc-tack-stub { background: var(--mmc-surface-3); color: var(--mmc-off); }
.mmc-tack.off .mmc-tack-mono { color: var(--mmc-off); border-color: var(--mmc-off); text-decoration: line-through; }
.mmc-tack.idle .mmc-tack-stub { box-shadow: 0 0 0 2px color-mix(in srgb, var(--mmc-warn) 55%, transparent); }
.mmc-tack-open {
  display: none; position: absolute; left: 0; top: 0; z-index: 3; white-space: nowrap;
  border-color: var(--mmc-accent); box-shadow: 0 6px 20px rgba(0, 0, 0, .4);
}
.mmc-tack:hover .mmc-tack-open, .mmc-tack:focus-within .mmc-tack-open { display: flex; }
.mmc-tack-thumb { background: var(--mmc-accent); color: #2a1c05; }
.mmc-tack-open .mmc-asset-pin { opacity: 1; }
/* Somebody's picture rather than a file you attached: the cast put it here, and
   on a strip of more than one card the piece's shelf is where it has to live.
   The cast card's own device, borrowed — a rule down the left edge in the
   identity hue — because that is already what "this belongs to a member" looks
   like everywhere else in the pack, and it is the difference between a shelf
   that reads as duplicated faces and one that reads as the cast's files. */
.mmc-asset-cast {
  border-left: 3px solid var(--owner, var(--tag, var(--mmc-accent))); padding-left: 9px;
}
/* Whose file it is, said: "Veranul's RefMod", in Veranul's hue, so the chip
   joins to their name in the sentence and not to a second picture of them.
   A button where there is somebody to open, plain text where a mod is simply
   what the file is. Set like the footnote beside it — this is a fact about the
   file, the handle is still what identifies the chip. */
.mmc-asset-owner {
  background: none; border: 0; padding: 0; font: inherit; line-height: inherit;
  font-size: calc(11px * var(--mmc-type)); color: var(--mmc-dim);
}
button.mmc-asset-owner { cursor: pointer; color: var(--tag); }
button.mmc-asset-owner:hover, button.mmc-asset-owner:focus-visible {
  text-decoration: underline; text-underline-offset: 3px; outline: none;
}
.mmc-asset.off .mmc-asset-owner { color: var(--mmc-dim); }

/* A LoRA set to the checkpoint this graph does not route to. Still listed —
   removing it on a mode change would throw the setting away — but visibly
   out of the run. */
.mmc-asset.idle { opacity: .5; }
.mmc-asset.idle .mmc-asset-handle { color: var(--mmc-dim); }
/* Muted: switched off by hand, and kept. Struck through rather than merely
   dimmed, because idle already spends dimming on "not on this checkpoint"
   and the two have to be tellable apart on a chip that can be both. */
.mmc-asset.off { opacity: .6; }
.mmc-asset.off .mmc-asset-name { color: var(--mmc-dim); text-decoration: line-through; }
/* Muted the other way round: a LoRA spells this on its name, and a reference's
   name is already the door onto its card — so the switch is a glyph beside the
   ✕, and the strike-through above has no name to land on. The chip is dimmed
   instead, and the glyph stays lit while it is the reason. */
.mmc-asset-mute { display: flex; align-items: center; padding: 2px; }
.mmc-asset-mute:hover { color: var(--mmc-text); }
.mmc-asset-mute.on { color: var(--mmc-accent); }
.mmc-asset.off .mmc-asset-handle { color: var(--mmc-dim); }
.mmc-asset.off .mmc-asset-thumb { filter: grayscale(1); }
/* Passed over: named only inside an alternative the seed on the node does not
   take (see state.passedOver). Dimmed the way a muted chip is, because for
   this render that is what it is, and with no glyph lit, because nobody
   pressed anything — roll the seed and it comes back. */
.mmc-asset.passed { opacity: .6; }
.mmc-asset.passed .mmc-asset-handle { color: var(--mmc-dim); }
.mmc-asset.passed .mmc-asset-thumb { filter: grayscale(1); }
/* Asleep: the owner gave this file words to wake on and the sentence says none
   of them (see state.asleepHere). Dimmed like passed-over, for the same reason
   — nothing was pressed, and writing the word brings it back. */
.mmc-asset.asleep { opacity: .6; }
.mmc-asset.asleep .mmc-asset-handle { color: var(--mmc-dim); }
.mmc-asset.asleep .mmc-asset-thumb { filter: grayscale(1); }

/* A reference the piece holds, drawn on a card that cites it (see
   renderAssets in editor.js). Every other chip in this row can be muted and removed from
   here; this one cannot, because both would reach every other card. The dashed
   edge is the whole tell — a chip you can read but not press — and the footnote
   beside it says where it *can* be pressed. Dashed rather than dimmed: the
   file is in this render at full strength, and dimming is already spent on
   muted, passed-over and asleep, which are the three ways it might not be. */
.mmc-asset-pooled-chip { border-style: dashed; }
.mmc-asset-pooled {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); white-space: nowrap;
  padding-left: 7px; border-left: 1px solid var(--mmc-line);
}

/* The owner's words on the file — "the red hat" — as a footnote in the said
   style. Ellipsed, because a sentence on a chip is a chip nobody can scan. */
.mmc-asset-note {
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  max-width: 18ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
/* The words the file wakes on. A ring in front of them is the one device for
   "this file has a rule" — the tile's hollow dot in the cast shelf is the same
   ring — and it fills in the owner's hue while the rule holds, so the row
   reads at a glance: filled rings are in, hollow ones are waiting. */
.mmc-asset-wake {
  display: inline-flex; align-items: center; gap: 5px;
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); white-space: nowrap;
}
.mmc-asset-wake::before {
  content: ""; width: 7px; height: 7px; border-radius: 999px; flex: none;
  box-shadow: inset 0 0 0 1.5px var(--owner, var(--mmc-dim));
}
.mmc-asset-wake.on { color: var(--mmc-text); }
.mmc-asset-wake.on::before { background: var(--owner, var(--mmc-accent)); box-shadow: none; }

/* The swap button sits in the ✕'s row and wears its colours; the glyph needs
   the extra line-height reset a text button does not. */
.mmc-asset-shuffle { display: flex; align-items: center; padding: 2px; }
.mmc-asset-shuffle:hover { color: var(--mmc-text); }
.mmc-lora-block { display: flex; flex-direction: column; gap: 6px; }
/* What the LoRAs add to the front of the prompt. Not a warning — it is working
   as intended — but it has to be readable, because the prompt box does not
   show it. */
.mmc-note {
  display: flex; gap: 8px; font-size: calc(11px * var(--mmc-type)); color: var(--mmc-dim); line-height: 1.4;
}
.mmc-note-key {
  color: var(--mmc-off); letter-spacing: .06em; text-transform: uppercase;
  font-size: calc(10px * var(--mmc-type)); padding-top: 1px; flex: none;
}

/* --- prompt + pills ------------------------------------------------------- */
.mmc-panel {
  background: var(--mmc-surface); border: 1px solid var(--mmc-line);
  border-radius: 20px; padding: 14px; display: flex; flex-direction: column;
  gap: 12px; flex: 1; min-height: 0;
}
/* contenteditable, not a textarea: @references are atomic chips, and a textarea
   can only hold flat text. white-space: pre-wrap so the literal "\n" the box
   inserts on Enter renders as a line break. */
/* --- the face's prompt ---------------------------------------------------- */
/* The box is typed into on the face, capped to what the node can show, and the
   corner control is the way into a window when a prompt outgrows it. Pinned
   over the panel's top-right rather than laid out in the column: it is a way
   out of the box, not a row of the form, and it must not move the box down by
   its own height on every node. */
.mmc-panel { position: relative; }
/* The writing half of the well: the box and, under it, the rewrite that stands
   in for it. A column of its own so that "the writing scrolls" can be said
   about the writing alone — the pill row is a sibling of this, not of the box,
   and so it stays put wherever the room runs out.

   The scroll is here, not on the pieces: a rewrite plus an open prompt is far
   taller than any node face, and without an overflow the flex chain answered
   by crushing each box toward zero and letting its text paint over the row
   below — the fullscreen card's old bug (see styles/fullscreen.js), replayed
   on the face. The wheel works over it on the canvas via keepScroll, wired
   where the well is built. */
.mmc-well {
  display: flex; flex-direction: column; gap: 12px; flex: 1; min-height: 0;
  overflow-y: auto;
}
/* Nothing in the well may be shorter than what it holds — the well scrolls
   instead. Without this the rewrite's textareas were the give in the chain. */
.mmc-well > * { flex-shrink: 0; }
.mmc-panel-corner { position: absolute; top: 10px; right: 10px; z-index: 1; }
.mmc-panel:has(> .mmc-panel-corner:not(:empty)):not(.mmc-fs *) > .mmc-well > .mmc-prompt-fold > .mmc-personal-prompt-field-tools {
  padding-right: 36px;
}
.mmc-expand {
  display: flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; border-radius: 8px; cursor: pointer;
  background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  color: var(--mmc-off); opacity: .55; transition: opacity .12s ease, color .12s ease;
}
.mmc-panel:hover .mmc-expand { opacity: 1; }
.mmc-expand:hover { color: var(--mmc-text); border-color: var(--mmc-line-2); }
/* Lit once the text no longer fits: at that point the window is not a shortcut,
   it is where the writing is. */
.mmc-expand.on { opacity: 1; color: var(--mmc-accent); border-color: color-mix(in srgb, var(--mmc-accent) 45%, transparent); }
/* Room for it, so a long first line does not run under the button. */
.mmc-panel .mmc-well > .mmc-prompt-fold > .mmc-prompt { padding-right: 30px; }

/* The window the face's corner control opens — and the one a timeline segment
   opens over the strip. One window: both are the same node body over the same
   kind of state, and the segment's is the one that was right.

   Two class names, not one: .mmc-modal sizes every modal in the pack and lives
   in picker.js, which the stylesheet concatenates *after* this file — so a
   single-class rule here loses the cascade and the window silently keeps the
   picker's 1100x760. */
/* Wider and taller than the picker it inherits from: this is the one window in
   the pack you *write* in, and 880 was a column for reading a shot back rather
   than for holding a paragraph, a rail, a strip of references and the pills at
   once. Still a measure and not the screen — prose 1700px wide is unreadable
   however much room there is for it, and the overlay's own 40px keeps it a
   window rather than a takeover. */
.mmc-modal.mmc-editor-sheet { width: min(1180px, 100%); height: min(900px, 100%); }
/* The body inside is a node body — built to fill a DOM widget and to clip
   anything that would grow it. In here it is the thing that grows: the window
   scrolls, so the body is free to be as tall as its content. */
.mmc-editor-sheet-body .mmc-root { height: auto; overflow: visible; padding: 18px 24px 24px; }
.mmc-editor-sheet-sub { color: var(--mmc-dim); font-size: calc(13px * var(--mmc-type)); }
.mmc-card-lock-notice {
  margin: 0; color: var(--mmc-bad, #ed8686); font-weight: 700;
  font-size: calc(13px * var(--mmc-type)); line-height: 1.45; overflow-wrap: anywhere;
}
.mmc-editor-sheet > .mmc-card-lock-notice { padding: 10px 24px 0; }
.mmc-prompt[aria-readonly="true"] { user-select: text; cursor: text; }
.mmc-editor-sheet-body { overflow: auto; flex: 1; min-height: 0; }
/* In the window the box gets the room the face cannot give it — but still a
   cap, because a pasted log is not a thing to scroll the whole window past. */
.mmc-editor-sheet-body .mmc-prompt { max-height: 40vh; }

/* A shot's fields use the Timeline's same section headers, not a second form. */
.mmc-modal.mmc-editor-sheet-structured { width: min(1680px, 100%); height: min(1040px, 100%); }
.mmc-editor-sheet-structured > .mmc-modal-head {
  display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content 30px;
  align-items: center; gap: 12px 14px; padding: 16px 22px; --mmc-pill-h: 30px;
}
.mmc-editor-sheet-caption { display: flex; align-items: center; gap: 8px; white-space: nowrap; min-width: 0; align-self: start; min-height: 30px; }
.mmc-editor-sheet-structured > .mmc-modal-head > .mmc-close {
  position: static; grid-column: 4; grid-row: 1; width: 30px; height: 30px; align-self: start;
}
.mmc-editor-sheet-routing { grid-column: 3; grid-row: 1; align-self: start; min-width: 0; }
.mmc-editor-sheet-routing .mmc-pills { padding: 0; }
.mmc-editor-sheet-routing .mmc-pills-tail { margin-left: 0; }
.mmc-editor-sheet-header-tools, .mmc-editor-sheet-structured .mmc-editor-sheet-tools { display: contents; }
.mmc-editor-sheet-tools .mmc-rail { grid-column: 2; grid-row: 1; min-width: 0; gap: 8px 10px; align-items: center; justify-content: flex-start; }
.mmc-editor-sheet-tools .mmc-rail-group { gap: 6px; align-items: center; min-width: 0; }
.mmc-editor-sheet-tools .mmc-rail-group:last-child { margin-left: 0; }
.mmc-editor-sheet-tool-divider { width: 1px; height: 18px; flex: 0 0 1px; margin: 0 4px; background: var(--mmc-line-2); pointer-events: none; }
.mmc-editor-sheet-secondary {
  grid-column: 1 / -1; grid-row: 2; display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content;
  gap: 8px 20px; align-items: center; min-width: 0; border-top: 1px solid var(--mmc-line); padding-top: 11px;
}
.mmc-editor-sheet-shot-tools { grid-column: 1; grid-row: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; min-width: 0; }
.mmc-editor-sheet-pills { min-width: 0; --mmc-pill-h: 30px; }
.mmc-editor-sheet-loras { display: flex; align-items: center; min-width: 0; }
.mmc-editor-sheet-loras:empty { display: none; }
.mmc-editor-sheet-loras::before { content: ""; width: 1px; height: 18px; flex: 0 0 1px; margin-right: 16px; background: var(--mmc-line-2); }
.mmc-editor-sheet-loras .mmc-segment-lora-scope { margin: 0; gap: 8px; }
.mmc-editor-sheet-loras .mmc-pill { height: 30px; min-height: 30px; padding: 0 10px; font-size: calc(11px * var(--mmc-type)); }
.mmc-editor-sheet-pills .mmc-pills { padding: 0; gap: 6px; }
.mmc-editor-sheet-pills .mmc-pill { font-size: calc(11px * var(--mmc-type)); }
.mmc-editor-sheet-pills .mmc-pill-seg { font-size: calc(11px * var(--mmc-type)); padding: 0 9px; }
.mmc-editor-sheet-pills .mmc-step { height: 28px; }
.mmc-editor-sheet-secondary > .mmc-refined { display: contents; }
.mmc-editor-sheet-secondary .mmc-refined-head { grid-column: 2; grid-row: 1; min-width: 0; gap: 7px; }
.mmc-editor-sheet-secondary .mmc-refined-toggle { white-space: nowrap; flex: 0 0 auto; }
.mmc-editor-sheet-secondary .mmc-refined-model { min-width: 0; max-width: 220px; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-editor-sheet-secondary .mmc-refined-model-file { flex: 0 1 220px; }
.mmc-editor-sheet-clear-tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; }
.mmc-editor-sheet-clear-tools .mmc-pill { height: 30px; min-height: 30px; padding: 0 9px; font-size: calc(11px * var(--mmc-type)); white-space: nowrap; }
.mmc-editor-sheet-utilities { grid-column: 3; grid-row: 1; min-width: 0; }
.mmc-editor-sheet-utilities .mmc-rail-group { gap: 6px; align-items: center; justify-content: flex-end; }
.mmc-editor-sheet-secondary .mmc-refined-stale { white-space: nowrap; flex: 0 1 auto; }
.mmc-editor-sheet-secondary > .mmc-refined > :not(.mmc-refined-head) { grid-column: 1 / -1; min-width: 0; overflow-wrap: anywhere; }
.mmc-editor-sheet-tools > .mmc-translation-status { grid-column: 1 / -1; grid-row: 3; min-width: 0; margin: 0; overflow-wrap: anywhere; }
:is(.mmc-editor-sheet-tools, .mmc-editor-sheet-utilities) .mmc-tool {
  flex-direction: row; gap: 5px; border: 1px solid var(--mmc-line); border-radius: 20px;
  min-height: 30px; padding: 0 8px; font-size: calc(11px * var(--mmc-type));
  white-space: nowrap; background: var(--mmc-surface-2); transition: background .12s ease;
}
:is(.mmc-editor-sheet-tools, .mmc-editor-sheet-utilities) .mmc-tool-icon {
  width: 18px; height: 24px; border: 0; background: transparent; border-radius: 0;
}
:is(.mmc-editor-sheet-tools, .mmc-editor-sheet-utilities) .mmc-tool svg { width: 16px; height: 16px; }
.mmc-editor-sheet-tools .mmc-refine-split { align-items: stretch; }
.mmc-editor-sheet-tools .mmc-refine-split > .mmc-tool {
  border-radius: 20px 0 0 20px; border-right: 0;
}
/* This rail uses short pills, not the square tile's corner control. */
.mmc-editor-sheet-tools .mmc-refine-more {
  position: static; width: 22px; height: auto; margin: 0; flex: 0 0 22px;
  box-sizing: border-box; border: 1px solid var(--mmc-line); border-left: 0;
  border-radius: 0 20px 20px 0; color: var(--mmc-dim); background: var(--mmc-surface-2);
}
:is(.mmc-editor-sheet-tools, .mmc-editor-sheet-utilities) .mmc-tool:hover:not(:disabled) { background: var(--mmc-surface-3); }
:is(.mmc-editor-sheet-tools, .mmc-editor-sheet-utilities) .mmc-tool:hover:not(:disabled) .mmc-tool-icon { background: transparent; }
.mmc-editor-sheet-utilities .mmc-tool-compiled { color: var(--mmc-blue); }
.mmc-editor-sheet-utilities .mmc-tool-compiled:hover { border-color: var(--mmc-blue); }
.mmc-editor-sheet-structured .mmc-structured-editor { gap: 16px; }
.mmc-structured-editor > .mmc-panel { padding: 0; border: 0; background: transparent; gap: 16px; }
.mmc-structured-editor .mmc-well { overflow: visible; flex: none; gap: 16px; }
.mmc-prompt-sections { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.mmc-structured-editor .mmc-tl-section {
  gap: 0; border: 1px solid var(--mmc-line); border-radius: 20px; background: var(--mmc-surface);
}
.mmc-structured-editor .mmc-tl-section:focus-within { border-color: var(--mmc-line-2); }
.mmc-structured-editor .mmc-tl-section-head {
  align-items: center; border: 0; border-radius: 20px; background: var(--mmc-surface-2);
}
.mmc-structured-editor .mmc-tl-section[data-open="true"] > .mmc-tl-section-head {
  border-radius: 20px 20px 0 0; border-bottom: 1px solid var(--mmc-line);
}
.mmc-structured-editor .mmc-tl-section-toggle {
  flex: 1; min-width: 0; border: 0; border-radius: 20px; background: transparent; padding: 9px 14px;
}
.mmc-structured-editor .mmc-tl-section-title { flex: none; }
.mmc-structured-editor .mmc-tl-section-body { padding: 12px 16px 16px; }
.mmc-structured-editor .mmc-tl-section-body[hidden] { display: none; }
.mmc-structured-editor .mmc-prompt { min-height: 64px; max-height: 42vh; padding: 0; }
.mmc-structured-editor .mmc-pills { padding: 4px 4px 0; }
.mmc-structured-editor .mmc-assets { max-height: none; }
.mmc-retention-blocks { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.mmc-retention-text {
  min-width: 0; border: 1px solid var(--mmc-line); border-radius: 12px;
  padding: 9px 12px; background: var(--mmc-surface-2);
}
.mmc-retention-text:focus-within { border-color: var(--mmc-blue); }
.mmc-structured-editor .mmc-retention-text .mmc-prompt { min-height: 42px; font-size: calc(14px * var(--mmc-type)); }
.mmc-retention-source {
  display: flex; align-items: stretch; min-width: 0; border: 1px solid var(--mmc-line-2);
  border-radius: 14px; background: var(--mmc-surface-2); transition: opacity .12s ease, border-color .12s ease;
}
.mmc-retention-source:hover { border-color: var(--mmc-dim); }
.mmc-retention-source.excluded .mmc-rule-content { opacity: .4; }
.mmc-retention-source.excluded .mmc-rule-source { color: var(--mmc-off); }
.mmc-retention-source.moving { opacity: .45; border-color: var(--mmc-blue); }
.mmc-rule-hand {
  flex: 0 0 40px; display: flex; align-items: center; justify-content: center;
  padding: 0; border: 0; border-right: 1px solid var(--mmc-line); border-radius: 14px 0 0 14px;
  background: transparent; color: var(--mmc-dim); cursor: grab; touch-action: none; user-select: none;
}
.mmc-rule-hand:hover { color: var(--mmc-blue); background: var(--mmc-wash); }
.mmc-rule-hand:active { cursor: grabbing; }
.mmc-rule-hand:focus-visible, .mmc-rule-override:focus-visible {
  outline: 2px solid var(--mmc-blue); outline-offset: -3px;
}
.mmc-rule-body { flex: 1; min-width: 0; padding: 10px 12px; }
.mmc-rule-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-bottom: 8px; color: var(--mmc-dim); }
.mmc-rule-source { font-size: calc(12px * var(--mmc-type)); color: var(--mmc-blue); }
.mmc-rule-content {
  font-size: calc(14px * var(--mmc-type)); line-height: 1.65; color: var(--mmc-text);
  white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; cursor: text; outline: none;
}
.mmc-rule-override {
  margin-left: auto; border: 1px solid var(--mmc-line); border-radius: 16px; padding: 3px 9px;
  background: transparent; color: var(--mmc-dim); font-family: inherit; font-size: calc(11px * var(--mmc-type)); cursor: pointer;
}
.mmc-rule-override:hover { color: var(--mmc-text); background: var(--mmc-wash); }
.mmc-rule-override[aria-pressed="true"] { border-color: var(--mmc-blue); color: var(--mmc-blue); background: color-mix(in srgb, var(--mmc-blue) 10%, transparent); }
.mmc-rule-drop-marker { height: 3px; flex: none; border-radius: 2px; background: var(--mmc-blue); pointer-events: none; }
.mmc-modal.mmc-final-prompt { width: min(1320px, 100%); height: min(980px, 100%); }
.mmc-final-prompt .mmc-modal-head { flex-wrap: wrap; gap: 8px 14px; }
.mmc-final-prompt-status { flex: 1; min-width: 0; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-final-prompt-globals {
  display: inline-flex; align-items: center; flex: 0 1 auto;
  padding: 4px 9px; border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 35%, transparent);
  background: color-mix(in srgb, var(--mmc-accent) 10%, var(--mmc-surface));
  color: var(--mmc-accent); font-size: calc(11px * var(--mmc-type)); line-height: 1.4;
}
.mmc-final-prompt-warnings { margin: 12px 20px 0; padding: 10px 14px; border: 1px solid var(--mmc-line-2); border-radius: 12px; color: var(--mmc-accent); font-size: calc(12px * var(--mmc-type)); white-space: pre-line; }
.mmc-final-prompt-warnings[hidden] { display: none; }
.mmc-final-prompt-doc {
  flex: 1; min-height: 0; margin: 0; padding: 22px 26px; overflow: auto;
  font-family: inherit; font-size: calc(14px * var(--mmc-type)); line-height: 1.8;
  white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; color: var(--mmc-text); outline: none;
}
.mmc-final-prompt-doc.sectioned { font-size: 0; line-height: 10px; }
.mmc-final-prompt-block {
  display: inline-block; vertical-align: top; box-sizing: border-box; width: 100%;
  padding: 14px 18px; border: 1px solid var(--mmc-line); border-radius: 14px;
  background: var(--mmc-wash); font-size: calc(14px * var(--mmc-type)); line-height: 1.8;
  white-space: pre-wrap; overflow-wrap: anywhere; user-select: text;
}
.mmc-final-prompt-heading { font-weight: 600; }
.mmc-compiled-tag {
  display: inline; padding: 1px 4px; border-radius: 6px;
  background: color-mix(in srgb, var(--tag) 13%, transparent); color: var(--tag);
  font-weight: 600; white-space: nowrap; user-select: text; cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.mmc-compiled-tag:hover { background: color-mix(in srgb, var(--tag) 23%, transparent); }
.mmc-compiled-tag:focus-visible { outline: 1px solid var(--tag); outline-offset: 2px; }
.mmc-final-prompt-doc.problem { color: var(--mmc-warn); }
.mmc-final-prompt-edits { flex: 1; min-height: 0; overflow: auto; padding: 20px 24px; }
.mmc-final-prompt-edit { display: block; box-sizing: border-box; width: 100%; overflow: hidden; resize: none; margin: 0 0 12px; padding: 14px 18px; border: 1px solid var(--mmc-blue); border-radius: 14px; background: var(--mmc-wash); color: var(--mmc-text); font: inherit; line-height: 1.8; }
.mmc-final-prompt-field { margin: 0 0 12px; padding: 14px 18px; border: 1px solid var(--mmc-field-line, var(--mmc-line-2)); border-radius: 12px; background: var(--mmc-field-bg, var(--mmc-bg)); }
.mmc-final-prompt-field:focus-within { border-color: var(--mmc-line-3); }
.mmc-final-prompt-field-label { display: block; margin: 0 0 6px; color: var(--mmc-text); font-size: var(--mmc-field-type, calc(13px * var(--mmc-type))); font-weight: 600; line-height: 1.6; }
.mmc-final-prompt-field > .mmc-prompt.mmc-final-prompt-edit { margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; }
.mmc-final-prompt [hidden] { display: none !important; }
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading {
  flex-wrap: wrap; gap: 6px; padding-right: 12px;
}
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-toggle {
  flex: 0 1 auto; width: auto; max-width: 100%; padding-right: 0;
}
.mmc-summary-task-help { flex: none; }
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-actions {
  position: relative; flex: 0 1 auto; max-width: 100%; margin: 0 0 0 4px; padding: 5px 0 5px 12px; gap: 6px;
}
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-actions::before {
  content: ""; position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 1px; height: 20px; pointer-events: none;
  background: linear-gradient(180deg, transparent,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 15%,
    color-mix(in srgb, var(--mmc-line) 60%, transparent) 85%, transparent);
}
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-actions > button {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  box-sizing: border-box; height: 26px; min-height: 0; max-width: 100%; padding: 0 9px;
  border-radius: 999px; font-family: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
}
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-actions > button.armed {
  height: auto; min-height: 26px; padding: 4px 9px; overflow-wrap: anywhere;
}
.mmc-structured-editor .mmc-prompt-section .mmc-tl-section-actions > .mmc-refine-split.pill > .mmc-section-refine {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  box-sizing: border-box; height: 26px; min-height: 26px; max-height: 26px; padding: 0 9px;
  font-family: inherit; font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
  border-radius: 999px 0 0 999px; border-right: 0;
}
.mmc-structured-editor .mmc-prompt-section .mmc-tl-section-actions > .mmc-refine-split.pill > .mmc-section-refine > .mmc-tool-icon {
  width: auto; height: auto; background: none; border: 0; border-radius: 0;
}
.mmc-structured-editor .mmc-prompt-section .mmc-tl-section-actions > .mmc-refine-split.pill > .mmc-section-refine > .mmc-tool-icon svg {
  width: 13px; height: 13px;
}
.mmc-structured-editor .mmc-prompt-section .mmc-tl-section-actions > .mmc-refine-split.pill .mmc-refine-more {
  height: 26px; min-height: 26px; max-height: 26px; width: 20px; flex: 0 0 20px;
  border-radius: 0 999px 999px 0;
}
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-hint {
  flex: 1 1 160px; min-width: 0; padding: 5px 0;
}
.mmc-structured-editor .mmc-prompt-section[data-open="true"] > .mmc-tl-section-head > .mmc-tl-section-hint { display: none; }
@media (max-width: 640px) {
  .mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-hint {
    flex-basis: 100%; padding-left: 32px;
  }
}
.mmc-modal.mmc-task-dialog { box-sizing: border-box; width: min(1060px, 100%); height: auto; max-height: none; overflow: visible; }
.mmc-task-dialog .mmc-modal-head { gap: 12px; padding: 16px 20px; }
.mmc-task-dialog .mmc-modal-head .mmc-tab { flex: 1; }
.mmc-task-note { color: var(--mmc-dim); margin: 0; font-size: calc(12px * var(--mmc-type)); line-height: 1.5; }
.mmc-task-help-content { padding: 16px 20px 20px; }
.mmc-task-help-table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: calc(13px * var(--mmc-type)); line-height: 1.5; }
.mmc-task-help-table th, .mmc-task-help-table td { padding: 10px 12px; border-bottom: 1px solid var(--mmc-line); text-align: left; vertical-align: top; }
.mmc-task-help-table th { color: var(--mmc-dim); font-weight: 500; }
.mmc-task-help-table td:first-child { width: 22%; }
.mmc-task-help-table td:nth-child(2) { width: 32%; }
.mmc-task-help-table code { color: var(--mmc-blue); overflow-wrap: anywhere; }
.mmc-task-help-table tr:last-child td { border-bottom: 0; }
.mmc-task-composer-content { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 20px; padding: 18px 20px; }
.mmc-task-composer-content strong { display: block; margin-bottom: 10px; font-size: calc(13px * var(--mmc-type)); font-weight: 600; }
.mmc-task-options { min-width: 0; border-left: 1px solid var(--mmc-line); padding-left: 20px; }
.mmc-task-combinations { display: grid; gap: 8px; }
.mmc-task-combination { display: flex; flex-direction: column; gap: 5px; width: 100%; text-align: left; padding: 10px 13px; border: 1px solid var(--mmc-line); border-radius: 15px; color: var(--mmc-text); background: var(--mmc-surface-2); font: inherit; font-size: calc(13px * var(--mmc-type)); cursor: pointer; }
.mmc-task-combination code { font-size: calc(11px * var(--mmc-type)); line-height: 1.4; color: var(--mmc-dim); overflow-wrap: anywhere; }
.mmc-task-combination:hover { background: var(--mmc-wash); border-color: var(--mmc-line-2); }
.mmc-task-combination[aria-pressed="true"] { border-color: var(--mmc-blue); background: color-mix(in srgb, var(--mmc-blue) 7%, transparent); }
.mmc-task-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mmc-task-choices .mmc-pill { justify-content: center; min-width: 0; padding: 6px 8px; height: auto; min-height: 34px; white-space: normal; text-align: center; font-size: calc(12px * var(--mmc-type)); }
.mmc-task-choices [aria-pressed="true"] { color: var(--mmc-blue); border-color: var(--mmc-blue); }
.mmc-task-preview-group { display: flex; flex-direction: column; gap: 7px; padding: 13px 0; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-summary-task-prefix { display: block; min-height: 30px; box-sizing: border-box; padding: 9px 12px; border: 1px solid var(--mmc-line); border-radius: 12px; color: var(--mmc-blue); background: var(--mmc-wash); font-size: calc(12px * var(--mmc-type)); line-height: 1.5; overflow-wrap: anywhere; }
.mmc-task-custom-group { border-top: 1px solid var(--mmc-line); padding-top: 12px; }
.mmc-task-saved { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; margin-bottom: 10px; }
.mmc-task-preset-row { display: flex; gap: 5px; align-items: center; min-width: 0; }
.mmc-task-saved-name { flex: 1; min-width: 0; overflow-wrap: anywhere; white-space: normal; text-align: left; }
.mmc-task-saved .mmc-pill { min-height: 28px; height: auto; padding: 4px 8px; font-size: calc(11px * var(--mmc-type)); }
.mmc-task-saved .mmc-task-delete { flex: none; width: 25px; min-width: 25px; padding: 4px; }
.mmc-task-preset-row input { min-width: 0; flex: 1; }
.mmc-task-save-row .mmc-pill { flex: none; height: auto; min-height: 32px; padding: 5px 9px; font-size: calc(11px * var(--mmc-type)); }
.mmc-task-save-status { display: block; min-height: 16px; margin-top: 5px; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
.mmc-task-footer { display: flex; align-items: center; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--mmc-line); }
.mmc-task-footer .mmc-task-note { margin-right: auto; max-width: 660px; }
.mmc-task-footer .mmc-pill { flex: none; }
@media (max-height: 720px) {
  .mmc-task-dialog .mmc-modal-head { padding: 11px 18px; }
  .mmc-task-composer-content { padding: 12px 18px; gap: 16px; }
  .mmc-task-options { padding-left: 16px; }
  .mmc-task-combination { padding: 7px 11px; gap: 3px; }
  .mmc-task-combinations { gap: 6px; }
  .mmc-task-help-content { padding: 12px 18px; }
  .mmc-task-help-table th, .mmc-task-help-table td { padding: 7px 10px; }
  .mmc-task-footer { padding: 10px 18px; }
}
@media (max-width: 700px) {
  .mmc-task-composer-content { grid-template-columns: 1fr; gap: 12px; }
  .mmc-task-combinations { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mmc-task-combination { padding: 7px 9px; }
  .mmc-task-options { border-left: 0; border-top: 1px solid var(--mmc-line); padding: 12px 0 0; }
  .mmc-task-choices { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .mmc-task-help-table th, .mmc-task-help-table td { padding: 6px; }
  .mmc-task-help-table { font-size: calc(11px * var(--mmc-type)); }
  .mmc-task-footer { flex-wrap: wrap; }
  .mmc-task-footer .mmc-task-note { width: 100%; }
}
.mmc-prompt-section .mmc-tl-section-actions { flex-wrap: wrap; gap: 6px; }
.mmc-tl-card-compiled { flex: none; padding: 3px 6px; }
.mmc-segment-lora-scope { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; margin-bottom: 8px; color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); }
.mmc-segment-lora-divider { width: 1px; height: 16px; flex: 0 0 1px; background: var(--mmc-line); pointer-events: none; }
@media (max-width: 1100px) {
  .mmc-editor-sheet-structured > .mmc-modal-head { grid-template-columns: minmax(0, 1fr) max-content 30px; }
  .mmc-editor-sheet-structured > .mmc-modal-head > .mmc-close { grid-column: 3; }
  .mmc-editor-sheet-routing { grid-column: 2; }
  .mmc-editor-sheet-tools .mmc-rail { grid-column: 1 / -1; grid-row: 2; }
  .mmc-editor-sheet-secondary { grid-row: 3; grid-template-columns: minmax(0, 1fr); }
  .mmc-editor-sheet-secondary .mmc-refined-head { grid-column: 1; grid-row: 2; flex-wrap: wrap; }
  .mmc-editor-sheet-secondary .mmc-refined-model { max-width: min(220px, 100%); }
  .mmc-editor-sheet-utilities { grid-column: 1; grid-row: 3; justify-self: end; }
  .mmc-editor-sheet-tools > .mmc-translation-status { grid-row: 4; }
}
@media (max-width: 680px) {
  .mmc-editor-sheet-structured .mmc-modal-head { padding: 12px; }
  .mmc-editor-sheet-caption { gap: 6px; }
  .mmc-editor-sheet-caption .mmc-editor-sheet-sub { font-size: calc(11px * var(--mmc-type)); }
  .mmc-editor-sheet-structured .mmc-editor-sheet-body .mmc-root { padding: 12px; }
  .mmc-structured-editor .mmc-tl-section-body { padding: 10px; }
  .mmc-rule-hand { flex-basis: 32px; }
  .mmc-rule-override { margin-left: 0; }
  .mmc-final-prompt-doc { padding: 16px; }
  .mmc-final-prompt-block { padding: 12px 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .mmc-retention-source, .mmc-editor-sheet-tools .mmc-tool, .mmc-compiled-tag { transition: none; }
}

/* max-height, not just overflow: the box is a flex child of a panel that is
   itself only as tall as its parent lets it be, and in the node body that
   parent takes its height from the content — so a long prompt grew the widget
   and the node with it instead of scrolling. A cap here is the one thing no
   ancestor can undo. Paste a crash log into it and it is a scroll box.

   In lines rather than in vh: vh is the *screen's* height, and the box that has
   to fit is a rectangle on a graph — on a tall display 40vh was half again the
   node, so the box grew the node past what the canvas could show and the text
   never registered as overflowing at all. Seven lines is what the face shows;
   the window holds the rest. */
.mmc-prompt {
  flex: 1; min-height: calc(56px * var(--mmc-type)); max-height: calc(168px * var(--mmc-type)); background: none; border: 0; outline: none;
  color: var(--mmc-text); font-family: inherit; font-size: calc(15px * var(--mmc-type)); line-height: 1.6;
  white-space: pre-wrap; word-break: break-word; overflow-y: auto; cursor: text;
}
.mmc-prompt:empty::before {
  content: attr(data-placeholder); color: var(--mmc-off); pointer-events: none;
}
/* A rewrite replaces this text rather than joining it, so while one is on the
   box is holding a draft, not the prompt. Dimmed rather than disabled: it is
   still where the next rewrite comes from. */
.mmc-prompt.superseded { opacity: .42; }
.mmc-prompt.superseded:focus { opacity: .72; }

/* ...and folded away, because dimming alone still gave two full descriptions of
   the same shot the same room. The wrapper is what grows, so the box inside it
   goes on filling the panel exactly as it did; closed, it gives its height back
   to the rewrite that is actually queued. */
/* flex-basis auto, shrink 0: the fold may grow into spare room but never below
   its content — undersized, it is the well that scrolls, not this that folds
   its text over the rewrite underneath. */
.mmc-prompt-fold { display: flex; flex-direction: column; gap: 8px; flex: 1 0 auto; min-height: 0; }
.mmc-personal-prompt-field-tools { display:flex; justify-content:flex-end; gap:6px; padding-block:2px; }
.mmc-personal-prompt-field-tools:empty { display:none; }
.mmc-personal-prompt-launch.mmc-pill {
  box-sizing:border-box; flex:none; min-width:24px; height:auto; min-height:20px; justify-content:center;
  padding:2px 5px;
  font-size:calc(11px * var(--mmc-type, 1)); font-weight:700; line-height:1;
  background:#493721; color:#ffd38d; border:1px solid #a87231;
}
.mmc-structured-editor .mmc-prompt-section > .mmc-tl-section-head-leading > .mmc-tl-section-actions > .mmc-personal-prompt-launch {
  align-self:center; height:auto; min-height:20px; padding:2px 5px; line-height:1;
}
.mmc-personal-prompt-launch.mmc-pill:not(:disabled):is(:hover,:focus-visible) { color:#fff0cb; background:#65481e; border-color:#efaa52; }
.mmc-personal-prompt-launch.mmc-pill:disabled { opacity:.5; }
.mmc-personal-prompt-control { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:5px; align-items:start; min-width:0; }
.mmc-personal-prompt-field.mmc-prompt {
  min-height:calc(var(--mmc-personal-prompt-rows, 2) * 1.4em + 14px); max-height:43vh; padding:7px 9px;
  border:1px solid var(--border-color,#49443c); border-radius:7px; background:var(--comfy-input-bg,#171719);
}
.mmc-personal-prompt-field[aria-disabled="true"] { opacity:.6; }
.mmc-personal-prompt-single-line.mmc-prompt { min-height:0; max-height:2.5em; white-space:nowrap; overflow:auto hidden; }
.mmc-personal-prompt-chip .mmc-technique-chip-preview { display:none; }
.mmc-personal-prompt-chip .mmc-technique-chip-icon { font-weight:750; }
.mmc-personal-prompt-field-label { display:flex; justify-content:space-between; align-items:center; gap:8px; }
.mmc-prompt-fold:not([open]) { flex: 0 0 auto; }
/* The box has to fill the fold, or the panel is mostly dead space: a
   contenteditable is only clickable where its box is, so a short prompt in a
   tall panel left you with one line's worth of target at the top and nothing
   under it.

   It stopped filling when browsers shipped ::details-content. The children of
   an open <details> used to be its flex items; now they are wrapped in that
   pseudo-element, which is display:block by default — so flex:1 on the box
   inside had no flex container to grow in and it sat at its own min-height.
   Making the wrapper the column the fold used to be puts it back.

   Only while open: closed, the fold gives its height back to the rewrite that is
   actually queued, and the wrapper is hidden by the UA's own content-visibility
   either way. An engine without the pseudo drops this rule and already works —
   there the box is a flex item of the fold, which is what it was written as. */
.mmc-prompt-fold[open]::details-content {
  display: flex; flex-direction: column; flex: 1; min-height: 0;
}
/* The native disclosure keeps its keyboard behavior and normal open sizing.
   Its short exit paints only while the closed controls are inert. */
@supports (interpolate-size: allow-keywords) and (interactivity: inert) and selector(details::details-content) {
  @media (prefers-reduced-motion: no-preference) {
    :is(.mmc-prompt-fold.superseded, .mmc-pw-draft) { interpolate-size: allow-keywords; }
    :is(.mmc-prompt-fold.superseded, .mmc-pw-draft)::details-content {
      block-size: 0;
      transition: block-size 180ms cubic-bezier(.35,.02,.23,1), content-visibility 180ms allow-discrete;
    }
    :is(.mmc-prompt-fold.superseded, .mmc-pw-draft)[open]::details-content {
      block-size: auto;
    }
    :is(.mmc-prompt-fold.superseded, .mmc-pw-draft) > :not(summary):not([hidden]) {
      transition: opacity 150ms ease, translate 175ms cubic-bezier(.25,.7,.25,1);
    }
    :is(.mmc-prompt-fold.superseded, .mmc-pw-draft):not([open]) > :not(summary) {
      opacity: 0; translate: 0 -4px; interactivity: inert;
    }
    @starting-style {
      :is(.mmc-prompt-fold.superseded, .mmc-pw-draft)[open] > :not(summary):not([hidden]) {
        opacity: 0; translate: 0 -4px;
      }
    }
    :is(.mmc-prompt-fold.superseded, .mmc-pw-draft):not([open])::details-content { overflow: clip; }
  }
}
/* No disclosure until there is something standing in for the box: with no
   rewrite this is the prompt, and a prompt does not need announcing.

   Nothing else may live in here. The compiled prompt's control was put on this
   row for one release and the row is a <summary>: a click anywhere it did not
   land on the button folded the whole prompt away, which read as the control
   doing nothing and then showing you your own sentence. It is a rail under the
   box now — see .mmc-compiled. */
.mmc-prompt-head { display: none; }
.mmc-prompt-fold.superseded > .mmc-prompt-head {
  display: flex; align-items: center; gap: 7px; min-width: 0;
  padding: 4px 6px; margin: -4px -6px; border-radius: 9px;
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); cursor: pointer; list-style: none;
}
.mmc-prompt-head::-webkit-details-marker { display: none; }
.mmc-prompt-fold.superseded > .mmc-prompt-head:hover { color: var(--mmc-text); background: var(--mmc-surface-2); }
.mmc-prompt-head svg {
  width: 12px; height: 12px; flex: none; stroke: currentColor; fill: none;
  stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
  transform: rotate(-90deg); transition: transform .14s ease;
}
.mmc-prompt-fold[open] > .mmc-prompt-head svg { transform: none; }
@media (prefers-reduced-motion: reduce) {
  .mmc-prompt-head svg { transition: none; }
}
.mmc-prompt-head-name { flex: none; }
/* The sentence's own first line, so the box can be recognised without opening
   it. Hidden once it is open — the text itself is right underneath. */
.mmc-prompt-excerpt {
  min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--mmc-off);
}
.mmc-prompt-excerpt.empty { font-style: italic; }
.mmc-prompt-fold[open] .mmc-prompt-excerpt { display: none; }
/* --- what the model reads -------------------------------------------------- */
/* The compiled prompt, under the sentence it is built from rather than in place
   of it. It *contains* that sentence, so a view that swapped the two asked you
   to hold the first in your head to see what the second added — and on a shot
   with nothing to declare the two are near enough identical that the panel read
   as broken. Stacked, the difference is the thing on screen.

   The rail is a button and not a <summary>: this used to sit on the prompt's own
   fold head, where every click that missed the control folded the prompt away
   instead. */
.mmc-compiled { display: flex; flex-direction: column; flex: none; }
.mmc-compiled:empty { display: none; }
.mmc-compiled-rail {
  display: flex; align-items: center; gap: 7px; width: 100%; text-align: left;
  appearance: none; border: 0; background: none; cursor: pointer;
  padding: 7px 0 0; margin-top: 3px; border-top: 1px solid var(--mmc-line);
  color: var(--mmc-off); font: inherit; font-size: calc(11.5px * var(--mmc-type));
}
.mmc-compiled-rail:hover { color: var(--mmc-text); }
.mmc-compiled-rail:focus-visible {
  outline: 1px solid var(--mmc-accent); outline-offset: 3px; border-radius: 6px;
}
.mmc-compiled-title { flex: none; }
.mmc-compiled-rail svg {
  flex: none; transform: rotate(-90deg); transition: transform .14s ease;
}
.mmc-compiled.open .mmc-compiled-rail svg { transform: none; }
/* Which pass this is, and anything true of it the text does not say: a merged
   run, a prompt replaced by hand, a clip that generates nothing. */
.mmc-compiled-status {
  margin-left: auto; min-width: 0; overflow: hidden; white-space: nowrap;
  text-overflow: ellipsis; color: var(--mmc-off);
  font-size: calc(10px * var(--mmc-type)); letter-spacing: .09em; text-transform: uppercase;
}
.mmc-compiled.problem .mmc-compiled-status { color: var(--mmc-warn); }
/* Dimmed, never emptied, while a re-read is out: the panel re-reads on every
   keystroke, and replacing prose somebody is reading with a waiting state that
   often is worse than one stale word. */
.mmc-compiled.loading .mmc-compiled-doc { opacity: .55; }

.mmc-compiled-doc { display: none; }
/* Capped and scrolled — a node face is a fixed rectangle, and a twenty-line
   document opened inside one would push the render button off the bottom of it.
   A little taller than the box above it, because six sections is a document and
   four lines of one is a teaser; the wheel scrolls the rest (see keepScroll in dom.js),
   which on a graph canvas it otherwise would not. */
.mmc-compiled.open .mmc-compiled-doc {
  display: flex; flex-direction: column; gap: 11px;
  max-height: 220px; overflow-y: auto;
  /* The left inset is the accent rule's lane — see .mine below, which hangs
     into it. Without it the rule fell outside the scroll box and was clipped
     away, which took the panel's one mark with it. */
  padding: 11px 2px 2px 12px;
  user-select: text; cursor: default;
}
.mmc-editor-sheet-body .mmc-compiled.open .mmc-compiled-doc { max-height: 40vh; }

.mmc-compiled-block { display: flex; flex-direction: column; gap: 3px; }
/* The wire key, set as a wire key: the one monospaced thing in this pack, which
   is what says at a glance that this half of the panel is machine-facing and
   the box above it is not. Left in snake_case and not prettified — it is the
   field name the model is handed, and renaming it here would be inventing a
   second name for it. */
.mmc-compiled-key {
  display: flex; align-items: baseline; gap: 7px;
  color: var(--mmc-off); font-size: calc(10px * var(--mmc-type)); letter-spacing: .04em;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.mmc-compiled-value {
  margin: 0; color: var(--mmc-dim); font-size: calc(12.5px * var(--mmc-type)); line-height: 1.6;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
/* The one mark in here, on the one block that is yours. Everything above and
   below it is what the compiler added, which is the question the panel exists
   to answer — so it is answered with an accent rather than with a legend. */
.mmc-compiled-block.mine {
  border-left: 2px solid var(--mmc-accent); padding-left: 10px; margin-left: -12px;
}
.mmc-compiled-block.mine .mmc-compiled-value { color: var(--mmc-text); }
.mmc-compiled-mine {
  color: var(--mmc-accent); font-family: inherit; font-size: calc(10px * var(--mmc-type));
  letter-spacing: .06em; text-transform: uppercase;
}
.mmc-compiled-note, .mmc-compiled-empty {
  margin: 0; color: var(--mmc-off); font-size: calc(11.5px * var(--mmc-type)); line-height: 1.55;
}
.mmc-compiled-problem {
  margin: 0; color: var(--mmc-warn); font-size: calc(12.5px * var(--mmc-type)); line-height: 1.6;
}
/* Where the sections will be, while the first answer is outstanding. */
.mmc-compiled-bar {
  height: 9px; border-radius: 4px; background: var(--mmc-surface-2);
  animation: mmc-compiled-pulse 1.2s ease-in-out infinite;
}
@keyframes mmc-compiled-pulse { 0%, 100% { opacity: .45; } 50% { opacity: .9; } }
@media (prefers-reduced-motion: reduce) {
  .mmc-compiled-bar { animation: none; }
  .mmc-compiled-rail svg { transition: none; }
}
/* Dimmed with the box it belongs to: while a rewrite stands in for the prompt,
   neither of them is what gets queued. */
.mmc-prompt-fold.superseded > .mmc-compiled { opacity: .42; }

/* .mmc-ref, not .mmc-chip: the refiner's language chips own that name, and the
   two rules fighting over it is what once turned these gray. */
.mmc-ref {
  display: inline-block; padding: 1px 7px; margin: 0 1px; border-radius: 7px;
  background: color-mix(in srgb, var(--tag, var(--mmc-accent)) 14%, transparent);
  color: var(--tag, var(--mmc-accent));
  font-size: .92em; white-space: nowrap; user-select: all;
}
/* A name whose file is muted. The tag colour is what says "this is a picture in
   this shot", so a muted one gives it up and keeps only the shape: the sentence
   still reads, and the word no longer claims something the render is not doing.
   Struck through for the same reason a muted LoRA's name is. */
.mmc-ref.mmc-ref-off {
  background: var(--mmc-wash); color: var(--mmc-dim); text-decoration: line-through;
}

/* --- a choice left to the seed ----------------------------------------------
 *
 * {day|night} is one sentence that is several videos, and the number on the
 * node decides which. The box says so in the sentence itself (see
 * PromptBox.paintVariations): the braces and bars take the accent, so a group
 * reads as a group, and the alternatives this seed passes over fade to the
 * faint text colour, so what stands at full strength is the shot this render
 * makes. Highlights rather than spans, because a group is text the caret walks
 * through and edits — a highlight paints over text and owns none of it. Only
 * colour is set: the API allows little else, and little else is wanted. */
::highlight(mmc-alt-mark) { color: var(--mmc-accent); }
::highlight(mmc-alt-off) { color: var(--mmc-faint); }
/* The word that woke a cast member's plate, in their hue — the ring on the
   chip fills in the same hue, and this is where the sentence says why. An
   underline and not a colour: the word is prose, and prose stays the text
   colour; only the rule under it is theirs. */
::highlight(mmc-wake-0) { text-decoration: underline; text-decoration-color: var(--mmc-tag-0); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-1) { text-decoration: underline; text-decoration-color: var(--mmc-tag-1); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-2) { text-decoration: underline; text-decoration-color: var(--mmc-tag-2); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-3) { text-decoration: underline; text-decoration-color: var(--mmc-tag-3); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-4) { text-decoration: underline; text-decoration-color: var(--mmc-tag-4); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-5) { text-decoration: underline; text-decoration-color: var(--mmc-tag-5); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-6) { text-decoration: underline; text-decoration-color: var(--mmc-tag-6); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(mmc-wake-7) { text-decoration: underline; text-decoration-color: var(--mmc-tag-7); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }

/* --- a spoken line --------------------------------------------------------
 *
 * Deliberately not a .mmc-ref pill. A reference chip is a label: it stands in
 * for a file, and reading as a token is the whole of its job. A line of
 * dialogue is not a label for anything — it is words that are heard, sitting
 * inside a sentence about what is seen — so it gives the pill up and takes a
 * rule down its left edge instead. That mark is already in this pack, on
 * .mmc-compiled-block.mine, where it says "this part of the text is yours".
 * Here it says: this part is heard.
 *
 * Wrapping, unlike a handle: a line can be a sentence long, and a chip that
 * refused to break would push the box sideways. The rule draws once at the
 * start rather than on every fragment, which is what slicing already does.
 *
 * No ground behind it, and that is the whole of what was learned by looking at
 * it: a tint under a chip that wraps is drawn again on the continuation, and
 * the second block reads as a second line of dialogue. It also put two tinted
 * shapes in a box whose one tinted shape used to mean "a file is cited here".
 * The rule alone says everything the tint was saying, and says it once.
 */
.mmc-say {
  display: inline; padding-left: 7px; margin-right: 4px;
  border-left: 2px solid var(--tag, var(--mmc-accent));
  user-select: all;
}
/* A voice in the room and a voice over the picture are the same words and a
   different sound. A broken line is what that difference looks like. */
.mmc-say-over { border-left-style: dashed; }
/* Pressable, and saying so. Clicking the line reopens the menu on it, which is
   the only way to change who says it or how without deleting the whole thing
   and typing the quote again — so the chip claims the pointer the way a cast
   name does, and lifts under it. */
.mmc-say { cursor: pointer; }
.mmc-say:hover { background: color-mix(in srgb, var(--tag, var(--mmc-accent)) 12%, transparent); }
.mmc-say-who { color: var(--tag, var(--mmc-accent)); font-size: .92em; }
/* The two that are usually silent. Set as the micro-label this pack already
   uses for a mark on a block (see .mmc-compiled-mine), because that is what
   they are: not part of the sentence, and not competing with the words. */
.mmc-say-how, .mmc-say-lang {
  color: var(--mmc-faint); font-size: calc(9.5px * var(--mmc-type));
  letter-spacing: .07em; text-transform: uppercase; margin-left: 5px;
}
/* The words are the content of the chip and are set as such: the plain body
   colour, at the box's own size, inside the quotes that say they are spoken. */
.mmc-say-words { color: var(--mmc-strong); margin-left: 5px; }

/* Somebody's name, where clicking it opens them (see PromptBox's click handler
   and CreatorEditor.openCastMember). Inside a contenteditable the
   cursor is a caret by default, which says "text" about the one thing in the
   box that is not text — so the chip claims the pointer, and lifts under it,
   the way everything else in the pack that does something does. */
.mmc-prompt-castable .mmc-ref-cast { cursor: pointer; }
.mmc-prompt-castable .mmc-ref-cast:hover {
  background: color-mix(in srgb, var(--tag, var(--mmc-accent)) 26%, transparent);
}

/* --- @ mention menu ------------------------------------------------------- */
.mmc-mention {
  position: fixed; z-index: 1350; width: 330px; max-height: 300px; overflow-y: auto;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 14px;
  padding: 6px; box-shadow: 0 20px 50px var(--mmc-shadow);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
}
.mmc-mention.mmc-mention-catalog {
  display: flex; flex-direction: column; width: min(410px, calc(100vw - 16px));
  max-height: min(400px, calc(100dvh - 16px)); overflow: hidden; box-sizing: border-box;
}
.mmc-mention-categories {
  display: flex; flex: none; flex-wrap: wrap; gap: 6px;
  padding: 5px 5px 9px; border-bottom: 1px solid var(--mmc-line); margin-bottom: 5px;
}
.mmc-mention-categories .mmc-mention-category {
  min-height: 27px; padding: 4px 11px; border-radius: 999px;
  font-family: inherit; font-size: calc(12px * var(--mmc-type)); line-height: 1.3;
  border: 1px solid var(--mmc-line); color: var(--mmc-dim);
  background: var(--mmc-surface-2); cursor: pointer;
}
.mmc-mention-categories .mmc-mention-category:hover { color: var(--mmc-text); border-color: var(--mmc-line-2); }
.mmc-mention-categories .mmc-mention-category[aria-pressed="true"] {
  color: var(--mmc-accent); border-color: var(--mmc-accent); background: var(--mmc-surface-3);
}
.mmc-mention-category:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-mention-items { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.mmc-mention-catalog .mmc-mention-row { min-height: 50px; padding: 8px 9px; }
.mmc-mention-catalog .mmc-mention-thumb {
  width: calc(34px * var(--mmc-type)); height: calc(34px * var(--mmc-type));
}
.mmc-mention-head {
  color: var(--mmc-faint); font-size: calc(10px * var(--mmc-type)); letter-spacing: .09em; text-transform: uppercase;
  padding: 10px 10px 6px;
}
/* min-width:0 all the way down: a flex item defaults to min-content width, so
   without it a 90-character generated filename forces the row wider than the
   menu instead of ellipsizing. */
.mmc-mention-row {
  display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0;
  padding: 7px 8px; background: none; border: 1px solid transparent;
  border-radius: 10px; font-family: inherit; text-align: left; cursor: pointer;
  color: var(--mmc-text); overflow: hidden;
}
.mmc-mention-row[aria-selected="true"] { background: var(--mmc-surface-3); border-color: var(--mmc-wash-2); }
.mmc-mention-thumb {
  width: calc(30px * var(--mmc-type)); height: calc(30px * var(--mmc-type)); border-radius: 7px; object-fit: cover; flex: none;
  background: var(--mmc-surface-3); display: flex; align-items: center; justify-content: center;
  color: var(--mmc-dim); font-size: calc(13px * var(--mmc-type));
}
.mmc-mention-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.mmc-mention-handle {
  color: var(--tag, var(--mmc-accent)); font-size: calc(14px * var(--mmc-type));
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mmc-mention-sub {
  color: var(--mmc-faint); font-size: calc(11px * var(--mmc-type)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mmc-mention-empty { color: var(--mmc-faint); font-size: calc(13px * var(--mmc-type)); padding: 14px 10px; }

.mmc-prompt-replaceable .mmc-ref { cursor: pointer; }
.mmc-prompt-replaceable .mmc-ref:hover {
  background: color-mix(in srgb, var(--tag, var(--mmc-accent)) 26%, transparent);
}
/* A missing connection is still an ordinary selectable tag. An inset outline
   adds no width, so connection changes cannot move the chip under a press. */
.mmc-ref.mmc-ref-missing,
.mmc-say-speaker.mmc-ref-missing,
.mmc-compiled-tag.mmc-ref-missing,
.mmc-prompt-castable .mmc-ref.mmc-ref-missing:hover,
.mmc-prompt-replaceable .mmc-ref.mmc-ref-missing:hover,
.mmc-compiled-tag.mmc-ref-missing:hover {
  background: transparent; color: var(--mmc-text);
  box-shadow: inset 0 0 0 1px var(--mmc-warn); text-decoration: none;
}
.mmc-compiled-tag.mmc-ref-missing:focus-visible { outline-color: var(--mmc-warn); }
.mmc-say-speaker { border-radius: 7px; }
.mmc-mention.mmc-handle-replace {
  display: flex; flex-direction: column; width: min(540px, calc(100vw - 16px));
  height: min(840px, calc(100vh - 16px));
  max-height: min(920px, calc(100vh - 16px)); overflow: hidden; gap: 5px; box-sizing: border-box;
}
.mmc-handle-replace > .mmc-mention-head, .mmc-handle-search,
.mmc-handle-scope, .mmc-handle-note { flex: none; }
.mmc-handle-search {
  display: flex; align-items: center; gap: 6px; margin: 0 7px;
  border: 1px solid var(--mmc-line); border-radius: 9px; background: var(--mmc-surface-3);
}
.mmc-handle-prefix { color: var(--mmc-off); padding-left: 10px; font-size: calc(15px * var(--mmc-type)); }
.mmc-handle-search .mmc-say-field { min-width: 0; border: 0; background: transparent; padding: 8px 6px; }
.mmc-handle-search:focus-within { border-color: var(--mmc-blue); }
.mmc-handle-scope { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 7px; }
.mmc-handle-scope [aria-pressed="true"] {
  border-color: var(--mmc-accent); color: var(--mmc-accent); background: var(--mmc-surface-2);
}
.mmc-handle-note { padding: 0 9px 4px; white-space: normal; }
.mmc-handle-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.mmc-handle-choice {
  margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
  font-family: inherit; text-align: left; cursor: pointer;
}
.mmc-handle-choice:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-handle-actions {
  display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px;
  border-top: 1px solid var(--mmc-line); padding: 8px 4px 3px; flex: none;
}
.mmc-handle-edit { margin-right: auto; }
.mmc-handle-apply { border-color: var(--mmc-accent); color: var(--mmc-accent); }
.mmc-handle-apply:disabled { opacity: .4; cursor: default; }

/* --- the quote menu's own rows ---------------------------------------------
 *
 * The same rows, answering a different kind of question. Everywhere else in
 * this menu a row is a result — a file, a person, a look — and choosing one
 * puts it in the sentence. Here a row is a setting, and one of them is already
 * in force, so the list has to be able to say which. That mark is the only
 * thing these rows add.
 */
/* The mark, and only the mark. Recolouring the name to the accent was the
   first try and it took a person's tag colour off them — that colour is who
   they are everywhere else in this pack, and a row that changes it to say
   "chosen" is answering a different question from the one it was asked. */
.mmc-say-row[aria-checked="true"]::after {
  content: "✓"; color: var(--mmc-accent); font-size: calc(12px * var(--mmc-type));
  flex: none; padding-right: 2px;
}
/* What Enter would write, under the two answers it would write it from.
   A readout that happens to be pressable rather than three more rows: they are
   not alternatives to Spoken, they are what Spoken currently means. */
.mmc-say-bar {
  display: flex; align-items: center; gap: 5px; flex-wrap: wrap;
  margin: 4px 2px 0; padding: 8px 6px 2px; border-top: 1px solid var(--mmc-line);
}
.mmc-say-dial {
  padding: 3px 9px; border-radius: 7px; border: 1px solid var(--mmc-line);
  background: var(--mmc-surface-3); color: var(--mmc-dim);
  font-family: inherit; font-size: calc(11px * var(--mmc-type));
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
}
.mmc-say-dial.wide { color: var(--mmc-text); max-width: 150px; }
.mmc-say-dial:hover { background: var(--mmc-wash); color: var(--mmc-text); }
.mmc-say-dial:focus-visible { outline: none; border-color: var(--mmc-blue); }
.mmc-say-more { color: var(--mmc-faint); font-size: calc(14px * var(--mmc-type)); margin-left: auto; }
/* Describing a voice is casting one, so the menu becomes the one field that
   asks. Nothing else is left in it: there is no list any more, only a question. */
.mmc-say-ask { display: flex; flex-direction: column; gap: 6px; padding: 2px 8px 8px; }
/* Deeper than the card it sits in, and outlined. On the menu's own surface it
   was neither, and a line of text with no edge to it reads as something being
   shown rather than something to type in — which is the one thing this field
   has to say. */
.mmc-say-field {
  width: 100%; padding: 9px 11px; border-radius: 9px;
  border: 1px solid var(--mmc-wash-2); background: var(--mmc-surface-3);
  color: var(--mmc-text); font-family: inherit; font-size: calc(13.5px * var(--mmc-type));
}
.mmc-say-field::placeholder { color: var(--mmc-off); }
.mmc-say-field:focus { outline: none; border-color: var(--mmc-blue); background: var(--mmc-surface-2); }
.mmc-say-field::selection { background: color-mix(in srgb, var(--mmc-blue) 40%, transparent); }
.mmc-say-ask .mmc-mention-sub { white-space: normal; }
.mmc-say-row .mmc-mention-sub { white-space: normal; }
.mmc-say-row { align-items: flex-start; }
.mmc-say-row .mmc-mention-thumb { margin-top: 1px; }
/* A word on its own still starts where the words beside a tile do, so the two
   kinds of list read as one menu rather than as two left edges. */
.mmc-say-bare { padding-left: 18px; }

/* --- the / menu's own rows -------------------------------------------------
 *
 * The same menu with a layer over it. A source row is not a thing you can cite
 * — it is the question of where a thing comes from — so it reads as a heading
 * you can press rather than as a result: the name in the body colour instead of
 * a handle's, and a chevron saying the list goes on behind it.
 */
.mmc-mention-branch .mmc-mention-handle { color: var(--mmc-text); }
/* A look's row is the descriptor, not a handle — it has no name until it is
   cast, so the tag colour every other row wears would be a promise about a
   thing that does not exist yet. Its frame is the picture beside it, and the
   rest of the descriptor is the second line. */
.mmc-mention-style .mmc-mention-handle { color: var(--mmc-text); font-size: calc(13px * var(--mmc-type)); }
.mmc-mention-style .mmc-mention-thumb { object-fit: cover; }
.mmc-mention-glyph { color: var(--mmc-dim); }
.mmc-mention-more { color: var(--mmc-faint); font-size: calc(15px * var(--mmc-type)); flex: none; padding-right: 2px; }
/* The way back, above the narrowed list and reading as the thing it undoes.
   Full width so it is a bar rather than a fourth row in the results. */
.mmc-mention-back {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 6px 10px; margin-bottom: 2px; background: none; border: 0;
  border-bottom: 1px solid var(--mmc-line); border-radius: 0;
  color: var(--mmc-faint); font-family: inherit; font-size: calc(11px * var(--mmc-type)); text-align: left; cursor: pointer;
}
.mmc-mention-back:hover { color: var(--mmc-text); }

.mmc-pills { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.mmc-pill {
  display: flex; align-items: center; gap: 7px; height: var(--mmc-pill-h); padding: 0 14px;
  border-radius: 19px; background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  color: var(--mmc-text); font-size: calc(13px * var(--mmc-type)); font-family: inherit; cursor: pointer;
  white-space: nowrap; transition: background .12s ease;
}
/* A pill that names something with a name of its own — a look off the atlas,
   a guide file — is cut at a hand's width; the title carries the whole of it.
   Without this a look's lead ("Claymation animation with thumbprint ridges
   visible across every surface…") is a pill the width of the node. */
.mmc-pill-clip { max-width: 26ch; overflow: hidden; text-overflow: ellipsis; }
/* A pill for something this machine has not set up — the DLSS 5 refiner
   without its weights. Still pressable: the popover says what is missing. */
.mmc-pill-unready { opacity: 0.6; }
.mmc-pill:hover:not(:disabled) { background: var(--mmc-surface-3); }
.mmc-pill:disabled { cursor: not-allowed; color: var(--mmc-off); }
.mmc-pill svg { width: 16px; height: 16px; stroke: currentColor; fill: none;
  stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.mmc-pill.mmc-clear-compact {
  box-sizing: border-box; display: inline-flex; flex-direction: row; align-items: center; justify-content: center;
  flex: 0 0 auto; width: auto; max-width: 100%; height: 26px; min-height: 26px; gap: 5px;
  padding: 0 9px; border-radius: 999px; font-size: calc(11px * var(--mmc-type)); line-height: 1.2;
}
.mmc-clear-compact .mmc-clear-icon {
  display: inline-flex; align-items: center; justify-content: center; width: 13px; height: 13px; flex: 0 0 13px;
}
.mmc-clear-compact .mmc-clear-icon svg { display: block; width: 13px; height: 13px; }
.mmc-clear-compact.armed { color: var(--mmc-bad); border-color: var(--mmc-bad); }
.mmc-clear-compact:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-pill-sub { color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); }
/* The pill that leads a piece's row: which architecture renders it. No fill and
   no accent — both are taken, and neither is what this says. A model is a name,
   not a state, so the only mark it gets is the weight a name is set in. That is
   enough to make the row read as "MiniMax H3: these frames, this long, this
   canvas" rather than as five equal settings. */
.mmc-pill-model .mmc-model-name { color: var(--mmc-strong); font-weight: 500; }
.mmc-pill-group { gap: 0; padding: 0 6px; }
/* Several closely related controls in one pill, divided by hairlines — the two
   ends of the shot, the canvas and its short edge, the sampler and its
   scheduler, Spectrum and its blend. Two loose pills read as two unrelated
   features; one pill with a divider through it says they are two halves of one
   setting.

   The body is the turbo switch's quality stops (styles/timeline.js), declaration
   for declaration, with as many segments as the control has answers. That pill
   is the prototype and it keeps its own rules: it was right before there was a
   general one, and anything here that drifted from it would be a second opinion
   about a question already settled. What is added below is only what a segment
   that is not one of three stops still needs — a disabled state, a focus ring
   the clipped corners cannot cut, and room for a stepper.

   Not .mmc-seg: that name is taken twice already — the LoRA card's tri-state
   and the trim editor's track switch (styles/loras.js, styles/overlays.js) —
   and both of those are the *container* of a segmented control, bordered and
   rounded. Both load after this file, so a segment wearing that name was drawn
   as a pill inside the pill. */
.mmc-pill-set { gap: 0; padding: 0; overflow: hidden; }
.mmc-pill-seg {
  display: flex; align-items: center; gap: 5px; height: 100%; padding: 0 12px;
  background: none; border: 0; border-left: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-size: calc(13px * var(--mmc-type)); font-family: inherit; cursor: pointer;
}
.mmc-pill-seg:first-child { border-left: 0; }
.mmc-pill-seg:hover { color: var(--mmc-text); }
.mmc-pill-seg[aria-pressed="true"], .mmc-pill-seg.accel-on {
  background: color-mix(in srgb, var(--mmc-role-motion) 14%, transparent); color: var(--mmc-role-motion);
}
.mmc-pill-seg[aria-pressed="true"] .mmc-pill-sub, .mmc-pill-seg.accel-on .mmc-pill-sub {
  color: color-mix(in srgb, var(--mmc-role-motion) 75%, transparent);
}
/* Lit, a stepper lights through — the rule .mmc-pill.accel-on already follows. */
.mmc-pill-seg.accel-on .mmc-step:not(:disabled) { color: inherit; }
.mmc-pill-seg:disabled { color: var(--mmc-off); cursor: not-allowed; }
/* The set clips its corners, so a ring drawn outside a segment is cut in half.
   Inset, and it stays a ring. */
.mmc-pill-seg:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
/* A stepper as a segment: the +/- sit as tight against the divider as they do
   against a standalone group's edge. */
.mmc-pill-seg-group { padding: 0 4px; gap: 0; }
/* The duration pill's tail: how long the reference this shot is generated
   against runs, and one click to land the card on it. Divided off like a
   segment, because it answers a different question from the stepper beside it —
   that one sets a length, this one reports one. Agreement wears the same place
   and the same divider with no affordance at all: there is nothing to press
   when the two lengths already agree. */
.mmc-dur-match, .mmc-dur-match.on {
  display: flex; align-items: center; gap: 6px; height: 100%; margin-left: 6px; padding: 0 10px;
  background: none; border: 0; border-left: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-family: inherit; font-size: calc(12px * var(--mmc-type));
  white-space: nowrap;
}
.mmc-dur-match { cursor: pointer; }
.mmc-dur-match:hover { color: var(--mmc-text); }
.mmc-dur-match:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
.mmc-dur-match.on { color: var(--mmc-off); cursor: default; }
/* Reference length and the model's nearest match live outside the action, so
   reading them never looks like changing the reference. The existing pill
   stays its usual height; only a narrow row wraps its tail. */
.mmc-duration-control {
  display: flex; flex-direction: column; align-items: flex-start; gap: 4px;
  min-width: 0; max-width: 100%;
}
/* The readout is a second line, not part of the neighboring pills' vertical
   measure. Align the controls' top line when this wrapper is present; rows
   without a readout keep their existing centered alignment. */
.mmc-pills:has(> .mmc-duration-control) { align-items: flex-start; }
.mmc-duration-control > .mmc-pill {
  max-width: 100%; box-sizing: border-box; height: auto;
  min-height: var(--mmc-pill-h); flex-wrap: wrap;
}
.mmc-duration-control .mmc-dur-match {
  min-height: calc(var(--mmc-pill-h) - 2px); height: auto; align-self: stretch;
  max-width: 100%; white-space: normal; overflow-wrap: anywhere;
}
.mmc-duration-match-info {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px;
  max-width: min(100%, 42ch); min-width: 0; padding: 0 8px; box-sizing: border-box;
  color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type)); line-height: 1.35;
}
.mmc-duration-match-reference, .mmc-duration-match-target {
  min-width: 0; overflow-wrap: anywhere;
}
.mmc-duration-match-target { color: var(--mmc-text); }
/* The duration group's other tail: the switch that hands the length to the
   model. Same shape as the match above — a word behind a hairline at the end of
   the group — because it is the same slot answering the same question. It is a
   switch rather than a readout, so it lights in the accent when it is the one
   deciding, and the seconds beside it go dim and grow a "~" to match. */
.mmc-dur-auto {
  display: flex; align-items: center; height: 100%; margin-left: 6px; padding: 0 10px;
  background: none; border: 0; border-left: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-family: inherit; font-size: calc(12px * var(--mmc-type));
  white-space: nowrap; cursor: pointer;
}
.mmc-dur-auto:hover { color: var(--mmc-text); }
.mmc-dur-auto:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: -2px; }
.mmc-dur-auto.on { color: var(--mmc-accent); }
.mmc-step {
  background: none; border: 0; color: var(--mmc-text); cursor: pointer;
  font-size: calc(16px * var(--mmc-type)); width: calc(26px * var(--mmc-type)); height: calc(36px * var(--mmc-type)); font-family: inherit;
}
.mmc-step:disabled { color: var(--mmc-off); cursor: not-allowed; }
.mmc-step-value {
  align-self: stretch; padding: 0 3px; border: 0; background: none;
  color: inherit; font: inherit; cursor: pointer;
}
.mmc-step-value:hover { color: var(--mmc-accent); }
.mmc-step-preset-controls { display: flex; align-items: center; gap: 8px; }
.mmc-step-preset-controls + .mmc-step-preset-controls { margin-top: 8px; }
.mmc-step-preset-controls input {
  width: 64px; padding: 6px 8px; box-sizing: border-box;
  background: var(--mmc-bg); color: var(--mmc-text); font: inherit;
  border: 1px solid var(--mmc-line); border-radius: 8px;
}
.mmc-step-presets button[aria-pressed="true"],
.mmc-step-presets button[aria-checked="true"],
.mmc-official-sigmas { color: var(--mmc-accent); border-color: currentColor; }
/* No text-transform: the socket name has to read exactly as it does on the
   input, and 'model_fl2va' uppercased is not the name of anything. */
/* The row's tail: the route badge and the pills that say what this shot belongs
   to. Held against the far end of a row that fits, and wrapped as one thing by a
   row that does not — see CreatorEditor.renderPills. The auto margin is on the
   group rather than on the badge for exactly that: an auto margin on a bare
   badge is inherited by the line it happens to wrap onto, which is how a lone
   Timeline pill ended up alone against the right edge of the fullscreen card. */
.mmc-pills-tail {
  display: flex; align-items: center; gap: 8px; margin-left: auto;
  /* And if the tail alone outgrows the row, it breaks inside itself rather than
     off the edge of the card. */
  flex-wrap: wrap;
}
/* The route badge. A readout rather than a control, but it stands in the pill
   row and takes the row's height — padding-sized, it was two-thirds as tall as
   everything beside it, which read as a fragment of the row rather than the end
   of it. Transparent, so height is all it borrows. */
.mmc-mode {
  font-size: calc(11px * var(--mmc-type)); letter-spacing: .04em; color: var(--mmc-dim);
  display: flex; align-items: center; gap: 6px; height: var(--mmc-pill-h);
  background: none; border: 1px solid transparent; border-radius: 19px;
  padding: 0 12px; font-family: inherit; box-sizing: border-box;
}
/* Only the clickable form gets affordances — as a span it is a plain readout. */
button.mmc-mode { cursor: pointer; }
button.mmc-mode:hover { background: var(--mmc-surface-2); border-color: var(--mmc-line); }
.mmc-mode.pinned { border-color: var(--mmc-line); background: var(--mmc-surface-2); }
.mmc-mode b { color: var(--mmc-accent); font-weight: 600; }
.mmc-pin {
  font-size: calc(10px * var(--mmc-type)); letter-spacing: .06em; text-transform: uppercase;
  color: var(--mmc-accent); border: 1px solid currentColor; border-radius: 8px;
  padding: 0 5px; opacity: .8;
}
.mmc-warn { color: var(--mmc-warn); font-size: calc(12px * var(--mmc-type)); }

`;
