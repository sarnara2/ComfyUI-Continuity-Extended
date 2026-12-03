import { el, icon, spinner } from "./dom.js";
import { t, watchUiLocale } from "./i18n.js";
import { refineActivity } from "./refine.js";
import { openTimelineTools } from "./timeline-tools.js";
import { createTranslationActivity, translateButton } from "./translate.js";

/** Share each operation's activity across successive openings of this dialog. */
export function createTimelineLanguageTools({
  owner, isCurrent, refineControl, translationTargets, hasRefinements, clearRefinements,
  hasTranslations, clearTranslations, refineError,
}) {
  const refine = refineActivity(owner, "all"), translate = createTranslationActivity();
  const label = el("span", { class: "mmc-tl-bar-label" });
  const glyph = icon("brain", 14), busy = spinner();
  const launcher = el("button", { type: "button", class: "mmc-pill mmc-tl-language",
    "aria-haspopup": "dialog", "aria-expanded": "false" }, [glyph, label]);
  let close = null, dialogFields = null;
  const updateClear = (slot, available, makeButton) => {
    if (available && !slot.firstElementChild) {
      const button = makeButton();
      if (button) slot.append(button);
    }
    if (!available && slot.firstElementChild) {
      slot.firstElementChild.cancelClear?.();
      slot.replaceChildren();
    }
    slot.hidden = !slot.firstElementChild;
  };
  const view = {
    refreshLocale() { this.paint(); },
    paint() {
      const title = t("Refine & translate");
      label.textContent = title;
      launcher.title = title;
      launcher.setAttribute("aria-label", title);
      const active = refine.busy || translate.busy;
      launcher.setAttribute("aria-busy", String(active));
      if (active && launcher.firstElementChild !== busy) glyph.replaceWith(busy);
      if (!active && launcher.firstElementChild !== glyph) busy.replaceWith(glyph);
      if (!dialogFields) return;
      updateClear(dialogFields.refineClear, hasRefinements(), clearRefinements);
      updateClear(dialogFields.translateClear, hasTranslations(), clearTranslations);
      const issue = refineError();
      dialogFields.issue.textContent = issue;
      dialogFields.issue.hidden = !issue;
    },
  };
  refine.views.add(new WeakRef(view));
  translate.views.add(new WeakRef(view));
  watchUiLocale(view);

  launcher.addEventListener("click", () => {
    if (close || !isCurrent()) return;
    const translateControl = translateButton({ owner, targets: translationTargets,
      label: "Translate all", className: "mmc-pill mmc-tl-translate", activity: translate });
    const refineClear = el("span", { hidden: true }), translateClear = el("span", { hidden: true });
    const issue = el("p", { class: "mmc-translation-status", role: "status", hidden: true });
    const section = (heading, controls, message = null) => el("section", { class: "mmc-tl-tool-section" }, [
      el("h3", { text: t(heading) }), el("div", { class: "mmc-tl-tool-actions" }, controls), message,
    ]);
    dialogFields = { refineClear, translateClear, issue };
    close = openTimelineTools(launcher, { title: t("Refine & translate"), content: [
      section("Refine", [refineControl(refine), refineClear], issue),
      section("Translate", [translateControl, translateClear]),
    ], onClose: () => {
      translateControl.mmcTranslation.destroy();
      refineClear.firstElementChild?.cancelClear?.();
      translateClear.firstElementChild?.cancelClear?.();
      dialogFields = null; close = null;
      launcher.setAttribute("aria-expanded", "false");
    } });
    launcher.setAttribute("aria-expanded", "true");
    view.paint();
  });
  view.paint();
  return { launcher, refresh: () => view.paint() };
}
