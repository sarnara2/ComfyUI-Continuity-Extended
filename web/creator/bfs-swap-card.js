import { composeSwapPrompt, newSwapRow, normalizeSwapRows } from "./bfs-swap-prompt.js";
import { normalizeSpeechRangeRecord, sourceSpeechRangeRecord, spliceSpeechRanges, transformSpeechRangeRecord } from "./speech-ranges.js";
import { automaticSpeechRanges, parseDialogue } from "./dialogue.js";
import { parseTechniques, serializeTechnique } from "./technique-syntax.js";

const AA_SWAP_CHIP = "personal-prompt/swap-composer";
const DEFAULT_GUIDE = "the guide video";
const SOURCE_SLOT = /^(?:(At the start of |In )(the guide video|@[A-Za-z][\w-]*)(?=, (?:identify |replace the object ))|(Replace the (?:main )?person in )(the guide video|@[A-Za-z][\w-]*)(?= with ))/gmu;
const FIRST_DESTINATION = /^(Replace the (?:main )?person in (?:the guide video|@[A-Za-z][\w-]*) with )(@[A-Za-z][\w-]*)(?=\.)/u;

const stringList = values => Array.isArray(values) ? [...new Set(values.filter(value => typeof value === "string" && value))] : [];

function swapSource(text, from, to) {
  return text.replace(SOURCE_SLOT, (full, first, firstTag, second, secondTag) =>
    (firstTag || secondTag) === from ? (first || second) + to : full);
}

function defaultBfsPrompt(source, target) {
  const replace = `Replace the main person in ${source} with ${target}.`;
  return {
    summary: `${replace} Keep the source scene, camera, timing, and complete performance.`,
    body: [
      `${replace} Have the replacement take the original person's exact place throughout the shot. ` +
      "Match the source timing, pose, gestures, hand and arm movements, head turns, gaze, lip movements, and facial expressions. " +
      "Keep the other people and the source environment, background, lighting, colors, camera movement, and framing.",
      "Use the attached replacement references for the new person's identity, face, hair, skin, body shape, proportions, and clothing. " +
      "Keep that appearance consistent from frame to frame. Prevent identity drift, clothing changes, texture crawling, and flicker.",
    ].join("\n\n"),
  };
}

// This belongs to the prompt editor. Generation reads the card's prompt fields.
export function cleanBfsSwapPreset(value) {
  if (!value || !Array.isArray(value.rows)) return null;
  const insertions = stringList(value.insertions);
  const paused = Array.isArray(value.paused) ? value.paused.flatMap(row =>
    typeof row?.slot === "string" && typeof row.before === "string" && typeof row.after === "string"
      ? [{ slot: row.slot, before: row.before, after: row.after,
        ...(normalizeSpeechRangeRecord(row.speech, row.before) ? { speech: row.speech } : {}) }]
      : []) : [];
  return { rows: normalizeSwapRows(value.rows),
    ...(typeof value.block === "string" && value.block ? { block: value.block } : {}),
    ...(typeof value.default_summary === "string" && value.default_summary ? { default_summary: value.default_summary } : {}),
    ...(value.pending === true && value.block ? { pending: true } : {}),
    ...(value.suspended === true && (value.block || paused.length) ? { suspended: true } : {}),
    ...(insertions.length ? { insertions } : {}),
    ...(paused.length ? { paused } : {}),
    ...(paused.length && typeof value.pausedGuide === "string" ? { pausedGuide: value.pausedGuide } : {}) };
}

export function bfsSwapRows(card, targets = []) {
  const saved = normalizeSwapRows(card.bfs_swap_preset?.rows);
  return saved.length ? saved : [newSwapRow(targets[0]?.tag ?? "@subject")];
}

function guideTagForPrompt(card) {
  const guide = card.aligned_guide;
  return guide?.enabled && guide.asset?.handle ? "@" + guide.asset.handle : "";
}

