import { api } from "../../../scripts/api.js";
import { adoptedPreview, currentSettings, download, noteProjectVideoAccess, viewUrl } from "./api.js";
import { el, icon, mountOverlay, releaseVideo } from "./dom.js";
import { t } from "./i18n.js";
import { outputReference, parseMediaPath } from "./output-path.js";
import { moviePlayer } from "./preview-transport.js";
import { renderTaskPreview } from "./render-task-preview.js";
import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { renderedVideo } from "./stage.js";
import * as S from "./state.js";

const projectRuns = new WeakMap();
let activeClose;
const STATUS_LABELS = { pending: "Pending", processing: "Processing", completed: "Completed", stale: "Out of date" };
const CARDS_PER_PAGE = 8;

function runState() {
  return { task: renderTaskPreview({ alwaysVisible: true, detailedTiming: true }),
    running: false, result: null, note: "", scope: "", redraw: null, refresh: null, cardStates: [] };
}

export function openJointUpscale({ timeline, projectId, anchor, queueAction, onCommit, onClose,
  isCurrent = () => true }) {
  activeClose?.();
  const owner = projectRuns.get(timeline);
  const run = owner && owner.projectId === projectId ? owner : { ...runState(), projectId };
  projectRuns.set(timeline, run);
  const request = new AbortController();
  let closed = false, player = null, playing = null, report = null, check = 0, cardPage = 0;
  const defaults = currentSettings();
  const defaultCapture = defaults?.joint_capture ?? true;
  let scale = (run.scale ?? defaults?.joint_upscale?.scale) === 1.5 ? 1.5 : 2;
  const factors = [1.5, 2].map(value => [value, el("button", { type: "button", class: "mmc-set-seg-opt",
    onclick: () => {
      if (run.running || scale === value) return;
      run.scale = scale = value;
      cardPage = 0;
      void preflight();
    } }, [el("span", { class: "mmc-set-seg-in", text: value + "×" })])]);
  const captureLabel = t("Keep full latents for new H3 takes");
  const factorLabel = t("Upscale factor");
  const capture = el("button", { type: "button", class: "mmc-pill", "aria-label": captureLabel,
    onclick: () => saveCapture(
    !(timeline.joint_capture ?? defaultCapture)) });
  const reset = el("button", { type: "button", class: "mmc-joint-reset",
    title: t("Use global capture setting"), "aria-label": t("Use global capture setting"),
    onclick: () => saveCapture(null) }, [icon("rewind", 14)]);
  const detail = el("div", { class: "mmc-joint-detail", role: "status", text: t("Checking adopted takes…") });
  const activity = el("div", { class: "mmc-joint-activity", role: "status", hidden: true });
  const cardList = el("ul", { class: "mmc-joint-cards" });
  const previousCards = el("button", { type: "button", class: "mmc-pill", text: "‹", "aria-label": t("Previous"),
    onclick: () => { cardPage--; paintCards(); } });
  const nextCards = el("button", { type: "button", class: "mmc-pill", text: "›", "aria-label": t("Next"),
    onclick: () => { cardPage++; paintCards(); } });
  const pages = el("div", { class: "mmc-joint-page" }, [previousCards, nextCards]);
  const cardStatus = el("section", { class: "mmc-joint-card-status", hidden: true, "aria-label": t("Card status") }, [
    el("div", { class: "mmc-joint-card-heading" }, [el("strong", { text: t("Card status") }), pages]), cardList,
  ]);
  const result = el("div", { class: "mmc-joint-result", hidden: true });
  const save = el("button", { type: "button", class: "mmc-pill", text: t("Export"), hidden: true,
    onclick: () => {
      if (!isCurrent() || signature() !== accepted) { void preflight(); return; }
      if (currentResult()) void download([run.result]);
    } });
  const stop = el("button", { type: "button", class: "mmc-pill", text: t("Cancel"), hidden: true,
    onclick: () => {
      if (!run.controller || run.stopping) return;
      run.stopping = true; run.note = t("Cancelling…"); run.redraw?.();
      if (run.stop) run.stop();
      else run.controller.abort();
    } });
  const start = el("button", { type: "button", class: "mmc-pill mmc-joint-start", disabled: true,
    text: t("Queue upscale"), onclick: () => void startRun() });
  const title = t("Joint upscale");
  const closeButton = el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"),
    title: t("Close"), onclick: close }, [icon("close", 14)]);
  const panel = el("section", { class: "mmc-modal mmc-joint-dialog", role: "dialog", "aria-modal": true,
    "aria-label": title }, [
    el("header", { class: "mmc-modal-head" }, [el("span", { class: "mmc-joint-glyph", "aria-hidden": true },
      [icon("res", 16)]), el("h2", { text: title }), closeButton]),
    el("div", { class: "mmc-joint-body" }, [
      detail,
      el("div", { class: "mmc-joint-settings" }, [
        el("div", { class: "mmc-joint-setting" }, [
          el("span", { text: captureLabel }),
          el("div", { class: "mmc-joint-setting-controls" }, [capture, reset]),
        ]),
        el("div", { class: "mmc-joint-setting" }, [
          el("span", { text: factorLabel }),
          el("div", { class: "mmc-set-seg-row", role: "group", "aria-label": factorLabel }, factors.map(([, button]) => button)),
        ]),
      ]),
      cardStatus, activity, result, run.task.root,
    ]),
    el("footer", { class: "mmc-joint-actions" }, [
      ...(projectId ? [el("small", { class: "mmc-joint-destination", text: t("Output folder") + " · upscale/" })] : []),
      save, stop, start,
    ]),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-joint-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [panel]);
  const unmount = mountOverlay(overlay, close);
  activeClose = close;
  run.redraw = paint;
  run.refresh = preflight;
  api.addEventListener("reconnected", preflight);
  closeButton.focus({ preventScroll: true });

  function close() {
    if (closed) return;
    closed = true;
    request.abort();
    api.removeEventListener("reconnected", preflight);
    if (run.redraw === paint) run.redraw = null;
    if (run.refresh === preflight) run.refresh = null;
    if (player) releaseVideo(player);
    unmount();
    if (activeClose === close) activeClose = null;
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    onClose?.();
  }

  function saveCapture(value) {
    if (run.running || !isCurrent()) return;
    if (value == null) delete timeline.joint_capture;
    else timeline.joint_capture = value;
    onCommit?.();
    paint();
  }

  function currentResult() {
    if (!run.result || run.running || report?.status !== "ready" || run.resultScale !== scale) return null;
    const matches = report.result_id ? run.resultId === report.result_id : run.resultSignature === accepted;
    return matches ? run.result : null;
  }

  function paint() {
    if (closed) return;
    const visibleResult = currentResult();
    detail.hidden = run.running || Boolean(visibleResult);
    const taking = timeline.joint_capture ?? defaultCapture;
    capture.textContent = t(taking ? "On" : "Off");
    capture.setAttribute("aria-pressed", String(taking));
    capture.disabled = reset.disabled = run.running;
    for (const [value, button] of factors) {
      button.setAttribute("aria-pressed", String(scale === value));
      button.disabled = run.running;
    }
    reset.hidden = typeof timeline.joint_capture !== "boolean";
    stop.hidden = !run.running;
    stop.disabled = run.stopping === true;
    start.hidden = run.running;
    start.disabled = run.running || report?.status !== "ready" || !queueAction;
    const resumable = run.cardStates.some(row => row.status === "completed" || row.stage === "decode");
    start.textContent = t(resumable && !visibleResult ? "Resume upscale" : "Queue upscale");
    save.hidden = !visibleResult;
    activity.textContent = [run.scope, run.note].filter(Boolean).join(" · ");
    activity.hidden = !activity.textContent;
    paintCards();
    if (playing === visibleResult) return;
    if (player) releaseVideo(player);
    playing = visibleResult;
    player = playing ? renderedVideo(viewUrl(playing)) : null;
    result.replaceChildren(...(player ? [el("div", { class: "mmc-joint-file", text: parseMediaPath(playing).path }),
      moviePlayer(player)] : []));
    result.hidden = !player;
  }

  let displayedCards = "";
  function paintCards() {
    const rows = run.cardStates;
    cardStatus.hidden = !rows.length;
    const last = Math.max(0, Math.ceil(rows.length / CARDS_PER_PAGE) - 1);
    cardPage = Math.max(0, Math.min(last, cardPage));
    pages.hidden = last === 0;
    previousCards.disabled = cardPage === 0;
    nextCards.disabled = cardPage === last;
    const visible = rows.slice(cardPage * CARDS_PER_PAGE, (cardPage + 1) * CARDS_PER_PAGE);
    const key = JSON.stringify(visible);
    if (key === displayedCards) return;
    displayedCards = key;
    cardList.replaceChildren(...visible.map(({ card, status, stage }) => el("li", { "data-status": status }, [
      el("strong", { text: t("Card {number}", { number: card }) }),
      el("span", { text: stage === "decode" && status === "pending" ? t("Ready to decode")
        : stage === "decode" && status === "processing" ? t("Decoding") : t(STATUS_LABELS[status]) }),
    ])));
  }

  const snapshot = () => ({ ...JSON.parse(S.serializeTimelineForGeneration(timeline)), ...(projectId ? { project_id: projectId } : {}) });
  const signature = () => { const data = snapshot(); delete data.joint_capture; return JSON.stringify(data); };
  let accepted = null;
  async function preflight() {
    if (closed || run.running || !isCurrent()) return;
    const epoch = ++check;
    accepted = signature();
    report = null;
    if (run.cardSignature !== accepted || run.cardScale !== scale) run.cardStates = [];
    run.cardSignature = accepted;
    run.cardScale = scale;
    detail.classList.remove("blocked");
    detail.textContent = t("Checking adopted takes…");
    paint();
    try {
      const inspected = await adoptedPreview("joint", { data: snapshot(), scale, signal: request.signal });
      if (epoch !== check || closed || run.running || !isCurrent()) return;
      report = inspected;
      const rows = report.card_states ?? (report.cards ?? []).map(card => ({ card, status: "pending" }));
      run.cardStates = rows.filter(row => Number.isInteger(row.card) && Object.hasOwn(STATUS_LABELS, row.status));
      if (report.video_access) noteProjectVideoAccess([report.video_access]);
      detail.replaceChildren(...(report.status === "ready" ? [
        el("strong", { text: t("Ready to upscale") }),
        el("span", { text: t("{count} adopted takes will be saved together.", { count: report.cards?.length ?? 0 }) }),
      ] : jointIssueMessages(report).map(text => el("div", { text }))));
      detail.classList.toggle("blocked", report.status !== "ready");
    } catch (error) {
      if (epoch !== check || closed || request.signal.aborted || !isCurrent()) return;
      report = null;
      detail.replaceChildren(renderDiagnostic(el("span"), error, { action: "Could not check adopted takes." }),
        el("button", { type: "button", class: "mmc-pill", text: t("Retry"), onclick: () => void preflight() }));
    }
    paint();
  }

  async function startRun() {
    if (!isCurrent() || run.running || report?.status !== "ready") return;
    if (signature() !== accepted) { await preflight(); return; }
    const controller = new AbortController();
    const startedSignature = accepted;
    Object.assign(run, { running: true, controller, stopping: false, scale, scope: "", note: "" });
    run.task.begin();
    paint();
    try {
      const { report: saved, elapsedMs, timing } = await queueAction({ ...snapshot(), joint_upscale_action: { scale } }, {
        joint: true, signal: controller.signal, ...run.task.hooks,
        isCurrent: () => isCurrent() && signature() === startedSignature,
        onCancelReady: stop => { run.stop = stop; },
        onScope: ({ phase, cards, span, total }) => {
          const selected = new Set(cards ?? []);
          const status = ["reused", "completed"].includes(phase) ? "completed"
            : ["sampling", "decoding"].includes(phase) ? "processing" : null;
          if (status) run.cardStates = run.cardStates.map(row => selected.has(row.card)
            ? { card: row.card, status, stage: phase === "decoding" ? "decode" : undefined } : row);
          run.scope = phase === "saving" ? t("Saving the upscaled video…")
            : t("Span {n}/{total} · Cards {cards}", { n: span, total, cards: cardRanges(cards ?? []) });
          run.redraw?.();
        },
        onCancelError: error => {
          run.note = localizeDiagnostic(error) || t("Could not cancel the render.");
          run.stopping = false;
          // Cancel errors are retryable even after AbortController has fired.
          run.redraw?.();
        },
      });
      if (!saved?.filename) throw new Error(t("the job finished without an answer"));
      run.result = outputReference(saved);
      run.resultSignature = startedSignature;
      run.resultId = saved.result_id;
      run.resultScale = scale;
      run.note = "";
      run.task.finish({ elapsedMs, timing });
    } catch (error) {
      run.note = error?.name === "AbortError" || error?.cancelled ? t("Preview processing cancelled.")
        : localizeDiagnostic(error) || t("Could not process the selected clips.");
      run.task.interrupt();
      run.cardStates = run.cardStates.map(row => row.status === "processing" ? { ...row, status: "pending" } : row);
    } finally {
      Object.assign(run, { running: false, stopping: false, controller: null, stop: null, scope: "" });
      run.redraw?.();
      void run.refresh?.();
    }
  }

  paint();
  void preflight();
  return close;
}

