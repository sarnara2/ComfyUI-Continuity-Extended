import { t } from "./i18n.js";

export const VIDEO_HANDOFF_OPTIONS = [
  { value: "frames", label: "Frames",
    copy: "Use the closing frames of the previous video.",
    note: "Read the previous video's final frames and encode them again. Useful for saved or repaired footage." },
  { value: "latent", label: "Latent",
    copy: "Carry forward the data used to generate the previous video.",
    note: "Pass the previous generation's internal video data directly. A starting choice for ordinary clip continuation." },
  { value: "levelled", label: "Levelled latent",
    copy: "Carry forward video data with brightness and contrast matched to a reference shot.",
    note: "Pass internal video data with its tone matched to the first available generated reference. Useful when brightness or contrast drifts along a long chain." },
  { value: "masked", label: "Masked latent",
    copy: "Keep the inherited overlap fixed while making the next shot.",
    note: "Keep the inherited overlap fixed while generating what follows. The rest of the new clip remains free to move." },
  { value: "clown", label: "Clown seam · Beta",
    note: "Keep the overlap fixed and use an earlier card as a steady quality reference to reduce detail drift along the chain." },
];

export const TONE_OPTIONS = [
  { value: false, label: "Off",
    copy: "Keep the lighting as the new card generates it.",
    note: "Do not apply an additional boundary brightness or contrast correction. Start here for deliberate lighting changes or flashes." },
  { value: true, label: "On",
    copy: "Match brightness and contrast to the previous video during generation.",
    note: "Reduce a brightness or contrast jump in newly generated video. Earlier adopted video and audio stay unchanged; strong scene changes can skip correction." },
];

export const AUDIO_HANDOFF_OPTIONS = [
  { value: "pcm", label: "Existing audio path",
    copy: "Read the previous sound and encode it again.",
    note: "Read the previous sound as a waveform and encode it again. This also works when only a saved clip is available." },
  { value: "latent", label: "Direct audio latent",
    copy: "Reuse the previous sound's generation data when available.",
    note: "Pass available internal audio data directly to avoid another conversion. Saved clips and unavailable data use the waveform path." },
];

export const AUDIO_WINDOW_OPTIONS = [
  { value: false, label: "Follow video blend",
    copy: "Reference as much previous sound as the video blend.",
    note: "Reference as much previous sound as the video blend. This changes neither the video's duration nor where the sound joins." },
  { value: true, label: "Set separately",
    copy: "Choose how much previous sound to reference.",
    note: "Choose how far back to reference previous sound. The reference still ends at the same join; video timing stays unchanged." },
];

export const DIAGNOSTIC_OPTIONS = [
  { value: false, label: "Off",
    copy: "Skip audio measurements on this seam.",
    note: "Do not measure this seam. Existing audio and video choices stay unchanged." },
  { value: true, label: "On",
    copy: "Measure timing and volume changes where the sound joins.",
    note: "Measure audio delay, gradual timing drift and reliability in short windows during the next generation. This only reports the seam; it does not change the sound." },
];

export function videoSeamHelp(handoff, joinMatch) {
  const selected = VIDEO_HANDOFF_OPTIONS.find((row) => row.value === handoff) ?? VIDEO_HANDOFF_OPTIONS[1];
  const legacy = selected.value === "clown";
  const correction = joinMatch
    ? selected.value === "levelled"
      ? "When levelling is available, tone correction follows the same effective guide and only reduces the remaining jump."
      : "Tone correction compares the new clip with the actual previous output. It runs once after generation and keeps inherited frames and audio protected."
    : "Tone correction is off. Use it when an unintended brightness or contrast jump appears between clips under the same lighting.";
  return {
    title: t(joinMatch ? "{handoff} · tone correction on" : "{handoff} · tone correction off", {
      handoff: t(legacy ? "Legacy workflow compatibility" : selected.label),
    }),
    lines: [t(selected.note), t(correction), ...(legacy ? [] : [
      t("Latent modes fall back to frames when the data cannot be reused. For intentional lighting changes, start with Latent and tone correction off.")])],
    restrictions: [
      ...(legacy ? [t("Raylight and active H3 ControlNet guides are not supported.")] : []),
      ...(joinMatch ? [t("Tone correction requires an earlier generated source and a video blend longer than one frame.")] : []),
    ],
  };
}

export function audioSeamHelp(audioHandoff, audioFrames, diagnostics, { fps = 24, blendFrames = null } = {}) {
  const selected = AUDIO_HANDOFF_OPTIONS.find((row) => row.value === audioHandoff) ?? AUDIO_HANDOFF_OPTIONS[0];
  const separate = Number(audioFrames) > 0;
  const frames = separate ? Number(audioFrames) : Number(blendFrames);
  const rate = Number(fps) > 0 ? Number(fps) : 24;
  const length = frames > 0
    ? t(separate
      ? "Reference the previous {frames} frames of sound (about {seconds} s), ending at the join. Video timing stays unchanged."
      : "Follow the {frames}-frame video blend (about {seconds} s of previous sound). Video timing stays unchanged.",
    { frames, seconds: (frames / rate).toFixed(2) })
    : t("The sound reference follows the video blend. Only the available source sound is used; video timing stays unchanged.");
  return {
    title: t("Selected audio settings"),
    lines: [t(selected.note), length,
      t(diagnostics
        ? "Diagnostics are on: compare short sound windows and show delay, timing drift and reliability. Open the report details for the measurements. Sound stays unchanged."
        : "Diagnostics are off. Enabling them adds a measurement report, not an audio correction.")],
  };
}