export function remapBfsSwapPreset(value, rewrite, newOwner = false) {
  if (!value) return value;
  const rows = value.rows?.map(row => ({ ...row, tag: rewrite(row.tag) }));
  const block = value.block ? rewrite(value.block) : undefined;
  const defaultSummary = value.default_summary ? rewrite(value.default_summary) : undefined;
  const insertions = value.insertions?.map(rewrite);
  const pausedGuide = value.pausedGuide ? rewrite(value.pausedGuide) : undefined;
  const paused = value.paused?.map(row => ({ ...row, before: rewrite(row.before), after: rewrite(row.after),
    ...(row.speech ? { speech: transformSpeechRangeRecord(row.speech, rewrite) } : {}) }));
  if (!rows || (rows.every((row, i) => row.tag === value.rows[i].tag)
    && block === value.block && defaultSummary === value.default_summary
    && insertions?.every((text, i) => text === value.insertions[i]) !== false
    && paused?.every((row, i) => row.before === value.paused[i].before && row.after === value.paused[i].after) !== false
    && pausedGuide === value.pausedGuide && !(newOwner && value.pending))) return value;
  const next = { ...value, rows, ...(block ? { block } : {}),
    ...(insertions ? { insertions } : {}), ...(paused ? { paused } : {}) };
  if (defaultSummary) next.default_summary = defaultSummary;
  if (pausedGuide) next.pausedGuide = pausedGuide;
  if (newOwner) delete next.pending;
  return next;
}

export function rememberBfsTextInsertion(card, text) {
  if (!card?.aligned_guide?.enabled) return;
  const tag = guideTagForPrompt(card) || DEFAULT_GUIDE;
  if (swapSource(text, tag, "") === text) return;
  const saved = card.bfs_swap_preset ??= { rows: [] };
  saved.insertions = stringList([...(saved.insertions ?? []), text]);
}

export function initializeBfsSwapPrompt(card, targets, previousTag) {
  const saved = card.bfs_swap_preset;
  if (saved) {
    const priorSource = saved.pausedGuide ?? previousTag;
    if (saved.suspended) {
      if (!saved.paused && saved.block && !card.prompt) card.prompt = saved.block;
      const paused = new Map(saved.paused?.map(row => [row.slot, row]));
      if (paused.has("source:summary")) card.prompt_sections ??= {};
      for (const field of bfsTextFields(card)) {
        const row = paused.get(field.slot);
        if (row && (field.owner[field.key] ?? "") === row.after) storeField(field, row.before, row.speech);
      }
    }
    delete saved.suspended;
    delete saved.paused;
    delete saved.pausedGuide;
    syncBfsGuidePrompt(card, priorSource);
    resolvePendingBfsTarget(card, targets);
    return;
  }
  // Remember even an authored card with an empty recipe. A later deletion is
  // an edit and must survive toggling the guide or reopening the project.
  card.bfs_swap_preset = { rows: [] };
  if (card.prompt?.trim() || card.refined?.body?.trim() || card.translations?.prompt?.text?.trim()) return;
  const rows = bfsSwapRows(card, targets);
  const { body, summary } = defaultBfsPrompt(guideTagForPrompt(card) || DEFAULT_GUIDE, rows[0].tag);
  card.prompt = body;
  const preset = card.bfs_swap_preset = { rows, block: body, ...(!targets.length ? { pending: true } : {}) };
  if (!card.prompt_sections?.summary?.trim() && !card.refined?.sections?.summary?.trim()
      && !card.translations?.summary?.text?.trim()) {
    (card.prompt_sections ??= {}).summary = summary;
    preset.default_summary = summary;
  }
}

export function suspendBfsSwapPrompt(card) {
  const from = guideTagForPrompt(card) || DEFAULT_GUIDE;
  const paused = updateSwapFields(card, from, null);
  if (!paused.length) return;
  const saved = card.bfs_swap_preset ??= { rows: [] };
  saved.suspended = true;
  saved.paused = paused;
  saved.pausedGuide = from;
}

export function resolvePendingBfsTarget(card, targets) {
  const saved = card.bfs_swap_preset;
  if (!saved?.pending) return;
  if (card.prompt !== saved.block || card.refined?.body?.trim() || card.translations?.prompt?.text?.trim()) {
    delete saved.pending;
    return;
  }
  if (!targets.length) return;
  // The source can also be a citation. Bind only the destination slot.
  const [row] = saved.rows ?? [];
  if (saved.rows?.length === 1 && FIRST_DESTINATION.exec(saved.block)?.[2] === row.tag) {
    const tag = targets[0].tag;
    const replaceTarget = text => text.replace(FIRST_DESTINATION, (_, prefix) => prefix + tag);
    saved.block = replaceTarget(saved.block);
    saved.rows = [{ ...row, tag }];
    card.prompt = saved.block;
    if (saved.default_summary && card.prompt_sections?.summary === saved.default_summary) {
      saved.default_summary = replaceTarget(saved.default_summary);
      card.prompt_sections.summary = saved.default_summary;
    }
  }
  delete saved.pending;
}

