import { el, icon, svg, mountOverlay } from "./dom.js";
import { PromptBox } from "./prompt.js";
import { openBfsSwapPreset } from "./bfs-swap-preset.js";
import { swapText } from "./bfs-swap-preset-text.js";
import { missingProjectReference } from "./project-reference-status.js";
import { createDisclosure } from "./disclosure.js";
import { t, watchUiLocale } from "./i18n.js";
import { localizeDiagnostic } from "./server-messages.js";
import * as S from "./state.js";
import { compiledTagNodes, referenceTagNodes } from "./compiled-tags.js";
import { attachPromptChipLayout } from "./technique-chip-layout.js";
import { openCompiledTagPreview } from "./compiled-tag-preview.js";
import { openPreparedReferences, preparedReferenceKey } from "./prepared-references.js";
import { parseMediaPath } from "./output-path.js";
import { clearButton } from "./clear.js";
import { refineButton, refineActivity } from "./refine.js";
import { TranslationPanel, translateButton, createTranslationActivity } from "./translate.js";
import { compiledTranslationSession } from "./compiled-translation.js";
import { terminalPeriod } from "./prompt-text.js";
import { mayInsertPersonalPrompt, personalPromptButton } from "./personal-prompt-insert.js";
import { openTaskHelp, openTaskPresets } from "./summary-tasks.js";
import { openDialogueComposer, openNonverbalComposer } from "./dialogue-composer.js";
import { composerButton, openPromptComposer } from "./technique-controls.js";
import { parseDialogue, automaticSpeechRanges } from "./dialogue.js";
import { normalizeSpeechRangeRecord, readSpeechRanges, writeSpeechRanges, sliceSpeechRanges,
  rebaseSpeechRanges, transformSpeechRangeRecord } from "./speech-ranges.js";
import { parseTechniques, unwrapTechniques } from "./technique-syntax.js";
import { splitExplicitPrompt } from "./prompt-source.js";
import { finalPromptCatalog, finalPromptText } from "./prompt-overrides.js";
export { splitExplicitPrompt } from "./prompt-source.js";

const FIELDS = new Set(["subject_definitions", "summary", "retention_analysis",
  "detailed_description", "integrated_multimodal_description", "overall_soundscape", "non_diegetic_music"]);
const COMPILED_HEADING = /^[ \t]*([a-z_]+)[ \t]*:/;
const LOCK_HELP = "These rules were written in Cast. Edit their contents in the Cast tab.";

/** Bind reading-layer handles to the same current catalog as the prompt box.
 *  These labels never attach files or rewrite the translated sentence. */
export function translationTags({ assets = [], cast = [], screens = [] } = {}) {
  const rows = new Map();
  const files = (asset) => {
    if (asset.handle) rows.set(asset.handle, { label: `@${asset.handle}`, handles: [asset.handle], assets: [asset] });
    for (const panel of asset.panels ?? []) files(panel);
  };
  for (const asset of assets) files(asset);
  for (const subject of cast) if (subject.handle) rows.set(subject.handle, {
    label: `@${subject.handle}`, handles: [subject.handle],
    assets: S.subjectFiles(subject).flatMap(handle => rows.get(handle)?.assets ?? []),
  });
  for (const screen of screens) if (screen.handle) rows.set(screen.handle, {
    label: `@${screen.handle}`, handles: [screen.handle], assets: [screen],
  });
  return [...rows.values()];
}

export function refineSources(state) {
  const parsed = splitExplicitPrompt(state.prompt);
  const sources = { prompt: parsed.body };
  for (const name of ["summary", "retention_analysis"]) {
    const legacy = parsed.sections[name] ?? "";
    if (name === "retention_analysis" && Array.isArray(state.retention_blocks)) {
      const texts = state.retention_blocks.filter((block) => block.type === "text").map((block) => block.text ?? "");
      if (legacy && !texts.some((text) => text.trim() === legacy.trim())) texts.unshift(legacy);
      sources[name] = texts.join("\n\n") || legacy;
      continue;
    }
    const written = String(state.prompt_sections?.[name] ?? "");
    sources[name] = written === legacy ? written : [written, legacy].filter(Boolean).join("\n\n");
  }
  return sources;
}

export class SegmentPromptSections {
  constructor(editor) {
    this.editor = editor;
    editor.prompt.hooks.onDialogueEdit = (detail) => openDialogueComposer(editor.prompt.root, editor, detail);
    editor.prompt.hooks.onNonverbalEdit = (detail) => openNonverbalComposer(detail.box.root, editor, detail);
    this.rows = new Map();
    this.textBoxes = new Map();
    this.retentionSelections = new WeakMap();
    this.blockOrder = [];
    this.retentionHost = el("div", { class: "mmc-retention-blocks" });
    this.summary = this.makeBox(() => this.field("summary"), (text) => {
      this.migrate(); this.editor.state.prompt_sections.summary = text; this.changed();
    }, "summary");
    this.summary.root.setAttribute("data-placeholder", t("Briefly describe what this segment makes."));
    this.summarySection = this.section("summary", this.summary.root);
    this.retentionSection = this.section("retention_analysis", this.retentionHost);
    this.descriptionSection = this.section("detailed_description", editor.prompt.root);
    this.root = el("div", { class: "mmc-prompt-sections" }, [
      this.summarySection.root, this.retentionSection.root, this.descriptionSection.root,
    ]);
    editor.refinePanel.readSource = (field) => this.readField(field);
    editor.refinePanel.setFieldHosts(Object.fromEntries([
      ["summary", this.summarySection], ["retention_analysis", this.retentionSection],
      ["prompt", this.descriptionSection],
    ].map(([field, section]) => {
      const host = el("div", { class: "mmc-field-refined", "data-refined-field": field });
      section.body.append(host);
      const translated = el("div", { class: "mmc-field-translation", "data-translated-field": field });
      section.body.append(translated);
      editor.mountTranslationField(field, translated, () => this.readField(field));
      return [field, host];
    })));
    this.refresh();
  }

