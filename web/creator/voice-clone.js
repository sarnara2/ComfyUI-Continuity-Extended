import { personalPromptControl, personalPromptField } from "./personal-prompt-field.js";
import { api } from "../../../scripts/api.js";
import { listLorasNamed, probe, viewUrl } from "./api.js";
import { el, icon, mountOverlay } from "./dom.js";
import { dialogueRecipe, LANGUAGES } from "./dialogue-composer.js";
import { t } from "./i18n.js";
import { outputReference } from "./output-path.js";
import { openPicker } from "./picker.js";
import { importProjectFiles } from "./project-editor.js";
import { setProjectOwner } from "./project-scope.js";
import { cancelPrompt, follow } from "./queue.js";
import { localizeDiagnostic } from "./server-messages.js";
import { combinedVoiceDescription, VOICE_TYPE_GROUPS } from "./voice-types.js";

const formats = ["flac", "wav", "mp3"];
const maxTitleLength = 120;
const turbo = "MiniMax/Minimax_H3_Turbo_-_REF2VA_-_FL2VA_-_Hybrid_-_turbo-4step-PD-v1.safetensors";
const label = (name, field) => el("label", {}, [el("span", { text: t(name) }), field]);
const option = (value, name = value) => el("option", { value, text: t(name) });
const donePromise = () => { let finish; const promise = new Promise(resolve => { finish = resolve; }); return { finish, promise }; };

