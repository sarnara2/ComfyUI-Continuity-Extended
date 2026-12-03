import { uiSetting } from "./api.js";
import { el, icon } from "./dom.js";
import { t } from "./i18n.js";
import { patchViewPrefs, readViewPrefs } from "./viewprefs.js";

const CARD = ".mmc-tl-card[data-mmc-card-id]";
const RECEIVING_PASS = ".mmc-tl-receiving-pass[data-mmc-motion-id]";
const BUTTON = ".mmc-tl-card-density-button";
const DETAILS = ":scope > :is(.mmc-seam-pin-actions, .mmc-tl-card-meta, .mmc-tl-card-seed, .mmc-tl-card-foot)";
const FOLDING = "mmc-tl-density-folding";
const FOLD_TIME = 200;

function detailFrame(element) {
  const { blockSize, marginBlockStart, marginBlockEnd, opacity } = getComputedStyle(element);
  return { blockSize, marginBlockStart, marginBlockEnd, opacity };
}

export class TimelineCardDensity {
  constructor(view) {
    this.view = view;
    this.strip = view.stripHost;
    this.manualExpanded = readViewPrefs(view.layoutContext).cardsExpanded === "true";
    this.mode = "full";
    this.folds = new WeakMap();
    this.off = [];
    const listen = (target, name, action, options) => {
      target.addEventListener(name, action, options);
      this.off.push(() => target.removeEventListener(name, action, options));
    };
    listen(document, "continuity-settings-changed", () => this.sync());
    listen(this.strip, "pointerover", event => this.pointer(event));
    listen(this.strip, "pointermove", event => this.pointer(event));
    listen(this.strip, "pointerleave", event => this.pointer(event, null));
    listen(this.strip, "focusin", event => {
      if (this.mode !== "hover") return;
      const id = this.keyboardCard(event.target);
      if (id) this.show(id);
    });
    listen(this.strip, "focusout", event => {
      if (this.mode !== "hover" || this.strip.contains(event.relatedTarget)) return;
      queueMicrotask(() => {
        if (this.mode === "hover" && this.strip.isConnected && !this.strip.contains(document.activeElement)) {
          this.show(this.cardIdAt(this.pointerTarget()));
        }
      });
    });
    listen(this.strip, "wheel", event => {
      this.pointerMoved(event);
      this.stopAnchor();
    }, { passive: true, capture: true });
    listen(this.strip, "pointerdown", event => {
      this.pointerMoved(event);
      this.stopAnchor();
      this.pointerFocus = true;
      this.pressed = event.pointerId;
    }, true);
    listen(document, "keydown", event => {
      if (!event.altKey && !event.ctrlKey && !event.metaKey) this.pointerFocus = false;
    }, true);
    const release = event => {
      if (event.pointerId !== this.pressed) return;
      this.pressed = null;
      if (this.mode !== "hover" || event.pointerType === "touch") return;
      this.pointerMoved(event);
      this.showAt(this.pointerTarget());
    };
    listen(document, "pointerup", release, true);
    listen(document, "pointercancel", release, true);
  }

  button(id) {
    return el("button", { class: "mmc-pill mmc-tl-card-density-button", type: "button",
      hidden: true, onclick: event => {
        event.stopPropagation();
        if (this.mode === "manual") {
          this.manualExpanded = !this.manualExpanded;
          patchViewPrefs(this.view.layoutContext, { cardsExpanded: String(this.manualExpanded) });
        } else if (this.mode === "hover") {
          this.pinned = this.pinned === id ? null : id;
          this.open = this.pinned;
        }
        this.paint(id);
      },
    }, [icon("expand", 13)]);
  }

  sync() {
    const selected = uiSetting("timeline_card_density", "full");
    const mode = this.view.layoutMode === "cards" && ["manual", "hover"].includes(selected) ? selected : "full";
    let anchorId;
    if (mode !== this.mode) {
      if (this.initialized && this.strip.isConnected && !this.strip.hidden) {
        const bounds = this.strip.getBoundingClientRect();
        const center = (bounds.left + bounds.right) / 2;
        let nearest = Infinity;
        for (const card of this.strip.querySelectorAll(CARD)) {
          const box = card.getBoundingClientRect();
          const distance = Math.abs((box.left + box.right) / 2 - center);
          if (distance < nearest) {
            nearest = distance;
            anchorId = card.dataset.mmcCardId;
          }
        }
      }
      this.stopAnchor();
      this.open = this.pinned = null;
      this.mode = mode;
      this.strip.dataset.cardDensity = mode;
    }
    this.initialized = true;
    if (this.mode === "full" && !this.wasCompact) return;
    if (this.pinned && !this.view.timeline.segments.some(card => card.card_id === this.pinned)) {
      this.open = this.pinned = null;
    }
    this.paint(anchorId);
    this.wasCompact = mode !== "full";
  }

  cardIdAt(target) {
    const card = target?.closest?.(CARD);
    if (card && this.strip.contains(card)) return card.dataset.mmcCardId;
    // The seam, link and space between them belong to the pass's first card.
    // A card inside a joined pass still owns its own hover when hit directly.
    const pass = target?.closest?.(RECEIVING_PASS);
    return pass && this.strip.contains(pass) ? pass.dataset.mmcMotionId : null;
  }

  pointerMoved({ clientX, clientY }) {
    const moved = clientX !== this.pointerX || clientY !== this.pointerY;
    this.pointerX = clientX;
    this.pointerY = clientY;
    return moved;
  }

