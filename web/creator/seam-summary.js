import * as S from "./state.js";
import { t } from "./i18n.js";
import { rulesFor } from "./canvas.js";
import { clownUnavailable, toneActivationPlan } from "./seam-activation.js";
import { VIDEO_HANDOFF_OPTIONS, AUDIO_HANDOFF_OPTIONS, TONE_OPTIONS, DIAGNOSTIC_OPTIONS } from "./seam-help.js";

const VIDEO_NAMES = { frames: "Frames", latent: "Latent", levelled: "Levelled", masked: "Masked", clown: "Legacy workflow compatibility" };

/** Show the card's saved choices; eligibility does not erase an enabled choice. */
export function seamSummary(piece, segment, { fallbackHandoff = "latent" } = {}) {
  const index = piece?.segments?.indexOf(segment) ?? -1;
  if (index < 0 || S.isClip(segment) || !S.canDo(piece, "seam_options")) return [];
  const preferences = S.seamPreferences(segment);
  const handoff = preferences.video_handoff ?? S.defaultSeamHandoff(null, fallbackHandoff);
  const pass = S.passOf(piece, index);
  const scopeProblem = index === 0 ? "The first segment has no earlier source."
    : pass?.start !== index ? "This card is inside a merged generation. Use the seam settings on the first card of that pass." : "";
  const guide = S.alignedGuideSeam(piece, index);
  const video = !scopeProblem && !guide && S.continues(segment);
  const audio = !scopeProblem && S.continuesAudio(segment);
  const blendFrames = scopeProblem ? 0 : S.pictureSeamFrames(piece, index, guide);
  const blend = blendFrames > 1;
  const fps = rulesFor(S.pieceFamily(piece)).fps;
  const duration = frames => t("{s} s", { s: (frames / fps).toFixed(2) });
  const row = (key, label, value, enabled, problem, help) => ({
    key, label: t(label),
    value: enabled && problem ? t("{value} · waiting", { value }) : value,
    title: [t(help), ...(enabled && problem ? [t(problem)] : [])].join(" "),
    status: !enabled ? "off" : problem ? "waiting" : "active",
  });
  const videoProblem = scopeProblem || (!video ? "Enable picture continuation on this seam first."
    : handoff === "clown" ? clownUnavailable(piece, segment) : "");
  const audioProblem = scopeProblem || (!audio ? "Enable sound continuation on this seam first." : "");
  const tonePlan = preferences.join_match ? toneActivationPlan(piece, segment, { handoff }) : null;
  const toneProblem = tonePlan?.problem || (tonePlan?.needsConfirmation
    ? "Choose On to enable video continuation and a valid blend together." : "");
  const windowProblem = audioProblem || (preferences.audio_frames && !blend
    ? "Select a video blend longer than one frame." : "");
  const windowValue = preferences.audio_frames
    ? t("Custom · {duration}", { duration: duration(preferences.audio_frames) })
    : blend ? t("Blend · {duration}", { duration: duration(blendFrames) }) : t("Follow blend");
  const boolValue = enabled => t(enabled ? "Enabled" : "Disabled");
  const rows = [
    row("video", "Video handoff", t(VIDEO_NAMES[handoff]), true, videoProblem,
      VIDEO_HANDOFF_OPTIONS.find(option => option.value === handoff).note),
    row("tone", "Brightness/contrast", boolValue(preferences.join_match), preferences.join_match, toneProblem,
      TONE_OPTIONS.find(option => option.value === preferences.join_match).note),
    row("audio", "Audio handoff", t(preferences.audio_handoff === "latent" ? "Direct latent" : "Existing audio path"), true, audioProblem,
      AUDIO_HANDOFF_OPTIONS.find(option => option.value === preferences.audio_handoff).note),
    row("audio_length", "Audio window", windowValue, true, windowProblem,
      "Change only how much previous sound is referenced. Video blend length and the aligned end time stay the same."),
    row("diagnostics", "Diagnostics", boolValue(preferences.diagnostics), preferences.diagnostics,
      scopeProblem || (!video && !audio ? "Enable picture or sound continuation on this seam first." : ""),
      DIAGNOSTIC_OPTIONS.find(option => option.value === preferences.diagnostics).note),
  ];
  if (segment.geiru_keystone === true) {
    const problem = scopeProblem || (!video ? "Enable picture continuation on this seam first."
      : handoff !== "masked" ? "Geiru needs masked handoff."
      : !blend ? "Select a video blend longer than one frame." : "");
    rows.splice(2, 0, row("keystone", "Geiru quality retention", t("Enabled"), true, problem,
      "The renderer checks latent availability."));
  }
  if (handoff === "clown") {
    const source = preferences.clown_source;
    const previous = source === S.CLOWN_PREVIOUS;
    const position = piece.segments.findIndex(card => card.card_id === source && !S.isClip(card));
    const missing = source && !previous && (position < 0 || position >= index);
    const preceding = previous ? S.passOf(piece, (pass?.start ?? index) - 1)?.segments[0] : null;
    const unavailablePrevious = previous && (!preceding || (S.isHeld(preceding) && !S.isKept(preceding)));
    const explicit = source && !previous && !missing ? S.passOf(piece, position)?.segments[0] : null;
    const unavailableExplicit = explicit && S.isHeld(explicit) && !S.isKept(explicit);
    const problem = videoProblem || (missing || unavailableExplicit ? "Selected baseline card is unavailable"
      : unavailablePrevious ? "The immediately preceding card has no video for the Clown baseline. Generate it or keep its take first." : "");
    rows.push(row("baseline", "Baseline", missing ? t("Unavailable") : previous ? t("Previous")
      : source ? t("Segment {n}", { n: position + 1 }) : t("Auto"), true, problem,
      previous ? "Immediately preceding card"
        : source ? "Legacy baseline card" : "Automatic · earliest compatible output"));
  }
  return rows;
}
