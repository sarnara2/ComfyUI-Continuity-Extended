import { api } from "../../../scripts/api.js";
import { el, mountOverlay } from "./dom.js";
import { viewUrl, thumbUrl } from "./api.js";
import { t, watchUiLocale } from "./i18n.js";
import { parseMediaPath } from "./output-path.js";
import { galleryMediaUrl } from "./reference-gallery.js";

export const preparedReferenceKey = (answer) => answer?.prepared_key
  ?? (Array.isArray(answer) ? answer : answer?.tags ?? []).find(tag => tag.prepared_key)?.prepared_key;

const modelLabel = label => String(label ?? "").replace(/^<|>$/g, "");
const settingsKey = value => JSON.stringify(value ?? null, value && Object.keys(value).sort());
const sameSource = (left, right) => Boolean(left.filename) && left.filename === right.filename
  && settingsKey(left.crop) === settingsKey(right.crop) && settingsKey(left.trim) === settingsKey(right.trim);

function currentAliases(row, tags) {
  const binding = tags.find(tag => modelLabel(tag.label) === modelLabel(row.label));
  const handles = new Set(binding?.handles ?? []);
  for (const tag of tags) {
    if (!/^<?Subject\s+\d+>?$/.test(tag.label)) continue;
    if ((tag.assets ?? []).some(asset => sameSource(asset, row)))
      for (const handle of tag.handles ?? []) handles.add(handle);
  }
  return { ...row, handles: [...handles] };
}

function plannedRows(tags) {
  const rows = new Map();
  for (const tag of tags) for (const asset of tag.assets ?? []) {
    const key = JSON.stringify([modelLabel(tag.label), asset.kind, asset.filename,
      settingsKey(asset.crop), settingsKey(asset.trim)]);
    if (rows.has(key)) continue;
    rows.set(key, { ...asset, label: tag.label, handles: tag.handles ?? [], frames: [] });
  }
  return [...rows.values()];
}

const dimensions = (width, height) => Number.isFinite(width) && Number.isFinite(height)
  ? `${width} × ${height}` : null;
const cacheLabels = {
  memory: "Memory cache hit", disk: "Disk cache hit", encoded: "Encoded this time",
  not_used: "Cache not used", unknown: "Cache status unavailable",
};

/** Read preparation evidence only. This viewer never encodes a reference or
 *  writes prompt, translation, force-edit or generation state. */
