import { previewTransport, togglePlayerFullscreen } from "./preview-transport.js";
import { viewUrl } from "./api.js";
import { cardPreviewFraming, drawCardPreviewFrame } from "./card-preview.js";
import { el } from "./dom.js";
import { t } from "./i18n.js";
import { capturePreviewFrame } from "./preview-frame.js";

export function createAdoptedPlayer(clips, { onError = () => {}, onPosition = null, initialTime = 0, aspectRatio = null, initialVolume = 0, initialPlaying = false } = {}) {
  const rows = clips.filter(row => Number.isFinite(row.start) && row.start >= 0
    && Number.isFinite(row.duration) && row.duration > 0 && typeof row.filename === "string");
  if (!rows.length) return null;
  let length = 0;
  const offsets = rows.map(row => {
    const at = length;
    length += row.duration;
    return at;
  });
  let index = 0, active = 0, frame = 0, playing = initialPlaying, level = initialVolume, closed = false;
  let playAttempt = 0;
  let repeat = false, repeatFrom = 0;
  let gap = null;
  let wanted = 0;
  const videos = Array.from({ length: 2 }, () => el("video", {
    playsinline: true, preload: "auto", "aria-hidden": true,
  }));
  const loaded = [-1, -1];
  const sought = [null, null];
  const canvas = el("canvas", { class: "mmc-adopted-picture", "aria-hidden": true });
  const context = canvas.getContext("2d");
  const angle = document.createElement("canvas");
  const fixedAspect = Number.isFinite(aspectRatio) && aspectRatio > 0;
  const view = el("div", { class: "mmc-adopted-screen",
    style: fixedAspect ? { aspectRatio: String(aspectRatio) } : null }, [canvas]);
  const transport = previewTransport({ toggle: togglePlay, seek: seconds => {
    if (playing) setPlaying(false);
    seek(seconds);
  }, changeVolume: value => {
    level = value; volume(); transport.volume(level);
  }, fullscreen: () => togglePlayerFullscreen(root) });
  const { slider, marker } = transport;
  marker.hidden = false; transport.volume(level); transport.playing(playing);
  const root = el("div", { class: "mmc-adopted-player" }, [view, transport.root]);
  const volume = () => { videos[active].volume = level; videos[active].muted = !level || !rows[index].sound; };
  const refresh = (at) => {
    const seconds = Math.min(length, Math.max(0, at));
    transport.position(seconds, length);
    marker.textContent = t("Segment {n}", { n: rows[index].segment });
    const row = rows[index];
    onPosition?.({ segment: row.segment, offset: Math.min(row.sourceDuration ?? row.duration, row.duration, seconds - offsets[index]), seconds,
      ...(row.cycle === undefined ? {} : { cycle: row.cycle }) });
  };
  function draw(media) {
    if (!context || media.readyState < 2 || !media.videoWidth) return;
    const { turn, mirror, orientedWidth, orientedHeight, left, top, width, height } =
      cardPreviewFraming(rows[index].crop, media.videoWidth, media.videoHeight);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height;
      if (!fixedAspect) view.style.aspectRatio = `${width} / ${height}`;
    }
    if (!turn && !mirror) {
      context.drawImage(media, left, top, width, height, 0, 0, width, height);
      return;
    }
    if (angle.width !== orientedWidth || angle.height !== orientedHeight) {
      angle.width = orientedWidth; angle.height = orientedHeight;
    }
    const transform = angle.getContext("2d");
    transform.setTransform(1, 0, 0, 1, 0, 0);
    transform.translate(orientedWidth / 2, orientedHeight / 2);
    transform.scale(mirror.includes("h") ? -1 : 1, mirror.includes("v") ? -1 : 1);
    transform.rotate(turn * Math.PI / 180);
    transform.drawImage(media, -media.videoWidth / 2, -media.videoHeight / 2);
    context.drawImage(angle, left, top, width, height, 0, 0, width, height);
  }
  function setPlaying(value) {
    playAttempt++;
    playing = value;
    transport.playing(value);
    if (!value) videos[active].pause();
  }
  function tryPlay(media) {
    if (!playing || closed || media.readyState < 2) return;
    const attempt = ++playAttempt;
    media.play().then(() => {
      if (!playing || closed || media !== videos[active]) media.pause();
    }).catch(() => {
      // A seek can reuse this video element while its previous play request is still pending.
      if (attempt === playAttempt && media === videos[active] && !closed) setPlaying(false);
    });
  }
  function load(slot, at) {
    if (at < 0 || at >= rows.length || loaded[slot] === at) return;
    loaded[slot] = at;
    sought[slot] = null;
    videos[slot].muted = true;
    videos[slot].src = viewUrl(rows[at].filename);
    videos[slot].load();
  }
  function pick(at, offset = 0) {
    playAttempt++;
    if (gap) { gap.remove(); gap = null; canvas.hidden = false; }
    if (at !== index) {
      videos[active].pause();
      if (loaded[1 - active] === at) active = 1 - active;
    }
    index = at;
    wanted = Math.max(0, Math.min(offset, rows[index].duration));
    load(active, at);
    load(1 - active, at + 1);
    prepare(videos[active]);
    refresh(offsets[index] + wanted);
  }
  function prepare(media) {
    if (closed || media !== videos[active] || media.readyState < 1 || media.seeking) return;
    const target = rows[index].start + wanted;
    sought[active] = target;
    if (Math.abs(media.currentTime - target) > .012) media.currentTime = target;
    volume();
    if (!media.seeking) { draw(media); tryPlay(media); }
  }
  function seek(seconds) {
    let at = offsets.findLastIndex(offset => offset <= seconds);
    at = Math.max(0, at);
    pick(at, seconds - offsets[at]);
  }
  function seekSegment(segment, offset) {
    const at = rows.findIndex(row => row.segment === segment);
    if (at >= 0) { pick(at, offset); return; }
    setPlaying(false);
    if (!gap) {
      canvas.hidden = true;
      gap = el("span", { class: "mmc-reel-empty", role: "status", text: t("No ready video for this card.") });
      view.append(gap);
    }
    marker.textContent = t("Segment {n}", { n: segment });
  }
  function advance() {
    if (index + 1 < rows.length) pick(index + 1);
    else if (repeat) pick(repeatFrom);
    else { setPlaying(false); refresh(length); }
  }
  function tick() {
    if (closed) return;
    const media = videos[active], row = rows[index];
    if (!media.paused && !media.seeking) {
      draw(media);
      const elapsed = Math.max(0, media.currentTime - row.start);
      refresh(offsets[index] + elapsed);
      if (elapsed >= row.duration) advance();
    }
    frame = requestAnimationFrame(tick);
  }
  videos.forEach(media => {
    media.addEventListener("loadedmetadata", () => prepare(media));
    media.addEventListener("loadeddata", () => {
      if (media === videos[active] && !media.seeking) { draw(media); tryPlay(media); }
    });
    media.addEventListener("seeked", () => {
      if (media !== videos[active]) return;
      draw(media);
      const target = rows[index].start + wanted;
      if (sought[active] !== target) prepare(media);
      else tryPlay(media);
    });
    media.addEventListener("ended", () => { if (media === videos[active] && playing) advance(); });
    media.addEventListener("timeupdate", () => {
      if (media === videos[active] && playing && !media.seeking
          && media.currentTime >= rows[index].start + rows[index].duration) advance();
    });
    media.addEventListener("error", () => {
      if (media === videos[active] && !closed) { setPlaying(false); onError(rows[index].segment, rows[index].filename, media.error?.code); }
    });
  });
  function togglePlay() {
    if (playing) { setPlaying(false); return; }
    if (gap) seek(Number(slider.value));
    setPlaying(true);
    if (Number(slider.value) >= length - .005) seek(0);
    else tryPlay(videos[active]);
  }
  const pauseWhenHidden = () => { if (document.hidden) setPlaying(false); };
  document.addEventListener("visibilitychange", pauseWhenHidden);
  seek(Math.min(length, Math.max(0, initialTime)));
  frame = requestAnimationFrame(tick);
  return { root, seek, seekSegment, getVolume: () => level, segment: () => rows[index].segment, pause: () => setPlaying(false), setRepeat(value, start = 0) { repeat = value; repeatFrom = rows[start] ? start : 0; },
    isPlaying: () => playing, captureFrame(isCurrent) {
    const row = rows[index], media = videos[active];
    const current = () => !closed && media === videos[active] && row === rows[index] && isCurrent();
    setPlaying(false);
    if (gap || media.currentTime + .002 < row.start || media.currentTime > row.start + row.duration + .002) {
      throw new Error(t("could not read the frame"));
    }
    return capturePreviewFrame(media, {
      filename: row.filename, isCurrent: current,
      draw: target => drawCardPreviewFrame(target, media, row.crop),
    });
  }, destroy() {
    closed = true;
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", pauseWhenHidden);
    videos.forEach(media => { media.pause(); media.removeAttribute("src"); media.load(); });
  } };
}
