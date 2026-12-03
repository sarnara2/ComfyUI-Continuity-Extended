// Field-owned transactions. Browsing is read-only; a target is an actual owner
// object, never a card number, label or reference handle shared by another card.
import { el, icon, mountOverlay } from "./dom.js";
import { t, watchUiLocale } from "./i18n.js";
import { setTechniqueEditor } from "./prompt.js";
import { openEnvironmentComposer } from "./environment-composer.js";
import { openScreenTextComposer } from "./screen-text-composer.js";
import { openExpressionComposer } from "./expression-composer.js";
import { buildExpression, validateExpression } from "./expression-data.js";
import { parseTechniques, serializeTechnique } from "./technique-syntax.js";
import { splitExplicitPrompt } from "./prompt-source.js";
import { originalTranslationSource, translationFresh } from "./translation-state.js";
import { screenMentions } from "./screens.js";
import { techniqueContext } from "./technique-context.js";
import * as S from "./state.js";
import { parseDialogue, parseSpeech, automaticSpeechRanges } from "./dialogue.js";
import { readSpeechRanges, writeSpeechRanges, spliceSpeechRanges } from "./speech-ranges.js";

const identities = new WeakMap(), views = new Set();
let identity = 0;
const identityOf = owner => {
  if (!identities.has(owner)) identities.set(owner, `technique-prompt-${++identity}`);
  return identities.get(owner);
};
const STALE = "This prompt target has changed. Reopen the technique library.";
const CHANGED = "This prompt changed while the library was open. Reopen it before applying.";
const LEGACY = "An older active refinement already contains the global prompt. Turn it off or refine that segment again before changing global techniques.";
const pieceOf = host => host.timeline ?? host.piece ?? host.state;
const alive = host => !host.destroyed && !host.closed;
const castFilesOf = piece => Array.isArray(piece?.segments) ? S.castAssets(piece)
  : piece?.assets ?? piece?.refs ?? [];

// Result-layer boxes know their exact field owner, but do not carry the
// editor's cast owner. Recover it by object identity from the registered view,
// never by a tag name that another card may also use.
function castPieceForBox(owner) {
  if (!owner) return null;
  if (Array.isArray(owner.segments)) return owner;
  for (const reference of views) {
    const view = reference.deref();
    if (!view || !alive(view)) continue;
    if (view.state === owner) return view.castPiece ?? pieceOf(view);
  }
  for (const reference of views) {
    const view = reference.deref();
    if (!view || !alive(view)) continue;
    const piece = pieceOf(view);
    if (piece?.segments?.includes(owner)) return view.castPiece ?? piece;
  }
  return null;
}

const expressionCloses = new WeakMap();
export function closePromptExpression(owner) { expressionCloses.get(owner)?.(); }

