// The turbo switch: one pill that throws an H3 distillation LoRA onto the run.
//
// Thrown on, it adds the chosen LoRA and applies its step count and flow
// shifts. Thrown off, it removes the entry and restores those values.
// Ordinary turbo files leave sampler/scheduler alone. Pika explicitly owns
// CFG and its fixed sigma profile, while retaining the old values. LCM is
// selected once on entry; the sampler remains an editable user choice.
//
// The LoRA itself is a normal entry the whole way: the manager's card, the
// chip's ✕ and the strength slider all work on it, which is the point — the
// switch is a shortcut into the stack, not a second stack. When the entry is
// removed or disabled elsewhere, `sync` releases its steps and shifts too.

import { el, icon } from "./dom.js";
import { openChoicePopover, openNotePopover, stepperPill } from "./pills.js";
import { listLoraNames, identifyPika, uiSetting, patchSettings } from "./api.js";
import * as S from "./state.js";
import { t } from "./i18n.js";

// The LoRA names, for the two pickers here. The manager's listing carries
// cards and sidecars; a choice popover only needs the names.
//
// Cached for the life of the page once a fetch *succeeds* — a failure leaves it
// unloaded so the next draw or press simply asks again. Caching the failure was
// the old behaviour, and a request racing the extension's routes at load time
// pinned every picker on this page to an empty list until reload.
//
// Names only, off their own route: the folder listing stats every file and
// reads a sidecar per row, which on a fresh start of a large folder is minutes
// during which a press opened nothing (issue #41) — and it is capped at the
// newest files, so a distillation older than the cap was never offered.
let names = null;
let inflight = null;

export function loadLoraNames(onReady) {
  if (names) { onReady?.(); return; }
  inflight ??= listLoraNames()
    .then((listed) => { names = listed; })
    .catch(() => {})
    .finally(() => { inflight = null; });
  if (onReady) inflight.then(onReady);
}

/** The manager's Rescan reaches this cache too: a button that says "look
 *  again" has to reach every copy of the list, not just the manager's own. */
export function forgetLoraNames() { names = null; }

/** Ask the folder again behind a list that is already drawn, and say so only
 *  when it came back different. A distillation dropped into models/loras
 *  after the page loaded was invisible to every turbo picker until a reload,
 *  and a picker that cannot see a file that is there reads as one that will
 *  not take it. Same shape as `models.refreshCatalog`. */
export function refreshLoraNames(onChanged) {
  listLoraNames().then((listed) => {
    const same = JSON.stringify(listed) === JSON.stringify(names);
    names = listed;
    if (!same) onChanged?.();
  }).catch(() => {});           // a failed re-ask leaves what is already here
}

export const loraNames = () => names ?? [];

/** Whether a filename says it is a distillation LoRA. Every released H3 family
 *  does — "turbo" in larryvrh's, lightx2v's and Kijai's names alike — so the
 *  picker leads with these and keeps the character LoRAs out of the way. */
const looksTurbo = (name) => /turbo|distill|pika|피카/i.test(name);
const pikaName = (name) => /pika|피카/i.test(String(name || "").split(/[\\/]/).pop());
export function mergedPika(container) {
  if (!container?.models || S.pieceFamily(container) !== S.DEFAULT_VIDEO_FAMILY) return null;
  const used = Array.isArray(container.segments) ? S.timelineCheckpoints(container)
    : S.effectiveCheckpoints(container);
  const matched = used.filter(task => ["ref2va", "fl2va"].includes(task) && pikaName(container.models[task]));
  if (!matched.length) return null;
  return { task: matched.length === 1 ? matched[0] : "", filename: container.models[matched[0]],
    key: matched.map(task => `${task}:${container.models[task]}`).join("|"), mixed: matched.length < used.length };
}
export const isPika = (container) => S.pieceFamily(container) === S.DEFAULT_VIDEO_FAMILY
  && (Boolean(mergedPika(container)) || !!container?.turbo?.lora
    && (container.turbo.profile === "pika" || pikaName(container.turbo.lora)));
