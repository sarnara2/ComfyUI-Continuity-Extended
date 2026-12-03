const COPY = value => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const RETRY_DELAYS = [1_000, 2_500, 5_000, 10_000, 20_000];
const retryable = error => !error?.status || error.status >= 500 || [408, 425, 429].includes(error.status);

export function sameProjectSnapshot(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object"
      || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key =>
    Object.hasOwn(right, key) && sameProjectSnapshot(left[key], right[key]));
}

function coversDraftChanges(base, draft, saved) {
  if (sameProjectSnapshot(base, draft) || sameProjectSnapshot(draft, saved)) return true;
  // Align card fields only when all three arrays prove the same unique card order.
  if ([base, draft, saved].every(Array.isArray) && base.length && base.length === draft.length
      && base.length === saved.length && new Set(base.map(card => card?.card_id)).size === base.length
      && base.every((card, i) => typeof card?.card_id === "string" && card.card_id
        && card.card_id === draft[i]?.card_id && card.card_id === saved[i]?.card_id)) {
    return base.every((card, i) => coversDraftChanges(card, draft[i], saved[i]));
  }
  if (![base, draft, saved].every(value => value && typeof value === "object" && !Array.isArray(value))) return false;
  for (const key of new Set([...Object.keys(base), ...Object.keys(draft)])) {
    if (!Object.hasOwn(draft, key)) {
      if (Object.hasOwn(saved, key)) return false;
    } else if (!Object.hasOwn(base, key)) {
      if (!Object.hasOwn(saved, key) || !sameProjectSnapshot(draft[key], saved[key])) return false;
    } else if (!sameProjectSnapshot(base[key], draft[key])
        && (!Object.hasOwn(saved, key) || !coversDraftChanges(base[key], draft[key], saved[key]))) return false;
  }
  return true;
}

