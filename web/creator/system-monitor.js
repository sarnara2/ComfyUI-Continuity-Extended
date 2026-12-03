import { api } from "../../../scripts/api.js";
import { uiSetting } from "./api.js";
import { el } from "./dom.js";
import { t, uiLocale } from "./i18n.js";
import { SYSTEM_MONITOR_DEFAULTS, SYSTEM_MONITOR_FIELDS, SYSTEM_MONITOR_INTERVALS } from "./monitor-preferences.js";

const REQUEST_TIMEOUT = 4000;
const FAILURE_DELAY = 3000;
const GIB = 1024 ** 3;
const LABELS = { cpu: "CPU", ram: "RAM", gpu: "", vram: "VRAM", temperature: "Temp", power: "Power" };
const GPU_FIELDS = new Set(["gpu", "vram", "temperature", "power"]);
const clients = new Set();
let profile = SYSTEM_MONITOR_DEFAULTS;
let timer = null;
let request = null;
let lastStarted = -Infinity;
let snapshot = null;
let failed = false;

function hasVisibleClient() {
  return document.visibilityState !== "hidden" && [...clients].some(client => client.visible());
}

function schedule() {
  clearTimeout(timer);
  timer = null;
  if (!hasVisibleClient()) {
    request?.abort();
    return;
  }
  if (request) return;
  const interval = SYSTEM_MONITOR_INTERVALS.includes(profile.interval) ? profile.interval : SYSTEM_MONITOR_DEFAULTS.interval;
  const delay = failed ? Math.max(interval * 1000, FAILURE_DELAY) : interval * 1000;
  timer = setTimeout(capture, Math.max(0, lastStarted + delay - performance.now()));
}

async function capture() {
  timer = null;
  if (request || !hasVisibleClient()) return;
  const controller = request = new AbortController();
  lastStarted = performance.now();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT);
  try {
    const response = await api.fetchApi("/continuity/system-monitor", { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error("Unavailable performance metrics");
    const data = await response.json();
    if (!Array.isArray(data?.gpus)) throw new Error("Invalid performance metrics");
    if (!controller.signal.aborted) {
      snapshot = data;
      failed = false;
    }
  } catch {
    if (timedOut || !controller.signal.aborted) failed = true;
  } finally {
    clearTimeout(timeout);
    request = null;
    if (timedOut || !controller.signal.aborted) {
      for (const client of clients) client.paint();
    }
    schedule();
  }
}

function changeSettings() {
  profile = { ...SYSTEM_MONITOR_DEFAULTS, ...uiSetting("system_monitor", null) };
  for (const client of clients) client.paint();
  schedule();
}

function number(value) {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function percentage(value) {
  const level = number(value);
  return { text: level === null ? "—" : Math.round(Math.min(100, level)) + "%", level };
}

function memory(used, total) {
  const size = number(used), capacity = number(total);
  if (size === null) return { text: "—" };
  const format = bytes => new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 1 }).format(bytes / GIB);
  const text = capacity > 0 ? format(size) + "/" + format(capacity) : format(size);
  return { text: text + " GiB", level: capacity > 0 ? size / capacity * 100 : null };
}

function measurement(value, unit) {
  const amount = number(value);
  return { text: amount === null ? "—" : Math.round(amount) + unit };
}

function groupsFor(fields) {
  const values = failed ? null : snapshot;
  const cpu = values?.cpu_percent;
  const ram = values?.ram;
  const groups = [];
  const system = fields.filter(([key]) => !GPU_FIELDS.has(key));
  if (system.length) groups.push({ fields: system, metrics: {
    cpu: percentage(cpu), ram: memory(ram?.used_bytes, ram?.total_bytes),
  } });
  const gpuFields = fields.filter(([key]) => GPU_FIELDS.has(key));
  if (!gpuFields.length) return { groups, gpuMissing: false };
  for (const device of snapshot?.gpus ?? []) {
    if (!Number.isInteger(device?.index) || device.index < 0) continue;
    const gpu = values ? device : null;
    const label = "GPU " + device.index;
    groups.push({ label, name: device.name || label, index: device.index, id: device.id,
      fields: gpuFields, metrics: {
        gpu: percentage(gpu?.utilization_percent),
        vram: memory(gpu?.vram_used_bytes, gpu?.vram_total_bytes),
        temperature: measurement(gpu?.temperature_c, "°C"),
        power: measurement(gpu?.power_w, " W"),
      },
    });
  }
  return { groups, gpuMissing: !groups.some(group => group.index !== undefined) };
}