/** A guide change moves the source slot of authored BFS instructions only. */
export function syncBfsGuidePrompt(card, previousTag = DEFAULT_GUIDE) {
  const tag = guideTagForPrompt(card);
  if (tag && previousTag !== tag) updateSwapFields(card, previousTag, tag);
}

/** A pre-registration take had the same video and prompt, but no shelf alias. */
export function withoutBfsGuideAlias(card, preset) {
  const handle = card.aligned_guide?.asset?.handle;
  if (!handle) return card;
  const copy = structuredClone(card);
  if (preset) copy.bfs_swap_preset = structuredClone(preset);
  updateSwapFields(copy, "@" + handle, DEFAULT_GUIDE);
  delete copy.bfs_swap_preset;
  delete copy.aligned_guide.asset.handle;
  return copy;
}

function* bfsTextFields(card) {
  const slot = (owner, key, name, recordOwner = owner, recordKey = key) => ({ owner, key, slot: name, recordOwner, recordKey });
  yield slot(card, "prompt", "prompt");
  for (const field of ["soundscape", "music"]) {
    if (typeof card[field] === "string") yield slot(card, field, field);
  }
  for (const field of ["summary", "retention_analysis"]) {
    if (card.prompt_sections) yield slot(card.prompt_sections, field, "source:" + field, card);
    if (card.refined?.sections) yield slot(card.refined.sections, field, "refined:" + field, card.refined);
  }
  for (const [index, block] of (card.retention_blocks ?? []).entries()) {
    if (block?.type === "text") yield slot(block, "text", "retention:" + index, block, "retention_analysis");
  }
  if (card.refined) yield slot(card.refined, "body", "refined:prompt", card.refined, "prompt");
  for (const [field, row] of Object.entries(card.translations ?? {})) {
    if (row) yield slot(row, "text", "translated:" + field, row, field);
  }
}

function storeField({owner, key, recordOwner, recordKey}, text, record) {
  owner[key] = text;
  if (record) (recordOwner.speech_ranges ??= {})[recordKey] = record;
  else if (recordOwner.speech_ranges) delete recordOwner.speech_ranges[recordKey];
}

function updateSwapFields(card, from, to) {
  const saved = card.bfs_swap_preset;
  const paused = [];
  for (const field of bfsTextFields(card)) {
    const before = field.owner[field.key];
    if (typeof before !== "string" || !before) continue;
    const speech = sourceSpeechRangeRecord(field.recordOwner, field.recordKey, before);
    const edits = swapFieldEdits(before, speech, from, to, saved, field.slot);
    if (!edits.length) continue;
    let after = before, ranges = speech?.ranges;
    for (const original of edits) {
      const edit = to === null ? removeParagraph(after, original) : original;
      if (ranges) ranges = spliceSpeechRanges(after, ranges, edit, edit.text);
      after = after.slice(0, edit.start) + edit.text + after.slice(edit.end);
    }
    if (to === null) {
      paused.push({ slot: field.slot, before, after, ...(speech ? { speech } : {}) });
    }
    storeField(field, after, ranges ? { version:1, text:after, ranges } : null);
    if (to === null && !after && field.slot === "source:summary" && before === saved?.default_summary) {
      delete field.owner[field.key];
    }
  }
  if (to !== null && saved) {
    if (saved.block) saved.block = swapSource(saved.block, from, to);
    if (saved.default_summary) saved.default_summary = swapSource(saved.default_summary, from, to);
    if (saved.insertions) saved.insertions = saved.insertions.map(text => swapSource(text, from, to));
  }
  return paused;
}

function removeParagraph(text, edit) {
  const left = text.slice(0, edit.start), right = text.slice(edit.end);
  const before = /\r?\n(?:[ \t]*\r?\n)+[ \t]*$/u.exec(left)?.[0];
  const after = /^[ \t]*\r?\n(?:[ \t]*\r?\n)+/u.exec(right)?.[0];
  if (!left.trim() && (!right.trim() || after)) {
    return { ...edit, start:0, end:!right.trim() ? text.length : edit.end + after.length };
  }
  if (before && !right.trim()) return { ...edit, start:edit.start - before.length, end:text.length };
  if (before && after) return { ...edit, end:edit.end + after.length };
  return edit;
}