function jsonRecord(value) {
  if (typeof value === "string") {
    try { value = JSON.parse(value); }
    catch { return null; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function normalizeBoundLevelLock(snapshot) {
  const timeline = snapshot?.timeline;
  if (!Array.isArray(timeline?.segments)) return snapshot;
  let changed = false;
  const segments = timeline.segments.map(card => {
    const mode = card?.level_lock;
    if (mode !== null && !["auto", "on", "off"].includes(mode)) return card;
    changed = true;
    const normalized = { ...card };
    if (mode === null || mode === "auto") delete normalized.level_lock;
    else normalized.level_lock = mode === "on";
    return normalized;
  });
  return changed ? { ...snapshot, timeline: { ...timeline, segments } } : snapshot;
}

function draftSnapshotFields(snapshot) {
  const fields = normalizeBoundLevelLock(snapshot);
  const prestage = jsonRecord(fields?.prestage);
  if (!prestage) return fields;
  const state = jsonRecord(prestage.blob);
  return { ...fields, prestage: state?.version === 1 ? { ...prestage, blob: state } : prestage };
}

export function equivalentProjectSnapshots(left, right) {
  return sameProjectSnapshot(draftSnapshotFields(left), draftSnapshotFields(right));
}

export function projectUuid() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The browser journal is independent of server availability and of other tabs. */
export function projectJournal(indexedDB = globalThis.indexedDB, scope = globalThis.location?.pathname ?? "") {
  let opening;
  const key = (id, session) => `${scope}|${id}|${session}`;
  const checkpointPrefix = `continuity-project-draft|${scope.length}:${scope}|`;
  const checkpointKey = row => `${checkpointPrefix}${row.id}|${row.session}|${row.latest.op_id}|${row.revision}|${row.sent?.op_id ?? ""}`;
  const checkpoints = new Map();
  const withoutBase = ({ base_snapshot, ...row }) => row;
  const matchesCheckpoint = (actual, expected) => sameProjectSnapshot(actual, expected)
    || (!actual?.base_snapshot && expected.base_snapshot && sameProjectSnapshot(actual, withoutBase(expected)));
  function encodeCheckpoint(row) {
    const sent = row.sent;
    // A received acknowledgement needs the original operation ID and payload.
    // When that is also the latest edit, store its snapshot only once.
    if (sent && sent.op_id === row.latest.op_id && sameProjectSnapshot(sent.snapshot, row.latest.snapshot)) {
      const { snapshot, ...operation } = sent;
      return JSON.stringify({ ...row, sent: { ...operation, snapshot_from_latest: true } });
    }
    return JSON.stringify(row);
  }
  function forgetCheckpoint(name) {
    try {
      const storage = globalThis.localStorage;
      if (!storage) return false;
      storage.removeItem(name);
      return true;
    } catch { return false; }
  }
  function checkpoint(row, onError = () => {}) {
    try {
      const storage = globalThis.localStorage;
      if (!storage) return false;
      const address = key(row.id, row.session);
      const name = checkpointKey(row);
      try { storage.setItem(name, encodeCheckpoint(row)); }
      catch (error) {
        // The latest edit is recoverable from a compact checkpoint even when
        // the localStorage quota cannot also hold its reconciliation proof.
        if (error?.name !== "QuotaExceededError" || !row.base_snapshot) throw error;
        storage.setItem(name, encodeCheckpoint(withoutBase(row)));
      }
      const prior = checkpoints.get(address);
      checkpoints.set(address, name);
      if (prior && prior !== name) forgetCheckpoint(prior);
      return true;
    } catch (error) { onError(error); return false; }
  }
  function pendingCheckpoints(id, session) {
    const rows = [];
    const prefix = checkpointPrefix + (id ? `${id}|${session ? `${session}|` : ""}` : "");
    try {
      const storage = globalThis.localStorage;
      if (!storage) return null;
      for (let i = 0; i < storage.length; i++) {
        const name = storage.key(i);
        if (!name?.startsWith(prefix)) continue;
        let row;
        try { row = JSON.parse(storage.getItem(name)); }
        catch { continue; }
        if (row?.sent?.snapshot_from_latest === true) {
          if (!row.latest?.snapshot || row.latest.op_id !== row.sent.op_id || Object.hasOwn(row.sent, "snapshot")) continue;
          const { snapshot_from_latest, ...operation } = row.sent;
          row.sent = { ...operation, snapshot: row.latest.snapshot };
        }
        if (row?.scope === scope && row?.id && row?.session && row.latest?.snapshot
            && Number.isFinite(row.updated) && name === checkpointKey(row)) rows.push([name, row]);
      }
    } catch { return null; }
    return rows;
  }
  function newer(left, right) {
    if (!left || !right) return left ?? right;
    if (left.updated !== right.updated) return left.updated > right.updated ? left : right;
    if (left.revision !== right.revision) return left.revision > right.revision ? left : right;
    if (left.latest?.op_id === right.latest?.op_id) {
      if (!!left.sent !== !!right.sent) return left.sent ? left : right;
      if (!!left.base_snapshot !== !!right.base_snapshot) return left.base_snapshot ? left : right;
    }
    return right;
  }
  const open = () => {
    opening ??= new Promise((resolve, reject) => {
      if (!indexedDB) return reject(new Error("Local project recovery storage is unavailable."));
      const request = indexedDB.open("continuity-project-recovery", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("drafts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { opening = null; throw error; });
    return opening;
  };
  async function run(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", mode);
      const req = action(tx.objectStore("drafts"));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || req.error || new Error("Local project recovery was interrupted."));
      tx.onerror = () => reject(tx.error || req.error);
    });
  }
  function change(db, row, apply) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      const address = key(row.id, row.session);
      const read = store.get(address);
      let result;
      read.onsuccess = () => { result = apply(store, address, read.result); };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("Local project recovery was interrupted."));
      tx.onerror = () => reject(tx.error || new Error("Local project recovery was interrupted."));
    });
  }
  async function put(row) {
    await change(await open(), row, (store, address, current) => {
      if (newer(current, row) === row) store.put(row, address);
    });
    const name = checkpointKey(row);
    forgetCheckpoint(name);
    const address = key(row.id, row.session);
    if (checkpoints.get(address) === name) checkpoints.delete(address);
  }
  async function updateIfCurrent(expected, replacement = null) {
    const db = await open().catch(() => null);
    if (!db) {
      // Without IndexedDB, compare and reconcile the observed checkpoints in
      // one turn. Distinct operation keys protect edits staged by another tab.
      const entries = pendingCheckpoints(expected.id, expected.session);
      if (!entries || !matchesCheckpoint(entries.reduce((best, [, row]) => newer(best, row), null), expected)) return false;
      if (replacement && !same(replacement, expected) && !checkpoint(replacement)) return false;
      const keep = replacement ? checkpointKey(replacement) : null;
      return entries.every(([name]) => name === keep || forgetCheckpoint(name));
    }
    let entries;
    const matched = await change(db, expected, (store, address, current) => {
      entries = pendingCheckpoints(expected.id, expected.session) ?? [];
      const latest = entries.reduce((best, [, row]) => newer(best, row), current);
      if (!matchesCheckpoint(latest, expected)) return false;
      if (replacement === null) store.delete(address);
      else store.put(replacement, address);
      return true;
    });
    // The names identify exact draft versions. A new keystroke in another tab
    // writes a new name even if it arrives while this transaction finishes.
    if (matched) for (const [name] of entries) forgetCheckpoint(name);
    return matched;
  }
  return {
    checkpoint,
    put,
    remove: (id, session) => run("readwrite", store => store.delete(key(id, session))),
    updateIfCurrent,
    async list(id) {
      let rows, entries;
      try {
        rows = await run("readonly", store => store.getAll(IDBKeyRange.bound(
          id ? key(id, "") : `${scope}|`, id ? key(id, "\uffff") : `${scope}|\uffff`,
        )));
      } catch (error) {
        entries = pendingCheckpoints(id);
        if (!entries) throw error;
        rows = [];
      }
      const latest = new Map(rows.filter(row => row.scope === scope)
        .map(row => [key(row.id, row.session), row]));
      for (const [, row] of entries ?? pendingCheckpoints(id) ?? []) {
        const address = key(row.id, row.session);
        latest.set(address, newer(latest.get(address), row));
      }
      return [...latest.values()];
    },
    scope,
  };
}

