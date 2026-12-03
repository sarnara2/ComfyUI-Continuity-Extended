import { api } from "../../../scripts/api.js";
import { el, icon, mountOverlay } from "./dom.js";
import { viewUrl } from "./api.js";
import { t } from "./i18n.js";
import { localizeDiagnostic } from "./server-messages.js";
import { CAST_VOICE_LIMIT, muted, voiceOf } from "./state.js";
import { missingProjectReference, projectReferenceBadge, watchProjectReferenceReadout } from "./project-reference-status.js";

export const isCastVoiceReference = (asset) => typeof asset?.filename === "string" && Boolean(asset.filename.trim())
  && (asset.kind === "audio" || asset.kind === "video" && asset.track === "sound");

const rowKey = asset => asset.handle ? `handle:${asset.handle}` : `file:${asset.filename}`;
export const castVoiceAssetKey = asset => asset?.handle && asset?.filename
  ? "voice:" + JSON.stringify([asset.handle, asset.filename]) : "";
function voiceTrim(asset) {
  const { start, end } = asset.trim ?? {};
  return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start ? { start, end } : null;
}

export function openCastVoice({ subject, getAssets, isCurrent = () => true, canApplyCandidate = true,
  canEdit = () => true, onSelect, onRemove, onDelete = null, onImport = null, returnFocus = null, onClose = null }) {
  let closed = false, busy = false, page = 0, player = null, playingKey = "";
  let loading = null, previewUrl = null;
  let unmount = () => {};
  const lifetime = new AbortController();
  const alive = () => !closed && isCurrent();
  const editable = () => alive() && canEdit() !== false;
  const controls = new Map(), playButtons = new Map();
  const body = el("div", { class: "mmc-cast-voice-body" });
  const status = el("p", { class: "mmc-cast-voice-warning", role: "status" });
  const mediaHost = el("div", { hidden: true });
  const note = (message = "") => { status.textContent = message; status.hidden = !message; };
  const nameOf = asset => asset.filename?.split(/[\\/]/).at(-1) || `@${asset.handle}`;
  function paintPlayback() {
    for (const [control, asset] of playButtons) {
      const playing = playingKey === rowKey(asset) && player && !player.paused && !player.ended;
      const label = t(playing ? "Pause {file}" : "Play {file}", { file: nameOf(asset) });
      control.setAttribute("aria-label", label);
      control.setAttribute("aria-busy", String(playingKey === rowKey(asset) && Boolean(loading)));
      control.title = label;
      control.replaceChildren(icon(playing ? "pause" : "play", 14));
    }
  }
  function stop() {
    const prior = player;
    player = null; playingKey = "";
    loading?.abort(); loading = null;
    if (prior) {
      prior.pause(); prior.removeAttribute("src"); prior.load(); prior.remove();
    }
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    paintPlayback();
  }
  async function togglePlayback(asset) {
    if (!alive() || !isCastVoiceReference(asset) || missingProjectReference(asset.filename)) return;
    const key = rowKey(asset);
    if (playingKey === key && loading) { stop(); return; }
    if (player && playingKey === key && !player.paused) { player.pause(); return; }
    const trim = voiceTrim(asset);
    const seekToStart = audio => {
      if (!trim || !audio.readyState) return;
      const position = Math.min(trim.start, audio.duration);
      if (Number.isFinite(position) && (audio.currentTime < position || audio.currentTime >= trim.end)) audio.currentTime = position;
    };
    const showFailure = () => {
      stop();
      note(t("Preview unavailable. The file may be missing, or this browser may not support its format."));
    };
    if (!player || playingKey !== key) {
      stop();
      playingKey = key;
      note();
      let source = viewUrl(asset.filename);
      const owner = api.user;
      if (owner && owner !== "default" && asset.filename.startsWith("project-ref:")) {
        const request = new AbortController();
        loading = request; paintPlayback();
        try {
          const response = await fetch(source, { headers: { "comfy-user": owner }, signal: request.signal });
          if (!response.ok) throw Error(String(response.status));
          const blob = await response.blob();
          if (loading !== request) return;
          if (!alive() || api.user !== owner || missingProjectReference(asset.filename)) { stop(); return; }
          source = previewUrl = URL.createObjectURL(blob);
          loading = null;
        } catch {
          if (loading === request) {
            if (alive()) showFailure();
            else stop();
          }
          return;
        }
      }
      player = el("audio", { preload: "none", src: source });
      const audio = player;
      if (trim) {
        audio.addEventListener("loadedmetadata", () => seekToStart(audio));
        audio.addEventListener("timeupdate", () => {
          if (audio === player && audio.currentTime >= trim.end) audio.pause();
        });
      }
      mediaHost.appendChild(player);
      for (const event of ["play", "pause", "ended"]) player.addEventListener(event, paintPlayback);
      paintPlayback();
    }
    const current = player;
    const failed = () => {
      if (player !== current || !alive()) return;
      showFailure();
    };
    player.onerror = failed;
    note();
    seekToStart(current);
    current.play().catch(failed);
  }
  function close(restoreFocus = true) {
    if (closed) return;
    closed = true;
    lifetime.abort(); stop(); globalThis.removeEventListener?.("resize", resize);
    unmount(); onClose?.();
    if (restoreFocus && returnFocus?.isConnected) returnFocus.focus();
  }
  function remember(key, control) { controls.set(key, control); return control; }
  const button = (label, action, disabled = false) => el("button", {
    class: "mmc-cast-voice-pill", type: "button", text: t(label), onclick: action, disabled,
  });
  const dialog = el("div", { class: "mmc-modal mmc-cast-voice-dialog", role: "dialog",
    "aria-modal": true, "aria-label": t("Voice reference"), tabindex: -1,
    onkeydown: event => {
      if (event.key !== "Tab") return;
      const items = [...dialog.querySelectorAll("button:not(:disabled),input:not(:disabled)")]
        .filter(node => node.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    },
  }, [
    el("div", { class: "mmc-cast-voice-head" }, [
      el("strong", { text: t("Voice reference") }), el("span", { class: "mmc-cast-voice-owner", text: `@${subject.handle}` }),
      el("button", { class: "mmc-cast-voice-close", type: "button", "aria-label": t("Close"),
        onclick: () => close() }, [icon("close", 18)]),
    ]), body, status, mediaHost,
    el("div", { class: "mmc-cast-voice-foot" }, [
      el("span", { text: t("Changes are saved automatically.") }), button("Close", () => close()),
    ]),
  ]);
  const overlay = el("div", { class: "mmc-overlay mmc-cast-voice-overlay",
    onpointerdown: event => { if (event.target === overlay) close(); } }, [dialog]);

  async function change(action, focusKey, focusAsset = null) {
    if (!editable() || busy) return;
    busy = true; note(); render();
    try { await action(); }
    catch (error) { if (alive()) note(localizeDiagnostic(error)); }
    finally {
      busy = false;
      if (alive()) {
        const next = controls.get(render(focusAsset) ?? focusKey);
        if (next && !next.disabled) next.focus();
        else dialog.focus();
      }
    }
  }
  function render(focusAsset = null) {
    if (!alive()) { close(); return; }
    const prior = [...controls].find(([, node]) => node === document.activeElement)?.[0];
    controls.clear(); playButtons.clear();
    const voices = voiceOf(subject), present = getAssets().filter(isCastVoiceReference);
    const byHandle = new Map(present.map(asset => [asset.handle, asset]));
    // Old projects may still claim a missing handle. Leave it checked and removable.
    const active = new Set(voices);
    const hidden = new Set(subject.voice_hidden ?? []);
    const rows = [...voices.map(handle => byHandle.get(handle) ?? { handle }),
      ...present.filter(asset => !active.has(asset.handle) && !hidden.has(castVoiceAssetKey(asset)))];
    const attached = new Set(rows.map(asset => asset.filename));
    for (const asset of subject.voice_candidates ?? []) {
      if (isCastVoiceReference(asset) && !attached.has(asset.filename)) rows.push(asset);
    }
    const pageSize = Math.max(1, Math.min(7, Math.floor(((globalThis.innerHeight || 780) - 290) / 65)));
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    let focusIndex = focusAsset ? rows.findIndex(asset => rowKey(asset) === rowKey(focusAsset)) : -1;
    if (focusIndex < 0 && focusAsset?.filename) focusIndex = rows.findIndex(asset => asset.filename === focusAsset.filename);
    if (focusIndex >= 0) page = Math.floor(focusIndex / pageSize);
    page = Math.min(page, pages - 1);
    const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
    if (playingKey && !visible.some(asset => rowKey(asset) === playingKey)) stop();
    const mutable = editable() && !busy;
    const rowFor = asset => {
      const applied = active.has(asset.handle), valid = isCastVoiceReference(asset);
      const title = nameOf(asset), key = rowKey(asset);
      const trim = voiceTrim(asset);
      const apply = remember(key, el("input", { type: "checkbox", checked: applied,
        "aria-label": t("Apply {file} to this voice", { file: title }),
        onchange: event => {
          event.currentTarget.checked = applied;
          if (!mutable || (!applied && (!valid || missingProjectReference(asset.filename)
              || voices.length >= CAST_VOICE_LIMIT || (!asset.handle && !canApplyCandidate)))) return;
          return change(() => applied ? onRemove(asset.handle) : onSelect(asset, editable), key, applied ? null : asset);
        },
      }));
      const play = remember("play:" + key, el("button", { class: "mmc-cast-voice-play", type: "button",
        onclick: () => togglePlayback(asset) }));
      playButtons.set(play, asset);
      const removeLabel = t("Remove {name}", { name: title });
      const remove = onDelete && remember("remove:" + key, el("button", {
        class: "mmc-cast-voice-remove", type: "button", title: removeLabel, "aria-label": removeLabel,
        disabled: !mutable,
        onclick: () => change(() => onDelete(asset, editable, lifetime.signal), "remove:" + key),
      }, [icon("close", 14)]));
      const row = el("div", { class: `mmc-cast-voice-item${applied ? " selected" : ""}` }, [
        el("label", { class: "mmc-cast-voice-choice" }, [apply,
          el("span", { class: "mmc-cast-voice-file" }, [el("strong", { text: title, title: asset.filename || title }),
            !valid && el("span", { text: t("Voice reference unavailable") }),
            valid && muted(asset) && el("span", { text: t("This reference is muted.") }),
            valid && trim && el("span", { text: t("Configured range: {start}–{end} s", trim) }),
            valid && projectReferenceBadge(asset.filename),
          ]),
        ]), applied && el("span", { class: "mmc-cast-voice-applied", text: t("Applied") }), play, remove,
      ]);
      return watchProjectReferenceReadout(row, [asset.filename], () => {
        const missing = !valid || missingProjectReference(asset.filename);
        apply.disabled = !mutable || (!applied && (missing || voices.length >= CAST_VOICE_LIMIT
          || (!asset.handle && !canApplyCandidate)));
        play.disabled = missing;
        if (missing && playingKey === key) stop();
      });
    };
    const move = (direction, key) => { stop(); page += direction; render(); (controls.get(key)?.disabled ? dialog : controls.get(key))?.focus(); };
    body.replaceChildren(...[
      el("div", { class: "mmc-cast-voice-list-head" }, [
        el("strong", { role: "status", text: t("Applied {count}/{max}", { count: voices.length, max: CAST_VOICE_LIMIT }) }),
        onImport && remember("import", button(busy ? "Opening…" : "Choose audio or video…",
          () => change(() => onImport(editable, lifetime.signal), "import"), !mutable)),
      ]),
      !editable() && el("p", { class: "mmc-cast-voice-warning", text: t("This card is locked and cannot be edited.") }),
      el("div", { class: "mmc-cast-voice-list" }, visible.map(rowFor)),
      !rows.length && el("p", { class: "mmc-cast-voice-note", text: t("Choose an audio file or the sound from a video.") }),
      pages > 1 && el("div", { class: "mmc-cast-voice-pages" }, [
        remember("previous", button("Previous", () => move(-1, "previous"), page === 0)),
        el("span", { text: `${page + 1} / ${pages}` }),
        remember("next", button("Next", () => move(1, "next"), page + 1 >= pages)),
      ]),
    ].filter(Boolean));
    paintPlayback();
    if (prior && !controls.get(prior)?.disabled) controls.get(prior)?.focus();
    return focusIndex >= 0 ? rowKey(rows[focusIndex]) : null;
  }
  const resize = () => render();
  unmount = mountOverlay(overlay, close);
  note(); render(); dialog.focus();
  globalThis.addEventListener?.("resize", resize);
  return close;
}
