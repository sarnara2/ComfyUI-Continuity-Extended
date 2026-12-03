import { api } from "../../../scripts/api.js";
import * as S from "./state.js";
import { captureTranslationData, restoreTranslationData } from "./translation-state.js";
import { el, icon, mountOverlay } from "./dom.js";
import { revealContent } from "./content-motion.js";
import { t } from "./i18n.js";
import { projectRequest, importProjectFiles, projectContactSheet } from "./project-editor.js";
import { loadProjectGallery } from "./project-gallery.js";
import { cardPreviewSource, createCardPreview } from "./card-preview.js";
import { animateCardSequence } from "./card-sequence-motion.js";
import { viewUrl } from "./api.js";
import { renderDiagnostic } from "./server-messages.js";
import { parseTechniques, unwrapTechniques } from "./technique-syntax.js";
import { readViewPrefs, patchViewPrefs } from "./viewprefs.js";

const SOURCE_VIEW = "card-import:projects";

function entries(host) {
  return [...(host.assets ?? []).flatMap(asset => [asset, ...(asset.panels ?? [])]), ...(host.screens ?? [])];
}

function reserve(handle, used, sourceHandles) {
  if (!used.has(handle)) { used.add(handle); return handle; }
  const file = /^([A-Za-z]+)-\d+$/.exec(handle);
  for (let n = 1; ; n++) {
    const next = file ? `${file[1]}-${n}` : `${handle.slice(0, 31 - String(n).length)}_${n}`;
    if (!used.has(next) && !sourceHandles.has(next)) {
      used.add(next);
      sourceHandles.add(next);
      return next;
    }
  }
}

function referenceSlots(bundle) {
  const slots = [];
  function visit(value) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (typeof child === "string") {
        if (["filename", "path"].includes(key) && !child.startsWith("refmod:") && (
            child.startsWith("project-ref:") || child.startsWith("project-video/")
            || /\.(?:png|jpe?g|webp|gif|avif|bmp|tiff?|mp4|webm|mov|mkv|avi|wav|mp3|flac|ogg|m4a|opus)(?: \[[^\]]+\])?$/i.test(child))) {
          slots.push({ owner: value, key, path: child });
        }
      } else visit(child);
    }
  }
  visit(bundle);
  return slots;
}