export function manualSigmaSteps() {
  if (uiSetting("h3_manual_sigmas_enabled", false) !== true) return null;
  const text = String(uiSetting("h3_manual_sigmas", "")).trim().replace(/^\[([\s\S]*)\]$/, "$1");
  const values = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  return values.length >= 2 && values.length <= 10001 && values.every((n, i) => Number.isFinite(n) && n >= 0 && (!i || n < values[i - 1]))
    && values.at(-1) === 0 ? values.length - 1 : null;
}
const identityRequests = new WeakMap();

function releaseVdnForPika(container, widgetIO) {
  if (!isPika(container)) return;
  const control = S.widgetsOf(S.pieceFamily(container)).find((item) => item.id === "vdn");
  if (control && S.vdnOn(S.pieceFamily(container), widgetIO.value)) widgetIO.set("vdn", control.off);
}

function restorePika(turbo, set) {
  if (!turbo.saved) return;
  if (typeof turbo.saved.pika_sampler === "string") set("sampler_name", turbo.saved.pika_sampler);
  if (Number.isFinite(turbo.saved.pika_cfg)) set("cfg", turbo.saved.pika_cfg);
  delete turbo.saved.pika_sampler;
  delete turbo.saved.pika_cfg;
  turbo.pika_sampler_manual = false;
}

// A late hash response must not apply to a different file or another throw.
function identifySelected(container, name, widgetIO, onReady) {
  const token = {};
  identityRequests.set(container, token);
  if (!name || S.pieceFamily(container) !== S.DEFAULT_VIDEO_FAMILY) return;
  identifyPika(name).then((identity) => {
    const turbo = container.turbo;
    if (identityRequests.get(container) !== token || turbo?.lora !== name || mergedPika(container)) return;
    const profile = identity.profile === "pika" || identity.pika === true || pikaName(name) ? "pika" : "";
    const changed = turbo.profile !== profile || turbo.pika_task !== (identity.task || "");
    turbo.profile = profile;
    turbo.pika_task = profile ? identity.task || "" : "";
    if (changed && turbo.on) { releaseVdnForPika(container, widgetIO); throwOn(container, widgetIO); }
    if (changed) onReady?.();
  }).catch(() => { /* filename recognition remains usable with an older server */ });
}

const SHOW_ALL = "— show all —";

/** The lora-less choice: some turbo checkpoints ship with the distillation
 *  merged into the weights, and those want the step drop with no LoRA at all. */
export const NO_LORA = "— no LoRA · merged checkpoint —";

/**
 * The turbo file list, filtered to names that say turbo, with the full folder
 * one press away. A wrongly-named distill is reachable, not hidden — and when
 * nothing matches the filter at all, the full list is what opens.
 */
function openTurboChoice(anchor, { value, onPick, includeNone = false, all = false, retried = false }) {
  // Not loaded yet — the first fetch is started lazily and can have failed
  // once. One retry per press: fetch, then open with whatever arrived. The
  // press is answered at once with a note, because on a cold start core is
  // still walking the model folders and a press that shows nothing for the
  // length of that walk reads as a pill that does not work. The note is
  // replaced by the list when it lands, and is left standing, reworded, when
  // it does not.
  if (names === null && !retried) {
    const closeNote = openNotePopover(anchor, t("Scanning models/loras…"));
    loadLoraNames(() => {
      closeNote();
      if (!anchor.isConnected) return;
      if (names === null) {
        openNotePopover(anchor, t("Could not list models/loras — press again to retry."));
        return;
      }
      openTurboChoice(anchor, { value, onPick, includeNone, all, retried: true });
    });
    return;
  }
  const matched = loraNames().filter(looksTurbo);
  const showAll = all || !matched.length;
  const listed = showAll ? loraNames() : matched;
  // Drawn from the cache at once, re-asked behind it: a file added since the
  // page loaded replaces the open list rather than waiting for a reload.
  if (!retried) {
    refreshLoraNames(() => {
      if (!popover?.open() || !anchor.isConnected) return;
      popover.close();
      openTurboChoice(anchor, { value, onPick, includeNone, all, retried: true });
    });
  }
  const popover = openChoicePopover(anchor, {
    title: showAll ? t("Turbo LoRA — all files") : t("Turbo LoRA"),
    find: true,
    options: [
      ...(includeNone ? [typeof includeNone === "string" ? t(includeNone) : t("— none —")] : []),
      ...listed,
      // Only when it would add something: a filter that matched everything has
      // nothing more to show.
      ...(showAll || matched.length === loraNames().length ? [] : [t(SHOW_ALL)]),
    ],
    value,
    onPick: (picked) => {
      if (picked === t(SHOW_ALL)) {
        openTurboChoice(anchor, { value, onPick, includeNone, all: true });
        return;
      }
      onPick(picked);
    },
  });
}

