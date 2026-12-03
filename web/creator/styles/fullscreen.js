// The fullscreen editor's shell, its two views, and the caps it lifts off the
// body inside it.
// No backticks or ${} anywhere in the CSS: each chunk is one template literal.
export const css = `
/* --- the shell ------------------------------------------------------------ */
/*
 * Fixed over everything, including ComfyUI's own chrome: this is a way of
 * working, not a panel docked into somebody else's layout. Below the pack's own
 * modals (1400 and up, see dom.js) because the picker, the preset library and
 * the LoRA sheets all open *from* here and have to land on top of it.
 */
.mmc-fs {
  position: fixed; inset: 0; z-index: 1200;
  display: flex; flex-direction: column;
  background: var(--mmc-bg); color: var(--mmc-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
}

/* Everything ComfyUI's menu used to hold that this still needs, which is less
   than it sounds: the piece's name, the project chooser, and the way back.
   Gallery and Settings are already in the body's rail and are not repeated. */
.mmc-fs-bar {
  flex: none; min-height: 54px; display: flex; align-items: center; gap: 12px;
  padding: 0 18px; border-bottom: 1px solid var(--mmc-line);
}
.mmc-fs-mark {
  display: flex; align-items: center; gap: 9px;
  font-size: calc(13px * var(--mmc-type)); font-weight: 600; letter-spacing: .01em;
  /* A button now — it drops the destinations — but it reads as the wordmark it
     always was until pointed at. The caret is the standing hint. */
  background: none; border: 0; cursor: pointer; padding: 5px 8px; margin-left: -8px;
  border-radius: 10px; color: var(--mmc-text); font-family: inherit;
}
.mmc-fs-mark:hover { background: var(--mmc-surface); }
.mmc-fs-caret { display: flex; }
/* Both classes, or the accent rule two lines down wins the tie and the caret
   comes out amber — it is a hint, not the accent. */
.mmc-fs-mark .mmc-fs-caret svg { stroke: var(--mmc-off); }
.mmc-fs-mark:hover .mmc-fs-caret svg { stroke: var(--mmc-dim); }
/* The mark is artwork, not a glyph — it brings its own fills and its own
   ground — so it is exempt from the stroke rule the rest of the bar's icons
   take. Clipped rather than trusted to its own rounded rect: a tile with a
   1px light seam along one edge is what an un-antialiased corner looks like. */
.mmc-fs-logo {
  display: flex; flex: none; width: 22px; height: 22px;
  border-radius: 7px; overflow: hidden;
}
.mmc-fs-mark svg { stroke: var(--mmc-accent); fill: none; stroke-width: 1.6; }
.mmc-fs-logo svg { stroke: none; fill: initial; stroke-width: initial; display: block; }
.mmc-fs-slash { color: var(--mmc-off); }
/* Which family the piece renders with. The one thing in the bar that changes
   while you work, so it reads a step brighter than the node's name behind it. */
.mmc-fs-family {
  font-size: calc(13px * var(--mmc-type)); color: var(--mmc-text);
}
/* The node's title, which is the piece's name — see fullscreen.js on why this
   pack does not store a second one, and why the group is hidden until there
   is one. */
.mmc-fs-piece-group { display: none; align-items: center; gap: 8px; }
.mmc-fs-piece-group.on { display: flex; }
.mmc-fs-piece { font-size: calc(13px * var(--mmc-type)); color: var(--mmc-dim); }
.mmc-fs-gap { flex: 1; }

:is(.mmc-fs-exit, .mmc-fs-project-back, .mmc-fs-project-select) {
  display: flex; align-items: center; gap: 7px; height: calc(30px * var(--mmc-type)); padding: 0 11px;
  border-radius: 15px; background: none; border: 1px solid transparent;
  color: var(--mmc-dim); font-size: calc(12px * var(--mmc-type)); font-family: inherit; cursor: pointer;
}
:is(.mmc-fs-exit, .mmc-fs-project-back, .mmc-fs-project-select):hover { background: var(--mmc-surface-2); border-color: var(--mmc-line); color: var(--mmc-text); }
:is(.mmc-fs-exit, .mmc-fs-project-select) svg { stroke: currentColor; fill: none; stroke-width: 1.6; }
.mmc-fs-project-back[hidden], .mmc-fs-project-select[hidden] { display: none; }
.mmc-fs-project-select:disabled { opacity: .5; cursor: wait; }
.mmc-fs-project-select { white-space: nowrap; }
.mmc-fs-project-select:focus-visible { outline: 1px solid var(--mmc-accent); }
.mmc-fs-video-busy .mmc-fs-video-action { display: none; }
.mmc-fs-video-action {
  cursor: pointer; color: var(--mmc-text);
  border-color: color-mix(in srgb, var(--mmc-accent) 34%, var(--mmc-line));
}
.mmc-fs-video-action:hover, .mmc-fs-video-action:focus-visible { border-color: var(--mmc-accent); color: var(--mmc-accent); }
.mmc-fs-project-back .mmc-fs-back-arrow { display: inline; font-size: 15px; }

/* --- the desk ------------------------------------------------------------- */
/*
 * Three regions used to be three stripes, divided edge to edge by hairlines and
 * all weighted the same — a window with no place to start reading. They are
 * cards on a ground now, and only one of them is raised: the shot you are
 * writing. The pre-stage is upstream of it and the picture is downstream, and
 * both sit *on* the ground rather than beside the work as equals.
 */
.mmc-fs-body {
  flex: 1; display: flex; justify-content: center;
  min-height: 0; gap: 14px; padding: 14px;
  /* Panned rather than clipped once even the floors do not fit. */
  overflow: auto hidden;
  /* The panels stay centred instead of stretching into three
     columns of controls with a few hundred pixels of nothing distributed
     somewhere inside each: into the writing well, which made it a black box the
     height of the screen, or under the last row, which made it a hole above
     Render. Neither is a place for slack. Sized to their contents and centred,
     the slack is the ground the cards sit on and it reads as room rather than as
     something missing. */
  align-items: center;
}

/* The desk: the pre-stage card and the shot card, as one object on the ground.
 *
 * It exists for their height. Beside the reel they were three siblings on a
 * centred line, and a centred line gives every card the height of its own
 * contents — so the step before the shot ended somewhere up the side of the
 * shot, two cards of different lengths with no shared edge, which is what made
 * the desk read as debris rather than as a row. Stretching them against the
 * body would have been worse: the body is the window, so both cards would run
 * its full height with the slack falling inside them, under Render.
 *
 * Wrapped, the line they stretch against is this one, and it is only as tall as
 * the taller of them. Same top, same bottom, and the shorter card carries the
 * difference as room at its foot rather than as a ragged edge.
 */
.mmc-fs-desk {
  display: flex; align-items: stretch; gap: 14px;
  flex: 0 1 auto; min-width: 0; min-height: 0; max-height: 100%;
}
/* And the difference goes above the button, not below it. Both cards end in the
   one thing that runs them, so on a shared bottom edge the two buttons are a
   line — slack left under the shorter one would have hung its Render still in
   the middle of a card with a hole beneath it. */
.mmc-fs .mmc-fs-runrow { margin-top: auto; }

/* The column the body lives in. A measure rather than a share of the window: a
   prompt line that runs the full width of a 32-inch screen is a prompt nobody
   can read back. Wider than it was, because a rail of eleven labelled tools and
   a row of pills were being wrapped into three rows to leave room for a dock
   that, before the first render, has one rectangle in it. */
.mmc-fs-col {
  --mmc-fs-col-measure: clamp(600px, 40vw, 820px);
  width: var(--mmc-fs-col-measure); display: flex; flex-direction: column;
  /* Shrinkable, down to a floor. The measure is what the column wants; on a
     window with no room for all three regions at once it is the picture that was
     paying for it, squeezed to a thumbnail beside two cards at full size. */
  flex: 0 1 auto; min-width: 500px;
  min-height: 0; max-height: 100%; border-radius: 22px;
  background: var(--mmc-surface); border: 1px solid var(--mmc-line);
}
/* Use spare desktop width once the reel has reached its cap. The reserve
   covers the 860px reel, its padding, the body gutters and the desk gap. */
@media (min-width: 1161px) {
  .mmc-fs .mmc-fs-desk:not(:has(> .mmc-fs-pre.on)) > .mmc-fs-col {
    width: max(var(--mmc-fs-col-measure), min(900px, calc(100vw - 940px)));
  }
}
/* The wrapper between the card and the body it is showing. It exists so the
   step change has something stable to turn — the body itself is replaced by the
   swap — and it is otherwise nothing: a column the same shape as the one it
   replaced in the layout. See turnTo() in fullscreen.js. */
.mmc-fs-face { display: flex; flex-direction: column; flex: 0 1 auto; min-height: 0; }
/* As tall as the body in it, up to the height of the window — past that the body
   scrolls inside the card (see the overflow rule below) and Render, which is not
   part of it, stays where it is. */
.mmc-fs-face > .mmc-root { flex: 0 1 auto; min-height: 0; }
/* The card's inset. On the body that draws the furniture, never on the wrapper
   around it: a Creator's body is a .mmc-root.hosting whose only job is to hold
   the shot's own .mmc-root, and padding put on both is the inset twice. */
.mmc-fs .mmc-root:not(.hosting) { padding: 16px 16px 6px; }

/* The PreStage's column, absent unless one is paired and the desk is showing.
   Narrower than the Creator's because the node is — four tools, a prompt, a
   checkpoint.

   A card, like the shot's, and that is the change: its rail, its writing well,
   its pills and its sampler row used to sit loose on the ground with nothing
   round them, so the desk opened on four unrelated groups of controls to the
   left of a card rather than on one step before another. Unraised — the ground
   colour with an edge, where the shot is lifted onto a surface — because it is
   still the step before this one and must not read as its equal. */
.mmc-fs-pre {
  display: none; width: clamp(360px, 24vw, 460px); flex-direction: column;
  flex: 0 1 auto; min-width: 340px;
  min-height: 0; max-height: 100%; border-radius: 22px;
  background: var(--mmc-tint); border: 1px solid var(--mmc-line);
  overflow: hidden auto; scrollbar-width: thin;
}
.mmc-fs-pre.on { display: flex; }
.mmc-fs-desk-split { display: none; }
@media (min-width: 901px) {
  .mmc-fs:not(.mmc-fs-project-home) .mmc-fs-desk.paired {
    --mmc-fs-pre-default: clamp(360px, 24vw, 460px);
    --mmc-fs-strip-default: clamp(600px, 40vw, 820px);
    --mmc-fs-strip-min: 500px;
    --mmc-fs-split-hit: 24px;
    width: min(100%, calc(var(--mmc-fs-pre-default) + var(--mmc-fs-strip-default) + var(--mmc-fs-split-hit)));
    min-width: calc(340px + var(--mmc-fs-strip-min) + var(--mmc-fs-split-hit));
    column-gap: 0;
  }
  .mmc-fs:not(.mmc-fs-project-home) .mmc-fs-desk.paired > .mmc-fs-pre {
    box-sizing: border-box;
    flex: 0 0 auto;
    width: clamp(340px, var(--mmc-fs-pre-width, var(--mmc-fs-pre-default)),
      calc(100% - var(--mmc-fs-strip-min) - var(--mmc-fs-split-hit)));
  }
  .mmc-fs:not(.mmc-fs-project-home) .mmc-fs-desk.paired > .mmc-fs-col {
    box-sizing: border-box;
    flex: 1 1 0;
    min-width: var(--mmc-fs-strip-min);
    width: auto;
  }
  .mmc-fs:not(.mmc-fs-project-home) .mmc-fs-desk.paired > .mmc-fs-desk-split {
    display: block;
    flex: 0 0 var(--mmc-fs-split-hit);
    position: relative;
    cursor: col-resize;
    touch-action: none;
    border-radius: 5px;
  }
  .mmc-fs-desk-split::before {
    content: "";
    position: absolute;
    inset-block: 10px;
    inset-inline-start: calc(50% - .5px);
    width: 1px;
    background: var(--mmc-line-2);
  }
  .mmc-fs-desk-split:is(:hover, :focus-visible, .dragging)::before {
    background: var(--mmc-accent);
    box-shadow: 0 0 7px color-mix(in srgb, var(--mmc-accent) 40%, transparent);
  }
  .mmc-fs-desk-split:focus-visible {
    outline: 1px solid var(--mmc-accent);
    outline-offset: -4px;
  }
}
.mmc-fs-pre > .mmc-prestage-host,
.mmc-fs .mmc-fs-pre > .mmc-prestage-host > .mmc-prestage {
  flex: 1 0 auto; height: auto; overflow: visible;
}
/* The paired shot can be taller than the still. Give that extra height to
   the editable field; long text scrolls within the field as usual. */
.mmc-fs .mmc-fs-pre .mmc-prestage > .mmc-panel,
.mmc-fs .mmc-fs-pre .mmc-prestage .mmc-well > .mmc-refined,
.mmc-fs .mmc-fs-pre .mmc-prestage .mmc-refined > .mmc-refined-result {
  flex: 1 0 auto;
}
.mmc-fs .mmc-fs-pre .mmc-prestage .mmc-well .mmc-prompt {
  contain: size; max-height: none;
}

/* --- what each column is -------------------------------------------------- */
/*
 * Both faces on the desk are built out of the same parts — the same rail, the
 * same writing well, the same pills — so the first thing the eye met on the
 * left was a second copy of the toolbar it was already reading on the right,
 * and nothing on screen said which node either belonged to. A name at the top
 * of each column is the whole fix, and it is the structure talking: left to
 * right the desk is pre-stage, then shot, then the picture they make.
 *
 * Set apart from the body under it rather than boxed: this labels a column, it
 * is not a control, and it must not read as the first row of the rail below.
 */
.mmc-fs-head {
  flex: none; padding: 15px 18px 3px;
  font-size: calc(11px * var(--mmc-type)); font-weight: 600; letter-spacing: .14em; text-transform: uppercase;
  color: var(--mmc-off);
}
.mmc-fs-col:has(> .mmc-fs-face > .mmc-root > .mmc-project-strip) > .mmc-fs-head { display: none; }
.mmc-fs .mmc-root.hosting > .mmc-project-strip { padding: 16px 16px 0; }
/* Quieter than the shot beside it, in the two ways a column can be quieter:
   smaller tools and less contrast. Nothing is hidden — this is still the node's
   whole face — it just stops competing for the eye. */
.mmc-fs-pre { --mmc-tool-tile: 42px; }
.mmc-fs-pre .mmc-tool-icon { border-radius: 11px; }
.mmc-fs-pre .mmc-tool { font-size: 11px; }
.mmc-fs-pre .mmc-tool svg { width: 18px; height: 18px; }
.mmc-fs-pre .mmc-root { opacity: .82; transition: opacity .15s ease; }
.mmc-fs-pre:hover .mmc-root, .mmc-fs-pre:focus-within .mmc-root { opacity: 1; }

/* --- the writing well ----------------------------------------------------- */
/*
 * The one recessed surface in the room. Everything else in the shell is raised
 * off the ground; the box you type into is cut into it, so the eye lands there
 * first without anything having to be coloured or outlined to say so. It is the
 * same panel the node face draws — only the elevation is reversed.
 */
.mmc-fs .mmc-panel {
  background: var(--mmc-bg);
  border-color: var(--mmc-scrim-2);
  box-shadow: inset 0 1px 2px var(--mmc-shadow);
  padding: 16px;
}
/* A page rather than a field: this is the one surface in the pack that holds
   paragraphs, and on a screen it can afford the measure to show them.

   The node's ten-line cap comes off at the foot of this file, with the other
   bounds a face needs and a window does not. */
.mmc-fs .mmc-prompt { font-size: calc(16px * var(--mmc-type)); line-height: 1.62; }

/* A page to start on, and no more. The well used to be whatever was left of a
   full-height column, which on a desk-sized screen is five hundred pixels of
   empty box with a placeholder in one corner of it. This is a writing surface
   with room for a paragraph; it grows with what is typed into it, up to the cap
   at the foot of this file, and the card grows with it. */
.mmc-fs .mmc-panel { flex: none; }
.mmc-fs .mmc-prompt { min-height: 220px; }
/* And once the card outgrows the window — a cast, a shelf of references and a
   long prompt will — the body scrolls inside it rather than being cut off by the
   overflow the node face needs. Render is outside the body, so it stays put. */
.mmc-fs .mmc-root:not(.hosting) { overflow-y: auto; }

/* Smaller tiles than the node face draws. On a node the rail is most of the
   width and 56px is the only size that reads; in a column with a picture beside
   it, eleven of them wrapped to a second row and the shelf of tools became the
   tallest thing above the writing. */
.mmc-fs { --mmc-tool-tile: 48px; }
.mmc-fs .mmc-tool-icon { border-radius: 13px; }
.mmc-fs .mmc-tool svg { width: 20px; height: 20px; }
/*
 * Eleven labelled tools do not fit a column narrow enough to read a prompt back
 * in, so the rail wraps here whatever the tile size — and everything that went
 * wrong with it went wrong in the wrapping.
 *
 * It is a grid, not a wrapping row. Two things follow, and both were the bug.
 * The track is fixed, so the tools sit on one set of columns instead of each
 * row spacing its own contents out to whatever it happened to hold — a row of
 * eight and a row of three, spread by a gap, share no vertical line at all.
 * And the clusters are set to display:contents, so the rail wraps by tool rather
 * than by cluster: the machine's three used to be one unbreakable block that
 * fell to a line of its own the moment the column narrowed, leaving a hole
 * across the end of the row above it.
 *
 * The track is a column rather than a tile with a gap beside it, because the
 * tile is the narrowest part of a tool: "Add image" is half again as wide as
 * the square above it, so a gap that looked right under the icons left the
 * labels a hair apart and the row read as one run of prose with pictures over
 * it. A column wide enough for the words spaces the words; the squares inside
 * it keep an even rhythm on their own.
 */
.mmc-fs .mmc-rail {
  display: grid; grid-template-columns: repeat(auto-fill, 76px);
  gap: 14px 0; justify-content: start; align-items: start;
}
.mmc-fs .mmc-rail-group { display: contents; margin-left: 0; }
.mmc-fs .mmc-tool { width: 100%; line-height: 1.25; text-align: center; }
.mmc-fs .mmc-rail.mmc-project-rail { display: flex; gap: 10px 0; container-type: inline-size; }
.mmc-fs .mmc-project-rail > .mmc-project-tools { display: flex; margin-inline-start: auto; }
.mmc-fs .mmc-project-rail .mmc-tool {
  width: 76px; word-break: keep-all; overflow-wrap: anywhere;
}
.mmc-fs .mmc-project-tools { gap: 0; }
@container (max-width: 607px) {
  .mmc-fs .mmc-project-rail .mmc-tool { width: 70px; font-size: 11px; }
}

/* And the same is true of the row under the prompt. A pill row on a node face
   ends with the route badge held against the far edge, because a face is wide,
   the row is one line, and the badge is what the line ends with. A column is
   neither: every row in here wraps, and an auto margin on a wrapped line pushes
   whatever landed on it to the right — which is a card with a tidy left edge, a
   hole in the middle of its last row, and one lit readout out on its own against
   the right-hand rule. Flowing left, the row reads as one paragraph of controls. */
.mmc-fs .mmc-pills-tail { margin-left: 0; }

/* The sampler's numbers, ruled off from the shot's. Same pills, same colours;
   what was missing was the line saying that everything below it describes how
   this is run rather than what is in it — which is most of why a dozen chips in
   one heap read as noise. */
.mmc-fs .mmc-sampling-host {
  border-top: 1px solid var(--mmc-line); padding-top: 12px;
}

/* Lit chips, calmed. On a node face two or three are on at once and the tinted
   fill is what makes them findable; across a whole window there are a dozen,
   and a dozen tinted fills is confetti. The state keeps its colour, in the text
   and the border where a state belongs, and the fill goes back to being a
   surface — so the only saturated area left in the room is Render. */
.mmc-fs .mmc-pill-seg[aria-pressed="true"], .mmc-fs .mmc-pill-seg.accel-on {
  background: var(--mmc-surface-3);
}

/* --- the picture region: the plate, and the lip under it ------------------- */
/*
 * Two parts that do not share an axis, which is the whole of the fix.
 *
 * They used to. One scrolling column held every finished render *and* the live
 * stage, so where the live picture sat was a function of how many renders there
 * had been: centred while the column was empty, pushed to the floor by the first
 * take, further down with every one after it. Two rules did it —
 * ".mmc-fs-past:empty + .mmc-fs-dock { margin: auto 0 }" and an auto margin on
 * the oldest take — and no amount of tuning fixes that while history and the
 * picture are stacked on one axis.
 *
 * So: the reel takes the whole height and centres what is in it, unconditionally,
 * and history runs left to right along a shelf beneath the *window* — under the
 * card as much as under the picture. Spanning both is what keeps them level: a
 * lip inside the picture's own column takes its height out of the picture and
 * not out of the writing, and the two then sit half a lip apart for as long as
 * there is any history at all. The live picture now sits level with the card
 * beside it on the first press and on the tenth.
 *
 * Nothing is copied onto the lip: an entry points at the same file the gallery
 * opens, so closing the editor loses the list and no render.
 */
.mmc-fs-reel {
  /* A floor, so the picture is never the region that gives everything up: the
     cards shrink to their own floors first. Below the width where all three
     floors fit, the desk and preview stack vertically. */
  flex: 1 1 0; min-width: 260px; min-height: 0; max-width: 860px;
  /* The one region that still takes the whole height: the cards are as tall as
     their controls, a picture is as tall as there is room for. */
  align-self: stretch;
  display: flex; align-items: center; justify-content: center;
  padding: 10px; min-width: 0;
}

/*
 * The shelf: every render this editor has finished, under the whole window.
 *
 * Reserved for the whole of "working" rather than grown on the second take — a
 * shelf that arrived when the first render retired would move everything above
 * it, which is the thing all of this is here to stop. It is empty for exactly
 * one render, and while it is empty it is a hairline and a little air, not a box.
 */
/* Everything under the bar, and the box the dashboard covers. It is only a
   position: the two regions inside it lay out exactly as they did when they
   were the shell's own children — see fullscreen.js on why the dashboard
   covers the room rather than replacing it. */
.mmc-fs-room {
  position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column;
}

.mmc-fs-strip {
  flex: none; height: var(--mmc-fs-lip, 104px); box-sizing: border-box;
  display: flex; align-items: center; gap: 10px;
  padding: 10px 18px; border-top: 1px solid var(--mmc-line);
  overflow-x: auto; overflow-y: hidden;
}
/* The exception to base.js's no-scrollbar rule: off the end of this strip
   there is more, nothing else says so, and the hairline is the one thing a
   mouse-wheel user can drag. The pseudo-element has to be turned back on
   before it can be sized. */
.mmc-fs-strip { scrollbar-width: thin; scrollbar-color: var(--mmc-line) transparent; }
.mmc-fs-strip::-webkit-scrollbar { display: block; height: 6px; }
.mmc-fs-strip::-webkit-scrollbar-thumb { background: var(--mmc-line); border-radius: 3px; }
/* The takes are the lip's own children for layout — a wrapper between them and
   the row would have to re-declare the whole of it. */
.mmc-fs-strip-run { display: contents; }
/* Before the first press there is nothing to have a history of, and a hairline
   across the bottom of an empty region with nothing under it is the void this
   pack keeps refusing to draw. It arrives with "working" — the same moment the
   region stops being an outline and starts being a picture — and from then on
   it is reserved whether or not anything has retired into it. */
.mmc-fs:not(.working) .mmc-fs-strip { display: none; }

/* A cell the height of the lip and no wider than what is in it. The media takes
   its height from the row and its width from its own aspect, and the cell hugs
   that — so a portrait take is a narrow frame beside a wide one rather than a
   wide frame with a picture stranded in the middle of it, which is what a cell
   sized off the file's intrinsic width gives you.

   A button, because the whole cell is the press: the thumbnail carries no
   transport of its own (see take() in fullscreen.js) and the one thing it does
   is go up on the picture. Everything below undoes what a <button> assumes —
   its padding, its own background, its font — and none of the geometry above
   changed with it. */
.mmc-fs-take {
  position: relative; flex: none; display: flex; height: 100%;
  border-radius: 10px; overflow: hidden;
  background: var(--mmc-media-bg); border: 1px solid var(--mmc-line);
  padding: 0; margin: 0; font: inherit; color: inherit; cursor: pointer;
  transition: border-color 140ms ease, opacity 200ms ease;
}
.mmc-fs-take:hover { border-color: var(--mmc-line-3); }
.mmc-fs-take:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
/* The cell of the take that is currently on the picture. It keeps its width —
   a lip that reflowed when a take was picked up would move every other take out
   from under the pointer — and gives up its picture, because the picture is
   somewhere else. The accent is the same one the sampling step count uses: it
   means "this one", here as there. */
.mmc-fs-take.up { border-color: var(--mmc-accent); }
.mmc-fs-take.up .mmc-fs-take-media { opacity: .22; }
.mmc-fs-take.up .mmc-fs-take-note { opacity: .5; }
@media (prefers-reduced-motion: reduce) {
  .mmc-fs-take, .mmc-fs-take-media { transition: none; }
}
/* Sized off the lip rather than off the window, so every take is the same height
   whatever shape it is and the row reads as a strip of frames. Smaller than the
   live one, and that is the hierarchy: the plate is the answer to what you just
   queued and these are what it is being compared against. */
.mmc-fs-take-media {
  display: block; height: 100%; width: auto; max-width: 320px;
  object-fit: contain; transition: opacity 200ms ease;
}
/* What it cost, on the frame rather than under it: a caption line would have
   been a row of numbers reading as a second strip. The filename went to the
   tooltip — along a lip of thumbnails it was the same truncated stem eight
   times over, which identifies nothing. */
.mmc-fs-take-note {
  position: absolute; left: 5px; bottom: 4px;
  font-size: calc(10px * var(--mmc-type)); color: var(--mmc-text); font-variant-numeric: tabular-nums;
  background: var(--mmc-scrim-2); border-radius: 999px; padding: 1px 6px;
}
.mmc-fs-take-note:empty { display: none; }

/* --- where the newest picture lands --------------------------------------- */
/*
 * The still keeps the floating card's rule — display:none until the satellite
 * says there is something to show. The dock does not: hidden, it left the
 * piece's column pinned to the left edge with a border ending in mid-air. It is
 * always here, and holds the frame the piece is about to make until there is a
 * picture to put in it.
 *
 * Stretched to the plate rather than hugging its contents, so it is a definite
 * box: the picture's own maxima are percentages of it, and a percentage against
 * an auto height resolves to nothing at all. What hugs the picture is the stage
 * inside, which is where the grip hangs.
 */
.mmc-fs-dock {
  display: flex; flex: 1 1 auto; min-width: 0; min-height: 0; align-self: stretch;
  align-items: center; justify-content: center;
  /* And the ground a reviewed take stands on: the layer is inset to this box
     because this box is the plate, whatever is currently in it. */
  position: relative;
  /* And it is the box the card measures itself against: cqw/cqh below are this
     element's, which is the only way to say "as large as fits in both axes"
     when the two bounds live on different percentage bases. Size containment is
     free here — the dock is stretched by its column and never took its size
     from its contents anyway. */
  container-type: size;
}
.mmc-fs-still { display: none; }
.mmc-fs-still.showing {
  --mmc-pre-media-cap: min(240px, 32vh);
  display: flex; flex: none; justify-content: center;
  margin: 0 14px 14px; padding-top: 12px; border-top: 1px solid var(--mmc-line);
}
/* Set width from the media and the dock alone. The footer's wrapped height
   only affects the height budget, so wrapping cannot feed back into width. */
.mmc-fs-dock > .mmc-stage {
  --mmc-dock-ratio: var(--mmc-media-arn, var(--mmc-fs-frame-arn, 1.777778));
  --mmc-dock-width: min(calc(100cqw * var(--mmc-plate-scale, 1)),
    calc(100cqh * var(--mmc-plate-scale, 1) * var(--mmc-dock-ratio) + 2px));
  box-sizing: border-box; min-width: 0; max-width: 100%; max-height: 100%;
  border-radius: 18px; box-shadow: 0 24px 64px var(--mmc-shadow-soft);
}
.mmc-fs-dock > .mmc-stage:not([data-state="failed"]) {
  width: var(--mmc-dock-width);
  height: min(100cqh, calc(max(0px, var(--mmc-dock-width) - 2px) / var(--mmc-dock-ratio)
    + var(--mmc-stage-footer-height, 0px) + 2px));
  aspect-ratio: auto;
}
.mmc-fs-dock > .mmc-stage > .mmc-stage-readout {
  max-height: max(0px, calc(100cqh - 40px)); overflow-y: auto;
}
.mmc-fs-dock > .mmc-stage:not([data-state="failed"]) > .mmc-stage-media {
  flex: 1 1 0; height: 0;
}
.mmc-fs-dock > .mmc-stage[data-state="failed"] {
  width: min(460px, 100%); min-width: 0; height: auto;
}
.mmc-fs-still > .mmc-stage { min-width: 0; max-width: 100%; height: auto; }
.mmc-fs-still > .mmc-stage[data-sized]:not([data-state="failed"]) {
  width: min(100%, calc(var(--mmc-pre-media-cap) * var(--mmc-media-arn, 1)));
}
.mmc-fs-still .mmc-stage:not([data-state="failed"]) > .mmc-stage-media {
  flex: none; min-height: 0; max-height: var(--mmc-pre-media-cap); overflow: hidden;
}
.mmc-fs-still .mmc-stage[data-sized]:not([data-state="failed"]) > .mmc-stage-media {
  position: relative; width: 100%; aspect-ratio: var(--mmc-media-ar);
}
.mmc-fs-still .mmc-stage[data-sized] > .mmc-stage-media > :is(.mmc-stage-img, .mmc-stage-video) {
  position: absolute; inset: 0;
}

/* --- an earlier take, on the picture --------------------------------------- */
/*
 * A layer over the plate rather than a picture written into it.
 *
 * The stage owns the render that is happening and redraws itself on every frame
 * the sampler sends, so an older file handed to it is a picture the next preview
 * erases — and a run to put back afterwards. In front of it there is nothing to
 * put back: the sampler goes on sampling underneath, at full speed, and pressing
 * a take mid-render costs that render nothing. That is why there is no rule here
 * about being busy. There was never a case to write.
 *
 * It fills the dock and swallows the pointer, which is deliberate on both counts.
 * A layer that let clicks through would put the scrub bar of a video you cannot
 * see under the picture you can, and the room around the card is the way out —
 * so every part of this box has a job.
 */
.mmc-fs-review {
  /* Over the size grip as well as over the picture: the grip sizes the plate,
     and while the plate is lent out there is nothing under the corner to size. */
  position: absolute; inset: 0; z-index: 3;
  display: flex; align-items: center; justify-content: center;
  /* The room dims on its own clock; the take crosses it. Two movements, because
     they are two things: where you are, and what you are looking at. */
  background: transparent; transition: background-color 220ms ease;
}
.mmc-fs-review.lit { background: var(--mmc-scrim-2); }

/* The same box the docked stage is, by the same arithmetic and off the same
   plate scale — a take on the picture has to stand exactly where the picture
   stands, or the flight lands somewhere the eye has to re-find. Its own
   custom properties rather than the stage's: both are on screen at once and
   the one underneath is still describing its own render. */
.mmc-fs-review-card {
  position: relative; display: block; overflow: hidden;
  max-width: calc(100% * var(--mmc-plate-scale, 1));
  max-height: calc(100% * var(--mmc-plate-scale, 1));
  width: auto; height: auto;
  aspect-ratio: var(--mmc-review-ar, auto);
  background: var(--mmc-media-bg);
  border-radius: 18px; box-shadow: 0 24px 64px var(--mmc-shadow-soft);
  /* The one thing that says this is not the live plate, and it is a hairline:
     the label in the corner does the saying, and the flight already did. */
  outline: 1px solid color-mix(in srgb, var(--mmc-accent) 45%, transparent);
  outline-offset: -1px;
}
.mmc-fs-review-card[data-sized] {
  width: min(calc(100cqw * var(--mmc-plate-scale, 1)),
             calc(100cqh * var(--mmc-plate-scale, 1) * var(--mmc-review-arn, 1)));
  height: auto;
}
/* Held back until the shape is known — the moment between the element existing
   and its aspect being measured is the moment it is at the file's own pixel
   size, and a 896-wide frame flashing at full size inside a 500-wide plate is
   the flicker this hides. The card itself stays visible throughout, so the way
   back is on screen even if the file never loads at all. */
.mmc-fs-review-media {
  display: block; width: 100%; height: 100%; object-fit: contain;
  opacity: 0; transition: opacity 120ms ease;
}
.mmc-fs-review-card[data-sized] .mmc-fs-review-media { opacity: 1; }
/* Earlier clips use the same below-media readout as the live plate. Stills
   retain their original overlay, and reviewing never resizes the live stage. */
.mmc-fs-review-card[data-media="video"] {
  display: flex; flex-direction: column; min-width: 0; min-height: 0;
  aspect-ratio: auto; box-sizing: border-box;
}
.mmc-fs-review-card[data-media="video"][data-sized] {
  --mmc-finished-width: min(calc(100cqw * var(--mmc-plate-scale, 1)),
    max(calc(240px * var(--mmc-type)), calc(100cqh * var(--mmc-plate-scale, 1) * var(--mmc-review-arn, 1))));
  width: var(--mmc-finished-width);
  height: min(calc(100cqh * var(--mmc-plate-scale, 1)),
    calc(var(--mmc-finished-width) / var(--mmc-review-arn, 1) + var(--mmc-stage-footer-height, 0px)));
}
.mmc-fs-review-card[data-media="video"] .mmc-fs-review-media {
  flex: 1 1 0; min-height: 0; width: 100%; height: 0; aspect-ratio: auto;
}

/* In the readout's left slot, where the stage puts Gallery — and opting back
   into the pointer the row gives up, exactly as that button does. */
.mmc-fs-review-back {
  pointer-events: auto; cursor: pointer; font: inherit;
  display: inline-flex; align-items: center; gap: 5px;
  color: var(--mmc-accent);
  border-color: color-mix(in srgb, var(--mmc-accent) 35%, transparent);
}
.mmc-fs-review-back:hover { background: var(--mmc-scrim-3); }
.mmc-fs-review-back:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }

/* The one control on a take: top right, on a scrim, turns the card over to
   what made it. The chat's own button, drawn here because the take is this
   window's card rather than the room's. */
.mmc-fs-flip {
  position: absolute; top: 10px; right: 10px; z-index: 3;
  width: 30px; height: 30px; border-radius: 50%; padding: 0; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--mmc-scrim-2); border: 1px solid var(--mmc-edge); color: var(--mmc-text);
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
}
.mmc-fs-flip:hover { color: var(--mmc-accent); border-color: var(--mmc-accent); }
.mmc-fs-flip:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-fs-flip svg { stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
/* The back: the whole card, readout and all, so a turned take is one surface.
   Laid out by the chat's slate rules; only where it sits is said here. */
.mmc-fs-slate { position: absolute; inset: 0; z-index: 2; display: none; height: auto; }
.mmc-overlay.mmc-render-source-overlay {
  padding: 8px; overflow: auto; align-items: safe center; overscroll-behavior: contain;
}
.mmc-modal.mmc-render-source-dialog {
  width: min(440px, calc(100% - 24px)); box-sizing: border-box; height: auto;
  flex: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px; color: var(--mmc-text);
}
.mmc-render-source-dialog h2, .mmc-render-source-dialog p { margin: 0; overflow-wrap: anywhere; }
.mmc-render-source-dialog h2 { font-size: 1.2em; }
.mmc-render-source-dialog select { width: 100%; min-width: 0; }
.mmc-render-source-sample { color: var(--mmc-dim); }
.mmc-render-source-dialog footer { display: flex; justify-content: flex-end; gap: 6px; flex-wrap: wrap; }
.mmc-turned > .mmc-fs-slate { display: flex; }
/* A still's readout floats over its picture, and would float over the back
   as well. The turn button is the way round again, so nothing is stranded. */
.mmc-turned > .mmc-stage-readout { visibility: hidden; }
/* A piece has more numbers than a small plate has room for. */
.mmc-fs-slate .mmc-ch-facts { max-height: 45%; overflow: auto; overscroll-behavior: contain; }
.mmc-fs-slate-doors {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px;
  padding: 10px 16px 12px; border-top: 1px solid var(--mmc-line);
}
.mmc-fs-slate-door {
  font: inherit; font-size: calc(12px * var(--mmc-type)); cursor: pointer;
  padding: 5px 11px; border-radius: 999px;
  background: none; color: var(--mmc-accent);
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 45%, transparent);
}
.mmc-fs-slate-door:hover { background: var(--mmc-scrim-3); border-color: var(--mmc-accent); }
.mmc-fs-slate-door:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-fs-slate-note {
  min-width: 0; color: var(--mmc-off); font-size: calc(11px * var(--mmc-type));
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .mmc-fs-review, .mmc-fs-review-media { transition: none; }
}
/* The card used to carry flex-direction but never display:flex, and this is
   where the flex was put back on — which read as a fact about being docked and
   was not one. A row with an auto height is a height no percentage can resolve
   against wherever it is: on the satellite too the media went to its intrinsic
   size, which nobody saw while the only preview there was decoded at roughly the
   render's shape, and which put a 30x17 latent2rgb frame in the corner of a
   full-height card the moment a second family had no taeh to decode through.
   The card carries the display itself now (styles/stage.js). */
/* And the row may be narrower than what is in it. A flex item's automatic
   minimum size is its own intrinsic width, so a 1024-wide render simply refused
   to shrink into a narrower column however the card above it was clamped — and
   the side that went over the edge was the side that got cut. */
/* Centred, because the card keeps a 240px floor for the case it was given — an
   error is a chip of text in an otherwise empty box — and a narrow portrait
   render is under it. Letterboxed on both sides reads as letterboxing; all of
   it on one side reads as a picture that slipped. */
.mmc-fs-dock .mmc-stage-media, .mmc-fs-still .mmc-stage-media {
  min-width: 0; justify-content: center;
}
/* The card is now the picture's own shape, so the media fills it exactly.
   "contain" is the guard for the moment before the aspect has been measured and
   for the odd file that reports one size and decodes at another. */
.mmc-fs-dock .mmc-stage-img, .mmc-fs-dock .mmc-stage-video,
.mmc-fs-still .mmc-stage-img, .mmc-fs-still .mmc-stage-video {
  width: 100%; height: 100%; min-width: 0; max-width: none; object-fit: contain;
}

/* --- the grip ------------------------------------------------------------- */
/*
 * How big the picture is drawn, said by dragging its corner.
 *
 * The top right, and not the bottom: the bottom edge of a render is spoken for
 * three times over — the progress rule, the readout with its clock, and a
 * finished clip's own transport — and a handle you have to reach around a scrub
 * bar for is a handle nobody uses twice.
 *
 * This is the one object in the window with glass in it, and that is deliberate:
 * everything else here is matte, so the single blurred thing reads as a control
 * rather than as a theme. Absent until the pointer is on the picture or the
 * button has focus, because a picture you are judging should have nothing on it.
 */
.mmc-fs-sizer {
  position: absolute; top: 10px; right: 10px; z-index: 2;
  display: flex; align-items: center; gap: 6px;
  opacity: 0; transition: opacity .18s ease;
}
.mmc-stage:hover .mmc-fs-sizer,
.mmc-fs-sizer:focus-within, .mmc-fs-sizer.dragging { opacity: 1; }
.mmc-fs-grip {
  flex: none; display: flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; border-radius: 9px;
  background: var(--mmc-wash-2); border: 1px solid var(--mmc-line-2);
  -webkit-backdrop-filter: blur(14px) saturate(1.4);
  backdrop-filter: blur(14px) saturate(1.4);
  color: var(--mmc-strong); cursor: nesw-resize; pointer-events: auto;
  /* A drag on this is a resize, not a scroll and not a pan. */
  touch-action: none;
  transition: background .18s ease, transform .18s cubic-bezier(.4,0,.2,1);
}
.mmc-fs-grip svg { stroke: currentColor; fill: none; stroke-width: 1.8; }
.mmc-fs-grip:hover { background: var(--mmc-wash-3); }
.mmc-fs-grip:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }
.mmc-fs-sizer.dragging .mmc-fs-grip { transform: scale(1.12); background: var(--mmc-wash-3); }
/* The reading, and only while the drag is on: a permanent percentage in the
   corner of every render would be a number nobody asked for. It is a stage chip
   because it is one — the row along the bottom already established what a small
   fact on a picture looks like here. */
.mmc-fs-size { opacity: 0; transition: opacity .12s ease; }
.mmc-fs-sizer.dragging .mmc-fs-size { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .mmc-fs-sizer, .mmc-fs-grip, .mmc-fs-size { transition: none; }
  .mmc-fs-sizer.dragging .mmc-fs-grip { transform: none; }
}

/* --- the frame, before there is a picture --------------------------------- */
/*
 * The canvas the piece will render at, drawn at its own ratio with its size and
 * length under it. It is the dock's resting state: it goes when the stage has
 * something to show and comes back when the piece is cleared, and because it
 * stands where the picture will stand, the first render does not move the room
 * around it.
 */
.mmc-fs-dock.showing .mmc-fs-frame { display: none; }
.mmc-fs-dock > .mmc-fs-frame[data-no-frame] { width: min(320px, 100cqw); height: auto; }
.mmc-fs-frame[data-no-frame] > .mmc-stage-media { display: none; }
.mmc-fs-frame-box {
  display: block; width: 100%; height: 100%;
  fill: var(--mmc-tint); stroke: var(--mmc-line-2); stroke-width: 1;
}
.mmc-fs-frame-note {
  flex: none; font-size: calc(12px * var(--mmc-type)); color: var(--mmc-dim);
  letter-spacing: .05em; font-variant-numeric: tabular-nums;
}
/* The running halo is a LiteGraph impression — a 3px stroke placed to match the
   outline core paints around the executing node. There is no node behind this
   to match, so it would just be a black ring on a black screen. The accent rule
   along the picture's bottom edge is what says a render is going. */
.mmc-fs .mmc-stage[data-state="sampling"] { outline: none; }

/* --- the still's own press ------------------------------------------------ */
/*
 * The second run row, below the pre-stage's controls, and the whole of
 * why the desk now has two: a still and a shot are two renders, and one button
 * that ran both meant you could not remake the still without also remaking the
 * clip built on it, or touch the still's prompt without the next Render quietly
 * making one.
 *
 * Outlined where the shot's is filled, because the accent belongs to the piece.
 * The desk has one saturated area in it and this is not it — this is the step
 * before, and a second amber bar would have made the two look like a choice
 * between equals rather than a sequence.
 */
.mmc-fs-prerun { padding: 8px 16px 16px; flex-wrap: wrap; }
.mmc-fs-run.ghost {
  height: calc(38px * var(--mmc-type)); font-size: calc(13px * var(--mmc-type)); font-weight: 500;
  background: none; border: 1px solid var(--mmc-line); color: var(--mmc-dim);
}
.mmc-fs-run.ghost:hover:not(:disabled) {
  filter: none; background: var(--mmc-surface-2); color: var(--mmc-text);
}
.mmc-fs-run.ghost.busy { border-color: var(--mmc-accent); color: var(--mmc-accent); }

/* --- Render and Cancel ---------------------------------------------------- */
/*
 * ComfyUI's Run button is behind the shell, so the piece grows its own, at the
 * foot of the column that describes it: write, set, run, top to bottom. It is
 * also the queue readout — a second progress indicator in the title bar would
 * be the same number said twice, and the picture already carries the step count.
 */
.mmc-fs-runrow {
  flex: none; display: flex; align-items: center; gap: 12px;
  padding: 12px 16px 16px; min-height: 0;
}
.mmc-fs-runbuttons {
  display: flex; align-items: center; gap: 8px; min-width: 0;
  flex: 0 1 calc(380px * var(--mmc-type));
}
.mmc-fs-runbuttons:has(> .mmc-fs-cancel:not([hidden])) { flex-basis: calc(380px * var(--mmc-type) + 80px); }
.mmc-fs-runbuttons:has(> .mmc-aligned-guide-run:not([hidden])) {
  flex-basis: calc(525px * var(--mmc-type)); flex-wrap: wrap;
}
.mmc-fs-runbuttons > .mmc-aligned-guide-run { flex: 0 1 auto; }
.mmc-fs-run {
  display: flex; align-items: center; justify-content: center;
  /* Fills the foot of a narrow column and stops there on a wide one. Uncapped it
     grew with the card — on a large screen the desk's Render was a metre of
     amber with one word in the middle of it, the loudest thing in a room whose
     subject is the picture. */
  height: calc(44px * var(--mmc-type)); padding: 0 24px; flex: 1; max-width: calc(380px * var(--mmc-type));
  border-radius: 22px; border: 0; cursor: pointer;
  background: var(--mmc-accent); color: var(--mmc-on-accent);
  font-family: inherit; font-size: calc(14px * var(--mmc-type)); font-weight: 600;
}
.mmc-fs-run:hover:not(:disabled) { filter: brightness(1.08); }
.mmc-fs-label { display: flex; align-items: center; gap: 8px; }
.mmc-fs-run svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 1.9; }
/* Running, it reads as the readout it already was — dimmed to the surface the
   pills wear, because the loud control in the row is Cancel now. Still a button
   though, and still pressable: a second press queues a second take, the way
   ComfyUI's own Queue button does. So it keeps the pointer and the hover. */
.mmc-fs-run.busy {
  background: var(--mmc-surface-2); border: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-weight: 500;
}
.mmc-fs-run.busy:hover { border-color: var(--mmc-accent); color: var(--mmc-text); }
.mmc-fs-steps { color: var(--mmc-accent); font-variant-numeric: tabular-nums; }
.mmc-fs-cancel {
  height: var(--mmc-pill-h); padding: 0 16px; border-radius: 19px; flex: none;
  background: none; border: 1px solid var(--mmc-line);
  color: var(--mmc-dim); font-family: inherit; font-size: calc(13px * var(--mmc-type)); cursor: pointer;
}
.mmc-fs-cancel[hidden], .mmc-fs-note[hidden] { display: none; }
.mmc-fs-cancel:disabled { opacity: .6; cursor: default; }
.mmc-fs-cancel:hover:not(:disabled) { border-color: color-mix(in srgb, var(--mmc-warn) 55%, transparent); color: var(--mmc-warn); }
.mmc-fs-prerun .mmc-fs-run { flex-basis: 132px; min-width: 0; padding-inline: 12px; }
.mmc-fs-prerun .mmc-fs-cancel { height: calc(44px * var(--mmc-type)); border-radius: 22px; }
.mmc-fs-note { font-size: calc(11px * var(--mmc-type)); color: var(--mmc-off); }

/* --- a window too narrow for the desk ------------------------------------- */
/*
 * Three regions with floors of 340, 500 and 260 want about 1160px before the
 * gaps, and under that the body used to pan sideways — which is the one answer
 * a workspace cannot give. You write in the card and judge in the picture, and a
 * pan puts one of the two off the side of the screen while you are using the
 * other.
 *
 * It is not a rare window either. Browser zoom is measured in CSS pixels, so
 * Cmd + twice on a 1440px screen *is* a 1000px window — the desk started panning
 * exactly when somebody zoomed in to read it.
 *
 * So the room gives up its axis before it gives up a region: the picture leaves
 * the line and goes under the desk, full width, and the window scrolls. Left to
 * right the desk still reads pre-stage, then shot; the picture they make is now
 * beneath the pair rather than beside it, which is the same sentence with a line
 * break in it. Nothing is hidden and nothing is folded away.
 */
@media (max-width: 1160px) {
  .mmc-fs .mmc-fs-body {
    flex-direction: column; align-items: center; justify-content: flex-start;
    /* Scroll the stacked desk and reel together, starting at the first tool. */
    overflow: hidden auto;
  }
  /* Both cards were capped at the height of the body so the row could hold them
     side by side. Stacked, that cap is the thing stopping the column from being
     as long as its contents, and what scrolls is the window. */
  .mmc-fs .mmc-fs-desk,
  .mmc-fs .mmc-fs-col,
  .mmc-fs .mmc-fs-pre { max-height: none; }
  .mmc-fs .mmc-fs-desk {
    flex: none; width: 100%; justify-content: center;
  }
  /* The graph widget gives these wrappers a fixed height. On the stacked
     desk they follow the controls so the reel starts below the Render row. */
  .mmc-fs .mmc-fs-desk .mmc-root,
  .mmc-fs .mmc-fs-desk .mmc-prestage-host {
    height: auto; overflow: visible;
  }
  /* A definite height rather than the slack in a row, because the plate's own
     maxima are percentages of the region and a percentage of an auto height
     resolves to nothing — the same trap the dock's comment names. Half the
     window is what a picture under a desk can have without the writing above it
     going off the top. */
  .mmc-fs .mmc-fs-reel {
    flex: none; align-self: stretch; width: 100%; max-width: 100%;
    height: 52vh; min-height: 240px;
  }
}

/*
 * And under about 900 the two faces stop fitting beside each other either — 340
 * and 500 plus the gap is the whole of that width — so the desk takes the same
 * break the body just took. Top to bottom it is pre-stage, shot, picture: the
 * order the row read in, turned through ninety degrees and nothing else.
 */
@media (max-width: 900px) {
  .mmc-fs .mmc-fs-desk { flex-direction: column; align-items: center; }
  .mmc-fs .mmc-fs-col,
  .mmc-fs .mmc-fs-pre {
    box-sizing: border-box; width: 100%; min-width: 0;
  }
  /* The measure was a cap on a card sharing a line with two others. Alone on
     one, it is the line. */
  .mmc-fs .mmc-fs-col { max-width: 820px; }
  .mmc-fs .mmc-fs-pre { max-width: 820px; }
  /* Both cards end in their own Render, and the rule that pushed it to the foot
     was there to line the two buttons up along a shared bottom edge. Stacked
     there is no shared edge, and an auto margin is then a hole between the
     sampler row and the button under it. */
  .mmc-fs .mmc-fs-runrow { margin-top: 0; }
}

/* --- a window too narrow for the card ------------------------------------- */
/*
 * Below roughly a tablet's width the card
 * is the window, and the room around it — the shell's padding, the card's, the
 * well's — is room the controls need more than the composition does. Nothing is
 * hidden and nothing moves; the insets come in and the rows go on wrapping the
 * way they already do.
 */
@media (max-width: 720px) {
  .mmc-fs .mmc-fs-body { padding: 12px; gap: 12px; }
  /* The desk's cards keep their inset on the body inside them, so it is that
     rule the shell has to narrow rather than the card's own padding. */
  .mmc-fs .mmc-root:not(.hosting) { padding: 12px 12px 4px; }
  .mmc-fs .mmc-fs-col,
  .mmc-fs .mmc-fs-pre { border-radius: 18px; }
  /* The reel gave the picture half the window while there was a card beside or
     under it worth reading at the same time. At this width the two take turns,
     and a picture worth judging is worth more than half. */
  .mmc-fs .mmc-fs-reel { height: 44vh; }
  /* The strip is a lip, and a lip that is a fifth of a phone-shaped window is a
     second region. */
  .mmc-fs { --mmc-fs-lip: 84px; }
  /* The title bar is one line of chrome and it must stay one line. What goes is
     only what is said twice or said elsewhere: the node's name is on the card,
     and the way out keeps its arrow and its tooltip. The family stays — it is
     the one thing up here that is not written anywhere else on this view. */
  .mmc-fs-bar { gap: 8px; padding: 0 12px; }
  .mmc-fs-mark, .mmc-fs-family { white-space: nowrap; }
  .mmc-fs-piece-group, .mmc-fs-piece-group.on { display: none; }
  :is(.mmc-fs-exit, .mmc-fs-project-back, .mmc-fs-project-select) span { display: none; }
  .mmc-fs-project-back .mmc-fs-back-arrow { display: inline; }
  :is(.mmc-fs-exit, .mmc-fs-project-back, .mmc-fs-project-select) { padding: 0 8px; }
}

/* --- the face's caps, lifted ---------------------------------------------- */
/*
 * Two rows of chips then scroll; ten lines of prompt then scroll. Both bounds
 * exist because a node face is a preview that must not grow the node, and both
 * are wrong on a screen — the same reason the timeline window and the editor
 * sheet already lift them (styles/editor.js). Same list, one more member.
 *
 * Scoped to the shell rather than to a class on the body, because "the body" is
 * three different elements: the Creator's root is .mmc-root, a Timeline hosting
 * one shot wraps a second .mmc-root inside its own, and the PreStage's root is
 * the .mmc-prestage-host that swaps its editors. An ancestor selector is true of
 * all three and cannot go stale when a fourth arrives.
 */
.mmc-fs .mmc-assets { max-height: none; overflow: visible; }
/* Ten lines is the node's bound and it comes off here — but not to nothing. The
   well is sized by its content now, so an unbounded box grows the card until the
   pill row and the sampler row are off the bottom of the screen. A share of the
   window is the bound a window should have: the box takes the room the screen
   actually has, then scrolls inside itself, with the controls that belong to the
   sentence still under it. */
.mmc-fs .mmc-prompt { max-height: 46vh; }
/* The corner control opens the prompt in a window when it outgrows the face.
   Nothing outgrows this one. */
.mmc-fs .mmc-panel-corner { display: none; }
.mmc-fs .mmc-panel .mmc-prompt-fold .mmc-prompt { padding-right: 0; }

/* --- the wordmark's dashboard: the tools, as cards ------------------------ */
/*
 * A layer over the room, not a popover beside the mark. It is opaque and it is
 * the full width under the bar: the tools are a place you go, and a place you
 * go has to look like somewhere rather than like a panel hung over the work.
 *
 * Inside .mmc-fs-room rather than over the whole shell so the bar survives —
 * the mark you pressed is still there, still under the pointer, and pressing it
 * again is the way back. A layer that covered its own control would have needed
 * a second one drawn on top of itself to close it.
 */
.mmc-dash {
  position: absolute; inset: 0; z-index: 3;
  background: var(--mmc-bg);
  overflow: auto; overscroll-behavior: contain;
}
/* The measure. Not the window: a grid of 260-pixel cards spread across a
   32-inch screen is eleven columns of nothing-much, and the eye has no left
   edge to come back to. Left-aligned inside the measure rather than centred,
   because the cards are a list that grows down and to the right and the first
   one has to stay where it was when there were three. */
.mmc-dash-sheet {
  max-width: 900px; margin: 0 auto; padding: 34px 28px 40px;
  display: flex; flex-direction: column;
}
/* A section's name, and the rule that says how far the section reaches. The
   same eyebrow the desk's columns wear, so the two surfaces of this editor are
   labelled in one voice. */
.mmc-dash-head {
  display: flex; align-items: center; gap: 14px; margin-bottom: 14px;
  font-size: calc(11px * var(--mmc-type)); font-weight: 600;
  letter-spacing: .14em; text-transform: uppercase; color: var(--mmc-off);
}
.mmc-dash-rule { flex: 1; height: 1px; background: var(--mmc-line); }
/* Auto-fill rather than auto-fit: with one tool on the grid, auto-fit would
   stretch that card the width of the sheet and the surface would read as a
   banner. The track is the card's size whether or not anything is in it, which
   is what keeps the first card the same size on the day the eighth arrives. */
.mmc-dash-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
  gap: 14px; margin-bottom: 30px;
}
.mmc-dash-grid:last-child { margin-bottom: 0; }

/* One tool. The whole card is the press. */
.mmc-dash-card {
  display: flex; flex-direction: column; overflow: hidden; text-align: left;
  border-radius: 20px; background: var(--mmc-surface); border: 1px solid var(--mmc-line);
  color: var(--mmc-text); font-family: inherit; padding: 0; cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, transform 140ms ease;
}
.mmc-dash-card:hover { background: var(--mmc-surface-2); border-color: var(--mmc-line-2); transform: translateY(-2px); }
.mmc-dash-card:active { transform: translateY(0); }
.mmc-dash-card:focus-visible { outline: 2px solid var(--mmc-accent); outline-offset: 2px; }

/* The plate: the piece, in the treatment the tool asks for.
 *
 * Every card on this surface holds the same picture — whatever frame the piece
 * behind the surface is carrying — and the difference between one card and the
 * next is what it does to that picture. So the plate is a window on the work
 * rather than a coloured box with a symbol in it, and the grid is legible
 * before a single name is read, which is the job a plate has.
 *
 * Sixteen by nine and not a fixed height: what is in it is footage, and footage
 * has a shape. A frame that is not sixteen by nine is cropped to it rather than
 * letterboxed — a card is a poster for a piece, not a viewer of it.
 */
.mmc-dash-plate {
  position: relative; flex: none; aspect-ratio: 16 / 9; overflow: hidden;
  background: var(--mmc-tint); border-bottom: 1px solid var(--mmc-line);
}
/* Any picture on a plate, at the plate's size. */
.mmc-dash-shot {
  position: absolute; inset: 0; display: block; width: 100%; height: 100%;
  object-fit: cover; background: var(--mmc-tint);
}
/* The lean toward the card under the pointer. Only the plain plates — a split
   or a deck has its own move and two at once is a card that swims. */
.mmc-dash-card:hover > .mmc-dash-plate > .mmc-dash-shot { transform: scale(1.035); }
.mmc-dash-plate > .mmc-dash-shot { transition: transform 320ms cubic-bezier(.2, .7, .3, 1); }

/* The strip: the frame, ruled into frames.
   The two hairlines are the whole treatment — they are what says footage rather
   than photograph, on a card whose shot has not been rendered yet. */
.mmc-dash-strip { position: absolute; inset: 0; }
.mmc-dash-strip .mmc-dash-shot { transition: transform 320ms cubic-bezier(.2, .7, .3, 1); }
.mmc-dash-card:hover .mmc-dash-strip .mmc-dash-shot { transform: scale(1.035); }
/* The same hairline the seam is drawn in, for the same reason: a light rule with
   a dark shadow under it is the one line that stays visible over any frame. */
.mmc-dash-frames {
  position: absolute; inset: 0;
  --rule: linear-gradient(to right, rgba(0, 0, 0, .5) 0 1px, rgba(255, 255, 255, .62) 1px 2px);
  background: var(--rule) 33.33% 0 / 2px 100% no-repeat,
              var(--rule) 66.66% 0 / 2px 100% no-repeat;
}

/* The comparison plate — the tracing.
 *
 * One figure and what the bench reads out of it, with a seam across it: on the
 * left the bench's own output, the figure's edges, and on the right the figure
 * it was handed. The pointer moves the seam, and it moves in the direction of
 * the tool — the tracing takes the figure over — so hovering the card is the
 * card demonstrating itself rather than a card lighting up.
 */
/* Registered, because a bare custom property is a string and a string does not
   tween: without this the seam jumps to its hover position instead of sliding. */
@property --wipe { syntax: "<percentage>"; inherits: true; initial-value: 55%; }
.mmc-dash-split {
  position: absolute; inset: 0; --wipe: 55%;
  transition: --wipe 340ms cubic-bezier(.2, .7, .3, 1);
}
/* The layer the seam cuts. Clipped rather than sized, so both copies stay the
   same picture in the same place and only how much of one you see changes. */
.mmc-dash-wipe { position: absolute; inset: 0; clip-path: inset(0 calc(100% - var(--wipe)) 0 0); }
/* The cut itself. A hairline of light, because a seam that is a border reads as
   two pictures side by side and this is one picture in two states. */
.mmc-dash-seam {
  position: absolute; top: 0; bottom: 0; left: var(--wipe); width: 1px;
  background: rgba(255, 255, 255, .62); box-shadow: 0 0 6px rgba(0, 0, 0, .55);
}
/* Under the pointer the seam is dragged rather than animated — see follows() in
   navigate.js, which writes the property inline and so wins over everything
   here. While it is being held the tween is off, or the seam trails the hand.
   The keyboard has no x to read, so a card reached by tabbing plays the move
   the pointer would have made: the tracing takes the figure over. */
.mmc-dash-split-held { transition: none; }
.mmc-dash-card:focus-visible .mmc-dash-split { --wipe: 72%; }

/* The drawn plates — see DRAWN in navigate.js.
 *
 * One ground for all of them: the plate's own surface with a pool of light
 * where the drawing sits, so the shapes are objects on a table rather than
 * marks on a card. The drawing is the plate's ink at a handful of fixed
 * strengths, and amber is spent on exactly one thing per card — the thing
 * that moves. Strokes are in the drawing's own units and scale with it, so
 * a hairline here is a hairline on a 236px card and two pixels on a wide one.
 */
.mmc-dash-drawn {
  position: absolute; inset: 0;
  background:
    radial-gradient(120% 95% at 60% 45%,
                    color-mix(in srgb, var(--mmc-ink) 13%, transparent), transparent 74%),
    var(--mmc-surface-3);
}
.mmc-dash-drawn svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
/* The shared vocabulary: a frame where a picture goes, the stand-in landscape
   inside it, amber rays, and a baseline. */
.mmc-dash-pic {
  fill: var(--mmc-media-bg); stroke: color-mix(in srgb, var(--mmc-ink) 45%, transparent); stroke-width: .6;
}
.mmc-dash-sun { fill: color-mix(in srgb, var(--mmc-ink) 40%, transparent); }
.mmc-dash-hills { fill: color-mix(in srgb, var(--mmc-ink) 22%, transparent); }
.mmc-dash-rays line {
  stroke: var(--mmc-accent); stroke-width: .6; opacity: .45;
  transition: opacity 220ms ease;
}
.mmc-dash-card:hover .mmc-dash-rays line, .mmc-dash-card:focus-visible .mmc-dash-rays line { opacity: .95; }
.mmc-dash-ground { stroke: color-mix(in srgb, var(--mmc-ink) 22%, transparent); stroke-width: .5; shape-rendering: crispEdges; }
/* One flat silhouette at the group's opacity, so overlapping limbs do not
   darken at the joints; the far side is a step quieter, as on the sprite. */
.mmc-dash-soft { opacity: .38; }
.mmc-dash-soft line { stroke: var(--mmc-ink); stroke-linecap: round; }
.mmc-dash-soft .mmc-dash-far { stroke: color-mix(in srgb, var(--mmc-ink) 55%, var(--mmc-surface-3)); }
.mmc-dash-soft circle { fill: var(--mmc-ink); }
.mmc-dash-px { fill: color-mix(in srgb, var(--mmc-ink) 72%, transparent); shape-rendering: crispEdges; }
.mmc-dash-px-far { fill: color-mix(in srgb, var(--mmc-ink) 42%, transparent); shape-rendering: crispEdges; }

/* The pre-stage, before there is a still: a frame with registration marks,
   which step outward under the pointer — the screen clearing around it. */
.mmc-dash-marks path {
  fill: none; stroke: var(--mmc-accent); stroke-width: .8; opacity: .55;
  transition: transform 320ms cubic-bezier(.2, .7, .3, 1), opacity 220ms ease;
}
.mmc-dash-scene { transform-box: fill-box; transform-origin: 50% 50%; transition: transform 320ms cubic-bezier(.2, .7, .3, 1); }
.mmc-dash-card:hover .mmc-dash-marks path, .mmc-dash-card:focus-visible .mmc-dash-marks path { opacity: 1; }
.mmc-dash-card:hover .mmc-dash-m1, .mmc-dash-card:focus-visible .mmc-dash-m1 { transform: translate(-3px, -3px); }
.mmc-dash-card:hover .mmc-dash-m2, .mmc-dash-card:focus-visible .mmc-dash-m2 { transform: translate(3px, -3px); }
.mmc-dash-card:hover .mmc-dash-m3, .mmc-dash-card:focus-visible .mmc-dash-m3 { transform: translate(-3px, 3px); }
.mmc-dash-card:hover .mmc-dash-m4, .mmc-dash-card:focus-visible .mmc-dash-m4 { transform: translate(3px, 3px); }
.mmc-dash-card:hover .mmc-dash-scene, .mmc-dash-card:focus-visible .mmc-dash-scene { transform: scale(1.03); }

/* The shot, before there is a still: a strip whose three cells pan one view,
   and a playhead that steps a cell a beat under the pointer. Steps, not a
   slide — a strip is read frame by frame. Its travel is three cells of the
   drawing's 46.67 units; px inside an SVG transform are user units. */
.mmc-dash-strip { fill: none; stroke: color-mix(in srgb, var(--mmc-ink) 30%, transparent); stroke-width: .6; }
.mmc-dash-holes { fill: color-mix(in srgb, var(--mmc-ink) 22%, transparent); }
.mmc-dash-cut { stroke: color-mix(in srgb, var(--mmc-ink) 30%, transparent); stroke-width: .6; }
.mmc-dash-playhead { fill: none; stroke: var(--mmc-accent); stroke-width: .9; opacity: 0; shape-rendering: crispEdges; }
.mmc-dash-card:hover .mmc-dash-playhead, .mmc-dash-card:focus-visible .mmc-dash-playhead {
  opacity: 1; animation: mmc-dash-reel 1.2s steps(3) infinite;
}
@keyframes mmc-dash-reel { to { transform: translateX(140px); } }

/* The chat card: four word-length bars, an amber caret, and under them a
   frame only part drawn. The pointer finishes the stroke and the picture
   fades in — the room's one gesture, said once. The dash is in pathLength
   units, so 42 of 100 is the stroke still to go. */
.mmc-dash-ask line { stroke: color-mix(in srgb, var(--mmc-ink) 50%, transparent); stroke-width: 3; stroke-linecap: round; }
.mmc-dash-caret { fill: var(--mmc-accent); }
.mmc-dash-frame {
  fill: color-mix(in srgb, var(--mmc-media-bg) 35%, transparent);
  stroke: color-mix(in srgb, var(--mmc-ink) 55%, transparent); stroke-width: .7;
  stroke-dasharray: 100; stroke-dashoffset: 42;
  transition: stroke-dashoffset 520ms cubic-bezier(.2, .7, .3, 1);
}
.mmc-dash-made { opacity: .25; transition: opacity 320ms ease; }
.mmc-dash-card:hover .mmc-dash-frame, .mmc-dash-card:focus-visible .mmc-dash-frame { stroke-dashoffset: 0; }
.mmc-dash-card:hover .mmc-dash-made, .mmc-dash-card:focus-visible .mmc-dash-made { opacity: 1; }
.mmc-dash-card:hover .mmc-dash-caret { animation: mmc-dash-blink 1s steps(2) infinite; }
@keyframes mmc-dash-blink { to { opacity: 0; } }

/* The presets card: a sheet of three sliders, two more behind it, and amber
   ticks where the saved setup put the knobs. Under the pointer the knobs go
   there — a preset being put back — and the deck spreads a little. */
.mmc-dash-back {
  fill: none; stroke: color-mix(in srgb, var(--mmc-ink) 14%, transparent); stroke-width: .6;
  transition: transform 320ms cubic-bezier(.2, .7, .3, 1);
}
.mmc-dash-sheet {
  fill: color-mix(in srgb, var(--mmc-media-bg) 35%, transparent);
  stroke: color-mix(in srgb, var(--mmc-ink) 40%, transparent); stroke-width: .6;
}
.mmc-dash-track line { stroke: color-mix(in srgb, var(--mmc-ink) 22%, transparent); stroke-width: .8; stroke-linecap: round; }
.mmc-dash-tick { opacity: .6; transition: opacity 220ms ease; }
.mmc-dash-tick line { stroke: var(--mmc-accent); stroke-width: .8; }
.mmc-dash-knob {
  fill: color-mix(in srgb, var(--mmc-ink) 75%, transparent);
  transition: transform 420ms cubic-bezier(.2, .7, .3, 1);
}
.mmc-dash-card:hover .mmc-dash-tick, .mmc-dash-card:focus-visible .mmc-dash-tick { opacity: 1; }
.mmc-dash-card:hover .mmc-dash-k1, .mmc-dash-card:focus-visible .mmc-dash-k1 { transform: translateX(28px); }
.mmc-dash-card:hover .mmc-dash-k2, .mmc-dash-card:focus-visible .mmc-dash-k2 { transform: translateX(-40px); }
.mmc-dash-card:hover .mmc-dash-k3, .mmc-dash-card:focus-visible .mmc-dash-k3 { transform: translateX(28px); }
.mmc-dash-card:hover .mmc-dash-b1, .mmc-dash-card:focus-visible .mmc-dash-b1 { transform: translate(-3px, -3px); }
.mmc-dash-card:hover .mmc-dash-b2, .mmc-dash-card:focus-visible .mmc-dash-b2 { transform: translate(-6px, -6px); }

/* The tracing: the figure whole on the right of the seam, its edges alone on
   the left. The contour is amber; the mask that hollows it is black on
   white, which is what an SVG mask reads. The far limbs' edge is a step
   quieter, as the far limbs are. The wipe layer carries the drawn ground so
   the figure under it does not show through. */
.mmc-dash-edges line { stroke: var(--mmc-accent); stroke-linecap: round; }
.mmc-dash-edges .mmc-dash-far { opacity: .55; }
.mmc-dash-edges circle { fill: var(--mmc-accent); }
.mmc-dash-edges .mmc-dash-body line { stroke: #000; stroke-linecap: round; }
.mmc-dash-edges .mmc-dash-body circle { fill: #000; }

/* The blockout: three wire boxes on an isometric floor, a dashed amber path
   across it, and a camera that dollies along the path under the pointer.
   The path is the same curve the dolly follows. */
.mmc-dash-floor { fill: none; stroke: color-mix(in srgb, var(--mmc-ink) 13%, transparent); stroke-width: .4; }
.mmc-dash-box {
  fill: color-mix(in srgb, var(--mmc-media-bg) 28%, transparent);
  stroke: color-mix(in srgb, var(--mmc-ink) 62%, transparent); stroke-width: .7; stroke-linejoin: round;
}
.mmc-dash-dolly {
  fill: none; stroke: var(--mmc-accent); stroke-width: .6; stroke-dasharray: 2 2; opacity: .5;
  transition: opacity 220ms ease;
}
.mmc-dash-cam {
  offset-path: path("M17.63 50 C55.75 56 90.39 48 135.44 54"); offset-rotate: auto; offset-distance: 0%;
  transition: offset-distance 600ms cubic-bezier(.2, .7, .3, 1);
}
.mmc-dash-cam rect { fill: var(--mmc-accent); }
.mmc-dash-cam path { fill: none; stroke: var(--mmc-accent); stroke-width: .6; stroke-linejoin: round; }
.mmc-dash-card:hover .mmc-dash-dolly, .mmc-dash-card:focus-visible .mmc-dash-dolly { opacity: .95; }
.mmc-dash-card:hover .mmc-dash-cam { animation: mmc-dash-dolly 2.6s ease-in-out infinite alternate; }
.mmc-dash-card:focus-visible .mmc-dash-cam { offset-distance: 62%; }
@keyframes mmc-dash-dolly { to { offset-distance: 100%; } }

/* The upscale: a bust in pixels in a small frame, rays to a large frame where
   it is a smooth silhouette. The large copy sharpens and takes amber corner
   brackets under the pointer. */
.mmc-dash-smooth { fill: color-mix(in srgb, var(--mmc-ink) 72%, transparent); opacity: .3; transition: opacity 320ms ease; }
.mmc-dash-corners path { fill: none; stroke: var(--mmc-accent); stroke-width: .9; opacity: 0; transition: opacity 220ms ease; }
.mmc-dash-card:hover .mmc-dash-smooth, .mmc-dash-card:focus-visible .mmc-dash-smooth { opacity: 1; }
.mmc-dash-card:hover .mmc-dash-corners path, .mmc-dash-card:focus-visible .mmc-dash-corners path { opacity: 1; }

/* The image-to-3D card: a picture on the lit ground, the rays from its camera
   through it, and the wire cube they lift out. Amber is the rays only, as on
   the tool's own stage; they brighten and the cube turns under the pointer. */
.mmc-dash-subject { fill: color-mix(in srgb, var(--mmc-ink) 38%, transparent); }
.mmc-dash-cube path {
  fill: none; stroke: color-mix(in srgb, var(--mmc-ink) 70%, transparent); stroke-width: .9;
  stroke-linejoin: round;
}
.mmc-dash-cube {
  transform-box: fill-box; transform-origin: 50% 50%;
  transition: transform 420ms cubic-bezier(.2, .7, .3, 1);
}
.mmc-dash-card:hover .mmc-dash-cube, .mmc-dash-card:focus-visible .mmc-dash-cube { transform: rotate(-8deg) scale(1.06); }

/* The forge card: a walk in four cells on one ground, mannequin into sprite.
   The amber is the playhead only, and only under the pointer, where it steps
   a cell a beat. Its travel is four cells of the drawing's 34 units. */
.mmc-dash-cell {
  fill: none; stroke: color-mix(in srgb, var(--mmc-ink) 14%, transparent); stroke-width: .5;
  shape-rendering: crispEdges;
}
.mmc-dash-play {
  fill: none; stroke: var(--mmc-accent); stroke-width: .8; opacity: 0; shape-rendering: crispEdges;
}
.mmc-dash-card:hover .mmc-dash-play, .mmc-dash-card:focus-visible .mmc-dash-play {
  opacity: 1; animation: mmc-dash-walk 1s steps(4) infinite;
}
@keyframes mmc-dash-walk { to { transform: translateX(136px); } }

@media (prefers-reduced-motion: reduce) {
  .mmc-dash-drawn * { transition: none !important; animation: none !important; }
  .mmc-dash-card:hover .mmc-dash-cam { offset-distance: 62%; }
}

/* The first day, and the fallback everywhere else: no picture on the piece, so
 * the card wears its own glyph at poster size, anchored to the plate's lower
 * left and cropped by its bottom edge. Cropped deliberately — a glyph centred
 * in a box is an icon with padding, and a grid of those is eight boxes of the
 * same shape distinguished by a small shape in the middle of each.
 */
.mmc-dash-glyph {
  position: absolute; left: -4px; bottom: -34px; display: flex;
  transition: transform 220ms cubic-bezier(.2, .7, .3, 1);
}
/* Hairline weight, because the stroke scales with the drawing: the 1.6 the rail
   sets would come out as a seven-pixel bar at this size. */
.mmc-dash-glyph svg {
  stroke: var(--mmc-line-3); fill: none; stroke-width: .7;
  transition: stroke 140ms ease;
}
.mmc-dash-card:hover .mmc-dash-glyph { transform: translateY(-6px); }
.mmc-dash-card:hover .mmc-dash-glyph svg { stroke: var(--mmc-accent); }

.mmc-dash-word { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px 16px; }
.mmc-dash-name { font-size: calc(15px * var(--mmc-type)); font-weight: 600; }
.mmc-dash-sub {
  font-size: calc(12px * var(--mmc-type)); line-height: 1.45; color: var(--mmc-dim);
}

/* The place the next tool lands in. Outlined rather than filled — there is no
   surface here yet, only a space kept for one — and it is not pressable, so it
   never takes the pointer or the tab. */
.mmc-dash-card.soon {
  background: none; border-style: dashed; border-color: var(--mmc-line-2);
  cursor: default; pointer-events: none;
}
.mmc-dash-card.soon .mmc-dash-plate { background: none; border-bottom-color: transparent; }
.mmc-dash-card.soon .mmc-dash-name { color: var(--mmc-off); font-weight: 500; }
.mmc-dash-card.soon .mmc-dash-sub { color: var(--mmc-off); }

/* The whole dashboard starts on the same frame. Translate the entrance
   separately so hover and press can move the card while it fades in. */
.mmc-dash-card { animation: mmc-dash-in 180ms ease; }
@keyframes mmc-dash-in {
  from { opacity: 0; translate: 0 8px; }
  to { opacity: 1; translate: 0 0; }
}
/* The caret is the standing hint that the name is pressable; which way it
   points is which side of the door you are on. */
.mmc-fs-mark[aria-expanded="true"] .mmc-fs-caret { transform: rotate(180deg); }
.mmc-fs-caret { transition: transform 180ms ease; }

@media (prefers-reduced-motion: reduce) {
  .mmc-dash-card { animation: none; }
  .mmc-dash-card:hover { transform: none; }
  .mmc-dash-glyph, .mmc-fs-caret, .mmc-dash-split,
  .mmc-dash-plate > .mmc-dash-shot { transition: none; }
}
@media (max-width: 720px) {
  .mmc-dash-sheet { padding: 24px 18px 32px; }
  .mmc-dash-grid { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }
}

.mmc-fs.mmc-fs-project-home :is(.mmc-fs-head, .mmc-fs-pre,
  .mmc-fs-reel, .mmc-fs-runrow, .mmc-fs-strip, .mmc-fs-caret,
  .mmc-fs-bar > .mmc-fs-slash, .mmc-fs-family, .mmc-fs-piece-group,
  .mmc-project-fullscreen) { display: none !important; }
.mmc-fs.mmc-fs-project-home .mmc-fs-room > .mmc-fs-body {
  display: flex; flex-direction: column; justify-content: flex-start; align-items: stretch;
  padding: clamp(12px, 3vw, 40px); overflow: auto; min-width: 0;
}
.mmc-fs.mmc-fs-project-home .mmc-fs-desk,
.mmc-fs.mmc-fs-project-home .mmc-fs-desk > .mmc-fs-col,
.mmc-fs.mmc-fs-project-home .mmc-fs-col > .mmc-fs-face,
.mmc-fs.mmc-fs-project-home .mmc-fs-face > .mmc-project-home {
  display: block; width: 100%; min-width: 0; max-width: 100%; height: auto; max-height: none;
  margin: 0; padding: 0; overflow: visible; background: transparent; border: 0; box-shadow: none;
}
.mmc-fs.mmc-fs-project-home .mmc-fs-body > .mmc-fs-desk {
  width: min(100%, 1360px); align-self: center;
}
.mmc-fs.mmc-fs-project-home .mmc-fs-body > .mmc-fs-desk > .mmc-fs-col:has(.mmc-project-home) {
  width: 100%;
}

`;
