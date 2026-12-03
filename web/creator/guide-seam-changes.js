import { activeAlignedGuide, alignedGuideSeam, guideSeamSource, isHeld } from "./state.js";
import { openGuideSeamChoice } from "./guide-seam.js";

// The graph node and the open timeline edit the same piece. Both commit paths
// observe it, but a new boundary should prompt only once, after the edit.
const sessions = new WeakMap();

function observeRows(piece) {
  const edges = new Map(), predecessors = new Map(), guides = new Set();
  piece.segments.forEach((card, index) => {
    predecessors.set(card.card_id, piece.segments[index - 1]?.card_id);
    if (activeAlignedGuide(card)) guides.add(card.card_id);
    if (!index || !card.card_id || activeAlignedGuide(card) || isHeld(card)) return;
    const source = guideSeamSource(piece, index);
    if (source?.card_id) edges.set(card.card_id, source.card_id);
  });
  return { edges, predecessors, guides };
}

export function rememberGuideSeams(piece) {
  if (!sessions.has(piece)) sessions.set(piece, { rows: observeRows(piece), queue: [], close: null });
}

export function closeGuideSeamQuestions(piece) {
  const session = sessions.get(piece);
  if (!session) return;
  session.queue.length = 0;
  session.close?.();
}

export function observeGuideSeams(piece, { anchor, current, commit }) {
  const session = sessions.get(piece);
  if (!session) { rememberGuideSeams(piece); return; }
  const next = observeRows(piece);
  const previous = session.rows;
  session.rows = next;
  if (session.isCurrent && !session.isCurrent()) session.close?.();
  for (const [id, source] of next.edges) {
    if (previous.edges.get(id) === source) continue;
    if (previous.predecessors.get(id) !== source || next.guides.has(source) && !previous.guides.has(source)) {
      session.queue.push({ id, source });
    }
  }
  const showNext = () => {
    if (session.close || !current() || !anchor()?.isConnected) return;
    while (session.queue.length) {
      const { id, source } = session.queue.shift();
      const segment = piece.segments.find(card => card.card_id === id);
      const isCurrent = () => current() && session.rows.edges.get(id) === source
        && piece.segments.includes(segment) && !isHeld(segment)
        && !activeAlignedGuide(segment)
        && guideSeamSource(piece, piece.segments.indexOf(segment))?.card_id === source;
      if (!segment || !isCurrent() || segment.guide_seam?.source === source) continue;
      session.isCurrent = isCurrent;
      session.close = openGuideSeamChoice(anchor(), { piece, segment, isCurrent, onCommit: commit,
        onClose: () => { session.close = null; session.isCurrent = null; queueMicrotask(showNext); } });
      break;
    }
  };
  if (session.queue.length) queueMicrotask(showNext);
}

// Duplicating a configured BFS card extends the same run. If its old successor
// had chosen a seam, that choice now belongs to its boundary with the copy.
export function inheritDuplicateGuideSeams(piece, index, copy) {
  const original = piece.segments[index];
  const mode = alignedGuideSeam(piece, index);
  delete copy.guide_seam;
  if (!mode) return;
  if (!activeAlignedGuide(copy) && original.guide_seam?.mode === "bfs") {
    copy.guide_seam = { ...original.guide_seam, source: original.card_id };
  }
  const after = piece.segments[index + 1];
  if (!after || activeAlignedGuide(after)) return;
  if (after.guide_seam?.source === original.card_id) {
    after.guide_seam = { ...after.guide_seam, source: copy.card_id };
  } else if (guideSeamSource(piece, index + 1)) {
    after.guide_seam = { mode: "normal", source: copy.card_id };
  }
}