function operationFor(row) {
  return { ...row.latest, base_revision: row.revision,
    title: row.latest?.title ?? (row.revision ? undefined : row.title) };
}

export function projectDraftMatchesHead(row, project, matchesSnapshot = equivalentProjectSnapshots) {
  if (!row?.latest?.snapshot || !project?.snapshot || project.id !== row.id) return false;
  const title = operationFor(row).title;
  if (title && project.title !== title) return false;
  // The earlier request must be acknowledged first: the last edit may undo
  // a change that was in flight when this checkpoint was written.
  if (row.sent && row.sent.op_id !== row.latest.op_id && project.revision <= row.revision) return false;
  if (matchesSnapshot(project.snapshot, row.latest.snapshot)) return true;
  return Boolean(row.base_snapshot && row.revision > 0 && project.revision > row.revision
    && (!row.sent || row.sent.op_id === row.latest.op_id)
    && coversDraftChanges(draftSnapshotFields(row.base_snapshot), draftSnapshotFields(row.latest.snapshot),
      draftSnapshotFields(project.snapshot)));
}

function matchesCreatedProject(operation, project) {
  return projectDraftMatchesHead({ id: project.id, revision: 0, latest: operation }, project);
}

function acknowledgedRevision(response, operation) {
  // A retried POST returns the latest project metadata. The creation it
  // acknowledges was revision 1 even when another writer later saved edits.
  return response?.op_revision ?? (!operation.base_revision && response?.replayed ? 1 : response?.project?.revision);
}

