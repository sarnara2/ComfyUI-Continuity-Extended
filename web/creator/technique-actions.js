import { el, icon } from "./dom.js";
import { t } from "./i18n.js";
import { isHeld, refinedBody } from "./state.js";
import { techniqueContext } from "./technique-context.js";
import { parseTechniques, serializeTechnique } from "./technique-syntax.js";

const STALE = "This prompt changed while the library was open. Reopen it before applying.";

/** Each dialog writes back only through the PromptBox that opened it. */
export function techniqueActions({ box, getOwner, getPiece, kind, getCastAssets }) {
  let generation = 0;
  const canEdit = () => box.root.isConnected && box.root.contentEditable !== "false"
    && !box.root.closest("[inert]") && !isHeld(getOwner());

  async function open(camera, edit = null) {
    const owner = getOwner(), piece = getPiece?.();
    if (!owner || !canEdit()) return;
    const call = ++generation;
    let expected = box.getValue();
    let spot = edit ?? box.captureInsertion();
    let refined = JSON.stringify(owner.refined ?? null);
    const needsAcknowledgement = () => kind === "segment" && Boolean(refinedBody(owner));
    const valid = () => call === generation && canEdit() && getOwner() === owner && getPiece?.() === piece;
    const blockedReason = () => {
      if (!valid() || expected !== box.getValue() || refined !== JSON.stringify(owner.refined ?? null)) return STALE;
      return "";
    };
    const hooks = box.hooks;
    const context = techniqueContext({
      id: kind, getState: () => hooks.getState(),
      getCast: () => hooks.getCast?.(), getPool: () => hooks.getPool?.(),
      getScreens: () => hooks.getScreens?.(), getCastAssets,
      attachBlocked: action => hooks.attachBlocked?.(action) ?? null,
      attachedLabel: () => hooks.attachedLabel?.() ?? t("Attached"),
      attachedScope: kind === "global" ? "piece" : "card",
    });
    function change(value, instance, allowRefined) {
      const reason = blockedReason();
      if (reason) return { ok: false, reason };
      if (instance && (instance !== edit?.instance || expected.slice(spot.start, spot.end) !== edit.raw)) {
        return { ok: false, reason: STALE };
      }
      const useWritten = needsAcknowledgement();
      if (useWritten && !allowRefined) return {
        ok: false, reason: "An active refinement or translation replaces this written prompt during generation.",
      };
      if (!instance) {
        const left = expected[spot.start - 1], right = expected[spot.end];
        if (left && /\S/.test(left)) value = " " + value;
        if (right && /\S/.test(right)) value += " ";
      }
      if (useWritten) owner.refined.technique_source_prompt = true;
      box.replaceRange(spot, value);
      expected = box.getValue();
      refined = JSON.stringify(owner.refined ?? null);
      const end = spot.start + value.length;
      spot = { start: end, end };
      return { ok: true };
    }
    const target = {
      id: kind, kind, label: t(kind === "global" ? "global_prompt" : "This prompt"),
      isValid: valid, blockedReason, requiresRefineAcknowledgement: needsAcknowledgement,
      get duration() { return Number(owner.duration_s); },
      get bindings() { return valid() ? context.bindings() : []; },
      getPreviewHooks: context.previewHooks,
      apply: ({ item, text, recipe, instance, allowRefined }) => change(
        serializeTechnique({ id: item.id, instance, title: item.title, text, recipe }), instance, allowRefined),
      remove: ({ instance, allowRefined }) => instance ? change("", instance, allowRefined) : { ok: false, reason: STALE },
    };
    if (camera) {
      const { openCameraComposer } = await import("./camera-composer.js");
      if (valid()) openCameraComposer({ target, edit });
    } else {
      const { openTechniqueLibrary } = await import("./techniques.js");
      if (valid()) openTechniqueLibrary({ target, edit });
    }
  }
  const openFromInput = (camera, edit) => {
    open(camera, edit).catch(error => window.alert(t("Could not load technique — {error}", {
      error: error.message || String(error),
    })));
  };
  box.hooks.onTechniqueEdit = start => {
    const edit = parseTechniques(box.getValue()).find(span => span.start === start);
    if (edit) openFromInput(edit.id.startsWith("camera/"), edit);
  };
  for (const chip of box.root.querySelectorAll("[data-technique]")) {
    chip.role = "button";
    chip.tabIndex = 0;
  }
  return [["Techniques · beta", false, "data-technique-open"], ["Techniques", true, "data-camera-open"]]
    .map(([label, camera, attribute]) => el("button", {
      class: "mmc-pill mmc-composer-open", type: "button", [attribute]: "",
      onpointerdown: event => event.preventDefault(),
      onclick: event => { event.stopPropagation(); openFromInput(camera); },
    }, [icon("video", 12), el("span", { text: t(label) })]));
}
