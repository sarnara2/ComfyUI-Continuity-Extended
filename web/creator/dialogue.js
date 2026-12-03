// H3 speech syntax. Offsets always refer to the original prompt, never labels.
import { parseTechniques } from "./technique-syntax.js";
import { DELIVERY } from "./speech-presets.js";
export { DELIVERY } from "./speech-presets.js";

export function deliveryLead(how, together = false, speed = "normal") {
  const lead = together ? how.together : how.lead;
  const pace = speed === "slow" ? "slowly" : speed === "fast" ? "quickly" : "";
  return pace ? lead.replace(/^(\w+)\b/, `$1 ${pace}`) : lead;
}

function deliveryDetails(lead) {
  const exact = DELIVERY_LEADS.get(lead);
  if (exact) return { ...exact, voice: "", exact: true };
  if (lead.startsWith("(")) return parentheticalCommaDelivery(lead) ?? parentheticalDelivery(lead);
  for (const [tail, detail] of DELIVERY_LEADS) {
    if (lead.endsWith(", " + tail)) {
      const voice = lead.slice(0, -tail.length - 2).trim();
      const description = voice.replace(/^as an off-screen narrator,?\s*/, "");
      if (voice && description.length <= 240) return { ...detail, voice, exact: false };
    }
  }
  return null;
}

const DELIVERY_LEADS = new Map(DELIVERY.flatMap(how => ["normal", "slow", "fast"].flatMap(speed =>
  [false, true].map(together => [deliveryLead(how, together, speed), { delivery: how.id, speed }]))));

export function sayLine(say, words) {
  const how = DELIVERY.find((item) => item.id === say.delivery) ?? DELIVERY[0];
  const who = say.who ?? [];
  const lead = say.lead || deliveryLead(how, who.length > 1, say.speed);
  const identity = say.narrator ? "#narrator" : who.map((handle) => "@" + handle).join(",");
  return `(S${identity}) ${lead} `
    + `<d>[${say.language}] ${String(words).trim()}</d>${say.narrator ? "" : how.tail ?? ""}`;
}

/** A missing closing tag marks only its opener, never the rest of the field. */
export function parseDialogue(text) {
  const spans = [];
  const token = /<d>|<\/d>/g;
  let opening = null;
  let found;
  const incomplete = (start) => spans.push({ start, end: start + 3,
    raw: "<d>", language: "", words: "", complete: false });
  while ((found = token.exec(text))) {
    if (found[0] === "<d>") {
      if (opening !== null) incomplete(opening);
      opening = found.index;
    } else if (opening !== null) {
      const end = token.lastIndex;
      const inside = text.slice(opening + 3, found.index);
      const language = /^\[([^\]\n]{1,40})\][ \t]?/.exec(inside);
      spans.push({ start: opening, end, raw: text.slice(opening, end),
        language: language?.[1] ?? "", words: language ? inside.slice(language[0].length) : inside,
        complete: true });
      opening = null;
    }
  }
  if (opening !== null) incomplete(opening);
  return spans;
}

// A speaker marker does not turn every later action into a delivery direction.
// The composer emits known leads, optionally preceded by a short custom voice.
// Ambiguous imported prose stays text until its range is explicitly selected.
const SCENE_CLAUSE = /\b(?:then|while|after|before|begins?|starts?|walk(?:s|ing)?|move(?:s|d|ment)?|moving|turn(?:s|ing)?|pick(?:s|ing)?|grab(?:s|bing)?|hold(?:s|ing)?|push(?:es|ing)?|pull(?:s|ing)?|dance(?:s|d)?|dancing|camera|room|scene)\b/i;
const SPEECH_VERB = /^(?:say(?:s|ing)?|speak(?:s|ing)?|ask(?:s|ing)?|exclaim(?:s|ing)?|repl(?:y|ies|ying)|whisper(?:s|ing)?|shout(?:s|ing)?|sing(?:s|ing)?|murmur(?:s|ing)?|mutter(?:s|ing)?|yell(?:s|ing)?|moan(?:s|ing)?|groan(?:s|ing)?|cry|cries|crying)\b/i;
const VOICE_MODIFIER = "(?:calm|soft|gentle|quiet|low|deep|steady|warm|firm|shaky|tearful|breathy|angry|nervous|hesitant|pleading|whispered|husky|measured|flat)";
const VOICE_MANNER = "(?:whispering|murmuring|muttering|softly|quietly|gently|silently)";
const PARENTHETICAL_VOICE = new RegExp(`^\\((in (?:a|an) ${VOICE_MODIFIER}(?:(?:,[ \\t]*|[ \\t]+(?:and[ \\t]+)?)${VOICE_MODIFIER}){0,2} (?:voice|tone)`
  + `|${VOICE_MANNER}(?:[ \\t]+\\((?:almost[ \\t]+)?${VOICE_MANNER}\\))?)\\)[ \\t]+(.+)$`, "i");