/** The entry the switch owns, if it is in the stack at all. */
const entryOf = (container) => (container.turbo?.lora ? S.findLora(container, container.turbo.lora) : null);

/** Engaged means present *and* enabled: the manager's quick-disable counts as
 *  switching off, because that is what it is for.
 *
 *  With no file chosen there is nothing to reconcile against — that is the
 *  merged-checkpoint mode, where the distillation is baked into the weights
 *  the user picked and the switch only adjusts its step count. */
const engaged = (container) => {
  if (mergedPika(container)) return true;
  if (!container.turbo?.lora) return true;
  const entry = entryOf(container);
  return !!entry && entry.enabled !== false && Math.round((Number(entry.strength) || 0) * 100) !== 0;
};

/** Widget IO, as the editor and the timeline body both provide it:
 *  `value(name, fallback)` and `set(name, value)` over the real ComfyUI widgets. */

function throwOn(container, { value, set }) {
  // The step table, flow shifts and LoRA strength come from the family or
  // the picked file. Sampler and scheduler remain manual choices.
  const family = S.pieceFamily(container);
  const turbo = container.turbo;
  // Under VDN-H3 the stage's own adapter is the distillation and the file is
  // left off the run, so the step count and shifts are the stage's. The
  // file still goes into the stack when there is one: VDN off again is an
  // ordinary turbo run on it, with nothing to re-pick.
  const vdn = S.vdnOn(family, value);
  const pika = isPika(container) && !vdn;
  // No file is the merged-checkpoint mode: the distillation is already in the
  // weights, so the switch changes only the step count.
  if (turbo.lora && !mergedPika(container)) {
    const entry = entryOf(container);
    if (entry) {
      entry.enabled = true;
      if (Math.round((Number(entry.strength) || 0) * 100) === 0) {
        entry.strength = pika ? 1 : S.turboStrength(turbo.lora, family);
      }
      if (pika) entry.strength = 1;
    } else {
      const added = S.addLora(container, turbo.lora, []);
      if (added) added.strength = pika ? 1 : S.turboStrength(turbo.lora, family);
    }
    if (pika && ["ref2va", "fl2va"].includes(turbo.pika_task)) {
      const selected = entryOf(container);
      if (selected) selected.modes = [turbo.pika_task];
    }
  }
  // Save steps and shifts once per throw, not per quality change.
  if (!turbo.on || !turbo.saved) {
    turbo.saved = {
      steps: Number(value("steps", S.TURBO_RESET.steps)),
      shift_video: Number(value("shift_video", S.TURBO_RESET.shift_video)),
      shift_audio: Number(value("shift_audio", S.TURBO_RESET.shift_audio)),
    };
  }
  turbo.on = true;
  if (pika) {
    if (turbo.profile !== "pika_merged") turbo.profile = "pika";
    turbo.saved ??= {};
    if (!("pika_sampler" in turbo.saved)) {
      turbo.saved.pika_sampler = String(value("sampler_name", S.TURBO_RESET.sampler_name));
      turbo.pika_sampler_manual = false;
      set("sampler_name", "lcm");
    }
    if (!("pika_cfg" in turbo.saved)) turbo.saved.pika_cfg = Number(value("cfg", 1));
    set("cfg", 1);
    set("steps", manualSigmaSteps() ?? 6);
    set("shift_video", 12);
    set("shift_audio", 3);
    return;
  }
  restorePika(turbo, set);
  // The step table is the family's unless the picked file owns one.
  const steps = S.turboSteps(turbo.lora, family, vdn);
  set("steps", steps[turbo.quality] ?? steps.medium ?? S.TURBO_STEPS.medium);
  // The flow shifts the picked family's card was distilled against — part of
  // the same contract as the step count, so they are thrown and released with
  // the row. Merged-checkpoint mode keeps the row's own values: the schedule
  // is the checkpoint's business and the user picked it. Under VDN they are
  // the stage's, file or no file — the adapter, not the file, is what runs.
  if (turbo.lora || vdn) {
    const preset = S.turboPreset(turbo.lora, family, vdn);
    set("shift_video", preset.shift_video);
    set("shift_audio", preset.shift_audio);
  }
}

