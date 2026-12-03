import { api } from "../../../scripts/api.js";
import { createAdoptedPlayer } from "./adopted-player.js";
import { previewFileStatus } from "./api.js";
import { el, icon, mountOverlay } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { t, uiLocale } from "./i18n.js";
import { parseMediaPath } from "./output-path.js";

export function takeFileRows(take, whole) {
  if (!take) return [];
  return [["Adopted take", take], ["Last whole render", whole]].filter(([, file]) => file);
}

const basename = ref => parseMediaPath(ref).path.split(/[\\/]/).pop();

const sameTake = (left, right) => Boolean(left?.take_id && left.take_id === right?.take_id);
const sameFile = (left, right) => Boolean(left?.filename && left.filename === right?.filename
  && (!left.take_id || !right.take_id || sameTake(left, right)));

export function renamedTake(item, current) {
  return sameTake(item, current) && item.filename !== current.filename;
}

export function takeFiles(take, whole) {
  const rows = takeFileRows(take, whole);
  if (!rows.length) return null;
  return el("dl", { class: "mmc-take-file-names" }, rows.map(([label, ref]) =>
    el("div", { class: "mmc-take-file" }, [
      el("dt", { text: t(label) }), el("dd", { text: basename(ref), title: parseMediaPath(ref).path }),
    ])));
}