function acknowledgedSnapshot(project, operation, revision) {
  return project.revision === revision ? project.snapshot ?? operation.snapshot : operation.snapshot;
}

const protectedTimelineFields = ["family", "render", "assets", "subjects", "sound", "storyboard"];
const protectedCardFields = ["kind", "filename", "refs", "references", "assets", "subjects",
  "use_assets", "continue", "continue_audio", "continue_from", "merge", "seam_pin", "aligned_guide", "guide_seam"];
const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
const conflict = Symbol("project merge conflict");

function combineFields(base, local, remote, combine = () => conflict) {
  if (![base, local, remote].every(isRecord)) return conflict;
  const fields = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  const entries = [];
  for (const field of fields) {
    const before = Object.hasOwn(base, field) ? base[field] : undefined;
    const draft = Object.hasOwn(local, field) ? local[field] : undefined;
    const saved = Object.hasOwn(remote, field) ? remote[field] : undefined;
    const value = sameProjectSnapshot(draft, before) || sameProjectSnapshot(draft, saved) ? saved
      : sameProjectSnapshot(saved, before) ? draft : combine(field, before, draft, saved);
    if (value === conflict) return conflict;
    if (value !== undefined) entries.push([field, value]);
  }
  return Object.fromEntries(entries);
}

/** Merge a proved common base only. Keep the card sequence and media bindings atomic. */
export function mergeProjectDraft(row, project) {
  if (!row.base_snapshot?.timeline || !row.latest?.snapshot?.timeline || !project?.snapshot?.timeline
      || row.id !== project.id || row.revision >= project.revision || row.latest.title || row.recovery) return null;
  const base = row.base_snapshot, local = row.latest.snapshot, remote = project.snapshot;
  const timelines = [base.timeline, local.timeline, remote.timeline];
  const cards = timelines.map(value => value.segments);
  if (!cards.every(Array.isArray)) return null;
  const ids = cards[0].map(card => card?.card_id);
  if (ids.some(id => typeof id !== "string" || !id) || new Set(ids).size !== ids.length
      || !cards.slice(1).every(list => list.length === ids.length && list.every((card, i) => card?.card_id === ids[i]))) return null;
  const keepsBindings = (before, after, fields) => fields.every(key =>
    sameProjectSnapshot(Object.hasOwn(before, key) ? before[key] : undefined,
      Object.hasOwn(after, key) ? after[key] : undefined));
  if (!timelines.slice(1).every(value => keepsBindings(timelines[0], value, protectedTimelineFields))
      || !cards[0].every((card, i) => cards.slice(1).every(list => keepsBindings(card, list[i], protectedCardFields)))) return null;
  const mergedCards = cards[0].map((card, i) => {
    const draft = cards[1][i], saved = cards[2][i];
    // Motion anchors and adopted-take settings belong to the entire card.
    if (sameProjectSnapshot(card, draft) || sameProjectSnapshot(draft, saved)) return saved;
    if (sameProjectSnapshot(card, saved)) return draft;
    return conflict;
  });
  if (mergedCards.includes(conflict)) return null;
  const timeline = combineFields(...timelines, field => field === "segments" ? mergedCards : conflict);
  if (timeline === conflict) return null;
  const snapshot = combineFields(base, local, remote, field => field === "timeline" ? timeline : conflict);
  return snapshot === conflict ? null : { ...snapshot, timeline };
}

