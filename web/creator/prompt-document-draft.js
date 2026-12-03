import * as S from "./state.js";
import { t } from "./i18n.js";
import { projectUuid, sameProjectSnapshot } from "./project-session.js";
import { parsePromptDocument } from "./prompt-document-parser.js";
import { promptCardLocked, promptFieldKey, promptFieldRow, writePromptEdit } from "./prompt-edit.js";

const documentDiagnostics = {
  unrecognized_document: "No recognizable prompt fields or card headings were found.",
  unknown_field: "This field has no matching timeline input.",
  unknown_heading: "This section could not be assigned to a timeline input.",
  missing_card_number: "This field needs a card number.",
  ambiguous_scope: "It is unclear whether this text belongs to the timeline or a card.",
  duplicate_target: "Different text was provided for the same input.",
  empty_field: "This input was empty and was skipped.",
  unclosed_literal: "This text block has no closing marker.",
  invalid_card_number: "This card number is invalid.",
  invalid_field_scope: "This field is unavailable in the specified part of the timeline.",
};
const targetKey = ({ scope, cardNumber, field }) => JSON.stringify([scope, cardNumber, field]);
const rejectChanged = () => { throw new Error(t("The prompt edit changed. Refresh the draft and compare again.")); };
const warningAt = (name, line, message) => line ? `${name} · ${t("Line {line}", { line })} · ${message}` : `${name} · ${message}`;
const fieldsFor = (targets, scope) => Object.fromEntries(targets.filter(row => row.scope === scope)
  .map(row => [row.field, row.text]));

function missingHandles(timeline, card, text) {
  return S.missingPromptHandles([text], [...(timeline.assets ?? []), ...(card?.assets ?? [])],
    timeline.subjects, [...(timeline.screens ?? []), ...(card?.screens ?? [])]);
}

function documentTargets(documents, warnings) {
  const unique = new Map(), conflicts = new Set();
  for (const { name, text } of documents) {
    const { targets, diagnostics } = parsePromptDocument(text, name);
    for (const item of diagnostics) {
      const message = documentDiagnostics[item.code] ?? documentDiagnostics.unknown_heading;
      warnings.push(warningAt(name, item.line, t(message)));
      if (item.code === "duplicate_target" && item.field && item.scope) conflicts.add(targetKey(item));
    }
    for (const item of targets) {
      const key = targetKey(item);
      const prior = unique.get(key);
      if (prior && prior.text !== item.text) {
        const names = [...new Set([prior.source_file, name])].join(" · ");
        if (!conflicts.has(key)) warnings.push(warningAt(names, null, t(documentDiagnostics.duplicate_target)));
        conflicts.add(key);
      } else if (!prior) unique.set(key, { ...item, source_file: name, source_line: item.sourceLine });
    }
  }
  return [...unique].filter(([key]) => !conflicts.has(key)).map(([, row]) => row)
    .sort((left, right) => (left.cardNumber ?? 0) - (right.cardNumber ?? 0));
}

function prepareCardDefaults(card, inherited) {
  const values = Object.fromEntries(S.CITING_FIELDS.map(field => [field, inherited[field] ?? ""]));
  S.setCardGlobalOverrides(card, { ...values, enabled: true, speech_ranges: inherited.speech_ranges });
}

function appendFits(timeline, count) {
  if (timeline.segments.length + count > S.MAX_SEGMENTS) {
    return t("A timeline holds at most {max} segments.", { max: S.MAX_SEGMENTS });
  }
  const card = timeline.segments.length ? S.continuingSegment(timeline) : S.emptySegment();
  return S.addSegmentRefusal(timeline, card.duration_s * count);
}

export function createPromptDocumentDraft(timeline, project, documents) {
  if (!project?.revision) throw new Error(t("Open a saved project to edit with chat."));
  const warnings = [], edits = [], actions = [], fields = [], future = new Map();
  const cards = timeline.segments.map((card, index) => ({ id: card.card_id, number: index + 1 }));
  for (const target of documentTargets(documents, warnings)) {
    const { scope, field, cardNumber: number, text, source_file, source_line } = target;
    const card = number == null ? null : timeline.segments[number - 1];
    const warn = message => warnings.push(warningAt(source_file, source_line, message));
    if (card && (S.isClip(card) || promptCardLocked(timeline, number - 1))) {
      warn(t("Card {number} is locked or is an imported clip.", { number }));
      continue;
    }
    const missing = missingHandles(timeline, card, text);
    if (missing.length) warn(t("Unknown prompt handles: {handles}", { handles: missing.map(handle => `@${handle}`).join(", ") }));
    if (number != null && !card) {
      if (!future.has(number)) future.set(number, []);
      future.get(number).push(target);
      continue;
    }
    const row = promptFieldRow(timeline, scope, field, card, number);
    if (row.text === text && (scope !== "card_global" || card.global_overrides)) continue;
    if (scope === "card_global" && card.global_overrides && !S.cardGlobalOverrides(card).enabled) {
      warn(t("Individual global prompts stay off for card {number}.", { number }));
    }
    const edit = { scope, field, text, ...(card ? { card_id: card.card_id, number } : {}), source_file, source_line };
    if (scope === "card_global" && !card.global_overrides) edit.enables_global = true;
    // Use the normal field writer to catch older refinement and retention layouts
    // without making otherwise unrelated fields in the same import unusable.
    if (scope === "card" && (field === "retention_analysis" || card.refined && !Array.isArray(card.refined.fields))) {
      try { writePromptEdit({ segments: [structuredClone(card)] }, edit, false); }
      catch (error) { warn(error.message); continue; }
    }
    fields.push(row);
    edits.push(edit);
  }
  for (const [number, targets] of future) {
    const { source_file, source_line } = targets[0];
    const expected = timeline.segments.length + actions.length + 1;
    const problem = number !== expected
      ? t("Card {number} needs card {expected} to exist first.", { number, expected })
      : appendFits(timeline, actions.length + 1);
    if (problem) {
      warnings.push(warningAt(source_file, source_line, problem));
      continue;
    }
    const card_id = projectUuid();
    const overrides = fieldsFor(targets, "card_global");
    actions.push({ type: "append_card", card_id, number, source_line,
      source_file: [...new Set(targets.map(row => row.source_file))].join(" · "),
      ...fieldsFor(targets, "card"),
      ...(Object.keys(overrides).length ? { global_overrides: { ...overrides, enabled: true } } : {}) });
    cards.push({ id: card_id, number });
  }
  return { id: projectUuid(), status: "pending", source: "document", title: t("Document placement"),
    context: { project_id: project.id, family: S.pieceFamily(timeline), fields, cards,
      card_order: timeline.segments.map(card => card.card_id) }, edits, actions, warnings: [...new Set(warnings)] };
}

