import { parseNonverbal, formatSoundCue, automaticSpeechRanges } from "./dialogue.js";
import { readSpeechRanges, writeSpeechRanges, spliceSpeechRanges } from "./speech-ranges.js";
import { fadePromptChip } from "./technique-chip-layout.js";

/* Chips move as saved syntax, never painted DOM. Cross-field moves stay inside
 * one card editor so another card's identically named handles cannot leak in. */
export function moveSpeechRange(text, span, target) {
  if (typeof text !== "string" || !span) return null;
  const { start, end, raw } = span;
  if (![start, end, target].every(Number.isInteger)
      || start < 0 || end <= start || end > text.length
      || target < 0 || target > text.length
      || (raw !== undefined && raw !== text.slice(start, end))) return null;
  if (target >= start && target <= end) return { text, caret: end, changed: false };
  const chip = text.slice(start, end);
  const remaining = text.slice(0, start) + text.slice(end);
  const at = target > end ? target - chip.length : target;
  const moved = remaining.slice(0, at) + chip + remaining.slice(at);
  return { text: moved, caret: at + chip.length, changed: moved !== text };
}

/** New sounds have their own ordinary parenthetical boundary. A legacy cue
 * gains that boundary only when explicitly moved; its complete words remain
 * together. Existing surrounding whitespace is never removed or rewritten. */
export function moveNonverbalRange(text, span, target) {
  const ordinary = moveSpeechRange(text, span, target);
  if (!ordinary?.changed) return ordinary;
  const original = text.slice(span.start, span.end);
  const sound = parseNonverbal(text).find(item => item.start === span.start
    && item.end === span.end && item.raw === original);
  if (!sound) return null;
  const raw = sound.bounded ? original
    : text.slice(sound.start, sound.phraseStart) + formatSoundCue(sound.phrase);
  const remaining = text.slice(0, span.start) + text.slice(span.end);
  const at = target > span.end ? target - original.length : target;
  const before = remaining.slice(0, at), after = remaining.slice(at);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const tail = after && !/^\s/.test(after) ? " " : "";
  const moved = before + lead + raw + tail + after;
  return { text: moved, caret: before.length + lead.length + raw.length, changed: moved !== text };
}

const SELECTOR = ".mmc-say.mmc-dialogue[data-say], .mmc-say.mmc-nonverbal[data-say], .mmc-technique-chip[data-say]";
const PAD = "\u200b";
const bare = value => value.split(PAD).join("");
const editable = root => root.getAttribute("contenteditable") === "true"
  && root.getAttribute("aria-disabled") !== "true" && !root.closest("[inert]");
const boxes = new WeakMap(), transfers = new WeakMap();
const scopeOf = box => box.root.closest(".mmc-structured-editor, .mmc-root, .mmc-card-globals-dialog");
const ownerOf = box => box.hooks.techniqueOwner?.();
const recordOf = (owner, layer, field) => layer === "refined" ? owner?.refined
  : layer === "translation" ? owner?.translations?.[field] : owner;

function endpoint(box) {
  const owner = ownerOf(box), layer = box.hooks.techniqueLayer, field = box.hooks.techniqueField;
  return { box, owner, layer, field, scope: scopeOf(box), record: recordOf(owner, layer, field),
    slot: box.hooks.chipSlot?.(), read: box.hooks.getState, write: box.hooks.onInput };
}

function currentBox(point) {
  if (!point.scope?.isConnected || ownerOf(point.box) !== point.owner
      || recordOf(point.owner, point.layer, point.field) !== point.record
      || point.box.hooks.chipSlot?.() !== point.slot) return null;
  if (!point.box.draftDisposed && point.scope.contains(point.box.root)) return point.box;
  if (!point.field) return null;
  const matches = [...point.scope.querySelectorAll(".mmc-prompt")].map(root => boxes.get(root))
    .filter(box => box && !box.draftDisposed && ownerOf(box) === point.owner
      && box.hooks.techniqueLayer === point.layer && box.hooks.techniqueField === point.field
      && box.hooks.chipSlot?.() === point.slot);
  return matches.length === 1 ? matches[0] : null;
}

