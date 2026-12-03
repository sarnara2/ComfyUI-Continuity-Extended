// LoRA previews share one policy in the library, attached cards and detail sheet.
// Scroll panes warm the neighbouring row and start it just before it enters.
// Distant media release their source; detail sheets keep strict visible playback.
export class LoraThumbnails {
  constructor() {
    this.media = new Map();
    this.closed = false;
    this.suspended = false;
    this.roots = new Map();
    this.syncFrame = null;
    this.watch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const held = this.media.get(entry.target);
        if (!held) continue;
        held.visible = entry.isIntersecting;
        this.update(held);
      }
    });
    this.onVisibility = () => this.sync();
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  create(kind, source, { root = null } = {}) {
    const video = kind === "video";
    const media = document.createElement(video ? "video" : "img");
    const held = { media, source, video, visible: false, warm: false, retained: false,
      failed: false, pool: root ? this.rootFor(root) : null, pending: null, wanted: false, revision: 0 };
    if (video) {
      media.autoplay = !root;
      media.loop = true;
      media.playsInline = true;
      media.controls = false;
      media.preload = "none";
      // Both the default and live state are muted before a source is assigned.
      // Even script/native volume changes must never turn thumbnail audio on.
      const silence = () => {
        media.defaultMuted = true;
        media.muted = true;
        media.volume = 0;
      };
      silence();
      media.addEventListener("volumechange", silence);
    } else {
      media.alt = "";
      media.decoding = "async";
    }
    media.addEventListener("error", () => {
      if (this.media.get(media) !== held || !media.hasAttribute("src")) return;
      held.failed = true;
      media.style.visibility = "hidden";
      this.stop(held);
    });
    this.media.set(media, held);
    if (held.pool) {
      held.pool.targets.add(media);
      for (const watcher of held.pool.watchers) watcher.observe(media);
      this.queueSync();
    } else this.watch.observe(media);
    return media;
  }

  usable(held) {
    return this.media.get(held.media) === held
      && !this.closed && !this.suspended && !held.failed
      && document.visibilityState !== "hidden" && held.media.isConnected
      && held.media.getClientRects().length > 0
      && (!held.pool || held.pool.root.getClientRects().length > 0);
  }

  active(held) {
    return this.usable(held) && held.visible;
  }

  rootFor(root) {
    if (this.roots.has(root)) return this.roots.get(root);
    const pool = { root, targets: new Set(), watchers: [], margin: null, revision: 0, row: null };
    pool.resize = new ResizeObserver(() => {
      if (this.roots.get(root) === pool) this.queueSync();
    });
    pool.resize.observe(root);
    this.roots.set(root, pool);
    this.refreshRoot(pool);
    return pool;
  }

  refreshRoot(pool) {
    const row = pool.root.querySelector(".mmc-lora-added-card, .mmc-lora");
    if (row !== pool.row) {
      if (pool.row) pool.resize.unobserve(pool.row);
      pool.row = row;
      if (row) pool.resize.observe(row);
    }
    const rowHeight = row?.getBoundingClientRect().height;
    if (pool.margin !== null && (!pool.root.getClientRects().length || !rowHeight)) return;
    const gap = Number.parseFloat(getComputedStyle(pool.root).rowGap) || 0;
    const margin = Math.ceil((rowHeight || 320) + gap);
    if (pool.margin === margin) return;
    pool.margin = margin;
    const revision = ++pool.revision;
    for (const watcher of pool.watchers) watcher.disconnect();
    const start = Math.max(40, Math.min(96, Math.round(margin * .2)));
    const keep = margin + Math.max(80, Math.round(margin * .2));
    pool.watchers = [["warm", margin], ["visible", start], ["retained", keep]].map(([key, pixels]) =>
      new IntersectionObserver((entries) => {
        if (pool.revision !== revision || this.roots.get(pool.root) !== pool) return;
        for (const entry of entries) {
          const held = this.media.get(entry.target);
          if (!held || held.pool !== pool) continue;
          held[key] = entry.isIntersecting;
          this.update(held);
        }
      }, { root: pool.root, rootMargin: `${pixels}px 0px`, threshold: 0 }));
    // A size change must not leave old intersection flags playing distant media
    // while the replacement observers wait for their first delivery.
    const bounds = pool.root.getBoundingClientRect();
    for (const media of pool.targets) {
      const held = this.media.get(media);
      if (!held) continue;
      const rect = media.getBoundingClientRect();
      const inside = pixels => rect.width > 0 && rect.height > 0 && bounds.width > 0 && bounds.height > 0
        && rect.right > bounds.left && rect.left < bounds.right
        && rect.bottom > bounds.top - pixels && rect.top < bounds.bottom + pixels;
      held.warm = inside(margin); held.visible = inside(start); held.retained = inside(keep);
      for (const watcher of pool.watchers) watcher.observe(media);
    }
  }

  queueSync() {
    if (this.closed || this.syncFrame !== null) return;
    this.syncFrame = requestAnimationFrame(() => { this.syncFrame = null; this.sync(); });
  }

  want(held, value) {
    if (held.wanted === value) return;
    held.wanted = value;
    held.revision++;
  }

  update(held) {
    const media = held.media;
    const loaded = media.hasAttribute("src");
    const near = held.pool ? held.warm || held.visible || loaded && held.retained : held.visible;
    if (!this.usable(held) || !near) { this.stop(held); return; }
    if (held.video) media.preload = "auto";
    if (!media.hasAttribute("src")) media.src = held.source;
    if (!held.video) return;
    this.want(held, held.visible);
    if (!held.wanted) { media.pause(); return; }
    if (!media.paused || held.pending) return;
    const revision = held.revision;
    const pending = media.play();
    held.pending = pending;
    const settled = () => {
      if (held.pending === pending) held.pending = null;
      if (!this.active(held) || held.revision !== revision && media.paused) this.update(held);
    };
    // Rejections such as autoplay refusal are not retried forever. A changed
    // desired state may retry once the previous, interrupted play has settled.
    pending.then(settled, settled);
  }

  stop(held) {
    const media = held.media;
    this.want(held, false);
    if (held.video) { media.pause(); media.preload = "none"; }
    if (!media.hasAttribute("src")) return;
    media.removeAttribute("src");
    if (held.video) media.load();
  }

  sync() {
    for (const pool of this.roots.values()) this.refreshRoot(pool);
    for (const held of this.media.values()) this.update(held);
  }

  setSuspended(value) {
    this.suspended = value;
    this.sync();
  }

  release(container) {
    for (const [media, held] of this.media) {
      if (media !== container && !container.contains(media)) continue;
      if (held.pool) {
        const pool = held.pool;
        for (const watcher of pool.watchers) watcher.unobserve(media);
        pool.targets.delete(media);
        if (!pool.targets.size) this.clearRoot(pool);
      } else this.watch.unobserve(media);
      this.stop(held);
      this.media.delete(media);
    }
  }

  clear() {
    for (const [media, held] of this.media) {
      this.watch.unobserve(media);
      this.stop(held);
    }
    this.media.clear();
    for (const pool of this.roots.values()) this.clearRoot(pool);
    if (this.syncFrame !== null) cancelAnimationFrame(this.syncFrame);
    this.syncFrame = null;
  }

  clearRoot(pool) {
    pool.revision++;
    for (const watcher of pool.watchers) watcher.disconnect();
    pool.resize.disconnect();
    pool.targets.clear();
    this.roots.delete(pool.root);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.clear();
    this.watch.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
  }
}
