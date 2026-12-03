import { personalPromptControl, personalPromptField } from "./personal-prompt-field.js";
import { el, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";
import { userData } from "./userdata.js";
import { ENVIRONMENT_GROUPS, ENVIRONMENT_SOURCES, SPACE_GROUPS, ENVIRONMENT_SPACES,
  ENVIRONMENT_PATHS, ENVIRONMENT_COMBINATIONS, ENVIRONMENT_SEARCH_ALIASES } from "./environment-presets.js";

const SAVE_FILE = "continuity.environment-recipes.json";
const sourceById = new Map(ENVIRONMENT_SOURCES.map(item => [item.id, item]));
const spaceById = new Map(ENVIRONMENT_SPACES.map(item => [item.id, item]));
const pathById = new Map(ENVIRONMENT_PATHS.map(item => [item.id, item]));
export const ENVIRONMENT_CONTROLS = {
  intensity: [{ id: "soft", label: "Soft" }, { id: "normal", label: "Normal" }, { id: "strong", label: "Strong" }],
  distance: [{ id: "near", label: "Near" }, { id: "middle", label: "Middle distance" }, { id: "far", label: "Far" }],
  density: [{ id: "natural", label: "Natural density" }, { id: "sparse", label: "Sparse" }, { id: "dense", label: "Dense" }],
  persistence: [{ id: "natural", label: "Natural occurrence" }, { id: "continuous", label: "Continuous" },
    { id: "intermittent", label: "Intermittent" }, { id: "swelling", label: "Slow swells" }],
};
const clean = (value, limit = 1200) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, limit).trim();
const option = (group, value, fallback) => ENVIRONMENT_CONTROLS[group].some(item => item.id === value) ? value : fallback;
const clone = value => JSON.parse(JSON.stringify(value));
const uid = () => `env_${globalThis.crypto?.randomUUID?.().replace(/-/g, "") ?? Date.now().toString(36) + Math.random().toString(36).slice(2)}`;
const emptyLayer = () => ({ source: "", custom: "", intensity: "normal", distance: "middle", density: "natural", persistence: "natural", path: "direct" });

export function normalizeEnvironmentLayer(raw = {}) {
  return { source: sourceById.has(raw.source) ? raw.source : "", custom: clean(raw.custom),
    intensity: option("intensity", raw.intensity, "normal"), distance: option("distance", raw.distance, "middle"),
    density: option("density", raw.density, "natural"), persistence: option("persistence", raw.persistence, "natural"),
    path: pathById.has(raw.path) ? raw.path : "direct" };
}

export function normalizeEnvironmentRecipe(raw = {}) {
  const role = ["layer", "space"].includes(raw.role) ? raw.role : "composition";
  return { kind: "environment", version: 1, role,
    compositionId: /^[A-Za-z0-9_-]{1,100}$/.test(raw.compositionId ?? "") ? raw.compositionId : uid(),
    ...(role === "layer" ? normalizeEnvironmentLayer(raw) : {}),
    ...(role !== "layer" ? { space: spaceById.has(raw.space) ? raw.space : "", customSpace: clean(raw.customSpace) } : {}),
    ...(role === "composition" ? { layers: (Array.isArray(raw.layers) ? raw.layers : []).map(normalizeEnvironmentLayer)
      .filter(layer => layer.source || layer.custom) } : {}),
  };
}

function sentence(text) {
  const value = clean(text).replace(/[.\s]+$/, "");
  return value ? value[0].toUpperCase() + value.slice(1) + "." : "";
}

export function composeEnvironmentLayer(raw = {}) {
  const layer = normalizeEnvironmentLayer(raw);
  const body = layer.custom || sourceById.get(layer.source)?.text || "";
  if (!body) return "";
  const clauses = [body.replace(/[.\s]+$/, "")];
  clauses.push({ near: "close to the listener", middle: "at a moderate listening distance", far: "far in the distance" }[layer.distance]);
  if (layer.density !== "natural") clauses.push(layer.density === "sparse" ? "with a sparse overall texture" : "with a dense layered overall texture");
  if (layer.persistence !== "natural") clauses.push({ continuous: "continuing steadily", intermittent: "occurring intermittently with quiet gaps",
    swelling: "rising and falling in slow uneven swells" }[layer.persistence]);
  if (pathById.get(layer.path)?.text) clauses.push(pathById.get(layer.path).text);
  const prefix = layer.intensity === "soft" ? "Subtle in the soundscape: " : layer.intensity === "strong" ? "Prominent in the soundscape: " : "";
  return sentence(prefix + clauses.filter(Boolean).join(", "));
}