function valueAt(point) {
  if (!point.scope?.isConnected || ownerOf(point.box) !== point.owner
      || recordOf(point.owner, point.layer, point.field) !== point.record
      || point.box.hooks.chipSlot?.() !== point.slot) return null;
  const box = currentBox(point);
  return box ? box.getValue() : String(point.read()?.prompt ?? "");
}

const rangesAt = (point, text) => readSpeechRanges(point.box, text) ?? automaticSpeechRanges(text);

function writeAt(point, expected, value, ranges = null) {
  if (valueAt(point) !== expected) return false;
  const box = currentBox(point);
  if (box) {
    if (!editable(box.root)) return false;
    box.replaceRange({ start: 0, end: expected.length }, value, ranges === null ? {} : { speechRanges: ranges });
  } else {
    // An emptied result row may unmount. Its exact saved owner/record still
    // owns undo; keep the captured field callback instead of guessing a row.
    if (ranges !== null) writeSpeechRanges(point.box, value, ranges);
    point.write(value);
  }
  return valueAt(point) === value;
}

function writePair(first, second, before, after, ranges = null) {
  if (valueAt(first) !== before[0] || valueAt(second) !== before[1]) return false;
  const previous = [rangesAt(first, before[0]), rangesAt(second, before[1])];
  try {
    if (!writeAt(first, before[0], after[0], ranges?.[0])) return false;
    if (writeAt(second, before[1], after[1], ranges?.[1]) && valueAt(first) === after[0]) return true;
  } finally {
    // On success both fields have their requested value; otherwise restore
    // only our exact writes, leaving any unrelated edits untouched.
    if (valueAt(first) !== after[0] || valueAt(second) !== after[1]) {
      if (valueAt(second) === after[1]) writeAt(second, after[1], before[1], previous[1]);
      if (valueAt(first) === after[0]) writeAt(first, after[0], before[0], previous[0]);
    }
  }
  return false;
}

/** Attach only to editable PromptBox owners, never to read-only display DOM.
 * No document listeners survive a gesture; closing a field cancels it too. */
