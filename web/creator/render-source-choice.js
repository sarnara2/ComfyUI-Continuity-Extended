import { el, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { captureFromRender, renderCandidates } from "./presets.js";

/** Old files may contain several complete setups, without the producing node's id. */
export async function chooseRenderCapture(meta, asset, owner, trigger = document.activeElement) {
  const candidates = renderCandidates(meta, asset);
  if (candidates.length === 1) return captureFromRender(meta, asset, candidates[0].id);
  if (!owner?.isConnected) return null;
  return new Promise(resolve => {
    const title = t("Choose the generating node");
    const hint = t("This older file contains several possible nodes. Select the one that made this render.");
    const choices = candidates.map(({ id }) => {
      const node = meta.prompt[id];
      return el("option", { value: id, text: `#${id} · ${node._meta?.title || node.class_type}` });
    });
    const menu = el("select", { "aria-label": title }, [
      el("option", { value: "", text: title, disabled: true, selected: true }), ...choices,
    ]);
    const preview = el("p", { class: "mmc-render-source-sample", role: "status" });
    const show = () => {
      const row = candidates.find(candidate => candidate.id === menu.value);
      use.disabled = !row;
      preview.hidden = !row;
      if (!row) return;
      let data;
      try { data = JSON.parse(row.blob); } catch { /* a legacy node may have no readable text */ }
      preview.textContent = [data?.prompt, ...(Array.isArray(data?.segments) ? data.segments.map(card => card?.prompt) : [])]
        .find(value => typeof value === "string" && value.trim())?.trim().slice(0, 160) || t("No prompt.");
    };
    menu.addEventListener("change", show);
    const cancel = el("button", { class: "mmc-pill", type: "button", text: t("Cancel"), onclick: () => finish(null) });
    const use = el("button", { class: "mmc-pill mmc-primary", type: "button", text: t("Use this node"),
      onclick: () => {
        try { finish(captureFromRender(meta, asset, menu.value)); }
        catch (error) { preview.textContent = error.message; menu.focus(); }
      } });
    const panel = el("section", { class: "mmc-modal mmc-render-source-dialog", role: "dialog", "aria-modal": true, "aria-label": title,
      onkeydown: e => {
        if (e.key !== "Tab") return;
        const last = use.disabled ? cancel : use;
        if (e.shiftKey && document.activeElement === menu) { e.preventDefault(); last.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); menu.focus(); }
      } }, [el("h2", { text: title }), el("p", { text: hint }), menu, preview,
        el("footer", {}, [cancel, use])]);
    const overlay = el("div", { class: "mmc-overlay mmc-render-source-overlay", onpointerdown: e => { if (e.target === overlay) finish(null); } }, [panel]);
    const unmount = mountOverlay(overlay, () => finish(null));
    const observer = new MutationObserver(() => { if (!owner.isConnected) finish(null); });
    observer.observe(document.body, { subtree: true, childList: true });
    let closed = false;
    function finish(captured) {
      if (closed) return;
      closed = true;
      observer.disconnect();
      unmount();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      resolve(owner.isConnected ? captured : null);
    }
    show();
    menu.focus({ preventScroll: true });
  });
}