/** Recover only an unambiguous pending edit. Server revisions remain authoritative. */
export async function reconcileProjectDrafts({ journal, client, rows, remote, skip = () => false,
  matchesSnapshot = equivalentProjectSnapshots,
  active = () => true, minimumAge = 1500, now = Date.now, identify = projectUuid }) {
  const retained = new Map();
  const groups = new Map(), projects = new Map(), recovered = new Set(), deferred = new Set();
  let needsRetry = false;
  for (const row of rows) {
    if (!row.id || !row.session || !row.latest?.snapshot) continue;
    const key = `${row.id}|${row.session}`;
    retained.set(key, row);
    if (!groups.has(row.id)) groups.set(row.id, []);
    groups.get(row.id).push(key);
  }
  if (!journal.updateIfCurrent) return { rows: [...retained.values()], projects, recovered, deferred, needsRetry };
  const update = async (key, expected, replacement = null) => {
    if (!active()) return false;
    const changed = await journal.updateIfCurrent(expected, replacement).catch(() => false);
    if (!changed) {
      needsRetry = true;
      return false;
    }
    if (replacement) retained.set(key, replacement);
    else retained.delete(key);
    return true;
  };
  const lookup = async id => {
    try { return await remote(id); }
    catch (error) {
      return retryable(error) ? null : false;
    }
  };
  for (const [id, keys] of groups) {
    const ignored = row => row.recovery || skip(row);
    if (!active() || keys.every(key => ignored(retained.get(key)))) continue;
    let project = await lookup(id);
    if (!active()) break;
    if (project === null) { needsRetry = true; continue; }
    if (project === false) continue;
    if (project) projects.set(id, project);
    const proveBase = async row => {
      try { return await client.proveBase(row, project); }
      catch (error) {
        needsRetry ||= retryable(error) || error.code === "project_revision_conflict";
        return false;
      }
    };
    const matchesHead = async row => projectDraftMatchesHead(row, project, matchesSnapshot)
      && (!client.proveBase || matchesSnapshot(project.snapshot, row.latest.snapshot) || await proveBase(row));

    const submit = async (key, row, operation, replay) => {
      if (!active() || !await update(key, row, row)) return false;
      if (!active()) return false;
      let result;
      try {
        result = operation.base_revision ? await client.save(id, operation)
          : await client.create({ id, title: operation.title || undefined, parent: row.parent, snapshot: operation.snapshot });
      } catch (error) {
        if (retryable(error)) needsRetry = true;
        else if (replay && error.code === "project_revision_conflict" && row.sent?.op_id === operation.op_id
            && client.proveBase) {
          // A definite revision conflict means this request cannot be written
          // against its old base. Keep its latest content for merge/copy.
          const pending = { ...row };
          delete pending.sent;
          await update(key, row, pending);
        } else if (error.code === "project_revision_conflict") needsRetry = true;
        return false;
      }
      const saved = result?.project;
      const acknowledged = acknowledgedRevision(result, operation);
      if (saved?.id !== id || !Number.isInteger(acknowledged)) return false;
      // A repeated create returns the existing project, even if its snapshot
      // differs from the original request. Its ID alone proves no edit.
      if (!operation.base_revision && result.replayed && !matchesCreatedProject(operation, saved)) {
        project = saved;
        projects.set(id, saved);
        return false;
      }
      const base_snapshot = acknowledgedSnapshot(saved, operation, acknowledged);
      if (saved.revision === acknowledged) project = { ...saved, snapshot: base_snapshot };
      else if (project?.revision !== saved.revision) project = await lookup(id);
      if (project) projects.set(id, project);
      else {
        projects.delete(id);
        if (project === null) needsRetry = true;
      }
      if (row.latest.op_id === operation.op_id) {
        const removed = await update(key, row);
        if (removed && !replay) recovered.add(id);
        return false;
      }
      const next = { ...row, revision: acknowledged, base_snapshot };
      delete next.sent;
      if (await matchesHead(next)) {
        const removed = await update(key, row);
        if (removed && !replay) recovered.add(id);
        return false;
      }
      return await update(key, row, next);
    };

    for (const key of keys) {
      const row = retained.get(key);
      if (ignored(row)) continue;
      if (row.sent && project?.revision > row.sent.base_revision
          && (row.sent.base_revision > 0 || matchesCreatedProject(row.sent, project))) {
        // This revision is already behind the server. The original operation
        // ID can prove it was received but cannot overwrite a newer revision.
        await submit(key, row, row.sent, true);
      } else if (await matchesHead(row)) await update(key, row);
    }

    const remaining = keys.filter(key => retained.has(key) && !retained.get(key).recovery);
    const key = remaining.length === 1 ? remaining[0] : null;
    let initial = retained.get(key);
    if (initial && !skip(initial) && await matchesHead(initial)) {
      await update(key, initial);
      continue;
    }
    // A different tab may still be writing. This guard also covers stale and
    // multiple drafts before the caller decides whether to make a recovery copy.
    if (remaining.some(key => {
      const row = retained.get(key);
      return !skip(row) && now() - (row.updated ?? 0) < minimumAge;
    })) {
      deferred.add(id);
      needsRetry = true;
      continue;
    }
    if (!initial || skip(initial) || !active()) continue;
    // A close between preserving two competing edits can leave just one
    // uncopied row. Finish its copy instead of promoting it to the original.
    if (keys.some(key => retained.get(key)?.recovery && retained.get(key).revision === initial.revision)) continue;
    if (project && !initial.sent && client.proveBase) {
      const snapshot = mergeProjectDraft(initial, project);
      if (snapshot) {
        const confirmed = await proveBase(initial);
        if (confirmed && active()) {
          const merged = { ...initial, revision: project.revision, base_snapshot: project.snapshot,
            latest: { op_id: identify(), snapshot } };
          if (await update(key, initial, merged)) initial = merged;
        }
      }
    }
    if (project === undefined ? initial.revision !== 0 : !project || project.revision !== initial.revision) continue;
    // Older zero-revision drafts can predate an explicit project choice. Keep them available for manual recovery.
    if (project === undefined && initial.revision === 0 && initial.explicitCreation !== true) continue;
    // At most two operations: the interrupted send and an edit typed while it
    // was in flight. Persist its original ID before making the request.
    for (let attempt = 0; attempt < 2 && active(); attempt++) {
      const row = retained.get(key);
      if (!row || (project === undefined ? row.revision !== 0 : !project || row.revision !== project.revision)) break;
      const sent = row.sent ?? operationFor(row);
      const sending = row.sent ? row : { ...row, sent };
      if (sending !== row && !await update(key, row, sending)) break;
      if (!await submit(key, sending, sent, false)) break;
    }
  }
  return { rows: [...retained.values()], projects, recovered, deferred, needsRetry };
}

