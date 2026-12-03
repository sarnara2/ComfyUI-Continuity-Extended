// Slice the whole chip's decoration and contents at the same continuation
// edges. Its saved syntax and native inline wrapping remain untouched.
export const PROMPT_CHIP_SELECTOR = ".mmc-technique-chip, .mmc-say.mmc-dialogue, .mmc-say.mmc-nonverbal";

export function fadePromptChip(chip, scale = 1) {
  const text = chip.querySelector(".mmc-technique-chip-text, .mmc-speech-chip-text");
  if (!text) return;
  let mask = "none";
  const rtl = getComputedStyle(chip.parentElement ?? chip).direction === "rtl";
  if (chip.classList.contains("mmc-speech-drag-ghost")) {
    // A moving preview stays compact; the source itself remains fully wrapped.
    if (text.scrollWidth > text.clientWidth + 1) {
      mask = `linear-gradient(to ${rtl ? "left" : "right"}, #000 calc(100% - 24px), transparent)`;
    }
  } else {
    const fragments = [...chip.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
    const widths = fragments.map(rect => rect.width / scale);
    if (widths.length > 1) {
      const icon = chip.querySelector(".mmc-technique-chip-icon, .mmc-speaker-token, .mmc-ref, .mmc-compiled-tag, .mmc-dialogue-icon");
      const remove = chip.querySelector(".mmc-chip-remove");
      const iconRect = icon?.getClientRects().length ? icon.getBoundingClientRect() : null;
      const removeRect = remove?.getClientRects().length ? remove.getBoundingClientRect() : null;
      const stops = ["#000 0px"];
      let end = 0;
      for (let index = 0; index < widths.length - 1; index++) {
        end += widths[index];
        let outgoing = Math.min(24, widths[index] / 3);
        let incoming = Math.min(24, widths[index + 1] / 3);
        // Short first/last lines can contain only the icon or X. A parent
        // mask cannot be overridden by the child, so keep their pixels clear.
        if (index === 0 && iconRect && iconRect.top < fragments[0].bottom && iconRect.bottom > fragments[0].top) {
          const room = rtl ? iconRect.left - fragments[0].left : fragments[0].right - iconRect.right;
          outgoing = Math.min(outgoing, Math.max(0, room / scale - 1));
        }
        if (index === widths.length - 2 && removeRect) {
          const last = fragments.at(-1);
          const room = rtl ? last.right - removeRect.right : removeRect.left - last.left;
          incoming = Math.min(incoming, Math.max(0, room / scale - 1));
        }
        stops.push(`#000 ${(end - outgoing).toFixed(2)}px`,
          `transparent ${end.toFixed(2)}px`, `#000 ${(end + incoming).toFixed(2)}px`);
      }
      stops.push("#000 100%");
      mask = `linear-gradient(to ${rtl ? "left" : "right"}, ${stops.join(", ")})`;
    }
  }
  chip.style.setProperty("--mmc-chip-mask", mask);
  // Kept for existing integrations calling this module's original exports.
  chip.style.setProperty("--mmc-technique-mask", mask);
}

export function attachPromptChipLayout(root) {
  let frame = 0;
  let stopped = false;

  function layout() {
    frame = 0;
    if (stopped || !root.isConnected || !root.clientWidth || !root.getClientRects().length) return;
    // The ComfyUI graph scales DOM widgets; mask stops use unscaled CSS pixels.
    const scale = root.getBoundingClientRect().width / root.offsetWidth;
    if (!Number.isFinite(scale) || scale <= 0) return;
    for (const chip of root.querySelectorAll(PROMPT_CHIP_SELECTOR)) fadePromptChip(chip, scale);
  }

  function schedule() {
    if (!stopped && !frame) frame = requestAnimationFrame(layout);
  }

  // Mask style changes must not feed back into this observer or prompt data.
  const mutation = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
  mutation?.observe(root, { childList: true, characterData: true, subtree: true });
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  resize?.observe(root);
  // Text scale can change inside a fixed-height editor without changing its
  // border box. Re-measure the fragments after that explicit UI preference.
  document.addEventListener?.("continuity-settings-changed", schedule);
  document.fonts?.ready.then(schedule);
  schedule();

  return {
    schedule,
    destroy() {
      stopped = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      mutation?.disconnect();
      resize?.disconnect();
      document.removeEventListener?.("continuity-settings-changed", schedule);
    },
  };
}

export const fadeTechniqueChip = fadePromptChip;
export const attachTechniqueChipLayout = attachPromptChipLayout;