function swapFieldEdits(before, speech, from, to, saved, slot) {
  const edits = [];
  const changed = text => swapSource(text, from, to ?? "");
  const add = (start, end, text) => {
    if (!edits.some(edit => edit.start < end && edit.end > start)) edits.push({start, end, text:to === null ? "" : text});
  };
  const literal = [...(speech?.ranges ?? automaticSpeechRanges(before)), ...parseDialogue(before)];
  for (const span of parseTechniques(before)) {
    if (span.id !== AA_SWAP_CHIP) continue;
    if (literal.some(range => range.start < span.end && range.end > span.start)) continue;
    const text = changed(span.text);
    if (text !== span.text) add(span.start, span.end, to === null ? "" : serializeTechnique({ ...span, text }));
  }
  const known = stringList([slot === "prompt" && saved?.block, slot === "source:summary" && saved?.default_summary,
    ...(saved?.insertions ?? [])]);
  const edited = known.filter(text => !before.includes(text));
  const legacy = saved?.insertions?.length ? [] : before.split(/\n\s*\n/u).map(text => text.trim())
    .filter(text => legacySwapParagraph(text) && !edited.some(prior => sameLegacySwapStart(prior, text)));
  const blocks = stringList([...known, ...legacy]);
  for (const text of blocks) {
    const next = changed(text);
    if (text === next) continue;
    const start = ownedBlockPosition(before, text, speech, saved?.insertions?.includes(text));
    if (start >= 0) add(start, start + text.length, next);
  }
  return edits.sort((left, right) => right.start - left.start);
}

function legacySwapParagraph(text) {
  // Before insertion provenance, only full generated paragraphs can be
  // recognized safely. Quoted/spoken text is still excluded by the caller.
  return /^(?:(?:At the start of |In |Replace the (?:main )?person in )(?:the guide video|@[A-Za-z][\w-]*))/u.test(text)
    && /(?:Keep the original movement, expressions, camera framing, and background\.(?: Leave everyone else unchanged\.)?|Keep everything else in the scene unchanged\.)$/u.test(text);
}

function sameLegacySwapStart(first, second) {
  const source = text => text.match(/^(At the start of |In |Replace the (?:main )?person in )(?:the guide video|@[A-Za-z][\w-]*)/u)?.[0];
  const start = source(first);
  return start && start === source(second);
}

function ownedBlockPosition(text, block, record, inline = false) {
  if (!block || !text.includes(block)) return -1;
  const embedded = [...(record?.ranges ?? automaticSpeechRanges(text)), ...parseDialogue(text), ...parseTechniques(text)];
  const quotes = [...text.matchAll(/"(?:\\.|[^"\\])*"|“[^”]*”/gu)];
  let found = -1;
  for (let at = text.indexOf(block); at >= 0; at = text.indexOf(block, at + block.length)) {
    const end = at + block.length;
    if (!inline && ((at && !/\s/u.test(text[at - 1])) || (end < text.length && !/\s/u.test(text[end])))) continue;
    if (embedded.some(span => span.start < end && span.end > at)) continue;
    if (quotes.some(quote => quote.index < at && at < quote.index + quote[0].length)) continue;
    if (found !== -1) return -1;
    found = at;
  }
  return found;
}

/** Replace only the previously inserted paragraph(s). User-authored prose
 * around it, including confirmed speech ranges, remains part of this card. */
export function writeBfsSwapPrompt(card, rows) {
  const result = composeSwapPrompt(rows, {guideTag:guideTagForPrompt(card)});
  if (!result.text || result.issues.length) return null;
  const before = String(card.prompt ?? "");
  const saved = card.bfs_swap_preset;
  const block = saved?.block;
  const record = sourceSpeechRangeRecord(card, "prompt", before);
  const at = ownedBlockPosition(before, block, record);
  const replace = at >= 0;
  const start = replace ? at : before.length;
  const end = replace ? at + block.length : start;
  let separator = "";
  if (!replace && before && !before.endsWith("\n\n")) separator = before.endsWith("\n") ? "\n" : "\n\n";
  const insert = separator + result.text;
  const text = before.slice(0, start) + insert + before.slice(end);
  if (record && text !== before) {
    const ranges = spliceSpeechRanges(before, record.ranges, { start, end }, insert);
    if (ranges) card.speech_ranges.prompt = { version: 1, text, ranges };
  }
  card.prompt = text;
  if (saved?.default_summary && card.prompt_sections?.summary === saved.default_summary) {
    delete card.prompt_sections.summary;
    if (card.speech_ranges) delete card.speech_ranges.summary;
  }
  card.bfs_swap_preset = { rows: normalizeSwapRows(rows), block: result.text,
    ...(saved?.insertions ? { insertions: saved.insertions } : {}) };
  return text;
}