function throwOff(container, { set }, { removeEntry = true } = {}) {
  const turbo = container.turbo;
  if (removeEntry && turbo.lora && turbo.profile !== "pika_merged") S.removeLora(container, turbo.lora);
  const saved = turbo.saved ?? S.TURBO_RESET;
  restorePika(turbo, set);
  set("steps", saved.steps);
  set("shift_video", saved.shift_video ?? S.TURBO_RESET.shift_video);
  set("shift_audio", saved.shift_audio ?? S.TURBO_RESET.shift_audio);
  turbo.on = false;
  turbo.saved = null;
  turbo.byVdn = false;
}

/**
 * The VDN-H3 pill was thrown, `on` or off — keep the switch in step.
 *
 * On throws turbo with it: the stage's 8-step adapter follows the switch, and
 * a stage sampled at the row's twenty res_multistep steps is the 50-step model
 * run short. No file is needed to throw — the adapter is the distillation — so
 * a switch that was never given one engages in merged mode for the stage's
 * sake, and off again releases it, since with no file there is nothing left
 * for it to be on. A switch with a file, or already on, is re-thrown so the
 * steps and shifts move between the stage's numbers and the file's. Sampler
 * and scheduler stay unchanged in either direction.
 */
export function syncVdn(container, widgetIO, on) {
  const turbo = container.turbo;
  if (!turbo) return;
  if (on) {
    if (!turbo.on) turbo.byVdn = !turbo.lora && !turbo.merged;
    throwOn(container, widgetIO);
    return;
  }
  if (!turbo.on) return;
  if (turbo.byVdn) { throwOff(container, widgetIO); return; }
  throwOn(container, widgetIO);
}

/**
 * Reconcile the switch with the stack, on every commit.
 *
 * The entry can leave the stack without the pill being touched — the chip's ✕,
 * the manager's card, a strength dragged to zero — and each of those means
 * "turbo off", so its steps and shifts come back too. The one asymmetry: an
 * entry re-enabled by hand does not throw the switch, because nothing was saved
 * and silently rewriting the steps under someone editing a card is worse than
 * leaving the pill for them to press.
 */
