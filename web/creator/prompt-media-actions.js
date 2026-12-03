import { t } from "./i18n.js";
import * as S from "./state.js";

export const promptMediaFields = {
  register_reference: ["attachment_id", "role", "audio_track", "description"],
  register_cast: ["attachment_id", "cast_handle", "name", "description"],
  register_voice: ["attachment_id", "cast_handle"],
};

function attachmentFor(draft, action) {
  const { project_id, attachments } = draft.context;
  const attachment = attachments?.find(row => row.id === action.attachment_id);
  const prefix = `project-ref:${project_id}/`;
  if (!attachment || !project_id || typeof attachment.path !== "string" || !attachment.path.startsWith(prefix)
      || !/^[0-9a-f]{64}\/[^/\\\x00-\x1f]+$/.test(attachment.path.slice(prefix.length))
      || !["image", "video", "audio"].includes(attachment.kind)) {
    throw new Error(t("The attachment is no longer available in this project."));
  }
  return attachment;
}

function invalidSettings() {
  throw new Error(t("The requested registration does not match this file."));
}

function alreadyRegistered() {
  throw new Error(t("This file is already registered here."));
}

function createAsset(timeline, attachment, owner, track) {
  return {
    handle: S.nextPoolHandle(timeline, owner),
    kind: attachment.kind,
    role: "reference",
    reference_owner: owner,
    filename: attachment.path,
    ref_size: "max",
    ...(attachment.kind === "video" ? { track: S.trackFor({ path: attachment.path, track }) } : {}),
  };
}

function checkKinds(timeline, asset) {
  if (!S.takesKind(timeline, S.scopeKind(asset))
      || (asset.track === "picture+sound" && !S.takesKind(timeline, "audio"))) invalidSettings();
}

function registerReference(timeline, action, attachment) {
  if ((action.audio_track !== undefined && (attachment.kind !== "video" || !S.TRACKS.includes(action.audio_track)))
      || (action.description !== undefined && typeof action.description !== "string")) invalidSettings();
  const asset = createAsset(timeline, attachment, "project", action.audio_track);
  checkKinds(timeline, asset);
  if (action.role !== undefined && !S.takeOptions(asset).includes(action.role)) invalidSettings();
  if (timeline.assets.some(row => row.filename === asset.filename && row.kind === asset.kind
      && row.reference_owner !== "cast" && !row.crop && !row.trim && !row.panels?.length
      && (asset.kind !== "video" || S.trackFor(row) === asset.track)
      && S.takes(row) === (action.role ?? "full"))) alreadyRegistered();
  if (action.role && action.role !== "full") asset.takes = action.role;
  if (action.description?.trim()) asset.description = action.description.trim();
  timeline.assets.push(asset);
}

function registerCast(timeline, action, attachment) {
  const handle = action.cast_handle;
  if (attachment.kind !== "image" || !S.SUBJECT_HANDLE_RE.test(handle ?? "")
      || typeof action.name !== "string" || !action.name.trim()
      || (action.description !== undefined && typeof action.description !== "string")) invalidSettings();
  if (timeline.subjects.some(subject => subject.handle === handle)) {
    throw new Error(t("That cast handle is already in use."));
  }
  const asset = createAsset(timeline, attachment, "cast");
  checkKinds(timeline, asset);
  asset.takes = "person";
  timeline.assets.push(asset);
  timeline.subjects.push(S.seedSubject({ handle, takes: "person", from: [asset.handle],
    description: action.description?.trim() || action.name.trim() }));
}

function registerVoice(timeline, action, attachment) {
  const subject = timeline.subjects.find(row => row.handle === action.cast_handle);
  if (!subject || !["audio", "video"].includes(attachment.kind)) invalidSettings();
  const asset = createAsset(timeline, attachment, "cast", "sound");
  checkKinds(timeline, asset);
  asset.takes = "voice";
  const voices = S.voiceOf(subject);
  const assets = S.castAssets(timeline);
  if (assets.some(row => voices.includes(row.handle) && row.filename === asset.filename
      && S.scopeKind(row) === "audio" && !row.trim)) alreadyRegistered();
  if (!S.voiceCapacity(subject).filesLeft) {
    throw new Error(t("Up to {max} voice references can be registered for one cast member.", { max: S.CAST_VOICE_LIMIT }));
  }
  if (timeline.segments.length === 1 && !S.isClip(timeline.segments[0])) {
    const slots = S.capacity(timeline.segments[0], "audio", timeline);
    if (!S.voiceCapacity(subject, slots).filesLeft) {
      throw new Error(t("Not enough audio reference slots remain. Remove a reference and try again."));
    }
  }
  timeline.assets.push(asset);
  subject.voice = S.voiceValue([...voices, asset.handle]);
}

export function preparePromptMediaActions(timeline, draft, actions) {
  // Voice may be approved with its new cast member even when the draft listed it first.
  for (const [type, register] of [["register_reference", registerReference], ["register_cast", registerCast],
    ["register_voice", registerVoice]]) {
    for (const action of actions.filter(row => row.type === type)) {
      register(timeline, action, attachmentFor(draft, action));
    }
  }
}

export function putPromptMediaActions(timeline, next, actions) {
  if (!actions.some(row => Object.hasOwn(promptMediaFields, row.type))) return;
  timeline.assets.push(...next.assets.slice(timeline.assets.length));
  for (const action of actions.filter(row => row.type === "register_cast")) {
    timeline.subjects.push(next.subjects.find(subject => subject.handle === action.cast_handle));
  }
  for (const action of actions.filter(row => row.type === "register_voice")) {
    const target = timeline.subjects.find(subject => subject.handle === action.cast_handle);
    target.voice = next.subjects.find(subject => subject.handle === action.cast_handle).voice;
  }
}
