export const css = `
.mmc-tl-modal.mmc-pw-open {
  position: relative;
  display: grid;
  grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 9px var(--mmc-pw-width, 356px);
}
.mmc-tl-modal.mmc-pw-open > .mmc-tl-header { grid-column: 1 / -1; }
.mmc-tl-modal.mmc-pw-open > .mmc-tl-body { grid-area: 2 / 1; min-width: 0; }
.mmc-pw-split {
  position: relative; grid-area: 2 / 2; cursor: col-resize; touch-action: none; user-select: none;
}
.mmc-pw-split::before {
  content: ""; position: absolute; inset: 0 4px; background: var(--mmc-line); border-radius: 8px;
  transition: background-color 150ms, box-shadow 150ms;
}
.mmc-pw-split:hover::before, .mmc-pw-split:focus-visible::before, .mmc-pw-split.dragging::before {
  background: var(--mmc-accent); box-shadow: 0 0 8px color-mix(in srgb, var(--mmc-accent) 50%, transparent);
}
.mmc-pw-split[hidden], .mmc-pw[hidden], .mmc-pw [hidden] { display: none; }
.mmc-pw {
  --mmc-pw-ease: cubic-bezier(.2,.75,.3,1);
  position: relative; grid-area: 2 / 3; min-width: 0; min-height: 0; display: flex; flex-direction: column;
  overflow: hidden; isolation: isolate; background: var(--mmc-float); color: var(--mmc-text);
  font-size: calc(12px * var(--mmc-type)); border-left: 1px solid var(--mmc-line);
}
.mmc-pw:not([hidden]) { animation: mmc-pw-panel-in 190ms var(--mmc-pw-ease) both; }
.mmc-pw-file-drag::after {
  content: ""; position: absolute; inset: 3px; border: 1px dashed var(--mmc-accent);
  border-radius: 9px; pointer-events: none; z-index: 8;
}
@keyframes mmc-pw-panel-in {
  from { opacity: .2; transform: translateX(12px); }
  to { opacity: 1; transform: none; }
}
.mmc-tl-modal.mmc-pw-open.mmc-pw-compact { grid-template-columns: minmax(0, 1fr); }
.mmc-pw-compact > .mmc-pw {
  position: absolute; inset: 0 0 0 auto; grid-area: 2 / 1;
  width: min(100%, 420px); z-index: 4; box-shadow: -10px 0 36px rgba(0,0,0,.24);
}
.mmc-pw :is(button, textarea) {
  box-sizing: border-box; font: inherit; color: inherit; min-width: 0;
}
.mmc-pw :is(button, input, textarea, summary):focus-visible {
  outline: 2px solid var(--mmc-accent); outline-offset: 2px;
}
.mmc-pw-head {
  position: relative; display: flex; flex: none; align-items: center; gap: 4px;
  padding: 9px 12px 8px; min-height: 32px;
  background: radial-gradient(ellipse at left -25px, color-mix(in srgb, var(--mmc-accent) 12%, transparent), transparent 75%);
  border-bottom: 1px solid var(--mmc-line);
}
.mmc-pw-head h2 {
  margin: 0 auto 0 0; font-size: calc(13px * var(--mmc-type)); line-height: 1.25;
  font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mmc-pw-button {
  min-height: 29px; display: inline-flex; justify-content: center; align-items: center;
  gap: 5px; padding: 4px 9px; border: 1px solid transparent; border-radius: 8px;
  color: var(--mmc-dim); background: transparent; cursor: pointer; line-height: 1.25;
  transition: color 130ms, background-color 130ms, border-color 130ms, transform 130ms var(--mmc-pw-ease);
}
.mmc-pw-head > .mmc-pw-button { flex: none; padding: 4px 6px; }
.mmc-pw :is(.mmc-pw-button, .mmc-pw-attachment, .mmc-pw-room, .mmc-pw-room-delete) > svg {
  flex: none; stroke: currentColor; fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round;
}
.mmc-pw :is(.mmc-pw-button, summary):hover { color: var(--mmc-text); background-color: var(--mmc-surface-2); }
.mmc-pw-button:not(:disabled):active { transform: translateY(1px); }
.mmc-pw-button[aria-pressed="true"] { border-color: var(--mmc-accent); color: var(--mmc-accent); }
.mmc-pw-button.primary {
  background: var(--mmc-accent); border-color: var(--mmc-accent); color: #1e150b; font-weight: 650;
}
.mmc-pw-button.primary:hover { background: color-mix(in srgb, var(--mmc-accent) 86%, white); color: #1e150b; }
.mmc-pw-button:disabled { opacity: .5; cursor: default; }
.mmc-pw summary { cursor: pointer; list-style: none; }
.mmc-pw summary::-webkit-details-marker { display: none; }
.mmc-pw-head .mmc-pw-room-return { margin-inline-start: -4px; }
.mmc-pw-rooms {
  display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0;
  gap: 9px; padding: 11px 12px 7px;
}
.mmc-pw-room-toolbar {
  display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: space-between;
  min-width: 0; gap: 5px 9px;
}
.mmc-pw-room-toolbar h3 {
  margin: 0; font-size: 1.04em; font-weight: 650; line-height: 1.3; overflow-wrap: anywhere;
}
.mmc-pw-room-toolbar .mmc-pw-button {
  border-color: var(--mmc-line-2);
  color: var(--mmc-text); background: var(--mmc-surface);
}
.mmc-pw-room-toolbar .mmc-pw-button svg { color: var(--mmc-accent); }
.mmc-pw-room-form {
  display: grid; flex: none; gap: 8px; min-width: 0;
  margin: 0; padding: 10px;
  border: 1px solid var(--mmc-line-2); border-radius: 10px;
  background: var(--mmc-surface);
}
.mmc-pw-room-form label { display: grid; min-width: 0; gap: 5px; font-weight: 600; overflow-wrap: anywhere; }
.mmc-pw .mmc-pw-room-form input {
  box-sizing: border-box; min-width: 0; max-width: 100%; width: 100%; min-height: 32px;
  padding: 6px 8px; border: 1px solid var(--mmc-line-2); border-radius: 7px;
  color: var(--mmc-text); background: var(--mmc-float); font: inherit; font-weight: 400;
}
.mmc-pw-room-form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.mmc-pw-room-status {
  flex: none; min-width: 0; margin: 0; color: var(--mmc-dim);
  line-height: 1.45; overflow-wrap: anywhere;
}
.mmc-pw-room-status:empty { display: none; }
.mmc-pw-room-status[role="alert"] { color: var(--mmc-warn); }
.mmc-pw-room-list {
  display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0;
  gap: 4px; padding: 4px 4px 5px; margin: 0 -4px;
  overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; list-style: none;
}
.mmc-pw-room-list li { min-width: 0; }
.mmc-pw-room-row {
  display: flex; flex: none; align-items: center; gap: 4px; min-width: 0;
}
.mmc-pw .mmc-pw-room {
  display: flex; align-items: center; gap: 8px; flex: none;
  width: 100%; min-height: 33px; padding: 6px 9px;
  border: 1px solid transparent; border-radius: 8px; color: var(--mmc-text);
  background: transparent; cursor: pointer; text-align: start; line-height: 1.35;
}
.mmc-pw .mmc-pw-room-row > .mmc-pw-room { flex: 1; width: auto; }
.mmc-pw .mmc-pw-room-delete {
  display: grid; flex: 0 0 34px; place-items: center; min-height: 34px;
  padding: 0; border: 1px solid transparent; border-radius: 8px;
  color: var(--mmc-dim); background: transparent; cursor: pointer; line-height: 1;
}
.mmc-pw .mmc-pw-room-delete:hover:not(:disabled,[data-confirm="true"]) {
  color: var(--mmc-text); background: var(--mmc-surface-2);
}
.mmc-pw .mmc-pw-room-delete[data-confirm="true"] {
  color: var(--mmc-warn);
  border-color: color-mix(in srgb, var(--mmc-warn) 55%, var(--mmc-line));
  background: color-mix(in srgb, var(--mmc-warn) 12%, var(--mmc-surface));
}
.mmc-pw .mmc-pw-room-delete:disabled { opacity: .55; cursor: default; }
.mmc-pw-room:hover { background: var(--mmc-surface-2); }
.mmc-pw-room[aria-current="true"] {
  border-color: color-mix(in srgb, var(--mmc-accent) 31%, var(--mmc-line));
  background: color-mix(in srgb, var(--mmc-accent) 9%, var(--mmc-surface));
}
.mmc-pw-room:disabled { opacity: .55; cursor: default; }
.mmc-pw-room > svg { color: var(--mmc-dim); }
.mmc-pw-room[aria-current="true"] > svg { color: var(--mmc-accent); }
.mmc-pw-room-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-pw-room-name { flex: 1; min-width: 0; }
@media (max-height: 470px) {
  .mmc-pw-rooms { overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .mmc-pw-room-list { flex: none; overflow: visible; }
}
.mmc-pw-change > label { display: flex; align-items: start; gap: 7px; overflow-wrap: anywhere; }
.mmc-pw input[type="checkbox"] { margin: 2px 0 0; accent-color: var(--mmc-accent); flex: none; }
.mmc-pw-transcript {
  flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin;
  display: flex; flex-direction: column; gap: 10px; padding: 14px 12px;
}
.mmc-pw-empty { margin: 3px 0; color: var(--mmc-dim); line-height: 1.55; }
.mmc-pw-message {
  flex: none; margin: 0; padding: 8px 10px; border-radius: 11px; line-height: 1.6;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.mmc-pw-message.user {
  align-self: end; max-width: 87%; border: 1px solid color-mix(in srgb, var(--mmc-accent) 20%, var(--mmc-line));
  border-end-end-radius: 4px;
  background: color-mix(in srgb, var(--mmc-accent) 7%, var(--mmc-surface-2));
}
.mmc-pw-message.assistant { padding: 4px 2px; }
.mmc-pw-enter { animation: mmc-pw-row-in 210ms var(--mmc-pw-ease) both; }
@keyframes mmc-pw-row-in {
  from { opacity: .32; transform: translateY(5px); }
  to { opacity: 1; transform: none; }
}
.mmc-pw-activity {
  box-sizing: border-box; justify-self: start;
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 25%, var(--mmc-line));
  border-radius: 999px; padding: 6px 12px 6px 7px; min-height: 28px;
  color: var(--mmc-accent); font-weight: 640; letter-spacing: .01em;
  background: radial-gradient(ellipse farthest-side at left center, color-mix(in srgb, var(--mmc-accent) 16%, transparent), transparent),
    var(--mmc-surface);
  display: flex; flex: none; align-items: center; align-self: flex-start; gap: 8px;
}
.mmc-pw-activity.composing {
  padding: 3px 5px; min-height: 20px;
  border-color: transparent; background: transparent; color: var(--mmc-dim); font-weight: 540;
}
.mmc-pw-orbit {
  --mmc-pw-orbit-size: 22px;
  position: relative; flex: none; box-sizing: border-box; border-radius: 50%;
  inline-size: var(--mmc-pw-orbit-size); block-size: var(--mmc-pw-orbit-size);
  border: 1px solid color-mix(in srgb, var(--mmc-accent) 40%, transparent);
  color: var(--mmc-accent);
  background: radial-gradient(circle, currentColor 1px, transparent 2px);
}
.mmc-pw-orbit::before, .mmc-pw-orbit::after { content: ""; position: absolute; border-radius: 50%; }
.mmc-pw-orbit::before {
  inset: -1px; border: 1px solid transparent; border-top-color: currentColor; border-right-color: currentColor;
  animation: mmc-pw-orbit-spin 1450ms linear infinite;
}
.mmc-pw-orbit::after {
  top: -2px; left: calc(50% - 2px); width: 4px; height: 4px;
  background: currentColor; box-shadow: 0 0 8px currentColor;
  transform-origin: 50% calc(var(--mmc-pw-orbit-size) / 2 + 1px);
  animation: mmc-pw-orbit-spin 1450ms linear infinite;
}
.mmc-pw-activity.composing .mmc-pw-orbit { --mmc-pw-orbit-size: 13px; }
@keyframes mmc-pw-orbit-spin { to { transform: rotate(1turn); } }
.mmc-pw-caret {
  display: inline-block; width: 6px; height: 1em; vertical-align: -.12em; margin-inline-start: 2px;
  background: var(--mmc-accent); border-radius: 2px;
  animation: mmc-pw-caret-pulse 980ms ease-in-out infinite;
}
@keyframes mmc-pw-caret-pulse { 50% { opacity: .25; } }
.mmc-pw-message.mmc-pw-translation { margin-top: 4px; padding-top: 9px; border-top: 1px solid var(--mmc-line); }
.mmc-pw-translation p { margin: 3px 0 0; }
.mmc-pw-message.mmc-pw-review-offer { display: flex; align-items: flex-start; gap: 8px; color: var(--mmc-dim); }
.mmc-pw-review-offer > span { flex: 1; min-width: 0; }
.mmc-pw-review-actions { display: flex; flex: none; gap: 3px; }
.mmc-pw-review-actions .mmc-pw-button { min-height: 24px; padding: 2px 7px; white-space: nowrap; }
.mmc-pw-saved {
  flex: none; align-self: flex-start; margin: 0; padding: 4px 8px; border-radius: 7px;
  background: var(--mmc-surface); color: var(--mmc-dim); overflow-wrap: anywhere;
}
.mmc-pw-attachments {
  display: flex; gap: 5px; overflow-x: auto; min-width: 0; scrollbar-width: thin;
}
.mmc-pw-attachment {
  display: flex; flex: 0 0 auto; align-items: center; gap: 5px; max-width: 200px;
  padding-left: 7px; border: 1px solid var(--mmc-line); border-radius: 7px; background: var(--mmc-surface);
}
.mmc-pw-attachment > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mmc-pw-attachment > :is(svg, button) { flex: none; }
.mmc-pw-attachment > button { min-height: 25px; padding: 3px; }
.mmc-pw-draft {
  flex: none; padding: 0 9px; border: 1px solid var(--mmc-line-2); border-radius: 10px;
  background: linear-gradient(110deg, color-mix(in srgb, var(--mmc-accent) 7%, transparent), transparent 45%), var(--mmc-surface);
  transition: border-color 150ms;
}
.mmc-pw-draft:focus-within { border-color: color-mix(in srgb, var(--mmc-accent) 50%, var(--mmc-line-2)); }
.mmc-pw-draft > summary {
  position: relative; padding: 8px 0 8px 14px; line-height: 1.4; overflow-wrap: anywhere;
}
.mmc-pw-draft > summary::before {
  content: ""; position: absolute; inset: 12px auto auto 1px; width: 5px; height: 5px;
  border-right: 1px solid currentColor; border-bottom: 1px solid currentColor;
  transform: rotate(-45deg); transition: transform 140ms var(--mmc-pw-ease);
}
.mmc-pw-draft[open] > summary::before { transform: rotate(45deg); }
.mmc-pw-changes { display: grid; gap: 4px; }
.mmc-pw-change { padding: 7px 0 6px; border-top: 1px solid var(--mmc-line); }
.mmc-pw-change > label { font-weight: 650; }
.mmc-pw-change dl {
  display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 6px;
  margin: 7px 0 0; line-height: 1.45;
}
.mmc-pw-change dt { color: var(--mmc-dim); }
.mmc-pw-change dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.mmc-pw-draft-actions, .mmc-pw-compose-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 3px 5px; }
.mmc-pw-draft-actions { padding: 2px 0 7px; }
.mmc-pw-draft-issue { margin: 0 0 8px; color: var(--mmc-warn); line-height: 1.4; overflow-wrap: anywhere; }
.mmc-pw-draft-warnings {
  margin: 0 0 4px; padding: 5px 7px 5px 23px; border-radius: 7px;
  color: var(--mmc-warn); background: var(--mmc-surface-2); line-height: 1.4; overflow-wrap: anywhere;
}
.mmc-pw-compiled {
  margin: 0 0 8px; padding: 8px; border-radius: 8px; background: var(--mmc-surface-2);
  font: inherit; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere;
}
.mmc-pw-compose {
  display: grid; flex: none; gap: 6px; padding: 10px 12px 11px;
  border-top: 1px solid var(--mmc-line); background: color-mix(in srgb, var(--mmc-surface) 60%, var(--mmc-float));
}
.mmc-pw-compose textarea {
  width: 100%; min-height: 46px; max-height: min(28vh, 120px); resize: vertical;
  padding: 8px 10px; border: 1px solid var(--mmc-line-2); border-radius: 11px;
  background: var(--mmc-surface); line-height: 1.45;
  transition: border-color 150ms, box-shadow 150ms;
}
.mmc-pw-compose textarea:focus-visible {
  border-color: color-mix(in srgb, var(--mmc-accent) 68%, var(--mmc-line-2));
  outline: 1px solid var(--mmc-accent); outline-offset: 0;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--mmc-accent) 14%, transparent);
}
.mmc-pw-status { color: var(--mmc-dim); overflow-wrap: anywhere; white-space: pre-line; line-height: 1.3; }
@media (prefers-reduced-motion: reduce) {
  .mmc-pw:not([hidden]), .mmc-pw-enter, .mmc-pw-caret, .mmc-pw-orbit::before, .mmc-pw-orbit::after {
    animation: none;
  }
  .mmc-pw-split::before, .mmc-pw :is(.mmc-pw-button, summary, textarea, .mmc-pw-draft), .mmc-pw-draft > summary::before {
    transition: none;
  }
  .mmc-pw-button:not(:disabled):active { transform: none; }
}
/* A model's reply drawn from its markdown (markdown.js). The reply's own row
   says how big and what colour its words are; this only spaces the blocks and
   draws the few that are not words. Blocks are spaced by the gap between them,
   never by a margin on the first or the last, so a one-line reply is as tall
   as the text was. */
.mmc-md { white-space: normal; overflow-wrap: anywhere; }
.mmc-md :where(p, ul, ol, pre, blockquote, hr, .mmc-md-table) { margin-top: 0; margin-bottom: 0; }
.mmc-md > * + *, .mmc-md blockquote > * + * { margin-top: .6em; }
.mmc-md li > * + * { margin-top: .25em; }
.mmc-md .mmc-md-h { font-weight: 600; color: var(--mmc-strong); line-height: 1.3; }
.mmc-md .mmc-md-h1 { font-size: 1.22em; }
.mmc-md .mmc-md-h2 { font-size: 1.12em; }
.mmc-md .mmc-md-h3 { font-size: 1.04em; }
.mmc-md .mmc-md-h4 { font-size: 1em; color: var(--mmc-text); }
.mmc-md > .mmc-md-h:not(:first-child) { margin-top: 1em; }
.mmc-md strong { font-weight: 600; color: var(--mmc-strong); }
.mmc-md s { opacity: .7; }
.mmc-md a { color: var(--mmc-accent); text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: 2px; }
.mmc-md a:hover { text-decoration-color: currentColor; }
.mmc-md ul, .mmc-md ol { padding-left: 1.4em; }
.mmc-md li + li { margin-top: .25em; }
.mmc-md li::marker { color: var(--mmc-dim); }
.mmc-md li.mmc-md-task { list-style: none; position: relative; }
.mmc-md .mmc-md-box { position: absolute; left: -1.35em; top: .2em; width: .95em; height: .95em; box-sizing: border-box;
  border: 1px solid var(--mmc-dim); border-radius: calc(3px * var(--mmc-round));
  display: flex; align-items: center; justify-content: center; font-size: .7em; line-height: 1; }
.mmc-md .mmc-md-task.done .mmc-md-box { background: var(--mmc-accent); border-color: var(--mmc-accent); color: var(--mmc-on-accent); }
.mmc-md .mmc-md-task.done { color: var(--mmc-dim); }
.mmc-md code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .88em;
  padding: .1em .35em; border-radius: calc(4px * var(--mmc-round)); background: var(--mmc-tint); border: 1px solid var(--mmc-line); }
.mmc-md pre { padding: 8px 10px; border-radius: calc(8px * var(--mmc-round)); background: var(--mmc-tint); border: 1px solid var(--mmc-line);
  overflow-x: auto; white-space: pre; user-select: text; -webkit-user-select: text; }
.mmc-md pre code { padding: 0; border: 0; background: none; font-size: .86em; line-height: 1.5; }
.mmc-md blockquote { margin-left: 0; margin-right: 0; padding-left: 10px; border-left: 3px solid var(--mmc-line); color: var(--mmc-dim); }
.mmc-md hr { border: 0; border-top: 1px solid var(--mmc-line); }
.mmc-md > hr + *, .mmc-md > * + hr { margin-top: .9em; }
.mmc-md .mmc-md-table { overflow-x: auto; }
.mmc-md table { border-collapse: collapse; font-size: .94em; }
.mmc-md th, .mmc-md td { padding: 4px 10px; border: 1px solid var(--mmc-line); text-align: left; vertical-align: top; }
.mmc-md th { font-weight: 600; color: var(--mmc-strong); background: var(--mmc-tint); }
.mmc-md .mmc-md-plain { white-space: pre-wrap; }
.mmc-pw-compose > .mmc-pw-button { justify-self: start; }
`;
