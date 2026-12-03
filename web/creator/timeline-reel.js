import { adoptedPreview, probe, stillUrl } from "./api.js";
import { alignedGuideRenderCards, alignedGuideRunButtons } from "./aligned-guide-run-controls.js";
import { guideSeamLabel } from "./guide-seam.js";
import { enableCardCenter, cardCenterScroll } from "./card-sequence-motion.js";
import { cardPreviewFraming, cardPreviewSource, createCardPreview, pauseCardPreviews } from "./card-preview.js";
import { createAdoptedPlayer } from "./adopted-player.js";
import { matchSeconds, rulesFor } from "./canvas.js";
import { revealContent } from "./content-motion.js";
import { el, icon } from "./dom.js";
import { FOOTAGE_MODES, loopClosureRefusal } from "./footage-edit.js";
import { t } from "./i18n.js";
import { PromptBox } from "./prompt.js";
import { screenMentions } from "./screens.js";
import { localizeDiagnostic } from "./server-messages.js";
import { unwrapTechniques } from "./technique-syntax.js";
import { lane } from "./sound.js";
import { planSelectedCardRenders } from "./timeline-selection-render.js";
import { REEL_ZOOM_SCALES } from "./viewprefs.js";
import * as S from "./state.js";

/** Use the compiler's delivered pass windows. A held take or supplied clip
 * plays at its saved length, including its trim; a merged pass has one take. */
export function reelLayout(piece) {
  const fps = rulesFor(S.pieceFamily(piece)).fps;
  const windows = S.passWindows(piece);
  let frame = 0;
  const rows = S.passes(piece).flatMap((pass, passIndex) => {
    const head = pass.segments[0], take = S.isKept(head) && S.takeOn(head);
    const media = S.isClip(head) ? head : take;
    const deliver = media && S.clipSeconds(media) * fps;
    const length = media ? (deliver % 1 === 0.5 ? 2 * Math.round(deliver / 2) : Math.round(deliver)) : windows[passIndex].frames;
    const frames = Math.max(1, length || windows[passIndex].frames);
    const cuts = S.cutTimes(pass.segments);
    const trim = take?.trim?.start ?? 0;
    const lead = media ? 0 : windows[passIndex].at - windows[passIndex].sampledAt;
    const cutsAt = cuts.at.map((seconds, index) => index === 0 ? 0 :
      Math.min(frames, Math.max(0, Math.round((seconds - trim) * fps) - lead)));
    return pass.segments.map((card, index) => {
      const offset = cutsAt[index], end = cutsAt[index + 1] ?? frames;
      const row = { card, index: pass.start + index, head: pass.start, shared: pass.segments.length > 1,
        start: (frame + offset) / fps, duration: (end - offset) / fps, offset: offset / fps };
      if (index === pass.segments.length - 1) frame += frames;
      return row;
    });
  });
  return { rows, fps, duration: frame / fps };
}

const button = (key, props = {}, children = []) => el("button", {
  class: "mmc-pill", type: "button", text: t(key), ...props,
}, children);
const label = row => S.cardName(row.card) || t("Segment {n}", { n: row.index + 1 });
const scriptTitle = row => S.cardName(row.card) ? `${row.index + 1} · ${label(row)}` : label(row);
const dragType = "application/x-continuity-reel-card";
const zoomLevels = Object.keys(REEL_ZOOM_SCALES);