const JOINT_REASONS = {
  unsupported_family: "Joint upscale is available for MiniMax H3 takes.",
  missing_upscaler: "Choose a trained H3 latent upscaler under Weights.",
  insufficient_takes: "Adopt at least two MiniMax H3 takes for joint upscale.",
  imported_clip: "Imported videos have no native H3 latents.",
  cropped_take: "Joint upscale requires the uncropped H3 take.",
  missing_video: "The adopted video is missing from Continuity output.",
  outside_output: "The adopted video is outside Continuity output.",
  missing_cache: "Full H3 latents were not saved for this take.",
  invalid_cache: "The saved full H3 latents are unreadable or incompatible.",
  changed_take: "The video changed after its full H3 latents were saved.",
  invalid_trim: "The trim does not match the saved H3 frames.",
  missing_model: "A model or LoRA recorded for this take is missing or changed.",
  different_canvas: "Joint upscale requires adopted takes on the same canvas.",
  invalid_take: "The saved take settings could not be read.",
};

function cardRanges(cards) {
  const ranges = [];
  for (const card of [...cards].sort((left, right) => left - right)) {
    const last = ranges.at(-1);
    if (last && last[1] + 1 === card) last[1] = card;
    else ranges.push([card, card]);
  }
  return ranges.map(([first, last]) => first === last ? first : first + "–" + last).join(", ");
}

function jointIssueMessages(result) {
  const issues = new Map();
  for (const { card, code, reason } of result.issues ?? []) {
    const message = Object.hasOwn(JOINT_REASONS, code) ? t(JOINT_REASONS[code]) : localizeDiagnostic(reason);
    if (!message) continue;
    const cards = issues.get(message) ?? new Set();
    if (Number.isInteger(card) && card > 0) cards.add(card);
    issues.set(message, cards);
  }
  if (!issues.size) return [localizeDiagnostic(result.reason)
    || t("A matching full H3 latent is needed for each selected take.")];
  return Array.from(issues, ([reason, cards]) => !cards.size ? reason
    : t(cards.size === 1 ? "Card {cards} · {reason}" : "Cards {cards} · {reason}", {
      cards: cardRanges(cards), reason,
    }));
}