export function openTargetExpression({ anchor, target, piece, owner = target.owner, edit = null }) {
  const global = owner === piece && Array.isArray(piece?.segments);
  const cardReady = card => {
    const index = piece?.segments?.indexOf(card) ?? -1;
    return index >= 0 && !S.isClip(card) && !S.isHeld(card) && !S.isHeld(S.passOf(piece, index)?.segments[0]);
  };
  const canEdit = () => Boolean(piece && S.pieceFamily(piece) === "h3" && target.isValid()
    && (global || cardReady(owner)));
  if (!canEdit()) return null;
  const humanActors = () => target.bindings.filter(row => row.kind === "cast" && row.takes === "person"
    && ["image", "video"].includes(row.mediaKind) && !S.muted(row.thumbnail));
  const actors = humanActors().map(row => ({ handle: row.handle, asset: row.thumbnail }));
  const cards = global ? piece.segments.flatMap((card, index) => cardReady(card) && card.card_id ? [{
    id: card.card_id, label: S.cardName(card) ? "#" + (index + 1) + " " + S.cardName(card) : t("Segment {n}", { n: index + 1 }),
    duration: S.segmentSeconds(card), card, index,
  }] : []) : null;
  const duration = global ? null : S.segmentSeconds(owner);
  const selectedCard = recipe => cards?.find(card => card.id === recipe.card_id);
  const build = recipe => {
    const selection = selectedCard(recipe);
    if (recipe.card_id && (!global || !selection)) throw new Error(t("Choose a card for this expression sequence."));
    validateExpression(recipe, { duration: selection?.duration ?? duration });
    return buildExpression(recipe);
  };
  const checked = recipe => {
    if (!canEdit()) return t(STALE);
    const selection = selectedCard(recipe);
    if ((selection && (!cardReady(selection.card) || piece.segments[selection.index] !== selection.card
          || S.segmentSeconds(selection.card) !== selection.duration))
        || (!global && S.segmentSeconds(owner) !== duration)) return t("The card changed while the expression editor was open.");
    const actor = actors.find(row => row.handle === recipe.actor);
    if (!actor || !humanActors().some(row => row.handle === actor.handle && row.filename === actor.asset?.filename
          && row.mediaKind === actor.asset?.kind)) return t("The cast member changed while the expression editor was open.");
    return target.blockedReason();
  };
  closePromptExpression(owner);
  let close;
  close = openExpressionComposer(anchor, {
    actors, cards: cards?.map(({ id, label, duration }) => ({ id, label, duration })) ?? null,
    cardId: global ? null : owner.card_id, duration, recipe: edit?.recipe, build, current: canEdit,
    requiresAcknowledgement: target.requiresRefineAcknowledgement,
    apply(recipe, _body, { acknowledged = false } = {}) {
      const reason = checked(recipe);
      if (reason) return { ok: false, reason };
      return target.apply({ item: { id: "expression", title: "Expression" }, recipe, text: build(recipe),
        instance: edit?.instance, allowRefined: acknowledged });
    },
    ...(edit && target.remove ? { remove: ({ acknowledged = false } = {}) =>
      target.remove({ instance: edit.instance, allowRefined: acknowledged }) } : {}),
    onClose: () => { if (expressionCloses.get(owner) === close) expressionCloses.delete(owner); },
  });
  if (close) expressionCloses.set(owner, close);
  return close;
}

/** Weak view references refresh source/result panels without rebuilding an
 * editor or invoking commit(), which also owns sampling/LoRA normalization. */
export function registerTechniqueView(host) {
  if (host.mmcTechniqueView) return;
  host.mmcTechniqueView = true;
  views.add(new WeakRef(host));
  if (host.prompt?.hooks && host.state && !host.timeline) installSpeechCutHooks(host);
}

