import { samplingBar } from "./sampling.js";

const LCM_GRAIN_STEPS = 8;
const usesLCMGrain = row => row?.steps === LCM_GRAIN_STEPS && row.sampler_name === "lcm";

function samplingSettings(settings, capability) {
  const defaults = capability?.legacy_row ?? capability?.row;
  return { ...defaults, exact_image_sigmas: true, ...settings.sampling };
}

function exactSampler(row, exact) {
  if (!exact || !row.exact_image_sigmas || row.steps !== exact.steps) return null;
  return exact.samplers.includes(row.sampler_name) ? row.sampler_name : exact.fallback_sampler;
}

export function sheetGrainAvailable(settings, capability) {
  if (settings.speed === "fast") return false;
  if (!settings.sampling) return true;
  const row = samplingSettings(settings, capability);
  if (capability?.grain_lcm_steps === LCM_GRAIN_STEPS && usesLCMGrain(row)) return true;
  const exact = capability?.exact_sigmas;
  const sampler = exactSampler(row, exact);
  return row.cfg === 1 && row.steps === exact?.steps
    && (sampler === "euler" || (capability?.grain_custom_sigmas && !sampler && row.sampler_name === "euler"));
}

export function sheetGrainNeedsBackend(settings, capability) {
  return settings.speed !== "fast" && usesLCMGrain(settings.sampling) && capability?.grain_lcm_steps !== LCM_GRAIN_STEPS;
}

export function sheetGrainPreset(settings, capability) {
  const exact = capability?.exact_sigmas;
  if (settings.speed === "fast" || sheetGrainNeedsBackend(settings, capability)
      || !Number.isInteger(exact?.steps) || !exact.samplers?.includes("euler")) return null;
  const row = samplingSettings(settings, capability);
  if (!capability.grain_custom_sigmas && !row.exact_image_sigmas) return null;
  return { ...row, steps: exact.steps, cfg: 1, sampler_name: "euler" };
}

export function sheetImageSampling({ settings, capability, disabled, onChange }) {
  if (!capability || settings.speed === "fast") return null;
  const row = samplingSettings(settings, capability);
  const exact = capability.exact_sigmas;
  const sampler = exactSampler(row, exact);
  const set = (name, value) => {
    if (!disabled) onChange({ ...row, [name]: value });
  };
  const controls = samplingBar({
    widgets: {
      steps: {}, cfg: {},
      sampler_name: { options: { values: capability.choices.sampler_name } },
      scheduler: { options: { values: capability.choices.scheduler } },
    },
    value: name => row[name],
    set,
    videoSigmas: false,
    accel: false,
    stepPresets: capability.step_presets,
    sigmaToggle: {
      enabled: row.exact_image_sigmas,
      active: Boolean(sampler),
      sampler,
      samplers: exact.samplers,
      set: enabled => set("exact_image_sigmas", enabled),
    },
  });
  controls.dataset.sheetSampling = "";
  if (disabled) {
    for (const button of controls.querySelectorAll("button,input")) button.disabled = true;
  }
  return controls;
}
