// Identity checks for already saved whole renders. This module only inspects
// snapshots; it never queues, joins, encodes, creates or edits a media file.
import * as S from "./state.js";
import { rulesFor } from "./canvas.js";
import { outputReference, parseMediaPath } from "./output-path.js";

const number = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
const stable = (value) => Array.isArray(value) ? value.map(stable)
  : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort()
    .map((key) => [key, stable(value[key])])) : value;
const invalid = Symbol("invalid playback setting");
const frameRound = (value) => {
  const floor = Math.floor(value);
  return value - floor === .5 ? floor + floor % 2 : Math.round(value);
};

export function canonicalPreviewFilename(filename) {
  if (typeof filename !== "string" || !filename.trim()) return null;
  const { path: source, type, managed } = parseMediaPath(filename.trim());
  const path = source.replace(/\\/g, "/").replace(/\/{2,}/g, "/")
    .replace(/^(?:\.\/)+/, "");
  return path ? outputReference({ filename: path, type, continuity_output: managed }) : null;
}

function trimKey(take) {
  if (take.trim == null) return null;
  const start = number(take.trim.start), end = number(take.trim.end), duration = number(take.duration_s);
  if (start === null || end === null || start < 0 || end <= start || duration !== null && end > duration + 1e-6) return invalid;
  return start === 0 && duration !== null && Math.abs(end - duration) <= 1e-6 ? null : { start, end };
}

function cropKey(take) {
  if (take.crop == null) return null;
  const { x = 0, y = 0, w = 1, h = 1, turn = 0, mirror = "" } = take.crop;
  if (![x, y, w, h].every(value => number(value) !== null) || x < 0 || y < 0 || w <= 0 || h <= 0
      || x + w > 1 + 1e-6 || y + h > 1 + 1e-6 || ![0, 90, 180, 270].includes(turn)
      || !["", "h", "v", "hv"].includes(mirror)) return invalid;
  return x === 0 && y === 0 && w === 1 && h === 1 && turn === 0 && mirror === ""
    ? null : { x, y, w, h, turn, mirror };
}

const audioKey = (take) => take.has_audio !== false && take.sound !== false;
const same = (left, right) => left !== invalid && right !== invalid
  && JSON.stringify(stable(left)) === JSON.stringify(stable(right));

function selected(timeline) {
  return S.passes(timeline ?? { segments: [] }).flatMap((pass) => {
    const head = pass.segments[0];
    const supplied = S.isClip(head);
    const take = supplied ? (typeof head.filename === "string" && head.filename.trim() ? head : null) : S.takeOn(head);
    return take ? [{ pass, head, take, supplied }] : [];
  });
}

export const hasWholePreviewSources = (timeline) => selected(timeline).length > 0;

/** The fields which can change which saved whole file is safe to play. */
export function existingWholeSignature(timeline) {
  return JSON.stringify(stable({ family: S.pieceFamily(timeline), sound: timeline?.sound ?? [],
    output_prefix: timeline?.output_prefix, passes: selected(timeline).map(({ pass, head, take, supplied }) => ({
    card_id: head.card_id, start: pass.start, end: pass.end, supplied,
    filename: canonicalPreviewFilename(take.filename), duration_s: take.duration_s,
    trim: take.trim, crop: take.crop, width: take.width, height: take.height,
    has_audio: take.has_audio, sound: take.sound, seed: take.seed, stamp: take.stamp,
    submitted_stamp: take.submitted_stamp,
  })) }));
}

function outputFile(candidate) {
  const filename = canonicalPreviewFilename(candidate.filename);
  if (!filename) return null;
  const { path, type } = parseMediaPath(filename);
  return type === "output"
    && !path.split("/").slice(0, -1).some(part => ["takes", "video_takes"].includes(part.toLowerCase())) ? filename : null;
}

function framesMatch(timeline, current, candidate) {
  let fps = number(candidate.fps);
  if (fps === null) {
    try { fps = number(rulesFor(S.pieceFamily(timeline)).fps); } catch { return false; }
  }
  if (number(candidate.frames) === null || candidate.frames <= 0 || fps === null || fps <= 0) return true;
  const durations = current.map(({ take }) => take.trim
    ? number(take.trim.end) !== null && number(take.trim.start) !== null ? take.trim.end - take.trim.start : null
    : number(take.duration_s));
  if (!durations.every(duration => duration !== null && duration > 0)) return true;
  const expected = durations.reduce((frames, duration) => frames + frameRound(duration * fps), 0);
  return candidate.frames === expected;
}

function savedFileMatches(candidate, recorded, current) {
  const a = canonicalPreviewFilename(recorded), b = canonicalPreviewFilename(current);
  if (!a || !b) return false;
  if (a === b) return true;
  return Array.isArray(candidate.source_aliases) && candidate.source_aliases.some(pair =>
    Array.isArray(pair) && canonicalPreviewFilename(pair[0]) === a && canonicalPreviewFilename(pair[1]) === b);
}