const BARE_SPEECH_SUFFIX = /^(?:[ \t]+(?:together|softly|quietly|gently|silently|slowly|quickly)){0,2}[,:]?$/i;
const TOGETHER_VOICEOVER = /^say(?: (slowly|quickly))? together in an off-screen voiceover:$/;

function parentheticalCommaDelivery(lead) {
  // Preserve the existing custom voice form '(voice), says:'. The comma
  // must follow the opening group's matching close, before any action prose.
  let depth = 0;
  for (let at = 0; at < lead.length; at += 1) {
    if (lead[at] === "(") depth += 1;
    else if (lead[at] === ")" && --depth === 0) {
      const voice = lead.slice(0, at + 1);
      const rest = /^[ \t]*, (.+)$/.exec(lead.slice(at + 1));
      const detail = rest && DELIVERY_LEADS.get(rest[1]);
      return detail && voice.length <= 240 ? { ...detail, voice, exact: false } : null;
    }
  }
  return null;
}

function parentheticalDelivery(lead) {
  if (lead.length > 120) return null;
  const match = PARENTHETICAL_VOICE.exec(lead);
  if (!match) return null;
  const [, voice, speech] = match;
  const verb = SPEECH_VERB.exec(speech)?.[0];
  const together = TOGETHER_VOICEOVER.exec(speech);
  const detail = DELIVERY_LEADS.get(speech) ?? (together && {
    delivery: "voiceover", speed: together[1] === "slowly" ? "slow" : together[1] === "quickly" ? "fast" : "normal",
  });
  // A bare speech verb can carry short delivery adverbs, never an action clause.
  if (!verb || (!detail && !BARE_SPEECH_SUFFIX.test(speech.slice(verb.length)))) return null;
  return { ...(detail ?? { delivery: "says", speed: "normal" }), voice, exact: false };
}

export function isSpeechLead(value) {
  if (/[\r\n]/.test(String(value ?? ""))) return false;
  const lead = String(value ?? "").trim();
  if (!lead) return false;
  const delivery = deliveryDetails(lead);
  if (delivery?.exact || /^continues[:,]$/.test(lead)) return true;
  if (/[<>\r\n.!?。！？]/.test(lead) || SCENE_CLAUSE.test(lead)) return false;
  if (delivery) return true;
  return lead.length <= 120 && SPEECH_VERB.test(lead);
}

function insideLiteral(text, at) {
  return [...text.matchAll(SOUND_LITERAL)].some(match => match.index <= at && at < match.index + match[0].length);
}