// A cross-cut line belongs to two explicit neighboring shots in ONE pass.
// Never infer a relationship from same tag names in unrelated card scopes.
function installSpeechCutHooks(host) {
  const box = host.prompt;
  const ledger = text => parseDialogue(text).filter(part => part.complete)
    .map(part => parseSpeech(text, part)).filter(Boolean);
  box.hooks.getSpeechCutContext = ({ box: currentBox, owner, range }) => {
    const piece = host.castPiece ?? pieceOf(host), index = piece?.segments?.indexOf(owner) ?? -1;
    if (index < 0 || !range || currentBox.hooks.techniqueField !== "prompt" || S.isClip(owner)) return null;
    const layer = currentBox.hooks.techniqueLayer === "original" ? "original"
      : currentBox.hooks.techniqueLayer === "refined" ? "refined" : "translated";
    const original = currentBox.getValue(), current = ledger(original).find(item => item.start === range.start && item.end === range.end);
    if (!current) return null;
    const pass = S.passOf(piece, index);
    const context = { sameGeneration: pass?.segments.length > 1, piece, owner, index, layer, passStart: pass?.start, passEnd: pass?.end };
    for (const [direction, offset] of [["previous", -1], ["next", 1]]) {
      const at = index + offset, other = piece.segments[at];
      if (!other || at < pass.start || at >= pass.end || S.isClip(other) || activePromptLayer(other) !== layer) continue;
      const text = promptAtLayer(other, layer);
      const candidates = ledger(text).filter(item => JSON.stringify(item.who) === JSON.stringify(current.who));
      // Multiple lines by this speaker need an explicit choice; don't guess.
      if (candidates.length !== 1) continue;
      const match = candidates[0];
      context[direction] = { ...match, owner: other, index: at, layer, source: text,
        stamp: JSON.stringify([other.refined ?? null, other.translations?.prompt ?? null]),
        label: t("Segment {n}", { n: at + 1 }) };
    }
    return context;
  };
  box.hooks.applySpeechCutLink = ({ context, neighbor, linked, direction, current, valid, applyCurrent }) => {
    const piece = host.castPiece ?? pieceOf(host), pass = piece?.segments && S.passOf(piece, context.index);
    const other = neighbor?.owner;
    if (!alive(host) || !valid() || piece !== context.piece || host.state !== current.owner
        || piece.segments[context.index] !== current.owner || piece.segments[neighbor.index] !== other
        || !pass || pass.start !== context.passStart || pass.end !== context.passEnd
        || neighbor.index !== context.index + (direction === "next" ? 1 : -1)
        || neighbor.index < pass.start || neighbor.index >= pass.end
        || current.box.getValue() !== current.original || activePromptLayer(other) !== neighbor.layer
        || promptAtLayer(other, neighbor.layer) !== neighbor.source
        || JSON.stringify([other.refined ?? null, other.translations?.prompt ?? null]) !== neighbor.stamp
        || neighbor.source.slice(neighbor.start, neighbor.end) !== neighbor.raw) return false;
    const raw = direction === "next" ? linked.right : linked.left;
    const text = neighbor.source.slice(0, neighbor.start) + raw + neighbor.source.slice(neighbor.end);
    const scope = { hooks: { techniqueOwner: () => other, techniqueField: "prompt",
      techniqueLayer: neighbor.layer === "translated" ? "translation" : neighbor.layer } };
    const ranges = spliceSpeechRanges(neighbor.source, readSpeechRanges(scope, neighbor.source) ?? automaticSpeechRanges(neighbor.source),
      { start: neighbor.start, end: neighbor.end }, raw, [{ start: 0, end: raw.length, raw, kind: "dialogue" }]);
    if (!ranges) return false;
    const fields = ["prompt", "prompt_sections", "retention_blocks", "speech_ranges"];
    const saved = fields.map(key => [key, Object.hasOwn(other, key), other[key]]);
    const metadataOwner = neighbor.layer === "refined" ? other.refined
      : neighbor.layer === "translated" ? other.translations.prompt : other;
    const oldRanges = metadataOwner.speech_ranges, hadRanges = Object.hasOwn(metadataOwner, "speech_ranges");
    const old = neighbor.source;
    writePromptLayer(other, neighbor.layer, text);
    writeSpeechRanges(scope, text, ranges);
    try { applyCurrent(); }
    catch (error) {
      if (neighbor.layer !== "original") writePromptLayer(other, neighbor.layer, old);
      for (const [key, had, value] of saved) { if (had) other[key] = value; else delete other[key]; }
      if (hadRanges) metadataOwner.speech_ranges = oldRanges; else delete metadataOwner.speech_ranges;
      throw error;
    }
    notify(host, piece, other);
    return true;
  };
}

function notify(host, piece, owner) {
  (host.onPromptCommit ?? host.onCommit)?.();
  for (const reference of [...views]) {
    const view = reference.deref();
    if (!view || !alive(view)) { views.delete(reference); continue; }
    if (pieceOf(view) !== piece) continue;
    if (view.timeline) {
      if (owner === piece) {
        view.refineEpoch = (view.refineEpoch ?? 0) + 1;
        view.promptVersion = (view.promptVersion ?? 0) + 1;
        view.renderGlobalFields?.();
      }
      view.renderTranslations?.(); view.renderBar?.(); view.renderStrip?.();
      view.renderPool?.(); view.renderCast?.(); view.renderReferenceWarnings?.();
    } else if (view.state === owner || owner === piece) {
      view.refineEpoch = (view.refineEpoch ?? 0) + 1;
      view.sectionEditor?.refresh();
      view.prompt?.setValue(view.sectionEditor?.source().body ?? view.state.prompt ?? "");
      view.syncPrompt?.(); view.refinePanel?.render(); view.renderTranslations?.();
      view.renderScopedClearTools?.(); view.renderNotices?.(); view.renderAssetsRow?.();
    }
    view.compiledView?.refresh();
  }
}

