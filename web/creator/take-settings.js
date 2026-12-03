import * as S from "./state.js";
import { renderSources } from "./presets.js";
import { renderMeta } from "./api.js";
import { clearButton } from "./clear.js";
import { el, icon } from "./dom.js";
import { openNotePopover } from "./pills.js";
import { t } from "./i18n.js";

const unavailable = "This take has no unambiguous recorded card settings to restore.";
const sourceChanged = "The recorded seam or storyboard source is missing, duplicated, or no longer before this card.";
const handles = asset => [asset.handle, ...(asset.panels ?? []).flatMap(handles)];
const signature = value => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);

/** A render's exact recorded card, never the first Creator or current card position. */
export function recordedTakeSettings(meta, take, cardId) {
  const matches = [];
  const sources = [meta, ...(Array.isArray(meta?.candidates) ? meta.candidates : [])]
    .flatMap(entry => renderSources(entry?.prompt)).filter(source => source.scope === "piece");
  for (const source of sources) {
    let data, rawStamps, normalizedStamps;
    try {
      data = JSON.parse(source.blob);
      if (data?.version !== 2 || !Array.isArray(data.segments)) continue;
      rawStamps = S.submittedCardStamps(data);
      if (!take.submitted_stamp) {
        normalizedStamps = S.submittedCardStamps(S.serializeTimelineForGeneration(S.parseTimeline(source.blob)));
      }
    } catch { continue; }
    data.segments.forEach((card, index) => {
      const matchesStamp = take.submitted_stamp ? rawStamps[index] === take.submitted_stamp
        : take.stamp && (rawStamps[index] === take.stamp || normalizedStamps[index] === take.stamp);
      if (!matchesStamp || card?.kind === "clip") return;
      const settings = S.takeSettingsSnapshot(data, index);
      if (settings) matches.push({ settings, id: card.card_id });
    });
  }
  const owned = cardId ? matches.filter(match => match.id === cardId) : [];
  const unique = new Map();
  // Old recordings without card IDs can still be resolved by their exact stamp.
  // A different explicit ID is another card, even when its inputs match.
  for (const { settings } of owned.length ? owned : matches.filter(match => !cardId || !match.id)) {
    const card = settings.card;
    const sourceIds = [
      ...(card.continue || card.continue_audio ? [settings.card_ids[(card.continue_from ?? settings.source_index) - 1]] : []),
      ...(Array.isArray(card.storyboard) ? card.storyboard.map(number => settings.card_ids[number - 1]) : []),
      ...(card.seam_clown_source === S.CLOWN_PREVIOUS || card.seam_preferences?.clown_source === S.CLOWN_PREVIOUS
        ? [settings.previous_pass] : []),
    ];
    const key = signature({ family: settings.family, card, sourceIds, shared: settings.shared_asset_handles });
    unique.set(key, settings);
  }
  const candidates = [...unique.values()];
  if (candidates.length !== 1) throw new Error(t(unavailable));
  return candidates[0];
}

