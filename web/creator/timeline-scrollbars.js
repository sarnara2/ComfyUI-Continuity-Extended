// Presentation-only rails with CSS-reserved empty horizontal gutters.
// Scroll positions stay on the existing containers; no workflow state.
import { t } from "./i18n.js";

const MIN_HORIZONTAL_RAIL_HEIGHT = 24;
const GUTTER_EDGE_GAP = 8;
let nextScrollbarId = 0;

export function createTimelineScrollbars(body, strip, { onPan } = {}) {
  const modal = body?.parentElement;
  if (!modal?.classList.contains("mmc-tl-modal") || !strip || !body.contains(strip)) {
    return { destroy() {} };
  }
  let disposed = false, frame = 0, dragging = null, pointer = null;
  const cleanup = [], rails = [];
  const listen = (node, type, handler, options) => {
    node.addEventListener(type, handler, options);
    cleanup.push(() => node.removeEventListener(type, handler, options));
  };
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const makeRail = (target, horizontal, atTop = false) => {
    const originalId = target.id;
    if (!originalId) target.id = `mmc-tl-scroll-${++nextScrollbarId}`;
    const rail = document.createElement("div"), thumb = document.createElement("div");
    rail.className = `mmc-tl-scroll-rail ${horizontal ? "horizontal" : "vertical"}${atTop ? " top" : ""}`;
    thumb.className = "mmc-tl-scroll-thumb";
    const indicator = horizontal ? document.createElement("div") : null;
    if (indicator) {
      indicator.className = "mmc-tl-scroll-card-indicator";
      indicator.setAttribute("aria-hidden", "true");
    }
    rail.setAttribute("role", "scrollbar"); rail.tabIndex = 0;
    rail.setAttribute("aria-label", t("Timeline"));
    rail.setAttribute("aria-orientation", horizontal ? "horizontal" : "vertical");
    rail.setAttribute("aria-controls", target.id); rail.setAttribute("aria-valuemin", "0");
    rail.append(thumb); if (indicator) rail.append(indicator); modal.append(rail);
    const state = { target, horizontal, atTop, rail, thumb, indicator, maximum: 0, length: 0, travel: 0, start: 0, rect: null, band: null };
    rails.push(state);
    cleanup.push(() => { if (!originalId && target.id === rail.getAttribute("aria-controls")) target.removeAttribute("id"); rail.remove(); });
    return state;
  };
  const vertical = makeRail(body, false), horizontal = makeRail(strip, true), upper = makeRail(strip, true, true);
  const position = state => state.horizontal ? state.target.scrollLeft : state.target.scrollTop;
  const scrollTo = (state, value) => {
    if (state.horizontal) state.target.scrollLeft = clamp(value, 0, state.maximum);
    else state.target.scrollTop = clamp(value, 0, state.maximum);
    schedule();
  };
  const paintCardIndicator = (state, cardsLeft) => {
    const center = cardsLeft + strip.clientWidth / 2;
    const cards = strip.querySelectorAll("[data-mmc-segment-index]");
    let nearest = null, distance = Infinity;
    for (const card of cards) {
      const box = card.getBoundingClientRect();
      if (!box.width) continue;
      const gap = Math.max(box.left - center, center - box.right, 0);
      if (gap >= distance) continue;
      nearest = card;
      distance = gap;
      if (gap === 0) break;
    }
    const bubble = state.indicator;
    if (!nearest) { bubble.classList.remove("visible"); return; }
    const text = t("Card {n} / {total}", { n: Number(nearest.dataset.mmcSegmentIndex) + 1, total: cards.length });
    if (bubble.textContent !== text) bubble.textContent = text;
    const half = bubble.offsetWidth / 2;
    bubble.style.left = `${clamp(dragging.x - cardsLeft, half + 3, state.length - half - 3)}px`;
    bubble.classList.add("visible");
  };
  // Reserve the gutters before the first measurement.
  modal.classList.add("mmc-tl-scrollbars");
  body.classList.add("mmc-tl-scroll-managed");
  strip.classList.add("mmc-tl-scroll-managed");
  const update = () => {
    if (disposed || !modal.isConnected) return;
    const mr = modal.getBoundingClientRect(), br = body.getBoundingClientRect(), sr = strip.getBoundingClientRect();
    const left = mr.left + modal.clientLeft, top = mr.top + modal.clientTop;
    const viewportTop = br.top + body.clientTop;
    const viewportBottom = viewportTop + body.clientHeight;
    const stripStyle = getComputedStyle(strip);
    for (const state of rails) {
      const horizontal = state.horizontal;
      state.maximum = Math.max(0, horizontal ? strip.scrollWidth - strip.clientWidth : body.scrollHeight - body.clientHeight);
      state.length = horizontal ? strip.clientWidth : body.clientHeight;
      // Use the same empty gutter for hover, wheel and dragging. Keep both
      // edges clear of card controls and exclude the native bottom scrollbar.
      const edge = state.atTop ? sr.top : sr.top + strip.clientTop + strip.clientHeight;
      const gutter = Number.parseFloat(state.atTop ? stripStyle.marginTop : stripStyle.paddingBottom);
      state.band = horizontal ? {
        left: sr.left + strip.clientLeft, right: sr.left + strip.clientLeft + strip.clientWidth,
        top: Math.max(edge - gutter + GUTTER_EDGE_GAP, viewportTop), bottom: Math.min(edge - GUTTER_EDGE_GAP, viewportBottom),
      } : null;
      const scrollable = state.maximum > 1;
      // Keep the upper card gutter visible when all cards fit; it must not
      // consume input or appear in Reel view or outside the body viewport.
      const visible = (scrollable || state.atTop) && state.length > 0
        && (!horizontal || (!strip.hidden && state.band.bottom - state.band.top >= MIN_HORIZONTAL_RAIL_HEIGHT));
      state.rail.hidden = !visible;
      state.rail.tabIndex = visible && scrollable ? 0 : -1;
      state.rail.setAttribute("aria-disabled", String(!scrollable));
      state.rail.setAttribute("aria-valuemax", String(scrollable ? Math.round(state.maximum) : 0));
      state.rail.setAttribute("aria-valuenow", String(scrollable ? Math.round(position(state)) : 0));
      if (dragging?.state === state && (!visible || !scrollable)) finishDrag();
      if (!visible) { state.rail.classList.remove("near"); continue; }
      const size = scrollable
        ? Math.min(state.length, Math.max(24, state.length * state.length / (state.length + state.maximum)))
        : state.length;
      state.travel = state.length - size;
      state.start = scrollable ? state.travel * position(state) / state.maximum : 0;
      if (horizontal) {
        state.rail.style.left = `${sr.left + strip.clientLeft - left}px`;
        state.rail.style.top = `${state.band.top - top}px`;
        state.rail.style.height = `${state.band.bottom - state.band.top}px`;
        state.rail.style.width = `${state.length}px`;
        state.thumb.style.width = `${size}px`; state.thumb.style.left = `${state.start}px`;
      } else {
        state.rail.style.left = `${br.right - 30 - left}px`;
        state.rail.style.top = `${br.top + body.clientTop - top}px`;
        state.rail.style.height = `${state.length}px`;
        state.thumb.style.height = `${size}px`; state.thumb.style.top = `${state.start}px`;
      }
      state.rect = state.rail.getBoundingClientRect();
      if (horizontal && dragging?.state === state) paintCardIndicator(state, state.band.left);
    }
    paintProximity();
  };
  function schedule() { if (!disposed && !frame) frame = requestAnimationFrame(() => { frame = 0; update(); }); }
  const inBand = (state, point) => !state.rail.hidden && state.maximum > 1 && point && state.band
    && point.clientX >= state.band.left && point.clientX <= state.band.right
    && point.clientY >= state.band.top && point.clientY <= state.band.bottom;
  function paintProximity() {
    const br = body.getBoundingClientRect();
    vertical.rail.classList.toggle("near", !!pointer && !vertical.rail.hidden
      && pointer.clientY >= br.top && pointer.clientY <= br.bottom
      && Math.abs(pointer.clientX - (br.right - 9)) <= 28);
    for (const state of [horizontal, upper]) state.rail.classList.toggle("near", !!inBand(state, pointer));
  }
  const ownsPoint = event => event.target?.closest?.(".mmc-modal") === modal
    && !event.target.closest("button, input, textarea, select, [contenteditable='true']");
  const nearPointer = event => {
    pointer = ownsPoint(event) ? { clientX: event.clientX, clientY: event.clientY } : null;
    paintProximity();
  };
  listen(modal, "pointermove", nearPointer);
  listen(modal, "pointerleave", () => { pointer = null; paintProximity(); });
  const wheel = (state, event) => {
    if (event.ctrlKey || (!event.deltaX && !event.deltaY)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? state.length : 1;
    const delta = state.horizontal && Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (state.horizontal) onPan?.();
    event.preventDefault(); event.stopPropagation(); scrollTo(state, position(state) + delta * unit);
  };
  listen(modal, "wheel", event => {
    if (event.defaultPrevented || event.ctrlKey || dragging || !ownsPoint(event)) return;
    update();
    const state = [upper, horizontal].find(candidate => inBand(candidate, event));
    if (state) { nearPointer(event); wheel(state, event); }
  }, { capture: true, passive: false });
  const finishDrag = event => {
    if (!dragging || (event && event.pointerId !== dragging.id)) return;
    const { state, id } = dragging; dragging = null;
    state.rail.classList.remove("dragging");
    if (state.horizontal) {
      state.indicator.classList.remove("visible");
      modal.classList.remove("mmc-tl-strip-panning");
    }
    if (state.rail.hasPointerCapture(id)) state.rail.releasePointerCapture(id);
    schedule();
  };
  for (const state of rails) {
    listen(state.target, "scroll", schedule, { passive: true });
    listen(state.rail, "pointerdown", event => {
      if (event.button !== 0 || dragging) return;
      update();
      if (state.rail.hidden || state.maximum <= 1) return;
      const rect = state.rail.getBoundingClientRect(), point = state.horizontal ? event.clientX - rect.left : event.clientY - rect.top;
      const size = state.length - state.travel;
      const onThumb = point >= state.start && point <= state.start + size;
      const offset = onThumb ? point - state.start : size / 2;
      event.preventDefault(); event.stopPropagation(); state.rail.focus({ preventScroll: true });
      dragging = { state, id: event.pointerId, offset, x: event.clientX };
      if (state.horizontal) {
        modal.classList.add("mmc-tl-strip-panning");
        onPan?.();
      }
      state.rail.classList.add("dragging"); state.rail.setPointerCapture(event.pointerId);
      if (!onThumb) scrollTo(state, (point - offset) / Math.max(1, state.travel) * state.maximum);
      else schedule();
    });
    listen(state.rail, "pointermove", event => {
      if (!dragging || dragging.state !== state || dragging.id !== event.pointerId) return;
      const rect = state.rail.getBoundingClientRect(), point = state.horizontal ? event.clientX - rect.left : event.clientY - rect.top;
      event.preventDefault();
      dragging.x = event.clientX;
      scrollTo(state, (point - dragging.offset) / Math.max(1, state.travel) * state.maximum);
    });
    listen(state.rail, "pointerup", finishDrag);
    listen(state.rail, "pointercancel", finishDrag);
    listen(state.rail, "lostpointercapture", finishDrag);
    listen(state.rail, "keydown", event => {
      if (state.rail.hidden || state.maximum <= 1) return;
      const step = 40, page = state.length * .9;
      const values = { Home: 0, End: state.maximum, PageUp: position(state) - page, PageDown: position(state) + page };
      if (state.horizontal) Object.assign(values, { ArrowLeft: position(state) - step, ArrowRight: position(state) + step });
      else Object.assign(values, { ArrowUp: position(state) - step, ArrowDown: position(state) + step });
      if (!(event.key in values)) return;
      event.preventDefault(); event.stopPropagation(); scrollTo(state, values[event.key]);
    });
    listen(state.rail, "wheel", event => {
      if (!state.horizontal || inBand(state, event)) wheel(state, event);
    }, { passive: false });
  }
  listen(window, "resize", schedule);
  listen(document, "scroll", schedule, { capture: true, passive: true });
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
  resize?.observe(modal); resize?.observe(body); resize?.observe(strip);
  const mutations = new MutationObserver(schedule);
  mutations.observe(body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
  update();
  return {
    refresh: schedule,
    destroy() {
      if (disposed) return;
      disposed = true; finishDrag(); if (frame) cancelAnimationFrame(frame); frame = 0;
      resize?.disconnect(); mutations.disconnect();
      for (const dispose of cleanup.reverse()) dispose();
      body.classList.remove("mmc-tl-scroll-managed"); strip.classList.remove("mmc-tl-scroll-managed"); modal.classList.remove("mmc-tl-scrollbars");
    },
  };
}
