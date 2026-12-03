const settle = "cubic-bezier(.333333,0,.666667,1)";
const ease = progress => progress * progress * (3 - 2 * progress);
const duration = 420;

export function enableCardCenter(host, card) {
  if (!host.classList.contains("mmc-scrub-follow")) {
    const start = card?.getBoundingClientRect().left ?? 0;
    host.classList.add("mmc-scrub-follow");
    if (card) host.scrollLeft += card.getBoundingClientRect().left - start;
  }
}

export function cardCenterScroll(host, box) {
  const bounds = host.getBoundingClientRect();
  const left = host.scrollLeft + box.left + box.width / 2 - bounds.left - host.clientLeft - host.clientWidth / 2;
  return Math.max(0, Math.min(host.scrollWidth - host.clientWidth, left));
}

// Removing the moved card from both orders leaves the surrounding cards in order.
// The action owner resolves the adjacent-swap case where either endpoint would fit.
export function restoredMove(previous, current, owner) {
  const from = [...previous.keys()].filter(id => current.has(id));
  const to = [...current.keys()].filter(id => previous.has(id));
  const first = from.findIndex((id, index) => id !== to[index]);
  if (first < 0) return null;
  for (const candidate of new Set([owner, from[first], to[first]])) {
    if (!candidate || from.indexOf(candidate) === to.indexOf(candidate)) continue;
    const others = to.filter(id => id !== candidate);
    if (from.filter(id => id !== candidate).every((id, i) => id === others[i])) return candidate;
  }
  return null;
}

export function highlightCardChanges(view, ids) {
  if (!ids.length || !Element.prototype.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const id of new Set(ids)) {
    const value = CSS.escape(id);
    const elements = [
      view.stripHost.hidden ? null : view.stripHost.querySelector(`.mmc-tl-card[data-mmc-card-id="${value}"]`),
      view.reelView.workspace.hidden ? null : view.reelView.script.querySelector(`[data-reel-card="${value}"]`),
      view.reelView.axis.querySelector(`[data-reel-card="${value}"]`)?.parentElement,
    ];
    for (const element of elements.filter(Boolean)) {
      element.animate([
        { boxShadow: "inset 0 0 0 1px transparent" },
        { boxShadow: "inset 0 0 0 2px var(--mmc-accent)", offset: .18 },
        { boxShadow: "inset 0 0 0 1px transparent" },
      ], { id: "continuity-card-highlight", duration: 780, easing: settle });
    }
  }
}

function positions(view) {
  const reel = view.reelView;
  const surfaces = [
    [view.stripHost, ".mmc-tl-card[data-mmc-card-id]", "mmcCardId"],
    [reel?.script, ".mmc-reel-script-row[data-reel-card]", "reelCard"],
    [reel?.scroll, ".mmc-reel-shot-select[data-reel-card]", "reelCard", true],
  ];
  return surfaces.map(([host, selector, key, film]) => {
    const bounds = host?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return null;
    const cards = new Map();
    for (const item of host.querySelectorAll(selector)) {
      const node = film ? item.parentElement : item;
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const group = host === view.stripHost ? node.closest("[data-mmc-motion-id]") : null;
      cards.set(item.dataset[key], { node, rect, group });
    }
    return { host, bounds, cards };
  });
}

function visible(rect, bounds) {
  return rect.left < bounds.right && rect.right > bounds.left
    && rect.top < bounds.bottom && rect.bottom > bounds.top;
}

