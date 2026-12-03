import { localizeDiagnostic } from "./server-messages.js";
import { el, icon, mountOverlay } from "./dom.js";
import { adoptedPreview, loadSettings, noteSettings } from "./api.js";
import { previewErrorMessage, previewTicket, seamMetrics } from "./timeline-preview.js";
import { SEAM_HANDOFFS, seamExplanation } from "./settings.js";
import { TONE_OPTIONS, AUDIO_HANDOFF_OPTIONS, AUDIO_WINDOW_OPTIONS, DIAGNOSTIC_OPTIONS,
         videoSeamHelp, audioSeamHelp } from "./seam-help.js";
import { t } from "./i18n.js";
import { restrictionNote } from "./option-notes.js";
import * as S from "./state.js";
import { rulesFor } from "./canvas.js";
import { clownUnavailable as clownBlocked, toneActivationPlan } from "./seam-activation.js";
import { pictureControls, seamChoiceHint, seamHint, soundControls } from "./seam-controls.js";
import { guideHeadControls, openGuideSeamChoice } from "./guide-seam.js";
import { revealContent } from "./content-motion.js";

const LEVEL_LOCK_OPTIONS = [
  { value: "auto", label: "Auto", copy: "Match brightness when needed. Keep a verified native overlap untouched." },
  { value: "on", label: "On", copy: "Check for a brightness jump even on a verified native overlap." },
  { value: "off", label: "Off", copy: "Keep the saved brightness on both sides of this join." },
];

const LEVEL_LOCK_STATUS = {
  native_exact: "Level Lock skipped automatically because this join preserves the original overlap.",
  tone_already_applied: "Level Lock skipped automatically because brightness correction already ran on this take.",
  fixed_frame: "Level Lock skipped to protect a fixed frame.",
  short_or_unverified_blend: "Level Lock needs a blend longer than one frame.",
  cut_or_unverified: "Level Lock needs a continuous picture join.",
  source_is_not_previous: "Level Lock needs a join from the immediately preceding clip.",
  insufficient_frames: "There are too few frames around this join to measure brightness.",
  small_difference: "Brightness is already close enough across this join.",
  scene_or_exposure_change: "The picture changes too much here to adjust brightness safely.",
  limited_exposure_headroom: "Adjusting brightness here could lose highlight or shadow detail.",
  eligible: "Level Lock can smooth this join in exact preview and export.",
  applied: "Level Lock applied",
};

/** Every choice belongs to the receiving card. Machine preferences are copied
 * only by the explicit Apply controls or when a new card is created. */
