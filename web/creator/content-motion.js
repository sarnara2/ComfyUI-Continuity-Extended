const reveals = new WeakMap();

/** A deliberate change of contents leaves the pane's hit testing and layout in place. */
export function revealContent(pane) {
  if (!pane?.isConnected || typeof pane.animate !== "function") return;
  const running = reveals.get(pane);
  if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
    running?.cancel();
    return;
  }
  // Fast clicks replace the content immediately and finish the same fade.
  if (running?.pending || running?.playState === "running") return;
  reveals.set(pane, pane.animate([{ opacity: .73 }, { opacity: 1 }], {
    duration: 150, easing: "cubic-bezier(.2,.65,.3,1)",
  }));
}