  pointerTarget() {
    if (this.pointerX == null) return null;
    return document.elementFromPoint(this.pointerX, this.pointerY);
  }

  keyboardCard(target = document.activeElement) {
    // A custom control can focus itself from a pointer event and still match
    // :focus-visible. That focus must not keep the wrong card open on release.
    return !this.pointerFocus && target?.matches(":focus-visible") ? this.cardIdAt(target) : null;
  }

  pointer(event, target = event.target) {
    // Scrolling or resizing a card can change the hit target at a stationary
    // pointer. Only movement should pick a different card in that situation.
    if (this.mode !== "hover" || event.pointerType === "touch" || !this.pointerMoved(event)
        || this.pressed != null || this.view.modal?.classList.contains("mmc-tl-strip-panning")) return;
    // A narrow gap between cards still belongs to the current browse area.
    if (target !== this.strip) this.showAt(target);
  }

  showAt(target) {
    this.show(this.keyboardCard() ?? this.cardIdAt(target));
  }

  show(id) {
    if ((this.pinned && id !== this.pinned) || this.open === id) return;
    const previous = this.open;
    this.open = id;
    this.paint(id ?? previous, new Set([id, previous]));
  }

  stopAnchor() {
    if (this.frame != null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  animateDetails(element, from, to) {
    const animation = element.animate([from, to], {
      id: "continuity-card-details-fold", duration: FOLD_TIME, easing: "cubic-bezier(.33,0,.67,1)",
    });
    this.folds.set(element, animation);
    const finish = () => {
      if (this.folds.get(element) !== animation) return;
      this.folds.delete(element);
      element.classList.remove(FOLDING);
    };
    animation.finished.then(finish, finish);
  }

  paint(anchorId, updatedIds) {
    const cards = [...this.strip.querySelectorAll(CARD)]
      .filter(card => !updatedIds || updatedIds.has(card.dataset.mmcCardId));
    const anchor = anchorId && cards.find(card => card.dataset.mmcCardId === anchorId);
    const thumbnail = anchor?.querySelector(".mmc-card-preview-stage");
    const anchorX = () => {
      const box = (thumbnail ?? anchor)?.getBoundingClientRect();
      return box && (thumbnail ? box.left + box.width / 2 : box.left);
    };
    const before = anchorX();
    const canAnimate = anchor && typeof anchor.animate === "function"
      && !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const bounds = canAnimate ? this.strip.getBoundingClientRect() : null;
    const changes = cards.map(card => {
      const id = card.dataset.mmcCardId;
      const small = this.mode === "manual" ? !this.manualExpanded
        : this.mode === "hover" && id !== (this.pinned ?? this.open);
      const parts = [...card.querySelectorAll(DETAILS)];
      const wasSmall = card.classList.contains("mmc-tl-card-small");
      const moving = bounds && wasSmall !== small ? card.getBoundingClientRect() : null;
      const visible = moving && moving.right > bounds.left && moving.left < bounds.right;
      if (!visible) return { card, id, small, parts, wasSmall };
      // A folded flex row also gives back its parent gap. Absorb it during
      // the animation so the preview does not jump when display becomes none.
      const gap = parseFloat(getComputedStyle(card).rowGap) || 0;
      const folded = { blockSize: "0px", marginBlockStart: `-${gap}px`, marginBlockEnd: "0px", opacity: 0 };
      const frames = parts.map(part => this.folds.has(part) || !wasSmall ? detailFrame(part) : folded);
      return { card, id, small, parts, frames, folded, wasSmall };
    });
    for (const { card, id, small, parts, frames, wasSmall } of changes) {
      if (small !== wasSmall) for (const part of parts) {
        const previous = this.folds.get(part);
        this.folds.delete(part);
        previous?.cancel();
        part.classList.toggle(FOLDING, Boolean(frames));
      }
      card.classList.toggle("mmc-tl-card-small", small);
      for (const part of parts) part.inert = small;
      const seam = card.closest(".mmc-tl-receiving-pass");
      if (seam?.dataset.mmcMotionId === id) {
        seam.classList.toggle("mmc-tl-seam-small", small);
        const details = seam.querySelector(":scope > .mmc-tl-seam");
        if (details) details.inert = small;
      }
      const button = card.querySelector(BUTTON);
      if (!button) continue;
      button.hidden = this.mode === "full";
      const pressed = this.mode === "manual" ? this.manualExpanded : this.pinned === id;
      const label = t(this.mode === "manual" ? (pressed ? "Collapse all cards" : "Expand all cards")
        : (pressed ? "Unpin expanded card" : "Keep card expanded"));
      button.title = label;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(pressed));
    }
    for (const { small, parts, frames, folded } of changes) {
      if (!frames) continue;
      const end = small ? parts.map(() => folded) : parts.map(detailFrame);
      parts.forEach((part, i) => this.animateDetails(part, frames[i], end[i]));
    }
    this.stopAnchor();
    if (!anchor || before == null || !anchor.isConnected) return;
    const until = performance.now() + FOLD_TIME + 20;
    const settle = () => {
      this.frame = null;
      if (!anchor.isConnected || this.view.modal?.classList.contains("mmc-tl-strip-panning")) return;
      const shift = anchorX() - before;
      if (Math.abs(shift) > .5) this.strip.scrollLeft += shift;
      if (performance.now() < until) this.frame = requestAnimationFrame(settle);
    };
    settle();
  }

  destroy() {
    this.stopAnchor();
    for (const part of this.strip.querySelectorAll(`.${FOLDING}`)) this.folds.get(part)?.cancel();
    for (const off of this.off) off();
  }
}
