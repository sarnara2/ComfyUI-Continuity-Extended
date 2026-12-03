import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { projectOwner } from "./project-scope.js";
import { removeMediaFiles } from "./api.js";
import { localizeDiagnostic } from "./server-messages.js";

/** One decision per operation, including a multi-selection. Escape always cancels. */
export function chooseRemoval({ label, count = 1, detail, nodeDetail, localDetail, canDeleteLocal = true,
                               localReason, targets = [], displayTarget = value => value, signal, trigger = document.activeElement } = {}) {
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    function finish(value) {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", cancel);
      unmount();
      if (trigger?.isConnected) trigger.focus?.({ preventScroll: true });
      resolve(value);
    }
    const cancel = () => finish(null);
    const cancelButton = el("button", { type: "button", class: "mmc-ghost", text: t("Cancel"), onclick: cancel });
    const option = (mode, title, description, glyph, disabled = false) => el("button", {
      type: "button", class: "mmc-remove-option", "data-mode": mode, disabled,
      onclick: () => finish(mode),
    }, [icon(glyph, 16), el("span", {}, [el("strong", { text: title }), el("small", { text: description })])]);
    const keep = option("node", t("Remove from node only"), nodeDetail || t("Keep the local files."), "link");
    const projectCopies = targets.length && targets.every(path => path.startsWith("project-ref:"));
    const externalFiles = targets.length && targets.every(path => path.startsWith("external:"));
    const diskDetail = projectCopies ? t("Delete the copies in the project's references folder. External originals are kept.")
      : externalFiles ? t("Delete the original files in the registered folder. Files used elsewhere are kept.")
      : t("Delete the selected files from disk. Files used elsewhere are kept.");
    const disk = option("local", t("Remove from node and delete local files"),
      canDeleteLocal ? localDetail || diskDetail
        : localReason || t("There is no local file to delete."), "trash", !canDeleteLocal);
    const title = t("Remove {count} items?", { count });
    const target = el("p", { class: "mmc-remove-target" });
    let index = 0;
    const previous = el("button", { type: "button", class: "mmc-ghost", "aria-label": t("Previous"), text: "‹", onclick: () => show(index - 1) });
    const nextTarget = el("button", { type: "button", class: "mmc-ghost", "aria-label": t("Next"), text: "›", onclick: () => show(index + 1) });
    function show(i) {
      index = i;
      const path = displayTarget(targets[i]);
      target.textContent = targets.length > 1 ? `${i + 1} / ${targets.length} · ${path}` : path;
      target.title = path;
      previous.disabled = i === 0;
      nextTarget.disabled = i === targets.length - 1;
    }
    if (targets.length) show(0);
    const modal = el("div", { class: "mmc-modal mmc-picker-delete-dialog mmc-remove-dialog", role: "alertdialog",
      "aria-label": title, "aria-modal": "true", onkeydown: event => {
        if (event.key !== "Tab") return;
        const buttons = [...(targets.length > 1 ? [previous, nextTarget] : []), keep, disk, cancelButton].filter(button => !button.disabled);
        const next = buttons.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1);
        event.preventDefault();
        buttons[(next + buttons.length) % buttons.length].focus();
      } }, [el("strong", { text: title }), label && label !== targets[0] && el("p", { class: "mmc-picker-delete-name", text: label, title: label }),
        targets.length ? el("div", { class: "mmc-remove-targets" }, targets.length > 1 ? [target, previous, nextTarget] : [target]) : null,
        detail && el("p", { text: detail }), keep, disk, el("div", { class: "mmc-picker-delete-actions" }, [cancelButton])].filter(Boolean));
    const overlay = el("div", { class: "mmc-overlay mmc-picker-delete-overlay", onpointerdown: event => {
      if (event.target === overlay) cancel();
    } }, [modal]);
    const unmount = mountOverlay(overlay, cancel);
    signal?.addEventListener("abort", cancel, { once: true });
    cancelButton.focus();
  });
}

