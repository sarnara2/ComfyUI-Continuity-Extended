// One VSA form for Rendering settings and the sampler-row shortcut.
// Values belong to this ComfyUI, never to a card or its sampling snapshot.
import { el, icon, dismissable, placeNear, closeOwnedPopovers } from "./dom.js";
import { openChoicePopover } from "./pills.js";
import { uiSetting, settingsPrimed, primeSettings, patchSettings, loadSettings, noteSettings, listLoraNames } from "./api.js";
import { localizeDiagnostic } from "./server-messages.js";
import { t } from "./i18n.js";
import { restrictionNote } from "./option-notes.js";

export const VSA_HELP = "VSA reduces video attention work and may affect quality. Text, audio and reference attention stay dense. Off keeps your settings without applying VSA.";
export function vsaHelp() {
  return el("div", { class: "mmc-vsa-help" }, [
    el("p", { class: "mmc-vsa-note", text: t(VSA_HELP) }),
    restrictionNote(t("Requires trained VSA gates, CUDA with BF16 compute, and a compatible ComfyUI / Sol-Attn backend.")),
    restrictionNote(t("Cannot be combined with Raylight, VDN, Sage, SLA, FirstBlockCache or Spectrum. Use default or Kitchen attention.")),
  ]);
}
const SHARED = "Shared with Settings → Rendering. Applies to all H3 nodes in this ComfyUI.";
const SAVE_FAILED = "Could not save VSA settings. The last saved values were restored.";
const DEFAULTS = Object.freeze({ enabled: false, gate: "", keep_percent: 10,
  start_percent: 0.2, end_percent: 1, min_tokens: 12288, dense_blocks: "" });
const configOf = value => ({ ...DEFAULTS, ...(value && typeof value === "object" ? value : {}) });
const sharedConfig = () => configOf(uiSetting("h3_vsa", {}));
const forms = new Set();
function visitLive(collection, visit) {
  for (const record of collection) {
    const node = record.ref.deref();
    if (!node || (record.seen && !node.isConnected)) { collection.delete(record); continue; }
    if (node.isConnected) record.seen = true;
    visit(node);
  }
}
function refreshForms(readShared = false) {
  visitLive(forms, form => form.refresh(readShared));
}

/** onChange receives the complete VSA block. Undefined is a normal success
 *  return (Settings.set uses it); only a thrown error is handled here. */