export function openVoiceClone(anchor, owner) {
  const projectId = owner?.session.current?.id;
  const navigation = owner?.navigation;
  let reference = null, result = null, selecting = false, job = null, saving = false, closed = false;
  let voiceLora = null, checkedLora = false;
  let unmount = () => {};
  const dismiss = donePromise();
  const pickerLife = new AbortController();
  const live = () => !closed && !owner?.disposed && owner?.navigation === navigation && owner?.session.current?.id === projectId;
  const close = () => {
    if (closed) return;
    closed = true;
    pickerLife.abort();
    job?.run?.abandon();
    dismiss.finish();
    unmount();
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  };
  const message = el("p", { class: "mmc-voice-status", role: "status", hidden: true });
  const status = (value = "", error = false) => {
    message.textContent = value;
    message.hidden = !value;
    message.classList.toggle("error", error);
  };
  const player = el("audio", { controls: true, preload: "metadata", hidden: true });
  const rendered = el("audio", { controls: true, preload: "metadata" });
  const fileLabel = el("span", { class: "mmc-voice-source-name", text: t("No voice reference") });
  const choose = el("button", { class: "mmc-pill", type: "button", onclick: chooseSource }, [
    icon("folder", 14), el("span", { text: t("Choose audio") }),
  ]);
  const titleKey = projectId ? `continuity.voice-clone.title.${projectId}` : null;
  const title = el("input", { type: "text", name: "title", maxlength: maxTitleLength,
    placeholder: t("Automatic name if blank"), autocomplete: "off", oninput: storeTitle });
  if (titleKey) {
    try { title.value = (localStorage.getItem(titleKey) ?? "").slice(0, maxTitleLength); } catch { /* Optional draft. */ }
  }
  const start = el("input", { type: "number", min: 0, step: 0.01, value: 0 });
  const end = el("input", { type: "number", min: 0, step: 0.01 });
  const trim = el("details", { class: "mmc-voice-trim", hidden: true }, [
    el("summary", { text: t("Voice reference range") }),
    el("div", { class: "mmc-voice-grid two" }, [label("Start (seconds)", start), label("End (seconds)", end)]),
  ]);
  const words = personalPromptField("", () => refresh(), { rows: 4, limit: 4000, plainValue: true,
    ariaLabel: t("Dialogue"), placeholder: t("Enter exactly what the voice should say.") });
  const language = el("select", {}, LANGUAGES.map(value => option(value)));
  language.value = dialogueRecipe().language;
  const types = Object.fromEntries(VOICE_TYPE_GROUPS.map(group => [group.id,
    el("select", {}, [option("", "As in the reference"), ...group.options.map(row => option(row.id, row.label))])]));
  const description = personalPromptField("", null, { limit: 150, plainValue: true, singleLine: true,
    ariaLabel: t("Voice direction"), placeholder: t("Optional delivery or emotion") });
  const useTurbo = el("input", { type: "checkbox" });
  const turboControl = el("label", { class: "mmc-voice-turbo", hidden: true },
    [useTurbo, el("span", { text: t("H3 Turbo LoRA · 8 steps") })]);
  const options = el("details", { class: "mmc-voice-advanced", ontoggle: async () => {
    if (!options.open || checkedLora) return;
    checkedLora = true;
    try {
      const { loras } = await listLorasNamed([turbo, turbo.replace("/", "\\")]);
      if (!live()) return;
      voiceLora = loras?.find(row => row?.name?.replaceAll("\\", "/") === turbo)?.name ?? null;
      turboControl.hidden = !voiceLora;
    } catch { checkedLora = false; }
  } }, [
    el("summary", { text: t("Voice details") }),
    el("div", { class: "mmc-voice-grid two" }, VOICE_TYPE_GROUPS.slice(1).map(group => label(group.label, types[group.id]))),
    el("div", {}, [t("Voice direction"), personalPromptControl(description)]), turboControl,
  ]);
  const duration = el("input", { type: "number", name: "duration", min: 1, max: 60, step: 0.1, value: 10, required: true });
  const format = el("select", {}, formats.map(value => option(value, value.toUpperCase())));
  const addReference = el("button", { class: "mmc-pill", type: "button", text: t("Add to project references"),
    onclick: keepReference });
  const download = el("a", { class: "mmc-pill" }, [icon("download", 14), el("span", { text: t("Download") })]);
  const savedName = el("span", { class: "mmc-voice-result-name" });
  const resultPanel = el("section", { class: "mmc-voice-card mmc-voice-result", hidden: true }, [
    el("div", { class: "mmc-voice-card-head" }, [el("h3", { text: t("Generated voice") }), savedName]),
    rendered, el("div", { class: "mmc-voice-actions" }, [download, addReference]),
  ]);
  const run = el("button", { class: "mmc-pill on", type: "submit",
    text: t("Generate voice"), disabled: true });
  const cancel = el("button", { class: "mmc-pill", type: "button", text: t("Cancel"), hidden: true,
    onclick: async () => {
      const current = job;
      if (!current?.id || current.stopping) return;
      current.stopping = true;
      refresh();
      try {
        const state = await cancelPrompt(current.id);
        if (!live() || job !== current) return;
        if (state === "removed") current.cancelled.finish(true);
        else if (state === "running") status(t("Stopping…"));
        else { current.stopping = false; refresh(); }
      } catch (error) {
        if (!live() || job !== current) return;
        current.stopping = false;
        status(localizeDiagnostic(error.message), true);
        refresh();
      }
    } });
  const controls = [title, words, language, description, duration, format, start, end, useTurbo, ...Object.values(types)];
  const form = el("form", { class: "mmc-voice-form", onsubmit: generate, oninput: refresh }, [
    el("div", { class: "mmc-voice-body" }, [
      el("section", { class: "mmc-voice-card mmc-voice-source" }, [
        el("div", { class: "mmc-voice-card-head" }, [el("h3", { text: t("Voice reference") }), choose]),
        fileLabel, player, trim, label("Title", title),
      ]),
      el("section", { class: "mmc-voice-card mmc-voice-dialogue" }, [t("Dialogue"), personalPromptControl(words)]),
      el("section", { class: "mmc-voice-card mmc-voice-settings" }, [
        el("h3", { text: t("Voice generation settings") }),
        el("div", { class: "mmc-voice-grid" }, [
          label("Language", language), label("Voice gender", types.gender),
          label("Duration (seconds)", duration), label("File format", format),
        ]), options,
      ]),
      resultPanel,
    ]),
    el("div", { class: "mmc-voice-footer" }, [
      message, el("div", { class: "mmc-voice-actions" }, [cancel, run]),
    ]),
  ]);
  const closeButton = el("button", { class: "mmc-close", type: "button", "aria-label": t("Close"), text: "×", onclick: close });
  const modal = el("section", { class: "mmc-modal mmc-voice-clone", role: "dialog", "aria-modal": true,
    "aria-label": t("Voice cloning") }, [
    el("div", { class: "mmc-modal-head" }, [el("span", { class: "mmc-voice-glyph" }, [icon("audio", 17)]),
      el("h2", { text: t("Voice cloning") }), closeButton]),
    form,
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-voice-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [modal]);
  unmount = mountOverlay(overlay, close);
  setProjectOwner(overlay, owner);
  if (!projectId) status(t("Open a saved project to generate a voice."));
  refresh();
  choose.focus({ preventScroll: true });
  return close;

  function storeTitle() {
    if (!titleKey || !live()) return;
    try {
      if (title.value) localStorage.setItem(titleKey, title.value);
      else localStorage.removeItem(titleKey);
    } catch { /* The current title still works without browser storage. */ }
  }

  function refresh() {
    choose.disabled = !projectId || selecting || Boolean(job);
    for (const field of controls) field.disabled = Boolean(job);
    run.disabled = !projectId || !reference || !words.value.trim() || !duration.validity.valid || Boolean(job);
    cancel.hidden = !job;
    cancel.disabled = !job?.id || job.stopping;
    addReference.disabled = saving || !result || result.kept || !live();
  }

  async function chooseSource() {
    if (!live() || selecting || job) return;
    selecting = true;
    refresh();
    try {
      const [chosen] = await openPicker({ projectOwner: owner, kinds: ["audio"], kind: "audio", only: "audio",
        single: true, selectionPurpose: "prestage-voice-clone", rememberSelection: false, signal: pickerLife.signal }) ?? [];
      if (!chosen || !live()) return;
      if (!chosen.path?.startsWith("project-ref:" + projectId + "/"))
        throw new Error(t("Choose an audio reference saved to this project."));
      const info = await probe(chosen.path);
      if (!live()) return;
      if (info.missing || info.hasAudio === false) throw new Error(t("The chosen reference has no readable audio."));
      reference = { path: chosen.path, duration: info.duration };
      fileLabel.textContent = chosen.name ?? chosen.path.split("/").at(-1);
      fileLabel.title = fileLabel.textContent;
      player.src = viewUrl(chosen.path);
      player.hidden = false;
      const maximum = Math.floor(info.duration * 100) / 100;
      trim.hidden = !(maximum > 0);
      trim.open = false;
      start.max = end.max = maximum || "";
      start.value = 0;
      end.value = maximum || "";
      status();
    } catch (error) { if (live()) status(error.message, true); }
    finally { selecting = false; if (live()) refresh(); }
  }

  async function generate(event) {
    event.preventDefault();
    if (!live() || run.disabled) return;
    const source = { path: reference.path };
    if (trim.open && !trim.hidden) {
      const from = start.valueAsNumber, to = end.valueAsNumber;
      if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to <= from || to > reference.duration) {
        status(t("Choose a valid audio reference range."), true);
        return;
      }
      source.trim = { start: from, end: to };
    }
    const voice = Object.fromEntries(Object.entries(types).map(([name, field]) => [name, field.value]));
    const payload = { project_id: projectId, title: title.value.trim(), reference: source, text: words.value, language: language.value,
      gender: voice.gender, voice: combinedVoiceDescription(voice, description.value),
      duration: duration.valueAsNumber, format: format.value, client_id: api.clientId };
    if (voiceLora && useTurbo.checked) payload.lora = { name: voiceLora, strength: 1 };
    const current = { id: null, output: null, run: null, stopping: false, cancelled: donePromise() };
    job = current;
    status(t("Sending voice to the render queue…"));
    refresh();
    try {
      await owner.settle();
      if (!live()) return;
      current.run = follow({
        started: () => { if (live()) status(t("Generating voice…")); },
        executed: (_node, output) => { if (output.mmc_voice?.[0]) current.output = output.mmc_voice[0]; },
      });
      const response = await api.fetchApi("/continuity/voice-clone", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const answer = await response.json();
      if (!response.ok || !answer.prompt_id) throw new Error(answer.error || t("Voice generation failed."));
      if (!live()) return;
      current.id = answer.prompt_id;
      status(t("Voice queued."));
      refresh();
      current.run.expect(current.id);
      const removed = await Promise.race([current.run.promise, dismiss.promise, current.cancelled.promise]);
      if (!live()) return;
      if (removed) { status(t("cancelled")); return; }
      const file = current.output;
      if (!file?.filename || !file.continuity_output) throw new Error(t("The render did not return an audio file."));
      const path = outputReference(file);
      result = { path, kept: false };
      rendered.src = download.href = viewUrl(path);
      download.download = file.filename;
      savedName.textContent = savedName.title = file.filename;
      resultPanel.hidden = false;
      status(t("Voice file saved."));
    } catch (error) {
      if (live()) status(error.cancelled ? t("cancelled") : localizeDiagnostic(error.message), !error.cancelled);
    } finally {
      current.run?.abandon();
      job = null;
      if (live()) refresh();
    }
  }

  async function keepReference() {
    if (!live() || !result || saving || result.kept) return;
    const current = result;
    saving = true;
    refresh();
    try {
      const files = await importProjectFiles(projectId, [current.path]);
      if (!live() || result !== current) return;
      if (!files?.[0]?.path?.startsWith("project-ref:" + projectId + "/")) throw new Error(t("Could not add the voice reference."));
      current.kept = true;
      status(t("Voice added to project references."));
    } catch (error) { if (live()) status(localizeDiagnostic(error.message), true); }
    finally { saving = false; if (live()) refresh(); }
  }
}