/** One writer while a project is open. Persist the in-flight operation ID before the request. */
export class ProjectSession {
  constructor({ api, journal, notify = () => {}, identify = projectUuid, delay = 340, retryDelays = RETRY_DELAYS }) {
    Object.assign(this, { api, journal, notify, identify, delay, retryDelays });
    this.session = identify();
    this.writes = Promise.resolve();
    this.status = "idle";
    this.retryCount = 0;
  }

  state(status, error) {
    this.status = status;
    this.error = error;
    this.notify(status, this.current, error);
  }

  bind(project) {
    this.cancelTimer();
    this.retryCount = 0;
    this.current = project ? { ...project } : null;
    this.draft = null;
    this.state(project ? "saved" : "idle");
  }

  create(snapshot, { id = this.identify(), title = "", parent } = {}) {
    this.bind({ id, title, revision: 0, explicitCreation: true });
    return this.stage(snapshot, { title: title || undefined, parent, immediate: true });
  }

  stage(snapshot, { title, parent, immediate = false, operationId = null } = {}) {
    if (!this.current) return Promise.resolve(false);
    const { id, revision } = this.current;
    const draft = this.draft ??= { id, session: this.session, scope: this.journal.scope,
      title: this.current.title, revision, parent,
      ...(revision === 0 && this.current.explicitCreation === true ? { explicitCreation: true } : {}),
      ...(revision > 0 && this.current.snapshot ? { base_snapshot: this.current.snapshot } : {}) };
    if (title !== undefined) draft.title = title;
    draft.latest = { op_id: operationId ?? this.identify(), snapshot: COPY(snapshot), title: title ?? draft.latest?.title };
    draft.updated = Math.max(Date.now(), (draft.updated ?? -1) + 1);
    this.state("saving");
    this.persist(draft);
    this.cancelTimer();
    if (immediate) return this.flush();
    this.timer = setTimeout(() => { void this.flush(); }, this.delay);
    return Promise.resolve(false);
  }