export function vsaControls({ config, onChange, onError, disabled = false, details = true }) {
  let current = configOf(config), pending = false, gateChoice = null, gateWatch = null;
  const root = el("div", { class: "mmc-vsa-controls" });
  const report = error => onError?.(localizeDiagnostic(error));
  const disposeChoice = () => { gateWatch?.disconnect(); gateWatch = null; gateChoice?.close(); gateChoice = null; };
  root.dispose = disposeChoice;
  root.refresh = (readShared = false) => { if (readShared) current = sharedConfig(); draw(); };
  const write = async (key, value) => {
    if (disabled || pending || saving) return;
    const before = current;
    current = { ...current, [key]: value };
    pending = true;
    draw();
    try { await onChange?.({ ...current }, { key, value }); }
    catch (error) { current = before; report(error); }
    finally { pending = false; if (root.isConnected) draw(); }
  };
  const row = (name, control, { wide = false, note = "", restriction = false } = {}) => el("div", {
    class: `mmc-vsa-field${wide ? " mmc-vsa-wide" : ""}`,
  }, [el("span", { class: "mmc-vsa-label", text: t(name) }), control,
    ...(note ? [restriction ? restrictionNote(t(note), { class: "mmc-vsa-note" })
      : el("div", { class: "mmc-vsa-note", text: t(note) })] : [])]);
  function number(key, name, min, max, step, percent = false) {
    return row(name, el("input", { type: "number", min, max, step,
      value: percent ? current[key] * 100 : current[key], disabled: disabled || pending || saving,
      "aria-label": t(name), "data-vsa-key": key,
      onchange: event => {
        const field = event.target, value = Number(field.value);
        if (!field.value.trim() || !Number.isFinite(value) || value < min || value > max) {
          field.reportValidity?.(); field.value = String(percent ? current[key] * 100 : current[key]); return;
        }
        write(key, percent ? value / 100 : value);
      },
    }));
  }
  function draw() {
    disposeChoice();
    const choices = el("div", { class: "mmc-vsa-switch", role: "group", "aria-label": t("VSA · experimental") },
      [false, true].map(value => el("button", { class: "mmc-pill", type: "button",
        text: t(value ? "On" : "Off"), "aria-pressed": current.enabled === value,
        disabled: disabled || pending || saving, "data-vsa-key": "enabled", onclick: () => write("enabled", value),
      })));
    const fields = [row("VSA · experimental", choices, { wide: true })];
    if (details || current.enabled) {
      const modelGate = t("Gate included in the model");
      fields.push(row("VSA gate weights", el("button", { class: "mmc-pill mmc-vsa-gate", type: "button",
        text: current.gate || modelGate, title: current.gate || modelGate,
        disabled: disabled || pending || saving, "data-vsa-key": "gate",
        onclick: async event => {
          const anchor = event.currentTarget;
          anchor.disabled = true;
          try {
            const names = await listLoraNames();
            if (!anchor.isConnected || !root.isConnected) return;
            gateChoice = openChoicePopover(anchor, { title: t("VSA gate weights"), find: true,
              options: [modelGate, ...names], value: current.gate || modelGate,
              onPick: name => write("gate", name === modelGate ? "" : name),
            });
            // The nested list is portaled; dispose it if Settings redraws its
            // owning row, or if the list closes itself after a selection.
            gateWatch = new MutationObserver(() => {
              if (!anchor.isConnected || !gateChoice?.open()) disposeChoice();
            });
            gateWatch.observe(document.body, { childList: true, subtree: true });
          } catch (error) { report(error); }
          finally { if (anchor.isConnected) anchor.disabled = disabled || pending || saving; }
        },
      }), { wide: true, restriction: true, note: "Choose VSA gate weights, not a normal LoRA. Leave empty only if the checkpoint already contains compatible gates." }),
      number("keep_percent", "Keep video attention (%)", 0.5, 95, 0.5),
      number("min_tokens", "Minimum tokens", 0, 1048576, 256),
      number("start_percent", "Start of denoising (%)", 0, 100, 1, true),
      number("end_percent", "End of denoising (%)", 0, 100, 1, true),
      row("Keep dense blocks", el("input", { type: "text", value: current.dense_blocks,
        placeholder: t("Optional block indices, e.g. 0, 1, 49"), "aria-label": t("Keep dense blocks"),
        disabled: disabled || pending || saving, "data-vsa-key": "dense_blocks",
        onchange: event => write("dense_blocks", event.target.value),
      }), { wide: true }));
    }
    root.replaceChildren(...fields);
  }
  draw();
  forms.add({ ref: new WeakRef(root), seen: false });
  return root;
}

// One subscription for every live pill. Weak references never keep a replaced
// node body alive; old registrations are pruned on writes and the next draw.
const pills = new Set();
let watching = false, active = null, saving = false, pendingSaves = 0, saveTail = Promise.resolve();
let saveProblem = "";
let shownConfig = JSON.stringify(sharedConfig());
const label = () => t(sharedConfig().enabled ? "VSA on" : "VSA off");
function refreshPills() {
  visitLive(pills, pill => {
    pill.classList.toggle("accel-on", sharedConfig().enabled === true);
    pill.querySelector("span").textContent = label();
    pill.title = `${t("VSA · experimental")} · ${t(SHARED)}`;
  });
}
function watchSharedSettings() {
  if (watching) return;
  watching = true;
  document.addEventListener("continuity-settings-changed", () => {
    refreshPills();
    const next = JSON.stringify(sharedConfig());
    if (next !== shownConfig) {
      shownConfig = next;
      refreshForms(true);
      if (active?.pop.isConnected) active.render();
    }
  });
}
function readySettings() {
  return new Promise(resolve => primeSettings(resolve)).then(async () => {
    if (!settingsPrimed()) noteSettings(await loadSettings());
  });
}

