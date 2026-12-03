// Session-only final-prompt drafts. The source fields never change. Serialized
// overrides reach the generation graph, but parsing a saved workflow does not
// re-arm them. Any source edit requires an explicit new opt-in.
const drafts = new WeakMap();
export function clearRuntimePrompts(owner) { drafts.delete(owner); }

const HANDLE = /\(S(@[A-Za-z][A-Za-z0-9_]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_]*)*)\)|(?:(?<![\w@])|(?<=\(S))@([A-Za-z]+-\d+|[A-Za-z][A-Za-z0-9_]*)(?::([a-z]+))?(?![A-Za-z0-9_-])/g;
const LITERAL = /<d>[\s\S]*?<\/d>|"(?:\\.|[^"\\])*"|“[^”]*”/g;

/** A detached catalog of this pass's actual symbols, never a source registry.
 * Exact model labels are identities: merged cards may share an original @name
 * while binding different pictures or different people to separate ordinals.
 */
export function finalPromptCatalog(tags = [], baseText = "") {
  const labels = new Map(tags.filter(row => typeof row?.label === "string" && row.label)
    .map(row => [row.label, row]));
  const rows = [...labels.values()].filter(row => !labels.has(`<${row.label}>`));
  const targets = new Map();
  const add = (alias, row) => {
    if (!alias) return;
    if (!targets.has(alias)) targets.set(alias, new Map());
    targets.get(alias).set(row.label, row);
  };
  const available = rows.filter(row => row.reason !== "unbound");
  for (const row of available) for (const handle of row.handles ?? []) {
    add(handle, row);
    const type = row.label.match(/^<(Picture|Image|Video|Audio|Sound|Subject)\s/)?.[1]?.toLowerCase();
    if (type) add(`${handle}:${type}`, row);
    if (["audio", "sound"].includes(type)) add(`${handle}:audio`, row);
  }
  const unique = alias => {
    const entries = targets.get(alias);
    return entries?.size === 1 ? entries.values().next().value : null;
  };
  const assets = [], cast = [], screens = [];
  for (const [handle, candidates] of targets) {
    if (handle.includes(":") || candidates.size !== 1) continue;
    const row = unique(handle), asset = row.assets?.[0];
    if (/^<Subject\s+\d+>$/.test(row.label)) {
      cast.push({ handle, from: [], description: row.label });
    } else if (asset?.role === "screen" || /^(?:screen|phone|monitor|tablet|tv)-\d+$/.test(handle)) {
      screens.push({ handle, label: row.label, file: asset?.filename ?? "" });
    } else assets.push({ ...asset, handle, filename: asset?.filename ?? "", kind: asset?.kind ?? "image" });
  }
  const speakers = new Map();
  // Preserve known vocal IDs. Subject numbers and speaker numbers are separate.
  const substituted = String(baseText).replace(LITERAL, " ").replace(HANDLE, (token, who, handle, scope) => {
    if (who) return token;
    const row = unique(scope ? `${handle}:${scope}` : handle);
    return row?.label ?? token;
  });
  const speakerPattern = /((?:<Subject\s+\d+>)(?:\s*(?:and|,)\s*<Subject\s+\d+>)*)\s*\((S\d+(?:\s*,\s*S?\d+)*)\)/g;
  for (const match of substituted.matchAll(speakerPattern)) {
    const subjects = match[1].match(/<Subject\s+\d+>/g), ids = match[2].split(/\s*,\s*/).map(id => id.startsWith("S") ? id : `S${id}`);
    if (subjects.length === ids.length) subjects.forEach((label, index) => {
      if (!speakers.has(label)) speakers.set(label, ids[index]);
      else if (speakers.get(label) !== ids[index]) speakers.set(label, null);
    });
  }
  return { tags: [...labels.values()], rows: available, assets, cast, screens, targets, unique, speakers };
}

/** Resolve only unique current-pass aliases; preserve unresolved input exactly.
 * Spoken words stay literal. The editor reports unresolved/ambiguous aliases
 * instead of inventing a binding or attaching anything to the source piece.
 */
export function finalPromptText(text, catalog) {
  text = String(text ?? "");
  const issues = new Map();
  const problem = (handle, reason) => issues.set(`${reason}:${handle}`, { handle, reason });
  const plain = value => value.replace(HANDLE, (token, who, handle, scope) => {
    if (who) {
      const names = who.split(/\s*,\s*/).map(name => name.slice(1));
      const rows = names.map(name => catalog.unique(name));
      const ids = rows.map(row => row && catalog.speakers.get(row.label));
      if (rows.every(row => row && /^<Subject\s+\d+>$/.test(row.label)) && ids.every(Boolean)) {
        return `${rows.map(row => row.label).join(" and ")} (${ids.join(",")})`;
      }
      names.forEach((name, index) => problem(name, !rows[index]
        ? catalog.targets.get(name)?.size > 1 ? "ambiguous" : "unbound" : "speaker"));
      return token;
    }
    const full = scope ? `${handle}:${scope}` : handle;
    const row = catalog.unique(full) ?? (scope ? catalog.unique(handle) : null);
    if (row) return row.label + (scope && !catalog.unique(full) ? `:${scope}` : "");
    problem(handle, catalog.targets.get(full)?.size > 1 || catalog.targets.get(handle)?.size > 1 ? "ambiguous" : "unbound");
    return token;
  });
  // Dialogue and on-screen quoted words are literal, including any @ text.
  let at = 0, out = "";
  for (const match of text.matchAll(LITERAL)) {
    out += plain(text.slice(at, match.index)) + match[0]; at = match.index + match[0].length;
  }
  out += plain(String(text).slice(at));
  return { text: out, issues: [...issues.values()] };
}

export function withRuntimePrompts(owner, data, binding = data) {
  const entry = drafts.get(owner);
  if (!entry) return data;
  // Compare the original serialized source, never the final edited prose.
  const source = typeof binding === "function" ? binding() : binding;
  if (entry.source !== JSON.stringify(source)) { drafts.delete(owner); return data; }
  const active = [...entry.passes.values()].filter((pass) => pass.enabled);
  return active.length ? { ...data, prompt_overrides: active.map((pass) => ({
    cards: pass.cards, text: pass.text, binding: pass.binding,
  })) } : data;
}

export function passDraft(owner, serialized, cards, baseText, changed = () => {}, binding = {}, readSource = null) {
  const data = { ...serialized }; delete data.prompt_overrides;
  const source = JSON.stringify(data), key = JSON.stringify(cards);
  let entry = drafts.get(owner);
  if (!entry || entry.source !== source) {
    entry = { source, passes: new Map() }; drafts.set(owner, entry);
  }
  let pass = entry.passes.get(key);
  if (!pass || JSON.stringify(pass.binding) !== JSON.stringify(binding)) {
    pass = { cards, text: baseText, enabled: false, binding }; entry.passes.set(key, pass);
  }
  return {
    enabled: pass.enabled, text: pass.text,
    // Reading jobs outlive their modal, but never this source/pass/binding.
    // Explicit generation serialization below never includes this UI scope.
    readingScope: pass.readingScope ??= {},
    isCurrent() {
      if (readSource) {
        const current = { ...readSource() }; delete current.prompt_overrides;
        if (JSON.stringify(current) !== source) return false;
      }
      return drafts.get(owner) === entry && entry.passes.get(key) === pass;
    },
    set(enabled, text = pass.text) {
      // A delayed modal may not reactivate a draft invalidated by another edit.
      if (drafts.get(owner) !== entry || entry.passes.get(key) !== pass) return false;
      pass.enabled = Boolean(enabled); pass.text = String(text);
      changed(); return true;
    },
  };
}
