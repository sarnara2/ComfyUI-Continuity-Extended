// A read-only view of the current prompt's registered bindings. Applying the
// selection supplies tags to the technique draft; it never attaches files.
import { el, icon, mountOverlay } from "./dom.js";
import { viewUrl } from "./api.js";
import { thumbCrop } from "./state.js";
import { t } from "./i18n.js";
import { LoraThumbnails } from "./lora-thumbnails.js";

export function openTechniqueTargetPicker({ getBindings, selectedIds = [], onSelect,
  onClose = null, returnFocus = null, applyLabel = "Apply selection", allowEmpty = true }) {
  const previousFocus = returnFocus ?? document.activeElement;
  let closed = false;
  let unmount = () => {};
  const readBindings = () => {
    try {
      return (getBindings?.() ?? []).filter(entry => entry?.id && entry.handle);
    } catch { return []; }
  };
  const initial = readBindings();
  // Map insertion order is the user's selection order, including selections
  // currently hidden by a category or search. Never deduplicate by handle.
  const selected = new Map();
  for (const id of Array.isArray(selectedIds) ? selectedIds : []) {
    if (typeof id !== "string" || !id || selected.has(id)) continue;
    selected.set(id, initial.find(entry => entry.id === id) ?? { id, handle: "", label: t("Unavailable target") });
  }
  const chosen = initial.find(entry => selected.has(entry.id));
  let category = chosen ? (chosen.kind === "cast" ? "cast" : "reference")
    : initial.some(entry => entry.kind === "cast") ? "cast" : "reference";
  let query = "";
  const thumbnails = new LoraThumbnails();
  function releaseThumbnails() {
    thumbnails.release(grid);
  }
  function close() {
    if (closed) return;
    closed = true;
    thumbnails.close();
    unmount();
    onClose?.();
    if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
  }
  const notice = el("div", { class: "mmc-tech-target-notice", role: "status", "aria-live": "polite" });
  const search = el("input", { type: "search", class: "mmc-search",
    placeholder: t("Search tags or filenames…"), "aria-label": t("Search tags or filenames…"),
    oninput: () => { query = search.value; render(); } });
  const tabs = [["cast", "Cast"], ["reference", "References"]].map(([key, label]) => {
    const button = el("button", { type: "button", onclick: () => { category = key; render(); } });
    return { key, label, button };
  });
  const grid = el("div", { class: "mmc-tech-target-grid" });
  const selectionCount = el("strong", { class: "mmc-tech-target-selection-count", "aria-live": "polite" });
  const selectionChips = el("div", { class: "mmc-tech-target-selection-chips" });
  const applyButton = el("button", { type: "button", class: "mmc-pill active", text: t(applyLabel), onclick: apply });
  const clearSelection = el("button", { type: "button", class: "mmc-pill", text: t("Clear selection"),
    onclick: () => { selected.clear(); notice.textContent = ""; renderSelection(); search.focus(); } });
  const selection = el("section", { class: "mmc-tech-target-selection" }, [
    el("div", { class: "mmc-tech-target-selection-head" }, [selectionCount, clearSelection]), selectionChips,
  ]);
  function toggle(entry) {
    if (closed) return;
    // Re-resolve this exact owner-scoped id, not a same-named tag in a sibling
    // card. A stale chooser cannot silently attach or recreate missing material.
    const fresh = readBindings().find(candidate => candidate.id === entry.id && candidate.handle === entry.handle);
    if (!fresh) {
      notice.textContent = t("This target is no longer available. Choose another one.");
      render();
      return;
    }
    if (selected.has(entry.id)) selected.delete(entry.id);
    else selected.set(entry.id, fresh);
    notice.textContent = "";
    renderSelection();
  }
  function apply() {
    if (closed) return;
    if (!allowEmpty && !selected.size) {
      notice.textContent = t("Choose at least one target.");
      return;
    }
    const current = readBindings();
    const resolved = [], missing = [];
    for (const [id, previous] of selected) {
      const fresh = current.find(entry => entry.id === id && entry.handle === previous.handle);
      if (!fresh) missing.push(previous.label || `@${previous.handle}`);
      else resolved.push(fresh);
    }
    if (missing.length) {
      notice.textContent = t("These targets are no longer available: {tags}. Choose them again before applying.", { tags: missing.join(", ") });
      render();
      return;
    }
    // This is the only commit path. No partial selection reaches the draft.
    if (onSelect?.(resolved) === false) {
      notice.textContent = t("This target is no longer available. Choose another one.");
      render();
      return;
    }
    close();
  }
  function renderSelection() {
    selectionCount.textContent = t("Selected targets ({n})", { n: selected.size });
    selection.setAttribute("aria-label", selectionCount.textContent);
    clearSelection.disabled = !selected.size;
    applyButton.disabled = !allowEmpty && !selected.size;
    selectionChips.replaceChildren(...[...selected].map(([id, entry], index) => {
      const label = entry.label || `@${entry.handle}`;
      return el("button", { type: "button", class: "mmc-tech-target-selection-chip",
        "aria-label": t("Remove {tag}", { tag: label }),
        title: t("Remove {tag}", { tag: label }),
        onclick: () => {
          selected.delete(id); notice.textContent = ""; renderSelection();
          // Removing a focused chip must not strand focus outside the dialog.
          (selectionChips.querySelectorAll("button")[Math.min(index, selected.size - 1)] ?? search).focus();
        },
      }, [el("span", { text: `${index + 1}. ${label}` }), icon("close", 10)]);
    }));
    const order = [...selected.keys()];
    for (const button of grid.querySelectorAll("[data-technique-binding]")) {
      const index = order.indexOf(button.dataset.techniqueBinding);
      button.setAttribute("aria-pressed", String(index >= 0));
      const marker = button.querySelector(".mmc-tech-target-order");
      marker.hidden = index < 0;
      marker.textContent = index >= 0 ? String(index + 1) : "";
    }
  }
  function card(entry) {
    const asset = entry.thumbnail;
    const fallback = el("span", { class: "mmc-tech-target-fallback" }, [
      icon(entry.mediaKind === "audio" ? "audio" : entry.kind === "cast" ? "face" : "image", 32),
      el("span", { text: t("Thumbnail unavailable") }),
    ]);
    const hero = el("span", { class: "mmc-tech-target-thumb" }, [fallback]);
    if (asset?.filename && ["image", "video"].includes(asset.kind)) {
      // Use the same muted viewport policy as LoRA cards: prepare the nearby
      // row, play just before it enters, and release far-away video sources.
      const source = viewUrl(asset.filename, asset.kind === "video" ? {}
        : { preview: true, crop: thumbCrop(asset) });
      const media = thumbnails.create(asset.kind, source, { root: body });
      media.addEventListener(asset.kind === "video" ? "loadeddata" : "load", () => { fallback.hidden = true; });
      media.addEventListener("error", () => { fallback.hidden = false; });
      hero.append(media);
    }
    const scope = entry.kind === "cast" ? "Cast" : entry.kind === "screen" ? "Screens"
      : entry.scope === "piece" ? "Piece references" : "Attached";
    const filename = String(entry.filename ?? "").replace(/\\/g, "/").split("/").pop();
    const label = entry.label || `@${entry.handle}`;
    return el("button", { type: "button", class: "mmc-tech-target-card",
      "aria-label": `${t("Use this tag")} · ${label}${filename ? ` · ${filename}` : ""}`,
      "aria-pressed": selected.has(entry.id), "data-technique-binding": entry.id,
      title: [label, entry.filename, entry.description].filter(Boolean).join("\n"),
      onclick: () => toggle(entry),
    }, [hero, el("span", { class: "mmc-tech-target-order", hidden: !selected.has(entry.id), "aria-hidden": true }),
      el("strong", { class: "mmc-tech-target-tag", text: label }),
      el("span", { class: "mmc-tech-target-scope", text: t(scope) }),
      ...(filename ? [el("span", { class: "mmc-tech-target-file", text: filename })] : []),
    ]);
  }
  function render() {
    if (closed) return;
    releaseThumbnails();
    const entries = readBindings();
    const group = entry => entry.kind === "cast" ? "cast" : "reference";
    for (const tab of tabs) {
      tab.button.textContent = `${t(tab.label)} · ${entries.filter(entry => group(entry) === tab.key).length}`;
      tab.button.setAttribute("aria-pressed", String(category === tab.key));
    }
    const needle = query.trim().toLocaleLowerCase();
    const visible = entries.filter(entry => group(entry) === category
      && (!needle || [entry.handle, entry.label, entry.filename, entry.description]
        .filter(Boolean).join(" ").toLocaleLowerCase().includes(needle)));
    grid.replaceChildren(...(visible.length ? visible.map(card) : [el("p", { class: "mmc-tech-empty",
      text: t(entries.length ? "No matching targets." : "No registered cast or references yet. You can enter a target directly."),
    })]));
    renderSelection();
    thumbnails.queueSync();
  }
  // The selected-tag list and thumbnails share one body scroll, so a large
  // selection cannot squeeze the grid away or need a second tiny scrollbar.
  const body = el("div", { class: "mmc-tech-target-body" }, [selection, grid]);
  const dialog = el("div", { class: "mmc-modal mmc-tech-target-modal", role: "dialog",
    "aria-modal": true, "aria-label": t("Choose a technique target"), tabindex: "-1" }, [
    el("div", { class: "mmc-modal-head" }, [el("strong", { text: t("Choose a technique target") }),
      el("button", { type: "button", class: "mmc-close", text: "×", "aria-label": t("Close"), onclick: close })]),
    el("div", { class: "mmc-tech-target-toolbar" }, [
      el("p", { text: t("Select one or more targets, then apply your selection.") }),
      search,
      el("div", { class: "mmc-tech-modes", role: "group", "aria-label": t("Choose a technique target") }, tabs.map(tab => tab.button)),
    ]),
    body, notice,
    el("div", { class: "mmc-tech-target-footer" }, [
      el("button", { type: "button", class: "mmc-pill", text: t("Cancel"), onclick: close }),
      applyButton,
    ]),
  ]);
  // Keep keyboard focus in this child dialog while the parent draft remains
  // mounted beneath it. Escape is handled by the shared overlay stack.
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const focusable = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled)")];
    const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
    if (document.activeElement === edge || document.activeElement === dialog) {
      event.preventDefault();
      (event.shiftKey ? focusable[focusable.length - 1] : focusable[0])?.focus();
    }
  });
  const overlay = el("div", { class: "mmc-overlay mmc-tech-target-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);
  render();
  unmount = mountOverlay(overlay, close);
  thumbnails.queueSync();
  search.focus({ preventScroll: true });
  return close;
}