/** Build a detached local patch. Shared pool/cast, pass grouping and seeds stay live. */
export function prepareTakeSettings(timeline, segment, value) {
  const settings = S.parseTakeSettings(value);
  if (!settings) throw new Error(t(unavailable));
  if (settings.family !== S.pieceFamily(timeline)) {
    throw new Error(t("This take was made with a different model family. Its card settings cannot be restored here."));
  }
  const index = timeline.segments.indexOf(segment);
  if (index < 0 || S.isHeld(segment) || S.isClip(segment)
      || S.passOf(timeline, index)?.start !== index) {
    throw new Error(t("This card is locked or no longer owns this take."));
  }
  if (segment.card_id && timeline.segments.filter(card => card.card_id === segment.card_id).length !== 1) {
    throw new Error(t(sourceChanged));
  }
  const card = settings.card;
  // Older take snapshots did not record this switch. Preserve its live
  // value in that case; new snapshots explicitly record both on and off.
  if (!Object.hasOwn(card, "geiru_keystone") && segment.geiru_keystone === true) card.geiru_keystone = true;
  if (card.geiru_keystone !== true) delete card.geiru_keystone;
  if (S.passOf(timeline, index).segments.length > 1 && card.global_overrides?.enabled === true) {
    throw new Error(t("Separate this card's generation pass before restoring its recorded local global prompts."));
  }
  const sourceId = id => {
    if (!id || settings.card_ids.filter(value => value === id).length !== 1) throw new Error(t(sourceChanged));
    const current = timeline.segments.flatMap((item, position) => item.card_id === id ? [position] : []);
    if (current.length !== 1 || current[0] >= index) throw new Error(t(sourceChanged));
    return current[0] + 1;
  };
  const source = number => sourceId(settings.card_ids[number - 1]);
  if (card.continue || card.continue_audio) {
    const from = source(card.continue_from ?? settings.source_index);
    if (from === index) delete card.continue_from;
    else card.continue_from = from;
  }
  if (Array.isArray(card.storyboard)) card.storyboard = card.storyboard.map(source);
  const clownSource = value => {
    if (!value) return value;
    const id = value === S.CLOWN_PREVIOUS ? settings.previous_pass : value;
    const position = sourceId(id) - 1;
    if (S.isClip(timeline.segments[position])) throw new Error(t(sourceChanged));
    return value === S.CLOWN_PREVIOUS && S.passOf(timeline, index - 1)?.segments[0]?.card_id === id
      ? S.CLOWN_PREVIOUS : id;
  };
  if (card.seam_clown_source) card.seam_clown_source = clownSource(card.seam_clown_source);
  if (card.seam_preferences?.clown_source) card.seam_preferences.clown_source = clownSource(card.seam_preferences.clown_source);
  // Older generation metadata did not store inactive seam preferences. It
  // cannot restore that editor-only memory, so retain the current profile.
  if (!Object.hasOwn(card, "seam_preferences") && segment.seam_preferences) {
    card.seam_preferences = JSON.parse(JSON.stringify(segment.seam_preferences));
  }
  const sharedHandles = new Set(timeline.segments.length === 1
    ? (timeline.subjects ?? []).flatMap(subject => [...S.subjectFiles(subject), ...S.replacesOf(subject),
      ...S.citedHandles([subject.description, subject.usage_rules, ...Object.values(subject.notes ?? {})])]) : []);
  if (timeline.segments.length === 1) {
    for (const handle of S.citedHandles([timeline.prompt, timeline.soundscape, timeline.music,
      ...S.promptSectionTexts(timeline), timeline.refined?.body, ...Object.values(timeline.refined?.sections ?? {})])) sharedHandles.add(handle);
  }
  const aspectSource = timeline.aspect_source;
  if (aspectSource && typeof aspectSource === "object" && Number(aspectSource.card) === index + 1) sharedHandles.add(aspectSource.handle);
  else if (index === 0 && typeof aspectSource === "string" && !["auto", "pill"].includes(aspectSource)) sharedHandles.add(aspectSource);
  const protectedAssets = (segment.assets ?? []).filter(asset => S.castOnly(asset) || handles(asset).some(handle => sharedHandles.has(handle)));
  const retained = new Set();
  card.assets = card.assets.flatMap(asset => {
    const names = handles(asset);
    const conflicts = protectedAssets.filter(current => handles(current).some(handle => names.includes(handle)));
    if (S.castOnly(asset) || names.some(handle => settings.shared_asset_handles.includes(handle))) {
      // Keep shared references at their existing recorded slot using today's
      // shared object; restoring local settings must not reorder or roll it back.
      if (conflicts.length > 1) throw new Error(t("A recorded reference conflicts with a reference currently shared by the project or cast."));
      const current = conflicts[0];
      if (!current || retained.has(current)) return [];
      retained.add(current);
      return [current];
    }
    if (conflicts.length) {
      if (conflicts.length !== 1 || signature(conflicts[0]) !== signature(asset)) {
        throw new Error(t("A recorded reference conflicts with a reference currently shared by the project or cast."));
      }
      retained.add(conflicts[0]);
      return [conflicts[0]];
    }
    return [asset];
  });
  card.assets.push(...protectedAssets.filter(asset => !retained.has(asset)));
  return card;
}

