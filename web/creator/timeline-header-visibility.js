import { uiSetting } from "./api.js";
import { t } from "./i18n.js";

let nextPanelId = 0;
const FOLDED = { blockSize: "0px", paddingBlockStart: "0px", paddingBlockEnd: "0px",
  borderBlockEndWidth: "0px", opacity: 0 };

/** The toolbar and its secondary controls are one interaction region. Keep
 * the mounted controls/rail intact so folding doesn't reset playback/time. */
export function createTimelineHeaderVisibility(view, toolbar, toggle) {
  const { modal, pinnedHost: panel } = view;
  panel.id ||= `mmc-tl-pinned-${++nextPanelId}`;
  toggle.setAttribute("aria-controls", panel.id);
  const pressed = new Set(), cleanup = [];
  let mode, open = true, hovered = false, pinned = false, suppressed = false;
  let pointerFocus = false;
  let animation, disposed = false;
  function listen(node, event, fn, options) {
    node.addEventListener(event, fn, options);
    cleanup.push(() => node.removeEventListener(event, fn, options));
  }
  const inside = node => Boolean(node?.nodeType && (toolbar.contains(node) || panel.contains(node)));
  const keyboardInRegion = () => !pointerFocus
    && inside(document.activeElement) && document.activeElement.matches(":focus-visible");
  const keepOpen = () => mode !== "hover" || pinned || (open && (pressed.size || view.overlay.inert
    || view.jumpMenu?.menu?.isConnected)) || (!suppressed && !pressed.size && (hovered || keyboardInRegion()));
  function labelToggle() {
    const label = t(open ? "Collapse {name}" : "Expand {name}", { name: t("Timeline controls") });
    toggle.title = label;
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("aria-expanded", String(open));
  }
  function frame() {
    if (panel.hidden) return FOLDED;
    const style = getComputedStyle(panel);
    return { blockSize: `${panel.getBoundingClientRect().height}px`,
      paddingBlockStart: style.paddingBlockStart, paddingBlockEnd: style.paddingBlockEnd,
      borderBlockEndWidth: style.borderBlockEndWidth, opacity: style.opacity };
  }
  function finish() {
    const running = animation;
    animation = null;
    running?.cancel();
    panel.classList.remove("mmc-tl-pinned-animating");
    panel.hidden = !open;
  }
  function paint(next, animate = true) {
    if (open === next) { labelToggle(); return; }
    const canAnimate = animate && panel.isConnected && typeof panel.animate === "function"
      && !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const before = canAnimate ? frame() : null;
    open = next;
    panel.inert = !open;
    labelToggle();
    finish();
    if (!before) return;
    const after = frame();
    if (before.blockSize === after.blockSize) return;
    panel.hidden = false; // painted during the exit, inert before it starts
    panel.classList.add("mmc-tl-pinned-animating");
    const effect = animation = panel.animate([before, after], {
      id: "continuity-timeline-header", duration: 180, easing: "cubic-bezier(.25,0,.2,1)",
    });
    const settle = () => { if (animation === effect) finish(); };
    effect.finished.then(settle, settle);
  }
  function refresh() {
    if (disposed || mode !== "hover") return;
    const next = Boolean(keepOpen());
    if (next !== open) paint(next);
  }
  function sync() {
    const next = uiSetting("timeline_header_visibility", "hover") === "always" ? "always" : "hover";
    if (next === mode) { labelToggle(); return; }
    const animate = mode !== undefined;
    mode = next;
    toggle.hidden = mode !== "hover";
    pinned = suppressed = false;
    paint(Boolean(keepOpen()), animate);
  }
  function enter(event) {
    if (event.pointerType === "touch") return;
    if (!inside(event.relatedTarget)) suppressed = false;
    hovered = true;
    refresh();
  }
  function leave(event) {
    if (event.pointerType === "touch" || inside(event.relatedTarget)) return;
    hovered = false;
    if (!keyboardInRegion()) suppressed = false;
    refresh();
  }
  for (const area of [toolbar, panel]) {
    listen(area, "pointerenter", enter);
    listen(area, "pointerleave", leave);
  }
  listen(modal, "focusin", event => {
    if (inside(event.target) && !inside(event.relatedTarget)) suppressed = false;
    refresh();
  });
  listen(modal, "focusout", event => {
    if (!inside(event.relatedTarget)) queueMicrotask(refresh);
  });
  listen(modal, "pointerdown", event => {
    if (mode !== "hover") return;
    // Ruler pointerdown focuses its slider programmatically. It can match
    // :focus-visible even for a mouse scrub, which must not pin the panel.
    pointerFocus = true;
    pressed.add(event.pointerId);
    // The playhead's geometry must settle before its first scrub event.
    if (animation && open && panel.contains(event.target)) finish();
    refresh();
  }, true);
  // Escape can restore a dialog's focus on the document's capture phase.
  // Record keyboard input before that restoration evaluates the header.
  listen(window, "keydown", event => {
    if (mode !== "hover" || event.altKey || event.ctrlKey || event.metaKey || !pointerFocus) return;
    pointerFocus = false;
    refresh();
  }, true);
  const release = event => {
    if (!pressed.delete(event.pointerId)) return;
    if (event.pointerType !== "touch") hovered = inside(document.elementFromPoint(event.clientX, event.clientY));
    refresh();
  };
  listen(document, "pointerup", release, true);
  listen(document, "pointercancel", release, true);
  listen(window, "blur", () => {
    pressed.clear();
    hovered = false;
    refresh();
  });
  listen(toggle, "click", () => {
    pinned = !open;
    suppressed = open;
    paint(pinned);
  });
  listen(document, "continuity-settings-changed", sync);
  sync();
  return {
    refresh, refreshLocale: labelToggle, finish,
    destroy() {
      disposed = true;
      finish();
      cleanup.forEach(remove => remove());
    },
  };
}