const syncing = new WeakSet();
export function sync(container, widgetIO) {
  if (!container?.turbo || syncing.has(container)) return false;
  syncing.add(container);
  try {
    const turbo = container.turbo, merged = mergedPika(container);
    if (merged) {
      const entering = turbo.profile !== "pika_merged" || turbo.pika_route_key !== merged.key || !turbo.on;
      if (!entering) return false;
      // Only the turbo switch's own Pika entry is removed. Independently
      // managed style LoRAs retain their order, strength and route selection.
      if (turbo.lora && (turbo.profile === "pika" || pikaName(turbo.lora))) {
        S.removeLora(container, turbo.lora); turbo.lora = "";
      }
      identityRequests.delete(container);
      turbo.profile = "pika_merged";
      turbo.pika_checkpoint = merged.filename;
      turbo.pika_route_key = merged.key;
      turbo.pika_task = merged.task;
      turbo.merged = true; turbo.byVdn = false;
      releaseVdnForPika(container, widgetIO);
      throwOn(container, widgetIO);
      return true;
    }
    if (turbo.profile === "pika_merged") {
      if (turbo.on) throwOff(container, widgetIO, { removeEntry: false });
      turbo.profile = ""; turbo.pika_task = ""; turbo.pika_checkpoint = "";
      turbo.pika_route_key = ""; turbo.pika_sampler_manual = false; turbo.merged = false;
      return true;
    }
    if (container.turbo?.on && !engaged(container)) {
      throwOff(container, widgetIO, { removeEntry: false });
      return true;
    }
    return false;
  } finally { syncing.delete(container); }
}

/** Swap which file the switch reaches for — from the weights popover. Engaged,
 *  the entries swap with it so the run never carries both distills at once.
 *  Swapping to *none* keeps the switch thrown: that is the statement "my
 *  checkpoint is already distilled", not "slow back down". */
export function setTurboLora(container, name, widgetIO, onReady) {
  const turbo = container.turbo;
  if (mergedPika(container)) { sync(container, widgetIO); return; }
  const was = turbo.lora;
  if (name === was) { identifySelected(container, name, widgetIO, onReady); return; }
  // Another recognizable Pika adapter stays in the same sampling profile;
  // a manual sampler choice must not be reset by merely swapping its file.
  if (!(isPika(container) && pikaName(name))) restorePika(turbo, widgetIO.set);
  turbo.lora = name;
  turbo.profile = pikaName(name) ? "pika" : "";
  turbo.pika_task = "";
  if (turbo.on) {
    if (was) S.removeLora(container, was);
    releaseVdnForPika(container, widgetIO);
    throwOn(container, widgetIO);
  }
  identifySelected(container, name, widgetIO, onReady);
}

const QUALITY_TITLE = {
  draft: "4 steps — the fast look. Softer detail; heavy motion can smear.",
  medium: "6 steps — the comfort zone the turbo LoRAs were tuned for.",
  good: "8 steps — about as close to a native 20-step render as a distill gets. "
      + "Past 8 they over-sharpen rather than improve.",
};

/**
 * The switch and, while it is on, the quality stops. Drawn on the sampler row
 * with the other accelerators, because that is what it is — and lit the same
 * way, because a render with it on is not a native render.
 *
 * @param {object} spec
 * @param {object} spec.container   a state or a timeline: `.loras`, `.turbo`
 * @param {(name, fallback) => any} spec.value
 * @param {(name, value) => void} spec.set
 * @param {() => void} spec.onCommit  serialize the container after a change
 */
