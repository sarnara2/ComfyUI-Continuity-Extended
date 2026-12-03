import { activeAlignedGuide, alignedGuideOffButton } from "./aligned-guide.js";
import { el } from "./dom.js";
import { t } from "./i18n.js";
import { passes, passShot, pieceFamily } from "./state.js";

export function alignedGuideRenderCards(piece, selected = null) {
  if (!piece?.segments?.some(activeAlignedGuide) || pieceFamily(piece) !== "h3") return [];
  return passes(piece).filter(pass => passShot(pass)
    && (!selected || selected.has(pass.segments[0].card_id)))
    .flatMap(pass => pass.segments.flatMap((segment, offset) => {
      const guide = activeAlignedGuide(segment);
      return guide ? [{ segment, index: pass.start + offset, filename: guide.filename }] : [];
    }));
}

export function alignedGuideRunButtons(cards, onCommit) {
  return cards.map(({ segment, index }) => {
    const button = alignedGuideOffButton(segment, () => onCommit(segment));
    if (!button || cards.length === 1) return button;
    return el("div", { class: "mmc-aligned-guide-run-card" }, [
      el("span", { class: "mmc-aligned-guide-run-number", text: `#${index + 1}`,
        title: t("Segment {n}", { n: index + 1 }) }), button,
    ]);
  }).filter(Boolean);
}