/** The stable speaker token is storage syntax; the compiler owns S numbers. */
export function parseSpeech(text, span) {
  if (!span?.complete) return null;
  const before = text.slice(0, span.start);
  const floor = soundCueFence(before);
  const candidates = [
    ...before.matchAll(/\(S(#narrator)\)[ \t]+/g),
    ...before.matchAll(/\(S(@[A-Za-z][A-Za-z0-9_-]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_-]*)*)\)[ \t]+/g),
    ...before.matchAll(/(@[A-Za-z][A-Za-z0-9_-]*(?:\s*,\s*@[A-Za-z][A-Za-z0-9_-]*)*)\s+\(S\d+(?:\s*,\s*S?\d+)*\)[ \t]+/g),
  ].sort((a, b) => b.index - a.index);
  const match = candidates.find((item) => item.index >= floor
    && !insideLiteral(text, item.index)
    && isSpeechLead(before.slice(item.index + item[0].length)));
  if (!match) return null;
  const narrator = match[1] === "#narrator";
  const lead = before.slice(match.index + match[0].length).trim();
  const delivery = deliveryDetails(lead);
  const tail = !narrator && delivery?.delivery === "voiceover"
    ? text.slice(span.end).match(/^\s*while their lips remain completely closed\./)?.[0] ?? "" : "";
  const end = span.end + tail.length;
  return { start: match.index, end, raw: text.slice(match.index, end),
    who: narrator ? [] : match[1].split(",").map((handle) => handle.trim().slice(1)),
    ...(narrator ? { narrator: true } : {}),
    delivery: delivery?.delivery ?? "says", speed: delivery?.speed ?? "normal",
    voice: delivery?.voice ?? "", lead: delivery?.exact ? null : lead,
    language: span.language, words: span.words };
}

// Match the server's authored sound ledger. These are existing speaker markers,
// never new model tags; a source cue is identified by its exact original range.
const SOUND_HANDLES = "@[A-Za-z][A-Za-z0-9_]*(?:-\\d+)?(?:\\s*,\\s*@[A-Za-z][A-Za-z0-9_]*(?:-\\d+)?)*";
const SOUND_MARKER = new RegExp("\\(S(" + SOUND_HANDLES + ")\\)"
  + "|(" + SOUND_HANDLES + ")\\s*\\(S\\d+(?:\\s*,\\s*S?\\d+)*\\)"
  + "|\\((S\\d+(?:\\s*,\\s*S?\\d+)*)\\)|\\(S(#narrator)\\)", "g");
const SOUND_PERSON = "<(?:Subject|Picture) [1-9]\\d*>";
const SOUND_PREFIX = new RegExp("(?:" + SOUND_PERSON
  + "(?:(?:,\\s*(?:and\\s+)?|\\s+and\\s+)" + SOUND_PERSON + ")*|\\bNarrator)[ \\t]+$");
const SOUND_LITERAL = /```[\s\S]*?```|`[^`\n]*`|\u0022(?:\\.|[^\u0022\\])*\u0022|\u201c[^\u201d]*\u201d|(?<!\w)'(?:\\.|[^'\\\n])*'(?!\w)/g;

/** Numeric/compiled syntax has no reversible source handle. Its visual range
 * shares the same conservative lead rule; editing still keeps that binding. */
export function compiledSpeechSpan(text, span) {
  if (!span?.complete || insideLiteral(text, span.start)) return null;
  const before = text.slice(0, span.start), floor = soundCueFence(before);
  const candidates = [...before.matchAll(/\(S[1-9]\d*(?:[ \t]*,[ \t]*S?[1-9]\d*)*\)[ \t]+/g)];
  const match = candidates.reverse().find(item => item.index >= floor
    && !insideLiteral(text, item.index) && isSpeechLead(before.slice(item.index + item[0].length)));
  if (!match) return null;
  const lineStart = Math.max(before.lastIndexOf("\n", match.index), before.lastIndexOf("\r", match.index)) + 1;
  const prefix = SOUND_PREFIX.exec(before.slice(lineStart, match.index));
  const start = prefix ? lineStart + prefix.index : match.index;
  const lead = before.slice(match.index + match[0].length).trim();
  const tail = deliveryDetails(lead)?.delivery === "voiceover"
    ? text.slice(span.end).match(/^\s*while their lips remain completely closed\./)?.[0] ?? "" : "";
  const end = span.end + tail.length;
  return { start, end, raw: text.slice(start, end) };
}

/** Ordinary parenthetical stage directions, with a lossless literal body.
 * Escapes distinguish authored parentheses from this cue's own boundary. */
export function formatSoundCue(phrase) {
  const value = String(phrase ?? "");
  if (!value.trim()) return "";
  const core = value.replace(/\s+$/, "");
  const complete = /[.!?。！？]$/.test(core) ? value
    : core + "." + value.slice(core.length);
  return "(" + complete.replace(/[\\()]/g, "\\$&") + ")";
}

/** Read only a complete, terminal-punctuated parenthetical cue immediately
 * after a speaker. Plain parenthetical voice leads remain ordinary prose. */
export function parseSoundCueAt(text, markerEnd) {
  const gap = /^[ \t]+/.exec(text.slice(markerEnd));
  if (!gap) return null;
  const opening = markerEnd + gap[0].length;
  if (text[opening] !== "(") return null;
  let depth = 1;
  for (let at = opening + 1; at < text.length; at += 1) {
    if (text[at] === "\\" && /[\\()]/.test(text[at + 1] ?? "")) { at += 1; continue; }
    if (text[at] === "(") depth += 1;
    else if (text[at] === ")" && --depth === 0) {
      const phrase = text.slice(opening + 1, at).replace(/\\([\\()])/g, "$1");
      if (!/[.!?。！？]$/.test(phrase.trim()) || !/[\p{L}\p{N}]/u.test(phrase)
          || /<\/?d\b|MMC_SPEECH_/i.test(phrase)) return null;
      return { bounded: true, phraseStart: opening + 1, phraseEnd: at,
        phrase, end: at + 1 };
    }
  }
  return null;
}

/** A completed sound cannot lend its speaker to a later unbound <d> block. */
export function soundCueFence(text) {
  const literals = [...text.matchAll(SOUND_LITERAL)].map(match => [match.index, match.index + match[0].length]);
  let floor = 0;
  for (const marker of text.matchAll(SOUND_MARKER)) {
    if (marker.index < floor || literals.some(([a, b]) => a <= marker.index && marker.index < b)) continue;
    const cue = parseSoundCueAt(text, marker.index + marker[0].length);
    if (cue) floor = cue.end;
  }
  return floor;
}

function soundRangeStart(text, marker) {
  const lineStart = text.lastIndexOf("\n", marker.index) + 1;
  const prefix = SOUND_PREFIX.exec(text.slice(lineStart, marker.index));
  return prefix ? lineStart + prefix.index : marker.index;
}

function speechRangeStart(text, span, markers, literals) {
  if (!span.complete) return span.start;
  return (parseSpeech(text, span) ?? compiledSpeechSpan(text, span))?.start ?? span.start;
}

const AUDIBLE_START = /^(?:laugh(?:s|ing)?|chuckl(?:e|es|ing)|sigh(?:s|ing)?|gasp(?:s|ing)?|breath(?:e|es|ing)|sob(?:s|bing)?|cough(?:s|ing)?|groan(?:s|ing)?|moan(?:s|ing)?|grunt(?:s|ing)?|snort(?:s|ing)?|sniffl(?:e|es|ing)|whimper(?:s|ing)?|cry|cries|crying|scream(?:s|ing)?|yelp(?:s|ing)?|cheer(?:s|ing)?|inhal(?:e|es|ing)|exhal(?:e|es|ing)|pant(?:s|ing)?|yawn(?:s|ing)?|sneez(?:e|es|ing)|hum(?:s|ming)?|whistl(?:e|es|ing)|hiccup(?:s|ping)?|snor(?:e|es|ing)|clears? (?:their|his|her|the) throat|smacks? (?:their|his|her|the) lips|clicks? (?:their|his|her|the) tongue|takes? (?:a |an )?(?:gentle |long,? |sharp,? |audible |deep )*breath|lets? out (?:a |an )?(?:\w+[, ]+){0,5}(?:sigh|laugh|snort|groan|moan|cry|scream|yelp|cheer|breath|yawn)|makes? (?:a |an )?(?:\w+[, ]+){0,5}(?:sound|exclamation)|barely suppresses|tries? to hold back laughter|breaks? into laughter)\b/i;
function legacySoundCue(value) {
  const cue = String(value ?? "").replace(/<(?:laughs?|sighs?|gasps?|breathes?|coughs?|hums?)>/gi, " ").trim();
  if (!cue || cue.length > 500 || !AUDIBLE_START.test(cue)) return false;
  // A short run of genuine sound sentences is compatible with old saved cues.
  // Scene movement after it must never silently become an authored sound atom.
  return cue.split(/[.!?。！？]+(?=[ \t]*$|[ \t]+)/).filter(part => part.trim()).every(part =>
    AUDIBLE_START.test(part.trim().replace(/^(?:then|and)\s+/i, ""))
    && !/\b(?:walk(?:s|ing)?|moves?|moving|turn(?:s|ing)?|camera|scene|room|dance(?:s|d)?|dancing|pick(?:s|ing)?|grab(?:s|bing)?|push(?:es|ing)?|pull(?:s|ing)?)\b/i.test(part));
}

/** Dedicated speaker-marked sound lines are whole authored cues. Legacy inline
 * cues end at their first complete sentence; adjacent scene prose stays text.
 * Quoted examples, code, malformed dialogue and overlapping ranges stay out. */
export function parseNonverbal(text) {
  text = String(text ?? "");
  const literals = [...text.matchAll(SOUND_LITERAL)].map(match => [match.index, match.index + match[0].length]);
  const markers = [...text.matchAll(SOUND_MARKER)];
  const dialogue = parseDialogue(text);
  const occupied = dialogue.map(span => [speechRangeStart(text, span, markers, literals), span.end]);
  const speechStarts = dialogue.filter(span => span.complete)
    .map(span => speechRangeStart(text, span, markers, literals));
  const boundedStarts = markers.filter(marker => parseSoundCueAt(text, marker.index + marker[0].length)
    && !literals.some(([a, b]) => a <= marker.index && marker.index < b)
    && !occupied.some(([a, b]) => a <= marker.index && marker.index < b))
    .map(marker => soundRangeStart(text, marker));
  const spans = [];
  for (const marker of markers) {
    const markerStart = marker.index, markerEnd = marker.index + marker[0].length;
    const lineStart = text.lastIndexOf("\n", markerStart) + 1;
    const start = soundRangeStart(text, marker);
    if ([...occupied, ...literals, ...spans.map(span => [span.start, span.end])]
      .some(([a, b]) => a <= start && start < b)) continue;
    const bounded = parseSoundCueAt(text, markerEnd);
    const nextLine = text.indexOf("\n", markerEnd);
    const lineEnd = nextLine < 0 ? text.length : nextLine;
    const nextBoundary = Math.min(lineEnd, ...[...boundedStarts, ...speechStarts]
      .filter(at => at > markerEnd));
    const tail = text.slice(markerEnd, nextBoundary).replace(/\r$/, "");
    if (!/^[ \t]+\S/.test(tail)) continue;
    let cue = bounded ? text.slice(markerEnd, bounded.end) : tail;
    if (!bounded && nextBoundary < lineEnd) cue = cue.replace(/[ \t]+$/, "");
    if (!bounded && (text.slice(lineStart, start).trim() || !legacySoundCue(cue))) {
      const terminal = /[.!?。！？]+(?=[ \t]*$|[ \t]+)/.exec(tail);
      if (!terminal) continue;
      cue = tail.slice(0, terminal.index + terminal[0].length);
    }
    if (!bounded && !legacySoundCue(cue)) continue;
    const end = bounded?.end ?? markerEnd + cue.length;
    if (!/[\p{L}\p{N}]/u.test(cue) || /<\/?d\b|MMC_SPEECH_/i.test(cue)
      || occupied.some(([a, b]) => a < end && start < b)
      || spans.some(span => span.start < end && start < span.end)) continue;
    const phraseStart = bounded?.phraseStart ?? markerEnd + (cue.match(/^[ \t]+/)?.[0].length ?? 0);
    const names = marker[1] ?? marker[2];
    spans.push({ start, end, raw: text.slice(start, end), complete: true,
      who: names ? names.split(",").map(name => name.trim().slice(1)) : [],
      compiled: !names, markerStart, markerEnd, phraseStart,
      phraseEnd: bounded?.phraseEnd ?? end, bounded: Boolean(bounded),
      phrase: bounded?.phrase ?? text.slice(phraseStart, end) });
  }
  return spans;
}

/** Default rendered atoms, shared by paste bootstrapping and source protection.
 * Explicit selections use the same shape but may include a custom lead. */
export function automaticSpeechRanges(value) {
  const text = String(value ?? "");
  const techniques = parseTechniques(text);
  const ranges = parseDialogue(text).filter(span => span.complete && !insideLiteral(text, span.start)).map(span => {
    const speech = parseSpeech(text, span) ?? compiledSpeechSpan(text, span) ?? span;
    return { start: speech.start, end: speech.end, kind: "dialogue", raw: text.slice(speech.start, speech.end) };
  });
  ranges.push(...parseNonverbal(text).map(span => ({ start: span.start, end: span.end, kind: "sound", raw: span.raw })));
  let end = -1;
  return ranges.sort((a, b) => a.start - b.start || b.end - a.end).filter(range => {
    if (range.start < end || techniques.some(item => item.start < range.end && range.start < item.end)) return false;
    end = range.end; return true;
  });
}

export const speechCandidates = automaticSpeechRanges;