export function showRemovalNotice(message) {
  const button = el("button", { class: "mmc-ghost", text: t("Close"), type: "button" });
  const trigger = document.activeElement;
  const close = () => { unmount(); if (trigger?.isConnected) trigger.focus?.(); };
  button.addEventListener("click", close);
  const overlay = el("div", { class: "mmc-overlay mmc-picker-delete-overlay" }, [el("div", {
    class: "mmc-modal mmc-picker-delete-dialog", role: "alertdialog", "aria-modal": "true",
    "aria-label": t("Removal result"), onkeydown: e => { if (e.key === "Tab") { e.preventDefault(); button.focus(); } },
  }, [el("strong", { text: t("Removal result") }), el("p", { text: message }), button])]);
  const unmount = mountOverlay(overlay, close);
  button.focus();
}

export function removalResultText(result) {
  const parts = [];
  if (result.retained?.length) parts.push(t("{count} local files were kept because they are still in use or protected.", { count: result.retained.length }));
  if (result.failed?.length) {
    const first = result.failed[0];
    parts.push(t("{count} files not deleted — {first}", { count: result.failed.length,
      first: [first.path, localizeDiagnostic(first.error)].filter(Boolean).join(" · ") }));
  }
  return parts.join(" ");
}

/** Older snapshots embed the pre-stage JSON in a string widget. Check exact
 * locators, including in those widgets, without matching prose substrings. */
export function referencedMediaPaths(snapshot, paths) {
  const wanted = new Set(paths), used = new Set();
  function visit(value) {
    if (typeof value === "string") {
      if (wanted.has(value)) used.add(value);
      else if (/^\s*[\[{]/.test(value)) {
        try { visit(JSON.parse(value)); } catch { /* ordinary prompt text */ }
      }
    } else if (value && typeof value === "object") {
      for (const item of Object.values(value)) visit(item);
    }
  }
  visit(snapshot);
  return used;
}

/** Detach at the owning widget first. A failed project save keeps the files on disk. */
export async function removeReferenceFiles({ files = [], label = "", detach, projectId, isCurrent = () => true,
    persist, keepPaths, deleteLocal, scope, notify = showRemovalNotice, ...options }) {
  const owner = projectOwner(scope);
  const bound = owner?.session?.current?.id;
  const current = () => !owner?.disposed && owner?.session?.current?.id === bound && !options.signal?.aborted;
  const paths = [...new Set(files.map(file => typeof file === "string" ? file : file?.path ?? file?.filename).filter(Boolean))];
  const mode = await chooseRemoval({ targets: paths, ...options, label: label || (paths.length === 1 ? paths[0] : ""),
    count: options.count ?? (paths.length || 1), canDeleteLocal: options.canDeleteLocal !== false && (paths.length > 0 || Boolean(deleteLocal)) });
  if (!mode || !current() || !isCurrent()) return false;
  let detached = false;
  try {
    if (await detach(mode) === false) return false;
    detached = true;
    if (mode === "node") return true;
    const sameProject = !projectId || projectId === bound;
    if (!current() || (persist ? await persist() : sameProject && owner ? await owner.session?.flush?.() : true) === false || !current()) {
      notify(t("The removal could not be confirmed as saved. Local files were kept."));
      return true;
    }
    const protectedPaths = new Set(typeof keepPaths === "function" ? keepPaths() : keepPaths);
    for (const path of referencedMediaPaths(owner?.capture?.(), paths)) protectedPaths.add(path);
    const eligible = paths.filter(path => !protectedPaths.has(path));
    const result = eligible.length || (!paths.length && deleteLocal)
      ? await (deleteLocal ? deleteLocal(eligible) : removeMediaFiles(eligible, projectId ?? bound, { detached: true }))
      : { retained: [], failed: [] };
    const message = removalResultText({ ...result, retained: [...(result?.retained ?? []), ...paths.filter(path => protectedPaths.has(path))] });
    if (message) notify(message);
    return true;
  } catch (error) {
    notify([detached ? t("The item was removed from the node. Check the local file before retrying.")
      : t("The operation failed."), localizeDiagnostic(error.message)].filter(Boolean).join(" "));
    return detached;
  }
}