export function turboPills({ container, value, set, onCommit }) {
  if (sync(container, { value, set })) queueMicrotask(() => onCommit?.());
  const turbo = container.turbo;
  const on = turbo.on && engaged(container);
  const pika = isPika(container);
  const merged = mergedPika(container);
  const manual = uiSetting("h3_manual_sigmas_enabled", false) === true;
  // The lead-in is this machine's setting, not this node's, and it is in force
  // on every turbo render made here — so the row carries it rather than leaving
  // a render that samples its opening on the base weights looking identical to
  // one that does not. Only where there is a LoRA to hold off: a merged
  // checkpoint has none. See `settings.js` and `render.LeadIn`.
  const lead = turbo.lora ? Number(uiSetting("turbo_lead_in", 0)) || 0 : 0;
  const short = (name) => name.split("/").pop().replace(/\.[^.]+$/, "");
  const pills = [];

  // So the first press has a list to offer rather than a spinner: cached after
  // the first fetch, and only started at all while no file is picked yet.
  if (!turbo.lora && !merged) loadLoraNames();

  // Show the actual manual choice, not a recommended combination.
  const vdn = S.vdnOn(S.pieceFamily(container), value);
  const rowName = pika && on ? `${value("sampler_name", "lcm")} + ${t(manual ? "Manual sigmas" : "Fixed sigmas · Pika")}`
    : `${value("sampler_name", S.TURBO_RESET.sampler_name)} + ${manual ? t("Manual sigmas") : value("scheduler", S.TURBO_RESET.scheduler)}`;
  const rowSteps = S.turboSteps(turbo.lora, S.pieceFamily(container), vdn)[turbo.quality]
    ?? S.TURBO_STEPS.medium;

  // One pill for everything turbo: the switch, which file, the quality stops
  // and the lead-in, divided by hairlines. They were three or four loose pills
  // and read as unrelated settings — a "med 6" two chips away from the switch
  // that put it there. `parts` is the pill's contents; it is closed at the end.
  const parts = [
    el("button", {
      class: "mmc-turbo-main",
      title: pika
        ? t(merged ? "Pika is already merged into the routed checkpoint. No extra Pika turbo LoRA is needed. LCM is selected initially and remains editable. CFG 1.0, shifts 12/3 and the fixed 6-step sigmas apply unless Manual sigmas is enabled. Other routed checkpoints keep their previous sampling values."
          : "Pika: LCM is selected initially and remains editable. CFG 1.0, LoRA strength 1.0 and shifts 12/3. Uses 6 steps unless Manual sigmas is enabled. Turbo lead-in is skipped. Switching off restores your previous sampling values.")
          + (vdn && on ? " " + t("Pika and VDN cannot run together. Turn VDN off before rendering.") : "")
        : on
        ? vdn
          ? t("Turbo — VDN-H3's own adapter at {steps} steps, {row}; the turbo file stays off the run. "
            + "Switching off restores steps and flow shifts. The selected sampler and scheduler stay unchanged.",
            { steps: value("steps", "?"), row: rowName })
        : turbo.lora
          ? t("Turbo — running on {lora} at {steps} steps, {row}. "
            + "Switching off removes the LoRA and restores steps and flow shifts. The selected sampler and scheduler stay unchanged.",
            { lora: turbo.lora, steps: value("steps", "?"), row: rowName })
          : t("Turbo — {steps} steps, {row}, no LoRA: the checkpoint is "
            + "taken to be a merged distill. Switching off restores steps and flow shifts. The selected sampler and scheduler stay unchanged.",
            { steps: value("steps", "?"), row: rowName })
        : vdn
          ? t("Turbo off — the VDN-H3 stage runs without its 8-step adapter. On, it enables the adapter "
            + "and sets {steps} steps. The selected sampler and scheduler stay unchanged.", { steps: rowSteps })
        : turbo.lora
          ? t("Turbo off. On, it adds {lora} and sets the steps and flow shifts for the picked quality. "
            + "The selected sampler and scheduler stay unchanged.", { lora: turbo.lora })
          : t("Turbo off. The first press picks which distillation LoRA it engages — or none, "
            + "for a checkpoint with the distillation already merged in."),
      onclick: (event) => {
        if (merged) {
          openNotePopover(event.currentTarget, t("Pika is built into this checkpoint and stays on. Select a non-Pika checkpoint to leave this profile. The sampler remains editable."));
          return;
        }
        if (turbo.on) {
          throwOff(container, { value, set });
          onCommit();
        } else if (turbo.lora || turbo.merged || vdn) {
          // Under VDN no file is needed: the stage's adapter is the distillation.
          if (vdn && !turbo.lora && !turbo.merged) turbo.byVdn = true;
          releaseVdnForPika(container, { value, set });
          throwOn(container, { value, set });
          identifySelected(container, turbo.lora, { value, set }, onCommit);
          onCommit();
        } else {
          // No file picked yet: the first press is the picking. Engaging on the
          // spot rather than sending anyone to the weights popover — the pill
          // was pressed to go faster, not to configure something. "No LoRA" is
          // a real answer: merged turbo checkpoints carry their distillation
          // in the weights, and the user picking it is trusted to know that.
          openTurboChoice(event.currentTarget, {
            includeNone: NO_LORA,
            value: "",
            onPick: (picked) => {
              if (picked === t(NO_LORA)) turbo.merged = true;
              else setTurboLora(container, picked, { value, set }, onCommit);
              releaseVdnForPika(container, { value, set });
              throwOn(container, { value, set });
              onCommit();
            },
          });
        }
      },
    // Just the state. The filename used to ride here and was the widest thing
    // on the row by a factor of four — forty characters of
    // `minimax_h3_turbo_v4_step600_ema_pruned_comfyui` for a decision made once,
    // the day the file was downloaded, crowding out the numbers that are
    // actually dialled. It is named in the tooltip, in the picker beside this,
    // and in the weights popover. "merged" stays: that is not which file, it is
    // that there is no file, which changes what the switch does.
    }, [icon("bolt", 16), el("span", {
      text: merged ? t("Pika merged checkpoint")
        : pika ? t(on ? "turbo · Pika" : "Pika · off") : !on ? t("turbo off")
        : turbo.lora ? t("turbo")
        : t("turbo · merged"),
    })]),
    // Which file, as its own control — the seed pill's shape: the big half
    // throws the switch, the small half changes what it throws. Only once
    // there is something to change; before that the big half is the picker.
    // Merged mode counts as something to change: without this the choice
    // "no LoRA" was final for the node's whole life, because the big half
    // remembers it and never asks again.
    ...(!merged && (turbo.lora || turbo.merged) ? [el("button", {
      class: "mmc-step mmc-turbo-pick",
      title: (turbo.lora
          ? t("Pick a different turbo LoRA — now {lora}.", { lora: turbo.lora })
          : t("Pick a turbo LoRA — now none: the checkpoint is taken to be a merged distill."))
           + (on ? " " + t("Swapped in place: the run never carries both distills at once.") : ""),
      onclick: (event) => openTurboChoice(event.currentTarget, {
        includeNone: NO_LORA,
        value: turbo.lora || t(NO_LORA),
        onPick: (picked) => {
          turbo.merged = picked === t(NO_LORA);
          setTurboLora(container, picked === t(NO_LORA) ? "" : picked, { value, set }, onCommit);
          onCommit();
        },
      }),
    }, [icon("chevron", 14)])] : []),
  ];

  // Only while it is doing something, like the spectrum blend: off, the
  // qualities are a setting for a feature not in use.
  // Not under VDN either: a DMD stage has one count, and three stops writing
  // the same eight would be a control with nothing to choose.
  if (on && pika) {
    parts.push(el("span", { class: "mmc-turbo-opt", text: t("{n} steps", { n: manualSigmaSteps() ?? 6 }),
      title: t(manual ? "Manual sigmas" : "Fixed sigmas · Pika") }));
  } else if (on && !vdn && !manual) {
    const steps = Number(value("steps", 0));
    // The picked file's table, which is the family's for everything that does
    // not name its own. A file with its own counts describes them itself rather
    // than through the three stock sentences, which would be about numbers it
    // is not running.
    const table = S.turboSteps(turbo.lora, S.pieceFamily(container));
    const own = S.turboPreset(turbo.lora, S.pieceFamily(container)).note;
    parts.push(...S.TURBO_QUALITIES.map((quality) => el("button", {
      class: "mmc-turbo-opt",
      // Pressed is derived from the real steps widget, so a hand-edited step
      // count un-presses all three rather than one of them lying about it.
      "aria-pressed": steps === table[quality],
      title: own
        ? t("{steps} steps.", { steps: table[quality] }) + " " + t(own)
        : t(QUALITY_TITLE[quality]),
      onclick: () => {
        turbo.quality = quality;
        set("steps", table[quality]);
        onCommit();
      },
    }, [
      el("span", { text: t(quality === "medium" ? "med" : quality) }),
      el("span", { class: "mmc-pill-sub", text: String(table[quality]) }),
    ])));
  }

  // The lead-in, beside the quality stops because it is a slice of exactly the
  // number they set: `lead 2/6` next to the `med 6` that made it six. A stepper
  // rather than stops of its own — it is a plain count with a natural zero, and
  // the row already spells counts this way (steps, cfg, the two shifts).
  //
  // Shown as a fraction because the numerator alone means nothing: two of four
  // is half the render on the base weights, two of eight is a quarter. Lit only
  // when it is doing something, like every other accelerator on this row.
  //
  // Writing here writes the settings file — this is a shortcut into the one
  // answer that page holds, not a second copy of it, the same bargain the
  // switch strikes with the LoRA stack. Other open nodes pick it up when they
  // next redraw.
  // Advanced, like the two accelerators it sits beside: a lead-in is a claim
  // about how a distillation should be used, and a row that never makes that
  // claim should not have to carry the control for it. In force is still
  // visible — a lead-in that is set shows its pill whatever the setting says,
  // because a number that is changing the render must never be off screen.
  if (on && !pika && turbo.lora && (uiSetting("advanced", false) === true || lead > 0)) {
    const steps = Number(value("steps", 0)) || 0;
    parts.push(stepperPill({
      value: lead, min: 0, max: Math.min(S.TURBO_LEAD_MAX, Math.max(0, steps - 1)),
      step: 1, width: "44px", seg: true,
      className: lead ? "accel-on" : "",
      // Parenthesised: `+` binds tighter than `:`, and without them the last
      // sentence would only ever appear on the off branch.
      title: (lead
        ? t("Turbo lead-in: the first {n} of these {steps} steps sample with the "
          + "distillation held off the checkpoint, and the rest finish on it. "
          + "One seed, one schedule — this only moves where the LoRA takes over.",
          { n: lead, steps })
        : t("Turbo lead-in — off. A distillation decides a shot in far fewer steps "
          + "than the model would, which is what makes a turbo render stop "
          + "following the prompt. Hand the opening steps back and the rest of "
          + "the same schedule still finishes on the LoRA."))
        + " " + t("This machine's setting, not this workflow's — the same one on "
                + "the settings page."),
      format: (n) => (n ? t("lead {n}/{steps}", { n, steps }) : t("lead off")),
      onChange: (next) => { patchSettings({ turbo_lead_in: next }).then(onCommit); onCommit(); },
    }));
  }

  pills.push(el("div", { class: `mmc-pill mmc-turbo-seg${on ? " accel-on" : ""}` }, parts));
  return pills;
}