function recordedDate(take) {
  const stamp = take?.created_at_ms;
  if (!Number.isFinite(stamp) || stamp <= 0) return t("Not recorded");
  const date = new Date(stamp);
  if (!Number.isFinite(date.getTime())) return t("Not recorded");
  return new Intl.DateTimeFormat(uiLocale(), { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function duration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return t("Not recorded");
  if (ms < 60_000) return t("{value} s", { value: new Intl.NumberFormat(uiLocale(),
    { maximumFractionDigits: 1 }).format(ms / 1000) });
  const seconds = Math.round(ms / 1000);
  const mm = String(Math.floor(seconds / 60) % 60).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${mm}:${ss}` : `${mm}:${ss}`;
}

function takeDetails(take) {
  const unknown = t("Not recorded");
  const frameSize = take.width > 0 && take.height > 0 ? `${take.width} × ${take.height}` : unknown;
  const cardAtGeneration = Number.isInteger(take.generated_card_number) && take.generated_card_number > 0
    ? String(take.generated_card_number) : unknown;
  const rows = [
    ["Created", recordedDate(take)], ["Generated card", cardAtGeneration],
    ["Card generation time", duration(take.generation_ms)],
    ["Total render time", duration(take.run_total_scope === "execution_run" ? take.run_total_ms : take.whole_render_ms)],
    ["Video duration", duration(Number(take.duration_s) * 1000)], ["Resolution", frameSize],
    ["Seed", Number.isSafeInteger(take.seed) ? String(take.seed) : unknown],
  ];
  if (Number.isSafeInteger(take.final_seed)) rows.push(["Final seed", String(take.final_seed)]);
  return el("dl", { class: "mmc-take-details" }, rows.map(([key, value]) => el("div", {}, [
    el("dt", { text: t(key) }), el("dd", { text: value }),
  ])));
}

function openRecordedPrompt(item, returnFocus, onClose) {
  const title = t("What the model reads");
  const close = () => { unmount(); onClose(); if (returnFocus.isConnected) returnFocus.focus(); };
  const dismiss = el("button", { class: "mmc-close", type: "button", "aria-label": t("Close"), onclick: close }, [icon("close")]);
  const overlay = el("div", { class: "mmc-overlay mmc-take-history-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [
    el("section", { class: "mmc-modal mmc-take-model-prompt", role: "dialog", "aria-modal": "true", "aria-label": title }, [
      el("div", { class: "mmc-modal-head" }, [el("strong", { text: title }), dismiss]),
      el("div", { class: "mmc-take-model-prompt-body" }, [
        el("span", { class: "mmc-card-take-date", text: basename(item.filename) }),
        el("pre", { text: item.model_prompt }),
      ]),
    ]),
  ]);
  const unmount = mountOverlay(overlay, close);
  dismiss.focus();
  return close;
}

async function library(project, card, signal) {
  const query = card ? "?" + new URLSearchParams({ card }) : "";
  const response = await api.fetchApi(`/continuity/projects/${encodeURIComponent(project)}/card-takes${query}`,
    { cache: "no-store", signal });
  if (!response.ok) throw new Error(t("Could not load take history."));
  return response.json();
}

export function watchWholeRender(project, update) {
  if (!project) return () => {};
  let request;
  const refresh = () => {
    request?.abort();
    const current = request = new AbortController();
    library(project, null, current.signal).then(({ whole }) => {
      if (!current.signal.aborted) update(whole || null);
    }).catch(() => {});
  };
  const finished = event => { if (event.detail?.output?.mmc_video?.length) refresh(); };
  api.addEventListener("executed", finished);
  refresh();
  return () => { request?.abort(); api.removeEventListener("executed", finished); };
}

export function openTakeHistory({ project, card, current, canAdopt, onAdopt, anchor }) {
  const request = new AbortController();
  const active = () => !request.signal.aborted;
  let selected, player, closePrompt, busy = false;
  const close = () => {
    if (!active()) return;
    closePrompt?.();
    request.abort(); player?.destroy(); unmount();
    if (anchor?.isConnected) anchor.focus?.();
  };
  const list = el("div", { class: "mmc-card-takes-list", role: "group", "aria-label": t("Take history") });
  const preview = el("div", { class: "mmc-card-takes-preview" });
  const details = el("div", { class: "mmc-card-takes-details" });
  const status = el("span", { role: "status", text: t("Loading…") });
  const prompt = el("button", { class: "mmc-pill", type: "button", text: t("What the model reads"),
    disabled: true, onclick: () => {
      if (!selected?.model_prompt || closePrompt) return;
      closePrompt = openRecordedPrompt(selected, prompt, () => { closePrompt = null; });
    } });
  const adopt = el("button", { class: "mmc-pill mmc-project-primary", type: "button", disabled: true,
    text: t("Adopt selected take"), onclick: async () => {
      if (busy || !selected || !canAdopt(selected) || sameFile(selected, current())) return;
      const wanted = selected;
      const wasRenamed = renamedTake(wanted, current());
      busy = true; adopt.disabled = true;
      try {
        if (wasRenamed) {
          const { takes } = await library(project, card, request.signal);
          if (!takes?.some(item => item.filename === wanted.filename && sameTake(item, wanted))) {
            throw new Error(t("This take is unavailable."));
          }
        }
        const state = await previewFileStatus(wanted.filename, { signal: request.signal });
        if (!active()) return;
        if (state.missing || state.network) throw new Error(t("This take is unavailable."));
        if (selected !== wanted || !canAdopt(wanted) || sameFile(wanted, current())
            || wasRenamed !== renamedTake(wanted, current())) return;
        const { model_prompt, created_at_ms, whole_render_ms, ...take } = wanted;
        if (onAdopt(structuredClone(take))) close();
      } catch (error) { if (active()) status.textContent = error.message; }
      finally { busy = false; if (active()) buttonState(); }
    } });
  const buttonState = () => {
    const live = current();
    adopt.textContent = t(renamedTake(selected, live) ? "Relink take" : "Adopt selected take");
    adopt.disabled = busy || !selected || !canAdopt(selected) || sameFile(selected, live);
    prompt.disabled = !selected?.model_prompt;
    prompt.title = prompt.disabled ? t("No recorded model prompt for this take.") : "";
  };
  function choose(item, motion = false) {
    selected = item;
    player?.destroy();
    const start = Number(item?.trim?.start) || 0;
    const end = Number(item?.trim?.end ?? item?.duration_s);
    player = item && createAdoptedPlayer([{ filename: item.filename, segment: item.generated_card_number ?? 1, start, duration: end - start,
      crop: item.crop, sound: item.has_audio !== false }], { onError: () => { status.textContent = t("This take is unavailable."); } });
    preview.replaceChildren(...(player ? [player.root] : []));
    details.replaceChildren(...(item ? [takeDetails(item)] : []));
    for (const button of list.children) button.setAttribute("aria-pressed", String(button.dataset.file === item?.filename));
    if (item && !canAdopt(item) && !sameFile(item, current())) {
      status.textContent = t("Unlock this card and use the same generation group to adopt this take.");
    } else if (item) status.textContent = "";
    buttonState();
    if (motion) revealContent(preview.parentElement);
  }
  const dismiss = el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"), onclick: close }, [icon("close")]);
  const panel = el("div", { class: "mmc-modal mmc-card-takes-panel", role: "dialog", "aria-modal": "true",
    "aria-label": t("Take history") }, [
    el("div", { class: "mmc-modal-head" }, [el("strong", { text: t("Take history") }), dismiss]),
    el("div", { class: "mmc-card-takes-body" }, [list,
      el("div", { class: "mmc-card-take-selected" }, [preview, details,
        el("div", { class: "mmc-card-takes-foot" }, [status,
          el("div", { class: "mmc-card-takes-actions" }, [prompt, adopt])]),
      ]),
    ]),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-take-history-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [panel]);
  const unmount = mountOverlay(overlay, close);
  dismiss.focus();
  library(project, card, request.signal).then(({ takes }) => {
    if (!active()) return;
    const live = current();
    const found = new Map((takes || []).map(item => [item.filename, item]));
    let adopted;
    if (live?.filename) {
      const exact = found.get(live.filename);
      const recovered = sameFile(exact, live) ? exact : [...found.values()].find(item => sameTake(item, live));
      if (recovered || !exact) {
        adopted = { ...recovered, ...live, filename: recovered?.filename ?? live.filename };
        found.set(adopted.filename, adopted);
      }
    }
    const items = [...found.values()];
    for (const item of items) list.append(el("button", { type: "button", class: "mmc-pill", "data-file": item.filename,
      title: parseMediaPath(item.filename).path, onclick: () => choose(item, selected !== item) }, [
        el("span", { class: "mmc-card-take-file", text: basename(item.filename) }),
        el("span", { class: "mmc-card-take-date", text: recordedDate(item) }),
        item === adopted ? el("span", { class: "mmc-card-take-adopted", text: t("Adopted take") }) : null,
      ]));
    status.textContent = items.length ? "" : t("No generated takes for this card.");
    choose(adopted || items[0]);
  }).catch(error => { if (active()) status.textContent = error.message; });
  return close;
}