export class TimelineReel {
  constructor(view, restore) {
    this.view = view;
    this.cardId = restore?.cardId ?? null;
    this.renderPicks = new Set();
    this.pickingRenders = false;
    this.join = restore?.join ?? null;
    this.offset = restore?.offset ?? 0;
    this.layout = reelLayout(view.timeline);
    this.mode = restore?.mode === "quick" ? "quick" : "card";
    const split = Number.parseFloat(restore?.split);
    this.split = Number.isFinite(split) ? Math.max(20, Math.min(72, split)) : 44;
    this.ready = el("div", { class: "mmc-reel-player" });
    this.inspector = el("div", { class: "mmc-reel-inspector" });
    this.script = el("div", { class: "mmc-reel-script", role: "region", tabindex: 0, "aria-label": t("Shots") });
    this.scriptActions = el("div", { class: "mmc-reel-controls mmc-reel-script-actions" });
    const scriptPanel = el("div", { class: "mmc-reel-script-panel" }, [this.script, this.scriptActions]);
    this.controls = el("div", { class: "mmc-reel-controls mmc-reel-player-tools" });
    this.message = el("div", { class: "mmc-reel-notice", role: "status", hidden: true });
    this.divider = el("div", { class: "mmc-reel-divider", role: "separator", tabindex: 0,
      "aria-orientation": "vertical", "aria-label": t("Resize shot list and preview") });
    this.workspace = el("div", { class: "mmc-reel-workspace", hidden: true }, [
      scriptPanel, this.divider, el("div", { class: "mmc-reel-side" }, [this.controls, this.message, this.ready, this.inspector]),
    ]);
    this.bindDivider();
    this.clock = el("output", { class: "mmc-reel-clock" });
    this.zoom = zoomLevels.includes(restore?.zoom) ? restore.zoom : "fit";
    this.railCollapsed = restore?.railCollapsed === true;
    this.tools = el("div", { class: "mmc-reel-controls mmc-reel-rail-tools" });
    this.playheadHandle = el("span", { class: "mmc-reel-playhead-handle" });
    this.playhead = el("div", { class: "mmc-reel-playhead", "aria-hidden": true }, [this.playheadHandle]);
    this.axis = el("div", { class: "mmc-reel-axis" });
    this.scroll = el("div", { class: "mmc-reel-scroll" }, [this.axis]);
    this.scroll.addEventListener("scroll", () => this.paintHeadReturn(), { passive: true });
    this.rail = el("section", { class: "mmc-reel-rail" }, [this.tools, this.scroll]);
    this.headResize = new ResizeObserver(() => this.paintHeadReturn());
    this.headResize.observe(this.scroll);
    this.thumbWatch = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !this.axis.contains(target)) continue;
        target.src = target.dataset.src;
        this.thumbWatch.unobserve(target);
      }
    }, { root: this.scroll, rootMargin: "72px" }) : null;
  }

  snapshot() {
    return { cardId: this.cardId, offset: this.offset, join: this.join, zoom: this.zoom, mode: this.mode,
      split: this.split, railCollapsed: this.railCollapsed };
  }

  bindDivider() {
    const bounds = () => {
      const available = this.workspace.clientWidth - this.divider.offsetWidth;
      return { available, min: Math.max(20, 235 / available * 100), max: Math.min(72, 100 - 335 / available * 100) };
    };
    const paint = desired => {
      if (!this.divider.offsetWidth) return;
      const { available, min, max } = bounds();
      const percent = Number(Math.max(min, Math.min(max, desired)).toFixed(3));
      this.workspace.style.setProperty("--mmc-list-width", `${available * percent / 100}px`);
      this.divider.setAttribute("aria-valuemin", String(Math.ceil(min)));
      this.divider.setAttribute("aria-valuemax", String(Math.floor(max)));
      this.divider.setAttribute("aria-valuenow", String(Math.round(percent)));
      return percent;
    };
    let drag = null;
    this.divider.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      this.divider.focus({ preventScroll: true });
      drag = { id: event.pointerId, original: this.split, dx: event.clientX - this.divider.getBoundingClientRect().left };
      this.divider.setPointerCapture(event.pointerId);
      this.divider.classList.add("dragging");
    });
    this.divider.addEventListener("pointermove", event => {
      if (!drag || event.pointerId !== drag.id) return;
      const distance = event.clientX - drag.dx - this.workspace.getBoundingClientRect().left;
      this.split = paint(distance / bounds().available * 100) ?? this.split;
    });
    const finish = (event, save) => {
      if (!drag || event && event.pointerId !== drag.id) return false;
      const { id, original } = drag;
      drag = null;
      if (this.divider.hasPointerCapture(id)) this.divider.releasePointerCapture(id);
      this.divider.classList.remove("dragging");
      if (save) this.view.saveLayoutPrefs();
      else { this.split = original; paint(original); }
      return true;
    };
    this.cancelSplit = () => finish(null, false);
    this.divider.addEventListener("pointerup", event => finish(event, true));
    this.divider.addEventListener("pointercancel", event => finish(event, false));
    this.divider.addEventListener("lostpointercapture", event => finish(event, false));
    this.divider.addEventListener("keydown", event => {
      const { min, max } = bounds();
      const displayed = Number(this.divider.getAttribute("aria-valuenow"));
      const target = { ArrowLeft: displayed - 3, ArrowRight: displayed + 3, Home: min, End: max }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      this.split = paint(target) ?? this.split;
      this.view.saveLayoutPrefs();
    });
    this.splitResize = new ResizeObserver(() => paint(this.split));
    this.splitResize.observe(this.workspace);
  }

  centerCard(index) {
    const host = this.view.stripHost;
    const card = host.querySelector(`[data-mmc-segment-index="${index}"]`);
    if (!card || host.hidden) return;
    this.view.cardScrollFollow?.();
    enableCardCenter(host, card);
    const left = cardCenterScroll(host, card.getBoundingClientRect());
    // Retarget once per card crossing. Repeated seeks within a card must not restart its pan.
    if (this.centerGoal != null && Math.abs(this.centerGoal - left) < 1 && (this.centerFrame || Math.abs(host.scrollLeft - left) < 1)) return;
    this.stopCentering();
    this.centerGoal = left;
    const from = host.scrollLeft, at = performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { host.scrollLeft = left; return; }
    const step = now => {
      const progress = Math.max(0, Math.min(1, (now - at) / 210));
      host.scrollLeft = from + (left - from) * progress ** 2 * (3 - 2 * progress);
      this.centerFrame = progress < 1 ? requestAnimationFrame(step) : 0;
    };
    this.centerFrame = requestAnimationFrame(step);
  }

  stopCentering() {
    if (this.centerFrame) cancelAnimationFrame(this.centerFrame);
    this.centerFrame = 0;
    this.centerGoal = null;
  }

  row() {
    return this.layout.rows.find(row => row.card.card_id === this.cardId);
  }

  notice(text) {
    this.message.textContent = text;
    this.message.hidden = !text;
  }

  scrollToSelected() {
    const viewport = this.script;
    if (!viewport.clientHeight) return;
    const row = viewport.querySelector('[aria-current="true"]');
    if (!row) return;
    // Scrolling an ancestor here moves the ruler out from under a pointer.
    const start = viewport.getBoundingClientRect().top + viewport.clientTop;
    const end = start + viewport.clientHeight;
    const rect = row.getBoundingClientRect();
    if (rect.top < start) viewport.scrollTop += rect.top - start - 4;
    else if (rect.bottom > end) viewport.scrollTop += rect.bottom - end + 4;
  }

  current(row) {
    return this.view.timeline.segments.findIndex(card => card.card_id === row.card.card_id);
  }

  action(row, methods) {
    const index = this.current(row);
    if (index >= 0 && this.view.overlay.isConnected && !this.view.storyboardClosed) methods(index);
  }

  select(index, { offset = 0, join = null, jump = false, seek = true, center = false } = {}) {
    const row = this.layout.rows[index];
    if (!row) return;
    const changed = this.cardId !== row.card.card_id || join !== this.join;
    this.cardId = row.card.card_id;
    this.offset = Math.max(0, Math.min(offset, row.duration));
    this.join = join;
    if (seek && this.mode === "live") {
      this.mode = "card";
      this.releasePlayer();
    }
    if (changed && this.view.layoutMode === "reel") this.paintSelection();
    if (seek && !this.workspace.hidden) this.paintPlayer(true);
    if (seek && this.workspace.hidden) this.view.seekCardFromReel(row, this.offset);
    this.paintPosition();
    if ((center || jump) && this.view.layoutMode === "cards") this.centerCard(index);
  }

  // A pass can contain several shot cards, all sharing the one delivered file.
  track(head, time) {
    const rows = this.layout.rows.filter(row => row.head === head && row.duration > 0);
    const row = rows.findLast(row => row.offset <= time) ?? rows[0];
    if (!row) return;
    const changed = this.cardId !== row.card.card_id;
    this.cardId = row.card.card_id;
    this.offset = Math.min(row.duration, Math.max(0, time - row.offset));
    if (changed) {
      this.join = null;
      if (!this.workspace.hidden) this.paintSelection();
    }
    this.paintPosition();
  }

  paintPosition() {
    const row = this.row();
    const seconds = (row?.start ?? 0) + this.offset;
    this.playhead.style.left = this.percent(seconds);
    this.clock.value = `${S.shotTime(seconds)} / ${S.shotTime(this.layout.duration)}`;
    this.ruler?.setAttribute("aria-valuenow", seconds.toFixed(3));
    this.ruler?.setAttribute("aria-valuetext", this.clock.value);
    this.paintHeadReturn();
    if (this.paintedSelection === this.cardId) return;
    this.paintedSelection = this.cardId;
    this.paintRenderPicks();
    this.view.paintReelCardSelection(this.cardId);
    for (const item of this.script.querySelectorAll("[data-reel-card]")) {
      item.setAttribute("aria-current", String(item.dataset.reelCard === this.cardId));
    }
    if (this.followedCardId !== this.cardId) {
      this.followedCardId = this.cardId;
      this.scrollToSelected();
    }
  }

  percent(seconds) {
    return `${this.layout.duration ? seconds / this.layout.duration * 100 : 0}%`;
  }

  headBounds() {
    const view = this.scroll.getBoundingClientRect();
    const line = this.playhead.getBoundingClientRect();
    const center = line.left + line.width / 2;
    const visible = view.width > 0 && center >= view.left + 9 && center <= view.right - 9;
    return { view, center, visible };
  }

  paintHeadReturn() {
    if (!this.locatePlayhead) return;
    const hidden = this.railCollapsed || !this.layout.duration || this.headBounds().visible;
    if (this.locatePlayhead.hidden !== hidden) this.locatePlayhead.hidden = hidden;
  }

  revealHead() {
    const { view, center, visible } = this.headBounds();
    if (!this.railCollapsed && view.width > 0 && !visible) {
      this.scroll.scrollLeft += center - (view.left + view.width / 2);
    }
    this.paintHeadReturn();
  }

  show(workspace) {
    this.cancelScrub?.(false);
    this.stopCentering();
    this.workspace.hidden = !workspace;
    if (!workspace) {
      this.releasePlayer();
      this.clearPrompt();
      this.inspector.replaceChildren();
      this.unbindCancel?.(); this.unbindCancel = null;
    }
    this.render();
    this.revealHead();
  }

  render() {
    this.layout = reelLayout(this.view.timeline);
    const eligible = new Set(S.passes(this.view.timeline).filter(S.passShot).map(({ segments }) => segments[0].card_id));
    for (const id of this.renderPicks) {
      if (!eligible.has(id)) this.renderPicks.delete(id);
    }
    if (!this.row()) {
      this.cardId = this.layout.rows[0]?.card.card_id ?? null;
      this.offset = 0;
      this.join = null;
    } else this.offset = Math.min(this.offset, this.row().duration);
    this.paintedSelection = undefined;
    this.paintRail();
    if (!this.workspace.hidden) {
      this.paintScript();
      this.paintSelection();
      this.paintPlayer();
    }
    this.paintPosition();
  }

  paintScript() {
    const loopRefusal = loopClosureRefusal(this.view.timeline, this.view.gone);
    this.script.setAttribute("aria-label", t("Shots"));
    this.divider.setAttribute("aria-label", t("Resize shot list and preview"));
    // Retain row nodes while input has focus. Reorder only when ownership/order
    // changes, rather than retargeting a browser drag or the current caret.
    const ids = this.layout.rows.map(row => row.card.card_id);
    const existing = [...this.script.querySelectorAll("[data-reel-card]")];
    if (this.scriptActions.firstElementChild && ids.length === existing.length && ids.every((id, i) => id === existing[i].dataset.reelCard)) {
      this.layout.rows.forEach((row, index) => {
        const title = existing[index].querySelector("strong");
        title.textContent = scriptTitle(row);
        existing[index].querySelector("small").textContent = this.scriptSummary(row);
      });
      const refusal = S.addSegmentRefusal(this.view.timeline);
      for (const node of this.scriptActions.children) {
        const loop = node.classList.contains("mmc-reel-add-loop");
        node.disabled = Boolean(loop ? loopRefusal : refusal);
        node.title = loop ? loopRefusal ?? t(FOOTAGE_MODES.loop.hint) : refusal ?? "";
      }
      return;
    }
    const refusal = S.addSegmentRefusal(this.view.timeline);
    this.script.replaceChildren(
      ...this.layout.rows.map((row) => {
        const node = el("button", { class: "mmc-reel-script-row", type: "button",
          "data-reel-card": row.card.card_id, draggable: "true",
          onclick: event => this.pickOrPreview(event, row, false),
        }, [el("strong", { text: scriptTitle(row) }),
          el("small", { text: this.scriptSummary(row) })]);
        this.dragTarget(node, row);
        return node;
      }));
    this.scriptActions.replaceChildren(
        button("Add shot", { disabled: Boolean(refusal), title: refusal, onclick: () => this.view.add() }),
        button("Loop card", { class: "mmc-pill mmc-reel-add-loop",
          disabled: Boolean(loopRefusal), title: loopRefusal ?? t(FOOTAGE_MODES.loop.hint),
          onclick: event => this.view.openLoopClosure(event.currentTarget) }),
        button("Clip", { disabled: Boolean(refusal), title: refusal, onclick: () => this.view.addClip() }),
    );
  }

  scriptSummary(row) {
    const time = t("{s} s", { s: row.duration.toFixed(2) });
    if (S.isClip(row.card)) return [time, String(row.card.filename ?? "").split(/[\\/]/).pop()].filter(Boolean).join(" · ");
    const seed = S.effectiveSegmentSeed(row.card, this.view.pieceSeed());
    const count = S.activeReferenceAssets(row.card, { seed, card: row.index + 1 }).length;
    const refs = count ? t(count === 1 ? "{count} ref" : "{count} refs", { count }) : null;
    return [time, refs, unwrapTechniques(row.card.prompt ?? "").trim()].filter(Boolean).join(" · ");
  }

  pickOrPreview(event, row, jump) {
    if (this.view.layoutMode !== "reel" || !this.view.renderSelectionFromReel
        || !(this.pickingRenders || event.ctrlKey || event.metaKey || event.shiftKey)) {
      this.action(row, index => this.select(index, { jump }));
      return;
    }
    if (this.rendering) return;
    const live = this.layout.rows.find(item => item.card.card_id === row.card.card_id);
    const head = live && this.view.timeline.segments[live.head];
    if (!head || S.isHeld(head) || S.isClip(head)) {
      this.notice(t("Select unlocked generation cards to render."));
      return;
    }
    this.pickingRenders = true;
    if (!this.renderPicks.delete(head.card_id)) this.renderPicks.add(head.card_id);
    this.notice("");
    this.paintSelection();
  }

  paintRenderPicks() {
    const picking = this.view.layoutMode === "reel" && this.pickingRenders;
    const headOf = new Map(this.layout.rows.map(row =>
      [row.card.card_id, this.view.timeline.segments[row.head]]));
    for (const container of [this.script, this.axis]) {
      for (const item of container.querySelectorAll("[data-reel-card]")) {
        const head = headOf.get(item.dataset.reelCard);
        const selected = picking && this.renderPicks.has(head?.card_id);
        item.classList.toggle("mmc-render-selected", selected);
        item.draggable = !picking;
        if (picking || container === this.axis) {
          item.setAttribute("aria-pressed", String(picking ? selected : item.dataset.reelCard === this.cardId));
        } else item.removeAttribute("aria-pressed");
      }
    }
  }

  async queuePickedRenders() {
    const piece = this.view.timeline;
    const before = S.serializeTimelineForGeneration(piece);
    const checkTimeline = () => {
      if (!this.view.overlay.isConnected) throw new DOMException("Cancelled", "AbortError");
      if (this.view.timeline !== piece || S.serializeTimelineForGeneration(piece) !== before) {
        throw new Error(t("The timeline changed. Review the card selection and try again."));
      }
      return true;
    };
    const missing = new Set();
    const verified = new Set();
    let jobs = planSelectedCardRenders(piece, this.renderPicks, missing);
    if (!jobs.length) throw new Error(t("No selected cards can be rendered."));
    // Refresh the required files only. If a take disappeared after the Reel
    // opened, the next plan can add its unlocked card and inspect that card's sources.
    while (true) {
      const files = new Set(jobs.flatMap(data => {
        const clips = new Set(data.selected_render_clips);
        return data.segments.flatMap(card => clips.has(card.card_id) ? [card.filename]
          : S.isKept(card) ? [card.take.filename] : []);
      }));
      const newFiles = [...files].filter(filename => !verified.has(filename));
      if (!newFiles.length) break;
      const gone = await Promise.all(newFiles.map(async filename => {
        verified.add(filename);
        return (await probe(filename, { force: true })).missing ? filename : null;
      }));
      checkTimeline();
      if (!gone.some(Boolean)) break;
      for (const filename of gone) {
        if (filename) missing.add(filename);
      }
      jobs = planSelectedCardRenders(piece, this.renderPicks, missing);
    }
    let accepted = 0;
    try {
      for (const data of jobs) {
        checkTimeline();
        await this.view.renderSelectionFromReel(data, this.view, checkTimeline);
        accepted++;
        for (const { segments: [head] } of S.passes(data).filter(S.passShot)) {
          this.renderPicks.delete(head.card_id);
        }
      }
    } catch (error) {
      if (!accepted || error?.name === "AbortError") throw error;
      throw new Error(t(accepted === 1 ? "One render job queued. {reason}" : "{count} render jobs queued. {reason}", {
        count: accepted, reason: localizeDiagnostic(error),
      }), { cause: error });
    }
    this.pickingRenders = false;
    this.notice(t("Selected card renders queued."));
  }

  paintSelection() {
    const row = this.row();
    const active = this.view.stageForReel?.();
    const modeButton = (key, mode, attrs = {}) => button(key, {
      "data-preview-mode": mode, "aria-pressed": this.mode === mode, onclick: () => {
        if (this.mode === mode) return;
        this.mode = mode; this.releasePlayer(); this.paintSelection(); this.paintPlayer(true);
        revealContent(this.ready);
      }, ...attrs,
    });
    this.paintPlayerControls(active, modeButton);
    this.paintRenderPicks();
    const locked = row && (S.isHeld(row.card) || S.isHeld(this.view.timeline.segments[row.head]));
    const actions = row ? this.view.reelActions(row.index) : {};
    if (!row || this.join || S.isClip(row.card) || locked) {
      this.clearPrompt();
    } else {
      this.paintPrompt(row);
    }
    const editor = this.prompt?.frame;
    const guide = this.join === "video" && row && S.alignedGuideSeam(this.view.timeline, row.index);
    const value = guide ? `${label(row)} · ${guideSeamLabel(guide)}` : this.join && row ? t("Join {from} → {to}", {
      from: (this.join === "audio" ? S.continuesAudio(row.card) : S.continues(row.card))
        ? S.continueSource(row.card, row.index) : row.index,
      to: row.index + 1,
    }) : row ? label(row) : t("Timeline");
    // Appending an already mounted prompt blurs it, especially during IME.
    const head = el("div", { class: "mmc-reel-inspector-head" }, [el("strong", { text: value }), actions.files, actions.lock]);
    const controls = actions.controls ?? el("div", { class: "mmc-reel-actions", hidden: true });
    if (editor?.parentElement === this.inspector) {
      this.inspector.firstElementChild.replaceWith(head);
      this.inspector.lastElementChild.replaceWith(controls);
    } else this.inspector.replaceChildren(head, ...(editor ? [editor] : []), controls);
  }

  paintPlayerControls(active, modeButton) {
    const piece = this.view.timeline;
    const passes = S.passes(piece);
    const shoots = passes.filter(S.passShot).length;
    const kept = passes.filter(pass => S.isKept(pass.segments[0]) || S.isClip(pass.segments[0])).length;
    const problem = S.stripProblem(piece);
    this.unbindCancel?.();
    const cancel = active?.cancelTarget?.() ? button("Cancel") : null;
    this.unbindCancel = cancel ? active.bindCancelButton(cancel) : null;
    const focusMode = this.controls.contains(document.activeElement) && document.activeElement.dataset.previewMode;
    const picking = this.pickingRenders && this.view.renderSelectionFromReel;
    const picked = this.renderPicks.size;
    const showRender = picking || (this.view.renderFromReel && shoots);
    const guides = showRender ? alignedGuideRenderCards(piece, picking ? this.renderPicks : null) : [];
    this.controls.replaceChildren(
      el("div", { class: "mmc-reel-preview-modes", role: "group", "aria-label": t("Preview mode") }, [
        modeButton("Selected card", "card"), modeButton("Full timeline", "quick"),
        active ? modeButton("Live preview", "live") : null,
      ]),
      el("div", { class: "mmc-reel-preview-run" }, [
        el("span", { class: "mmc-reel-run-summary", text: t("{shoot} to render · {kept} ready", { shoot: shoots, kept }) }),
        this.view.renderSelectionFromReel && (shoots || picking) ? button("Select cards to render", {
          "data-preview-mode": "render-pick", "aria-pressed": Boolean(picking),
          class: "mmc-pill mmc-reel-render-pick", disabled: Boolean(cancel || this.rendering),
          onclick: () => {
            this.pickingRenders = !this.pickingRenders;
            if (!this.pickingRenders) this.renderPicks.clear();
            this.notice("");
            this.paintSelection();
          },
        }) : null,
        cancel,
        guides.length ? el("div", { class: "mmc-aligned-guide-run" },
          alignedGuideRunButtons(guides, card => this.view.commitGuideChange(card))) : null,
        showRender ? button(picking ? "Render {count} selected cards" : "Render remaining cards", {
        text: picking ? t("Render {count} selected cards", { count: picked }) : t("Render remaining cards"),
        class: "mmc-pill mmc-reel-render",
        disabled: Boolean((picking ? !picked : problem) || cancel || this.rendering), title: picking ? "" : problem ?? "",
        onclick: async event => {
          if (this.rendering) return;
          this.rendering = true;
          this.followLive = true;
          event.currentTarget.disabled = true;
          this.notice("");
          try {
            if (picking) await this.queuePickedRenders();
            else await this.view.renderFromReel();
          }
          catch (error) {
            if (error?.name !== "AbortError" && !this.workspace.hidden && this.view.overlay.isConnected) {
              this.notice(localizeDiagnostic(error));
            }
          } finally {
            this.rendering = false;
            this.followLive = false;
            if (!this.workspace.hidden && this.view.overlay.isConnected) this.paintSelection();
          }
        },
        }) : null,
      ]),
    );
    if (focusMode) this.controls.querySelector(`[data-preview-mode="${focusMode}"]`)?.focus({ preventScroll: true });
    this.stageKey = `${active?.state ?? ""}:${active?.cancelTarget?.() ?? ""}`;
  }

  paintPrompt(row) {
    const card = row.card;
    if (this.promptCard !== card) {
      this.clearPrompt();
      this.promptCard = card;
      this.prompt = new PromptBox({
        citationOnly: true, editableChips: true, personalPrompts: true,
        techniqueOwner: () => card, techniqueLayer: "original", techniqueField: "prompt",
        getState: () => card, getPool: () => this.view.timeline.assets ?? [],
        personalPromptPiece: () => this.view.timeline,
        getCast: () => this.view.timeline.subjects ?? [], getScreens: () => screenMentions(card),
        onInput: text => {
          const index = this.current(row);
          if (this.view.timeline.segments[index] !== card || S.isHeld(card)
              || S.isHeld(S.passOf(this.view.timeline, index)?.segments[0]) || text === card.prompt) return;
          card.prompt = text;
          this.view.onPromptCommit?.();
          this.view.renderReferenceWarnings();
          const summary = this.script.querySelector("[aria-current=true] small");
          if (summary) summary.textContent = this.scriptSummary(row);
        },
      });
      this.prompt.root.setAttribute("aria-label", t("Prompt"));
      this.prompt.frame.classList.add("mmc-reel-prompt");
      this.prompt.setValue(card.prompt ?? "");
    } else if (!this.prompt.frame.contains(document.activeElement)
        && this.prompt.getValue() !== (card.prompt ?? "")) this.prompt.setValue(card.prompt ?? "");
  }

  clearPrompt() {
    this.prompt?.dispose();
    this.prompt = null;
    this.promptCard = null;
  }

  paintRail() {
    this.cancelScrub?.(false);
    this.thumbWatch?.disconnect();
    this.paintedSelection = undefined;
    const level = zoomLevels.indexOf(this.zoom);
    const control = (name, glyph, id, target, props = {}) => {
      const label = t(name);
      return button(name, {
        text: null, class: "mmc-reel-icon-action", "data-reel-zoom": id, title: label, "aria-label": label,
        onclick: () => this.setZoom(target), ...props,
      }, [icon(glyph, 15)]);
    };
    const fold = button("Collapse", { class: "mmc-reel-icon-action mmc-reel-fold", text: null }, [icon("chevron", 15)]);
    this.locatePlayhead = button("Show playhead", {
      class: "mmc-pill mmc-reel-locate", hidden: true,
      onclick: () => { this.revealHead(); this.ruler?.focus({ preventScroll: true }); },
    });
    const zoom = el("div", { class: "mmc-reel-zoom-controls", role: "group", "aria-label": t("Time ruler") }, [
      control("Fit timeline", "res", "fit", "fit", { "aria-pressed": level === 0 }),
      control("Zoom out", "zoomOut", "out", zoomLevels[level - 1], { disabled: level === 0 }),
      control("Zoom in", "zoomIn", "in", zoomLevels[level + 1], { disabled: level === zoomLevels.length - 1 }),
      this.locatePlayhead,
    ]);
    const paintFold = () => {
      const name = t(this.railCollapsed ? "Expand {name}" : "Collapse {name}", { name: t("Time ruler") });
      fold.title = name;
      fold.setAttribute("aria-label", name);
      fold.setAttribute("aria-expanded", String(!this.railCollapsed));
      this.scroll.hidden = zoom.hidden = this.railCollapsed;
    };
    fold.onclick = () => {
      this.cancelScrub?.(false);
      this.cancelTimeDrag?.();
      const motion = this.rail.animate && !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const before = motion ? getComputedStyle(this.rail).blockSize : null;
      this.railFoldMotion?.cancel();
      const left = this.railCollapsed ? this.foldedScroll : this.scroll.scrollLeft;
      this.railCollapsed = !this.railCollapsed;
      paintFold();
      if (this.railCollapsed) this.foldedScroll = left;
      else {
        if (left != null) this.scroll.scrollLeft = left;
        this.revealHead();
      }
      this.paintHeadReturn();
      this.view.saveLayoutPrefs();
      if (motion) {
        const after = getComputedStyle(this.rail).blockSize;
        if (before !== after) {
          const animation = this.railFoldMotion = this.rail.animate([
            { blockSize: before, overflow: "clip" }, { blockSize: after, overflow: "clip" },
          ], { id: "continuity-time-ruler-fold", duration: 180, easing: "cubic-bezier(.25,0,.2,1)" });
          const done = () => { if (this.railFoldMotion === animation) this.railFoldMotion = null; };
          animation.finished.then(done, done);
        }
        if (!this.railCollapsed) revealContent(this.scroll);
      }
    };
    this.tools.replaceChildren(fold, this.clock, zoom);
    paintFold();
    const { rows, duration, fps } = this.layout;
    this.playheadHandle.hidden = duration <= 0;
    this.axis.style.setProperty("--mmc-reel-length", `${Math.max(rows.length * 24, duration * 30, 1)}px`);
    this.axis.style.setProperty("--mmc-reel-scale", REEL_ZOOM_SCALES[this.zoom]);
    const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(value => duration / value <= 12) ?? 1200;
    const ruler = this.ruler = el("button", { type: "button", class: "mmc-reel-ruler", role: "slider",
      "aria-label": t("Preview position"), "aria-valuemin": "0", "aria-valuemax": duration.toFixed(3),
      "aria-orientation": "horizontal", disabled: duration <= 0,
    }, Array.from({ length: Math.ceil(duration / step) }, (_, i) => el("span", {
      text: S.shotTime(i * step).slice(0, step < 1 ? 7 : 5), style: { left: this.percent(i * step) },
    })));
    this.bindRuler(ruler);
    const film = el("div", { class: "mmc-reel-film" }, rows.map(row => this.filmCard(row)));
    const audio = el("div", { class: "mmc-reel-audio", "aria-label": t("Sound") }, [
      ...(this.view.timeline.sound ? lane(this.view.timeline).map(clip => el("span", {
        class: "mmc-reel-audio-clip", style: { left: this.percent(clip.at / fps), width: this.percent(clip.frames / fps) },
        title: clip.filename ?? "",
      })) : []),
      ...rows.filter(row => row.index > 0 && row.index === row.head).map(row => this.joinMark(row, "audio")),
    ]);
    this.axis.replaceChildren(ruler, film, audio, this.playhead);
  }

  seekTime(seconds) {
    const at = Math.max(0, Math.min(seconds, this.layout.duration));
    const row = this.layout.rows.findLast(item => item.duration > 0 && item.start <= at);
    if (row) this.select(row.index, { offset: at - row.start, center: true });
  }

  bindRuler(ruler) {
    let pointer = null;
    let previous = null;
    const seekAtPointer = event => {
      const box = this.axis.getBoundingClientRect();
      if (box.width > 0) this.seekTime((event.clientX - box.left) / box.width * this.layout.duration);
    };
    const finish = restore => {
      if (pointer == null) return false;
      const id = pointer;
      pointer = null;
      this.cancelScrub = null;
      ruler.classList.remove("scrubbing");
      if (ruler.hasPointerCapture(id)) ruler.releasePointerCapture(id);
      if (restore) {
        const row = this.layout.rows.find(item => item.card.card_id === previous.cardId);
        if (row) this.select(row.index, { offset: previous.offset, join: previous.join, center: true });
      }
      return true;
    };
    const start = event => {
      if (ruler.disabled || event.button !== 0 || pointer != null || event.isPrimary === false) return;
      event.preventDefault();
      event.stopPropagation();
      ruler.focus({ preventScroll: true });
      previous = this.snapshot();
      pointer = event.pointerId;
      ruler.setPointerCapture(pointer);
      ruler.classList.add("scrubbing");
      this.cancelScrub = (restore = true) => finish(restore);
      this.player?.pause();
      seekAtPointer(event);
    };
    ruler.addEventListener("pointerdown", start);
    this.playheadHandle.onpointerdown = start;
    ruler.addEventListener("pointermove", event => {
      if (event.pointerId === pointer) seekAtPointer(event);
    });
    ruler.addEventListener("pointerup", event => {
      if (event.pointerId !== pointer) return;
      seekAtPointer(event);
      finish(false);
    });
    ruler.addEventListener("pointercancel", event => {
      if (event.pointerId === pointer) finish(true);
    });
    ruler.addEventListener("lostpointercapture", event => {
      if (event.pointerId === pointer) finish(false);
    });
    ruler.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const offset = (event.shiftKey ? 1 : 1 / this.layout.fps) * (["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 1);
      const seconds = (this.row()?.start ?? 0) + this.offset + offset;
      this.player?.pause();
      this.seekTime(event.key === "Home" ? 0 : event.key === "End" ? this.layout.duration : seconds);
      this.revealHead();
    });
  }

  filmCard(row) {
    const head = this.view.timeline.segments[row.head];
    const media = cardPreviewSource({ timeline: this.view.timeline, segment: row.card, index: row.index, gone: this.view.gone });
    const thumbnail = media && stillUrl({ kind: "video", path: media.filename });
    const node = el("div", { class: `mmc-reel-shot${media ? "" : " unshot"}${row.shared ? " shared" : ""}${row.duration ? "" : " collapsed"}`,
      style: { left: this.percent(row.start), width: this.percent(row.duration) } });
    const pick = el("button", { class: "mmc-reel-shot-select", type: "button", draggable: "true",
      "data-reel-card": row.card.card_id, title: label(row),
      onclick: event => this.pickOrPreview(event, row, true),
    }, [thumbnail ? el("img", { alt: "", "data-src": thumbnail }) : null,
      el("span", { text: `${row.index + 1} · ${row.duration.toFixed(1)} s` }),
      S.isKept(head) ? icon("lock", 12) : null]);
    node.append(pick);
    if (!row.shared && row.duration && this.view.layoutMode === "reel") this.mountTimeHandles(node, row);
    const guide = S.alignedGuideSeam(this.view.timeline, row.index);
    if ((row.index > 0 || guide) && row.head === row.index) {
      node.append(this.joinMark(row, "video"));
      const overlap = !guide && S.continues(row.card) ? S.feather(row.card, this.view.timeline) / this.layout.fps : 0;
      if (overlap > 1 / this.layout.fps) {
        const visible = Math.min(overlap, row.start);
        node.append(el("span", { class: "mmc-reel-blend", text: `${overlap.toFixed(2)} s`,
          style: { right: "100%", width: `${row.duration ? visible / row.duration * 100 : 0}%` } }));
      }
    }
    const image = pick.querySelector("img");
    if (image && this.thumbWatch) this.thumbWatch.observe(image);
    this.dragTarget(pick, row);
    return node;
  }

  mountTimeHandles(node, row) {
    const { card, index } = row;
    const piece = this.view.timeline;
    const rules = rulesFor(S.pieceFamily(piece));
    const fps = this.layout.fps;
    const holder = S.isClip(card) ? card : S.isKept(card) ? S.takeOn(card) : null;
    if (holder ? holder.duration_s > 0 : !S.isHeld(card) && !card.auto_duration && !card.seam_pin) {
      const length = holder ? S.clipSeconds(holder) : card.duration_s;
      const start = holder?.trim?.start ?? 0;
      const adjust = delta => holder
        ? Math.min(holder.duration_s - start, Math.max(1 / fps, Math.round((length + delta) * fps) / fps))
        : matchSeconds(length + delta, rules);
      node.append(this.timeHandle(holder ? "Trim end" : "Resize segment", "tail", row, adjust, value => {
        if (Math.abs(value - length) < .005) return;
        const revised = holder ? { ...card, ...(holder === card
          ? { trim: { start, end: start + value } }
          : { take: { ...holder, trim: { start, end: start + value } } }) } : { ...card, duration_s: value };
        const draft = { ...piece, segments: piece.segments.map(item => item === card ? revised : item) };
        const issue = S.stripProblem(draft);
        if (issue && issue !== S.stripProblem(piece)) { this.notice(issue); return; }
        if (holder) {
          if (start === 0 && value >= holder.duration_s) delete holder.trim;
          else holder.trim = { start, end: start + value };
        } else card.duration_s = value;
        this.select(index, { seek: false, offset: this.cardId === card.card_id ? this.offset : 0 });
        this.view.commit();
      }, holder ? 1 / fps : 1));
    }
    if (index === 0 || !S.continues(card) || card.seam_pin || S.isHeld(card) || S.alignedGuideSeam(piece, index)) return;
    const width = S.feather(card, piece);
    const max = S.isClip(card) ? S.maxClipFeather(piece, index) : S.maxFeather(card, piece);
    if (max <= 1) return;
    const adjust = delta => Math.min(max, S.nearestFeather(width - delta * fps, piece)) / fps;
    node.append(this.timeHandle("Adjust blend", "blend", row, adjust, seconds => {
      const frames = Math.round(seconds * fps);
      if (frames === width) return;
      if (frames > 1) card.feather = frames;
      else { delete card.feather; delete card.feather_pin; }
      this.select(index, { seek: false, join: "video" });
      this.view.commit();
    }, .5));
  }

  timeHandle(key, kind, row, adjust, commit, step) {
    const title = t(key);
    const handle = el("button", { type: "button", class: `mmc-reel-handle ${kind}`,
      title, "aria-label": title, "data-reel-handle": kind, "data-card": row.card.card_id,
    });
    const saveValue = value => {
      this.action(row, () => commit(value));
      [...this.axis.querySelectorAll(`[data-reel-handle="${kind}"]`)]
        .find(item => item.dataset.card === row.card.card_id)?.focus({ preventScroll: true });
    };
    let drag = null;
    const finish = (event, save) => {
      if (event.pointerId !== drag?.pointer) return;
      const current = drag;
      drag = null;
      this.cancelTimeDrag = null;
      handle.classList.remove("dragging");
      handle.removeAttribute("data-value");
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      if (save && Math.abs(event.clientX - current.x) >= 3) {
        saveValue(adjust((event.clientX - current.x) / current.scale));
      }
    };
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      const scale = this.axis.getBoundingClientRect().width / this.layout.duration;
      if (!(scale > 0)) return;
      handle.focus({ preventScroll: true });
      drag = { pointer: event.pointerId, x: event.clientX, scale };
      this.cancelTimeDrag = () => { finish({ pointerId: event.pointerId }, false); return true; };
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("dragging");
      event.stopPropagation();
    });
    handle.addEventListener("pointermove", event => {
      if (event.pointerId !== drag?.pointer) return;
      handle.dataset.value = `${adjust((event.clientX - drag.x) / drag.scale).toFixed(2)} s`;
    });
    handle.addEventListener("pointerup", event => finish(event, true));
    handle.addEventListener("pointercancel", event => finish(event, false));
    handle.addEventListener("lostpointercapture", event => finish(event, false));
    handle.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      saveValue(adjust((event.key === "ArrowRight" ? 1 : -1) * step * (event.shiftKey ? 4 : 1)));
    });
    return handle;
  }

  joinMark(row, scope) {
    const guide = scope === "video" && S.alignedGuideSeam(this.view.timeline, row.index);
    const continuing = scope === "audio" ? S.continuesAudio(row.card) : guide ? guide.effectiveFrames > 0 : S.continues(row.card);
    const key = guide ? guideSeamLabel(guide) : t(scope === "audio" ? "Sound" : "Seam settings");
    return el("button", { type: "button", class: `mmc-reel-join ${scope}${continuing ? " linked" : ""}`,
      ...(scope === "audio" ? { style: { left: this.percent(row.start) } } : {}),
      "data-reel-join-index": row.index, "data-reel-join-scope": scope,
      title: `${key} · ${label(row)}`, "aria-label": `${key} · ${label(row)}`,
      onclick: event => this.action(row, index => {
        this.select(index, { join: scope });
        this.view.openReelJoin(index, scope, event.currentTarget);
      }),
    }, [icon(scope === "audio" ? "audio" : continuing ? "link" : "scissors", 12)]);
  }

  dragTarget(node, row) {
    node.addEventListener("dragstart", event => {
      this.dragged = row.card.card_id;
      event.dataTransfer.setData(dragType, this.dragged);
      event.dataTransfer.effectAllowed = "move";
    });
    node.addEventListener("dragend", () => { this.dragged = null; });
    node.addEventListener("dragover", event => {
      if (!this.dragged && !Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      node.classList.add("drop-target");
      node.dataset.drop = t(this.dragged ? "Move here" : "Add clip here");
    });
    node.addEventListener("dragleave", () => node.classList.remove("drop-target"));
    node.addEventListener("drop", event => {
      node.classList.remove("drop-target");
      const id = event.dataTransfer.getData(dragType);
      if (id && id === this.dragged) {
        event.preventDefault();
        const from = this.layout.rows.findIndex(item => item.card.card_id === id);
        this.dragged = null;
        if (from >= 0) this.action(row, index => this.view.reorderReel(from, index));
      } else if (event.dataTransfer.files.length) {
        event.preventDefault();
        this.action(row, () => void this.view.dropReelClip(event.dataTransfer.files, row.card.card_id));
      }
    });
  }

  setZoom(zoom) {
    if (zoom === this.zoom || !zoomLevels.includes(zoom)) return;
    const focus = this.tools.contains(document.activeElement) && document.activeElement.dataset.reelZoom;
    const { view, center: playhead, visible } = this.headBounds();
    const old = this.axis.getBoundingClientRect();
    const anchor = visible ? playhead : view.left + view.width / 2;
    const ratio = Math.max(0, Math.min(1, (anchor - old.left) / Math.max(1, old.width)));
    this.zoom = zoom;
    this.view.saveLayoutPrefs();
    this.paintRail();
    this.paintPosition();
    const next = this.axis.getBoundingClientRect();
    this.scroll.scrollLeft += next.left + ratio * next.width - anchor;
    this.paintHeadReturn();
    if (focus) {
      const button = this.tools.querySelector(`[data-reel-zoom="${focus}"]`);
      (button?.disabled ? this.tools.querySelector('[data-reel-zoom="fit"]') : button)?.focus({ preventScroll: true });
    }
  }

  paintPlayer(seek = false) {
    if (this.workspace.hidden) return;
    const row = this.row();
    if (this.mode === "live") {
      const stage = this.view.stageForReel?.();
      if (stage) {
        const frame = stage.frame;
        const progress = stage.progress;
        const status = stage.state === "failed" ? stage.failure?.items?.map(item => localizeDiagnostic(item.what)).join(" · ") || t("Render failed")
          : progress?.max > 0 && Number.isFinite(progress.value) ? `${Math.round(progress.value / progress.max * 100)}%` : t("Live preview");
        if (this.liveFrame === frame && this.liveStatus === status && this.ready.childElementCount) return;
        this.liveFrame = frame; this.liveStatus = status;
        const existing = this.ready.querySelector(".mmc-reel-live-status");
        if (existing && this.ready.firstChild?.getAttribute?.("src") === frame) {
          existing.textContent = status;
          return;
        }
        this.releaseLiveMedia();
        this.ready.replaceChildren(frame ? el(stage.frameIsClip ? "video" : "img", {
          src: frame, ...(stage.frameIsClip ? { autoplay: true, muted: true, loop: true } : { alt: "" }),
        }) : null, el("div", { class: "mmc-reel-empty mmc-reel-live-status", text: status }));
        return;
      }
      this.mode = "card";
      this.paintSelection();
    }
    if (this.mode === "quick") {
      if (seek && this.previewKey) {
        if (row) this.player?.seekSegment(row.head + 1, row.offset + this.offset);
        return;
      }
      const state = S.serializeTimelineForGeneration(this.view.timeline);
      if (this.previewKey !== state) void this.playReady(state);
      return;
    }
    const source = row && cardPreviewSource({ timeline: this.view.timeline, segment: row.card, index: row.index, gone: this.view.gone });
    const key = source ? JSON.stringify([row.head, source]) : "empty-card";
    if (key === this.previewKey) {
      if (seek) this.player?.seekTo(row.offset + this.offset);
      return;
    }
    this.releasePlayer();
    this.previewKey = key;
    if (!source) {
      this.ready.replaceChildren(el("div", { class: "mmc-reel-empty", text: t("No ready video for this card.") }));
    } else {
      pauseCardPreviews();
      this.player = createCardPreview(source, {
        hover: false, key: row.card.card_id, label: label(row),
        initialTime: (source.range?.start ?? 0) + row.offset + this.offset,
        onPosition: seconds => this.track(row.head, seconds),
      });
      this.ready.replaceChildren(this.player.root);
    }
  }

  async playReady(state) {
    this.releasePlayer();
    pauseCardPreviews();
    this.previewKey = state;
    const request = this.request = new AbortController();
    this.ready.replaceChildren(el("div", { class: "mmc-reel-empty", text: t("Loading…") }));
    try {
      const data = JSON.parse(state);
      if (this.view.projectId) data.project_id = this.view.projectId;
      const result = await adoptedPreview("playlist", { data, signal: request.signal });
      if (request.signal.aborted || this.workspace.hidden) return;
      let time = 0;
      const row = this.row();
      const segment = row && row.head + 1;
      const available = (result.clips ?? []).some(clip => clip.segment === segment);
      const reference = available ? row : this.layout.rows[(result.clips?.[0]?.segment ?? 0) - 1];
      const source = reference && cardPreviewSource({
        timeline: this.view.timeline, segment: reference.card, index: reference.index, gone: this.view.gone,
      });
      const size = source?.width && source.height ? cardPreviewFraming(source.crop, source.width, source.height) : null;
      for (const clip of result.clips ?? []) {
        if (clip.segment === segment) {
          time += Math.min(clip.duration, row.offset + this.offset);
          break;
        }
        time += clip.duration;
      }
      this.player = createAdoptedPlayer(result.clips ?? [], {
        initialTime: available ? time : 0, aspectRatio: size ? size.width / size.height : 16 / 9,
        onPosition: ({ segment: current, offset }) => {
          if (this.player || current === segment) this.track(current - 1, offset);
        },
      });
      if (this.player && !available && segment != null) this.player.seekSegment(segment, 0);
      this.ready.replaceChildren(this.player?.root ?? el("div", { class: "mmc-reel-empty", text: t("No ready video for this card.") }));
    } catch (error) {
      if (!request.signal.aborted) {
        this.ready.replaceChildren(button("Retry", { onclick: () => void this.playReady(state) }),
          el("div", { class: "mmc-reel-empty", text: t("Could not process the selected clips.") }));
      }
    }
  }

  stageChanged() {
    if (this.workspace.hidden) return;
    const active = this.view.stageForReel?.();
    if (this.followLive && active?.cancelTarget?.() && this.mode !== "live") {
      this.mode = "live";
      this.releasePlayer();
    }
    if (this.stageKey !== `${active?.state ?? ""}:${active?.cancelTarget?.() ?? ""}`) this.paintSelection();
    if (this.mode === "live") this.paintPlayer();
  }

  releaseLiveMedia() {
    for (const media of this.ready.querySelectorAll("video")) {
      media.pause();
      media.removeAttribute("src");
      media.load();
    }
  }

  releasePlayer() {
    this.request?.abort();
    this.request = null;
    this.player?.destroy();
    this.player = null;
    if (this.liveFrame) this.releaseLiveMedia();
    this.previewKey = null;
    this.liveFrame = null;
    this.ready.replaceChildren();
  }

  destroy() {
    this.railFoldMotion?.cancel();
    this.cancelScrub?.(false);
    this.cancelTimeDrag?.();
    this.cancelSplit?.();
    this.splitResize.disconnect();
    this.headResize.disconnect();
    this.stopCentering();
    this.thumbWatch?.disconnect();
    this.unbindCancel?.();
    this.releasePlayer();
    this.clearPrompt();
  }
}