  persist(draft) {
    const saved = COPY(draft);
    // A last input can be followed by tab closure before an IndexedDB
    // transaction or even the next microtask runs.
    let checkpointError;
    const checkpointed = this.journal.checkpoint?.(saved, error => { checkpointError = error; }) === true;
    const write = this.writes.then(() => this.journal.put(saved));
    this.writes = write.catch(() => {});
    return write.then(() => ({ browserSaved: true }), error => ({
      browserSaved: checkpointed,
      browserError: checkpointed ? undefined : [checkpointError, error].find(problem =>
        ["QuotaExceededError", "SecurityError"].includes(problem?.name)) ?? error,
    }));
  }

  cancelTimer() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  scheduleRetry(draft, error) {
    if (this.disposed || !this.retryDelays.length || !retryable(error)) return;
    const delay = this.retryDelays[Math.min(this.retryCount++, this.retryDelays.length - 1)];
    this.cancelTimer();
    this.timer = setTimeout(() => {
      if (this.draft === draft && !this.disposed) void this.flush();
    }, delay);
    this.timer?.unref?.();
  }

  dispose() {
    this.disposed = true;
    return this.flush();
  }

  async flush() {
    this.cancelTimer();
    if (!this.draft) return true;
    const draft = this.draft;
    if (this.active) {
      if (this.activeDraft === draft) return this.active;
      await this.active;
      return this.draft === draft && this.flush();
    }
    this.activeDraft = draft;
    this.active = this.send(draft);
    try { return await this.active; }
    finally {
      this.active = null;
      this.activeDraft = null;
      if (this.draft === draft && draft.latest && this.status === "saving") {
        this.cancelTimer();
        this.timer = setTimeout(() => { void this.flush(); }, 0);
      }
    }
  }

  async send(draft) {
    const sent = draft.sent ??= operationFor(draft);
    await this.persist(draft);
    try {
      const response = sent.base_revision
        ? await this.api.save(draft.id, sent)
        : await this.api.create({ id: draft.id, title: sent.title || undefined, parent: draft.parent, snapshot: sent.snapshot });
      const project = response.project;
      if (!sent.base_revision && response.replayed && !matchesCreatedProject(sent, project)) {
        throw Object.assign(new Error("Project changed after creation."), { status: 409 });
      }
      const acknowledged = acknowledgedRevision(response, sent);
      const selected = this.draft === draft && this.current?.id === draft.id;
      // Another binding for this same project may already own the same journal key.
      if (!selected && this.current?.id === draft.id) return false;
      const expected = COPY(draft);
      const snapshot = acknowledgedSnapshot(project, sent, acknowledged);
      draft.revision = acknowledged;
      draft.base_snapshot = snapshot;
      delete draft.sent;
      if (draft.latest?.op_id === sent.op_id) delete draft.latest;
      if (selected) this.current = { ...project, revision: acknowledged, snapshot };
      if (!draft.latest) {
        if (selected) this.draft = null;
        const current = this.current;
        this.writes = this.writes.then(() => this.journal.updateIfCurrent
          ? this.journal.updateIfCurrent(expected) : this.journal.remove(draft.id, draft.session)).catch(() => {});
        await this.writes;
        const unchanged = selected && this.current === current && this.draft === null;
        if (unchanged) { this.retryCount = 0; this.state("saved"); }
        return unchanged;
      }
      const latest = draft.latest.op_id;
      const storage = await this.persist(draft);
      if (this.draft === draft && draft.latest?.op_id === latest) {
        this.retryCount = 0;
        if (project.revision > acknowledged) {
          const error = Object.assign(new Error("The project was saved in another window. Reload it or save a copy."),
            { status: 409, code: "project_revision_conflict", ...storage });
          this.state(storage.browserSaved ? "conflict" : "failed", error);
        } else this.state("saving");
      }
      return false;
    } catch (error) {
      if (this.draft === draft) {
        const latest = draft.latest?.op_id;
        const storage = await this.persist(draft);
        if (this.draft === draft && draft.latest?.op_id === latest) {
          const conflict = error.status === 409 && (!error.code || error.code === "project_revision_conflict");
          const failure = Object.assign(new Error(error.message, { cause: error }),
            { status: error.status, code: error.code, detail: error.detail, ...storage });
          this.state(storage.browserSaved ? (conflict ? "conflict" : "local") : "failed", failure);
          this.scheduleRetry(draft, error);
        }
      }
      return false;
    }
  }