export function persistVsa(nextConfig, change) {
  const snapshot = sharedConfig();
  const patch = change && Object.hasOwn(DEFAULTS, change.key) ? { [change.key]: change.value }
    : Object.fromEntries(Object.entries(configOf(nextConfig)).filter(([key, value]) => value !== snapshot[key]));
  pendingSaves++; saving = true; saveProblem = ""; refreshForms();
  // Merge at execution time, after the preceding save has settled. A second
  // field never replaces a newer value from the full Settings page.
  const work = saveTail.then(async () => {
    await readySettings();
    saveProblem = "";
    const ok = await patchSettings({ h3_vsa: patch });
    if (!ok) {
      try { noteSettings(await loadSettings()); } catch { /* api already rolled back */ }
      throw new Error(t(SAVE_FAILED));
    }
  });
  const settled = work.catch(error => {
    saveProblem = localizeDiagnostic(error);
    throw error;
  }).finally(() => {
    pendingSaves--; saving = pendingSaves > 0;
    refreshForms(true); refreshPills(); active?.render();
  });
  saveTail = settled.catch(() => {});
  return settled;
}

function openVsa(anchor) {
  if (!anchor.isConnected) return;
  if (active?.anchor === anchor) { active.close(); return; }
  active?.close();
  let closed = false, loaded = settingsPrimed(), problem = "", form = null;
  const pop = el("div", { class: "mmc-pop mmc-vsa-pop", "data-capture-wheel": "true", role: "dialog", "aria-label": t("VSA · experimental") });
  const header = el("div", { class: "mmc-vsa-header" }, [
    el("strong", { text: t("VSA · experimental") }),
    el("button", { class: "mmc-close", type: "button", "aria-label": t("Close"), onclick: () => session.close() }, [icon("x", 16)]),
  ]);
  const body = el("div", { class: "mmc-vsa-pop-body" });
  pop.append(header, el("p", { class: "mmc-vsa-shared", text: t(SHARED) }), body,
    vsaHelp());
  const session = { anchor, pop, close: () => {}, render: () => {
    if (closed) return;
    form?.dispose?.();
    const snapshot = sharedConfig();
    form = vsaControls({ config: snapshot, disabled: !loaded, details: true,
      onError: error => { problem = error; session.render(); },
      onChange: async (next, change) => {
        problem = "";
        try { await persistVsa(next, change); }
        catch { /* shared saveProblem also reaches a reopened popover */ }
        finally { active?.render(); }
      },
    });
    body.replaceChildren(...(!loaded ? [el("p", { class: "mmc-vsa-note", text: t("Reading settings…") })] : []),
      ...(problem || saveProblem ? [restrictionNote(problem || saveProblem, { class: "mmc-vsa-error", role: "alert" })] : []), form);
  } };
  active = session;
  document.body.appendChild(pop);
  session.render();
  placeNear(pop, anchor);
  const observer = new MutationObserver(() => {
    if (!anchor.isConnected || !pop.isConnected) session.close();
  });
  const close = dismissable(pop, () => {
    closed = true; observer.disconnect(); form?.dispose?.(); closeOwnedPopovers(pop);
    if (active === session) active = null;
  });
  session.close = close;
  observer.observe(document.body, { childList: true, subtree: true });
  readySettings().then(() => { loaded = true; session.render(); })
    .catch(error => { problem = localizeDiagnostic(error); session.render(); });
}

export function vsaPill() {
  watchSharedSettings();
  refreshPills();
  const pill = el("button", { type: "button", class: `mmc-pill${sharedConfig().enabled ? " accel-on" : ""}`,
    title: `${t("VSA · experimental")} · ${t(SHARED)}`, onclick: event => openVsa(event.currentTarget),
  }, [icon("sliders", 16), el("span", { text: label() })]);
  pills.add({ ref: new WeakRef(pill), seen: false });
  primeSettings(refreshPills);
  return pill;
}
