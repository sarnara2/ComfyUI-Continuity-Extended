// Confirmed speech boundaries belong to one exact text and one editing layer.
// Offsets use JavaScript UTF-16 units, as do DOM selections and String.slice.
const localRecords = new WeakMap();
const object = value => value && typeof value === "object" && !Array.isArray(value);
const safeField = field => typeof field === "string" && field.length > 0
  && !["__proto__", "prototype", "constructor"].includes(field);
const boundary = (text, at) => !(at > 0 && at < text.length
  && /[\uD800-\uDBFF]/.test(text[at - 1]) && /[\uDC00-\uDFFF]/.test(text[at]));

export function normalizeSpeechRangeRecord(value, text = value?.text) {
  if (!object(value) || value.version !== 1 || typeof value.text !== "string"
      || value.text !== text || !Array.isArray(value.ranges)) return null;
  const ranges = [];
  let previous = 0;
  for (const range of value.ranges) {
    if (!object(range) || !Number.isInteger(range.start) || !Number.isInteger(range.end)
        || range.start < previous || range.end <= range.start || range.end > text.length
        || !boundary(text, range.start) || !boundary(text, range.end)
        || !["dialogue", "sound"].includes(range.kind) || typeof range.raw !== "string"
        || range.raw !== text.slice(range.start, range.end)) return null;
    ranges.push({ start: range.start, end: range.end, kind: range.kind, raw: range.raw });
    previous = range.end;
  }
  return { version: 1, text, ranges };
}

export function normalizeSpeechRangeMap(value) {
  const out = {};
  if (!object(value)) return out;
  for (const [field, candidate] of Object.entries(value)) {
    const record = safeField(field) && normalizeSpeechRangeRecord(candidate);
    if (record) out[field] = record;
  }
  return out;
}

export function speechRangeData(owner, values = null) {
  const records = normalizeSpeechRangeMap(owner?.speech_ranges);
  for (const [field, text] of Object.entries(values ?? {})) {
    const record = records[field];
    if (!record || typeof text !== "string" || record.text === text) continue;
    // Serializers trim refined bodies at both ends; that is two edits, not
    // one replacement spanning (and revoking) every selected chip between.
    const leading = record.text.length - record.text.trimStart().length;
    const ranges = text === record.text.trim()
      ? sliceSpeechRanges(record.ranges, leading, leading + text.length)
      : rebaseSpeechRanges(record.text, text, record.ranges);
    if (ranges) records[field] = { version: 1, text, ranges };
    else delete records[field];
  }
  return Object.keys(records).length ? { speech_ranges: records } : {};
}

export function sliceSpeechRanges(ranges, start, end) {
  if (!Array.isArray(ranges)) return null;
  return ranges.filter(range => range.start >= start && range.end <= end)
    .map(range => ({ ...range, start: range.start - start, end: range.end - start }));
}

function scope(box, create = false) {
  const hooks = box?.hooks ?? {}, field = hooks.techniqueField;
  if (!safeField(field)) return null;
  const slot = hooks.chipSlot?.();
  // A detached block/card must never write into a replacement owner's field.
  if (slot === null) return null;
  if (object(slot)) return { owner: slot, field };
  const owner = hooks.techniqueOwner?.();
  if (!object(owner)) return null;
  if (hooks.techniqueLayer === "refined") {
    if (!object(owner.refined) && create) owner.refined = {};
    if (!object(owner.refined)) return null;
    return { owner: owner.refined, field };
  }
  if (hooks.techniqueLayer === "translation") {
    const row = owner.translations?.[field];
    return object(row) ? { owner: row, field } : null;
  }
  return { owner, field };
}

export function readSpeechRanges(box, text) {
  const target = scope(box);
  const value = target ? target.owner.speech_ranges?.[target.field] : localRecords.get(box);
  return normalizeSpeechRangeRecord(value, text)?.ranges ?? null;
}

export function writeSpeechRanges(box, text, ranges) {
  const record = normalizeSpeechRangeRecord({ version: 1, text, ranges }, text);
  if (!record || !object(box)) return false;
  const target = scope(box, true);
  if (target) {
    target.owner.speech_ranges = { ...normalizeSpeechRangeMap(target.owner.speech_ranges), [target.field]: record };
    localRecords.delete(box);
  } else localRecords.set(box, record);
  return true;
}

