import { api } from "../../../scripts/api.js";
import { currentSettings, noteProjectVideoAccess, primeSettings, uiSetting } from "./api.js";
import { el, icon, mountOverlay, releaseVideo } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { t } from "./i18n.js";
import { renderTaskPreview } from "./render-task-preview.js";
import { previewTransport, togglePlayerFullscreen } from "./preview-transport.js";
import { localizeDiagnostic } from "./server-messages.js";
import { elapsed } from "./stage.js";
import * as S from "./state.js";
import { HUNTER_DEFAULTS, HUNTER_COUNTS, HUNTER_RESOLUTIONS, HUNTER_AUDIO, HUNTER_STEP_PRESETS } from "./hunter-defaults.js";

const rooms = new WeakMap();
const stepDrafts = new WeakMap();
const stepFields = [["candidate_steps", "Steps per candidate"], ["final_steps", "Finalization steps"]];
const validSteps = value => Number.isInteger(value) && value >= 1 && value <= 200;
const press = (label, click, extra = {}) => el("button", { type: "button", class: "mmc-pill",
  text: t(label), onclick: click, ...extra });
const field = (label, input) => el("label", { class: "mmc-hunter-field" }, [el("span", { text: t(label) }), input]);
const choices = (options, label) => el("select", { "aria-label": t(label) }, options.map(([value, name]) =>
  el("option", { value: String(value), text: t(name) })));
