// Folder cards use cached stills, never video players. Summaries describe only
// direct children: navigating a large grant must not recursively scan its tree.
import { el, icon } from "./dom.js";
import { stillUrl, listExternalFolderSummaries } from "./api.js";
import { t } from "./i18n.js";

const BATCH = 12;
const CACHE_MS = 15000;
const KIND_NAMES = { image: "Images", video: "Videos", audio: "Audio", refmods: "RefMod" };

export function folderCountLabels(summary) {
  return Object.entries(KIND_NAMES).flatMap(([kind, label]) => {
    const count = Number(summary?.counts?.[kind]);
    return Number.isSafeInteger(count) && count > 0 ? [`${t(label)} ${count.toLocaleString()}`] : [];
  });
}

export function folderPreviewTile(folder, onOpen) {
  const fallback = icon("folder", 32);
  const art = el("span", { class: "mmc-folder-preview-art", "aria-hidden": true }, [fallback]);
  const counts = el("span", { class: "mmc-folder-preview-counts", text: t("Loading…") });
  const openLabel = t("Open folder {name}", { name: folder.name });
  const node = el("button", { type: "button", class: "mmc-picker-folder mmc-folder-preview",
    title: openLabel, "aria-label": openLabel, onclick: onOpen }, [art,
    el("span", { class: "mmc-folder-preview-info" }, [
      el("span", { class: "mmc-picker-folder-name", text: folder.name }), counts,
      el("span", { class: "mmc-folder-preview-scope", text: t("Files in this folder") }),
    ]),
  ]);
  function apply(summary) {
    art.replaceChildren(fallback);
    const labels = folderCountLabels(summary);
    const text = summary?.unavailable ? t("Folder unavailable")
      : labels.length ? labels.join(" · ") : t("No supported files");
    counts.textContent = text;
    counts.title = summary?.truncated ? t("File scan limit reached; counts may be incomplete.") : "";
    if (summary?.truncated) counts.appendChild(el("span", { text: "+", "aria-hidden": true }));
    node.title = `${openLabel}\n${text}\n${t("Direct files only; subfolders are not included.")}`;
    node.setAttribute("aria-label", `${openLabel}. ${text}. ${t("Direct files only; subfolders are not included.")}`);
    const previews = (Array.isArray(summary?.previews) ? summary.previews : [])
      .filter((asset) => asset?.kind === "image" || asset?.kind === "video").slice(0, 3);
    for (const [index, asset] of previews.entries()) {
      const url = stillUrl(asset);
      if (!url) continue;
      const frame = el("span", { class: `mmc-folder-preview-frame mmc-folder-preview-frame-${index}` }, [
        el("img", { src: url, loading: "lazy", decoding: "async", alt: "", draggable: "false",
          onerror: () => frame.remove() }),
        ...(asset.kind === "video" ? [el("span", { class: "mmc-folder-preview-video" }, [icon("video", 12)])] : []),
      ]);
      art.appendChild(frame);
    }
    if (previews.length) art.appendChild(el("span", { class: "mmc-folder-preview-badge" }, [icon("folder", 15)]));
  }
  return { node, apply };
}

/** One lazy, bounded request queue per visible grid. A disconnected/replaced
 * grid never paints or populates its cache after its request has completed. */
export class FolderPreviewLoader {
  constructor({ root, folder, cache = new Map(), request = listExternalFolderSummaries,
    Observer = globalThis.IntersectionObserver, now = Date.now }) {
    this.root = root; this.folder = folder; this.cache = cache;
    this.request = request; this.now = now; this.rows = new Map(); this.pending = new Map();
    this.closed = false; this.active = false; this.timer = null;
    this.observer = Observer ? new Observer((entries) => {
      for (const entry of entries) if (entry.isIntersecting) {
        const row = this.rows.get(entry.target);
        if (row) this.enqueue(row);
        this.observer.unobserve(entry.target);
      }
    }, { root, rootMargin: "160px 0px" }) : null;
  }

  watch(node, directory, apply) {
    if (this.closed) return;
    const row = { node, directory, apply };
    this.rows.set(node, row);
    if (this.observer) this.observer.observe(node);
    else this.enqueue(row);
  }

  current(row) { return !this.closed && this.root.contains(row.node); }

  enqueue(row) {
    if (!this.current(row)) return;
    const key = `${this.folder}:${row.directory}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < CACHE_MS) { row.apply(hit.summary); return; }
    this.pending.set(row.directory, row);
    this.schedule();
  }

  schedule() {
    if (this.closed || this.active || this.timer !== null || !this.pending.size) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 40);
  }

  async flush() {
    if (this.closed || this.active) return;
    const rows = [...this.pending.values()].filter((row) => this.current(row)).slice(0, BATCH);
    for (const [directory, row] of this.pending) if (!this.current(row)) this.pending.delete(directory);
    for (const row of rows) this.pending.delete(row.directory);
    if (!rows.length) return;
    this.active = true;
    try {
      const result = await this.request({ folder: this.folder, directories: rows.map((row) => row.directory) });
      if (this.closed) return;
      const summaries = new Map((Array.isArray(result?.folders) ? result.folders : [])
        .filter((entry) => entry && typeof entry.directory === "string").map((entry) => [entry.directory, entry]));
      for (const row of rows) {
        if (!this.current(row)) continue;
        const summary = summaries.get(row.directory) || { unavailable: true };
        this.cache.set(`${this.folder}:${row.directory}`, { at: this.now(), summary });
        while (this.cache.size > 256) this.cache.delete(this.cache.keys().next().value);
        row.apply(summary);
      }
    } catch {
      for (const row of rows) if (this.current(row)) row.apply({ unavailable: true });
    } finally {
      this.active = false;
      this.schedule();
    }
  }

  dispose() {
    this.closed = true; clearTimeout(this.timer); this.timer = null;
    this.observer?.disconnect(); this.rows.clear(); this.pending.clear();
  }
}