export function openPreparedReferences({ key = null, tags = [], label = null, guide = null,
  returnFocus = null, onClose = null } = {}) {
  const previousFocus = document.activeElement;
  const controller = new AbortController();
  const owner = api.user;
  let closed = false, record = null, failed = false, rowIndex = 0, stopLocaleWatch = () => {};
  const samples = new Map();
  const planned = plannedRows(tags);
  const guideInput = !label && guide?.kind === "video" && guide.filename
    ? { ...guide, handles: guide.handle ? [guide.handle] : [] } : null;
  const contents = el("div", { class: "mmc-prepared-content" });
  const title = el("strong");
  const media = new Set();
  const ownedUrls = new Set();
  let mediaRequest = null;
  const stopMedia = () => {
    mediaRequest?.abort();
    for (const item of media) {
      item.pause(); item.removeAttribute("src"); item.load();
    }
    media.clear();
    for (const url of ownedUrls) URL.revokeObjectURL(url);
    ownedUrls.clear();
  };
  const close = () => {
    if (closed) return;
    if (document.fullscreenElement && overlay.contains(document.fullscreenElement))
      document.exitFullscreen?.().catch(() => {});
    closed = true; controller.abort(); stopLocaleWatch(); stopMedia(); unmount(); onClose?.();
    const focus = returnFocus?.isConnected ? returnFocus : previousFocus;
    if (focus?.isConnected) focus.focus?.({ preventScroll: true });
  };
  const closeButton = el("button", { class: "mmc-close", type: "button", text: "×", onclick: close });
  const dialog = el("div", { class: "mmc-modal mmc-prepared-dialog", role: "dialog",
    "aria-modal": true, tabindex: "-1" }, [
    el("div", { class: "mmc-modal-head" }, [title, closeButton]), contents,
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-prepared-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);
  const focusEdge = last => {
    const candidates = [...dialog.querySelectorAll("button:not(:disabled), select, video[controls], audio[controls], summary")]
      .filter(item => !item.closest("[hidden]") && item.getClientRects().length);
    (candidates[last ? candidates.length - 1 : 0] ?? dialog).focus();
  };
  dialog.prepend(el("span", { class: "mmc-prepared-focus-guard", tabindex: "0", onfocus: () => focusEdge(true) }));
  dialog.append(el("span", { class: "mmc-prepared-focus-guard", tabindex: "0", onfocus: () => focusEdge(false) }));
  const unmount = mountOverlay(overlay, () => {
    if (document.fullscreenElement && overlay.contains(document.fullscreenElement)) {
      document.exitFullscreen?.().catch(() => {}); return;
    }
    close();
  });

  const message = key => el("p", { class: "mmc-prepared-note", text: t(key) });
  function originalView(row) {
    const stage = el("div", { class: "mmc-prepared-media" });
    if (!row.filename) {
      stage.append(message("The source is generated by an earlier pass and is not available in this preview."));
      return stage;
    }
    const filename = String(row.filename);
    if (!filename.startsWith("refmod:") && /\.safetensors$/i.test(parseMediaPath(filename).path)) {
      stage.append(message("This reference contains saved latent data; no original media file is available here."));
      return stage;
    }
    const saved = tags.flatMap(tag => tag.assets ?? []).find(asset => sameSource(asset, row));
    const audio = row !== guideInput && (row.kind === "audio" || row.track === "sound" || saved?.track === "sound");
    const kind = audio ? "audio" : row.kind ?? saved?.kind;
    const refmod = filename.startsWith("refmod:");
    const playable = !refmod && (kind === "audio" || kind === "video");
    const url = refmod ? thumbUrl(row.filename) : viewUrl(row.filename);
    const signedGuide = row === guideInput && Boolean(owner && owner !== "default" && filename.startsWith("project-ref:"));
    const item = playable
      ? el(kind === "audio" ? "audio" : "video", { controls: true, muted: true,
          playsinline: true, preload: "metadata", src: signedGuide ? null : url })
      : el("img", { src: url, alt: row.filename, loading: "lazy" });
    if (playable) { item.muted = true; media.add(item); }
    const error = message("Preview unavailable. The file may be missing, or this browser may not support its format.");
    error.hidden = true;
    item.onerror = () => { if (!closed) error.hidden = false; };
    stage.append(item, error);
    if (signedGuide) {
      const request = mediaRequest = new AbortController();
      const current = () => !closed && api.user === owner && mediaRequest === request;
      galleryMediaUrl(url, filename, owner, request, ownedUrls, current).then(source => {
        if (source && current()) item.src = source;
      }).catch(() => {
        if (current()) error.hidden = false;
      });
    }
    return stage;
  }

  function actualView(row, prepared) {
    const stage = el("div", { class: "mmc-prepared-media" });
    if (!prepared) {
      stage.append(message("No preparation record for these inputs. Only the current reference plan is shown."));
      return stage;
    }
    const frames = (row.frames ?? []).filter(frame =>
      typeof frame.url === "string" && frame.url.startsWith(`/continuity/reference-inputs/${key}/`));
    if (!frames.length) {
      stage.append(message(row.kind === "audio"
        ? "Audio preparation is recorded as metadata; no audio playback copy is stored here."
        : "No RGB sample was recorded for this reference. See its preparation details."));
      return stage;
    }
    const identity = `${row.label}:${row.filename ?? ""}`;
    let selected = Math.min(samples.get(identity) ?? 0, frames.length - 1);
    const image = el("img", { alt: row.label, loading: "lazy" });
    const error = message("The recorded preview file is unavailable. The preparation details are still shown.");
    error.hidden = true;
    image.onerror = () => { if (!closed) error.hidden = false; };
    const show = index => {
      selected = index; samples.set(identity, index); error.hidden = true;
      image.src = api.apiURL(frames[index].url);
    };
    stage.append(image, error);
    if (frames.length > 1) {
      const select = el("select", { class: "mmc-prepared-select", "aria-label": t("Recorded sample"),
        onchange: event => show(Number(event.target.value)) }, frames.map((frame, index) =>
        el("option", { value: index, text: Number.isFinite(frame.time)
          ? t("Sample {n} · {time} s", { n: index + 1, time: frame.time.toFixed(3) })
          : t("Sample {n}", { n: index + 1 }) })));
      select.value = String(selected);
      stage.append(select);
    }
    if (row.total_frames > frames.length) stage.append(el("p", { class: "mmc-prepared-note",
      text: t("Showing {shown} of {total} prepared samples.", { shown: frames.length, total: row.total_frames }) }));
    show(selected);
    return stage;
  }

  function details(row, prepared) {
    const list = el("dl", { class: "mmc-prepared-details-list" });
    const add = (key, value) => {
      if (value == null || value === "") return;
      list.append(el("dt", { text: t(key) }), el("dd", { text: String(value) }));
    };
    add("Source file", row.filename);
    add("Saved RefMod", row.refmod);
    add("Source dimensions", dimensions(row.source_width, row.source_height));
    if (prepared) {
      add("Prepared image dimensions", dimensions(row.width, row.height));
      const latent = dimensions(row.latent_width, row.latent_height);
      add("VAE latent dimensions", latent && `${latent}${Number.isFinite(row.latent_frames) ? ` × ${row.latent_frames}` : ""}`);
      add("Reference tokens", row.reference_tokens);
      add("Cache", t(cacheLabels[row.cache] ?? cacheLabels.unknown));
    }
    add("Reference size", row.ref_size);
    add("Crop", row.crop && JSON.stringify(row.crop));
    add("Trim", row.trim && JSON.stringify(row.trim));
    return el("details", { class: "mmc-prepared-details" }, [
      el("summary", { text: t("Preparation details") }), list,
    ]);
  }

  function render() {
    if (closed) return;
    stopMedia(); contents.replaceChildren();
    title.textContent = t("Prepared references"); dialog.setAttribute("aria-label", title.textContent);
    closeButton.title = t("Close"); closeButton.setAttribute("aria-label", t("Close"));
    if (!record && !failed) { contents.append(message("Loading prepared references…")); return; }
    const prepared = record?.status === "prepared";
    let rows = prepared ? (record.rows ?? []).map(row => currentAliases(row, tags)) : record?.planned ?? planned;
    if (label) {
      const binding = tags.find(tag => tag.label === label);
      const handles = new Set(binding?.handles ?? []);
      const exact = rows.filter(row => modelLabel(row.label) === modelLabel(label));
      rows = exact.length ? exact : rows.filter(row => (binding?.assets ?? []).some(asset => sameSource(asset, row))
        || (row.handles ?? []).some(handle => handles.has(handle)));
    }
    if (guideInput) rows = [guideInput, ...rows];
    rowIndex = Math.min(rowIndex, Math.max(0, rows.length - 1));
    const status = el("div", { class: "mmc-prepared-status", "data-status": prepared ? "prepared" : "planned",
      role: "status" }, [
      el("strong", { text: t(prepared ? "Last reference preparation" : "Not prepared") }),
      prepared && Number.isFinite(record.created_at) && el("span", {
        text: new Date(record.created_at * 1000).toLocaleString() }),
      prepared && el("span", { text: [record.mode, dimensions(record.width, record.height)].filter(Boolean).join(" · ") }),
      el("p", { text: t(prepared
        ? "Recorded when these references were last prepared. This does not confirm that sampling or rendering finished."
        : "No preparation record for these inputs. Only the current reference plan is shown.") }),
    ]);
    contents.append(status);
    if (failed) contents.append(message("Could not load the preparation record. The current reference plan is shown."));
    contents.append(message("Opening this viewer never encodes references or starts generation."));
    if (!rows.length) { contents.append(message("No references are available for this view.")); return; }
    const select = el("select", { class: "mmc-prepared-select", "aria-label": t("Reference"),
      onchange: event => {
        rowIndex = Number(event.target.value); render();
        contents.querySelector(".mmc-prepared-select")?.focus({ preventScroll: true });
      } }, rows.map((row, index) =>
      el("option", { value: index,
        text: [row === guideInput ? t("BFS guide") : row.label,
          ...(row.handles ?? []).map(handle => `@${handle}`), row.filename].filter(Boolean).join(" · ") })));
    select.value = String(rowIndex);
    contents.append(select);
    const row = rows[rowIndex];
    const guided = row === guideInput;
    const handles = el("div", { class: "mmc-prepared-handles", "data-input-role": guided ? "aligned-guide" : null }, [
      el("strong", { text: guided ? t("BFS guide") : row.label }),
      ...(row.handles ?? []).map(handle => el("span", { class: "mmc-pill", text: `@${handle}` })),
    ]);
    const pair = el("div", { class: "mmc-prepared-pair" }, [
      el("section", {}, [el("h3", { text: t("Source file") }), originalView(row)]),
      el("section", {}, [el("h3", { text: t(!guided && prepared ? "Actual prepared sample" : "Reference plan") }),
        guided ? message("Frame-aligned video input") : actualView(row, prepared)]),
    ]);
    contents.append(handles, pair);
    contents.append(message("The source file is shown without the configured crop or trim."));
    if (prepared && !guided) contents.append(message("RGB samples are reduced for display. Image-encoder processing is not reconstructed; VAE dimensions are listed separately."));
    contents.append(details(row, prepared && !guided));
  }

  async function load() {
    if (!key) { record = { status: "not_prepared", rows: [] }; render(); return; }
    try {
      const response = await api.fetchApi(`/continuity/reference-inputs/${encodeURIComponent(key)}`,
        { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const answer = await response.json();
      if (closed) return;
      record = answer; render();
    } catch (error) {
      if (closed || error.name === "AbortError") return;
      failed = true; render();
    }
  }
  stopLocaleWatch = watchUiLocale({ refreshLocale: render });
  render(); load(); closeButton.focus({ preventScroll: true });
  return close;
}
