export const css = `
.mmc-modal.mmc-saved-chip-dialog {
  width: min(620px, calc(100vw - 24px)); height: auto; min-height: 0; max-height: calc(100dvh - 24px);
}
.mmc-saved-chip-dialog .mmc-modal-head { justify-content: space-between; gap: 12px; }
.mmc-saved-chip-dialog .mmc-modal-head strong { min-width: 0; overflow-wrap: anywhere; }
.mmc-saved-chip-body { display: grid; gap: 10px; padding: 14px; }
.mmc-saved-chip-body textarea {
  box-sizing: border-box; width: 100%; min-width: 0; max-height: 42dvh; padding: 10px; resize: vertical;
  border: 1px solid var(--mmc-line); border-radius: 10px; background: var(--mmc-surface); color: var(--mmc-text); font: inherit;
}
.mmc-saved-chip-approval { display: flex; align-items: flex-start; gap: 8px; }
.mmc-saved-chip-approval[hidden], .mmc-saved-chip-notice:empty { display: none; }
.mmc-saved-chip-notice { margin: 0; color: var(--mmc-accent); }
.mmc-saved-chip-actions {
  display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; border-top: 1px solid var(--mmc-line); padding: 12px 14px;
}
.mmc-saved-chip-actions > button:first-child { margin-inline-end: auto; }
`;
