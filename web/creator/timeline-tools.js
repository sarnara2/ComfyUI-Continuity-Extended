import { closeOwnedPopovers, el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";

const active = new WeakMap();

export function closeTimelineTools(owner, returnFocus = true) {
  active.get(owner)?.(returnFocus);
}

export function openTimelineTools(anchor, { title, content, onClose, returnFocus = () => anchor, className = "" }) {
  const owner = anchor.closest(".mmc-overlay");
  closeTimelineTools(owner, false);
  const wasInert = owner?.inert;
  let closed = false;
  const closeButton = el("button", { class: "mmc-close", type: "button", title: t("Close"),
    "aria-label": t("Close"), onclick: () => close() }, [icon("close", 16)]);
  const dialog = el("div", { class: `mmc-modal mmc-tl-tools-dialog ${className}`.trim(), role: "dialog",
    "aria-modal": "true", "aria-label": title }, [
    el("div", { class: "mmc-modal-head" }, [el("h2", { text: title }), closeButton]),
    el("div", { class: "mmc-tl-tools-content" }, content),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-tl-tools-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); },
  }, [dialog]);
  function close(focus = true) {
    if (closed) return;
    closed = true;
    closeOwnedPopovers(dialog);
    if (owner) {
      owner.inert = wasInert;
      active.delete(owner);
    }
    unmount();
    onClose?.();
    const target = focus && returnFocus();
    if (target?.isConnected) target.focus({ preventScroll: true });
  }
  if (owner) {
    owner.inert = true;
    active.set(owner, close);
  }
  const unmount = mountOverlay(overlay, () => close());
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab" || document.querySelector(".mmc-pop")) return;
    const controls = [...dialog.querySelectorAll(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]',
    )].filter(node => node.tabIndex >= 0 && node.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });
  closeButton.focus({ preventScroll: true });
  return close;
}