  section(title, content) {
    const section = createDisclosure({ title, content, inlineActions: true, initialOpen: true,
      summary: true, actionsBeforeHint: true });
    section.root.classList.add("mmc-prompt-section");
    const field = title === "detailed_description" ? "prompt" : title;
    const clear = clearButton({ written: true, what: () => t("Clear only this segment field and its refined draft. Shared Cast rules stay unchanged."),
      getOwner: () => this.editor.state,
      getValue: () => [this.editor.refineEpoch, this.readField(field), this.editor.state.refined],
      run: () => this.clearField(field),
    });
    clear.className = "mmc-pill mmc-section-clear";
    clear.dataset.mmcClearSection = field;
    // clearButton owns its label; only remove the rail's icon and styling.
    clear.replaceChildren(...Array.from(clear.childNodes).filter((node) => node.nodeType !== 1 || !node.classList.contains("mmc-tool-icon")));
    const actions = [clear];
    if (field === "prompt" && S.pieceFamily(this.editor.piece) === "h3") {
      const compose = el("button", { class: "mmc-pill", type: "button", text: t("Dialogue & sounds"),
        "data-dialogue-open": "", onpointerdown: (event) => event.preventDefault(),
        onclick: (event) => { event.stopPropagation(); openDialogueComposer(event.currentTarget, this.editor); } });
      const sounds = el("button", { class: "mmc-pill", type: "button", text: t("Nonverbal sounds"),
        "data-nonverbal-open": "", onpointerdown: event => event.preventDefault(),
        onclick: event => { event.stopPropagation(); openNonverbalComposer(event.currentTarget, this.editor); } });
      const expression = composerButton("Expression", anchor => openPromptComposer(this.editor, "expression", anchor), "face");
      expression.disabled = this.editor.canEdit?.() === false || Boolean(this.editor.prompt.hooks.readOnly);
      this.swapButton = el("button", { class: "mmc-pill", type: "button", "data-bfs-swap-open": "",
        "aria-haspopup": "dialog", onpointerdown: event => event.preventDefault(),
        onclick: event => { event.stopPropagation(); this.openSwapPreset(event.currentTarget); } });
      actions.unshift(compose, this.swapButton, expression, sounds);
    }
    if (field === "prompt") actions.unshift(
      composerButton("Screen text", () => openPromptComposer(this.editor, "screen-text"), "edit"));
    if (this.editor.refineTarget) {
      actions.push(this.refineControl(field, title));
      const translate = translateButton({ owner: () => this.editor.piece ?? this.editor.state,
        targets: () => [this.editor.translationTarget(field)], className: "mmc-pill mmc-section-translate" });
      translate.dataset.mmcTranslateSection = field;
      actions.push(translate);
    }
    if (field === "summary") {
      section.root.classList.add("mmc-summary-section");
      const help = el("button", { class: "mmc-cast-help mmc-summary-task-help", type: "button", text: "?",
        "aria-label": t("Summary task type help"), title: t("Summary task type help"),
        onclick: (event) => { event.stopPropagation(); openTaskHelp(event.currentTarget); } });
      section.toggle.after(help);
      actions.unshift(el("button", { class: "mmc-pill", type: "button", text: t("Task type"), "data-summary-task-open": "",
          onclick: (event) => {
            const owner = this.editor.state;
            openTaskPresets(event.currentTarget, () => this.field("summary"), (text) => {
              this.migrate(); owner.prompt_sections.summary = text;
              if (owner.refined?.sections) delete owner.refined.sections.summary;
              if (Array.isArray(owner.refined?.fields)) owner.refined.fields = owner.refined.fields.filter((field) => field !== "summary");
              if (owner.refined?.sources) delete owner.refined.sources.summary;
              if (owner.refined && !this.editor.refinePanel.ownedFields().length) delete owner.refined;
              this.summary.setValue(text); this.changed();
            }, () => this.editor.state === owner && this.editor.root.isConnected);
          },
        }));
    }
    if (field === "prompt") actions.push(this.editor.prompt.libraryButton);
    if (field === "summary") actions.push(this.summary.libraryButton);
    if (field === "retention_analysis") {
      const library = personalPromptButton(() => this.retentionPromptBox(), {
        capture: box => this.retentionInsertion(box), disabled: Boolean(this.editor.prompt.hooks.readOnly),
      });
      library.addEventListener("click", () => {
        if (!section.isOpen() && this.editor.canEdit?.() !== false) section.setOpen(true, { animate: true });
      }, { capture: true });
      actions.push(library);
    }
    section.setActions(...actions);
    return section;
  }

  canUseSwapPreset() {
    return S.activeAlignedGuide(this.editor.state) && !S.isHeld(this.editor.state)
      && !S.isClip(this.editor.state) && this.editor.canEdit?.() !== false && !this.editor.prompt.hooks.readOnly;
  }

  openSwapPreset(anchor, afterApply) {
    this.closeSwapPreset?.();
    const editor = this.editor, card = editor.state;
    const original = card.prompt, guide = card.aligned_guide?.asset?.filename;
    const currentGuideTag = () => S.getAlignedGuideTag(editor.castPiece, card);
    const guideTag = currentGuideTag();
    const current = () => editor.state === card && anchor.isConnected && editor.root.isConnected
      && this.canUseSwapPreset() && card.prompt === original && card.aligned_guide?.asset?.filename === guide
      && currentGuideTag() === guideTag;
    if (!current()) return;
    const readTargets = () => S.bfsSwapGalleryTargets(editor.castPiece, card, missingProjectReference);
    const targets = readTargets();
    const identity = target => JSON.stringify([target.kind, target.filename, target.crop ?? null]);
    const bindings = new Map(targets.filter(target => !target.unavailable).map(target => [target.tag, identity(target)]));
    this.closeSwapPreset = openBfsSwapPreset({
      anchor, rows: S.bfsSwapRows(card, targets.filter(target => !target.unavailable)), targets, guideTag, isCurrent: current,
      onApply: rows => {
        if (!current()) return false;
        const latest = new Map(readTargets().filter(target => !target.unavailable).map(target => [target.tag, identity(target)]));
        if (rows.some(({ tag }) => !bindings.has(tag) || bindings.get(tag) !== latest.get(tag))) {
          this.closeSwapPreset?.();
          editor.flash?.(t("This segment changed while the dialog was open. Reopen the dialog before applying."));
          return false;
        }
        this.migrate();
        if (S.applyBfsSwapPreset(card, rows) === null) return false;
        editor.prompt.setValue(card.prompt);
        this.changed();
        afterApply?.();
        return true;
      },
      onClose: () => { this.closeSwapPreset = null; },
    });
  }

  refineControl(field, title) {
    const control = refineButton({ className: "mmc-pill mmc-section-refine", variant: "pill",
      activity: refineActivity(this.editor.state, field), label: "Refine", contextLabel: title,
      title: () => t("Refine only {field}. Other fields stay unchanged.", { field: title }),
      family: () => S.pieceFamily(this.editor.piece),
      run: (options) => this.editor.refine(options, field) });
    control.dataset.mmcRefineSection = field;
    return control;
  }

  readField(field) {
    if (field === "prompt") return this.source().body;
    if (field === "retention_analysis") return (this.blocks ?? []).filter((block) => block.type === "text").map((block) => block.text).join("\n\n") || this.field(field);
    return this.field(field);
  }