export function documentAppendIssue(timeline, draft) {
  if (draft.actions?.length && !sameProjectSnapshot(draft.context.card_order, timeline.segments.map(card => card.card_id))) {
    return t("The card order changed. Create the document draft again.");
  }
  return "";
}

export function preparePromptDocumentEdit(timeline, project, draft, selection, seamProfile) {
  if (!project?.revision || draft.context.project_id !== project.id || draft.status !== "pending"
      || draft.context.family !== S.pieceFamily(timeline) || !selection.length) rejectChanged();
  const before = new Map(draft.context.fields.map(row => [promptFieldKey(row), row]));
  const proposed = new Map(draft.edits.map(row => [promptFieldKey(row), row]));
  const additions = new Map(draft.actions.map(row => [row.card_id, row]));
  const edits = [], actions = [], seen = new Set();
  for (const selectionRow of selection) {
    const key = selectionRow.type ? selectionRow.card_id : promptFieldKey(selectionRow);
    const intended = selectionRow.type ? additions.get(key) : proposed.get(key);
    if (!intended || seen.has(key) || !sameProjectSnapshot(selectionRow, intended)) rejectChanged();
    seen.add(key);
    if (selectionRow.type) { actions.push(intended); continue; }
    const { number, scope, field, card_id } = intended;
    const card = number == null ? null : timeline.segments[number - 1];
    if (number != null && (card?.card_id !== card_id || S.isClip(card) || promptCardLocked(timeline, number - 1))) rejectChanged();
    if (scope === "card_global" && Boolean(!card.global_overrides) !== Boolean(intended.enables_global)) rejectChanged();
    const baseline = before.get(key);
    const live = promptFieldRow(timeline, scope, field, card, number);
    if (!baseline || baseline.text !== live.text || !sameProjectSnapshot(JSON.parse(baseline.stamp), JSON.parse(live.stamp))) rejectChanged();
    edits.push(intended);
  }
  if (actions.length) {
    const issue = documentAppendIssue(timeline, draft);
    if (issue) throw new Error(issue);
    actions.sort((left, right) => left.number - right.number);
    const gap = actions.find((row, index) => row.number !== timeline.segments.length + index + 1);
    if (gap) throw new Error(t("Select all preceding new cards before card {number}.", { number: gap.number }));
    const limit = appendFits(timeline, actions.length);
    if (limit) throw new Error(limit);
  }
  const next = structuredClone(timeline);
  for (const row of edits.filter(row => row.scope === "global")) writePromptEdit(next, row, false);
  let inherited;
  const enable = card => {
    inherited ??= JSON.parse(S.serializeTimelineForGeneration(next));
    prepareCardDefaults(card, inherited);
  };
  for (const row of edits.filter(row => row.scope !== "global")) {
    const card = next.segments[row.number - 1];
    if (row.scope === "card_global" && !card.global_overrides) enable(card);
    writePromptEdit(next, row, false);
  }
  for (const action of actions) {
    const card = next.segments.length ? S.continuingSegment(next) : S.emptySegment();
    card.card_id = action.card_id;
    next.segments.push(card);
    S.applyLevelLockDefault(next, card, seamProfile);
    for (const field of ["summary", "retention_analysis", "prompt"]) {
      if (Object.hasOwn(action, field)) writePromptEdit(next, { ...action, scope: "card", field, text: action[field] }, false);
    }
    if (action.global_overrides) {
      enable(card);
      for (const field of S.CITING_FIELDS) if (Object.hasOwn(action.global_overrides, field)) {
        writePromptEdit(next, { ...action, scope: "card_global", field, text: action.global_overrides[field] }, false);
      }
    }
  }
  // Growing a single-card timeline can promote cast assets and rename their
  // handles. Check the document's literal text before touching the live strip.
  if (actions.length && edits.some(row => row.card_id && row.text.includes("@"))) {
    const synced = structuredClone(next);
    S.syncTimeline(synced);
    for (const { number, scope, field, text } of edits.filter(row => row.card_id)) {
      if (promptFieldRow(synced, scope, field, synced.segments[number - 1], number).text !== text) {
        throw new Error(t("Adding cards would rename a reference in the imported text. Apply the existing card changes separately."));
      }
    }
  }
  return { timeline: next, edits, actions };
}
