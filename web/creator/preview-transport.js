import { el, icon } from "./dom.js";
import { t } from "./i18n.js";

const clock = seconds => {
  const whole = Math.floor(Number.isFinite(seconds) ? Math.max(0, seconds) : 0);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** The same keyboard-operable controls for a clip sequence and a single movie. */
export function previewTransport({ toggle, seek, changeVolume, fullscreen, unmuteVolume = 1, hasAudio = true }) {
  const button = (className, label, glyph, click) => el("button", {
    type: "button", class: className, "aria-label": t(label), title: t(label), onclick: click,
  }, [icon(glyph, 15)]);
  const play = button("mmc-adopted-play", "Play", "play", toggle);
  const slider = el("input", { class: "mmc-adopted-slider", type: "range", min: 0, max: 0,
    step: ".001", value: 0, "aria-label": t("Preview position"), oninput: e => seek(Number(e.target.value)) });
  const time = el("span", { class: "mmc-adopted-clock" });
  const marker = el("span", { class: "mmc-adopted-segment", hidden: true });
  let level = 1, last = unmuteVolume;
  const mute = button("mmc-adopted-mute", "Mute", "volume", () => changeVolume(level ? 0 : last));
  const volume = el("input", { type: "range", min: 0, max: 1, step: ".01", value: 1,
    "aria-label": t("Preview volume"), oninput: e => changeVolume(Number(e.target.value)) });
  mute.disabled = volume.disabled = !hasAudio;
  const expand = button("mmc-adopted-expand", "Fullscreen", "expand", fullscreen);
  const root = el("div", { class: "mmc-adopted-transport" }, [play, slider, time,
    el("div", { class: "mmc-adopted-audio" }, [mute, volume]), expand, marker]);
  return { root, slider, marker, playButton: play,
    position(value, duration) {
      slider.disabled = !(Number.isFinite(duration) && duration > 0);
      slider.max = slider.disabled ? "0" : String(duration);
      slider.value = String(Number.isFinite(value) ? value : 0);
      time.textContent = clock(value) + " / " + clock(duration);
      slider.setAttribute("aria-valuetext", time.textContent);
    },
    playing(value) {
      const label = t(value ? "Pause" : "Play");
      play.title = label; play.setAttribute("aria-label", label);
      play.replaceChildren(icon(value ? "pause" : "play", 15));
    },
    volume(value) {
      level = value;
      if (level > 0) last = level;
      volume.value = String(level);
      const label = t(level ? "Mute" : "Unmute");
      mute.title = label; mute.setAttribute("aria-label", label);
      mute.setAttribute("aria-pressed", String(!level));
      mute.replaceChildren(icon(level ? "audio" : "mute", 15));
    },
  };
}

export function togglePlayerFullscreen(root) {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else root.requestFullscreen?.().catch(() => {});
}

export function moviePlayer(media) {
  const play = () => {
    if (media.paused) media.play().catch(() => {});
    else media.pause();
  };
  const transport = previewTransport({ toggle: play,
    seek: time => { if (media.readyState >= 1) media.currentTime = time; },
    changeVolume: volume => { media.volume = volume; media.muted = !volume; },
    fullscreen: () => togglePlayerFullscreen(root),
  });
  media.controls = false;
  const screen = el("div", { class: "mmc-adopted-screen", ondblclick: () => togglePlayerFullscreen(root) }, [media]);
  const root = el("div", { class: "mmc-adopted-player" }, [screen, transport.root]);
  const position = () => transport.position(media.currentTime, media.duration);
  const volume = () => transport.volume(media.muted ? 0 : media.volume);
  for (const event of ["timeupdate", "durationchange", "loadedmetadata", "seeking"]) media.addEventListener(event, position);
  for (const event of ["pause", "play", "ended"]) media.addEventListener(event, () => transport.playing(!media.paused && !media.ended));
  media.addEventListener("volumechange", volume);
  media.addEventListener("click", play);
  position(); volume();
  return root;
}