  clearField(field) {
    this.migrate();
    const state = this.editor.state;
    if (field === "prompt") { state.prompt = ""; this.editor.prompt.setValue(""); }
    else if (field === "retention_analysis") {
      for (const block of this.blocks) if (block.type === "text") { block.text = ""; this.textBoxes.get(block)?.setValue(""); }
      state.prompt_sections.retention_analysis = "";
    } else { state.prompt_sections[field] = ""; this.summary.setValue(""); }
    if (state.refined) {
      if (field === "prompt") delete state.refined.body;
      else if (state.refined.sections) delete state.refined.sections[field];
      if (Array.isArray(state.refined.fields)) state.refined.fields = state.refined.fields.filter((key) => key !== field);
      if (state.refined.sources) delete state.refined.sources[field];
      if (!this.editor.refinePanel.ownedFields().length) delete state.refined;
    }
    this.editor.refinePanel.render(); this.changed();
  }

  source() { return splitExplicitPrompt(this.editor.state.prompt); }
  field(name) {
    const own = this.editor.state.prompt_sections;
    const legacy = this.source().sections[name] ?? "";
    if (name === "retention_analysis" && Array.isArray(this.editor.state.retention_blocks)) return legacy;
    const written = own && Object.hasOwn(own, name) ? String(own[name] ?? "") : "";
    return written === legacy ? written : [written, legacy].filter(Boolean).join("\n\n");
  }
  detailedState() {
    return { ...this.editor.state, prompt: this.source().body };
  }

  migrate() {
    const state = this.editor.state, parsed = this.source();
    state.prompt_sections ??= {};
    for (const name of ["summary", "retention_analysis"]) {
      state.prompt_sections[name] = this.field(name);
    }
    if (parsed.explicit) state.prompt = parsed.body;
    state.retention_blocks = this.blocks;
    this.savedBlocks = this.blocks;
  }

  inputBody(text) {
    this.migrate(); this.editor.state.prompt = text;
    this.changed();
  }

  makeBox(read, write, field = null) {
    const hooks = this.editor.prompt.hooks;
    const box = new PromptBox({ ...hooks, compiled: null, onOverflow: null,
      techniqueField: field,
      getState: () => ({ ...this.editor.state, prompt: read() }),
      onInput: write,
      onDialogueEdit: (detail) => openDialogueComposer(detail.box.root, this.editor, { ...detail, field }),
      onNonverbalEdit: (detail) => openNonverbalComposer(detail.box.root, this.editor, { ...detail, field }),
      // Unciting in one field must not put files used by another field to sleep.
      onUncited: (handles) => this.editor.dropCited(handles.filter((handle) =>
        !S.allTexts(this.editor.castPiece).some((text) => S.handleWritten([text], handle)))),
    });
    box.root.classList.add("mmc-section-input");
    box.setValue(read());
    return box;
  }

  changed() {
    this.editor.commitPrompt();
    this.editor.renderNotices();
    this.refresh();
    this.editor.compiledView?.refresh();
  }

  inherited() {
    const state = this.editor.state, cast = this.editor.castPiece.subjects ?? state.cast ?? [];
    const piece = this.editor.castPiece;
    const globalTexts = [piece.prompt, piece.soundscape, piece.music];
    if (piece !== state && piece.refined?.enabled !== false) {
      globalTexts.push(piece.refined?.body, ...Object.values(piece.refined?.sections ?? {}));
    }
    const named = S.citedSubjects(globalTexts, cast);
    for (const subject of S.citedCast({ ...state, cast })) named.add(subject.handle);
    return cast.filter((subject) => named.has(subject.handle) && String(subject.usage_rules ?? "").trim());
  }

  overrides() {
    return this.editor.state.retention_overrides ?? this.editor.castPiece.retention_overrides ?? [];
  }

  refreshLocale() {
    if (this.swapButton) this.swapButton.textContent = swapText("Swap preset");
    this.summary.root.setAttribute("data-placeholder", t("Briefly describe what this segment makes."));
    for (const box of this.textBoxes.values()) box.root.setAttribute("data-placeholder", t("Add rules for this segment here…"));
    const captions = [["[data-dialogue-open]", "Dialogue & sounds"], ["[data-nonverbal-open]", "Nonverbal sounds"],
      ["[data-summary-task-open]", "Task type"]];
    for (const [selector, key] of captions) {
      const button = this.root.querySelector(selector); if (button) button.textContent = t(key);
    }
    const help = this.root.querySelector(".mmc-summary-task-help");
    if (help) { help.title = t("Summary task type help"); help.setAttribute("aria-label", t("Summary task type help")); }
    for (const row of this.rows.values()) {
      const hand = row.querySelector(".mmc-rule-hand");
      if (!hand) continue;
      hand.title = t("Hold this hand and drag to move the block. Drag the text to select and copy it.");
      hand.setAttribute("aria-label", t("Move Cast rule block"));
      row.title = t(LOCK_HELP); row._rule.text.title = t(LOCK_HELP);
      row._rule.toggle.textContent = t("Use manual rules instead");
      row._rule.toggle.title = t("Exclude only this Cast usage rule in this segment. Write its replacement above or below; identity and source defaults stay intact.");
    }
  }

  refresh() {
    this.refreshLocale();
    const state = this.editor.state, subjects = this.inherited();
    if (this.swapButton) {
      this.swapButton.hidden = !S.activeAlignedGuide(state);
      this.swapButton.disabled = !this.canUseSwapPreset();
    }
    if (!state.retention_blocks && !this.blocks) {
      this.blocks = [{ type: "text", text: this.field("retention_analysis") }];
    } else if (state.retention_blocks && state.retention_blocks !== this.savedBlocks) {
      this.blocks = state.retention_blocks.map((block) => ({ ...block }));
      this.savedBlocks = state.retention_blocks;
      const legacy = this.source().sections.retention_analysis;
      if (legacy && !this.blocks.some((block) => block.type === "text" && block.text.trim() === legacy.trim())) {
        this.blocks.unshift({ type: "text", text: legacy });
      }
    }
    const handles = new Set(this.blocks.filter((block) => block.type === "subject").map((block) => block.handle));
    for (const subject of subjects) {
      if (!handles.has(subject.handle)) this.blocks.push({ type: "subject", handle: subject.handle }, { type: "text", text: "" });
    }
    if (this.blocks[0]?.type !== "text") this.blocks.unshift({ type: "text", text: "" });
    if (this.blocks.at(-1)?.type !== "text") this.blocks.push({ type: "text", text: "" });
    const byHandle = new Map(subjects.map((subject) => [subject.handle, subject]));
    const visible = this.blocks.filter((block) => block.type === "text" || byHandle.has(block.handle));
    const rows = visible.map((block) => {
      let row = this.rows.get(block);
      if (!row) {
        row = block.type === "text" ? this.textRow(block) : this.subjectRow(block);
        this.rows.set(block, row);
      }
      if (block.type === "subject") this.updateSubject(row, byHandle.get(block.handle));
      else this.textBoxes.get(block).refresh();
      return row;
    });
    if (rows.length !== this.blockOrder.length || rows.some((row, index) => row !== this.blockOrder[index])) {
      this.retentionHost.replaceChildren(...rows); this.blockOrder = rows;
    }
    this.summary.refresh();
    this.summarySection.setHint(this.field("summary").replace(/\s+/g, " ").slice(0, 100));
    this.retentionSection.setHint(t("{count} Cast rules · segment rules below", { count: subjects.length }));
    const body = this.source().body;
    // A cached editor can outlive a guide toggle or an image attached on the card.
    if (state.bfs_swap_preset && this.displayedBody !== undefined && body !== this.displayedBody
        && this.editor.prompt.getValue() === this.displayedBody) this.editor.prompt.setValue(body);
    this.displayedBody = body;
    this.descriptionSection.setHint(body.replace(/\s+/g, " ").slice(0, 100));
  }

