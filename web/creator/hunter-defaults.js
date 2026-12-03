export const HUNTER_DEFAULTS = {
  count: 3, short_edge: 0, candidate_steps: 6, final_steps: 2, final_audio_mode: "original",
};
export const HUNTER_COUNTS = [3, 2, 1];
export const HUNTER_RESOLUTIONS = [[0, "Auto"], [384, "384 px"], [480, "480 px"], [640, "640 px"], [768, "768 px"]];
export const HUNTER_AUDIO = [["original", "Keep candidate audio"], ["refine", "Use second-pass audio"]];
export const HUNTER_STEP_PRESETS = [
  ["Standard", HUNTER_DEFAULTS.candidate_steps, HUNTER_DEFAULTS.final_steps],
  ["Pika fast preview", 4, 2],
];