/**
 * The weights-popover row: which file the switch reaches for. Listed with the
 * files because it is the same kind of decision — made once when the LoRA is
 * downloaded — and `openChoicePopover`d like every other row there.
 */
export function turboRow({ container, widgetIO, onChange }) {
  const NONE = "— none —";
  const turbo = container.turbo;
  const merged = mergedPika(container);
  return el("div", { class: "mmc-weight-row" }, [
    el("span", { class: "mmc-weight-name", text: t("Turbo LoRA") }),
    el("button", {
      class: `mmc-weight-file${turbo.lora ? "" : " empty"}`,
      disabled: Boolean(merged),
      title: t(merged ? "Pika is already merged into the routed checkpoint. No extra Pika turbo LoRA is needed."
        : "Pika files are recognized by pika or 피카 in the filename, or a known official file hash. Pika initially selects LCM; you can change the sampler afterwards. Other turbo files keep your sampler and scheduler."),
      text: merged ? t("Pika merged checkpoint") : turbo.lora || (turbo.merged ? t("no LoRA · merged checkpoint") : t("not set")),
      onclick: (event) => openTurboChoice(event.currentTarget, {
        includeNone: true,
        value: turbo.lora || t(NONE),
        onPick: (picked) => {
          if (picked === t(NONE)) turbo.merged = false;
          setTurboLora(container, picked === t(NONE) ? "" : picked, widgetIO, onChange);
          onChange();
        },
      }),
    }),
  ]);
}