function writtenHandles(value, handles = new Set()) {
  if (typeof value === "string") {
    for (const tag of value.matchAll(/(?:(?<![\w@])|(?<=\(S))@([A-Za-z][A-Za-z0-9_]*(?:-\d+)?)(?![\w-])/g)) {
      handles.add(tag[1]);
    }
    if (value.includes("<mmc-technique")) {
      for (const { recipe } of parseTechniques(value)) {
        if (recipe?.kind === "expression" && typeof recipe.actor === "string") handles.add(recipe.actor);
        if (recipe?.kind === "camera") {
          writtenHandles([recipe.values, recipe.opening, recipe.previewText, recipe.generatedText], handles);
        }
        writtenHandles(S.screenTextPromptFields(recipe).map(key => recipe[key]), handles);
      }
    }
  } else if (value && typeof value === "object") {
    for (const child of Object.values(value)) writtenHandles(child, handles);
  }
  return handles;
}

function rewriteImportedBindings(host, names, known, bound, detachedAlias) {
  const mentioned = writtenHandles(host);
  for (const subject of host.subjects ?? []) {
    for (const handle of castClaims(subject)) mentioned.add(handle);
  }
  for (const handle of mentioned) {
    if (!known.has(handle) && bound.has(handle)) names.set(handle, null);
  }
  // Dropping a typed binding must not erase the authored tag. Only a name
  // already bound to unrelated destination media needs an unbound alias.
  const citations = new Map(names);
  for (const [handle, next] of names) {
    if (next !== null) continue;
    if (bound.has(handle)) citations.set(handle, detachedAlias(handle));
    else citations.delete(handle);
  }
  S.rewriteReferenceBindings(host, names, { newOwner: true, citations });
}

const castClaims = subject => [...S.subjectFiles(subject), ...S.replacesOf(subject)];

// The only card can hold the project's cast files. Classify them with the
// cast's opt-in, moving the files without inventing new tag spellings.
function collectSingleCardCast(source) {
  if (source.segments.length !== 1 || !source.subjects.length) return;
  const [card] = source.segments;
  const claims = new Set(source.subjects.flatMap(castClaims));
  const local = (card.assets ?? []).filter(file => file.role === "reference"
    && entries({ assets: [file] }).some(item => claims.has(item.handle)));
  if (!local.length) return;
  const taken = new Set(entries(source).map(row => row.handle));
  const authored = JSON.parse(S.serializeTimeline(source, { runtime: false }));
  const protectedNames = new Set([...entries(card).map(row => row.handle),
    ...writtenHandles([authored, captureTranslationData(source)])]);
  const renamed = new Map();
  for (const row of entries({ assets: local })) {
    const from = row.handle;
    row.handle = reserve(from, taken, protectedNames);
    if (from !== row.handle) renamed.set(from, row.handle);
  }
  S.rewriteReferenceBindings({ segments: [card], subjects: source.subjects }, renamed);
  card.assets = card.assets.filter(file => !local.includes(file));
  source.assets.push(...local);
}

function registeredHandles(timeline) {
  const handles = new Set(timeline.subjects?.map(subject => subject.handle));
  for (const host of [timeline, ...timeline.segments]) {
    for (const item of entries(host)) handles.add(item.handle);
  }
  return handles;
}

function importPosition(target) {
  const passes = S.passes(target);
  const closure = passes.at(-1)?.segments[0]?.seam_pin;
  if (closure?.mode !== "loop") return target.segments.length;
  // Insert between complete passes without splitting any pinned neighbors.
  // A first-card loop must also keep its original first pass.
  const first = closure.loop_target === "previous" ? 0 : 1;
  for (let i = passes.length - 2; i >= first; i--) {
    const leftPin = passes[i - 1]?.segments[0]?.seam_pin?.mode;
    const right = passes[i].segments[0];
    const rightPin = right?.seam_pin?.mode;
    if (["bridge", "prepend"].includes(leftPin) || ["bridge", "loop"].includes(rightPin)) continue;
    // A supplied clip always joins its immediate predecessor on reload.
    if (S.isClip(right) && (right.continue || right.continue_audio)) continue;
    return passes[i].start;
  }
  throw Error(t("There is no insertion point that preserves this loop's pinned cards."));
}

function shiftExistingSources(piece, at, count) {
  if (at === piece.segments.length) return;
  const after = piece.segments[at];
  if (at > 0 && (after.continue || after.continue_audio) && !Number.isInteger(after.continue_from)) {
    after.continue_from = at;
  }
  S.remapContinueFrom(piece, n => n > at ? n + count : n);
}

export function prepareCardImport(target, sourceTimeline, indexes, { references, cast, translations }) {
  if (!Array.isArray(sourceTimeline?.segments) || !sourceTimeline.segments.length) throw Error(t("Source project has no timeline cards."));
  const insertion = importPosition(target);
  const source = S.parseTimeline(JSON.stringify(sourceTimeline), { collapseCast: false });
  restoreTranslationData(source, translations);
  collectSingleCardCast(source);
  const saved = JSON.parse(S.serializeTimeline(source, { runtime: false }));
  const selected = [...new Set(indexes)].sort((a, b) => a - b);
  if (!selected.length || selected.some(i => !Number.isInteger(i) || !saved.segments[i])) throw Error(t("Choose at least one card."));
  restoreTranslationData(saved, captureTranslationData(source));
  const subjects = saved.subjects ?? [], assets = saved.assets ?? [];
  const claims = new Set(subjects.flatMap(castClaims));
  // A selected card's own guide is part of that card even when the caller
  // opts out of bringing the rest of the project's reference catalog.
  const guides = new Set();
  for (const index of selected) {
    const guide = saved.segments[index].aligned_guide?.asset;
    if (!guide?.handle) continue;
    const row = assets.find(file => file.handle === guide.handle && !S.castOnly(file)
      && S.guideSourceKey(file) === S.guideSourceKey(guide));
    if (row) guides.add(row);
  }
  const keepFile = file => guides.has(file) || (references && !S.castOnly(file)) || (cast &&
    (S.castOnly(file) || entries({ assets: [file] }).some(item => claims.has(item.handle))));
  const bundle = { subjects: cast ? subjects : [], assets: assets.filter(keepFile), segments: [] };
  const declared = new Set([...entries({ assets }), ...subjects].map(row => row.handle));
  const cards = selected.map(index => saved.segments[index]);
  // Protect both projects' existing tag spellings from newly allocated names.
  const bound = registeredHandles(target);
  const targetSaved = JSON.parse(S.serializeTimeline(target, { runtime: false }));
  const used = new Set([...bound, ...writtenHandles([targetSaved, captureTranslationData(target)])]);
  const sourceHandles = new Set([...declared, ...cards.flatMap(card => entries(card).map(row => row.handle)),
    ...writtenHandles({ ...bundle, segments: cards })]);
  const aliases = new Map(), names = new Map();
  const detachedAlias = handle => {
    if (!aliases.has(handle)) aliases.set(handle, reserve(handle, used, sourceHandles));
    return aliases.get(handle);
  };
  const allocate = (table, row, include, occupied) => {
    const old = row.handle;
    const next = include ? reserve(old, occupied, sourceHandles) : null;
    if (next !== old) table.set(old, next);
    else table.delete(old);
    if (include) row.handle = next;
  };
  for (const file of assets) {
    const include = bundle.assets.includes(file);
    for (const row of entries({ assets: [file] })) allocate(names, row, include, used);
  }
  for (const subject of subjects) allocate(names, subject, cast, used);
  rewriteImportedBindings(bundle, names, declared, bound, detachedAlias);

  const numbers = new Map(selected.map((index, i) => [index + 1, insertion + i + 1]));
  const budget = { ...target, segments: [...target.segments] };
  for (const index of selected) {
    const card = saved.segments[index];
    const blocked = S.addSegmentRefusal(budget, S.segmentSeconds(card));
    if (blocked) throw Error(blocked);
    const label = S.cardName(source.segments[index]);
    if (label) card.extended_card_name = label;
    const local = new Map(names), occupied = new Set(used);
    const declaredHere = new Set([...declared, ...entries(card).map(row => row.handle)]);
    for (const row of entries(card)) allocate(local, row, true, occupied);
    rewriteImportedBindings({ segments: [card] }, local, declaredHere, bound, detachedAlias);
    // A re-authored card has its own take history. The source card's settings, including face, travel with it.
    for (const key of ["card_id", "take", "hold", "seam_pin", "inherited_seed"]) delete card[key];
    if (!numbers.has(index)) delete card.merge;
    const previous = numbers.get(card.continue_from ?? index);
    delete card.continue_from;
    if (previous && (card.continue || card.continue_audio)) card.continue_from = previous;
    else { delete card.continue; delete card.continue_audio; }
    if (Array.isArray(card.storyboard)) {
      card.storyboard = card.storyboard.map(n => numbers.get(n)).filter(Number.isInteger);
      if (!card.storyboard.length) card.storyboard = false;
    }
    bundle.segments.push(card);
    budget.segments.push(card);
  }
  S.ensureCardIds(bundle);
  const ids = new Map(selected.map((n, i) => [source.segments[n].card_id, bundle.segments[i].card_id]));
  for (const card of bundle.segments) {
    if (card.guide_seam) {
      const donor = ids.get(card.guide_seam.source);
      if (donor) card.guide_seam.source = donor;
      else delete card.guide_seam;
    }
    for (const [host, key] of [[card, "seam_clown_source"], [card.seam_preferences, "clown_source"]]) {
      if (!host?.[key] || host[key] === S.CLOWN_PREVIOUS) continue;
      if (ids.has(host[key])) host[key] = ids.get(host[key]); else delete host[key];
    }
  }
  // An empty destination receiving just one card keeps cast-only files on
  // that card. Letting the regular layout sync relocate them would retag it.
  if (!target.segments.length && bundle.segments.length === 1) {
    const local = bundle.assets.filter(S.castOnly);
    const [card] = bundle.segments;
    card.assets = [...(card.assets ?? []), ...local];
    bundle.assets = S.projectAssets(bundle.assets);
  }
  return bundle;
}

export async function copyImportedMedia(bundle, projectId, copy = importProjectFiles) {
  const slots = referenceSlots(bundle);
  const paths = [...new Set(slots.map(slot => slot.path))];
  if (!paths.length) return;
  const files = await copy(projectId, paths);
  if (files?.length !== paths.length || files.some(file => !file?.path?.startsWith(`project-ref:${projectId}/`))) {
    throw Error(t("Could not copy the selected references."));
  }
  const replacements = new Map(paths.map((path, i) => [path, files[i].path]));
  for (const slot of slots) slot.owner[slot.key] = replacements.get(slot.path);
}

export function appendImportedCards(target, bundle) {
  const saved = JSON.parse(S.serializeTimeline(target, { runtime: false }));
  const start = importPosition(target);
  const count = bundle.segments.length;
  shiftExistingSources(saved, start, count);
  saved.segments.splice(start, 0, ...bundle.segments);
  saved.assets = [...saved.assets ?? [], ...bundle.assets];
  saved.subjects = [...saved.subjects ?? [], ...bundle.subjects];
  const parsed = S.parseTimeline(JSON.stringify(saved), { collapseCast: false });
  // Existing cards can have open editors and media players bound to their object identities.
  const imported = { segments: parsed.segments.slice(start, start + count) };
  if (imported.segments.length !== count || imported.segments.some((card, i) => card.card_id !== bundle.segments[i].card_id)) {
    throw Error(t("The timeline changed. Try this action again."));
  }
  restoreTranslationData(imported, captureTranslationData(bundle));
  imported.segments.forEach((card, i) => {
    if (bundle.segments[i].extended_card_name) card.extended_card_name = bundle.segments[i].extended_card_name;
  });
  shiftExistingSources(target, start, count);
  target.assets.push(...bundle.assets);
  target.subjects.push(...bundle.subjects);
  target.segments.splice(start, 0, ...imported.segments);
}

function cardMedia(source, projectId, owner, title) {
  const locator = source?.filename;
  const scopedProject = typeof locator === "string" && locator.match(/^(?:project-ref:|project-video\/)([^/]+)\//)?.[1];
  if (!source || scopedProject && scopedProject !== projectId) {
    return { root: el("div", { class: "mmc-card-import-media mmc-card-import-empty" }, [
      icon("video", 21), el("span", { text: t("No ready video for this card.") }),
    ]) };
  }
  const abort = new AbortController();
  const urls = [];
  const privateReference = owner && owner !== "default" && locator.startsWith("project-ref:");
  const thumbnail = viewUrl(locator, { preview: true, crop: source.crop });
  const root = el("div", { class: "mmc-card-import-media" });
  const image = el("img", { class: "mmc-card-import-still", alt: "", loading: "lazy", decoding: "async", draggable: "false" });
  image.onerror = () => image.hidden = true;
  const placeholder = el("div", { class: "mmc-card-import-still-box" }, [icon("video", 21), image]);
  const requestObject = async (url) => {
    const response = await fetch(url, { headers: { "comfy-user": owner }, signal: abort.signal });
    if (!response.ok) throw new Error(t("Video unavailable"));
    const blob = await response.blob();
    if (abort.signal.aborted) return null;
    const object = URL.createObjectURL(blob);
    urls.push(object);
    return object;
  };
  let player = null, loading = false;
  let poster = privateReference ? null : thumbnail;
  const mount = async () => {
    if (player || loading || abort.signal.aborted || !root.isConnected) return;
    loading = true;
    try {
      // A media element can't attach the named ComfyUI user's header. Make
      // that authenticated request only when its own preview is opened.
      const mediaUrl = privateReference ? await requestObject(viewUrl(locator)) : null;
      if (!root.isConnected || abort.signal.aborted) return;
      player = createCardPreview(source, { label: title, poster, mediaUrl });
      root.replaceChildren(player.root);
      player.resumeHover();
    } catch (error) {
      if (!abort.signal.aborted) placeholder.title = error.message;
    } finally { loading = false; }
  };
  if (privateReference) {
    const play = el("button", { type: "button", class: "mmc-card-import-load", title: t("Play"),
      "aria-label": t("Play"), onclick: mount }, [icon("play", 15)]);
    placeholder.append(play);
    root.addEventListener("pointerenter", mount);
  } else image.src = thumbnail;
  root.append(placeholder);
  return {
    root,
    prepare() {
      if (privateReference) {
        void requestObject(thumbnail).then(url => {
          if (url && image.isConnected) { image.src = url; poster = url; }
        }).catch(() => {});
      } else void mount();
    },
    dispose() {
      abort.abort();
      player?.destroy();
      for (const url of urls) URL.revokeObjectURL(url);
    },
  };
}

export function openProjectCardImport(view) {
  const target = view.timeline, targetId = view.projectId, owner = api.user;
  const list = el("div", { class: "mmc-card-import-scroll" });
  const gallery = el("div", { class: "mmc-project-grid mmc-card-import-projects" });
  const note = el("div", { class: "mmc-project-note", role: "status" });
  const heading = el("strong", { class: "mmc-card-import-crumb", text: t("Choose a source project") });
  const viewChoices = [["small", "Small thumbnails"], ["large", "Large thumbnails"], ["details", "Details"]];
  const viewButtons = viewChoices.map(([mode, label]) => el("button", {
    type: "button", class: "mmc-picker-view-opt", text: t(label), "data-card-import-view": mode,
    onclick: () => {
      setSourceView(mode);
      patchViewPrefs(SOURCE_VIEW, { view: mode });
    },
  }));
  function setSourceView(mode) {
    gallery.dataset.view = mode;
    viewButtons.forEach((button, index) => button.setAttribute("aria-pressed", String(viewChoices[index][0] === mode)));
  }
  setSourceView(readViewPrefs(SOURCE_VIEW).view ?? "small");
  const viewSlot = el("div", { class: "mmc-project-view-slot" }, [
    el("div", { class: "mmc-picker-view-modes mmc-project-gallery-views", role: "group",
      "aria-label": t("Project display mode") }, viewButtons),
  ]);
  const option = (input, title, scope) => el("label", { class: "mmc-project-row" }, [
    input, el("span", {}, [el("strong", { text: title }), el("small", { text: scope })]),
  ]);
  const references = el("input", { type: "checkbox" });
  const cast = el("input", { type: "checkbox" });
  const apply = el("button", { type: "button", class: "mmc-pill mmc-project-primary", text: t("Import cards"), disabled: true });
  const back = el("button", { type: "button", class: "mmc-pill", text: t("Change source project"), hidden: true });
  const closeButton = el("button", { type: "button", class: "mmc-pill", text: t("Close") });
  const options = el("div", { class: "mmc-card-import-options", role: "group", "aria-label": t("Include with cards"), hidden: true }, [
    option(references, t("Project references"), t("Reference files and descriptions")),
    option(cast, t("Cast"), t("Cast reference files and prompts")),
  ]);
  const help = el("details", { class: "mmc-card-import-hint", hidden: true }, [
    el("summary", { text: t("Import details") }),
    el("p", { text: t("Selected cards keep their source order. Accepted takes and pinned clip connections stay in the source.") }),
    el("p", { text: t("Tags keep their @ format. You can reconnect omitted references on the imported card.") }),
  ]);
  const content = el("div", { class: "mmc-modal mmc-project-dialog mmc-card-import", role: "dialog",
    "aria-modal": "true", "aria-label": t("Import cards from another project"),
    onkeydown: event => {
      if (event.key !== "Tab") return;
      const controls = [...content.querySelectorAll("button:not(:disabled), input:not(:disabled), summary, [tabindex='0']")]
        .filter(control => control.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey ? event.target === first : event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    },
  }, [
    el("header", { class: "mmc-modal-head" }, [el("strong", { text: t("Import cards from another project") }), closeButton]),
    el("div", { class: "mmc-project-dialog-content" }, [
      el("div", { class: "mmc-card-import-nav" }, [back, heading, viewSlot]), list, note,
      el("footer", { class: "mmc-card-import-footer" }, [options, apply]),
    ]),
  ]);
  const selected = new Set();
  const media = new Map();
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(rows => {
    for (const row of rows) {
      if (row.isIntersecting && active()) {
        observer.unobserve(row.target);
        media.get(row.target)?.prepare?.();
      }
    }
  }, { root: list, rootMargin: "48px" }) : null;
  let loading = 0, busy = false, snapshot = null, sourceButton = null;
  const overlay = el("div", { class: "mmc-overlay mmc-card-import-overlay" }, [content]);
  const unmount = mountOverlay(overlay, () => { if (!busy) close(); });
  const openTarget = document.activeElement;
  const active = () => content.isConnected && view.overlay.isConnected && view.timeline === target
    && view.projectId === targetId && api.user === owner;
  const scope = new MutationObserver(() => { if (!active()) close(); });
  scope.observe(document.body, { childList: true, subtree: true });

  function clearCards() {
    observer?.disconnect();
    for (const card of media.values()) card.dispose?.();
    media.clear();
    snapshot = null;
    selected.clear();
    references.checked = cast.checked = false;
    apply.textContent = t("Import cards");
    apply.disabled = true;
    options.hidden = help.hidden = true;
  }

  function close() {
    scope.disconnect();
    clearCards();
    unmount();
    if (view.overlay.isConnected && openTarget?.isConnected) openTarget.focus({ preventScroll: true });
  }

  closeButton.onclick = () => { if (!busy) close(); };
  back.onclick = () => {
    ++loading;
    clearCards();
    back.hidden = true;
    viewSlot.hidden = false;
    heading.textContent = t("Choose a source project");
    note.textContent = "";
    delete note.dataset.loading;
    list.replaceChildren(gallery);
    sourceButton?.focus();
    revealContent(list);
  };
  list.append(gallery);
  closeButton.focus();

  async function chooseProject(item, button) {
    const ticket = ++loading;
    clearCards();
    sourceButton = button;
    heading.textContent = item.title || t("Untitled");
    back.hidden = false;
    viewSlot.hidden = true;
    back.focus();
    list.replaceChildren();
    note.textContent = t("Loading…");
    note.dataset.loading = "";
    try {
      const { project } = await projectRequest(`/${encodeURIComponent(item.id)}`);
      if (!active() || ticket !== loading) return;
      if (project?.id !== item.id) throw new Error(t("Project request failed"));
      snapshot = project.snapshot;
      if (!snapshot?.timeline?.segments?.length) throw Error(t("Source project has no timeline cards."));
      const source = S.parseTimeline(JSON.stringify(snapshot.timeline), { collapseCast: false });
      if (source.segments.length !== snapshot.timeline.segments.length) throw Error(t("Project request failed"));
      const cards = el("div", { class: "mmc-card-import-cards", role: "group", "aria-label": t("Import cards") });
      for (const pass of S.passes(source)) pass.segments.forEach((card, offset) => {
        const index = pass.start + offset;
        const name = S.cardName(card) || (S.isClip(card) ? t("Clip") : t("Segment"));
        const title = `#${index + 1}  ${name}`;
        const description = S.isClip(card) ? card.filename : unwrapTechniques(card.prompt);
        const check = el("input", { type: "checkbox", "aria-label": title });
        const preview = cardMedia(cardPreviewSource({ timeline: source, segment: card, index, pass }), item.id, owner, title);
        check.onchange = () => {
          if (check.checked) selected.add(index); else selected.delete(index);
          apply.disabled = !selected.size || busy;
          apply.textContent = selected.size ? t("Import {count} cards", { count: selected.size }) : t("Import cards");
        };
        const caption = el("label", { class: "mmc-card-import-caption" }, [
          check, el("span", {}, [el("strong", { text: title, title }),
            description ? el("small", { text: description.slice(0, 160), title: description.slice(0, 160) }) : null]),
        ]);
        cards.append(el("article", { class: "mmc-project-tile mmc-card-import-tile" }, [preview.root, caption]));
        media.set(preview.root, preview);
      });
      help.open = window.matchMedia("(min-width: 680px) and (min-height: 600px)").matches;
      list.replaceChildren(help, cards);
      list.scrollTop = 0;
      options.hidden = help.hidden = false;
      note.textContent = "";
      revealContent(list);
      for (const [root, preview] of media) {
        if (observer) observer.observe(root);
        else preview.prepare?.();
      }
    } catch (error) {
      if (active() && ticket === loading) renderDiagnostic(note, error, { action: "Project request failed" });
    } finally {
      if (active() && ticket === loading) delete note.dataset.loading;
    }
  }

  apply.onclick = async () => {
    if (!active() || busy || !selected.size || !snapshot) return;
    busy = true; content.inert = true;
    try {
      const before = S.serializeTimeline(target, { runtime: false });
      const beforeTranslations = JSON.stringify(captureTranslationData(target));
      const bundle = prepareCardImport(target, snapshot.timeline, selected, {
        references: references.checked, cast: cast.checked, translations: snapshot.translations,
      });
      await copyImportedMedia(bundle, targetId);
      if (!active()) return;
      if (S.serializeTimeline(target, { runtime: false }) !== before
          || JSON.stringify(captureTranslationData(target)) !== beforeTranslations) {
        throw Error(t("The timeline changed. Try this action again."));
      }
      animateCardSequence(view, () => {
        appendImportedCards(target, bundle);
        view.commit();
      }, { inserting: true });
      close();
    } catch (error) {
      if (active()) renderDiagnostic(note, error, { action: "Project request failed" });
    } finally { busy = false; content.inert = false; }
  };

  void projectRequest().then(({ projects }) => {
    if (!active()) return;
    const preferences = loadProjectGallery();
    const other = (projects ?? []).filter(row => row.id !== targetId && !row.missing);
    if (!other.length) heading.textContent = t("No other saved projects");
    for (const item of other) {
      const title = item.title || t("Untitled");
      const button = el("button", { type: "button", class: "mmc-project-card", "aria-label": title, title,
        onclick: event => void chooseProject(item, event.currentTarget) }, [
        projectContactSheet(item, preferences.withoutThumbnails.has(item.id)),
        el("span", { class: "mmc-project-card-caption" }, [
          el("strong", { text: title }),
          item.folder ? el("small", { class: "mmc-card-import-project-path", text: item.folder, title: item.folder }) : null,
        ]),
      ]);
      gallery.append(el("article", { class: "mmc-project-tile" }, [button]));
    }
  }).catch(error => { if (active()) renderDiagnostic(note, error, { action: "Could not load projects" }); });
}
