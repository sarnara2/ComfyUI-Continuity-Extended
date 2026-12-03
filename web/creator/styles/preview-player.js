export const css = `
.mmc-timeline-preview {
  gap: 8px; padding: clamp(8px, 1.4vw, 16px); min-width: 0;
  overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
}
.mmc-timeline-preview .mmc-adopted-toolbar { justify-content: flex-start; flex: none; }
.mmc-timeline-preview .mmc-preview-main-actions { flex: 1 1 auto; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.mmc-preview-export {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 100%;
  box-sizing: border-box; padding: 2px; border: 1px solid var(--mmc-line); border-radius: 10px;
  background: var(--mmc-surface);
}
.mmc-preview-export-count {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0;
  padding-inline: 6px 2px; color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
}
.mmc-preview-export select {
  max-width: 100%; min-height: calc(26px * var(--mmc-type)); padding-inline: 5px;
  border: 1px solid var(--mmc-line); border-radius: 7px;
  background: var(--mmc-surface-2); color: var(--mmc-text); font: inherit;
}
.mmc-preview-export select:disabled { opacity: .6; }
.mmc-preview-export .mmc-pill { margin: 0; }
.mmc-preview-repeat-details:not([hidden]) {
  display: flex; align-items: center; flex-wrap: wrap; flex: none; gap: 6px; min-width: 0;
}
.mmc-preview-repeat-details > span {
  padding: 4px 8px; border: 1px solid var(--mmc-line); border-radius: 999px;
  background: var(--mmc-surface); color: var(--mmc-dim); font-size: calc(11px * var(--mmc-type));
  font-variant-numeric: tabular-nums;
}
.mmc-preview-repeat-details > .mmc-preview-repeat-duration { color: var(--mmc-text); }
.mmc-timeline-preview .mmc-adopted-actions {
  flex: none; padding: 8px; background: var(--mmc-surface); border: 1px solid var(--mmc-line); border-radius: 8px;
}
.mmc-timeline-preview .mmc-adopted-actions[hidden] { display: none; }
.mmc-timeline-preview .mmc-adopted-warning {
  flex: none; max-height: none; overflow: visible; overflow-wrap: anywhere;
}
.mmc-timeline-preview .mmc-adopted-report, .mmc-timeline-preview .mmc-adopted-joint {
  flex: none; min-width: 0; overflow-wrap: anywhere;
}
.mmc-timeline-preview .mmc-reference-preview-stage { flex: 1 0 135px; min-height: 135px; border-radius: 0; }
.mmc-timeline-preview .mmc-reference-preview-empty-message { padding: 12px; }
.mmc-adopted-screen > video.mmc-stage-video {
  width: 100%; height: 100%; min-width: 0; min-height: 0; max-height: 100%; object-fit: contain; border-radius: 0;
}
.mmc-adopted-player:fullscreen { height: 100%; background: #101010; }
.mmc-adopted-player .mmc-adopted-transport {
  flex: none; min-width: 0; grid-template-columns: auto minmax(24px, 1fr) auto auto auto auto;
  gap: 4px 6px; padding: 4px 8px; background: var(--mmc-surface); color: var(--mmc-text);
}
.mmc-adopted-transport button {
  display: inline-grid; place-items: center; min-width: 28px; width: 28px; height: 28px;
  background: transparent; border: 0; border-radius: 50%; color: inherit; padding: 0; cursor: pointer;
}
.mmc-adopted-transport button:hover, .mmc-adopted-transport button:focus-visible { background: var(--mmc-surface-3); }
.mmc-adopted-transport input[type=range] { min-width: 0; accent-color: var(--mmc-accent); margin: 0; cursor: pointer; }
.mmc-adopted-audio { display: inline-flex; align-items: center; gap: 0; }
.mmc-adopted-audio input { width: 0; opacity: 0; }
.mmc-adopted-audio:hover input, .mmc-adopted-audio:focus-within input { width: 42px; opacity: 1; }
.mmc-adopted-transport .mmc-adopted-segment:empty { display: none; }
@media (max-width: 520px) {
  .mmc-adopted-player .mmc-adopted-transport { grid-template-columns: auto minmax(24px,1fr) auto auto auto; padding-inline: 4px; gap: 3px; }
  .mmc-timeline-preview .mmc-reference-preview-head { flex-wrap: wrap; gap: 5px; }
  .mmc-timeline-preview .mmc-reference-preview-head strong { flex: 1 1 auto; }
}
`;