export function restoreTakeSettings(timeline, segment, take, settings) {
  if (S.takeOn(segment) !== take) return false;
  const card = prepareTakeSettings(timeline, segment, settings);
  for (const key of S.TAKE_SETTING_FIELDS) {
    if (Object.hasOwn(card, key)) segment[key] = card[key];
    else delete segment[key];
  }
  if (Object.hasOwn(take, "trim") || Object.hasOwn(take, "crop")) {
    segment.take = { ...take };
    delete segment.take.trim;
    delete segment.take.crop;
  }
  // A take's immutable provenance is deliberately not rewritten to hide differences.
  return true;
}

/** Compare only what this action can restore, including post-processing edits.
 * Serialize both sides through the same defaults; a remembered seam profile or
 * an omitted default must not manufacture a change after workflow reload. */
export function takeSettingsChanged(timeline, segment, settings) {
  const patch = prepareTakeSettings(timeline, segment, settings);
  if (Object.hasOwn(segment.take ?? {}, "trim") || Object.hasOwn(segment.take ?? {}, "crop")) return true;
  const index = timeline.segments.indexOf(segment);
  const restored = { ...segment };
  for (const key of S.TAKE_SETTING_FIELDS) {
    if (Object.hasOwn(patch, key)) restored[key] = patch[key];
    else delete restored[key];
  }
  const local = card => {
    const copy = { ...timeline, segments: timeline.segments.map((item, position) => position === index ? card : item) };
    const saved = JSON.parse(S.serializeTimeline(copy, { runtime: false }));
    const fields = S.takeSettingsSnapshot(saved, index).card;
    fields.seam_preferences = S.seamPreferences(card);
    fields.translations = card.translations ?? {};
    fields.local_translations = card.global_overrides?.translations ?? {};
    return signature(fields);
  };
  return local(segment) !== local(restored);
}

// Verified recording metadata is immutable for a take. Share pending lookups
// across redraws, but never cache failures or an assumed/nearest render.
const recordedSettings = new Map();
// Completion is presentation state, never part of the take or saved workflow.
const restoredCards = new WeakMap();
const cardEditStamp = segment => signature({
  card: Object.fromEntries(S.TAKE_SETTING_FIELDS.map(key => [key, segment[key]])),
  trim: segment.take?.trim, crop: segment.take?.crop,
});
const recordingKey = (take, cardId) => JSON.stringify([take.filename, take.stamp, take.submitted_stamp, cardId]);
function cachedSettings(take, cardId) {
  return S.parseTakeSettings(take.settings) ?? recordedSettings.get(recordingKey(take, cardId))?.settings ?? null;
}
async function loadSettings(take, cardId) {
  const stored = cachedSettings(take, cardId);
  if (stored) return stored;
  const key = recordingKey(take, cardId);
  let entry = recordedSettings.get(key);
  if (!entry) {
    entry = {};
    entry.pending = renderMeta(take.filename, { takeSettings: true }).then(meta => {
      entry.settings = recordedTakeSettings(meta, take, cardId);
      delete entry.pending;
      return entry.settings;
    }).catch(error => {
      if (recordedSettings.get(key) === entry) recordedSettings.delete(key);
      throw error;
    });
    recordedSettings.set(key, entry);
    if (recordedSettings.size > 64) recordedSettings.delete(recordedSettings.keys().next().value);
  }
  return entry.pending ?? entry.settings;
}