function directMatch(current, candidate, output) {
  if (current.length !== 1 || current[0].supplied) return false;
  const take = current[0].take;
  // The server can prove a renamed old locator and the managed locator refer
  // to one file even though their serialized addresses are different.
  return candidate.direct_match === true || (canonicalPreviewFilename(take.filename) === output
    && trimKey(take) === null && cropKey(take) === null && audioKey(take) === audioKey(candidate));
}

function candidateMatches(timeline, current, candidate, useRecorded = true) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
  const output = outputFile(candidate);
  if (!output || !framesMatch(timeline, current, candidate)) return false;
  // A single selected take may already be the saved whole output itself.
  // Its exact file identity is stronger than a legacy generation stamp.
  if (directMatch(current, candidate, output)) return true;
  if (useRecorded && candidate.recorded_match === true) return true;
  // Older generation stamps cannot attest to an imported clip's mix and cuts.
  if (current.some(part => part.supplied)
      || candidate.has_audio === false && current.some(part => audioKey(part.take))) return false;
  if (!candidate.data || typeof candidate.data !== "object" || Array.isArray(candidate.data)) return false;
  let historical, stamps, normalizedStamps;
  try {
    historical = S.parseTimeline(JSON.stringify(candidate.data));
    stamps = S.submittedCardStamps(candidate.data);
  } catch { return false; }
  if (S.pieceFamily(historical) !== S.pieceFamily(timeline)) return false;
  // A held empty card emits no footage. Every other historical pass, including
  // supplied clips, contributes to the complete output and cannot be ignored.
  const parts = S.passes(historical).filter(pass => S.isClip(pass.segments[0]) || !S.isHeld(pass.segments[0]) || S.isKept(pass.segments[0]));
  if (parts.length !== current.length) return false;
  for (let index = 0; index < parts.length; index++) {
    const pass = parts[index], head = pass.segments[0], live = current[index];
    if (S.isClip(head)) return false;
    if (S.isKept(head)) {
      const saved = S.takeOn(head);
      if (!savedFileMatches(candidate, saved.filename, live.take.filename)
          || !same(trimKey(saved), trimKey(live.take)) || !same(cropKey(saved), cropKey(live.take))
          || trimKey(saved) === null && number(saved.duration_s) !== number(live.take.duration_s)
          || audioKey(saved) !== audioKey(live.take)) return false;
    } else {
      if (candidate.reported_takes) {
        // The same successful job reported both files. Unlike a prompt stamp,
        // this identifies a specific retake and covers merged passes as well.
        const reported = candidate.reported_takes[pass.start + 1];
        if (!savedFileMatches(candidate, reported, live.take.filename)
            || trimKey(live.take) !== null || cropKey(live.take) !== null
            || !audioKey(live.take) && !(candidate.has_audio === false && current.every(part => !audioKey(part.take)))) return false;
        continue;
      }
      const seed = S.segmentSeed(head) ?? candidate.seed;
      // For a newly generated historical pass there is no held file address.
      // Its exact submitted stamp, seed and persistent card identity are the
      // evidence connecting it to the currently adopted take.
      if (!head.card_id || head.card_id !== live.head.card_id
          || pass.segments.length !== live.pass.segments.length
          // A legacy head stamp does not cover the generated followers. Equal
          // counts alone cannot prove that their historical content matches.
          || pass.segments.length > 1
          || !Number.isInteger(seed) || !Number.isInteger(live.take.seed) || live.take.seed !== seed
          || trimKey(live.take) !== null || cropKey(live.take) !== null
          || !audioKey(live.take) && !(candidate.has_audio === false && current.every(part => !audioKey(part.take)))) return false;
      const submitted = live.take.submitted_stamp;
      if (submitted) {
        if (submitted !== stamps[pass.start]) return false;
      } else {
        const stamp = live.take.stamp;
        if (typeof stamp !== "string" || !stamp) return false;
        if (stamp !== stamps[pass.start]) {
          // Older takes may have been stamped after the submission was
          // parsed and serialized again, changing key order inside the blob.
          try { normalizedStamps ??= S.submittedCardStamps(S.serializeTimelineForGeneration(historical)); }
          catch { return false; }
          if (stamp !== normalizedStamps[pass.start]) return false;
        }
      }
    }
  }
  return true;
}

/** Prefer saved composition evidence to an older inferred submission match. */
export function matchExistingWholePreview(timeline, candidates = []) {
  const current = selected(timeline), segments = current.map(({ pass }) => pass.start + 1);
  if (!current.length) return { filename: null, reason: "no_adopted", segments, matches: [] };
  const byFile = new Map();
  let strongest = 0;
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (!candidateMatches(timeline, current, candidate)) continue;
    const filename = outputFile(candidate);
    const rank = directMatch(current, candidate, filename) ? 3
      : candidate.reported_takes && candidateMatches(timeline, current, candidate, false) ? 2
        : candidate.recorded_match === true ? 1 : 0;
    if (rank < strongest) continue;
    if (rank > strongest) { strongest = rank; byFile.clear(); }
    byFile.set(filename, filename);
  }
  const matches = [...byFile.values()];
  return { filename: matches.length === 1 ? matches[0] : null,
    reason: matches.length === 1 ? "matched" : matches.length ? "ambiguous" : "no_matching", segments, matches };
}
