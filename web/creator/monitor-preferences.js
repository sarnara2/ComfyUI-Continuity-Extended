export const SYSTEM_MONITOR_INTERVALS = [0.5, 1, 1.5, 2];
export const SYSTEM_MONITOR_FIELDS = [
  ["cpu", "CPU usage"],
  ["ram", "RAM usage"],
  ["gpu", "GPU usage"],
  ["vram", "VRAM usage"],
  ["temperature", "GPU temperature"],
  ["power", "GPU power draw"],
];

export const SYSTEM_MONITOR_DEFAULTS = {
  enabled: true,
  style: "bars",
  interval: SYSTEM_MONITOR_INTERVALS[0],
  ...Object.fromEntries(SYSTEM_MONITOR_FIELDS.map(([key]) => [key, true])),
};