export function openSeamOptions(anchor, { piece, segment, index, commit, onClose, scope = "video", blendExtras,
                                        commitGuide = commit, restoreFocus = () => anchor, readReport = () => null,
                                        observeReports = () => () => {} }) {
  const soundPanel = scope === "audio";
  const titleFor = n => `${t(soundPanel ? "Sound seam settings" : "Picture seam")} · ${t("Segment {n}", { n })}`;
  let closed = false, saving = false, settings = null, problem = "", applied = "";
  let closeGuideChoice = null;
  let reportExpanded = false;
  const expanded = new Set();
  let stopReports = () => {};
  let cancelActivation = null;
  let previewReport = null, previewProblem = "", previewId = null, previewSignature = null;
  const close = () => {
    if (closed) return;
    closed = true;
    closeGuideChoice?.();
    cancelActivation?.();
    if (previewId) void adoptedPreview("cancel", { ticket: previewId }).catch(() => {});
    previewId = null;
    stopReports();
    document.removeEventListener("continuity-settings-changed", sharedSettings);
    unmount();
    onClose?.();
    const trigger = restoreFocus();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
  const title = titleFor(index + 1);
  const titleLabel = el("span", { class: "mmc-seam-options-title", text: title });
  const content = el("div", { class: "mmc-seam-options-content" });
  const closeButton = el("button", { class: "mmc-close", type: "button", text: "✕",
    "aria-label": t("Close"), onclick: close });
  const applyButton = el("button", { class: "mmc-pill mmc-seam-apply-defaults", type: "button",
    text: t("Apply defaults"), disabled: true, onclick: () => applyDefaults() });
  const applyVideoButton = el("button", { class: "mmc-pill mmc-seam-apply-video-default", type: "button",
    text: t("Apply defaults"), "aria-label": t("Apply video handoff default"), disabled: true,
    onclick: () => applyDefaults(true) });
  const headerIcon = icon(soundPanel ? "audio" : "gear", 17);
  const header = el("div", { class: "mmc-modal-head" }, [headerIcon, titleLabel, closeButton]);
  async function applyDefaults(videoOnly = false) {
    if (closed || saving || !piece.segments.includes(segment) || !S.canDo(piece, "seam_options") || S.isClip(segment)) return;
    saving = true; problem = ""; applied = ""; render();
    try {
      const latest = await loadSettings();
      if (closed || !piece.segments.includes(segment)) return;
      settings = latest; noteSettings(latest);
      if (videoOnly) {
        S.setSeamPreference(segment, "video_handoff", S.defaultSeamHandoff(latest.seam_defaults, latest.seam_handoff));
      }
      else {
        const keys = soundPanel ? ["audio_frames", "audio_handoff", "diagnostics"] : ["join_match"];
        const plan = soundPanel ? null : activationPlan();
        if (!soundPanel && latest.seam_defaults?.join_match === true && !plan.problem && plan.needsConfirmation) {
          confirmActivation(plan, (fresh) => {
            enableTone(fresh);
            applied = "Defaults copied to this card. Unavailable options stay saved and activate when this seam becomes eligible.";
          });
          return;
        }
        for (const key of keys) S.setSeamPreference(segment, key, latest.seam_defaults?.[key]);
      }
      if (S.seamPreferences(segment).video_handoff === "clown") S.ensureCardIds(piece);
      commit();
      applied = videoOnly ? "Video handoff default copied to this card. Other seam preferences are unchanged."
        : "Defaults copied to this card. Unavailable options stay saved and activate when this seam becomes eligible.";
    } catch (error) {
      problem = t("Could not read the settings — {error}", { error: localizeDiagnostic(error) });
    } finally { saving = false; render(); }
  }
  const dialog = el("div", { class: "mmc-modal mmc-seam-options", role: "dialog", "data-seam-scope": scope,
    "aria-modal": true, "aria-label": title,
    onkeydown: (event) => {
      if (event.key !== "Tab") return;
      const controls = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), summary")]
        .filter((node) => node.getClientRects().length);
      const at = controls.indexOf(document.activeElement);
      if (event.shiftKey && at <= 0) { event.preventDefault(); controls.at(-1)?.focus(); }
      else if (!event.shiftKey && (at < 0 || at === controls.length - 1)) {
        event.preventDefault(); controls[0]?.focus();
      }
    },
  }, [header, content]);
  const overlay = el("div", { class: "mmc-overlay mmc-seam-options-overlay",
    onpointerdown: (event) => { if (event.target === overlay) close(); },
  }, [dialog]);
  const unmount = mountOverlay(overlay, close);
  const clownUnavailable = () => clownBlocked(piece, segment);
  const handoffFor = (preferences) => preferences.video_handoff ?? S.defaultSeamHandoff(null, settings?.seam_handoff);
  const activationPlan = () => toneActivationPlan(piece, segment, {
    handoff: handoffFor(S.seamPreferences(segment)),
  });
  const enableTone = (plan) => {
    segment.continue = true;
    segment.feather = plan.frames;
    S.setSeamPreference(segment, "join_match", true);
    applied = ""; problem = "";
    commit(); render();
  };
  function confirmActivation(initial, apply = enableTone) {
    if (cancelActivation || closed) return;
    let plan = initial, changed = false, finished = false;
    const text = el("div", { class: "mmc-seam-activation-copy" });
    const no = el("button", { class: "mmc-pill", type: "button", text: t("No"), onclick: () => dismiss() });
    const yes = el("button", { class: "mmc-pill on", type: "button", text: t("Yes, enable"), onclick: () => {
      if (finished) return;
      if (closed || !piece.segments.includes(segment)) { dismiss(); return; }
      const fresh = activationPlan();
      if (fresh.problem || fresh.signature !== plan.signature || fresh.donor !== plan.donor || fresh.frames !== plan.frames) {
        plan = fresh; changed = true; show(); return;
      }
      dismiss(); apply(fresh); render();
    } });
    const confirm = el("div", { class: "mmc-modal mmc-seam-activation", role: "alertdialog", "aria-modal": true,
      "aria-label": t("Enable video continuation for tone correction?"), onkeydown: (event) => {
        if (event.key !== "Tab") return;
        const last = yes.disabled ? no : yes;
        if (event.shiftKey && document.activeElement === no) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); no.focus(); }
      },
    }, [el("div", { class: "mmc-modal-head" }, [el("span", { text: t("Enable video continuation for tone correction?") })]), text,
      el("div", { class: "mmc-seam-activation-actions" }, [no, yes])]);
    const layer = el("div", { class: "mmc-overlay", onpointerdown: (event) => { if (event.target === layer) dismiss(); } }, [confirm]);
    const unmountConfirmation = mountOverlay(layer, () => dismiss());
    function dismiss() {
      if (finished) return;
      finished = true; unmountConfirmation(); cancelActivation = null;
      if (!closed) closeButton.focus();
    }
    function show() {
      yes.disabled = Boolean(plan.problem);
      text.replaceChildren(
        ...(changed ? [el("p", { role: "status", text: t("The seam changed while this confirmation was open. Review the updated choices and confirm again.") })] : []),
        plan.problem ? restrictionNote(t(plan.problem)) : el("p", { text: t("Turn on picture continuation and use a {frames}-frame blend (about {seconds} s) for segment {n}? Boundary tone correction will then be enabled.", {
          frames: plan.frames, seconds: (plan.frames / rulesFor(S.pieceFamily(piece)).fps).toFixed(2), n: plan.index + 1,
        }) }),
        el("p", { text: t("Existing adopted videos stay unchanged. These choices apply when this card is generated again.") }),
      );
    }
    cancelActivation = dismiss; show(); no.focus();
  }
  const change = (key, value) => {
    if (closed || !piece.segments.includes(segment)) return;
    if (key === "seam_join_match" && value === true) {
      const plan = activationPlan();
      if (plan.problem) { problem = plan.problem; render(); return; }
      if (plan.needsConfirmation) { confirmActivation(plan); return; }
    }
    const names = { seam_video_handoff: "video_handoff", seam_clown_source: "clown_source", seam_audio_handoff: "audio_handoff", seam_audio_frames: "audio_frames",
      seam_join_match: "join_match", seam_diagnostics: "diagnostics" };
    S.setSeamPreference(segment, names[key], value);
    applied = ""; problem = "";
    commit();
    render();
  };
  const choices = (key, value, rows, enabled, write) => {
    const shared = key === "seam_handoff";
    const buttons = rows.map((row) => el("button", {
      class: shared ? "mmc-set-seg-opt" : "mmc-pill", type: "button",
      title: row.note ? t(row.note) : undefined,
      "aria-pressed": String(row.value === value), "data-choice": String(row.value),
      disabled: !(typeof enabled === "function" ? enabled(row) : enabled) || saving || row.disabled,
      onclick: () => write(row.value),
    }, [el("span", { class: shared ? "mmc-set-seg-in" : undefined, text: t(row.label) })]));
    const group = el("div", { class: shared ? "mmc-set-seg" : "mmc-seam-options-choices",
      role: "group", "data-seam-option": key,
    }, shared ? [el("div", { class: "mmc-set-seg-row" }, buttons)] : buttons);
    const selected = rows.findIndex(row => row.value === value);
    return !shared && selected >= 0 && rows.some(row => row.copy)
      ? el("div", { class: "mmc-seam-choice-block" }, [group,
        seamChoiceHint(key, buttons, rows.map(row => row.copy), selected)]) : group;
  };
  const card = (key, name, hint, controls, note = null, restricted = false) => el("section", {
    class: "mmc-seam-option-card", "data-seam-card": key,
  }, [el("div", { class: "mmc-seam-option-title", text: t(name), title: t(hint) }), controls,
    ...(note ? [restricted ? restrictionNote(t(note)) : el("p", { class: "mmc-seam-option-status", text: t(note) })] : [])]);
  const disclosure = (key, label, children) => el("details", { class: "mmc-seam-disclosure",
    open: expanded.has(key), ontoggle: event => {
      if (event.currentTarget.open) expanded.add(key);
      else expanded.delete(key);
    },
  }, [el("summary", { text: t(label) }), ...children]);
  async function measurePreview() {
    if (closed || previewId || !piece.segments.includes(segment)) return;
    const id = previewTicket();
    const number = piece.segments.indexOf(segment) + 1;
    const signature = S.serializeTimelineForGeneration(piece);
    previewId = id; previewProblem = ""; render();
    try {
      const result = await adoptedPreview("inspect", { ticket: id, segment: number, data: JSON.parse(signature) });
      if (closed || previewId !== id || signature !== S.serializeTimelineForGeneration(piece)) return;
      previewReport = result.seams?.find(row => row.to_segment === number) ?? null;
      previewSignature = signature;
      if (!previewReport) previewProblem = t("This boundary could not be measured safely.");
    } catch (error) {
      if (!closed && previewId === id) previewProblem = previewErrorMessage(error);
    } finally {
      if (previewId === id) { previewId = null; render(); }
    }
  }
  const reportView = (report) => {
    const audio = report.audio ?? {};
    const match = report.join_match ?? {};
    const reasons = {
      source_latent_missing: "The previous card has no usable latent data.",
      no_shared_audio_window: "No shared audio interval was available to compare.",
      audio_continuation_disabled: "Sound continuation was off.",
      silent_overlap: "The shared interval was silent, so timing could not be measured.",
      no_waveform_variation: "The sound had too little variation to measure timing.",
      insufficient_overlap: "The shared audio interval was too short to measure.",
      moving_or_changed_scene: "Correction was skipped because the scene moved or changed substantially.",
      already_matched: "The boundary was already close enough; no correction was needed.",
      protected_or_unchanged: "The protected boundary was kept unchanged.",
      no_aligned_overlap: "No aligned video overlap was available to compare.",
      too_short: "The video overlap was too short to compare.",
      measurement_failed: "The audio measurement could not finish. Generated media was kept.",
      disabled: "Off",
    };
    const reason = (result) => t(reasons[result.reason] || (result.status === "off" ? "Off" : "This boundary could not be measured safely."));
    const measures = [
      ["lag_ms", "Estimated audio delay", "ms", 1],
      ["correlation", "Waveform similarity", "", 3],
      ["level_delta_db", "Audio level change", "dB", 2],
      ["background_delta_db", "Quiet sound level change", "dB", 2],
    ];
    const tracking = audio.windowed ?? {};
    const trackedMeasures = [
      ["start_lag_ms", "Delay near the first reliable window", "ms", 1],
      ["end_lag_ms", "Delay near the last reliable window", "ms", 1],
      ["drift_ms_per_s", "Delay change per second", "ms/s", 2],
      ["fit_error_ms", "Drift estimate variation", "ms", 2],
    ];
    const values = (result, rows) => el("dl", { class: "mmc-seam-report-values" }, rows.flatMap(([key, name, unit, digits]) => [
      el("dt", { text: t(name) }), el("dd", { text: Number.isFinite(result[key]) ? `${result[key].toFixed(digits)} ${unit}`.trim() : "—" }),
    ]));
    const summary = tracking.status === "ok" ? t("Audio delay: {delay} ms · reliable windows: {percent}%", {
      delay: Number.isFinite(tracking.end_lag_ms) ? tracking.end_lag_ms.toFixed(1) : "—",
      percent: Math.round((tracking.reliable_window_ratio ?? 0) * 100),
    }) : tracking.status ? t("Audio timing is uncertain. Open the details before judging this join.")
      : t("Estimated audio delay") + ": " + (Number.isFinite(audio.lag_ms) ? `${audio.lag_ms.toFixed(1)} ms` : "—");
    const details = el("details", { class: "mmc-seam-report-details", open: reportExpanded,
      ontoggle: (event) => { reportExpanded = event.currentTarget.open; },
    }, [el("summary", { class: "mmc-seam-option-title", text: t("Measurement details") }),
      values(audio, measures),
      ...(tracking.window_count ? [values(tracking, trackedMeasures),
        el("p", { class: "mmc-seam-option-status", text: t("Reliable windows: {n}/{total} · ambiguous windows: {ambiguous}", {
          n: tracking.reliable_windows ?? 0, total: tracking.window_count, ambiguous: tracking.ambiguous_windows ?? 0,
        }) }),
        el("p", { class: "mmc-seam-option-status", text: t("Only reliable windows contribute to drift. Start and end values refer to those windows; the measurements do not move or alter audio.") }),
      ] : []),
      ...(tracking.ambiguous_windows > 0 ? [el("p", { class: "mmc-seam-option-status", text: t("Repeating sound produced several possible alignments, so some timing windows are uncertain.") })] : []),
      el("p", { class: "mmc-seam-option-status", text: t("Positive delay means the new sound is late. Positive dB means it is louder. Similarity near 1 means closer waveforms; repeating music can make timing ambiguous.") }),
      ...(audio.low_correlation ? [el("p", { class: "mmc-seam-option-status", text: t("Low waveform similarity makes this delay estimate less reliable.") })] : []),
      ...(audio.lag_at_search_limit ? [el("p", { class: "mmc-seam-option-status", text: t("The estimate reached the search boundary; the actual delay may be larger.") })] : []),
    ]);
    return el("section", { class: "mmc-seam-report", role: "status" }, [
      el("div", { class: "mmc-seam-option-title", text: t("Latest seam report") }),
      ...(!soundPanel ? [] : audio.status === "ok" ? [el("p", { class: "mmc-seam-option-status", text: summary }), details]
        : [el("p", { class: "mmc-seam-option-status", text: `${t("Audio")}: ${reason(audio)}` })]),
      ...(!soundPanel && match.status && match.status !== "off" ? [el("p", { class: "mmc-seam-option-status", text: `${t("Boundary tone correction · beta")}: ${match.status === "applied" ? t("Applied") : reason(match)}` })] : []),
    ]);
  };

  const render = () => {
    if (closed) return;
    index = piece.segments.indexOf(segment);
    if (index < 0) { close(); return; }
    if (previewSignature && previewSignature !== S.serializeTimelineForGeneration(piece)) {
      previewReport = null;
      previewProblem = "";
      previewSignature = null;
    }
    titleLabel.textContent = titleFor(index + 1);
    dialog.setAttribute("aria-label", titleLabel.textContent);
    closeButton.setAttribute("aria-label", t("Close"));
    applyButton.textContent = t("Apply defaults");
    applyVideoButton.textContent = t("Apply defaults");
    applyVideoButton.setAttribute("aria-label", t("Apply video handoff default"));
    const focus = document.activeElement;
    const focusKey = focus?.closest?.("[data-seam-option]")?.dataset.seamOption;
    const focusChoice = focus?.dataset.choice;
    const focusSelect = focus?.tagName?.toLowerCase() === "select";
    const guidedSeam = S.alignedGuideSeam(piece, index);
    const source = !soundPanel && !S.activeAlignedGuide(segment) ? S.guideSeamSource(piece, index) : null;
    const changeGuideMode = source ? el("button", {
      class: "mmc-pill mmc-guide-mode-switch", type: "button", text: t("Change seam mode"),
      disabled: S.isHeld(segment), onclick: event => {
        closeGuideChoice = openGuideSeamChoice(event.currentTarget, { piece, segment,
          isCurrent: () => !closed, onCommit: () => { commitGuide(segment); render(); revealContent(content); },
          onClose: () => { closeGuideChoice = null; } });
      },
    }) : null;
    if (!soundPanel && guidedSeam) {
      header.replaceChildren(headerIcon, titleLabel, ...(changeGuideMode ? [changeGuideMode] : []), closeButton);
      content.replaceChildren(guideHeadControls(piece, segment, guidedSeam, apply => {
        if (closed || S.isHeld(segment) || !piece.segments.includes(segment)) return;
        apply(); commitGuide(segment); render(); revealContent(content);
      }));
      if (focusKey === "guide_head") content.querySelector(`[data-choice="${focusChoice}"]`)?.focus();
      return;
    }
    const clipPinned = Boolean(segment.seam_pin);
    const family = S.canDo(piece, "seam_options") && !S.isClip(segment) && !clipPinned;
    const first = index === 0;
    const audio = family && !first && S.continuesAudio(segment);
    const blendFrames = S.pictureSeamFrames(piece, index, guidedSeam);
    const blend = family && !first && blendFrames > 1;
    const live = family && !first && ((guidedSeam ? blendFrames > 0 : S.continues(segment)) || S.continuesAudio(segment));
    const unavailable = first ? "The first segment has no earlier source."
      : !family ? "This option is available only for H3 generated cards." : null;
    const fps = rulesFor(S.pieceFamily(piece)).fps;
    const preferences = S.seamPreferences(segment);
    const tonePlan = activationPlan();
    const match = !tonePlan.problem && !tonePlan.needsConfirmation;
    const frames = preferences.audio_frames;
    if (family !== applyButton.isConnected || Boolean(source) !== Boolean(header.querySelector(".mmc-guide-mode-switch"))) {
      header.replaceChildren(headerIcon, titleLabel, ...(changeGuideMode ? [changeGuideMode] : []), ...(family ? [applyButton] : []), closeButton);
    }
    applyButton.disabled = !settings || saving || !family || !piece.segments.includes(segment);
    applyVideoButton.disabled = applyButton.disabled;
    applyVideoButton.title = t(!family ? "These defaults are available only for generated cards that support seam settings."
      : "Copy only the latest video handoff default to this card. Its audio and other seam preferences stay unchanged.");
    applyButton.title = t(!family ? "These defaults are available only for generated cards that support seam settings."
      : !settings ? "Reading settings…"
      : "Machine defaults apply only to new cards. Apply defaults copies them to this card.");
    const shownFrames = frames || (blend ? blendFrames : 0);
    const output = el("output", { class: "mmc-seam-duration-value",
      text: shownFrames ? t("{s} s", { s: (shownFrames / fps).toFixed(2) }) : "—" });
    const audioHelp = seamExplanation("audio", audioSeamHelp(preferences.audio_handoff,
      frames, preferences.diagnostics, { fps, blendFrames: blend ? blendFrames : null }));
    const slider = el("input", { type: "range", min: 1, max: 96, step: 1,
      value: shownFrames || 18, disabled: !audio || !blend || !frames,
      "aria-label": t("Audio context length"),
      oninput: (event) => {
        const value = Number(event.target.value);
        output.textContent = t("{s} s", { s: (value / fps).toFixed(2) });
        audioHelp.replaceChildren(...seamExplanation("audio", audioSeamHelp(preferences.audio_handoff,
          value, preferences.diagnostics, { fps, blendFrames: blend ? blendFrames : null })).childNodes);
      },
      onchange: (event) => change("seam_audio_frames", Number(event.target.value)),
    });
    const duration = el("div", {}, [
      choices("seam_audio_frames", frames > 0, AUDIO_WINDOW_OPTIONS, (row) => family && (!row.value || (audio && blend)), (on) => change("seam_audio_frames", on ? 18 : 0)),
      el("label", { class: "mmc-seam-duration" }, [slider, output]),
    ]);
    const handoff = handoffFor(preferences);
    const clownBlocked = clownUnavailable();
    const videoOptions = SEAM_HANDOFFS.filter(row => row.value !== "clown");
    const geiruEnabled = segment.geiru_keystone === true;
    const geiruNeed = !S.continues(segment) ? "Enable picture continuation on this seam first."
      : handoff !== "masked" ? "Geiru needs masked handoff."
      : !blend ? "Select a video blend longer than one frame." : "";
    const toggleGeiru = el("button", {
      type: "button", class: "mmc-pill mmc-seam-toggle", "aria-pressed": String(geiruEnabled),
      disabled: first || !family || !settings || (Boolean(geiruNeed) && !geiruEnabled),
      title: t(geiruNeed || "Use the scene's first generated shot as a quality reference for this seam."),
      text: t(geiruEnabled ? "Enabled" : "Disabled"),
      onclick: () => {
        if (closed || toggleGeiru.disabled || piece.segments.indexOf(segment) <= 0) return;
        if (geiruEnabled) delete segment.geiru_keystone;
        else segment.geiru_keystone = true;
        commit();
        render();
      },
    });
    const video = card("seam_video_handoff", "Video handoff", "Changes here affect only this seam. Existing cards keep their previous video handoff until you change it or apply defaults.",
      choices("seam_video_handoff", handoff, videoOptions, !!settings && family && !first && S.continues(segment),
        (value) => change("seam_video_handoff", value)), settings
          ? unavailable || (handoff === "clown" ? clownBlocked : "") || (!S.continues(segment) ? "Enable picture continuation on this seam first." : null)
          : "Reading settings…", !!settings);
    video.classList.add("mmc-seam-option-video");
    video.querySelector(".mmc-seam-option-title").replaceChildren(
      el("span", { text: t("Video handoff"), title: t("Changes here affect only this seam. Existing cards keep their previous video handoff until you change it or apply defaults.") }), applyVideoButton,
    );
    if (handoff === "clown") {
      const candidates = piece.segments.slice(0, piece.segments.indexOf(segment))
        .map((source, position) => ({ source, position }))
        .filter(({ source }) => !S.isClip(source) && typeof source.card_id === "string"
          && source.card_id && source.card_id !== S.CLOWN_PREVIOUS);
      const baseline = preferences.clown_source;
      const previous = baseline === S.CLOWN_PREVIOUS;
      const missing = baseline && !previous && !candidates.some(({ source }) => source.card_id === baseline);
      const preceding = previous && S.passOf(piece, (S.passOf(piece, index)?.start ?? index) - 1)?.segments[0];
      const unavailablePrevious = S.continues(segment) && S.isHeld(preceding) && !S.isKept(preceding);
      const select = el("select", { class: "mmc-seam-select", disabled: !settings || !family || first || !S.continues(segment) || saving,
        "aria-label": t("Legacy baseline card"), onchange: (event) => change("seam_clown_source", event.target.value),
      }, [el("option", { value: "", selected: !baseline,
        text: t("Automatic · earliest compatible output") }),
        el("option", { value: S.CLOWN_PREVIOUS, selected: previous,
          text: t("Immediately preceding card") }),
        ...candidates.map(({ source, position }) => el("option", { value: source.card_id,
          selected: source.card_id === baseline,
          text: t("Segment {n}", { n: position + 1 }) + (S.cardName(source) ? ` · ${S.cardName(source)}` : ""),
        })),
        ...(missing ? [el("option", { value: baseline, selected: true, disabled: true,
          text: t("Selected baseline card is unavailable") })] : []),
      ]);
      const baselineNote = missing
        ? restrictionNote(t("Choose Automatic, Immediately preceding card, or an earlier generated card. Deleted or later cards cannot be the baseline."))
        : unavailablePrevious
          ? restrictionNote(t("The immediately preceding card has no video for the Clown baseline. Generate it or keep its take first."))
          : null;
      video.appendChild(disclosure("legacy", "Legacy workflow compatibility", [
        el("p", { class: "mmc-seam-option-status", text: t("This saved seam uses an earlier card to maintain visual detail.") }),
        el("label", { class: "mmc-seam-clown-source", "data-seam-option": "seam_clown_source" }, [
          el("span", { text: t("Legacy baseline card") }), select,
        ]), baselineNote,
      ]));
    }
    const report = readReport();
    const receiver = index;
    const saveControls = (apply) => {
      if (closed || receiver < 1 || piece.segments[receiver] !== segment) return;
      apply(); commit(); render();
    };
    const [mode, ...basic] = clipPinned ? [el("p", { class: "mmc-seam-option-status",
      text: t("This card uses the video and audio set in Clip anchors.") })]
      : soundPanel ? soundControls(piece, segment, index, saveControls)
      : pictureControls(piece, segment, index, saveControls, blendExtras);
    const primary = [mode, ...(basic.length ? [el("div", { class: "mmc-seam-context-fields" }, basic)] : [])];
    const levelLock = segment.level_lock === true || segment.level_lock === "on" ? "on"
      : segment.level_lock === false || segment.level_lock === "off" ? "off" : "auto";
    const hasMedia = card => S.isClip(card) ? Boolean(card.filename) : Boolean(S.takeOn(card));
    const previousPass = S.passOf(piece, index - 1);
    const boundary = index > 0 && S.passOf(piece, index)?.start === index;
    const ready = boundary && hasMedia(segment) && hasMedia(previousPass?.segments[0]);
    const lockStatus = !ready ? "Level Lock needs saved video on both sides of this join."
      : previewReport ? LEVEL_LOCK_STATUS[previewReport.level_lock]
      : !S.continues(segment) ? LEVEL_LOCK_STATUS.cut_or_unverified : null;
    const previewTools = !soundPanel && boundary ? el("section", {
      class: "mmc-seam-option-card mmc-seam-preview-tools", "data-seam-option": "adopted_preview",
    }, [
      el("div", { class: "mmc-seam-option-title" }, [
        el("span", { text: "Level Lock" }),
        el("button", { class: "mmc-pill", type: "button", disabled: !ready || Boolean(previewId),
          title: t("Check brightness, flicker and motion across the saved join."),
          text: t(previewId ? "Measuring joins…" : "Seam analysis"), onclick: () => void measurePreview() }),
      ]),
      seamHint("Smooth a brightness jump when joining saved videos in exact preview or export."),
      choices("level_lock", levelLock, LEVEL_LOCK_OPTIONS, true, value => saveControls(() => {
        if (value === "auto") delete segment.level_lock;
        else segment.level_lock = value === "on";
      })),
      ...(lockStatus && levelLock !== "off" ? [el("p", { class: "mmc-seam-option-status", role: "status", text: t(lockStatus) })] : []),
      previewProblem ? el("p", { class: "mmc-seam-options-error", role: "status", text: previewProblem }) : null,
    ]) : null;
    content.replaceChildren(
      ...(!soundPanel ? [el("section", { class: "mmc-seam-visual-group", "data-seam-group": "video" }, [
        ...primary, ...(family ? [
        video,
        el("div", { class: "mmc-seam-options-grid mmc-seam-video-adjustments" }, [card("geiru_keystone", "Geiru quality retention",
          "Use the scene's first generated shot as a quality reference for this seam.",
          el("div", { class: "mmc-seam-choice-block" }, [toggleGeiru,
            seamHint(geiruNeed && !geiruEnabled ? geiruNeed : "Use the scene's first shot to help keep detail across cards.")]),
          geiruEnabled && geiruNeed ? geiruNeed : null, Boolean(geiruNeed)),
        card("seam_join_match", "Boundary tone correction · beta", "Reduce brightness and contrast jumps. Skip strong motion or large scene changes to preserve natural variation.",
          choices("seam_join_match", preferences.join_match, TONE_OPTIONS, (row) => family && (!row.value || !tonePlan.problem),
            (value) => change("seam_join_match", value)), tonePlan.problem || (tonePlan.needsConfirmation
              ? "Choose On to enable video continuation and a valid blend together." : null), !!tonePlan.problem), previewTools]),
        disclosure("help", "Seam guidance", [seamExplanation("video", videoSeamHelp(handoff, preferences.join_match))]),
        ] : [previewTools]), previewReport ? seamMetrics(previewReport) : null,
      ])] : [el("section", { class: "mmc-seam-audio-group", "data-seam-group": "audio" }, [
        ...primary, ...(family ? [
        el("div", { class: "mmc-seam-options-grid" }, [
          card("seam_audio_handoff", "Audio handoff", preferences.audio_handoff === "latent"
            ? "Direct transfer avoids an extra audio conversion. Files and unavailable latents still use the existing path."
            : "Read the previous sound as a waveform and encode it again. This is the existing default path.",
            choices("seam_audio_handoff", preferences.audio_handoff, AUDIO_HANDOFF_OPTIONS,
              (row) => family && (row.value === "pcm" || audio), (value) => change("seam_audio_handoff", value)),
            audio ? null : unavailable || "Enable sound continuation on this seam first.", !audio),
          card("seam_audio_frames", "Audio context length", "Change only how much previous sound is referenced. Video blend length and the aligned end time stay the same.",
            duration, audio && blend ? "A short source supplies only the sound it contains."
              : unavailable || (!audio ? "Enable sound continuation on this seam first."
                : !S.continues(segment) ? "Enable picture continuation on this seam first." : "Select a video blend longer than one frame."), !(audio && blend)),
          card("seam_diagnostics", "Seam diagnostics", "Measure audio timing and level changes during the next generation. Measurement does not change the sound.",
            choices("seam_diagnostics", preferences.diagnostics, DIAGNOSTIC_OPTIONS, (row) => family && (!row.value || live),
              (value) => change("seam_diagnostics", value)),
            live ? (report ? "A report from the latest generation is available below." : "No measurement yet. Results appear after a generation with diagnostics enabled.")
              : unavailable || "Enable picture or sound continuation on this seam first.", !live),
        ]), disclosure("help", "Seam guidance", [audioHelp])] : []),
      ])]),
      ...(family && (soundPanel ? (preferences.diagnostics && !live)
        || (preferences.audio_handoff === "latent" && !audio) || (frames > 0 && !(audio && blend)) : preferences.join_match && !match)
        ? [el("p", { class: "mmc-seam-option-status", text: t("Stored settings wait until their required continuation is enabled; existing adopted videos stay unchanged.") })] : []),
      ...(applied ? [el("p", { class: "mmc-seam-option-status mmc-seam-defaults-applied", role: "status", text: t(applied) })] : []),
      ...(report && (soundPanel ? report.audio : report.join_match?.status && report.join_match.status !== "off") ? [reportView(report)] : []),
      ...(problem ? [el("p", { class: "mmc-seam-options-error", role: "alert", text: localizeDiagnostic(problem) })] : []),
      el("p", { class: "mmc-seam-options-intro", text: t("Changes are saved immediately.") }),
    );
    if (focus === applyButton && applyButton.isConnected) applyButton.focus();
    if (focusKey && focusChoice !== undefined) {
      [...content.querySelectorAll(`[data-seam-option="${focusKey}"] button`)]
        .find((button) => button.dataset.choice === focusChoice)?.focus();
    }
    if (focusKey && focusSelect) content.querySelector(`[data-seam-option="${focusKey}"]`)?.querySelector("select")?.focus();
  };
  const sharedSettings = (event) => {
    settings = event.detail;
    render();
  };
  document.addEventListener("continuity-settings-changed", sharedSettings);
  stopReports = observeReports(render);
  render();
  closeButton.focus();
  if (S.canDo(piece, "seam_options") && !S.isClip(segment)) loadSettings().then((value) => { settings = value; noteSettings(value); render(); })
    .catch((error) => { problem = t("Could not read the settings — {error}", { error: localizeDiagnostic(error) }); render(); });
  return close;
}