export function attachSpeechDrag(box) {
  const root = box.root;
  boxes.set(root, box);
  let gesture = null, transaction = null, suppressClick = false, suppressTimer = null;
  const off = [];
  const listen = (node, type, handler, options) => {
    node.addEventListener(type, handler, options);
    off.push(() => node.removeEventListener(type, handler, options));
  };
  const valid = g => root.isConnected && editable(root) && root.contains(g.chip)
    && ownerOf(box) === g.owner && box.hooks.chipSlot?.() === g.slot
    && box.getValue() === g.before && g.chip.dataset.say === g.raw;
  const suppress = () => {
    suppressClick = true;
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => { suppressClick = false; }, 450);
  };
  const stop = () => {
    const g = gesture;
    if (!g) return null;
    gesture = null;
    for (const remove of g.off) remove();
    cancelAnimationFrame(g.frame);
    g.layer?.remove();
    g.chip.classList.remove("mmc-speech-moving");
    if (g.started) {
      suppress();
      if (root.hasPointerCapture?.(g.id)) root.releasePointerCapture(g.id);
    }
    return g;
  };
  const cancel = () => { stop(); };

  // Native caret APIs can land inside the labels of contenteditable=false
  // chips. Snap the *outermost* atomic node to an edge before counting bytes.
  const hit = (x, y) => {
    const under = document.elementFromPoint(x, y);
    const targetRoot = under?.closest(".mmc-prompt"), targetBox = boxes.get(targetRoot);
    if (!targetBox || !editable(targetRoot) || targetBox.draftDisposed
        || targetBox.hooks.chipSlot?.() === null) return null;
    if (targetBox !== box && (!gesture?.owner || Array.isArray(gesture.owner.segments)
        || ownerOf(targetBox) !== gesture.owner || !scopeOf(box)
        || scopeOf(targetBox) !== scopeOf(box))) return null;
    let range = document.caretRangeFromPoint?.(x, y);
    if (!range && document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(x, y);
      if (position) {
        range = document.createRange();
        range.setStart(position.offsetNode, position.offset); range.collapse(true);
      }
    }
    if (!range || !targetRoot.contains(range.startContainer)) return null;
    let atomic = null;
    for (let node = range.startContainer.nodeType === 3
      ? range.startContainer.parentElement : range.startContainer;
      node && node !== targetRoot; node = node.parentElement) {
      if (node.dataset?.say !== undefined || node.dataset?.handle) atomic = node;
    }
    let offset;
    let atomEdge = null;
    if (atomic) {
      // A wrapped technique is still one atom. Its union rectangle includes
      // unrelated text/empty space; only the first and last fragment are legal
      // insertion boundaries, even when the pointer is over a middle line.
      const fragments = [...atomic.getClientRects()].filter(rect => rect.width && rect.height);
      const first = fragments[0] ?? atomic.getBoundingClientRect();
      const last = fragments.at(-1) ?? first;
      const rtl = getComputedStyle(atomic).direction === "rtl";
      const startX = rtl ? first.right : first.left;
      const endX = rtl ? last.left : last.right;
      const distance = (edgeX, rect) => Math.hypot(x - edgeX,
        Math.max(rect.top - y, 0, y - rect.bottom));
      const after = fragments.length > 1 ? distance(endX, last) < distance(startX, first)
        : rtl ? x < first.left + first.width / 2 : x >= first.left + first.width / 2;
      const edge = after ? last : first;
      atomEdge = { left: after ? endX : startX, top: edge.top, height: edge.height };
      const index = [...atomic.parentNode.childNodes].indexOf(atomic);
      offset = targetBox.offsetOf(atomic.parentNode, index + Number(after));
      if (after) range.setStartAfter(atomic); else range.setStartBefore(atomic);
    } else {
      offset = targetBox.offsetOf(range.startContainer, range.startContainer.nodeType === 3
        ? bare(range.startContainer.nodeValue.slice(0, range.startOffset)).length : range.startOffset);
    }
    if (offset === null || offset === undefined) return null;
    range.collapse(true);
    return { box: targetBox, offset, range,
      rect: atomEdge ?? range.getClientRects()[0] ?? range.getBoundingClientRect() };
  };

  function paintLens(g, target) {
    const rect = target?.rect;
    g.lens.hidden = g.caret.hidden = !rect?.height;
    if (!rect?.height) return;
    if (g.lensBox !== target.box || g.lensOffset !== target.offset) {
      const left = target.range.cloneRange(), right = target.range.cloneRange();
      left.setStart(target.box.root, 0);
      right.setEnd(target.box.root, target.box.root.childNodes.length);
      const characters = text => Array.from(bare(text).replace(/\s+/g, " "));
      g.left.textContent = characters(left.toString()).slice(-16).join("");
      g.right.textContent = characters(right.toString()).slice(0, 16).join("");
      g.lensBox = target.box;
      g.lensOffset = target.offset;
    }
    const { offsetWidth: width, offsetHeight: height } = g.lens;
    const left = Math.min(Math.max(8, rect.left - width / 2), window.innerWidth - width - 8);
    const above = rect.top >= height + 17;
    Object.assign(g.lens.style, {
      left: `${left}px`,
      top: `${above ? rect.top - height - 9 : Math.min(rect.top + rect.height + 9, window.innerHeight - height - 8)}px`,
    });
    g.lens.classList.toggle("below", !above);
    g.lens.style.setProperty("--mmc-lens-tip", `${Math.max(9, Math.min(width - 9, rect.left - left))}px`);
    Object.assign(g.caret.style, { left: `${rect.left - 6}px`, top: `${rect.top + rect.height - 2}px` });
  }

  const paint = g => {
    // The pin tip is one text line above the pointer. The ghost has a little
    // extra CSS clearance; hit-testing and dropping use the pin's coordinates.
    const x = g.x, y = g.y - g.line - 4;
    const found = hit(x, y);
    g.target = found ?? null;
    g.layer.style.setProperty("--mmc-drag-x", `${x}px`);
    g.layer.style.setProperty("--mmc-drag-tip-y", `${y}px`);
    g.layer.style.setProperty("--mmc-drag-line", `${g.line}px`);
    g.layer.classList.toggle("mmc-speech-drag-invalid", !found);
    paintLens(g, found);
  };
  const tick = () => {
    const g = gesture;
    if (!g?.started) return;
    if (!valid(g)) { cancel(); return; }
    // Follow the destination's scroll container as the pointer crosses fields.
    const y = g.y - g.line - 4;
    const under = document.elementFromPoint(g.x, y);
    const scope = scopeOf(box);
    for (let node = scope?.contains(under) ? under : root; node && node !== document.body; node = node.parentElement) {
      if (node.scrollHeight <= node.clientHeight + 2) continue;
      if (!/(auto|scroll)/.test(getComputedStyle(node).overflowY)) continue;
      const rect = node.getBoundingClientRect();
      if (g.x < rect.left || g.x > rect.right || y < rect.top - 20 || y > rect.bottom + 20) continue;
      const delta = y < rect.top + 24 ? -8 : y > rect.bottom - 24 ? 8 : 0;
      if (!delta) continue;
      const before = node.scrollTop;
      node.scrollTop += delta;
      if (before !== node.scrollTop) break;
    }
    paint(g);
    g.frame = requestAnimationFrame(tick);
  };
  const start = g => {
    g.started = true;
    box.closeMenu();
    root.setPointerCapture?.(g.id);
    const style = getComputedStyle(root);
    const chipStyle = getComputedStyle(g.chip);
    g.line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 24;
    g.layer = document.createElement("div");
    g.layer.className = "mmc-speech-drag-layer";
    g.layer.setAttribute("aria-hidden", "true");
    g.layer.setAttribute("inert", "");
    Object.assign(g.layer.style, { font: style.font, color: chipStyle.color });
    for (const name of style) {
      if (name.startsWith("--mmc-")) g.layer.style.setProperty(name, style.getPropertyValue(name));
    }
    g.layer.style.setProperty("--mmc-drag-ink", chipStyle.color);
    g.layer.style.setProperty("--mmc-drag-fill", chipStyle.backgroundColor);
    g.layer.style.setProperty("--mmc-drag-edge", chipStyle.borderColor);
    const ghost = g.chip.cloneNode(true);
    ghost.classList.add("mmc-speech-drag-ghost");
    ghost.removeAttribute("id"); ghost.removeAttribute("role"); ghost.removeAttribute("tabindex");
    ghost.removeAttribute("title");
    g.lens = document.createElement("span");
    g.lens.className = "mmc-speech-drag-lens";
    g.left = document.createElement("span");
    g.right = document.createElement("span");
    g.left.className = "before";
    g.right.className = "after";
    const marker = document.createElement("span");
    marker.className = "mmc-speech-drag-marker";
    g.lens.append(g.left, marker, g.right);
    g.caret = document.createElement("span");
    g.caret.className = "mmc-speech-drag-caret";
    g.layer.append(ghost, g.lens, g.caret);
    document.body.append(g.layer);
    fadePromptChip(ghost);
    g.chip.classList.add("mmc-speech-moving");
    paint(g);
    g.frame = requestAnimationFrame(tick);
  };

  const down = event => {
    // A fresh deliberate press must never be mistaken for the prior drop's
    // trailing click, even if the browser did not emit that click at all.
    suppressClick = false; clearTimeout(suppressTimer);
    // Touch remains a normal scroll/edit gesture. Mouse/pen movement, rather
    // than a timer, separates a click from a drag; the old click editor owns
    // every press that never leaves this six-pixel threshold.
    if (event.button !== 0 || event.isPrimary === false || event.pointerType === "touch"
        || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !editable(root)) return;
    if (event.target.closest?.(".mmc-chip-remove")) return;
    const chip = event.target.closest?.(SELECTOR);
    if (!chip || !root.contains(chip)) return;
    if (box.caretBeforeChip(event) !== null) return;
    cancel();
    const index = [...chip.parentNode.childNodes].indexOf(chip);
    const startAt = box.offsetOf(chip.parentNode, index);
    const before = box.getValue(), raw = chip.dataset.say;
    if (startAt === null || before.slice(startAt, startAt + raw.length) !== raw) return;
    const g = gesture = { chip, before, raw, owner: ownerOf(box), slot: box.hooks.chipSlot?.(),
      ranges: box.speechSnapshot(),
      kind: chip.classList.contains("mmc-dialogue") ? "dialogue" : chip.classList.contains("mmc-nonverbal") ? "sound" : null,
      start: startAt, end: startAt + raw.length,
      id: event.pointerId, x: event.clientX, y: event.clientY,
      downX: event.clientX, downY: event.clientY, off: [], started: false };
    const during = (node, type, handler, options) => {
      node.addEventListener(type, handler, options);
      g.off.push(() => node.removeEventListener(type, handler, options));
    };
    during(document, "pointermove", event => {
      if (event.pointerId !== g.id) return;
      if (!valid(g) || (event.buttons !== undefined && !(event.buttons & 1))) { cancel(); return; }
      g.x = event.clientX; g.y = event.clientY;
      if (!g.started && Math.hypot(g.x - g.downX, g.y - g.downY) < 6) return;
      if (!g.started) start(g);
      event.preventDefault(); event.stopPropagation(); paint(g);
    }, { capture: true, passive: false });
    during(document, "pointerup", event => {
      if (event.pointerId !== g.id) return;
      if (!g.started) { stop(); return; }
      event.preventDefault(); event.stopPropagation();
      g.x = event.clientX; g.y = event.clientY;
      if (valid(g)) paint(g); else g.target = null;
      if (g.target && g.target.box !== box) {
        const destination = endpoint(g.target.box), source = endpoint(box);
        const previous = g.target.box.getValue(), at = g.target.offset;
        let raw = g.raw;
        if (g.chip.classList.contains("mmc-nonverbal") && g.chip.dataset.speechExplicit !== "true") {
          const sound = parseNonverbal(g.before).find(item => item.start === g.start && item.raw === raw);
          if (!sound) { stop(); return; }
          if (!sound.bounded) raw = g.before.slice(sound.start, sound.phraseStart) + formatSoundCue(sound.phrase);
        }
        const left = previous.slice(0, at), right = previous.slice(at);
        const lead = left && !/\s$/.test(left) ? " " : "";
        const tail = right && !/^\s/.test(right) ? " " : "";
        const next = left + lead + raw + tail + right;
        const remaining = g.before.slice(0, g.start) + g.before.slice(g.end);
        const beforeRanges = [g.ranges, rangesAt(destination, previous)];
        const sourceRanges = spliceSpeechRanges(g.before, g.ranges, g, "");
        const destinationRanges = spliceSpeechRanges(previous, beforeRanges[1], { start: at, end: at }, lead + raw + tail,
          g.kind ? [{ start: lead.length, end: lead.length + raw.length, kind: g.kind, raw }] : []);
        stop();
        if (sourceRanges && destinationRanges && writePair(destination, source, [previous, g.before], [next, remaining], [destinationRanges, sourceRanges])) {
          const caret = at + lead.length + raw.length;
          currentBox(destination)?.placeCaret(caret);
          transfers.set(source.scope, { source, destination, before: [g.before, previous],
            after: [remaining, next], beforeRanges, afterRanges: [sourceRanges, destinationRanges],
            beforeCaret: g.end, afterCaret: caret, undone: false });
          transaction = null;
        }
        return;
      }
      const move = g.chip.classList.contains("mmc-nonverbal") && g.chip.dataset.speechExplicit !== "true"
        ? moveNonverbalRange : moveSpeechRange;
      const result = g.target === null ? null : move(g.before, g, g.target.offset);
      stop();
      if (!result?.changed || box.getValue() !== g.before || !editable(root)) return;
      const remaining = g.before.slice(0, g.start) + g.before.slice(g.end);
      const removed = spliceSpeechRanges(g.before, g.ranges, g, "");
      const at = g.target.offset > g.end ? g.target.offset - g.raw.length : g.target.offset;
      const inserted = result.text.slice(at, result.text.length - (remaining.length - at));
      const spoken = g.kind === "sound" && g.chip.dataset.speechExplicit !== "true"
        ? parseNonverbal(result.text).find(span => span.end === result.caret)?.raw ?? g.raw : g.raw;
      const relative = inserted.indexOf(spoken);
      const nextRanges = removed && spliceSpeechRanges(remaining, removed, { start: at, end: at }, inserted,
        g.kind && relative >= 0 ? [{ start: relative, end: relative + spoken.length, kind: g.kind, raw: spoken }] : []);
      if (!nextRanges) return;
      // A single owner write preserves census/citation ownership and gives
      // the host one state checkpoint, with no intermediate chip deletion.
      box.replaceRange({ start: 0, end: g.before.length }, result.text, { speechRanges: nextRanges });
      box.placeCaret(result.caret);
      transaction = { before: g.before, after: result.text, beforeCaret: g.end,
        afterCaret: result.caret, beforeRanges: g.ranges, afterRanges: nextRanges, undone: false };
      if (scopeOf(box)) transfers.delete(scopeOf(box));
    }, true);
    during(document, "pointercancel", event => { if (event.pointerId === g.id) cancel(); }, true);
    during(root, "lostpointercapture", event => { if (event.pointerId === g.id) cancel(); });
    during(window, "blur", cancel);
    // Window capture precedes the modal stack's document capture listeners.
    // Esc cancels this gesture first and leaves the surrounding editor open.
    during(window, "keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopImmediatePropagation(); cancel();
    }, true);
    during(document, "dragstart", event => { event.preventDefault(); }, true);
  };
  listen(root, "pointerdown", down, true);
  listen(root, "click", event => {
    if (!suppressClick) return;
    suppressClick = false; clearTimeout(suppressTimer);
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  listen(root, "keydown", event => {
    if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey || !editable(root)) return;
    const key = event.key.toLowerCase();
    const redo = key === "y" || (key === "z" && event.shiftKey);
    const shared = transfers.get(scopeOf(box));
    if ((redo || key === "z") && shared
        && (currentBox(shared.source) === box || currentBox(shared.destination) === box)) {
      const { source, destination, before, after } = shared;
      const expected = redo ? before : after, next = redo ? after : before;
      if ((redo ? shared.undone : !shared.undone)
          && valueAt(source) === expected[0] && valueAt(destination) === expected[1]) {
        event.preventDefault(); event.stopImmediatePropagation();
        const changed = redo
          ? writePair(destination, source, [expected[1], expected[0]], [next[1], next[0]], [shared.afterRanges[1], shared.afterRanges[0]])
          : writePair(source, destination, expected, next, shared.beforeRanges);
        if (changed) {
          shared.undone = !redo;
          currentBox(redo ? destination : source)?.placeCaret(redo ? shared.afterCaret : shared.beforeCaret);
        }
        return;
      }
    }
    if ((!redo && key !== "z") || !transaction) return;
    const tx = transaction;
    if (redo ? !tx.undone || box.getValue() !== tx.before : tx.undone || box.getValue() !== tx.after) return;
    event.preventDefault(); event.stopImmediatePropagation();
    box.replaceRange({ start: 0, end: box.getValue().length }, redo ? tx.after : tx.before,
      { speechRanges: redo ? tx.afterRanges : tx.beforeRanges });
    box.placeCaret(redo ? tx.afterCaret : tx.beforeCaret);
    tx.undone = !redo;
  }, true);
  return { cancel, destroy() { cancel(); boxes.delete(root); clearTimeout(suppressTimer); for (const remove of off) remove(); } };
}