export function composeEnvironmentSpace(raw = {}) {
  const body = clean(raw.customSpace) || spaceById.get(raw.space)?.text || "";
  return body ? sentence(`Shared listening acoustics: ${body.replace(/[.\s]+$/, "")}`) : "";
}

function layerTitle(layer) {
  const name = sourceById.get(layer.source)?.label;
  return `${t(name || "Custom sound")} · ${t(ENVIRONMENT_CONTROLS.intensity.find(item => item.id === layer.intensity)?.label || "Normal")} · ${t(ENVIRONMENT_CONTROLS.distance.find(item => item.id === layer.distance)?.label || "Middle distance")}`;
}

/** One independently owned atom per source or acoustic profile. Editing one
 * atom never replays a surrounding composition or updates matching IDs. */
export function environmentEntries(raw = {}) {
  const recipe = normalizeEnvironmentRecipe(raw);
  const layers = recipe.role === "layer" ? [recipe] : recipe.role === "composition" ? recipe.layers : [];
  const items = layers.map(layer => ({ item: { id: `ambience/layer/${layer.source || "custom"}`, title: layerTitle(layer) },
    text: composeEnvironmentLayer(layer), recipe: { kind: "environment", version: 1, role: "layer", compositionId: recipe.compositionId,
      ...normalizeEnvironmentLayer(layer) } })).filter(entry => entry.text);
  if (recipe.role !== "layer") {
    const text = composeEnvironmentSpace(recipe);
    if (text) items.push({ item: { id: `ambience/space/${recipe.space || "custom"}`,
      title: `${t("Listening space")} · ${t(spaceById.get(recipe.space)?.label || "Custom acoustics")}` }, text,
      recipe: { kind: "environment", version: 1, role: "space", compositionId: recipe.compositionId,
        space: recipe.space, customSpace: recipe.customSpace } });
  }
  return items;
}

const button = (label, action, props = {}) => el("button", { class: "mmc-pill", type: "button", text: t(label), onclick: action, ...props });
const note = text => el("p", { class: "mmc-environment-note", text: t(text) });
export const matchesEnvironmentPreset = (entry, query, extra = "") => {
  const aliases = String(entry.tags || "").split(/\s+/).map(tag => ENVIRONMENT_SEARCH_ALIASES[tag] || "").join(" ");
  return !query.trim() || query.trim().toLocaleLowerCase().split(/\s+/).every(word =>
    `${entry.label} ${t(entry.label)} ${entry.tags || ""} ${aliases} ${extra}`.toLocaleLowerCase().includes(word));
};
const matching = matchesEnvironmentPreset;