/** One dock footer, sharing an on-demand poll with any other visible footer. */
export function createSystemMonitor() {
  const root = el("div", { class: "mmc-system-monitor", role: "group", hidden: true });
  const note = el("span", { class: "mmc-system-monitor-note", hidden: true });
  let observer = null;
  let intersecting = false;
  let layout = null;
  let rows = [];

  function paint() {
    const fields = SYSTEM_MONITOR_FIELDS.filter(([key]) => profile[key] === true);
    root.hidden = !profile.enabled || !fields.length;
    if (root.hidden) return;
    root.dataset.style = profile.style === "numbers" ? "numbers" : "bars";
    root.setAttribute("aria-label", t("System monitor"));
    const { groups, gpuMissing } = groupsFor(fields);
    const key = JSON.stringify([uiLocale(), fields, groups.map(group => [group.id, group.label, group.name])]);
    if (layout !== key) {
      layout = key;
      rows = [];
      const blocks = groups.map(group => {
        const metrics = group.fields.map(([field, name]) => {
          const value = el("span", { class: "mmc-system-monitor-value" });
          const meter = el("span", { class: "mmc-system-monitor-metric", "data-monitor-metric": field, title: t(name) }, [
            LABELS[field] ? el("span", { class: "mmc-system-monitor-label", text: t(LABELS[field]) }) : null,
            value,
          ]);
          rows.push({ meter, value, field });
          return meter;
        });
        return el("div", {
          class: "mmc-system-monitor-group", "data-monitor-gpu": group.index,
          role: group.label ? "group" : undefined,
          "aria-label": group.label && (group.label + " · " + group.name),
          title: group.name,
        }, [
          group.label ? el("span", { class: "mmc-system-monitor-device", text: group.label }) : null,
          ...metrics,
        ]);
      });
      root.replaceChildren(...blocks, note);
    }
    let index = 0;
    for (const group of groups) {
      for (const [field] of group.fields) {
        const { meter, value } = rows[index++];
        const { text, level } = group.metrics[field];
        if (value.textContent !== text) value.textContent = text;
        meter.style.setProperty("--mmc-monitor-fill", Number.isFinite(level) ? Math.max(0, Math.min(100, level)) + "%" : "0%");
      }
    }
    const status = failed ? "Performance metrics unavailable"
      : gpuMissing ? (snapshot ? "GPU metrics unavailable" : "Loading…") : "";
    note.hidden = !status;
    const label = status ? t(status) : "";
    if (note.textContent !== label) note.textContent = label;
  }

  const client = {
    paint,
    visible: () => !root.hidden && root.isConnected && (observer ? intersecting : root.getClientRects().length > 0),
  };
  return {
    root,
    start() {
      if (clients.has(client)) return;
      if (!clients.size) {
        document.addEventListener("visibilitychange", schedule);
        document.addEventListener("continuity-settings-changed", changeSettings);
      }
      if (typeof IntersectionObserver === "function") {
        observer = new IntersectionObserver(entries => {
          intersecting = entries.at(-1)?.isIntersecting === true;
          schedule();
        });
        observer.observe(root);
      }
      clients.add(client);
      changeSettings();
    },
    destroy() {
      if (!clients.delete(client)) return;
      observer?.disconnect();
      observer = null;
      intersecting = false;
      if (!clients.size) {
        document.removeEventListener("visibilitychange", schedule);
        document.removeEventListener("continuity-settings-changed", changeSettings);
        snapshot = null;
        failed = false;
        lastStarted = -Infinity;
      }
      schedule();
    },
  };
}