  textRow(block) {
    const box = this.makeBox(() => block.text ?? "", (text) => {
      this.migrate(); block.text = text; this.changed();
    }, "retention_analysis");
    box.hooks.chipSlot = () => this.blocks.includes(block) ? block : null;
    box.refresh();
    box.root.setAttribute("data-placeholder", t("Add rules for this segment here…"));
    this.textBoxes.set(block, box);
    box.root.addEventListener("focusin", () => { this.lastRetentionBox = box; });
    for (const name of ["pointerup", "keyup", "input", "focusout"]) {
      box.root.addEventListener(name, () => {
        if (this.retentionHasSelection(box)) {
          this.retentionSelections.set(box, { text: box.getValue(), spot: box.captureInsertion() });
        }
      });
    }
    return el("div", { class: "mmc-retention-text" }, [box.root]);
  }

  retentionPromptBox() {
    if (this.editor.canEdit?.() === false) return null;
    const boxes = this.blocks.map(block => this.textBoxes.get(block));
    const last = this.lastRetentionBox;
    return boxes.includes(last) && mayInsertPersonalPrompt(last) ? last : boxes.find(mayInsertPersonalPrompt);
  }

  retentionHasSelection(box) {
    const selection = window.getSelection();
    return selection?.rangeCount && box.root.contains(selection.anchorNode) && box.root.contains(selection.focusNode);
  }

  retentionInsertion(box) {
    if (this.retentionHasSelection(box)) return box.captureInsertion();
    const previous = this.retentionSelections.get(box);
    return previous?.text === box.getValue() ? previous.spot : box.captureInsertion();
  }

  subjectRow(block) {
    const hand = el("button", { type: "button", class: "mmc-rule-hand",
      title: t("Hold this hand and drag to move the block. Drag the text to select and copy it."),
      "aria-label": t("Move Cast rule block"),
      onpointerdown: (event) => this.beginDrag(event, block),
      onkeydown: (event) => {
        if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const from = this.blocks.indexOf(block), to = from + (event.key === "ArrowUp" ? -1 : 1);
        if (to < 0 || to >= this.blocks.length) return;
        this.migrate(); this.blocks.splice(from, 1); this.blocks.splice(to, 0, block); this.changed(); hand.focus();
      },
    }, [svg('<path d="M8 13V5a2 2 0 0 1 4 0v7M12 11V4a2 2 0 0 1 4 0v8M16 11V6a2 2 0 0 1 4 0v9c0 4-3 7-7 7h-1c-2 0-4-1-5-3l-4-6a2 2 0 0 1 3-2l2 2Z"/>', 19)]);
    const label = el("span", { class: "mmc-rule-source" });
    const text = el("div", { class: "mmc-rule-content", role: "textbox", "aria-readonly": true, tabindex: 0,
      title: t(LOCK_HELP) });
    const toggle = el("button", { type: "button", class: "mmc-rule-override",
      text: t("Use manual rules instead"),
      title: t("Exclude only this Cast usage rule in this segment. Write its replacement above or below; identity and source defaults stay intact."),
      onclick: () => {
        this.migrate();
        const overrides = new Set(this.overrides());
        if (overrides.has(block.handle)) overrides.delete(block.handle); else overrides.add(block.handle);
        this.editor.state.retention_overrides = [...overrides]; this.changed();
      },
    });
    const row = el("div", { class: "mmc-retention-source", title: t(LOCK_HELP) }, [hand,
      el("div", { class: "mmc-rule-body" }, [
        el("div", { class: "mmc-rule-head" }, [icon("lock", 13), label, toggle]), text,
      ]),
    ]);
    row._rule = { label, text, toggle };
    return row;
  }

  updateSubject(row, subject) {
    const excluded = this.overrides().includes(subject.handle);
    row.classList.toggle("excluded", excluded);
    row._rule.label.textContent = `@${subject.handle} · ${t("Cast")}`;
    if (row._rule.text.textContent !== subject.usage_rules) row._rule.text.textContent = subject.usage_rules;
    row._rule.toggle.setAttribute("aria-pressed", String(excluded));
  }

  beginDrag(event, block) {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); this.cancelDrag?.();
    const row = this.rows.get(block), startY = event.clientY;
    let destination = null, moved = false;
    const marker = el("div", { class: "mmc-rule-drop-marker" });
    row.classList.add("moving");
    const move = (next) => {
      if (Math.abs(next.clientY - startY) < 6 && !moved) return;
      moved = true;
      const bounds = this.retentionHost.getBoundingClientRect();
      const inside = next.clientX >= bounds.left && next.clientX <= bounds.right
        && next.clientY >= bounds.top - 8 && next.clientY <= bounds.bottom + 8;
      if (!inside) { destination = null; marker.remove(); return; }
      const candidates = this.blockOrder.filter((item) => item !== row);
      const before = candidates.find((item) => next.clientY < item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2);
      destination = before ?? null;
      this.retentionHost.insertBefore(marker, before ?? null);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", cancel);
      row.classList.remove("moving"); marker.remove(); this.cancelDrag = null;
    };
    const cancel = () => cleanup();
    const key = (next) => {
      if (next.key !== "Escape") return;
      next.preventDefault(); next.stopImmediatePropagation(); cleanup();
    };
    const end = (next) => {
      const bounds = this.retentionHost.getBoundingClientRect();
      const inside = next.clientX >= bounds.left && next.clientX <= bounds.right
        && next.clientY >= bounds.top - 8 && next.clientY <= bounds.bottom + 8;
      cleanup();
      if (!moved || !inside) return;
      this.migrate();
      const before = destination ? [...this.rows].find(([, item]) => item === destination)?.[0] : null;
      this.blocks.splice(this.blocks.indexOf(block), 1);
      const index = before ? this.blocks.indexOf(before) : this.blocks.length;
      this.blocks.splice(index, 0, block); this.changed();
    };
    this.cancelDrag = cleanup;
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
  }

  reset() {
    this.destroy();
    this.displayedBody = undefined;
    for (const [field, title, section] of [["summary", "summary", this.summarySection],
      ["retention_analysis", "retention_analysis", this.retentionSection],
      ["prompt", "detailed_description", this.descriptionSection]]) {
      section.head.querySelector(`[data-mmc-refine-section="${field}"]`)
        ?.replaceWith(this.refineControl(field, title));
    }
    this.blocks = null; this.savedBlocks = null;
    this.rows.clear(); this.textBoxes.clear(); this.blockOrder = [];
    this.refresh();
  }

  destroy() {
    this.closeSwapPreset?.();
    this.cancelDrag?.();
    for (const box of [this.summary, ...this.textBoxes.values()]) {
      box.setCompiledOpen(false);
      box.closeMenu(); box.paintWhenShown?.disconnect();
    }
  }
}