function mirror(frame, surface, strip) {
  const { node, rect } = frame;
  const { host, bounds } = surface;
  const layer = document.createElement("div");
  layer.className = "mmc-card-removal-layer";
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    left: `${bounds.left}px`, top: `${bounds.top}px`,
    width: `${bounds.width}px`, height: `${bounds.height}px`,
  });
  const copy = node.cloneNode(true);
  // Deleting mid-fold must freeze the visible width and disclosure rows,
  // not restart their transitions at the destination values on the clone.
  const moving = node.getAnimations({ subtree: true });
  if (moving.length) {
    const originals = [node, ...node.querySelectorAll("*")];
    const copies = [copy, ...copy.querySelectorAll("*")];
    for (const { effect } of moving) {
      const target = effect?.target;
      const clone = copies[originals.indexOf(target)];
      if (!clone) continue;
      const computed = getComputedStyle(target);
      const properties = new Set(effect.getKeyframes().flatMap(Object.keys));
      for (const key of properties) {
        if (key === "offset" || !(key in computed)) continue;
        if (target === node && ["opacity", "scale", "translate", "transform"].includes(key)) continue;
        const property = key.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
        clone.style.setProperty(property, computed.getPropertyValue(property), "important");
      }
    }
  }
  const style = getComputedStyle(node);
  for (const prop of ["display", "flexDirection", "gap", "background", "border", "borderRadius", "padding",
    "fontSize", "color", "textAlign", "alignItems", "overflow"]) copy.style[prop] = style[prop];
  // Never carry interactive identifiers or media loading into an exit.
  for (const media of copy.querySelectorAll("video,audio,source")) media.remove();
  const frames = node.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((canvas, index) => {
    if (frames[index]?.width && frames[index].height) canvas.getContext("2d")?.drawImage(frames[index], 0, 0);
  });
  for (const item of [copy, ...copy.querySelectorAll("[id],[data-mmc-motion-id],[data-mmc-card-id],[data-mmc-segment-index],[data-reel-card]")]) {
    for (const attr of ["id", "data-mmc-motion-id", "data-mmc-card-id", "data-mmc-segment-index", "data-reel-card"]) item.removeAttribute(attr);
  }
  Object.assign(copy.style, {
    position: "absolute", margin: "0", boxSizing: "border-box",
    left: `${rect.left - bounds.left}px`, top: `${rect.top - bounds.top}px`,
  });
  for (const prop of ["width", "min-width", "max-width"]) copy.style.setProperty(prop, rect.width + "px", "important");
  copy.style.height = rect.height + "px";
  if (host === strip) {
    // The seam and pass use the strip's subgrid. Substitute its resolved
    // tracks when detaching the pass so each rail keeps its original row.
    if (node.matches("[data-mmc-motion-id]")) {
      const grid = getComputedStyle(strip);
      copy.style.gridTemplateRows = grid.gridTemplateRows;
      copy.style.rowGap = grid.rowGap;
      copy.style.gridTemplateColumns = style.gridTemplateColumns;
    }
    copy.style.gridArea = "auto";
    // A single card removed from a merged pass still needs its enclosing
    // card styles during the fade. The inert shells carry only class names.
    let child = copy;
    for (let parent = node.parentElement; parent && parent !== strip; parent = parent.parentElement) {
      const shell = document.createElement("div");
      shell.className = parent.className;
      shell.style.display = "contents";
      shell.append(child);
      child = shell;
    }
    layer.append(child);
  } else {
    layer.append(copy);
  }
  const mount = modal => {
    if (host !== strip) { modal.append(layer); return; }
    const current = strip.getBoundingClientRect();
    Object.assign(layer.style, {
      position: "absolute", left: strip.scrollLeft + "px", top: strip.scrollTop + "px",
      width: strip.clientWidth + "px", height: strip.clientHeight + "px",
    });
    copy.style.left = rect.left - current.left - strip.clientLeft + "px";
    copy.style.top = rect.top - current.top - strip.clientTop + "px";
    strip.append(layer);
  };
  return { layer, copy, mount, opacity: Number(style.opacity) };
}

function revealCard(surface, id, smooth) {
  const rect = surface?.cards.get(id)?.rect;
  if (!rect) return false;
  const { host, bounds } = surface;
  const left = bounds.left + host.clientLeft;
  const top = bounds.top + host.clientTop;
  const reveal = (start, end, origin, size) =>
    start < origin ? start - origin - 4 : end > origin + size ? end - origin - size + 4 : 0;
  const x = host.scrollLeft;
  const y = host.scrollTop;
  const dx = host.scrollWidth > host.clientWidth ? reveal(rect.left, rect.right, left, host.clientWidth) : 0;
  const dy = host.scrollHeight > host.clientHeight ? reveal(rect.top, rect.bottom, top, host.clientHeight) : 0;
  if (!dx && !dy) return false;
  host.scrollTo({ left: x + dx, top: y + dy, behavior: smooth ? "smooth" : "instant" });
  return true;
}

function animateFollow(view, host, from, target) {
  if (Math.abs(target - from) < 1) return;
  const start = performance.now();
  let frame;
  const release = () => {
    cancelAnimationFrame(frame);
    if (view.cardScrollFollow === release) view.cardScrollFollow = null;
  };
  view.cardScrollFollow = release;
  const tick = time => {
    const progress = Math.max(0, Math.min(1, (time - start) / duration));
    host.scrollLeft = from + (target - from) * ease(progress);
    if (progress < 1 && host.isConnected && !host.hidden) frame = requestAnimationFrame(tick);
    else release();
  };
  frame = requestAnimationFrame(tick);
}

function shift(node, x, y) {
  if (Math.abs(x) + Math.abs(y) < 1) return;
  node.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], {
    id: "continuity-card-shift", duration, easing: settle,
  });
}