function refinementOwnsPrompt(owner, field = "prompt") {
  if (field !== "prompt" && !Array.isArray(owner.segments)) return false;
  const refined = owner.refined;
  if (!refined || refined.enabled === false || field === "prompt" && refined.technique_source_prompt === true) return false;
  return Array.isArray(owner.segments)
    ? Object.hasOwn(refined.replaced ?? {}, field)
    : Boolean(S.refinedBody(owner));
}

function activeResult(owner) {
  return refinementOwnsPrompt(owner) || owner.translations?.prompt?.enabled === true
    && translationFresh(owner, "prompt");
}

function activePromptLayer(owner, field = "prompt") {
  const translation = owner.translations?.[field];
  if (translation?.enabled === true && translation.text?.trim() && translationFresh(owner, field)) return "translated";
  return refinementOwnsPrompt(owner, field) ? "refined" : "original";
}

function promptAtLayer(owner, layer, field = "prompt") {
  if (layer === "translated") return String(owner.translations?.[field]?.text ?? "");
  if (layer === "refined") return String(Array.isArray(owner.segments) ? owner[field] ?? "" : owner.refined?.body ?? "");
  return originalTranslationSource(owner, field);
}

function writePromptLayer(owner, layer, text, field = "prompt") {
  if (layer === "translated") owner.translations[field].text = text;
  else if (layer === "refined") {
    if (Array.isArray(owner.segments)) owner[field] = text;
    else owner.refined.body = text;
  } else if (field !== "prompt") {
    if (Object.hasOwn(owner.refined?.replaced ?? {}, field)) owner.refined.replaced[field] = text;
    else owner[field] = text;
  } else writeOriginal(owner, text);
}

function selectWrittenPrompt(owner) {
  // Keep saved results and all other fields. Only this original-field choice
  // supersedes its prompt refinement; translation freshness remains unchanged.
  if (refinementOwnsPrompt(owner)) owner.refined.technique_source_prompt = true;
  if (owner.translations?.prompt?.enabled === true) owner.translations.prompt.enabled = false;
}

function writeOriginal(owner, text) {
  if (Array.isArray(owner.segments)) {
    if (Object.hasOwn(owner.refined?.replaced ?? {}, "prompt")) owner.refined.replaced.prompt = text;
    else owner.prompt = text;
    return;
  }
  const parsed = splitExplicitPrompt(owner.prompt);
  if (parsed.explicit) {
    // The same narrow legacy migration as SegmentPromptSections: description
    // edits retain independently owned summary/retention and inherited blocks.
    owner.prompt_sections = { ...(owner.prompt_sections ?? {}),
      summary: originalTranslationSource(owner, "summary") };
    if (Array.isArray(owner.retention_blocks)) {
      const legacy = parsed.sections.retention_analysis;
      if (legacy && !owner.retention_blocks.some(block => block.type === "text" && block.text?.trim() === legacy.trim())) {
        owner.retention_blocks = [{ type: "text", text: legacy }, ...owner.retention_blocks];
      }
    } else owner.prompt_sections.retention_analysis = originalTranslationSource(owner, "retention_analysis");
  }
  owner.prompt = text;
}