export function restoreTakeSettingsButton({ timeline, segment, index, pass, edited, isCurrent, changed }) {
  const take = S.takeOn(segment);
  if (!take || S.isClip(segment) || index !== pass.start) {
    restoredCards.delete(segment);
    return el("button", { type: "button", class: "mmc-pill mmc-tl-restore-settings", disabled: true,
      text: t("Restore adopted settings") });
  }
  const valid = () => isCurrent() && timeline.segments[index] === segment && S.takeOn(segment) === take
    && !S.isHeld(segment) && S.passOf(timeline, index)?.start === index;
  const available = () => {
    if (!valid()) return false;
    const settings = cachedSettings(take, segment.card_id);
    if (settings) {
      try { return takeSettingsChanged(timeline, segment, settings); }
      catch { return true; } // Keep the exact refusal reachable; never silently restore a guessed source.
    }
    if (Object.hasOwn(take, "trim") || Object.hasOwn(take, "crop")) return true;
    // A clean recorded submission needs no disk scan merely to draw a disabled button.
    return !take.stamp || (edited ?? S.editedSince(timeline).has(index));
  };
  let busy = false;
  const completed = () => {
    const restored = restoredCards.get(segment);
    if (!restored) return false;
    if (restored.take === S.takeOn(segment) && restored.stamp === cardEditStamp(segment)) {
      const settings = cachedSettings(take, segment.card_id);
      // Source positions may change without editing this card's raw fields.
      // A completion badge must still match the recorded source identities.
      try { if (settings && !takeSettingsChanged(timeline, segment, settings)) return true; }
      catch { /* An unavailable source invalidates completion as well. */ }
    }
    restoredCards.delete(segment);
    return false;
  };
  const button = clearButton({
    compact: true, written: available(), labelText: "Restore adopted settings",
    confirmText: "Really restore?",
    what: () => t("Restore this card's recorded prompts, duration, local references and seam settings. The current seed, shared project settings and other cards stay unchanged.")
      + " " + t("The adopted video also returns to its full duration and frame, without rotation or mirroring."),
    getOwner: () => valid() ? take : null,
    getValue: () => timeline,
    run: async () => {
      if (busy || !valid() || !button.isConnected) return;
      const before = JSON.stringify(timeline);
      busy = true;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.classList.add("restoring");
      const label = button.children[button.children.length - 1];
      label.textContent = t("Restoring…");
      const glyph = button.querySelector(".mmc-clear-icon");
      glyph?.replaceChildren(el("span", { class: "mmc-restore-orbit", "aria-hidden": "true" }));
      try {
        const settings = await loadSettings(take, segment.card_id);
        // The user may edit, lock, replace, reorder or close the card while its
        // recorded metadata loads. Never apply that stale asynchronous result.
        if (!button.isConnected || !valid() || JSON.stringify(timeline) !== before) return;
        const needsRestore = takeSettingsChanged(timeline, segment, settings);
        if (needsRestore && !restoreTakeSettings(timeline, segment, take, settings)) return;
        restoredCards.set(segment, { take: S.takeOn(segment), stamp: cardEditStamp(segment) });
        if (needsRestore) changed();
      } catch (error) {
        if (button.isConnected && valid()) openNotePopover(button, String(error.message ?? error));
      } finally {
        busy = false;
        button.removeAttribute("aria-busy");
        button.classList.remove("restoring");
        const restored = completed();
        label.textContent = t(restored ? "Settings restored" : "Restore adopted settings");
        button.classList.toggle("restored", restored);
        glyph?.replaceChildren(icon("rewind", 13));
        button.disabled = !available();
        if (button.disabled && valid()) button.title = t("This card already matches its recorded settings. The seed and shared project settings are managed separately.");
      }
    },
  });
  button.classList.add("mmc-tl-restore-settings");
  button.querySelector(".mmc-clear-icon")?.replaceChildren(icon("rewind", 13));
  const label = button.children[button.children.length - 1];
  label?.setAttribute("aria-live", "polite");
  const refreshLocale = button.mmcLocaleView.refreshLocale;
  button.mmcLocaleView.refreshLocale = () => {
    refreshLocale();
    if (busy) label.textContent = t("Restoring…");
    else if (completed()) label.textContent = t("Settings restored");
    if (S.isHeld(segment)) button.title = t("This card is locked and cannot be edited.");
    else if (button.disabled && !busy) button.title = t("This card already matches its recorded settings. The seed and shared project settings are managed separately.");
  };
  if (completed()) {
    button.classList.add("restored");
    label.textContent = t("Settings restored");
  }
  if (S.isHeld(segment)) button.title = t("This card is locked and cannot be edited.");
  else if (button.disabled) button.title = t("This card already matches its recorded settings. The seed and shared project settings are managed separately.");
  return button;
}