/** Reorder the authored strip once and move synchronized, card-owned visuals. */
export function animateCardSequence(view, change, { inserting = false, source, removed, reveal } = {}) {
  const host = view.stripHost;
  if (!host) return change();
  const motion = Boolean(!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches && host.animate);
  const previousIds = inserting ? new Set(view.timeline.segments.map(card => card.card_id)) : null;
  const inStrip = (reveal || inserting) && !host.hidden;
  view.cardScrollFollow?.();
  if (inStrip) {
    view.reelView?.stopCentering();
    enableCardCenter(host, host.querySelector(".mmc-tl-card"));
  }
  const before = motion ? positions(view) : [];
  const initialScroll = host.scrollLeft;
  const exits = motion && removed ? before.flatMap(surface => {
    const frame = surface?.cards.get(removed);
    if (!frame || !visible(frame.rect, surface.bounds)) return [];
    if (frame.group?.querySelectorAll("[data-mmc-card-id]").length === 1) {
      return [mirror({ node: frame.group, rect: frame.group.getBoundingClientRect() }, surface, host)];
    }
    return [mirror(frame, surface, host)];
  }) : [];

  change();

  const arrivals = previousIds && new Set(view.timeline.segments.map(card => card.card_id).filter(id => !previousIds.has(id)));
  const follow = reveal || arrivals?.values().next().value;
  if (inStrip) host.scrollLeft = initialScroll;
  const after = follow || motion ? positions(view) : [];
  const strip = after[0];
  const target = inStrip && strip?.cards.get(follow);
  const centered = target ? cardCenterScroll(host, target.rect) : initialScroll;
  if (target && !motion) host.scrollLeft = centered;
  if (!inStrip && follow) after.slice(1).forEach(surface => revealCard(surface, follow, motion));
  if (!motion) return;

  after.forEach((surface, index) => {
    if (!surface) return;
    const previous = before[index];
    const horizontalTravel = index === 0 ? centered - initialScroll : 0;
    const destination = { top: surface.bounds.top, bottom: surface.bounds.bottom, left: surface.bounds.left + horizontalTravel,
      right: surface.bounds.right + horizontalTravel };
    const movedGroups = new Map();
    for (const [id, { node, rect, group }] of surface.cards) {
      const prior = previous?.cards.get(id);
      const near = id === follow || visible(rect, surface.bounds) || visible(rect, destination)
        || (prior && visible(prior.rect, previous.bounds));
      if (!near) continue;

      if (arrivals?.has(id)) {
        const origin = previous?.cards.get(source)?.rect;
        const x = origin ? (origin.left - rect.left) * .65 : 0;
        const y = origin ? (origin.top - rect.top) * .65 : 6;
        (group?.dataset.mmcMotionId === id ? group : node).animate([
          { translate: `${x}px ${y}px`, opacity: 0, scale: .985 },
          { translate: "0 0", opacity: 1, scale: 1 },
        ], { id: "continuity-card-arrive", duration, easing: settle });
      } else if (prior) {
        const x = prior.rect.left - rect.left;
        const y = prior.rect.top - rect.top;
        if (group?.dataset.mmcMotionId === id) {
          movedGroups.set(group, { x, y });
          shift(group, x, y);
          if (group.classList.contains("mmc-tl-receiving-pass")
              && (prior.group?.dataset.mmcMotionId !== id || !prior.group.classList.contains("mmc-tl-receiving-pass"))) {
            const seam = group.querySelector(".mmc-tl-seam");
            seam?.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: settle });
          }
        } else {
          const inherited = movedGroups.get(group);
          shift(node, x - (inherited?.x ?? 0), y - (inherited?.y ?? 0));
        }
      }

      if (id === reveal) node.animate([
        { outlineColor: "var(--mmc-accent)", outlineStyle: "solid", outlineWidth: "2px", outlineOffset: "-2px" },
        { outlineColor: "transparent", outlineStyle: "solid", outlineWidth: "1px", outlineOffset: "-1px" },
      ], { id: "continuity-card-find", duration: 650, easing: settle });
    }
  });
  if (target) animateFollow(view, host, initialScroll, centered);
  for (const { layer, copy, mount, opacity } of exits) {
    mount(view.modal);
    const animation = copy.animate([{ opacity, translate: "0 0" }, { opacity: 0, translate: "0 -7px" }], {
      id: "continuity-card-exit", duration: 300, easing: settle, fill: "forwards",
    });
    animation.finished.then(() => layer.remove(), () => layer.remove());
  }
}
