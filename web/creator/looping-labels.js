// LoRA file labels and refiner filenames share one continuous overflow loop.
// The repeated copy is visual only; the original text stays selectable.
import { el } from "./dom.js";

export class LoopingLabels {
  constructor() {
    this.held = new Set();
    this.dragged = null;
    this.fit = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const label = target.classList.contains("mmc-lora-label-track") ? target.parentElement : target;
        if (!label?.isConnected) continue;
        const width = label.firstElementChild.getBoundingClientRect().width;
        label.classList.toggle("scrolling", width > label.clientWidth + 1);
        label.style.setProperty("--mmc-lora-label-distance", `${width + 48}px`);
        label.style.setProperty("--mmc-lora-label-duration", `${Math.max(10, (width + 48) / 28)}s`);
      }
    });
    this.selection = () => {
      if (this.dragged) return;
      const selection = window.getSelection();
      for (const label of this.held) {
        if (selection && !selection.isCollapsed && selection.containsNode(label, true)) continue;
        label.classList.remove("held");
        this.held.delete(label);
      }
    };
    this.end = () => { this.dragged = null; this.selection(); };
  }

  mount() {
    if (this.mounted) return;
    this.mounted = true;
    document.addEventListener("selectionchange", this.selection);
    document.addEventListener("pointerup", this.end);
    document.addEventListener("pointercancel", this.end);
  }

  create(className, text, title = text) {
    const track = el("span", { class: "mmc-lora-label-track", text,
      "aria-hidden": true, "data-mmc-loop-label": text });
    const label = el("div", { class: `${className} mmc-lora-label-loop`, title,
      "aria-label": text,
      onpointerdown: (event) => {
        if (event.button !== 0) return;
        this.dragged = label;
        this.held.add(label);
        label.classList.add("held");
      },
    }, [track]);
    this.fit.observe(label);
    this.fit.observe(track);
    return label;
  }

  release(label) {
    this.fit.unobserve(label);
    this.fit.unobserve(label.firstElementChild);
    this.held.delete(label);
    if (this.dragged === label) this.dragged = null;
  }

  destroy() {
    this.fit.disconnect();
    this.held.clear();
    this.dragged = null;
    document.removeEventListener("selectionchange", this.selection);
    document.removeEventListener("pointerup", this.end);
    document.removeEventListener("pointercancel", this.end);
    this.mounted = false;
  }
}