const slotName = index => String.fromCharCode(65 + index);
const randomId = () => {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const id = crypto.getRandomValues(new Uint8Array(16));
  id[6] = (id[6] & 15) | 64; id[8] = (id[8] & 63) | 128;
  const hex = Array.from(id, b => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
};

function openStepsEditor(values, defaults, anchor, apply) {
  const title = t("Seed Hunter steps");
  let unmount;
  const close = () => {
    if (!unmount) return;
    unmount();
    unmount = null;
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  };
  const inputs = {};
  const fields = stepFields.map(([key, label]) => {
    const name = t(label);
    const input = inputs[key] = el("input", { type: "number", inputmode: "numeric", min: 1, max: 200, step: 1,
      required: true, value: values[key], "aria-label": name });
    const caption = t("Reset {field} to {n} steps", { field: name, n: defaults[key] });
    const reset = el("button", { class: "mmc-pill mmc-hunter-step-reset", type: "button", title: caption,
      "aria-label": caption, onclick: () => {
        input.value = String(defaults[key]);
        syncPresets();
      } }, [icon("rewind", 15)]);
    return el("div", { class: "mmc-hunter-step-row" }, [field(label, input), reset]);
  });
  const presets = HUNTER_STEP_PRESETS.map(([label, preview, final]) => {
    const text = t("{name} · {preview} / {final}", { name: t(label), preview, final });
    const button = el("button", { class: "mmc-pill mmc-hunter-step-preset", type: "button", text, onclick: () => {
      inputs.candidate_steps.value = String(preview);
      inputs.final_steps.value = String(final);
      syncPresets();
    } });
    return { button, preview, final };
  });
  function syncPresets() {
    for (const { button, preview, final } of presets) button.setAttribute("aria-pressed",
      String(inputs.candidate_steps.valueAsNumber === preview && inputs.final_steps.valueAsNumber === final));
  }
  for (const input of Object.values(inputs)) input.addEventListener("input", syncPresets);
  syncPresets();
  const form = el("form", { class: "mmc-hunter-step-modal", role: "dialog", "aria-modal": true, "aria-label": title,
    onsubmit: event => {
      event.preventDefault();
      const next = Object.fromEntries(stepFields.map(([key]) => [key, inputs[key].valueAsNumber]));
      if (!Object.values(next).every(validSteps)) return;
      apply(next);
      close();
    },
  }, [
    el("header", {}, [el("strong", { text: title }), el("button", { class: "mmc-close", type: "button",
      "aria-label": t("Close"), title: t("Close"), onclick: close }, [icon("close")])]),
    el("div", { class: "mmc-hunter-step-presets", role: "group", "aria-label": t("Recommended steps") },
      presets.map(item => item.button)),
    ...fields,
    el("footer", {}, [press("Cancel", close), el("button", { class: "mmc-pill mmc-hunter-primary",
      type: "submit", text: t("Save") })]),
  ]);
  form.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const items = form.querySelectorAll("button, input");
    if (document.activeElement !== (event.shiftKey ? items[0] : items[items.length - 1])) return;
    event.preventDefault();
    (event.shiftKey ? items[items.length - 1] : items[0]).focus();
  });
  const overlay = el("div", { class: "mmc-overlay mmc-hunter-step-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [form]);
  unmount = mountOverlay(overlay, close);
  inputs.candidate_steps.focus();
  return close;
}

function seedPill(label) {
  let fixed = false, used = false, locked = false, reviewing = false, last;
  let value = String(drawSeed());
  function drawSeed(previous) {
    const [next] = crypto.getRandomValues(new Uint32Array(1));
    return next === previous ? (next + 1) >>> 0 : next;
  }
  const input = el("input", { type: "text", inputmode: "numeric", maxlength: "16",
    autocomplete: "off", class: "mmc-seed-input", "aria-label": t(label),
    oninput: () => { value = input.value; } });
  const dice = el("button", { type: "button", class: "mmc-step mmc-seed-dice",
    title: t("Roll a new seed now"), "aria-label": t("Roll a new seed now"),
    onclick: () => setMode(true, String(drawSeed(Number(value)))) }, [icon("dice", 15)]);
  const rewind = el("button", { type: "button", class: "mmc-step mmc-seed-last",
    onclick: () => { if (last != null) setMode(true, String(last)); } }, [icon("rewind", 15)]);
  const kept = press("Fixed", () => setMode(true), { class: "mmc-hunter-seed-mode",
    title: t("Use this seed for every generation.") });
  const fresh = press("Random", () => { if (fixed) setMode(false, String(drawSeed(Number(value)))); },
    { class: "mmc-hunter-seed-mode", title: t("Draw a new seed for every generation.") });
  const root = el("div", { class: "mmc-hunter-field mmc-hunter-seed", role: "group", "aria-label": t(label) }, [
    el("span", { text: t(label) }),
    el("div", { class: "mmc-pill mmc-pill-group mmc-hunter-seed-pill" }, [dice, rewind, input, kept, fresh]),
  ]);
  function setMode(next, seed = value) {
    fixed = next; value = seed; used = false; paint();
  }
  function paint() {
    const highlighted = fixed || reviewing;
    const restore = last == null ? t("No seed recorded yet.") : t("Restore seed {seed}", { seed: last });
    kept.setAttribute("aria-pressed", String(highlighted));
    fresh.setAttribute("aria-pressed", String(!highlighted));
    dice.disabled = fresh.disabled = kept.disabled = locked || reviewing;
    rewind.disabled = locked || reviewing || last == null || (fixed && String(last) === value);
    rewind.title = restore;
    rewind.setAttribute("aria-label", restore);
    input.readOnly = locked || reviewing || !fixed;
    input.value = reviewing && last != null ? String(last) : value;
  }
  paint();
  return {
    root,
    sync(disabled, lastUsed, inspect = false) {
      locked = disabled; last = lastUsed; reviewing = inspect; paint();
    },
    read(reserve = 0) {
      if (!fixed && used) {
        value = String(drawSeed(Number(value))); used = false; paint();
      }
      const text = value.trim(), seed = Number(text);
      if (!/^\d+$/.test(text) || seed > Number.MAX_SAFE_INTEGER - reserve)
        throw new Error(t("Enter a whole seed within the supported range."));
      return seed;
    },
    accepted() { used = true; },
  };
}

export function hunterRefusal(view, card, pass) {
  if (!view.projectId || !view.queueAction) return "Open a saved project to use Seed Hunter.";
  if (S.pieceFamily(view.timeline) !== "h3") return "Seed Hunter requires MiniMax H3.";
  if (view.timeline.hybrid_windows?.mode && view.timeline.hybrid_windows.mode !== "off") return "Close Hybrid Windows before running Seed Hunter.";
  pass ??= S.passOf(view.timeline, view.timeline.segments.indexOf(card));
  if (!pass || S.isClip(card) || pass.segments.length !== 1) return "Seed Hunter needs one independently generated card.";
  if (S.isHeld(card)) return "Unlock this card to generate or adopt a candidate.";
  return "";
}

export function hunterButton(view, card, skin, pass) {
  const refusal = hunterRefusal(view, card, pass);
  return el("button", { type: "button", class: skin + " mmc-hunter-trigger", title: t(refusal || "Seed Hunter"),
    disabled: Boolean(refusal), "aria-haspopup": "dialog", onclick: event => {
      event.stopPropagation();
      if (!hunterRefusal(view, card)) showHunter(view, card, event.currentTarget);
    } }, [icon("dice", 13), el("span", { text: t("Seed Hunter") })]);
}

export function closeTimelineHunters(view) {
  for (const room of rooms.get(view)?.values() ?? []) room.dispose();
  rooms.delete(view);
}

async function showHunter(view, card, anchor) {
  if (!currentSettings()) await primeSettings();
  if (!anchor.isConnected || view.storyboardClosed || !view.timeline.segments.includes(card) || hunterRefusal(view, card)) return;
  if (!rooms.has(view)) rooms.set(view, new Map());
  const map = rooms.get(view);
  if (!map.has(card.card_id)) map.set(card.card_id, hunterRoom(view, card, () => map.delete(card.card_id)));
  map.get(card.card_id).show(anchor);
}

function hunterRoom(view, card, forget) {
  const projectId = view.projectId, owner = view.promptProject?.(), user = api.user;
  const base = "/continuity/projects/" + encodeURIComponent(projectId) + "/seed-hunter/" + encodeURIComponent(card.card_id);
  const current = () => !disposed && !view.storyboardClosed && api.user === user
    && view.timeline.segments.includes(card) && (!owner || (view.promptProject?.() === owner
      && owner.session.current?.id === projectId && !owner.uncheckedBinding));
  function check() {
    if (!current()) throw new Error(t("The active project changed."));
    const refusal = hunterRefusal(view, card);
    if (refusal) throw new Error(t(refusal));
  }
  async function request(action = "", data) {
    check();
    const response = await api.fetchApi(base + action, data === undefined ? { cache: "no-store" } :
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || t("The server refused this action."));
    check();
    return result;
  }
  let disposed = false, unmount = null, opener, runs = [], runId, selected = 0, busy = false, controller;
  let activeSlot = null, videos = [], frame = null, readSequence = 0, listBusy = false;
  let group = null, hoveredPlayer = null, audioPlayer = null;
  let resuming = false, initializedSteps = false, stepControls = false, closeSteps;
  const drafts = stepDrafts.get(view) ?? new Map();
  stepDrafts.set(view, drafts);
  const draftKey = projectId + "/" + card.card_id;
  const defaults = { ...HUNTER_DEFAULTS, ...uiSetting("hunter_defaults", {}) };
  let steps = drafts.get(draftKey) ?? { candidate_steps: defaults.candidate_steps, final_steps: defaults.final_steps };
  const completed = new Map();
  function generationTime(run, candidate) {
    const ms = candidate.report?.generation_ms ?? completed.get(run.run_id + ":" + candidate.slot)?.elapsedMs;
    return Number.isFinite(ms) && ms >= 0 ? ms : null;
  }
  function candidateTotal(run) {
    if (run?.stage !== "preview" || !run.candidates.length) return "";
    const times = run.candidates.map(candidate => generationTime(run, candidate)).filter(ms => ms !== null);
    const time = times.length ? elapsed(times.reduce((sum, ms) => sum + ms, 0)) : "—";
    return times.length && times.length < run.candidates.length
      ? t("Candidates total {time} ({recorded}/{count} timed)", { time, recorded: times.length, count: run.candidates.length })
      : t("Candidates total {time}", { time });
  }
  const run = () => runs.find(r => r.run_id === runId);
  const selection = () => run()?.candidates.find(row => row.slot === selected);
  const snapshot = () => S.serializeTimelineForGeneration(view.timeline);
  const title = t("Seed Hunter") + " · " + (S.cardName(card) || t("Segment {n}", { n: view.timeline.segments.indexOf(card) + 1 }));
  const closeButton = el("button", { class: "mmc-close", type: "button", title: t("Close"), "aria-label": t("Close"), onclick: close }, [icon("close")]);
  const count = choices(HUNTER_COUNTS.map(value => [value, String(value)]), "Candidates");
  const edge = choices(HUNTER_RESOLUTIONS.map(([value, text]) => [value || "", text]), "Preview resolution");
  count.value = String(defaults.count);
  edge.value = defaults.short_edge ? String(defaults.short_edge) : "";
  const seed = seedPill("Base seed");
  const finalSeed = seedPill("Final pass seed");
  const stepsSummary = el("span");
  const paintSteps = () => { stepsSummary.textContent = stepControls ? t("{preview} / {final} steps",
    { preview: steps.candidate_steps, final: steps.final_steps }) : "—"; };
  const openSteps = el("button", { type: "button", class: "mmc-pill mmc-hunter-steps-button",
    "aria-label": t("Seed Hunter steps"), "aria-haspopup": "dialog", title: t("Seed Hunter steps"),
    onclick: () => {
      closeSteps = openStepsEditor(steps, defaults, openSteps, next => {
        steps = next;
        drafts.set(draftKey, steps);
        paintSteps();
      });
    },
  }, [icon("steps", 14), stepsSummary]);
  paintSteps();
  const finalAudio = choices(HUNTER_AUDIO, "Final audio");
  let preferredAudio = defaults.final_audio_mode;
  finalAudio.value = preferredAudio;
  finalAudio.addEventListener("change", () => { preferredAudio = finalAudio.value; });
  const start = press("Generate candidates", () => void action("hunt"), { class: "mmc-pill mmc-hunter-primary" });
  const resume = press("Resume unfinished candidates", () => void action("resume"));
  const cancel = press("Cancel", () => { controller?.abort(); });
  const history = el("div", { class: "mmc-hunter-history-list", role: "group", "aria-label": t("Candidate history") });
  const grid = el("div", { class: "mmc-hunter-grid", role: "group", "aria-label": t("Candidates") });
  const play = press("Play together", () => void playback());
  const range = el("input", { type: "range", min: 0, max: 1, step: 0.001, value: 0, "aria-label": t("Comparison playhead"),
    oninput: () => { pauseGroup(); seekAll(Number(range.value)); } });
  const comparison = el("div", { class: "mmc-hunter-player" }, [play, range]);
  const adopt = press("Adopt at this quality", () => void action("adopt"));
  const finalize = press("Finish at project resolution", () => void action("finalize"));
  const status = el("div", { class: "mmc-hunter-status", role: "status", "aria-live": "polite" });
  const livePreview = renderTaskPreview({ alwaysVisible: true, detailedTiming: true });
  const previewTitle = el("strong");
  const previewTotal = el("small", { class: "mmc-hunter-candidates-total" });
  const previewStage = el("div", { class: "mmc-hunter-stage" }, [
    el("div", { class: "mmc-hunter-stage-head" }, [previewTitle, previewTotal]), grid, livePreview.root,
  ]);
  const adoptHelp = el("small");
  const finalizeChoice = el("div", { class: "mmc-hunter-choice" }, [finalize,
    el("small", { text: t("Refine this candidate at the project resolution, then review it before adopting.") })]);
  const details = el("div", { class: "mmc-hunter-options" }, [
    field("Candidates", count), field("Preview resolution", edge), seed.root,
    el("div", { class: "mmc-hunter-field mmc-hunter-step-field" }, [el("span", { text: t("Sampling steps") }), openSteps]),
    finalSeed.root, field("Final audio", finalAudio),
  ]);
  const dialog = el("div", { class: "mmc-hunter-dialog", role: "dialog", "aria-modal": true, "aria-label": title, tabindex: -1 }, [
    el("header", { class: "mmc-modal-head" }, [el("strong", { text: title }), closeButton]),
    el("div", { class: "mmc-hunter-body" }, [
      details,
      el("div", { class: "mmc-hunter-workspace" }, [
        el("aside", { class: "mmc-hunter-history" }, [el("strong", { text: t("Candidate history") }), history]),
        el("div", { class: "mmc-hunter-comparison" }, [previewStage, comparison]),
      ]),
      el("div", { class: "mmc-hunter-choices" }, [
        el("div", { class: "mmc-hunter-choice" }, [adopt, adoptHelp]), finalizeChoice,
      ]),
    ]),
    el("footer", {}, [status, el("div", { class: "mmc-hunter-footer-tools" }, [cancel, resume, start])]),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-hunter-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const focusable = [...dialog.querySelectorAll("button, select, input")].filter(node => !node.disabled && node.getClientRects().length);
    const boundary = event.shiftKey ? focusable[0] : focusable.at(-1);
    if (document.activeElement !== boundary) return;
    event.preventDefault();
    (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
  });
  const playable = player => !player.failed && Number.isFinite(player.video.duration) && player.video.duration > 0;

  function syncAudio() {
    const hoverAudio = hoveredPlayer?.mode && hoveredPlayer.hasAudio && !hoveredPlayer.hoverMuted
      && uiSetting("preview_audio", "muted") === "hover";
    const audible = hoverAudio ? hoveredPlayer : audioPlayer;
    for (const player of videos) {
      const level = player === audible && player.hasAudio && !player.failed ? player.volume : 0;
      player.video.muted = !level || !player.mode;
      if (level !== player.shownVolume) {
        player.shownVolume = level;
        player.transport.volume(level);
      }
    }
  }
  function stopPlayer(player) {
    player.mode = player.attempt = null;
    player.video.muted = true;
    player.video.pause();
    player.transport.playing(false);
  }
  async function startPlayer(player, mode) {
    player.mode = mode;
    const attempt = player.attempt = {};
    player.transport.playing(true);
    if (mode === "hover") player.video.muted = true;
    else syncAudio();
    try {
      await player.video.play();
      if (!player.mode) player.video.pause();
      else if (player.attempt === attempt) syncAudio();
    } catch (error) {
      if (player.attempt !== attempt) return;
      stopPlayer(player);
      syncAudio();
      if (mode === "group") throw error;
      if (mode === "solo" && unmount) status.textContent = t("This preview could not be played.");
    }
  }
  function pauseGroup() {
    if (!group) return;
    const previous = group;
    group = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    for (const player of previous) stopPlayer(player);
    play.textContent = t("Play together");
    syncAudio();
  }
  function seekPlayer(player, seconds) {
    if (!playable(player)) return;
    player.video.currentTime = Math.max(0, Math.min(seconds, player.video.duration));
    player.transport.position(player.video.currentTime, player.video.duration);
  }
  function seekAll(seconds) {
    for (const player of videos) seekPlayer(player, seconds);
  }
  async function playback() {
    if (group) { pauseGroup(); return; }
    const ready = videos.filter(playable);
    if (!ready.length) return;
    for (const player of videos) stopPlayer(player);
    range.value = "0";
    seekAll(0);
    group = ready;
    play.textContent = t("Pause together");
    try { await Promise.all(ready.map(player => startPlayer(player, "group"))); }
    catch {
      if (group === ready) { status.textContent = t("This preview could not be played."); pauseGroup(); }
      return;
    }
    if (group !== ready) return;
    const leader = ready[0].video;
    const tick = () => {
      if (group !== ready) return;
      range.value = String(leader.currentTime);
      if (leader.ended || leader.currentTime >= Number(range.max) - 0.025) { pauseGroup(); return; }
      for (const player of ready.slice(1)) if (Math.abs(player.video.currentTime - leader.currentTime) > 0.15)
        seekPlayer(player, leader.currentTime);
      frame = requestAnimationFrame(tick);
    };
    tick();
  }
  function candidatePlayer(row, visual) {
    const video = el("video", { playsinline: true, preload: "metadata", muted: true });
    video.muted = true;
    video.volume = .5;
    const player = { video, volume: .5, shownVolume: 0, hasAudio: row.report?.has_audio !== false };
    const transport = player.transport = previewTransport({
      toggle: () => {
        if (!playable(player)) return;
        const wasPlaying = Boolean(player.mode);
        pauseGroup();
        if (wasPlaying) { stopPlayer(player); syncAudio(); return; }
        if (video.ended || video.currentTime >= video.duration - .025) seekPlayer(player, 0);
        void startPlayer(player, "solo");
      },
      seek: seconds => { pauseGroup(); seekPlayer(player, seconds); },
      changeVolume: value => {
        if (value > 0) {
          video.volume = player.volume = value;
          player.hoverMuted = false;
          audioPlayer = player;
        } else {
          if (audioPlayer === player) audioPlayer = null;
          player.hoverMuted = true;
        }
        syncAudio();
      },
      fullscreen: () => togglePlayerFullscreen(root),
      unmuteVolume: .5, hasAudio: player.hasAudio,
    });
    transport.volume(0);
    transport.position(0, 0);
    transport.playButton.disabled = true;
    const root = el("div", { class: "mmc-adopted-player mmc-hunter-mini-player" }, [visual, transport.root]);
    visual.append(video);
    visual.addEventListener("pointerenter", event => {
      if (event.pointerType !== "mouse") return;
      hoveredPlayer = player;
      if (!group && !player.mode && playable(player) && uiSetting("autoplay_previews", true)) {
        if (video.ended || video.currentTime >= video.duration - .025) seekPlayer(player, 0);
        void startPlayer(player, "hover");
      } else syncAudio();
    });
    root.addEventListener("pointerleave", () => {
      if (hoveredPlayer !== player) return;
      hoveredPlayer = null;
      if (player.mode === "hover") stopPlayer(player);
      syncAudio();
    });
    const position = () => transport.position(video.currentTime, video.duration);
    for (const name of ["timeupdate", "seeking", "seeked", "durationchange"]) video.addEventListener(name, position);
    video.addEventListener("loadedmetadata", () => {
      if (!videos.includes(player)) return;
      position();
      transport.playButton.disabled = !playable(player);
      if (hoveredPlayer === player && !group && !player.mode && playable(player) && uiSetting("autoplay_previews", true))
        void startPlayer(player, "hover");
      syncControls();
    });
    video.addEventListener("ended", () => {
      if (group?.includes(player)) pauseGroup();
      else { stopPlayer(player); syncAudio(); }
      position();
    });
    video.addEventListener("error", () => {
      if (!videos.includes(player) || player.failed) return;
      player.failed = true;
      if (group?.includes(player)) pauseGroup();
      else stopPlayer(player);
      transport.root.hidden = true;
      visual.replaceChildren(el("span", { text: t("Video unavailable") }));
      syncControls();
    });
    videos.push(player);
    video.src = api.apiURL(row.media_url);
    return root;
  }
  function clearMedia() {
    pauseGroup();
    const previous = videos;
    videos = [];
    hoveredPlayer = audioPlayer = null;
    for (const player of previous) {
      stopPlayer(player);
      releaseVideo(player.video);
    }
  }
  function syncPreview() {
    const chosen = run(), slot = activeSlot ?? selection()?.slot;
    const rendering = activeSlot !== null;
    const reviewing = !rendering && Boolean(chosen?.candidates.length);
    previewTitle.textContent = slot === undefined ? t("Live preview")
      : chosen?.stage === "final" ? t("Final pass") : t("Candidate {slot}", { slot: slotName(slot) });
    previewTotal.textContent = candidateTotal(chosen);
    previewTotal.hidden = !previewTotal.textContent;
    grid.hidden = !reviewing;
    livePreview.frame.hidden = reviewing;
    comparison.hidden = !reviewing || !videos.length;
    if (!rendering) livePreview.setTiming(reviewing ? completed.get(`${runId}:${slot}`)?.timing : undefined);
  }
  function syncControls() {
    const chosen = run(), candidate = selection(), ready = candidate?.status === "ready";
    const block = busy || listBusy, final = chosen?.stage === "final";
    for (const node of [start, count, edge, finalAudio]) node.disabled = block;
    openSteps.disabled = block || !stepControls;
    openSteps.title = t(stepControls ? "Seed Hunter steps" : "The current server has not loaded the Seed Hunter step controls.");
    const base = chosen?.base_seed ?? runs.find(row => row.run_id === chosen?.source_run_id)?.base_seed;
    seed.sync(block, base ?? (final ? undefined : chosen?.candidates[0]?.seed),
      Boolean(controller && (resuming || final)));
    const lastFinal = final ? candidate : runs.find(row => row.stage === "final")?.candidates[0];
    finalSeed.sync(block, lastFinal?.final_seed, final);
    if (final) {
      finalAudio.disabled = true;
      finalAudio.value = candidate?.final_audio_mode || "original";
    } else {
      finalAudio.value = preferredAudio;
    }
    cancel.hidden = !busy || !controller;
    resume.hidden = !run()?.candidates.some(c => c.status === "pending");
    resume.disabled = busy || listBusy;
    adopt.disabled = busy || !ready;
    adopt.textContent = t(final ? "Adopt finished take" : "Adopt at this quality");
    adoptHelp.textContent = t(final ? "Use this finished video for the card." : "Use this candidate on the card at its current resolution. No extra render.");
    finalizeChoice.hidden = final; finalize.disabled = busy || !ready;
    for (const button of history.querySelectorAll("button")) button.disabled = block;
    for (const node of grid.querySelectorAll("button[data-hunter-slot]")) {
      const active = Number(node.dataset.hunterSlot) === selected;
      node.setAttribute("aria-pressed", String(active));
      node.disabled = busy;
    }
    syncAudio();
    const durations = videos.filter(playable).map(({ video }) => video.duration);
    play.disabled = range.disabled = !durations.length || videos.some(player => !player.failed && !playable(player));
    if (durations.length) range.max = String(Math.min(...durations));
    syncPreview();
  }
  function applySeed(seed) {
    try {
      check();
      if (!Number.isSafeInteger(seed) || seed < 0 || busy || listBusy) return;
      if (S.segmentSeed(card) !== seed && S.setSegmentSeed(card, seed, view.pieceSeed())) view.commit();
      status.textContent = t("Card seed set to {seed}.", { seed });
    } catch (error) {
      status.textContent = localizeDiagnostic(error);
    }
  }

  function draw() {
    if (!unmount) return;
    const scroll = history.scrollTop;
    clearMedia(); range.value = "0"; history.replaceChildren(); grid.replaceChildren();
    if (!runs.length) history.append(el("p", { text: t("No candidate history") }));
    const finishedSeeds = new Map();
    for (const row of runs) {
      if (row.stage !== "final") continue;
      for (const item of row.candidates) {
        if (item.status !== "pending" && Number.isSafeInteger(item.final_seed)) {
          const key = row.source_run_id + ":" + (row.source_slot ?? item.slot);
          if (!finishedSeeds.has(key)) finishedSeeds.set(key, item.final_seed);
        }
      }
    }
    for (const row of runs) {
      const when = new Date(typeof row.created_at === "number" && row.created_at < 1e12 ? row.created_at * 1000 : row.created_at);
      const stamp = Number.isNaN(when.valueOf()) ? "" : when.toLocaleString();
      const ready = row.candidates.filter(candidate => candidate.status === "ready").length;
      const heading = el("button", { type: "button", class: "mmc-hunter-history-entry", "data-run-id": row.run_id,
        "aria-pressed": String(runId === row.run_id), onclick: () => {
          const changed = runId !== row.run_id;
          runId = row.run_id; selected = row.candidates[0]?.slot ?? 0; status.textContent = ""; draw();
          [...history.querySelectorAll("[data-run-id]")].find(node => node.dataset.runId === runId)?.focus({ preventScroll: true });
          if (changed) revealContent(grid);
        } }, [el("span", { text: t(row.stage === "final" ? "Final pass" : "Candidates") + ` · ${ready}/${row.candidates.length}` }),
          stamp ? el("small", { text: stamp }) : null,
          row.stage === "preview" ? el("small", { class: "mmc-hunter-candidates-total", text: candidateTotal(row) }) : null]);
      const entries = row.candidates.map(item => {
        const duration = generationTime(row, item);
        const final = row.stage === "final" ? (item.status === "pending" ? undefined : item.final_seed)
          : finishedSeeds.get(row.run_id + ":" + item.slot);
        const value = seed => Number.isSafeInteger(seed) ? String(seed) : "—";
        const line = (name, text) => el("small", { text: t(name) + " · " + text });
        return el("div", { class: "mmc-hunter-history-candidate", "data-history-slot": item.slot }, [
          el("strong", { text: t("Candidate {slot}", { slot: slotName(item.slot) }) }),
          line("Total generation time", Number.isFinite(duration) ? elapsed(duration) : "—"),
          line("Base seed", value(item.seed)),
          line("Final pass seed", Number.isSafeInteger(final) ? value(final) : t("Not used yet")),
          row.stage === "preview" && item.status === "ready" && Number.isSafeInteger(item.seed)
            ? press("Apply seed to card", () => applySeed(item.seed), { class: "mmc-pill mmc-hunter-apply-seed",
              title: t("Apply {seed} to this card", { seed: item.seed }) }) : null,
        ]);
      });
      history.append(el("div", { class: "mmc-hunter-history-group" }, [heading, ...entries]));
    }
    history.scrollTop = scroll;
    const chosen = run();
    grid.style.setProperty("--mmc-hunter-candidate-count", chosen?.candidates.length || 1);
    for (const row of chosen?.candidates ?? []) {
      const visual = el("div", { class: "mmc-hunter-frame" });
      const report = row.report ?? {};
      const dimensions = report.width && report.height ? report.width + " × " + report.height : "";
      const usedSeed = chosen.stage === "final" ? (row.final_seed ?? row.seed) : row.seed;
      const duration = generationTime(chosen, row);
      const select = () => { if (!busy) { selected = row.slot; syncControls(); } };
      visual.addEventListener("click", select);
      const choose = el("button", { type: "button", class: "mmc-hunter-candidate-choice", "data-hunter-slot": row.slot,
        onclick: select }, [
        el("span", { class: "mmc-hunter-caption" }, [el("b", { text: slotName(row.slot) }),
          el("span", { text: t("Seed") + " " + usedSeed }), dimensions ? el("small", { text: dimensions }) : null]),
        Number.isFinite(duration) ? el("span", { class: "mmc-hunter-take-duration", text: t("Total render time {time}", { time: elapsed(duration) }) }) : null,
        chosen.stage === "final" && row.final_audio_mode
          ? el("span", { class: "mmc-hunter-audio-source", text: t(row.final_audio_mode === "refine" ? "Second-pass audio" : "Candidate audio") }) : null,
      ]);
      let player = visual;
      if (row.status === "ready" && row.media_url) player = candidatePlayer(row, visual);
      else visual.append(el("span", { text: t(row.status === "missing" ? "Video unavailable" : "Pending") }));
      grid.append(el("div", { class: "mmc-hunter-candidate" }, [player, choose]));
    }
    syncControls();
  }
  function remember(result) {
    runs = [result, ...runs.filter(r => r.run_id !== result.run_id)];
    runId = result.run_id;
    if (!result.candidates.some(c => c.slot === selected)) selected = result.candidates[0]?.slot ?? 0;
  }
  async function refresh(prefer) {
    const seq = ++readSequence;
    const { runs: saved, step_controls: loadedSteps } = await request();
    if (seq !== readSequence) return;
    runs = saved || [];
    stepControls = loadedSteps === true;
    if (!initializedSteps) {
      initializedSteps = true;
      if (!drafts.has(draftKey)) {
        for (const [key] of stepFields) {
          const previous = runs.find(row => validSteps(row[key]));
          if (previous) steps[key] = previous[key];
        }
      }
    }
    paintSteps();
    runId = runs.find(r => r.run_id === (prefer ?? runId))?.run_id ?? runs[0]?.run_id;
    if (!selection()) selected = run()?.candidates[0]?.slot ?? 0;
    draw();
  }
  function persistenceBarrier() {
    return owner?.settle?.();
  }
  async function action(kind) {
    if (busy || listBusy) return;
    busy = true; status.textContent = "";
    const job = ["hunt", "resume", "finalize"].includes(kind);
    resuming = kind === "resume";
    controller = job ? new AbortController() : null;
    syncControls();
    try {
      await persistenceBarrier(); check();
      if (controller?.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const authored = snapshot(), piece = JSON.parse(authored);
      let chosen = run();
      if (kind === "adopt") {
        if (selection()?.status !== "ready") return;
        const result = await request("/adopt", { piece, run_id: chosen.run_id, slot: selected, action: "take" });
        if (!unmount || snapshot() !== authored) throw new Error(t("The card changed. Reopen its candidates."));
        check();
        if (!result.take?.filename) throw new Error(t("Video unavailable"));
        const index = view.timeline.segments.indexOf(card);
        const take = { ...result.take, stamp: S.submittedCardStamps(authored)[index],
          settings: result.take.settings || S.takeSettingsSnapshot(view.timeline, index) };
        if (result.video_access) noteProjectVideoAccess([result.video_access]);
        card.take = take;
        S.setSegmentHold(card, true, take.seed ?? view.pieceSeed());
        view.commit(); close(); return;
      }
      if (kind === "hunt") {
        const candidateCount = Number(count.value);
        const result = await request("/hunt", { piece, base_revision: owner?.session.current?.revision,
          base_seed: seed.read((candidateCount - 1) * 1000), count: candidateCount,
          ...(stepControls ? { candidate_steps: steps.candidate_steps } : {}),
          short_edge: edge.value ? Number(edge.value) : undefined, request_id: randomId() });
        seed.accepted();
        chosen = result.run; selected = chosen.candidates[0]?.slot ?? 0; remember(chosen);
      } else if (kind === "finalize") {
        if (selection()?.status !== "ready") return;
        const result = await request("/finalize", { piece, run_id: chosen.run_id, slot: selected,
          final_seed: finalSeed.read(), final_audio_mode: finalAudio.value,
          ...(stepControls ? { final_steps: steps.final_steps } : {}), request_id: randomId() });
        finalSeed.accepted();
        chosen = result.run; remember(chosen);
      }
      if (!chosen) return;
      for (const candidate of chosen.candidates) {
        if (candidate.status !== "pending") continue;
        check();
        if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        if (snapshot() !== authored) throw new Error(t("The card changed. Reopen its candidates."));
        activeSlot = candidate.slot;
        status.textContent = chosen.stage === "final" ? t("Rendering final pass…")
          : t("Rendering candidate {slot}…", { slot: slotName(candidate.slot) });
        livePreview.begin();
        draw();
        const outcome = await view.queueAction({ ...piece, project_id: projectId,
          seed_hunter_action: { run_id: chosen.run_id, slot: candidate.slot, stage: chosen.stage } },
          { hunter: true, signal: controller.signal, ...livePreview.hooks,
            onCancelError: e => { status.textContent = localizeDiagnostic(e); } });
        livePreview.finish(outcome);
        if (outcome) {
          const { elapsedMs, timing } = outcome;
          completed.set(`${chosen.run_id}:${candidate.slot}`, {
            elapsedMs, timing: timing ?? { overallTiming: { elapsedMs, active: false } },
          });
        }
        activeSlot = null;
        await refresh(chosen.run_id);
      }
      status.textContent = t("Ready to compare.");
    } catch (error) {
      status.textContent = error?.name === "AbortError" ? t("Cancelled") : localizeDiagnostic(error);
      if (current() && !hunterRefusal(view, card)) await refresh().catch(() => {});
    } finally {
      livePreview.reset();
      busy = resuming = false; controller = null; activeSlot = null;
      draw();
      if (!unmount) { livePreview.destroy(); forget(); }
    }
  }
  function close() {
    if (!unmount) return;
    closeSteps?.();
    closeSteps = null;
    clearMedia(); unmount(); unmount = null;
    if (!busy) { livePreview.destroy(); forget(); }
    if (opener?.isConnected) opener.focus();
  }
  return {
    show(anchor) {
      if (unmount) return;
      opener = anchor; unmount = mountOverlay(overlay, close); draw(); dialog.focus();
      if (!busy) {
        listBusy = true; syncControls();
        void refresh().catch(e => { status.textContent = localizeDiagnostic(e); })
          .finally(() => { listBusy = false; if (unmount) syncControls(); });
      }
    },
    dispose() { disposed = true; livePreview.destroy(); close(); },
  };
}
