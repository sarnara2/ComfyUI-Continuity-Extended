import { moviePlayer } from "./preview-transport.js";
import { el, icon, mountOverlay } from "./dom.js";
import { adoptedPreview, currentSettings, prepareWholePreview } from "./api.js";
import { exactPreviewFileStatus, exactPreviewUrl, exportExactPreview } from "./preview-cache.js";
import { createAdoptedPlayer } from "./adopted-player.js";
import { rulesFor } from "./canvas.js";
import { parseMediaPath } from "./output-path.js";
import { renderedVideo } from "./stage.js";
import { t } from "./i18n.js";
import { diagnosticMessage, renderDiagnostic } from "./server-messages.js";
import { capturePreviewFrame, frameHandoffButton } from "./preview-frame.js";
import * as S from "./state.js";
import { existingWholeSignature, hasWholePreviewSources, matchExistingWholePreview } from "./whole-preview-source.js";

let activeClose = null;

const canAssemble = selection => Boolean(selection?.clips?.length)
  && !selection.missing?.some(row => row.kind !== "unrendered");
const canRepeat = selection => canAssemble(selection) && !selection.missing?.length;
const MAX_EXPORT_PLAYS = 20;
const endOf = windows => windows.length ? windows.at(-1).at + windows.at(-1).duration : 0;

function durationClock(seconds) {
  const ms = Math.round(seconds * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

export function previewErrorMessage(error) {
  const descriptions = {
    not_enough_preview_clips: "Two ready clips are needed to measure a seam.",
    preview_already_processing: "Another preview is being processed.",
    preview_cancelled: "Preview processing cancelled.",
    preview_sources_changed: "The selected media changed. Open the preview again.",
    unreadable_preview_clip: "One of the selected clips could not be read.",
    preview_window_past_end: "A selected clip is shorter than its saved trim.",
    invalid_preview_repeat_count: "Choose how many times to play the timeline in the export.",
    invalid_repeat_result: "The server did not assemble the requested number of repeats.",
  };
  return descriptions[error?.code] ? t(descriptions[error.code])
    : diagnosticMessage(error, "Could not process the selected clips.");
}

function playbackError(detail, mediaCode) {
  if (detail.status === 401 || detail.status === 403) return t("The server refused access to this preview.");
  if (detail.status >= 400) return t("The preview server returned HTTP {status}.", { status: detail.status });
  if (detail.network || mediaCode === 2) return t("Could not load the preview video. Check the server connection and try again.");
  return t("This browser cannot play the preview video.");
}

export function previewTicket() {
  return globalThis.crypto?.randomUUID?.()
    ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), part => part.toString(16).padStart(2, "0")).join("");
}