function cited(text) {
  return new Set([...String(text ?? "").matchAll(/(?:(?<![\w@])|(?<=\(S))@([A-Za-z][A-Za-z0-9_]*(?:-\d+)?)(?![A-Za-z0-9_-])/g)].map(match => match[1]));
}

function descriptionEnd(text, kind) {
  if (kind === "global") return text.length;
  const parsed = splitExplicitPrompt(text);
  const carried = ["subject_definitions", "overall_soundscape", "non_diegetic_music"]
    .filter(field => parsed.sections[field]).map(field => `${field}:\n${parsed.sections[field]}`).join("\n\n");
  // Legacy description editors carry these sections after their prose. An
  // appended visual instruction must stay before that tail, not become music.
  return carried && text.endsWith(carried)
    ? text.slice(0, -carried.length).replace(/\n\n$/, "").length : text.length;
}

function wakeReferences(owner, piece, before, after) {
  if (Array.isArray(owner.segments)) return [];
  const previous = cited(before), wanted = new Set([...cited(after)].filter(handle => !previous.has(handle)));
  for (const subject of piece.subjects ?? owner.cast ?? []) {
    if (wanted.has(subject.handle)) for (const handle of S.subjectFiles(subject)) wanted.add(handle);
  }
  const warnings = [];
  for (const asset of owner.assets ?? []) {
    if (asset.role !== "reference" || !wanted.has(asset.handle) || !S.muted(asset)) continue;
    delete asset.enabled;
    const problem = S.overflow(owner, piece);
    if (problem) {
      asset.enabled = false;
      warnings.push(t("@{handle} stays muted — {problem}", { handle: asset.handle, problem }));
    }
  }
  return warnings;
}

function targetsFor(host, initialOwner, box, field = "prompt") {
  const piece = pieceOf(host), hostOwner = host.state, targets = new Map();
  const spot = box?.captureInsertion?.();
  const contextCurrent = () => alive(host) && pieceOf(host) === piece
    && (!hostOwner || host.state === hostOwner);
  const make = (owner, kind) => {
    const layer = activePromptLayer(owner, field);
    const source = () => promptAtLayer(owner, layer, field);
    const context = techniqueContext({
      id: identityOf(owner), attachedScope: kind === "global" ? "piece" : "card",
      getState: () => ({ prompt: source(), assets: owner.assets ?? [], screens: owner.screens ?? [] }),
      getCast: () => piece.subjects ?? host.castPiece?.subjects ?? owner.cast ?? [],
      getCastAssets: () => castFilesOf(piece.subjects != null ? piece : host.castPiece ?? piece),
      getPool: () => kind === "global" ? [] : piece !== owner && Array.isArray(piece.segments)
        ? piece.assets ?? [] : owner.pool ?? [],
      getScreens: () => kind === "global" ? [] : screenMentions(owner),
      attachBlocked: action => kind === "global" ? null : S.blockedReason(owner, action),
      attachedLabel: () => kind === "global" ? t("Piece references") : t("Attached"),
    });
    let expected = source(), resultStamp = JSON.stringify([owner.refined ?? null, owner.translations?.[field] ?? null]);
    let insertion = owner === initialOwner && (box?.hooks.techniqueLayer === "translation" ? "translated" : box?.hooks.techniqueLayer) === layer
      && box.getValue() === expected ? spot?.start : null;
    const valid = () => contextCurrent() && (kind !== "segment" || !Array.isArray(piece.segments) || piece.segments.includes(owner));
    const label = () => kind === "global" ? t("Global prompt — all segments")
      : Array.isArray(piece.segments) ? t("Segment {n}", { n: piece.segments.indexOf(owner) + 1 }) : t("This prompt");
    const reason = () => !valid() ? STALE : S.isClip(owner)
      ? "This segment is a supplied clip and has no generated prompt."
      : activePromptLayer(owner, field) !== layer || source() !== expected
        || JSON.stringify([owner.refined ?? null, owner.translations?.[field] ?? null]) !== resultStamp ? CHANGED
      : field === "prompt" && kind === "global" && (piece.segments ?? []).some(card => S.refinedBody(card) && card.refined.scope !== "shot") ? LEGACY : "";
    const target = {
      id: identityOf(owner), owner, kind,
      get label() { return `${label()} · ${t(layer === "translated" ? "Translated" : layer === "refined" ? "Refined result" : "Original text")}`; },
      get subjects() { return context.bindings().filter(row => row.kind === "cast"); },
      get bindings() { return context.bindings(); },
      getPreviewHooks: () => context.previewHooks(),
      get duration() { return kind === "segment" && Number.isFinite(owner.duration_s) ? owner.duration_s : null; },
      isValid: valid, blockedReason: () => reason() ? t(reason()) : "", getText: source,
      apply({ item, text, recipe, items }) {
        const blocked = reason();
        if (blocked) return { ok: false, reason: blocked };
        const batch = items ?? [{ item, text, recipe }];
        if (!batch.length) return { ok: false, reason: "Choose at least one target." };
        // Serialize every item before changing the owner: a malformed later
        // layer must never leave half of an environment composition inserted.
        const raw = batch.map(entry => serializeTechnique({ id: entry.item?.id, title: entry.item?.title,
          text: entry.text, recipe: entry.recipe })).join(" ");
        const replacingSilence = field === "soundscape" && /^n\/a$/i.test(expected.trim());
        const sourceText = replacingSilence ? "" : expected;
        const end = field === "prompt" ? descriptionEnd(sourceText, kind) : sourceText.length;
        const at = Number.isInteger(insertion) ? Math.max(0, Math.min(end, insertion)) : end;
        const before = sourceText.slice(0, at), after = sourceText.slice(at);
        const lead = before && !/\s$/.test(before) ? " " : "";
        const tail = after && !/^\s/.test(after) ? " " : "";
        const inserted = lead + raw + tail, next = before + inserted + after;
        const scope = { hooks: { techniqueOwner: () => owner, techniqueField: field,
          techniqueLayer: layer === "translated" ? "translation" : layer } };
        const ranges = spliceSpeechRanges(expected, readSpeechRanges(scope, expected) ?? automaticSpeechRanges(expected),
          replacingSilence ? { start: 0, end: expected.length } : { start: at, end: at }, inserted);
        if (!ranges) return { ok: false, reason: CHANGED };
        writePromptLayer(owner, layer, next, field);
        writeSpeechRanges(scope, next, ranges);
        const warnings = wakeReferences(owner, piece, expected, next);
        notify(host, piece, owner);
        expected = source(); resultStamp = JSON.stringify([owner.refined ?? null, owner.translations?.[field] ?? null]);
        insertion = at + lead.length + raw.length + tail.length;
        return { ok: true, warnings };
      },
    };
    return target;
  };
  const current = () => {
    const owners = Array.isArray(piece?.segments)
      ? [[piece, "global"], ...piece.segments.map(owner => [owner, "segment"])] : [[initialOwner, "segment"]];
    return owners.map(([owner, kind]) => {
      if (!targets.has(owner)) targets.set(owner, make(owner, kind));
      return targets.get(owner);
    });
  };
  const list = current();
  return { target: list.find(target => target.owner === initialOwner) ?? list[0], targets: list, getTargets: current };
}

export function composerButton(label, open, glyph = "video") {
  const button = el("button", { class: "mmc-pill mmc-composer-open", type: "button",
    onpointerdown: event => event.preventDefault(), onclick: event => { event.stopPropagation(); open(event.currentTarget); } },
    [icon(glyph, 12), el("span", { text: t(label) })]);
  button.mmcLocaleView = { refreshLocale: () => { button.querySelector("span").textContent = t(label); } };
  watchUiLocale(button.mmcLocaleView); return button;
}
export function openPromptComposer(host, kind, anchor) {
  const timeline = Boolean(host.timeline), owner = timeline ? host.timeline : host.state;
  const field = kind === "environment" ? "soundscape" : "prompt";
  let box = timeline ? field === "prompt" ? host.promptBox : host.soundscapeBox : host.prompt;
  if (kind === "expression") {
    const layer = activePromptLayer(owner);
    if (layer === "translated") {
      const panel = host.translationPanels?.get(field);
      box = (timeline ? panel?.prompt : panel?.panel?.prompt) ?? box;
    } else if (layer === "refined") {
      const refined = timeline ? host.globalRefinedViews?.get(field)?.box : host.refinePanel?.promptBoxes?.get("body");
      box = refined?.promptBox ?? refined ?? box;
    }
  }
  const { target } = targetsFor(host, owner, box, field);
  if (kind === "screen-text") return openScreenTextComposer({ target });
  if (kind === "environment") return openEnvironmentComposer({ target });
  if (kind === "expression") return openTargetExpression({ target, anchor, piece: host.castPiece ?? pieceOf(host) });
}

// Personal prompt chips and already-saved cinematic chips keep their wording
// editable even when the creation catalogue is not installed.
export function openSavedPromptChip(target, technique) {
  const previousFocus = document.activeElement;
  const label = t("Edit prompt");
  const input = el("textarea", { rows: 6, required: true, "aria-label": t("Prompt") });
  input.value = technique.text;
  const confirmation = el("input", { type: "checkbox", onchange: updateApply });
  const approval = el("label", { class: "mmc-saved-chip-approval",
    hidden: !target.requiresRefineAcknowledgement?.() }, [
    confirmation, el("span", { text: t("Use the written prompt for generation and keep existing refinement and translation results") }),
  ]);
  const notice = el("p", { class: "mmc-saved-chip-notice", role: "status" });
  const save = el("button", { type: "submit", class: "mmc-pill active", text: t("Save changes") });
  const remove = el("button", { type: "button", class: "mmc-pill", text: t("Remove"),
    onclick: () => commit(() => target.remove({ instance: technique.instance, allowRefined: confirmation.checked })) });
  function updateApply() {
    const reason = target.blockedReason?.() || "";
    const requiresApproval = target.requiresRefineAcknowledgement?.() && !confirmation.checked;
    remove.disabled = Boolean(reason || requiresApproval);
    save.disabled = remove.disabled || !input.value.trim();
    notice.textContent = reason;
  }
  function commit(apply) {
    updateApply();
    if (remove.disabled) return;
    try {
      const result = apply();
      if (result?.ok) close();
      else notice.textContent = t(result?.reason || "The technique chip could not be changed.");
    } catch (error) {
      notice.textContent = t(error.message || "The technique chip could not be changed.");
    }
  }
  function close() {
    unmount();
    previousFocus?.focus?.({ preventScroll: true });
  }
  input.addEventListener("input", updateApply);
  const dialog = el("form", { class: "mmc-modal mmc-saved-chip-dialog", role: "dialog",
    "aria-modal": true, "aria-label": label, onsubmit: event => {
      event.preventDefault();
      if (input.value.trim()) commit(() => target.apply({
        item: { id: technique.id, title: technique.title }, text: input.value, recipe: technique.recipe,
        instance: technique.instance, allowRefined: confirmation.checked,
      }));
    } }, [
    el("div", { class: "mmc-modal-head" }, [el("strong", { text: technique.title || label }),
      el("button", { type: "button", class: "mmc-close", "aria-label": t("Close"), onclick: close }, [icon("close", 16)])]),
    el("div", { class: "mmc-saved-chip-body" }, [input, approval, notice]),
    el("div", { class: "mmc-saved-chip-actions" }, [remove,
      el("button", { type: "button", class: "mmc-pill", text: t("Cancel"), onclick: close }), save]),
  ]);
  const overlay = el("div", { class: "mmc-overlay" }, [dialog]);
  const unmount = mountOverlay(overlay, close, { abovePopovers: true });
  updateApply();
  input.focus({ preventScroll: true });
  return close;
}

// A result-layer chip is edited in its own PromptBox. Its onInput callback is
// already bound to that precise original/refinement/override field; never find
// a different layer by a matching label or technique ID.
setTechniqueEditor(({ box, technique }) => {
  const expected = box.getValue(), owner = box.hooks.techniqueOwner?.();
  const original = owner && box.hooks.techniqueLayer === "original"
    && box.hooks.techniqueField === "prompt";
  const resultStamp = original ? JSON.stringify([owner.refined ?? null, owner.translations?.prompt ?? null]) : null;
  const valid = () => box.root.isConnected && box.root.contentEditable !== "false"
    && !box.root.closest("[inert]") && (!owner || box.hooks.techniqueOwner?.() === owner);
  const reason = () => !valid() ? STALE : box.getValue() !== expected
    || original && JSON.stringify([owner.refined ?? null, owner.translations?.prompt ?? null]) !== resultStamp
    || expected.slice(technique.start, technique.end) !== technique.raw
    ? "This technique chip changed. Reopen it before saving." : "";
  const change = (raw, allowRefined) => {
    if (original && activeResult(owner) && !allowRefined) return { ok: false,
      reason: "An active refinement or translation replaces this written prompt during generation." };
    const refined = owner?.refined, translation = owner?.translations?.prompt;
    const hadFlag = refined && Object.hasOwn(refined, "technique_source_prompt"), flag = refined?.technique_source_prompt;
    const hadEnabled = translation && Object.hasOwn(translation, "enabled"), enabled = translation?.enabled;
    if (original && allowRefined) selectWrittenPrompt(owner);
    const ok = box.replaceTechnique(technique, raw);
    if (!ok && original && allowRefined) {
      if (refined) { if (hadFlag) refined.technique_source_prompt = flag; else delete refined.technique_source_prompt; }
      if (translation) { if (hadEnabled) translation.enabled = enabled; else delete translation.enabled; }
    }
    return { ok, reason: "The technique chip could not be changed." };
  };
  const context = techniqueContext({
    id: identityOf(box), getState: () => box.hooks.getState(),
    getCast: () => box.hooks.getCast?.() ?? [], getPool: () => box.hooks.getPool?.() ?? [],
    getCastAssets: () => {
      const piece = castPieceForBox(owner);
      return piece ? castFilesOf(piece) : null;
    },
    getScreens: () => box.hooks.getScreens?.() ?? [],
    attachedScope: Array.isArray(owner?.segments) ? "piece" : "card",
    attachBlocked: action => box.hooks.attachBlocked?.(action) ?? null,
    attachedLabel: () => box.hooks.attachedLabel?.() ?? t("Attached"),
    finalCatalog: box.hooks.finalCatalog ? () => box.hooks.finalCatalog() : null,
  });
  const target = {
    id: identityOf(box), owner, kind: Array.isArray(owner?.segments) ? "global" : owner ? "segment" : "prompt",
    label: t("This prompt"),
    isValid: valid, blockedReason: () => reason() ? t(reason()) : "", getText: () => box.getValue(),
    get subjects() { return context.bindings().filter(row => row.kind === "cast"); },
    get bindings() { return context.bindings(); },
    getPreviewHooks: () => context.previewHooks(),
    get duration() { return !Array.isArray(owner?.segments) && Number.isFinite(owner?.duration_s) ? owner.duration_s : null; },
    requiresRefineAcknowledgement: () => Boolean(original && activeResult(owner)),
    warning: () => original && activeResult(owner)
      ? t("An active refinement or translation replaces this written prompt during generation.") : "",
    apply({ item, text, recipe, items, instance, allowRefined = false }) {
      if (items) {
        if (items.length !== 1) return { ok: false, reason: STALE };
        ({ item, text, recipe, instance = technique.instance } = items[0]);
      }
      const blocked = reason();
      if (blocked || instance !== technique.instance) return { ok: false, reason: blocked || STALE };
      const raw = serializeTechnique({ id: item?.id ?? technique.id, instance: technique.instance,
        title: item?.title ?? technique.title, text, recipe });
      return change(raw, allowRefined);
    },
    remove({ instance, allowRefined = false }) {
      const blocked = reason();
      if (blocked || instance !== technique.instance) return { ok: false, reason: blocked || STALE };
      return change("", allowRefined);
    },
  };
  if (technique.recipe?.kind === "environment") return openEnvironmentComposer({ target, edit: technique });
  if (technique.recipe?.kind === "screen-text") return openScreenTextComposer({ target, edit: technique });
  if (technique.recipe?.kind === "expression") return openTargetExpression({ target, edit: technique,
    anchor: box.root, piece: castPieceForBox(owner) });
  return openSavedPromptChip(target, technique);
});
