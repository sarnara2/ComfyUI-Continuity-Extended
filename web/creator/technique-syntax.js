// Inline authoring syntax, never a model instruction. The literal body stays
// visible to reference scanners; only the title is encoded metadata. Python's
// prompt_techniques.py implements the same codec at the generation boundary.
const ID = /^[A-Za-z0-9][A-Za-z0-9_./-]{0,199}$/;
const INSTANCE = /^[A-Za-z0-9_-]{1,100}$/;
const TOKEN = /<mmc-technique id="([A-Za-z0-9][A-Za-z0-9_./-]{0,199})" instance="([A-Za-z0-9_-]{1,100})" title="([A-Za-z0-9_-]{1,1600})"(?: recipe="([A-Za-z0-9_-]{1,65536})")?>([\s\S]*?)<\/mmc-technique>/g;
const NESTED = /<\/?mmc-technique\b/;

function titleToken(title) {
  const bytes = new TextEncoder().encode(String(title));
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function readTitle(token) {
  try {
    const binary = atob(token.replace(/-/g, "+").replace(/_/g, "/"));
    const title = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(binary, character => character.charCodeAt(0)));
    return title.trim() && !/[\u0000-\u001f\u007f]/.test(title) && titleToken(title) === token ? title : null;
  } catch { return null; }
}

function readRecipe(token) {
  if (!token) return null;
  try {
    const binary = atob(token.replace(/-/g, "+").replace(/_/g, "/"));
    const json = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(binary, character => character.charCodeAt(0)));
    const value = JSON.parse(json);
    return value && typeof value === "object" && !Array.isArray(value)
      && ["camera", "environment", "screen-text", "expression"].includes(value.kind)
      && value.version === 1 && titleToken(json) === token ? value : null;
  } catch { return null; }
}

export function parseTechniques(value) {
  const text = String(value ?? ""), spans = [];
  const candidates = [];
  let depth = 0, opening = null;
  for (const tag of text.matchAll(/<(\/?)mmc-technique\b[^<>]*>/g)) {
    if (!tag[1]) { if (!depth) opening = tag.index; depth += 1; }
    else if (depth && --depth === 0) candidates.push([opening, tag.index + tag[0].length]);
  }
  for (const [start, end] of candidates) {
    const candidate = text.slice(start, end);
    TOKEN.lastIndex = 0;
    const match = TOKEN.exec(candidate);
    if (!match || match.index !== 0 || match[0].length !== candidate.length) continue;
    const title = readTitle(match[3]);
    const recipe = readRecipe(match[4]);
    if (!title || (match[4] && !recipe) || !match[5].trim() || NESTED.test(match[5])) continue;
    spans.push({ start, end,
      raw: match[0], id: match[1], instance: match[2], title, text: match[5], ...(recipe ? { recipe } : {}) });
  }
  return spans;
}

export function serializeTechnique({ id, instance, title, text, recipe = null }) {
  id = String(id ?? ""); title = String(title ?? "").trim(); text = String(text ?? "");
  instance = instance ?? `tc_${globalThis.crypto?.randomUUID?.().replace(/-/g, "")
    ?? Date.now().toString(36) + Math.random().toString(36).slice(2)}`;
  const encoded = titleToken(title);
  const recipeToken = recipe == null ? "" : titleToken(JSON.stringify(recipe));
  if (!ID.test(id) || !INSTANCE.test(instance) || !title || /[\u0000-\u001f\u007f]/.test(title)
      || !encoded || encoded.length > 1600 || !text.trim() || NESTED.test(text)
      || (recipe != null && (recipeToken.length > 65536 || !readRecipe(recipeToken)))) {
    throw new Error("Invalid technique chip.");
  }
  return `<mmc-technique id="${id}" instance="${instance}" title="${encoded}"${recipeToken ? ` recipe="${recipeToken}"` : ""}>${text}</mmc-technique>`;
}

export function unwrapTechniques(value) {
  const text = String(value ?? "");
  let output = "", previous = 0;
  for (const span of parseTechniques(text)) {
    output += text.slice(previous, span.start) + span.text;
    previous = span.end;
  }
  return output + text.slice(previous);
}

export function maskTechniques(value) {
  const text = String(value ?? "");
  let output = "", previous = 0;
  for (const span of parseTechniques(text)) {
    output += text.slice(previous, span.start) + span.raw.replace(/[^\r\n]/g, " ");
    previous = span.end;
  }
  return output + text.slice(previous);
}

/** A standing expression follows an already present actor; it does not cast them. */
export function withoutExpressionTechniques(value) {
  const text = String(value ?? "");
  let result = text;
  for (const span of parseTechniques(text).reverse()) {
    if (span.recipe?.kind === "expression") result = result.slice(0, span.start) + " " + result.slice(span.end);
  }
  return result;
}