export function seamMetrics(row) {
  return el("dl", { class: "mmc-adopted-metrics" }, [
    ["Luma change", row.luma_step], ["Motion change", row.motion_jump],
    ["Flicker", row.flicker],
  ].flatMap(([label, value]) => [
    el("dt", { text: t(label) }),
    el("dd", { text: Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—" }),
  ]));
}

/** Look up the saved whole first, with a ready-clip playlist as the fallback. */
export function openTimelinePreview({ timeline, projectId = null, returnFocus = null, onClose = null,
  onEditFootage = null, onUseFrame = null, initialAction = "",
  readPosition = null, onPosition = null, isCurrent = () => true }) {
  activeClose?.();
  const previousFocus = document.activeElement;
  const request = new AbortController();
  let closed = false, unmount = () => {}, video = null, failureProbe = null, player = null;
  let selection = null, savedFile = null, ticket = null, operation = null, operationRequest = null;
  let mode = "", singleMode = "", repeat = false, plays = 1;
  let toolsOpen = false, interacted = false, position = readPosition?.();
  const assemblies = new Map();
  const updatePosition = frame => {
    const changedCycle = position?.cycle !== frame.cycle;
    position = frame;
    if (changedCycle) syncRepeatCycle();
    onPosition?.(frame);
  };
  const fps = rulesFor(S.pieceFamily(timeline)).fps;
  const loopStart = () => Number.isInteger(selection?.loop_start) && selection.clips[selection.loop_start]
    ? selection.loop_start : 0;
  const clipWindows = (exact, count = 1, rate = fps, totalDuration = null) => {
    let at = 0;
    const windows = (selection?.clips ?? []).map(({ segment, duration }, index) => {
      const sourceDuration = duration;
      if (exact) {
        // The assembly rounds each clip separately, to even on a tie.
        const frames = duration * rate;
        duration = (frames % 1 === 0.5 ? Math.round(frames / 2) * 2 : Math.round(frames)) / rate;
      }
      const window = { segment, index, at, duration, sourceDuration };
      at += duration;
      return window;
    });
    if (count === 1) return windows;
    // Only the repeated receipt knows the definitive encoded clock. Anchor
    // each cycle to that clock, even if the playlist supplied rounded times.
    const start = loopStart(), prefix = windows[start]?.at ?? 0;
    const tail = at - prefix, total = at + tail * (count - 1);
    const ratio = total > 0 && totalDuration !== null ? totalDuration / total : 1;
    return Array.from({ length: count }, (_, cycle) => windows.slice(cycle ? start : 0).map(row => ({
      ...row, cycle: cycle + 1, at: (cycle * tail + row.at) * ratio, duration: row.duration * ratio,
    }))).flat();
  };
  const initialTime = windows => {
    const window = windows.find(row => row.segment === position?.segment && (row.cycle ?? 1) === (position?.cycle ?? 1));
    return window ? window.at + Math.min(Math.max(0, position.offset), window.duration) : 0;
  };
  const snapshot = JSON.parse(S.serializeTimelineForGeneration(timeline));
  if (projectId) snapshot.project_id = projectId;
  const signature = existingWholeSignature(timeline);
  const assemblySettings = () => JSON.stringify([
    [timeline.aspect, timeline.short_edge],
    timeline.segments.map(card => [card.card_id, card.level_lock, card.continue, card.continue_from,
      card.feather, card.feather_pin, card.seam_preferences, card.geiru_keystone, card.seam_pin,
      card.assets?.filter(asset => ["first_frame", "last_frame"].includes(asset.role)).map(asset => asset.filename)]),
  ]);
  const assemblySignature = assemblySettings();
  const current = () => !closed && isCurrent() && existingWholeSignature(timeline) === signature
    && assemblySettings() === assemblySignature;
  const status = el("div", { class: "mmc-timeline-preview-status", role: "status", hidden: true });
  const stage = el("div", { class: "mmc-reference-preview-stage" }, [
    el("p", { class: "mmc-reference-preview-empty-message", role: "status",
      text: t("Finding a saved whole render for this timeline…") }),
  ]);
  const summary = el("div", { class: "mmc-timeline-preview-summary", hidden: true,
    text: t("Plays the saved whole render matching the takes and clips on this timeline.") });
  const repeatDuration = el("span", { class: "mmc-preview-repeat-duration" });
  const repeatCycle = el("span", { class: "mmc-preview-repeat-cycle" });
  const repeatDetails = el("div", { class: "mmc-preview-repeat-details", hidden: true }, [repeatDuration, repeatCycle]);
  function syncRepeatCycle() {
    repeatCycle.textContent = t("Play {current} of {total}", { current: position?.cycle ?? 1, total: plays });
  }
  function showRepeatDetails(seconds) {
    repeatDetails.hidden = plays === 1;
    if (repeatDetails.hidden) return;
    repeatDuration.textContent = t("Total duration {time}", { time: durationClock(seconds) });
    syncRepeatCycle();
  }
  const fileName = el("div", { class: "mmc-reference-preview-name", text: t("Whole preview") });
  const footer = el("div", { class: "mmc-reference-preview-foot", hidden: true }, [
    fileName,
  ]);
  const warnings = el("div", { class: "mmc-adopted-warning", role: "status", hidden: true });
  const report = el("div", { class: "mmc-adopted-report", hidden: true });
  const toolbar = el("div", { class: "mmc-adopted-toolbar", hidden: true });
  const mainActions = el("div", { class: "mmc-preview-main-actions" });
  const controls = el("div", { class: "mmc-adopted-actions" });
  toolbar.append(mainActions);
  const action = (label, options = {}) => el("button", {
    class: `mmc-pill${options.primary ? " on" : ""}`, type: "button",
    disabled: options.disabled, "aria-pressed": options.pressed, onclick: options.click,
    ...(options.glyph ? {} : { text: t(label) }),
  }, options.glyph ? [icon(options.glyph, 14), el("span", { text: t(label) })] : []);
  const exportPlays = el("select", { onchange: event => choosePlays(Number(event.target.value)) }, Array.from({ length: MAX_EXPORT_PLAYS }, (_, index) =>
    el("option", { value: String(index + 1), text: t("{n} total plays", { n: index + 1 }) })));
  const exportOptions = el("label", { class: "mmc-preview-export-count" }, [
    el("span", { text: t("Repeat count") }), exportPlays,
  ]);
  const exportButton = action("Export", { glyph: "download", click: () => {
    void process("assemble", true);
  } });
  const exportGroup = el("div", { class: "mmc-preview-export" }, [exportOptions, exportButton]);
  const flags = (rows) => {
    const messages = {
      unrendered: selection?.clips?.length ? "Segment {n} · Skipped because it has no video" : "Segment {n} · Not generated",
      mix: "Segment {n} · A soundtrack file is missing.",
      clip: "Segment {n} · The imported clip is missing.",
    };
    return rows.map(({ segment, kind }) => t(messages[kind] ?? "Segment {n} · The generated file does not exist.", { n: segment }));
  };
  function warn(rows = []) {
    warnings.hidden = !rows.length;
    warnings.textContent = flags(rows).join(" · ");
    if (selection?.loop === "changed") {
      warnings.hidden = false;
      warnings.textContent = [warnings.textContent, t("Loop anchors changed.")].filter(Boolean).join(" · ");
    }
  }
  function cancelOperation() {
    const id = ticket;
    if (id && operation !== "saving") void adoptedPreview("cancel", { ticket: id }).catch(() => {});
    ticket = null; operation = null;
    operationRequest?.abort(); operationRequest = null;
    syncToolbar();
  }
  const exitFullscreen = () => {
    if (!document.fullscreenElement || !overlay.contains(document.fullscreenElement)) return false;
    document.exitFullscreen?.().catch(() => {});
    return true;
  };
  const releaseVideo = () => {
    failureProbe?.abort(); failureProbe = null;
    player?.destroy(); player = null;
    if (!video) return;
    video.onerror = null; video.pause(); video.removeAttribute("src"); video.load();
    video = null;
  };
  const close = () => {
    if (closed) return;
    closed = true; cancelOperation(); request.abort(); failureProbe?.abort(); failureProbe = null;
    exitFullscreen(); releaseVideo(); unmount();
    if (activeClose === close) activeClose = null;
    onClose?.();
    const focus = returnFocus?.isConnected ? returnFocus : previousFocus;
    if (focus?.isConnected) focus.focus?.({ preventScroll: true });
  };
  const closeButton = el("button", { class: "mmc-close", type: "button", text: "×",
    title: t("Close"), "aria-label": t("Close"), onclick: close });
  const title = t("Whole preview");
  const dialog = el("div", { class: "mmc-reference-preview mmc-timeline-preview mmc-reference-preview-empty",
    role: "dialog", "aria-modal": true, "aria-label": title, tabindex: "-1" }, [
    el("div", { class: "mmc-reference-preview-head" }, [el("strong", { text: title }), closeButton]),
    toolbar, controls, warnings, summary, repeatDetails, stage, status, report, footer,
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-reference-preview-overlay",
    onpointerdown: (event) => { if (event.target === overlay) close(); },
    onkeydown: (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation(); if (!exitFullscreen()) close();
    },
  }, [dialog]);
  for (const event of ["pointerdown", "keydown", "input", "click"]) {
    dialog.addEventListener(event, () => { interacted = true; }, true);
  }
  const focusEdge = (last) => {
    const candidates = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), video[controls]")]
      .filter(node => node.getClientRects().length);
    (candidates[last ? candidates.length - 1 : 0] ?? dialog).focus();
  };
  dialog.prepend(el("span", { class: "mmc-reference-preview-guard", tabindex: "0", onfocus: () => focusEdge(true) }));
  dialog.append(el("span", { class: "mmc-reference-preview-guard", tabindex: "0", onfocus: () => focusEdge(false) }));
  const empty = (message) => {
    releaseVideo(); summary.hidden = true; repeatDetails.hidden = true; footer.hidden = true; status.hidden = true;
    dialog.classList.add("mmc-reference-preview-empty");
    stage.replaceChildren(el("p", { class: "mmc-reference-preview-empty-message", role: "status", text: message }));
  };
  const noSources = () => empty(t("There are no saved takes or imported clips on this timeline."));
  const showMissing = (missing) => {
    empty("");
    const list = Array.isArray(missing) ? missing : [];
    stage.replaceChildren(el("div", { class: "mmc-reference-preview-empty-message", role: "status" },
      (list.length ? list : [{ segment: null }]).map((entry) => {
        return el("p", { text: Number.isInteger(entry.segment) && entry.segment > 0
          ? flags([entry])[0] : t("The generated file does not exist.") });
      })));
  };
  function playbackState() {
    return player ? { playing: player.isPlaying(), volume: player.getVolume() }
      : video ? { playing: !video.paused && !video.ended, volume: video.muted ? 0 : video.volume } : null;
  }
  function showVideo(filename, kind, assembly = null) {
      const prior = playbackState();
      const count = kind === "exact" ? plays : 1;
      const rate = assembly?.fps ?? fps;
      const duration = count > 1 ? assembly.frames / rate : null;
      const stream = assembly?.stream ?? null;
      releaseVideo(); mode = kind;
      if (count === 1) singleMode = kind;
      fileName.textContent = filename.startsWith("preview-cache:") ? t("Timeline with joins and soundtrack")
        : parseMediaPath(filename).path.replace(/\\/g, "/").split("/").at(-1);
      video = renderedVideo(exactPreviewUrl(filename, stream));
      if (prior) {
        video.autoplay = prior.playing;
        video.volume = prior.volume; video.muted = !prior.volume;
      }
      video.dataset.filename = filename;
      video.loop = count === 1 && repeat && selection?.loop === "ready" && !loopStart();
      const currentVideo = video;
      video.tabIndex = -1; video.setAttribute("aria-label", t("Whole preview"));
      if (kind === "exact" || kind === "saved" && !selection?.missing?.length) {
        const windows = clipWindows(kind === "exact", count, rate, duration);
        const start = initialTime(windows);
        if (start > 0) video.addEventListener("loadedmetadata", () => {
          if (video === currentVideo) video.currentTime = Math.min(video.duration, start);
        }, { once: true });
        const syncPlayhead = () => {
          if (video !== currentVideo) return;
          const window = windows.findLast(row => row.at <= currentVideo.currentTime);
          if (window) updatePosition({ segment: window.segment,
            offset: Math.min(window.sourceDuration, window.duration, currentVideo.currentTime - window.at),
            ...(window.cycle === undefined ? {} : { cycle: window.cycle }) });
        };
        if (windows.length) {
          currentVideo.addEventListener("timeupdate", syncPlayhead);
          currentVideo.addEventListener("seeking", syncPlayhead);
          currentVideo.addEventListener("ended", syncPlayhead);
        }
      }
      currentVideo.addEventListener("ended", () => {
        if (video !== currentVideo || count !== 1 || !repeat || !loopStart()) return;
        const start = clipWindows(kind === "exact")[loopStart()];
        if (start) {
          currentVideo.currentTime = start.at;
          void currentVideo.play().catch(() => {});
        }
      });
      video.onerror = async () => {
        failureProbe?.abort();
        const probe = new AbortController(); failureProbe = probe;
        let detail;
        try { detail = await exactPreviewFileStatus(filename, { signal: probe.signal, stream }); }
        catch (problem) {
          if (probe.signal.aborted || problem?.name === "AbortError") return;
          detail = { missing: false, network: true };
        }
        if (closed || probe.signal.aborted || video !== currentVideo || failureProbe !== probe) return;
        failureProbe = null;
        if (detail.missing && kind === "exact") { assemblies.delete(count); syncToolbar(); }
        status.textContent = detail.missing
          ? t(kind === "exact" ? "This exact preview was cleared. Assemble it again."
            : "The saved whole render no longer exists. Reopen the preview to check again.")
          : playbackError(detail, currentVideo.error?.code);
        if (kind === "saved" && detail.missing) { savedFile = null; }
        const message = status.textContent;
        if (detail.missing && selection?.clips?.length) showPlaylist();
        status.textContent = message;
        if (!detail.missing) status.append(" ", action("Retry", { click: () => showVideo(filename, kind, assembly) }));
        status.hidden = false;
      };
      video.addEventListener("play", () => {
        if (closed || video !== currentVideo) { currentVideo.pause(); return; }
        for (const other of document.querySelectorAll(".mmc-stage-video, .mmc-card-preview-media")) {
          if (other !== currentVideo) other.pause();
        }
      });
      dialog.classList.remove("mmc-reference-preview-empty");
      summary.textContent = t(kind === "exact" ? "The export uses this assembled file."
        : "Plays the saved whole render matching the takes and clips on this timeline.");
      summary.hidden = false; footer.hidden = false; status.hidden = true;
      stage.replaceChildren(moviePlayer(video));
      showRepeatDetails(duration ?? 0);
      syncToolbar();
  }
  function showPlaylist() {
    const windows = clipWindows(plays > 1, plays);
    const clips = plays === 1 ? selection?.clips ?? [] : windows.map(({ index, duration, cycle, sourceDuration }) => ({
      ...selection.clips[index], duration, cycle, sourceDuration,
    }));
    const prior = playbackState();
    releaseVideo();
    if (!clips.length) {
      if (selection?.missing?.length) showMissing(selection.missing);
      else noSources();
      warn(selection?.missing);
      return;
    }
    const preferred = position;
    player = createAdoptedPlayer(clips, { initialTime: initialTime(windows),
      initialVolume: prior?.volume ?? 0, initialPlaying: prior?.playing ?? false,
      onPosition: frame => {
        if (player || !preferred || frame.segment === preferred.segment) updatePosition(frame);
      }, onError: async (n, filename, code) => {
        const failedPlayer = player;
        const detail = await exactPreviewFileStatus(filename, { signal: request.signal }).catch(() => ({ network: true }));
        if (closed || player !== failedPlayer || failedPlayer?.segment() !== n) return;
        status.textContent = detail.missing ? t("Segment {n} · The generated file does not exist.", { n })
          : playbackError(detail, code);
        status.hidden = false;
      } });
    if (!player) { noSources(); return; }
    player.setRepeat(plays === 1 && repeat && selection?.loop === "ready", loopStart());
    mode = "quick";
    if (plays === 1) singleMode = mode;
    dialog.classList.remove("mmc-reference-preview-empty");
    stage.replaceChildren(player.root);
    summary.textContent = t("Playing the available clips in timeline order.");
    summary.hidden = false; footer.hidden = true; status.hidden = true;
    showRepeatDetails(endOf(windows));
    syncToolbar();
  }
  function choosePlays(count) {
    if (operation || !current() || count === plays || !Number.isInteger(count) || count < 1
        || count > MAX_EXPORT_PLAYS || count > 1 && !canRepeat(selection)) {
      exportPlays.value = String(plays);
      return;
    }
    const wasExact = mode === "exact";
    plays = count;
    if (count === 1) {
      if (position) position = { ...position, cycle: 1 };
      if (singleMode === "saved" && savedFile) showVideo(savedFile, "saved");
      else if (singleMode === "exact" && assemblies.has(1)) void process("assemble");
      else showPlaylist();
      return;
    }
    position = null;
    if (wasExact && assemblies.has(count)) void process("assemble");
    else {
      showPlaylist();
      if (wasExact) void process("assemble");
    }
  }
  function showReport(rows) {
    report.replaceChildren(...rows.map(row => el("button", { class: "mmc-adopted-report-row", type: "button",
      onclick: () => {
        const time = Number.isFinite(row.motion_seconds) ? row.motion_seconds : row.seconds;
        const exact = mode === "exact" ? assemblies.get(plays) : null;
        let at = time;
        if (plays > 1) {
          const windows = clipWindows(true, plays, exact?.fps ?? fps,
            exact?.frames && exact?.fps ? exact.frames / exact.fps : null);
          // The intro is played once. Only jump within a later cycle when
          // both sides of the inspected join actually occur there.
          const join = windows.find((window, i) => window.cycle === position?.cycle
            && window.segment === row.to_segment && windows[i - 1]?.segment === row.from_segment)
            ?? windows.find(window => window.segment === row.to_segment);
          if (join) at = join.at + time - row.seconds;
        }
        if (video?.readyState) video.currentTime = Math.max(0, at);
        else player?.seek(at);
      } }, [
      el("strong", { text: `#${row.from_segment} → #${row.to_segment}` }),
      seamMetrics(row),
      ...(row.level_lock === "applied" ? [el("span", { class: "mmc-adopted-segment", text: t("Level Lock applied") })] : []),
    ])));
    report.hidden = !rows.length;
  }
  function syncToolbar() {
    const ready = Boolean(selection?.clips?.length);
    const assembleReady = canAssemble(selection);
    toolbar.hidden = !savedFile && !ready;
    const toolsButton = action("Preview tools", { glyph: "sliders", click: () => {
      toolsOpen = !toolsOpen; syncToolbar();
      toolbar.querySelector("[aria-expanded]")?.focus({ preventScroll: true });
    } });
    toolsButton.setAttribute("aria-expanded", String(toolsOpen));
    const focusCount = document.activeElement === exportPlays;
    exportPlays.disabled = !canRepeat(selection);
    exportPlays.value = String(plays);
    exportOptions.title = t(exportPlays.disabled ? "Repeat export needs playable video for every card."
      : "Total timeline plays in one MP4, including the first.");
    mainActions.replaceChildren(...(operation ? [el("span", { class: "mmc-adopted-working", role: "status" }, [
      el("span", { class: "mmc-adopted-spinner", "aria-hidden": true }),
      el("span", { text: operation === "repeat" ? t("Assembling {n} timeline plays…", { n: plays })
        : t(operation === "saving" ? "Saving MP4…" : operation === "assemble" ? "Assembling preview…" : "Measuring joins…") }),
    ]), ...(operation === "saving" ? [] : [action("Cancel", { click: () => { cancelOperation(); status.hidden = true; } })])] : [
      ...(ready && mode !== "exact" ? [action("Apply joins and soundtrack", { disabled: !assembleReady,
        click: () => void process("assemble") })] : []),
      ...(assembleReady ? [exportGroup] : []),
      toolsButton,
    ]));
    if (focusCount && exportPlays.isConnected && !exportPlays.disabled) exportPlays.focus({ preventScroll: true });
    controls.hidden = !toolsOpen || Boolean(operation) || toolbar.hidden;
    controls.replaceChildren(...[
      ...(ready && mode !== "quick" ? [action("Play clips in order", { click: showPlaylist })] : []),
      ...(plays === 1 && savedFile && mode !== "saved" ? [action("Play matching timeline render", { click: () => showVideo(savedFile, "saved") })] : []),
      ...(onUseFrame && (video || player) ? [frameAction(video, player)] : []),
      ...(selection?.clips?.length > 1 ? [action("Seam analysis", { click: () => void process("inspect") })] : []),
      ...(plays === 1 && selection?.loop === "ready" ? [action("Repeat loop", { pressed: repeat, primary: repeat, click: () => {
        repeat = !repeat;
        if (video) video.loop = repeat && !loopStart();
        player?.setRepeat(repeat, loopStart());
        syncToolbar();
      } })] : []),
      ...(onEditFootage && ready ? [action("Edit saved clips", { click: onEditFootage })] : []),
    ]);
  }

  function frameAction(shownVideo, shownPlayer) {
    return frameHandoffButton({
      surface: () => shownVideo || shownPlayer?.root.querySelector(".mmc-adopted-screen"),
      isCurrent: () => current() && video === shownVideo && player === shownPlayer,
      capture: valid => shownVideo
        ? capturePreviewFrame(shownVideo, { filename: shownVideo.dataset.filename.startsWith("preview-cache:")
          ? "timeline-exact.mp4" : shownVideo.dataset.filename, isCurrent: valid })
        : shownPlayer.captureFrame(valid),
      send: onUseFrame,
      onError: message => { status.textContent = message; status.hidden = false; },
    });
  }
  async function keepExact(filename, count, signal, valid) {
    try { await exportExactPreview(filename, S.pieceFamily(timeline), signal, projectId, valid); }
    catch (error) {
      if (!valid()) return;
      if (error.status === 404 && filename === assemblies.get(count)?.filename) {
        assemblies.delete(count);
        if (mode === "exact" && plays === count) showPlaylist();
        syncToolbar();
      }
      renderDiagnostic(status, error, { action: "Could not save the preview video." });
      status.hidden = false;
    }
  }

  async function process(kind, exportWhenReady = false) {
    const count = plays;
    const repeating = kind === "assemble" && count > 1;
    if (operation || !current() || kind === "assemble" && !canAssemble(selection)
        || repeating && !canRepeat(selection)) return;
    const reuse = kind === "assemble" ? assemblies.get(count) : null;
    if (reuse && !exportWhenReady) {
      showVideo(reuse.filename, "exact", reuse);
      return;
    }
    const id = previewTicket();
    const pending = new AbortController();
    const valid = () => ticket === id && plays === count && current() && !pending.signal.aborted;
    operationRequest = pending;
    ticket = id; operation = reuse ? "saving" : repeating ? "repeat" : kind;
    status.hidden = true; syncToolbar();
    try {
      const answer = reuse ?? await adoptedPreview(kind, { data: snapshot,
        ticket: id, signal: pending.signal, disposable: kind === "assemble" || undefined,
        repeatCount: repeating ? count : undefined });
      if (!valid()) return;
      if (repeating && (answer.repeat_count !== count || answer.filename === assemblies.get(1)?.filename
          || !/^preview-cache:[0-9a-f]{64}$/.test(answer.filename)
          || !Number.isInteger(answer.frames) || answer.frames <= 0 || (!loopStart() && answer.frames % count !== 0)
          || !Number.isFinite(answer.fps) || answer.fps <= 0)) {
        throw Object.assign(new Error("invalid_repeat_result"), { code: "invalid_repeat_result" });
      }
      if (kind === "assemble" && answer.filename) {
        assemblies.set(count, answer);
        if (!exportWhenReady || !repeating && !reuse) showVideo(answer.filename, "exact", answer);
        if (exportWhenReady) {
          operation = "saving"; syncToolbar();
          await keepExact(answer.filename, count, pending.signal, valid);
        }
      }
      if (valid() && !repeating && Array.isArray(answer.seams)
          && (kind === "inspect" || answer.seams.length)) showReport(answer.seams);
    } catch (problem) {
      if (!valid()) return;
      if (problem.missing) warn(problem.missing);
      renderDiagnostic(status, problem, { message: problem.missing && repeating
        ? t("Repeat export needs playable video for every card.") : previewErrorMessage(problem) });
      status.hidden = false;
    } finally {
      if (ticket === id) { ticket = null; operation = null; operationRequest = null; syncToolbar(); }
    }
  }
  async function findExisting() {
    const outputPrefix = currentSettings()?.video_prefix?.[S.pieceFamily(timeline)];
    const hasSources = hasWholePreviewSources(timeline);
    const wantSaved = currentSettings()?.whole_preview_initial !== "quick";
    const [saved, playlist] = await Promise.allSettled([
      hasSources ? prepareWholePreview(snapshot, { signal: request.signal, outputPrefix }).then(answer => {
        if (!current()) return;
        savedFile = matchExistingWholePreview(timeline, answer.candidates).filename;
        if (selection && savedFile && !interacted && !initialAction && !operation
            && (wantSaved && (!mode || mode === "quick") || !mode && selection && !selection.clips?.length)
            && !player?.isPlaying()) showVideo(savedFile, "saved");
        else syncToolbar();
        return answer;
      }) : null,
      adoptedPreview("playlist", { data: snapshot, signal: request.signal }).then(answer => {
        if (!current()) return;
        selection = answer; warn(selection.missing);
        if (selection.clips?.length && !mode) showPlaylist();
        if (initialAction === "exact" && canAssemble(selection)) void process("assemble");
      }),
    ]);
    if (closed) return;
    if (!current()) { close(); return; }
    if (savedFile && !operation && (!mode || wantSaved && mode === "quick" && !interacted && !initialAction && !player?.isPlaying())) {
      showVideo(savedFile, "saved");
    }
    if (mode || operation) {
      syncToolbar();
      if (initialAction === "export" && !interacted && exportGroup.isConnected) {
        (exportPlays.disabled ? exportButton : exportPlays).focus({ preventScroll: true });
      }
      return;
    }
    if (selection?.missing?.length || saved.value?.missing?.length) showMissing(selection?.missing ?? saved.value.missing);
    else if (saved.status === "rejected" || playlist.status === "rejected") {
      const reason = playlist.reason ?? saved.reason;
      empty(previewErrorMessage(reason));
      renderDiagnostic(stage.firstElementChild, reason, { message: previewErrorMessage(reason) });
      stage.append(action("Retry", { click: () => void findExisting() }));
    } else empty(t("No playable saved clips were found."));
    syncToolbar();
  }
  syncToolbar();
  unmount = mountOverlay(overlay, () => { if (!exitFullscreen()) close(); });
  activeClose = close;
  closeButton.focus({ preventScroll: true });
  void findExisting();
  return close;
}
