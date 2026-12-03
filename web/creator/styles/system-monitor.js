export const css = `
.mmc-system-monitor {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
  min-width: 0; max-width: 100%; padding-top: 6px; border-top: 1px solid var(--mmc-line);
  font-size: calc(11px * var(--mmc-type)); line-height: 1.4; color: var(--mmc-text);
}
.mmc-system-monitor[hidden], .mmc-system-monitor-note[hidden] { display: none; }
.mmc-system-monitor-group {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 3px;
  min-width: 0; max-width: 100%; box-sizing: border-box;
  padding: 2px; border: 1px solid var(--mmc-line); border-radius: 6px;
}
.mmc-system-monitor-device {
  padding: 1px 3px; font-weight: 600; white-space: nowrap;
}
.mmc-system-monitor-metric {
  display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 2px 4px;
  min-width: 0; max-width: 100%; box-sizing: border-box; padding: 1px 4px; border-radius: 3px;
  background-color: var(--mmc-scrim-2);
  --mmc-monitor-color: var(--mmc-accent);
}
.mmc-system-monitor-metric[data-monitor-metric="cpu"] { --mmc-monitor-color: #6dbd82; }
.mmc-system-monitor-metric[data-monitor-metric="ram"] { --mmc-monitor-color: #4fb1a7; }
.mmc-system-monitor-metric[data-monitor-metric="gpu"] { --mmc-monitor-color: #6caff4; }
.mmc-system-monitor-metric[data-monitor-metric="vram"] { --mmc-monitor-color: #a792e9; }
.mmc-system-monitor[data-style="bars"] .mmc-system-monitor-metric {
  background-image: linear-gradient(to right, color-mix(in srgb, var(--mmc-monitor-color) 23%, transparent) var(--mmc-monitor-fill, 0%), transparent var(--mmc-monitor-fill, 0%));
}
.mmc-system-monitor-label { color: var(--mmc-dim); }
.mmc-system-monitor-value { min-width: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.mmc-system-monitor-note { min-width: 0; overflow-wrap: anywhere; color: var(--mmc-dim); }
`;