  /** Keep the base revision and sent operation from the original tab. */
  recover(row, loaded) {
    if (row.id !== (loaded?.id ?? row.id) || !row.latest?.snapshot) throw new Error("Recovery belongs to a different project.");
    const snapshot = loaded?.revision === row.revision ? loaded.snapshot ?? row.base_snapshot : row.base_snapshot;
    this.bind({ ...loaded, id: row.id, title: loaded?.title ?? row.title, revision: row.revision, snapshot });
    this.draft = COPY(row);
    if (snapshot && !this.draft.base_snapshot) this.draft.base_snapshot = snapshot;
    this.state("saving");
    return this.flush();
  }
}

/** Keep late render arrivals when rewinding an edit unrelated to those takes. */
function applySnapshot(snapshot, expected, current) {
  const next = COPY(snapshot);
  const currentCards = new Map((current.timeline?.segments ?? []).map(row => [row.card_id, row]));
  const expectedCards = new Map((expected.timeline?.segments ?? []).map(row => [row.card_id, row]));
  for (const card of next.timeline?.segments ?? []) {
    const had = expectedCards.get(card.card_id), live = currentCards.get(card.card_id);
    if (!had || !live || same(had.take, live.take)) continue;
    if (!live.take) { delete card.take; continue; }
    if (had.take?.filename !== live.take.filename) {
      card.take = COPY(live.take);
      continue;
    }
    // Timing may arrive while the user trims this take or chooses another.
    // Carry only the late fields, and only onto the file they describe.
    if (card.take?.filename !== live.take.filename) continue;
    for (const key of new Set([...Object.keys(had.take), ...Object.keys(live.take)])) {
      if (same(had.take[key], live.take[key])) continue;
      if (Object.hasOwn(live.take, key)) card.take[key] = COPY(live.take[key]);
      else delete card.take[key];
    }
  }
  return next;
}

export class ProjectHistory {
  constructor(snapshot, limit = 50) {
    this.limit = limit;
    this.reset(snapshot);
  }

  reset(snapshot) {
    this.current = COPY(snapshot);
    this.past = [];
    this.future = [];
  }

  observe(snapshot, { group = null, system = false, when = Date.now() } = {}) {
    if (same(snapshot, this.current)) return false;
    const after = COPY(snapshot);
    const prior = this.past.at(-1);
    if (!system) {
      if (group && prior?.group === group && prior.after === this.current
          && !this.future.length && when - prior.when <= 700) {
        prior.after = after;
        prior.when = when;
      } else {
        this.past.push({ before: this.current, after, group, when });
        if (this.past.length > this.limit) this.past.shift();
      }
      this.future = [];
    }
    this.current = after;
    return true;
  }

  undo() {
    const entry = this.past.pop();
    if (!entry) return null;
    const next = applySnapshot(entry.before, entry.after, this.current);
    // A newly added card may have received its take before Undo removed it.
    entry.after = this.current;
    this.future.push(entry);
    return this.current = next;
  }

  redo() {
    const entry = this.future.pop();
    if (!entry) return null;
    const next = applySnapshot(entry.after, entry.before, this.current);
    entry.before = this.current;
    this.past.push(entry);
    return this.current = next;
  }
}
