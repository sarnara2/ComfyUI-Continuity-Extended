// A compiled translation is a reading job for an exact pass, not for a modal.
import { createTranslationActivity } from "./translate.js";
import { normalizeSpeechRangeRecord } from "./speech-ranges.js";

const fallbackScopes = new WeakMap();

export function compiledTranslationSession(compile, answer) {
  let scope = answer.override?.readingScope;
  if (!scope) {
    if (!fallbackScopes.has(compile)) fallbackScopes.set(compile, {});
    scope = fallbackScopes.get(compile);
  }
  scope.branches ??= new Map();
  scope.activity ??= createTranslationActivity();
  scope.isCurrent = answer.override?.isCurrent ?? (() => true);
  const branch = answer.override?.enabled ? "force" : "normal";
  const source = String(answer.text ?? "");
  const ranges = normalizeSpeechRangeRecord(answer.override?.enabled ? scope.forceSpeech : answer.speech_ranges, source);
  // Visible notes/answer object identity are not source identity. Bindings are:
  // equal tag names in two cards can point to entirely different files.
  const stamp = JSON.stringify([source, answer.tags ?? [], ranges]);
  let session = scope.branches.get(branch);
  if (!session || session.stamp !== stamp) {
    session = { state: ranges ? { speech_ranges: { compiled: ranges } } : {}, owner: scope, activity: scope.activity, stamp,
      read: () => ({ text: source, kind: "original" }),
      isCurrent: () => scope.branches.get(branch) === session && scope.isCurrent() !== false };
    scope.branches.set(branch, session);
  }
  return session;
}