export function openEnvironmentComposer({ target, edit = null } = {}) {
  if (!target?.apply || !target?.isValid) throw new Error("An environment composer requires a field-owned target.");
  const anchor = document.activeElement;
  const original = target.getText?.();
  const editing = Boolean(edit);
  const fromEdit = edit?.recipe?.kind === "environment" ? normalizeEnvironmentRecipe(edit.recipe) : null;
  const role = editing ? fromEdit?.role === "space" ? "space" : "layer" : "composition";
  let state = fromEdit || normalizeEnvironmentRecipe({});
  if (editing && !fromEdit) state = normalizeEnvironmentRecipe({ role: "layer", custom: edit?.text || "" });
  if (role === "layer") state = normalizeEnvironmentRecipe({ ...state, role: "layer" });
  if (role === "space") state = normalizeEnvironmentRecipe({ ...state, role: "space" });
  let layers = role === "layer" ? [normalizeEnvironmentLayer(state)] : role === "composition" ? clone(state.layers) : [];
  let selected = layers.length ? 0 : -1, draft = selected >= 0 ? layers[selected] : emptyLayer();
  let space = state.space || "", customSpace = state.customSpace || "";
  let page = role === "space" ? "space" : "sources", group = sourceById.get(draft.source)?.group || "wind";
  let sourceQuery = "", spaceQuery = "", recipeQuery = "", saveName = "", showCategories = false, advanced = false;
  let sourcePane = editing ? "options" : "library";
  let sourcePage = 0, layerPage = 0, previewPage = 0, combinationPage = 0, spacePage = 0;
  let recipeMode = "builtin", saved = [], storageReady = false, storageFailed = false;
  let closed = false, applying = false, allowRefined = false;
  const status = el("div", { class: "mmc-environment-status", role: "status", "aria-live": "polite" });
  const panel = el("div", { class: "mmc-environment-panel", role: "tabpanel", id: `mmc-env-${uid()}` });
  const tabs = el("div", { class: "mmc-environment-tabs", role: "tablist", "aria-label": t("Environment composer") });
  const summary = el("div", { class: "mmc-environment-summary" });
  const title = editing ? role === "space" ? "Edit listening space" : "Edit environment layer" : "Environment composer";
  const close = () => { if (closed) return; closed = true; unmount(); if (anchor?.isConnected) anchor.focus(); };
  const closeButton = button("Close", close, { class: "mmc-close", text: "✕", "aria-label": t("Close") });
  const currentRecipe = () => normalizeEnvironmentRecipe({ kind: "environment", role, compositionId: state.compositionId,
    ...(role === "layer" ? layers[0] || draft : { space, customSpace }), ...(role === "composition" ? { layers } : {}) });
  const entries = () => environmentEntries(currentRecipe());
  const applyButton = button(editing ? "Apply changes" : "Insert environment", async () => {
    if (applying) return;
    const blocked = typeof target.blockedReason === "function" ? target.blockedReason() : target.blockedReason;
    if (!target.isValid() || blocked || original !== undefined && target.getText?.() !== original) {
      status.textContent = t("This soundscape changed while the composer was open. Reopen it before applying."); return;
    }
    if (target.requiresRefineAcknowledgement?.() && !allowRefined) {
      status.textContent = target.warning?.() || t("Use this original field instead of its active result"); return;
    }
    const items = entries();
    if (!items.length || editing && items.length !== 1) { status.textContent = t("Choose a sound or listening space first."); return; }
    if (editing) items[0].instance = edit.instance;
    applying = true; applyButton.disabled = true;
    try {
      const answer = await target.apply({ items, allowRefined });
      if (answer?.ok === false) status.textContent = answer.reason || t("The environment could not be applied.");
      else close();
    } catch (error) { status.textContent = error?.message || t("The environment could not be applied."); }
    finally { applying = false; applyButton.disabled = !entries().length; }
  });
  const acknowledge = target.requiresRefineAcknowledgement?.() ? el("label", { class: "mmc-environment-acknowledge" }, [
    el("input", { type: "checkbox", onchange: event => { allowRefined = event.target.checked; updateSummary(); } }),
    t("Use this original field instead of its active result"),
  ]) : null;
  const footer = el("div", { class: "mmc-environment-footer" }, [summary, acknowledge, button("Cancel", close), applyButton]);
  const dialog = el("div", { class: "mmc-modal mmc-environment-dialog", role: "dialog", "aria-modal": "true", "aria-label": t(title), tabindex: "-1",
    onkeydown: event => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key !== "Tab") return;
      const controls = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex='0']")]
        .filter(node => node.getClientRects().length);
      const at = controls.indexOf(document.activeElement);
      if (event.shiftKey && at <= 0) { event.preventDefault(); controls.at(-1)?.focus(); }
      else if (!event.shiftKey && (at < 0 || at === controls.length - 1)) { event.preventDefault(); controls[0]?.focus(); }
    } }, [el("div", { class: "mmc-modal-head mmc-environment-head" }, [el("strong", { text: t(title) }), closeButton]), tabs, panel, status, footer]);
  const overlay = el("div", { class: "mmc-overlay mmc-environment-overlay", onpointerdown: event => {
    if (event.target === overlay) { event.preventDefault(); close(); }
  } }, [dialog]);

  const capacity = () => window.innerHeight < 680 ? 6 : window.innerHeight < 840 ? 10 : 16;
  const pagesFor = (count, size) => Math.max(1, Math.ceil(count / size));
  const pager = (at, count, change) => count > 1 ? el("div", { class: "mmc-environment-pager" }, [
    button("Previous", () => change(at - 1), { disabled: at <= 0 }),
    el("span", { text: `${at + 1} / ${count}` }), button("Next", () => change(at + 1), { disabled: at >= count - 1 }),
  ]) : null;
  const selectPage = next => { page = next; status.textContent = ""; render(); };
  const choices = (label, values, chosen, change) => el("div", { class: "mmc-environment-control" }, [
    el("span", { class: "mmc-environment-label", text: t(label) }),
    el("div", { class: "mmc-environment-pills", role: "group", "aria-label": t(label) }, values.map(value => button(value.label,
      () => change(value.id), { "aria-pressed": String(chosen === value.id), "data-environment-value": value.id }))),
  ]);
  function updateSummary() {
    summary.textContent = role === "space" ? t("One listening-space chip") : role === "layer" ? t("One environment-layer chip")
      : t("{layers} sound layers · {spaces} listening space", { layers: layers.length, spaces: Number(Boolean(space || customSpace)) });
    applyButton.disabled = applying || !entries().length || Boolean(target.requiresRefineAcknowledgement?.() && !allowRefined);
  }
  function updateLayer(change) {
    draft = normalizeEnvironmentLayer({ ...draft, ...change });
    if (draft.source || draft.custom) {
      if (selected < 0) { selected = layers.length; layers.push(draft); }
      else layers[selected] = draft;
    } else if (selected >= 0) { layers.splice(selected, 1); selected = -1; }
    if (selected >= 0) layerPage = Math.floor(selected / (window.innerHeight < 760 ? 2 : 3));
    updateSummary(); repaintLayerList?.();
  }
  let repaintLayerList = null;
  function layerList() {
    const list = el("div", { class: "mmc-environment-layer-list" });
    const tools = el("div");
    repaintLayerList = () => {
      const size = window.innerHeight < 760 ? 2 : 3, count = pagesFor(layers.length, size);
      layerPage = Math.max(0, Math.min(layerPage, count - 1));
      list.replaceChildren(...layers.slice(layerPage * size, (layerPage + 1) * size).map((layer, offset) => {
        const index = layerPage * size + offset;
        const name = sourceById.get(layer.source)?.label || "Custom sound";
        const pick = () => { selected = index; draft = layers[index]; group = sourceById.get(draft.source)?.group || group; sourcePage = 0; render(); };
        const remove = () => {
          layers.splice(index, 1);
          if (selected === index) { selected = -1; draft = emptyLayer(); }
          else if (selected > index) selected--;
          render();
        };
        const swap = next => { [layers[index], layers[next]] = [layers[next], layers[index]];
          if (selected === index) selected = next; else if (selected === next) selected = index;
          draft = selected < 0 ? emptyLayer() : layers[selected]; render(); };
        return el("div", { class: "mmc-environment-layer-card", "data-environment-layer": index, "data-selected": String(index === selected) }, [
          button(name, pick, { class: "mmc-pill mmc-environment-layer-name", "aria-pressed": String(index === selected) }),
          button("Move earlier", () => swap(index - 1), { text: "↑", disabled: index === 0, "aria-label": t("Move earlier") }),
          button("Move later", () => swap(index + 1), { text: "↓", disabled: index === layers.length - 1, "aria-label": t("Move later") }),
          button("Remove sound", remove, { text: "✕", "aria-label": `${t("Remove sound")} ${t(name)}` }),
          el("span", { class: "mmc-environment-layer-caption", text: layerTitle(layer) }),
        ]);
      }));
      tools.replaceChildren(...[pager(layerPage, count, next => { layerPage = next; repaintLayerList(); })].filter(Boolean));
    };
    repaintLayerList();
    return el("section", { class: "mmc-environment-composition" }, [el("strong", { text: t("Current sound layers") }), list, tools]);
  }
  function sourceLibrary() {
    const search = el("input", { type: "search", value: sourceQuery, "aria-label": t("Search environment sounds"), placeholder: t("Search sounds, animals, weather, era or time of day"),
      oninput: event => { sourceQuery = event.target.value; sourcePage = 0; paint(); } });
    const categories = el("div", { class: "mmc-environment-category-grid" });
    const sounds = el("div", { class: "mmc-environment-source-grid" });
    const pageTools = el("div"), caption = el("div", { class: "mmc-environment-caption" });
    const categoryButton = button("Choose a category", () => { showCategories = !showCategories; paint(); });
    function paint() {
      const matches = ENVIRONMENT_SOURCES.filter(entry => matching(entry, sourceQuery, t(ENVIRONMENT_GROUPS.find(g => g.id === entry.group)?.label || "")));
      const visible = sourceQuery.trim() ? matches : matches.filter(entry => entry.group === group);
      categoryButton.textContent = showCategories ? t("Back to sounds") : t(ENVIRONMENT_GROUPS.find(entry => entry.id === group)?.label || "Choose a category");
      categoryButton.setAttribute("aria-expanded", String(showCategories));
      categories.hidden = !showCategories; sounds.hidden = showCategories;
      categories.replaceChildren(...ENVIRONMENT_GROUPS.map(entry => button(entry.label, () => {
        group = entry.id; sourceQuery = ""; search.value = ""; sourcePage = 0; showCategories = false; paint();
      }, { "aria-pressed": String(group === entry.id), "data-environment-group": entry.id })));
      const size = capacity(), count = pagesFor(visible.length, size);
      sourcePage = Math.min(sourcePage, count - 1);
      sounds.replaceChildren(...visible.slice(sourcePage * size, (sourcePage + 1) * size).map(entry => button(entry.label,
        () => { updateLayer({ source: entry.id, custom: "" }); sourcePane = "options"; render(); }, {
          "aria-pressed": String(draft.source === entry.id), "data-environment-source": entry.id,
          title: t(entry.label),
        })));
      caption.textContent = showCategories ? t("18 categories · 400 environment sounds")
        : visible.length ? t("{count} matching sounds · 400 total", { count: visible.length }) : t("No matching presets.");
      pageTools.replaceChildren(...[!showCategories && pager(sourcePage, count, next => { sourcePage = next; paint(); })].filter(Boolean));
    }
    paint();
    return el("section", { class: "mmc-environment-library" }, [search, categoryButton, categories, sounds, caption, pageTools,
      note("Realistic space and cinematic space are searchable descriptions. Mix any sounds or write your own.")]);
  }
  function sourcesPanel() {
    const custom = personalPromptField(draft.custom, text => updateLayer({ custom: text }),
      { plainValue: true, rows: 2, limit: 1200, ariaLabel: t("Custom sound description"),
        placeholder: t("Optional custom sound description; English is recommended for the prompt") });
    const more = el("div", { class: "mmc-environment-advanced", hidden: !advanced });
    const path = el("select", { "aria-label": t("Sound transmission"), onchange: event => { updateLayer({ path: event.target.value }); } },
      ENVIRONMENT_PATHS.map(entry => el("option", { value: entry.id, text: t(entry.label) }))); path.value = draft.path;
    more.append(choices("Texture density", ENVIRONMENT_CONTROLS.density, draft.density, value => { updateLayer({ density: value }); render(); }),
      choices("Occurrence", ENVIRONMENT_CONTROLS.persistence, draft.persistence, value => { updateLayer({ persistence: value }); render(); }),
      el("label", { class: "mmc-environment-control" }, [t("Sound transmission"), path]));
    const options = el("section", { class: "mmc-environment-options" }, [
      el("strong", { text: t(sourceById.get(draft.source)?.label || "Custom sound") }),
      ...(!advanced ? [choices("Sound prominence", ENVIRONMENT_CONTROLS.intensity, draft.intensity, value => { updateLayer({ intensity: value }); render(); }),
        choices("Listening distance", ENVIRONMENT_CONTROLS.distance, draft.distance, value => { updateLayer({ distance: value }); render(); }),
        el("div", { class: "mmc-environment-control" }, [t("Custom sound description"), personalPromptControl(custom)])] : []),
      button(advanced ? "Fewer sound options" : "More sound options", () => { advanced = !advanced; render(); }, { "aria-expanded": String(advanced) }), more,
      ...(!editing ? [button("Add another sound", () => { selected = -1; draft = emptyLayer(); sourcePane = "library"; render(); }, { disabled: selected < 0 })] : []),
      ...(!editing ? [layerList()] : []),
    ]);
    const compact = window.innerWidth < 860;
    return [...(compact ? [choices("Sound layer view", [{ id: "library", label: "Browse sounds" }, { id: "options", label: "Layer settings" }], sourcePane,
      value => { sourcePane = value; render(); })] : []),
      el("div", { class: `mmc-environment-two${compact ? " mmc-environment-single" : ""}` },
        compact ? [sourcePane === "library" ? sourceLibrary() : options] : [sourceLibrary(), options]),
      note("Prominence changes the written description. It does not guarantee audio volume or add another source.")];
  }
  function spacePanel() {
    const search = el("input", { type: "search", value: spaceQuery, "aria-label": t("Search listening spaces"), placeholder: t("Search listening spaces"),
      oninput: event => { spaceQuery = event.target.value; spacePage = 0; paint(); } });
    const list = el("div", { class: "mmc-environment-source-grid" }), controls = el("div");
    let selectedGroup = spaceById.get(space)?.group || "outdoors";
    const groups = el("div", { class: "mmc-environment-pills" });
    function paint() {
      groups.replaceChildren(...SPACE_GROUPS.map(entry => button(entry.label, () => { selectedGroup = entry.id; spacePage = 0; paint(); }, {
        "aria-pressed": String(selectedGroup === entry.id), "data-environment-space-group": entry.id,
      })));
      const matches = ENVIRONMENT_SPACES.filter(entry => spaceQuery.trim() ? matching(entry, spaceQuery) : entry.group === selectedGroup);
      const size = capacity(), count = pagesFor(matches.length, size); spacePage = Math.min(spacePage, count - 1);
      list.replaceChildren(...matches.slice(spacePage * size, (spacePage + 1) * size).map(entry => button(entry.label, () => {
        space = entry.id; customSpace = ""; render();
      }, { "aria-pressed": String(space === entry.id), "data-environment-space": entry.id })));
      controls.replaceChildren(...[pager(spacePage, count, next => { spacePage = next; paint(); })].filter(Boolean));
      if (!matches.length) list.append(note("No matching presets."));
    }
    paint();
    const custom = personalPromptField(customSpace, text => { customSpace = text; updateSummary(); },
      { plainValue: true, rows: 3, limit: 1200, ariaLabel: t("Custom acoustics"), placeholder: t("Optional custom listening-space description") });
    return [el("div", { class: "mmc-environment-two" }, [el("section", { class: "mmc-environment-library" }, [search, groups, list, controls]),
      el("section", { class: "mmc-environment-options" }, [el("strong", { text: t(spaceById.get(space)?.label || "No shared listening space") }),
        el("div", { class: "mmc-environment-control" }, [t("Custom acoustics"), personalPromptControl(custom)]),
        ...(!editing ? [button("No shared listening space", () => { space = ""; customSpace = ""; render(); }, { "aria-pressed": String(!space && !customSpace) })] : []),
        note("The listening space describes shared reflections and enclosure. It does not add birds, weather or equipment."),
        note("A source can use its own transmission path, such as rain outside a closed window."),
      ])])];
  }
  function loadCombination(recipe) {
    const normalized = normalizeEnvironmentRecipe(recipe);
    state = normalized; layers = clone(normalized.layers || []); space = normalized.space; customSpace = normalized.customSpace;
    selected = layers.length ? 0 : -1; draft = selected >= 0 ? layers[selected] : emptyLayer();
    group = sourceById.get(draft.source)?.group || "wind"; sourcePage = 0; layerPage = 0; sourcePane = "options"; page = "sources"; render();
  }
  async function persist(next) {
    if (!storageReady || storageFailed) { status.textContent = t("Saved combinations are unavailable until saved data can be loaded."); return false; }
    try {
      const response = await userData.storeUserData(SAVE_FILE, { version: 1, recipes: next });
      if (!response.ok) throw new Error(t("Could not save environment combinations."));
      saved = next; status.textContent = t("Environment combinations saved."); return true;
    } catch (error) { status.textContent = error?.message || t("Could not save environment combinations."); return false; }
  }
  function combinationsPanel() {
    const search = el("input", { type: "search", value: recipeQuery, "aria-label": t("Search environment combinations"), placeholder: t("Search environment combinations"),
      oninput: event => { recipeQuery = event.target.value; combinationPage = 0; paint(); } });
    const list = el("div", { class: "mmc-environment-combination-grid" }), tools = el("div");
    function paint() {
      const rows = recipeMode === "builtin" ? ENVIRONMENT_COMBINATIONS : saved;
      const matches = rows.filter(entry => matching({ label: entry.label || entry.name }, recipeQuery));
      const size = window.innerHeight < 760 ? 4 : 6, count = pagesFor(matches.length, size); combinationPage = Math.min(combinationPage, count - 1);
      list.replaceChildren(...matches.slice(combinationPage * size, (combinationPage + 1) * size).map(entry => el("div", { class: "mmc-environment-combination-card" }, [
        button(entry.label || entry.name, () => loadCombination(entry.recipe || entry), { class: "mmc-pill mmc-environment-combination-name" }),
        ...(recipeMode === "saved" ? [button("Delete", async () => { if (await persist(saved.filter(item => item !== entry))) render(); }, { text: "✕", "aria-label": `${t("Delete")} ${entry.name}` })] : []),
      ])));
      if (!matches.length) list.append(note(recipeMode === "saved" ? storageReady ? "No saved combinations yet." : "Loading saved combinations…" : "No matching presets."));
      tools.replaceChildren(...[pager(combinationPage, count, next => { combinationPage = next; paint(); })].filter(Boolean));
    }
    paint();
    const name = el("input", { type: "text", maxLength: 80, value: saveName, "aria-label": t("Combination name"), placeholder: t("Combination name"),
      oninput: event => { saveName = event.target.value; } });
    const save = button("Save current combination", async () => {
      const label = name.value.trim();
      if (!label) { status.textContent = t("Enter a combination name."); return; }
      if (!entries().length) { status.textContent = t("Choose a sound or listening space first."); return; }
      const recipe = currentRecipe();
      const next = [...saved, { id: uid(), name: label, recipe }];
      if (await persist(next)) { recipeMode = "saved"; combinationPage = 0; saveName = ""; render(); }
    }, { disabled: !storageReady || storageFailed });
    return [choices("Combination library", [{ id: "builtin", label: "Built-in combinations" }, { id: "saved", label: "Saved combinations" }], recipeMode,
      value => { recipeMode = value; combinationPage = 0; render(); }), search, list, tools,
      el("div", { class: "mmc-environment-save" }, [name, save]),
      note("Combinations save sound choices and acoustics. They do not save a person, reference file or target field.")];
  }
  function previewPanel() {
    const texts = entries().map(entry => entry.text);
    const size = window.innerHeight < 800 ? 1 : 2, count = pagesFor(texts.length, size); previewPage = Math.min(previewPage, count - 1);
    return [el("strong", { text: t("English prompt preview") }),
      el("pre", { class: "mmc-environment-preview", "aria-label": t("English prompt preview"), text: texts.slice(previewPage * size, (previewPage + 1) * size).join("\n\n") || t("Choose a sound or listening space first.") }),
      pager(previewPage, count, next => { previewPage = next; render(); }),
      note("Preset descriptions use English. Custom wording is kept as entered. Each sound and listening space becomes its own editable chip."),
      note("This composer writes only overall_soundscape. Dialogue, action-synchronized Foley and background music are managed separately.")].filter(Boolean);
  }
  function render() {
    repaintLayerList = null;
    const available = [...(role !== "space" ? [["sources", "Sound layers"]] : []), ...(role !== "layer" ? [["space", "Listening space"]] : []),
      ...(!editing ? [["combinations", "Combinations"]] : []), ["preview", "Preview"]];
    tabs.replaceChildren(...available.map(([id, label]) => button(label, () => selectPage(id), { role: "tab", "aria-selected": String(page === id),
      "aria-controls": panel.id, "data-environment-page": id })));
    panel.replaceChildren(...(page === "sources" ? sourcesPanel() : page === "space" ? spacePanel() : page === "combinations" ? combinationsPanel() : previewPanel()));
    dialog.dataset.environmentPage = page; updateSummary();
  }
  const unmount = mountOverlay(overlay, close);
  render(); closeButton.focus();
  const blocked = typeof target.blockedReason === "function" ? target.blockedReason() : target.blockedReason;
  if (blocked) status.textContent = blocked;
  else if (target.warning?.()) status.textContent = target.warning();
  (async () => {
    try {
      const response = await userData.getUserData(SAVE_FILE);
      if (response.ok) {
        const body = await response.json();
        const rows = Array.isArray(body?.recipes) ? body.recipes : [];
        saved = rows.filter(row => row && typeof row.name === "string" && row.recipe?.kind === "environment")
          .map(row => ({ id: clean(row.id, 100) || uid(), name: clean(row.name, 80), recipe: normalizeEnvironmentRecipe({ ...row.recipe, role: "composition" }) }));
      } else if (response.status !== 404) throw new Error(t("Could not load saved environment combinations."));
      storageReady = true;
    } catch (error) { storageFailed = true; if (!closed) status.textContent = error?.message || t("Could not load saved environment combinations."); }
    if (!closed && page === "combinations") render();
  })();
  return close;
}
