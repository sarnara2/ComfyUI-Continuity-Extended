import { t } from "./i18n.js";
import * as S from "./state.js";

const MAX_STACKS = 241;
const MAX_ROWS = 32;
export const isPromptLoRA = action => ["set_lora", "remove_lora"].includes(action.type);

const targetOf = row => [row.scope, row.card_id ?? null, row.cast_handle ?? null];
export const promptLoRAKey = row => JSON.stringify([...targetOf(row), row.name]);
const stale = () => { throw new Error(t("The prompt edit changed. Refresh the draft and compare again.")); };

function sameTarget(a, b) {
  return targetOf(a).every((value, i) => value === targetOf(b)[i]);
}

function stackStamp(loras, family) {
  return JSON.stringify(S.serializeLoras(loras, family).map(row => Object.fromEntries(
    Object.keys(row).sort().map(key => [key, row[key]]))));
}

export function promptLoRAStacks(timeline) {
  const family = S.pieceFamily(timeline);
  const stack = (target, items) => ({ ...target, stamp: stackStamp(items, family), items: items.slice(0, MAX_ROWS)
    .map(({ name, strength, enabled }) => ({ name, strength, enabled: enabled !== false })) });
  return [stack({ scope: "global" }, timeline.loras),
    ...timeline.segments.map(card => stack({ scope: "card", card_id: card.card_id }, card.loras ?? [])),
    ...(timeline.subjects ?? []).map(member => stack({ scope: "cast", cast_handle: member.handle }, S.subjectLoras(member, family))),
  ].slice(0, MAX_STACKS);
}

function card(timeline, action) {
  return timeline.segments.find(item => item.card_id === action.card_id);
}

function member(timeline, action) {
  return (timeline.subjects ?? []).find(item => item.handle === action.cast_handle);
}

function writable(timeline, action) {
  if (action.scope === "global") return timeline;
  if (action.scope === "cast") return S.wearOn(member(timeline, action), S.pieceFamily(timeline));
  return card(timeline, action);
}

export function preparePromptLoRAActions(next, live, draft, actions) {
  const family = S.pieceFamily(live);
  if (draft.context.family !== family) stale();
  const current = promptLoRAStacks(live);
  for (const action of actions) {
    const baseline = draft.context.lora_stacks?.find(row => sameTarget(row, action));
    const actual = current.find(row => sameTarget(row, action));
    if (!baseline || !actual || baseline.stamp !== actual.stamp) stale();
    if (action.scope === "card") {
      const target = card(live, action);
      const index = live.segments.indexOf(target);
      if (!target || S.isClip(target) || S.isHeld(target) || S.isHeld(S.passOf(live, index)?.segments[0])) stale();
    }
    const owner = writable(next, action);
    const existing = S.findLora(owner, action.name);
    if (action.type === "remove_lora") {
      if (!existing) stale();
      S.removeLora(owner, action.name);
      if (action.scope === "cast") S.tidyWears(member(next, action));
      continue;
    }
    if (!existing && !draft.context.library_actions?.loras?.includes(action.name)) stale();
    if (action.strength !== undefined && (!Number.isFinite(action.strength) || Math.abs(action.strength) > S.MAX_STRENGTH)) stale();
    if (action.enabled !== undefined && typeof action.enabled !== "boolean") stale();
    const entry = existing ?? S.addLora(owner, action.name, [], action.strength, family);
    if (action.strength !== undefined) entry.strength = action.strength;
    if (action.enabled !== undefined) entry.enabled = action.enabled;
  }
}

export function putPromptLoRAAction(timeline, next, action) {
  if (action.scope === "cast") {
    const from = member(next, action), to = member(timeline, action);
    if (from.wears) to.wears = from.wears;
    else delete to.wears;
    return;
  }
  writable(timeline, action).loras = writable(next, action).loras;
}
