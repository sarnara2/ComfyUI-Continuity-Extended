// Timeline and editor section folding. This is presentation state.
import { el } from "./dom.js";

let nextSection = 0;

/** Keep the real editor/list mounted while hiding it. Actions live beside the
 * toggle, not inside it: adding a reference must not also fold its shelf. */
export function createDisclosure({ title, hint = "", summary = false, content, actions = [], onBeforeCollapse,
                                   initialOpen = true, onOpenChange, inlineActions = false,
                                   actionsBeforeHint = false }) {
  const id = `mmc-tl-section-${++nextSection}`;
  const titleId = `${id}-title`;
  const body = el("div", { id, class: "mmc-tl-section-body" }, content ? [content] : []);
  const name = el("span", { id: titleId, class: "mmc-tl-section-title", text: title, title });
  const detail = el("span", { class: "mmc-tl-section-hint", text: hint });
  detail.hidden = !hint;
  const arrow = el("span", { class: "mmc-tl-section-arrow", "aria-hidden": "true" });
  let opened = initialOpen !== false;
  let collapsible = true;
  let motion = null;
  const toggle = el("button", {
    type: "button", class: "mmc-tl-section-toggle", "aria-controls": id,
    "aria-expanded": "true", "aria-labelledby": titleId,
    onclick: () => setOpen(!opened, { animate: true }),
  }, [arrow, el("span", { class: "mmc-tl-section-copy" }, actionsBeforeHint ? [name] : [name, detail])]);
  const actionHost = el("div", { class: "mmc-tl-section-actions" }, actions);
  const head = el("div", {
    class: `mmc-tl-section-head${inlineActions ? " mmc-tl-section-head-inline" : ""}${actionsBeforeHint ? " mmc-tl-section-head-leading" : ""}`,
    onclick: (event) => {
      if ((inlineActions || actionsBeforeHint) && !toggle.contains(event.target) && !actionHost.contains(event.target)) {
        setOpen(!opened, { animate: true });
      }
    },
  }, actionsBeforeHint ? [toggle, actionHost, detail] : [toggle, actionHost]);
  const root = el("section", { class: `mmc-tl-section${summary ? " mmc-tl-section-summary" : ""}` }, [head, body]);

  const frame = () => {
    const style = getComputedStyle(body);
    return { display: style.display, height: `${body.offsetHeight}px`, opacity: style.opacity,
      paddingBlockStart: style.paddingBlockStart, paddingBlockEnd: style.paddingBlockEnd };
  };
  const closed = { height: "0px", paddingBlockStart: "0px", paddingBlockEnd: "0px", opacity: 0 };

  function setOpen(next, { animate = false } = {}) {
    const value = collapsible ? Boolean(next) : true;
    const changed = opened !== value;
    const animateChange = changed && animate && typeof body.animate === "function" && "inert" in body
      && body.isConnected && root.getClientRects().length
      && !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const before = animateChange ? frame() : null;
    if (changed || !animate) { motion?.cancel(); motion = null; }
    if (opened && !value) {
      onBeforeCollapse?.();
      // Keyboard/programmatic folding must not strand focus inside hidden UI.
      if (body.contains(document.activeElement)) toggle.focus();
    }
    opened = value;
    root.setAttribute("data-open", String(opened));
    body.hidden = !opened;
    body.inert = !opened;
    toggle.setAttribute("aria-expanded", String(opened));
    arrow.textContent = opened ? "⌄" : "›";
    if (before) {
      const after = opened ? frame() : closed;
      const display = opened ? after.display : before.display;
      // Hold the closing pixels briefly while hidden, inert and ARIA state
      // already reflect the user's choice. Leave layout and overflow natural
      // once the motion finishes.
      if (display !== "none") {
        const visible = { display, boxSizing: "border-box", overflow: "clip" };
        const from = before.display === "none" ? closed : before;
        motion = body.animate([{ ...from, ...visible }, { ...after, ...visible }], {
          duration: opened ? 190 : 160, easing: "cubic-bezier(.35,.02,.23,1)",
        });
      }
    }
    if (changed) onOpenChange?.(opened);
  }
  setOpen(opened);
  return {
    root, head, body, toggle, titleId, setOpen, isOpen: () => opened,
    setCollapsible(enabled) {
      collapsible = Boolean(enabled);
      root.classList.toggle("mmc-tl-section-fixed-open", !collapsible);
      toggle.disabled = !collapsible;
      toggle.tabIndex = collapsible ? 0 : -1;
      if (!collapsible) setOpen(true);
    },
    setText(nextTitle, nextHint = "") {
      name.textContent = nextTitle;
      name.title = nextTitle;
      detail.textContent = nextHint;
      detail.hidden = !nextHint;
    },
    setHint(nextHint = "") {
      detail.textContent = nextHint;
      detail.hidden = !nextHint;
    },
    setHintNodes(...nodes) {
      const visible = nodes.filter(Boolean);
      detail.replaceChildren(...visible);
      detail.hidden = !visible.length;
    },
    setActions(...nodes) { actionHost.replaceChildren(...nodes.filter(Boolean)); },
  };
}