function compiledFraming(text, first) {
  // H3 can prepend its mode before a section heading or a plain-text override.
  const mode = first ? text.match(/^[ \t]*body_swap:[ \t]*/)?.[0] ?? "" : "";
  const heading = text.slice(mode.length).match(COMPILED_HEADING);
  if (heading && FIELDS.has(heading[1])) {
    const prefix = mode + heading[0];
    return { field: heading[1], prefix, label: mode ? prefix.trimEnd() : heading[1] };
  }
  return mode ? { field: "", prefix: mode, label: mode.trimEnd() } : null;
}

function compiledPromptParts(text) {
  const offsets = [0];
  // Spoken lines are literal even when they contain section-looking words,
  // quotes or Markdown fences. Scan a same-length mask so source slice offsets
  // and line endings stay exact; the actual prompt is never rewritten here.
  let scan = text;
  for (const span of parseTechniques(text).reverse()) {
    scan = scan.slice(0, span.start) + scan.slice(span.start, span.end).replace(/[^\r\n]/g, " ") + scan.slice(span.end);
  }
  for (const span of parseDialogue(scan).filter((span) => span.complete).reverse()) {
    scan = scan.slice(0, span.start) + scan.slice(span.start, span.end).replace(/[^\r\n]/g, " ") + scan.slice(span.end);
  }
  let fence = null, quote = "";
  for (const match of scan.matchAll(/[^\n]*(?:\n|$)/g)) {
    if (!match[0]) continue;
    const line = match[0].replace(/\r?\n$/, "");
    const rawLine = text.slice(match.index, match.index + match[0].length).replace(/\r?\n$/, "");
    const marker = line.trimStart().match(/^(`{3,}|~{3,})/);
    if (marker && !quote && rawLine.trimStart().startsWith(marker[1])) {
      if (!fence) fence = marker[1];
      else if (fence[0] === marker[1][0] && marker[1].length >= fence.length
        && !line.trimStart().slice(marker[1].length).trim()) fence = null;
      continue;
    }
    const first = match.index === 0;
    const heading = !fence && !quote && compiledFraming(line, first);
    const known = heading && compiledFraming(rawLine, first)?.field === heading.field;
    if (known && heading.field && !first) offsets.push(match.index);
    if (fence) continue;
    const value = known ? line.slice(heading.prefix.length) : line;
    if (quote) {
      const end = quote.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?<!\\\\)${end}`).test(value)) quote = "";
    } else {
      const opening = value.match(/^\s*("""|'''|[“‘])/);
      if (opening) {
        const end = ({ "“": "”", "‘": "’" })[opening[1]] ?? opening[1];
        if (!value.slice(opening[0].length).includes(end)) quote = end;
      } else if ((value.match(/(?<!\\)"/g)?.length ?? 0) % 2) quote = '"';
    }
  }
  return offsets.map((start, index) => text.slice(start, offsets[index + 1] ?? text.length));
}

/** Compiler headings and the separators between fields are framing, not prose.
 * Keep their exact bytes outside each editable body so Ctrl+A, Delete and paste
 * can only change the field the viewer is actually editing. */
function compiledEditParts(text) {
  return compiledPromptParts(text).map((part, index) => {
    const heading = compiledFraming(part, index === 0);
    const framing = heading?.prefix ?? "";
    const prefix = heading ? framing + part.slice(framing.length).match(/^[ \t]*(?:\r?\n)?/)[0] : "";
    const value = part.slice(prefix.length);
    const suffix = value.match(/(?:\r?\n)+$/)?.[0] ?? "";
    return { label: heading?.label ?? "", field: heading?.field ?? "",
      prefix, body: suffix ? value.slice(0, -suffix.length) : value, suffix };
  });
}

function completeCompiledFields(text) {
  return compiledEditParts(text).map(part =>
    part.prefix + terminalPeriod(part.body) + part.suffix).join("");
}

function completeCompiledSpeechRecord(value) {
  const record = normalizeSpeechRangeRecord(value);
  if (!record) return null;
  let sourceOffset = 0, text = "";
  const ranges = [];
  for (const part of compiledEditParts(record.text)) {
    const start = sourceOffset + part.prefix.length, end = start + part.body.length;
    const selected = sliceSpeechRanges(record.ranges, start, end);
    const body = terminalPeriod(part.body);
    const shifted = rebaseSpeechRanges(part.body, body, selected);
    if (!shifted) return null;
    for (const range of shifted) ranges.push({ ...range,
      start: range.start + text.length + part.prefix.length,
      end: range.end + text.length + part.prefix.length });
    sourceOffset += part.prefix.length + part.body.length + part.suffix.length;
    text += part.prefix + body + part.suffix;
  }
  // Never silently drop a confirmed chip crossing a section boundary.
  return ranges.length === record.ranges.length
    ? normalizeSpeechRangeRecord({ version: 1, text, ranges }) : null;
}

function sameCompiledFields(original, translated) {
  const names = (value) => compiledEditParts(value).map((part) => part.field).filter(Boolean);
  return JSON.stringify(names(original)) === JSON.stringify(names(translated));
}

function renderCompiledPrompt(doc, text, tags = [], onOpen = null, ranges = null, guideHandle = null) {
  const nodes = [], parts = compiledPromptParts(text);
  let offset = 0;
  for (const part of parts) {
    const gap = part.match(/(?:\r?\n)+$/)?.[0] ?? "";
    const value = gap ? part.slice(0, -gap.length) : part;
    const heading = compiledFraming(value, offset === 0);
    const block = el("span", { class: "mmc-final-prompt-block" });
    if (heading) {
      const length = heading.prefix.length;
      block.append(el("strong", { class: "mmc-final-prompt-heading", text: heading.prefix }),
        ...compiledTagNodes(value.slice(length), tags, onOpen,
          { ranges: sliceSpeechRanges(ranges, offset + length, offset + value.length) ?? undefined, guideHandle }));
    } else block.append(...compiledTagNodes(value, tags, onOpen,
      { ranges: sliceSpeechRanges(ranges, offset, offset + value.length) ?? undefined, guideHandle }));
    nodes.push(block);
    if (gap) nodes.push(document.createTextNode(gap));
    offset += part.length;
  }
  doc.replaceChildren(...nodes);
  doc.classList.toggle("sectioned", parts.length > 1);
}

/** The ordinary prompt editor over a detached, already-compiled pass catalog.
 * Model labels remain their own atomic identities; original @names are only
 * aliases, and may collide between merged cards. No attachment hooks escape.
 */
class FinalPromptBox extends PromptBox {
  catalog() { return this.hooks.finalCatalog(); }

  buildHandleRefs(text) {
    return referenceTagNodes(text, this.catalog().tags).flatMap(node => {
      if (node.nodeType === Node.TEXT_NODE) return super.buildHandleRefs(node.nodeValue);
      const label = node.dataset?.modelTag;
      if (label?.startsWith("@")) return super.buildHandleRefs(label);
      if (label) {
        node.dataset.finalModelTag = "";
        node.dataset.say = label; // PromptBox's lossless atomic-token contract.
        node.contentEditable = "false";
        for (const name of ["role", "tabindex", "aria-haspopup"]) node.removeAttribute(name);
      }
      return [node];
    });
  }

  chip(handle, subject = false, muted = false, scope = null, missing = null) {
    const catalog = this.catalog(), key = scope ? `${handle}:${scope}` : handle;
    const row = catalog.unique(key) ?? (scope ? catalog.unique(handle) : null);
    const chip = super.chip(handle, row ? /^<Subject\s+\d+>$/.test(row.label) : subject,
      muted, scope, !row);
    if (!row) chip.title = catalog.targets.get(key)?.size > 1 || catalog.targets.get(handle)?.size > 1
      ? t("Several references use @{handle}. Choose the exact model tag from the @ menu.", { handle })
      : t("@{handle} is not bound to this pass. Choose a current-pass model tag from the @ menu.", { handle });
    return chip;
  }

  mentionCategories() {
    const query = this.query ?? "";
    const rows = this.catalog().rows.filter(row => [row.label, ...(row.handles ?? []),
      ...(row.assets ?? []).map(asset => asset.filename)].join(" ").toLowerCase().includes(query));
    const options = rows.map(binding => {
      const subject = /^<Subject\s+\d+>$/.test(binding.label), asset = binding.assets?.[0];
      return { kind: subject ? "cast" : "pool", handle: binding.handles?.[0],
        path: asset?.filename ?? binding.label, mediaKind: asset?.filename ? asset.kind : undefined,
        subject: subject ? { handle: binding.handles?.[0], from: [], description: binding.label } : null,
        finalBinding: binding };
    });
    return [{ id: "cast", label: t("Cast"), options: options.filter(option => option.kind === "cast") },
      { id: "refs", label: t("Piece references"), options: options.filter(option => option.kind !== "cast") }];
  }

  renderMenu() {
    super.renderMenu();
    this.flat?.forEach((option, index) => {
      const binding = option.finalBinding, row = this.rows?.[index];
      if (!binding || !row) return;
      row.dataset.modelTag = binding.label;
      const title = row.querySelector(".mmc-mention-handle");
      if (title) title.textContent = [...(binding.handles ?? []).map(handle => `@${handle}`), binding.label].join(" · ");
      const subtitle = row.querySelector(".mmc-mention-sub");
      if (subtitle) subtitle.textContent = (binding.assets ?? []).map(asset => asset.filename).filter(Boolean).join(" · ") || binding.label;
    });
  }

  async choose(index) {
    const binding = this.mode === "@" && this.flat?.[index]?.finalBinding;
    if (!binding) return super.choose(index);
    const spot = this.triggerSpot(), cursor = this.captureInsertion();
    this.closeMenu();
    this.replaceRange(spot ? { start: spot.at, end: spot.at + spot.length } : cursor, `${binding.label} `);
  }

  openMenu(query, mode = "@") {
    // A final draft cannot import/cast files: those would not be in this pass's
    // already-compiled model inputs. Keep slash text as literal prose instead.
    if (mode === "/") { this.closeMenu(); return; }
    return super.openMenu(query, mode);
  }

  speakerOptions() {
    return super.speakerOptions().map(group => ({ ...group,
      options: group.options.filter(option => !["newvoice", "saycast"].includes(option.kind)),
    })).filter(group => group.options.length);
  }

  editSaid(chip) {
    if (!chip.hasAttribute("data-final-model-tag")) return super.editSaid(chip);
  }
}

// Blocks wrap exact source slices; copying and model input keep the compiler's string.
export function openCompiledPrompt(compile, onClose) {
  const previous = document.activeElement;
  let closed = false, busy = false, dirty = false;
  let stopLocaleWatch = () => {}, statusKey = null;
  let childClose = null, revision = 0;
  const closeChild = () => { childClose?.(); childClose = null; };
  const status = el("span", { class: "mmc-final-prompt-status", role: "status" });
  const individualGlobals = el("span", { class: "mmc-final-prompt-globals", hidden: true,
    text: t("Individual global prompts in use") });
  const sayStatus = key => { statusKey = key; status.textContent = t(key); };
  const doc = el("pre", { class: "mmc-final-prompt-doc", tabindex: 0 });
  const chipLayout = attachPromptChipLayout(doc);
  const edits = el("div", { class: "mmc-final-prompt-edits", hidden: true });
  let editBoxes = [], editIssues = [], catalog = finalPromptCatalog();
  const clearEdits = () => {
    for (const box of editBoxes) {
      box.dispose();
    }
    editBoxes = []; edits.replaceChildren();
  };
  let currentAnswer = null, forceEditorOwner = {};
  const forceRecord = () => normalizeSpeechRangeRecord(currentAnswer?.override?.readingScope?.forceSpeech, text);
  const force = el("button", { class: "mmc-pill", role: "switch", "aria-checked": "false",
    text: t("Force edit"), disabled: true,
    onclick: () => {
      if (!currentAnswer?.override) return;
      const enabled = !currentAnswer.override.enabled;
      if (enabled) {
        const source = normalizeSpeechRangeRecord(currentAnswer.speech_ranges, text);
        if (source && !forceRecord() && currentAnswer.override.readingScope) currentAnswer.override.readingScope.forceSpeech = source;
      }
      if (!currentAnswer.override.set(enabled, text)) return refresh();
      refresh();
    },
  });
  const warnings = el("div", { class: "mmc-final-prompt-warnings", role: "status", hidden: true });
  let text = "";
  const storeForceRanges = () => {
    const scope = currentAnswer?.override?.readingScope;
    if (!scope) return;
    const ranges = [];
    let composed = "";
    for (const box of editBoxes) {
      const value = box.getValue(), selected = readSpeechRanges(box, value);
      const record = { version: 1, text: value, ranges: selected ?? automaticSpeechRanges(value) };
      const transformed = transformSpeechRangeRecord(record, part => finalPromptText(unwrapTechniques(part), catalog).text);
      const mappedText = finalPromptText(unwrapTechniques(value), catalog).text, complete = terminalPeriod(mappedText);
      const mapped = transformed && rebaseSpeechRanges(transformed.text, complete, transformed.ranges);
      // A cross-boundary transformation is ambiguous: keep the text, never invent a range.
      const offset = composed.length + box.compiledPart.prefix.length;
      for (const range of mapped ?? []) ranges.push({ ...range, start: range.start + offset, end: range.end + offset });
      composed += box.compiledPart.prefix + complete + box.compiledPart.suffix;
    }
    if (composed === text) scope.forceSpeech = { version: 1, text, ranges };
  };
  const emptyTranslationState = {}, idleTranslationActivity = createTranslationActivity();
  let translationState = emptyTranslationState, translationSession = null;
  const canApplyTranslation = () => !closed && !busy && !currentAnswer?.problem
    && !currentAnswer?.message && Boolean(currentAnswer?.override?.enabled)
    && translationSession?.isCurrent() === true;
  const translationTarget = { state: translationState, field: "compiled",
    read: () => ({ text: currentAnswer?.problem || currentAnswer?.message ? "" : text, kind: "original" }),
    original: () => currentAnswer?.problem || currentAnswer?.message ? "" : text,
    tags: () => currentAnswer?.tags ?? [],
    isCurrent: () => !closed && !busy && !currentAnswer?.problem && !currentAnswer?.message,
    canApplyTranslation,
    applyTranslation: (translated, record) => {
      // Both the button and this owner recheck freshness. A detached control,
      // late result, or toggled-off draft must never change the model input.
      if (!canApplyTranslation() || !record || translationState.translations?.compiled !== record
          || record.source_kind !== "original" || record.source !== text
          || typeof translated !== "string" || translated !== record.text || !translated.trim()) return false;
      if (!sameCompiledFields(text, translated)) {
        sayStatus("the translation changed or dropped protected prompt syntax");
        return false;
      }
      const result = finalPromptText(translated, catalog);
      const completed = completeCompiledFields(result.text);
      const incoming = normalizeSpeechRangeRecord(record.speech_ranges?.compiled, translated);
      const mapped = incoming && transformSpeechRangeRecord(incoming, part => finalPromptText(part, catalog).text);
      const selected = mapped && completeCompiledSpeechRecord(mapped)?.ranges;
      if (incoming && !selected) {
        sayStatus("the translation changed or dropped protected prompt syntax");
        return false;
      }
      if (!currentAnswer.override.set(true, completed)) { refresh(); return false; }
      text = completed; editIssues = result.issues;
      if (currentAnswer.override.readingScope) {
        if (selected) currentAnswer.override.readingScope.forceSpeech = { version: 1, text: completed, ranges: selected };
        else delete currentAnswer.override.readingScope.forceSpeech;
      }
      delete translationState.translations.compiled;
      if (!Object.keys(translationState.translations).length) delete translationState.translations;
      translationPanel.render(); refresh();
      return true;
    },
    changed: () => translationPanel.render(),
  };
  const translationPanel = new TranslationPanel({ target: translationTarget, canApply: false });
  const translate = translateButton({ owner: () => translationSession?.owner ?? translationState,
    targets: () => {
      if (!translationTarget.isCurrent() || !text.trim() || !translationSession) return [];
      const session = translationSession;
      // A background job belongs to its source snapshot. Closing or replacing
      // this view is not a source edit and must never discard its completion.
      return [{ state: session.state, field: "compiled", read: session.read,
        original: () => session.read().text, isCurrent: session.isCurrent }];
    },
    className: "mmc-pill mmc-compiled-translate", context: "compiled" });
  const bindTranslation = () => {
    translationSession = currentAnswer && !currentAnswer.problem && !currentAnswer.message
      ? compiledTranslationSession(compile, { ...currentAnswer, text }) : null;
    translationState = translationSession?.state ?? emptyTranslationState;
    translationTarget.state = translationState;
    translationPanel.setTarget(translationTarget);
    translate.mmcTranslation.setActivity(translationSession?.activity ?? idleTranslationActivity);
  };
  const close = () => {
    if (closed) return;
    closed = true; stopLocaleWatch(); translate.mmcTranslation.destroy(); translationPanel.destroy();
    chipLayout.destroy(); clearEdits(); closeChild(); unmount(); onClose?.(); previous?.focus();
  };
  const copy = el("button", { class: "mmc-pill", text: t("Copy prompt"),
    onclick: async () => {
      try { await navigator.clipboard.writeText(text); sayStatus("Copied"); }
      catch { sayStatus("Select the prompt text and copy it with Ctrl+C."); }
    },
  });
  const showReferences = (event) => {
    if (closed || busy || currentAnswer?.problem || currentAnswer?.message) return;
    closeChild();
    childClose = openPreparedReferences({ key: preparedReferenceKey(currentAnswer),
      tags: currentAnswer?.tags ?? [], guide: currentAnswer?.aligned_guide,
      returnFocus: event.currentTarget, onClose: () => { childClose = null; } });
  };
  const prepared = el("button", { class: "mmc-pill", type: "button", disabled: true,
    text: t("Prepared references"), onclick: showReferences });
  const guideLabel = el("strong");
  const guideName = el("span", { class: "mmc-final-guide-filename" });
  const guideNotice = el("span", { class: "mmc-final-guide-note" });
  const guidePreview = el("button", { class: "mmc-pill", type: "button",
    onclick: showReferences }, [icon("video", 14), guideLabel, guideName]);
  const guideRow = el("div", { class: "mmc-final-guide", hidden: true }, [guidePreview, guideNotice]);
  const renderGuide = () => {
    const guide = currentAnswer?.aligned_guide;
    guideRow.hidden = busy || !guide?.filename || Boolean(currentAnswer?.problem || currentAnswer?.message);
    if (guideRow.hidden) return;
    guideLabel.textContent = [t("BFS guide"), guide.handle && `@${guide.handle}`].filter(Boolean).join(" · ");
    guideName.textContent = parseMediaPath(guide.filename).path.split(/[\\/]/).at(-1);
    guideName.title = guideName.textContent;
    guideNotice.textContent = t("Frame-aligned video input");
  };
  const heading = el("span", { class: "mmc-tab", "aria-selected": true, text: t("What the model reads") });
  const closeButton = el("button", { class: "mmc-close", text: "✕", title: t("Close"), onclick: close });
  const overlay = el("div", { class: "mmc-overlay",
    onpointerdown: (event) => { if (event.target === overlay) close(); } }, [
    el("div", { class: "mmc-modal mmc-final-prompt" }, [
      el("div", { class: "mmc-modal-head" }, [
        heading, individualGlobals,
        status, force, translate, prepared, copy,
        closeButton,
      ]), warnings, el("div", { class: "mmc-final-prompt-content" }, [guideRow, doc, edits, translationPanel.root]),
    ]),
  ]);
  const unmount = mountOverlay(overlay, close);
  const renderWarnings = () => {
    const messages = (currentAnswer?.warnings ?? []).map(localizeDiagnostic);
    for (const issue of editIssues) messages.push(issue.reason === "ambiguous"
      ? t("Several references use @{handle}. Choose the exact model tag from the @ menu.", issue)
      : issue.reason === "speaker"
        ? t("The speaker number for @{handle} is not defined in this pass. Keep or enter its explicit (S1) form.", issue)
        : t("@{handle} is not bound to this pass. Choose a current-pass model tag from the @ menu.", issue));
    warnings.textContent = [...new Set(messages)].join("\n"); warnings.hidden = !warnings.textContent;
  };
  async function refresh() {
    if (closed) return;
    revision++; closeChild();
    if (busy) { dirty = true; return; }
    busy = true; sayStatus("compiling…");
    prepared.disabled = true; renderGuide();
    let answer;
    try { answer = await compile(); }
    catch (error) { answer = { problem: error.message }; }
    busy = false;
    if (closed) return;
    if (dirty) { dirty = false; return refresh(); }
    currentAnswer = answer;
    renderGuide();
    individualGlobals.hidden = answer.individualGlobals !== true;
    text = answer.text ?? "";
    catalog = finalPromptCatalog(answer.tags ?? [], text); editIssues = [];
    const editable = !answer.problem && Boolean(answer.override?.enabled);
    force.disabled = !answer.override || Boolean(answer.problem);
    force.setAttribute("aria-checked", String(editable));
    force.classList.toggle("active", editable);
    force.textContent = `${t("Force edit")} · ${editable ? t("On") : t("Off")}`;
    doc.hidden = editable; edits.hidden = !editable;
    clearEdits();
    if (editable) {
      forceEditorOwner = {};
      const persisted = forceRecord();
      let bodyOffset = 0;
      const fields = compiledEditParts(text).map((part, partIndex) => {
        const start = bodyOffset + part.prefix.length;
        bodyOffset += part.prefix.length + part.body.length + part.suffix.length;
        const selected = persisted ? sliceSpeechRanges(persisted.ranges, start, start + part.body.length) : null;
        const state = { prompt: part.body, assets: catalog.assets };
        const box = new FinalPromptBox({ finalCatalog: () => catalog, personalPrompts: true,
          techniqueOwner: () => forceEditorOwner, techniqueLayer: "original", techniqueField: `compiled:${partIndex}`,
          getState: () => state, getCast: () => catalog.cast, getScreens: () => catalog.screens,
          attachBlocked: () => null, onAttach: () => null,
          onInput: value => {
            if (closed || !editBoxes.includes(box)) return;
            state.prompt = value;
            const result = finalPromptText(editBoxes.map(editor =>
              editor.compiledPart.prefix + terminalPeriod(unwrapTechniques(editor.getValue())) + editor.compiledPart.suffix).join(""), catalog);
            text = result.text; editIssues = result.issues;
            if (!currentAnswer.override.set(true, text)) { refresh(); return; }
            storeForceRanges();
            bindTranslation(); copy.disabled = !text.trim(); renderWarnings(); resize();
          },
        });
        box.compiledPart = part;
        const field = box.root; field.classList.add("mmc-final-prompt-edit");
        // Keep typing and dragging caret-stable. The outgoing draft is already
        // completed above; show its final period once editing leaves this field.
        field.addEventListener("blur", () => {
          if (closed || !editBoxes.includes(box) || box.libraryButton.getAttribute("aria-expanded") === "true") return;
          const value = terminalPeriod(box.getValue());
          if (value !== box.getValue()) { state.prompt = value; box.setValue(value); resize(); }
        });
        field.setAttribute("aria-label", part.field || t("What the model reads"));
        field.style.maxHeight = "none"; field.style.minHeight = "36px";
        if (selected !== null) writeSpeechRanges(box, part.body, selected);
        box.setValue(part.body); editBoxes.push(box);
        const resize = () => {
          if (!field.isConnected) return;
          field.style.height = "auto"; field.style.height = `${Math.max(36, field.scrollHeight + 2)}px`;
        };
        requestAnimationFrame(resize);
        return el("div", { class: "mmc-final-prompt-field", "data-compiled-field": part.field || null }, [
          ...(part.label ? [el("strong", { class: "mmc-final-prompt-field-label",
            contenteditable: "false", text: part.label })] : []),
          el("div", { class: "mmc-personal-prompt-field-tools" }, [box.libraryButton]), field,
        ]);
      });
      edits.append(...fields);
    }
    renderWarnings();
    statusKey = answer.problem ? "could not compile" : null;
    status.textContent = statusKey ? t(statusKey) : localizeDiagnostic(answer.note);
    const current = revision;
    renderCompiledPrompt(doc, answer.problem || answer.message
      ? localizeDiagnostic(answer.problem || answer.message) : text,
      answer.problem || answer.message ? [] : answer.tags ?? [], (binding, span) => {
        if (closed || busy || current !== revision || !span.isConnected || answer.problem || answer.message) return;
        closeChild();
        childClose = openCompiledTagPreview(binding, { returnFocus: span,
          onClose: () => { childClose = null; } });
      }, (editable ? forceRecord() : normalizeSpeechRangeRecord(answer.speech_ranges, text))?.ranges,
      answer.problem || answer.message ? null : answer.aligned_guide?.handle);
    doc.classList.toggle("problem", Boolean(answer.problem));
    copy.disabled = !text || Boolean(answer.problem);
    prepared.disabled = Boolean(answer.problem || answer.message);
    bindTranslation();
  }
  const localeView = { refreshLocale() {
    if (closed) return;
    heading.textContent = t("What the model reads"); copy.textContent = t("Copy prompt"); closeButton.title = t("Close");
    individualGlobals.textContent = t("Individual global prompts in use");
    prepared.textContent = t("Prepared references");
    renderGuide();
    force.textContent = `${t("Force edit")} · ${t(force.getAttribute("aria-checked") === "true" ? "On" : "Off")}`;
    if (statusKey) status.textContent = t(statusKey);
    else if (currentAnswer) status.textContent = localizeDiagnostic(currentAnswer.note);
    renderWarnings(); translationPanel.render();
    // The viewed source, force-edit boxes, selection, draft and pending job
    // keep their identity. Language changes never rerun the compiler.
    if (currentAnswer?.problem || currentAnswer?.message) renderCompiledPrompt(doc,
      localizeDiagnostic(currentAnswer.problem || currentAnswer.message), []);
  } };
  stopLocaleWatch = watchUiLocale(localeView);
  overlay.mmcLocaleView = localeView;
  refresh();
  return { refresh, close };
}