/** Apply a known edit without confusing identical text elsewhere in the field. */
export function spliceSpeechRanges(before, ranges, selection, insertedText, insertedRanges = []) {
  const source = normalizeSpeechRangeRecord({ version: 1, text: before, ranges });
  const added = normalizeSpeechRangeRecord({ version: 1, text: insertedText, ranges: insertedRanges });
  const { start, end } = selection ?? {};
  if (!source || !added || !Number.isInteger(start) || !Number.isInteger(end)
      || start < 0 || end < start || end > before.length || !boundary(before, start) || !boundary(before, end)) return null;
  const delta = insertedText.length - (end - start);
  const after = before.slice(0, start) + insertedText + before.slice(end);
  const kept = source.ranges.flatMap(range => {
    if (range.end <= start) return [{ ...range }];
    if (range.start >= end) return [{ ...range, start: range.start + delta, end: range.end + delta }];
    if (!added.ranges.length && start >= range.start && end <= range.end
        && (start > range.start || end < range.end) && range.end + delta > range.start) {
      return [{ ...range, end: range.end + delta, raw: after.slice(range.start, range.end + delta) }];
    }
    return []; // An edit spanning a boundary revokes only the overlapping chips.
  });
  for (const range of added.ranges) kept.push({ ...range, start: range.start + start, end: range.end + start });
  kept.sort((a, b) => a.start - b.start);
  return normalizeSpeechRangeRecord({ version: 1, text: after, ranges: kept })?.ranges ?? null;
}

/** Fallback for a single native input edit. Explicit operations use splice. */
export function rebaseSpeechRanges(before, after, ranges) {
  if (typeof before !== "string" || typeof after !== "string") return null;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  if (!boundary(before, start) || !boundary(after, start)) start--;
  let oldEnd = before.length, newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
  if (!boundary(before, oldEnd) || !boundary(after, newEnd)) { oldEnd++; newEnd++; }
  return spliceSpeechRanges(before, ranges, { start, end: oldEnd }, after.slice(start, newEnd));
}

export function sourceSpeechRangeRecord(owner, field, text, kind = "original", infer = null) {
  const host = kind === "refined" && owner?.refined ? owner.refined : owner;
  const direct = normalizeSpeechRangeRecord(host?.speech_ranges?.[field], text);
  if (direct || kind !== "original" || field !== "retention_analysis" || !Array.isArray(owner?.retention_blocks)) return direct;
  const parts = owner.retention_blocks.filter(block => block?.type === "text")
    .map(block => ({ text: String(block.text ?? ""), record: block.speech_ranges?.[field] }));
  if (parts.map(part => part.text).join("\n\n") !== text) return null;
  return joinSpeechRangeRecords(parts, "\n\n", infer);
}

export function joinSpeechRangeRecords(parts, separator = "", infer = null) {
  if (!Array.isArray(parts) || !parts.some(part => normalizeSpeechRangeRecord(part.record, part.text))) return null;
  let text = "";
  const ranges = [];
  for (const [index, part] of parts.entries()) {
    if (typeof part.text !== "string") return null;
    if (index) text += separator;
    const selected = normalizeSpeechRangeRecord(part.record, part.text)?.ranges ?? infer?.(part.text);
    if (!Array.isArray(selected)) return null;
    const valid = normalizeSpeechRangeRecord({ version: 1, text: part.text, ranges: selected });
    if (!valid) return null;
    for (const range of valid.ranges) ranges.push({ ...range, start: range.start + text.length, end: range.end + text.length });
    text += part.text;
  }
  return { version: 1, text, ranges };
}

/** Replace only affected result fields; unaffected layer metadata stays intact. */
export function mergeSpeechRangeResults(previous, incoming, fields) {
  const out = normalizeSpeechRangeMap(previous);
  const next = normalizeSpeechRangeMap(incoming);
  for (const field of fields ?? Object.keys(next)) {
    delete out[field];
    if (next[field]) out[field] = next[field];
  }
  return out;
}

/** A deterministic tag rename may change lengths without changing boundaries. */
export function transformSpeechRangeRecord(value, transform) {
  const record = normalizeSpeechRangeRecord(value);
  if (!record) return null;
  let at = 0, text = "";
  const ranges = [];
  for (const range of record.ranges) {
    text += transform(record.text.slice(at, range.start));
    const start = text.length, raw = transform(range.raw);
    text += raw;
    if (raw) ranges.push({ start, end: text.length, raw, kind: range.kind });
    at = range.end;
  }
  text += transform(record.text.slice(at));
  const complete = transform(record.text);
  if (text !== complete) return null;
  return normalizeSpeechRangeRecord({ version: 1, text, ranges });
}

export function transformSpeechRangeMap(owner, transform) {
  if (!object(owner)) return;
  const out = {};
  for (const [field, value] of Object.entries(normalizeSpeechRangeMap(owner.speech_ranges))) {
    const record = transformSpeechRangeRecord(value, transform);
    if (record) out[field] = record;
  }
  if (Object.keys(out).length) owner.speech_ranges = out;
  else delete owner.speech_ranges;
}
