import { hasUiWording, t } from "./i18n.js";
import { SERVER_DIAGNOSTICS } from "./server-error-catalog.js";
import { el, icon, mountOverlay } from "./dom.js";

const IO_HINTS = {
  storage_disk_full: "There is not enough disk space. Free space in the destination and try again.",
  storage_permission_denied: "Access was denied. Check the file or folder permissions and try again.",
  storage_file_missing: "The file or folder could not be found. Check its location and try again.",
  project_missing: "The file or folder could not be found. Check its location and try again.",
  project_reference_missing: "The file or folder could not be found. Check its location and try again.",
  project_connection_failed: "Could not connect to the server. Check the connection and try again.",
  project_revision_conflict: "Another window saved a different version. Use the recovery options to keep your edits.",
};

const PROJECT_REMOVAL_HINTS = {
  project_removal_in_use: [
    "Could not delete this project because “{project}” uses its files. Check the references or remove this project from the list only.",
    "Could not delete this project because its files are used elsewhere. Check the references or remove this project from the list only.",
  ],
  project_removal_unverified: [
    "Could not delete this project because file use by “{project}” could not be checked. See the error details or remove this project from the list only.",
    "Could not delete this project because file use could not be checked. See the error details or remove this project from the list only.",
  ],
  project_removal_nested: [
    "Could not delete this project because its folder contains “{project}”. Remove this project from the list only to keep the folder.",
    "Could not delete this project because its folder contains another registered project. Remove this project from the list only to keep the folder.",
  ],
};

const rawMessage = value => value == null ? "" : String(value?.message ?? value).trim();

function ioHint(value) {
  if (Object.hasOwn(IO_HINTS, value?.code)) return t(IO_HINTS[value.code]);
  if (value?.name === "QuotaExceededError") return t("Browser storage is full. Free browser storage before saving again.");
  if (value?.name === "SecurityError") return t("Browser storage is blocked. Allow storage for this site and try again.");
  if (value?.name === "NetworkError" || /^(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)$/i.test(rawMessage(value))) {
    return t(IO_HINTS.project_connection_failed);
  }
  if (value?.status === 401 || value?.status === 403 && value?.code !== "project_local_only") return t(IO_HINTS.storage_permission_denied);
  if (value?.status === 507) return t(IO_HINTS.storage_disk_full);
  const message = rawMessage(value);
  // Browser jobs and older endpoints can carry a real OS error only as text.
  // Accept explicit errno/WinError markers and standard messages, never
  // throttle, decoding, GPU OOM, missing-model or arbitrary HTTP errors.
  if (/\[(?:Errno (?:28|122)|WinError (?:39|112))\]|^No space left on device\.?$|^Disk quota exceeded\.?$/i.test(message)) {
    return t(IO_HINTS.storage_disk_full);
  }
  if (/\[(?:Errno (?:1|13|30)|WinError (?:5|19))\]|^Permission denied\.?$/i.test(message)) {
    return t(IO_HINTS.storage_permission_denied);
  }
  if (/\[(?:Errno 2|WinError (?:2|3))\]|^No such file or directory\.?$/i.test(message)) {
    return t(IO_HINTS.storage_file_missing);
  }
  return "";
}

// Compiler diagnostics are English protocol text today. Translate only where
// they are shown: the raw response still drives recovery decisions, and the
// compiled prompt itself must remain exactly what the model will receive.
// Anchored templates leave filenames, handles and unknown third-party errors
// intact. This is deliberately not a translator for arbitrary prompt prose.
const RULES = [
  [/^(?:ERROR:\s*)?Could not detect model type of:[^\r\n]+(?:\r?\n[\s\S]*)?$/,
    "ComfyUI could not identify the model type. Check that the selected loader supports this model file.", []],
  [/^Card (\d+) needs an uncropped native H3 take for joint upscale\.$/,
    "Card {n} needs an uncropped native H3 take for joint upscale.", ["n"]],
  [/^The adopted take for card (\d+) is missing from Continuity output\.$/,
    "The adopted take for card {n} is missing from Continuity output.", ["n"]],
  [/^Card (\d+) needs a matching full H3 take cache\.$/,
    "Card {n} needs a matching full H3 take cache.", ["n"]],
  [/^Card (\d+)'s trim is outside its saved take\.$/,
    "Card {n}'s trim is outside its saved take.", ["n"]],
  [/^Expression for (@[A-Za-z][A-Za-z0-9_]*) lasts (\d+(?:\.\d+)?) seconds, but the card is (\d+(?:\.\d+)?) seconds\.$/,
    "Expression for {actor} lasts {total} seconds, but the card is {duration} seconds.", ["actor", "total", "duration"]],
  [/^VSA gate file contains duplicate weights for block (\d+)\.$/,
    "VSA gate file contains duplicate weights for block {block}.", ["block"]],
  [/^VSA gate block (\d+) must contain a floating-point weight matrix\.$/,
    "VSA gate block {block} must contain a floating-point weight matrix.", ["block"]],
  [/^VSA needs one trained gate per H3 block \((\d+) total\)\. Missing blocks: (.*); unexpected blocks: (.*)\. Select a compatible VSA gate file, not a regular turbo LoRA\.$/,
    "VSA needs one trained gate per H3 block ({count} total). Missing blocks: {missing}; unexpected blocks: {extra}. Select a compatible VSA gate file, not a regular turbo LoRA.", ["count", "missing", "extra"]],
  [/^VSA gate block (\d+) has shape (.*), expected (.*)\.$/,
    "VSA gate block {block} has shape {actual}, expected {expected}.", ["block", "actual", "expected"]],
  [/^VSA dense block indices must be between 0 and (\d+)\.$/,
    "VSA dense block indices must be between 0 and {max}.", ["max"]],
  [/^VSA's checkpoint gate for block (\d+) has an incompatible shape\.$/,
    "VSA's checkpoint gate for block {block} has an incompatible shape.", ["block"]],
  [/^every card on this strip is held with nothing to play, so there is nothing to render — put one back in the render to shoot it$/,
    "All cards are locked and have no video to play. Unlock a card to render it.", []],
  [/^The field refers to (.+), which is not attached — edit it out before queueing$/,
    "This field refers to {handles}, which are not attached. Remove or attach them before generating.", ["handles"]],
  [/^The field writes (.+), which no attached asset will be given$/,
    "This field uses {labels}, which do not correspond to an attached reference.", ["labels"]],
  [/^the field quotes "([\s\S]+)" and the rewrite never writes it$/,
    "The rewrite omitted quoted text: \"{span}\".", ["span"]],
  [/^the field leaves ([\s\S]+) to the seed and the rewrite no longer offers that choice$/,
    "The rewrite removed the seed variation {variation}.", ["variation"]],
  [/^(\d+) attached files were not shown to the model \(limit (\d+)\)$/,
    "{count} attached files were not shown to the refiner (limit {limit}).", ["count", "limit"]],
  [/^(@[^\s]+): a subject needs something behind it — a picture or a clip to be built out of, a description of what they look like, a feature of theirs, a LoRA with a trigger word, or the person they stand in for$/,
    "{subject} has no reference or description yet. Attach a picture or video, describe the subject, add a feature or a LoRA trigger word, or select the person to replace.", ["subject"]],
  [/^(@[^\s]+) walks on here, and their reference files are not attached to this shot — enable or attach one of them again, or describe what they look like, or take the name out of this shot's prompt$/,
    "{subject} is mentioned in this segment, but its reference files are not attached. Enable or attach a reference, describe the subject, or remove the handle from this segment's prompt.", ["subject"]],
  [/^(@[^\s]+) walks on here, and every picture they are built out of waits for a word this shot does not say \((.*)\) — write one of them, or take the words off one of their pictures, or describe them$/,
    "{subject}'s reference files require a trigger word ({words}) that is missing from this segment. Add a trigger word, remove the file's trigger condition, or describe the subject.", ["subject", "words"]],
  [/^(@[^\s]+) is sent as words alone to this family, and there are none — describe them, or send their pictures$/,
    "{subject} is sent as text only, but has no description. Describe the subject or send its images.", ["subject"]],
  [/^(@[^\s]+) is both a subject and an attached file — one `@` means one thing, so rename one of them$/,
    "{handle} is used for both a cast member and a reference file. Rename one handle.", ["handle"]],
  [/^(@[^\s]+) is also a file's handle — one @ means one thing$/,
    "{handle} is used for both a cast member and a reference file. Rename one handle.", ["handle"]],
  [/^two subjects are both called (@[^\s]+)$/,
    "Two cast members share the handle {handle}. Rename one of them.", ["handle"]],
  [/^(@[^\s]+) is built out of (@[^\s]+), which is another subject — a subject is built out of files$/,
    "{subject} uses {source}, which is another cast member. Choose a reference file instead.", ["subject", "source"]],
  [/^(@[^\s]+) is built out of (@[^\s]+), which is not attached to this generation$/,
    "{subject} uses {source}, but that reference file is not attached to this generation.", ["subject", "source"]],
  [/^built out of (.+), which is not attached here$/,
    "References {handles} are not attached here. Attach them or remove their cast links.", ["handles"]],
  [/^(@[^\s]+) is this shot's (start|end) frame — a moment of the video being made, not a reference they are made of$/,
    "{handle} is this segment's {frame} frame. Use an ordinary reference file for the cast member.", ["handle", "frame"], ["frame"]],
  [/^(@[^\s]+) is built out of (@[^\s]+), which is a (.+) — a keyframe is a fact about one moment of the target video, not a reference somebody is made of$/,
    "{subject} uses {source} as a reference, but its role is {role}. Choose a reference file instead of a keyframe.", ["subject", "source", "role"], ["role"]],
  [/^(@[^\s]+)'s voice is (@[^\s]+), which is a (.+) — a voice reference is audio$/,
    "{subject}'s voice uses {source}, but its type is {kind}. Choose an audio reference.", ["subject", "source", "kind"], ["kind"]],
  [/^(@[^\s]+) takes its (motion|place) from (@[^\s]+), which is not attached to this generation$/,
    "{subject} gets its {purpose} from {source}, but that reference is not attached to this generation.", ["subject", "purpose", "source"], ["purpose"]],
  [/^(@[^\s]+) takes its (motion|place) from (@[^\s]+), which is not (a reference video|a reference picture or video)$/,
    "{subject} gets its {purpose} from {source}. Choose {wanted}.", ["subject", "purpose", "source", "wanted"], ["purpose", "wanted"]],
  [/^(.+) references (.+) but no such asset is attached$/,
    "{field} references {handles}, but those reference files are not attached.", ["field", "handles"]],
  [/^(.+) references (.+) but (?:it is muted — unmute it to send the picture, or take the mention out to render without it|they are muted — unmute them to send the pictures, or take the mentions out to render without them)$/,
    "References {handles} are muted. Enable them to send the files, or remove their handles from {field}.", ["field", "handles"]],
  [/^(.+): no filename$/,
    "{handle} has no reference filename.", ["handle"]],
  [/^(.+): ref_size must be 'match' or 'max'$/,
    "{handle}: reference size must be match or max.", ["handle"]],
  [/^(.+) is not in the input folder any more$/,
    "{filename} is no longer in the input folder.", ["filename"]],
  [/^The usage rule for (.+) mentions (.+), but \2 is not cited in this shot\. Cite \2 in a segment field to send that reference\.$/,
    "The usage rule for {subject} mentions {handle}, but this segment does not use that reference. Add {handle} to a segment field to send it.", ["subject", "handle"]],
  [/^Replacement reference (.+) was captured from an earlier file attached as (.+)\. Re-capture it to identify the target in the current video; its original capture is unchanged\.$/,
    "Replacement reference {handle} was captured from an earlier file at {source}. Capture it again to identify the target in the current video.", ["handle", "source"]],
  [/^The source video for replacement reference (.+) is not attached here\. Attach the source or re-capture the replacement target\.$/,
    "The source video for replacement reference {handle} is not attached here. Attach the source or capture the replacement target again.", ["handle"]],
  [/^Replacement reference (.+) is outside the current trim of (.+)\. Re-capture a frame inside the selected portion\.$/,
    "Replacement reference {handle} is outside the current trim of {source}. Capture a frame inside the selected range.", ["handle", "source"]],
];

const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Match only diagnostic sentences declared by this node. Captured filenames,
// handles, numbers and unknown provider details remain literal text.
const catalogRules = SERVER_DIAGNOSTICS.map(({ template, translate = [] }) => {
  const names = [];
  const parts = template.split(/(\{value\d+\})/g);
  const expression = parts.map(part => {
    const slot = /^\{(value\d+)\}$/.exec(part);
    if (!slot) return escapePattern(part);
    names.push(slot[1]);
    return "([\\s\\S]*?)";
  }).join("");
  return { template, names, translate, pattern: new RegExp(`^${expression}$`),
    prefix: parts[0], suffix: parts[parts.length - 1],
    specificity: parts.filter(part => !/^\{value\d+\}$/.test(part)).join("").length };
}).sort((a, b) => b.specificity - a.specificity);

function localized(text, depth) {
  const direct = t(text);
  if (direct !== text) return direct;
  const techniqueScope = depth < 8 && /^Shot (\d+) (The refiner changed or dropped a protected Technique chip\. This field's original text was kept\.)$/.exec(text);
  if (techniqueScope) return t("shot {number}: {message}", {
    number: techniqueScope[1], message: localized(techniqueScope[2], depth + 1),
  });
  // Merged and individual passes can each add a scope prefix. Bound recursion
  // in case a third-party exception contains an unusually long nested chain.
  const prefix = depth < 8 && /^(segment|shot) (\d+): ([\s\S]+)$/i.exec(text);
  if (prefix) return t(prefix[1].toLowerCase() === "segment" ? "segment {number}: {message}" : "shot {number}: {message}", {
    number: prefix[2], message: localized(prefix[3], depth + 1),
  });
  const field = depth < 8 && /^The (prompt|summary|retention_analysis|soundscape|music|global_prompt|overall_soundscape|non_diegetic_music) ([\s\S]+)$/.exec(text);
  if (field) return t("{name}: {error}", {
    name: field[1], error: localized(field[2], depth + 1),
  });
  for (const [pattern, key, names, translated = []] of RULES) {
    const match = pattern.exec(text);
    if (!match) continue;
    const params = Object.fromEntries(names.map((name, index) => [name,
      translated.includes(name) ? t(match[index + 1]) : match[index + 1]]));
    return t(key, params);
  }
  const owner = depth < 8 && /^(The field|The rewrite) ([\s\S]+)$/.exec(text);
  if (owner) {
    const message = localized(owner[2], depth + 1);
    if (message !== owner[2]) return t(`${owner[1]} {value1}`, { value1: message });
  }
  for (const { template, names, translate, pattern, prefix, suffix } of catalogRules) {
    if (!text.startsWith(prefix) || !text.endsWith(suffix)) continue;
    const match = pattern.exec(text);
    if (!match) continue;
    const params = Object.fromEntries(names.map((name, index) => [name,
      depth < 8 && translate.includes(name)
        ? localized(match[index + 1].trim(), depth + 1) : match[index + 1]]));
    return t(template, params);
  }
  const exception = depth < 8 && /^((?:[A-Za-z_]\w*)?(?:Error|Exception)):\s*([\s\S]+)$/.exec(text);
  if (exception) return `${exception[1]}: ${localized(exception[2], depth + 1)}`;
  if (depth < 8 && /\r?\n/.test(text)) {
    return text.split(/(\r?\n)/).map(line => {
      if (!line || /^\r?\n$/.test(line)) return line;
      const [, before, content, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(line);
      return before + localized(content, depth + 1) + after;
    }).join("");
  }
  return text;
}

/** Display a known compiler/UI diagnostic in the current locale. */
export function localizeDiagnostic(value) {
  // ComfyUI execution errors can end in a newline. Normalize only this display
  // diagnostic, so exact locale keys still match; prompt text never comes here.
  return ioHint(value) || localized(rawMessage(value), 0);
}

/** Keep confirmed causes separate from the name of the failed action. */
export function diagnosticMessage(error, action = "The operation failed.", { known = "", includeAction = false } = {}) {
  if (error?.projectSaveFailure) return rawMessage(error);
  if (Object.hasOwn(PROJECT_REMOVAL_HINTS, error?.code)) {
    const [named, unnamed] = PROJECT_REMOVAL_HINTS[error.code];
    const project = typeof error.blockingProject === "string" ? error.blockingProject.trim() : "";
    if (project) return t(named, { project });
    let document = "";
    if (typeof error.blockingWorkflow === "string" && error.blockingWorkflow) {
      document = t("Saved workflow · {name}", { name: error.blockingWorkflow });
    } else if (typeof error.blockingPreset === "string" && error.blockingPreset) {
      document = t("Saved preset · {name}", { name: error.blockingPreset });
    }
    return [t(unnamed), document].filter(Boolean).join(" ");
  }
  const hint = ioHint(error);
  if (hint) return [t(action), hint].filter(Boolean).join(" · ");
  const raw = error?.detail ?? rawMessage(error);
  const translated = known || localized(raw, 0);
  if (!translated || translated === raw && !hasUiWording(raw)) return t(action) || translated;
  return includeAction && action && translated !== t(action) ? `${t(action)} · ${translated}` : translated;
}

/** Use the existing status region. Keep technical text available on demand. */
export function renderDiagnostic(node, error, { action, message, known } = {}) {
  const visible = message ?? diagnosticMessage(error, action, { known });
  node.textContent = visible;
  const original = error?.projectSaveFailure ? error.cause : error;
  const raw = original?.detail || rawMessage(original);
  const browser = rawMessage(original?.browserError);
  const detail = [...new Set([raw, browser].filter(Boolean))].join("\n");
  if (!detail || detail === visible) return node;
  const label = t("Error details");
  const trigger = el("button", { class: "mmc-diagnostic-trigger", type: "button", title: label,
    "aria-label": label, "aria-haspopup": "dialog", onclick: () => {
      const close = () => { unmount(); if (trigger.isConnected) trigger.focus(); };
      const dismiss = el("button", { class: "mmc-close", type: "button", title: t("Close"),
        "aria-label": t("Close"), onclick: close }, [icon("close", 14)]);
      const overlay = el("div", { class: "mmc-overlay", onpointerdown: event => { if (event.target === overlay) close(); } }, [
        el("div", { class: "mmc-modal mmc-diagnostic-dialog", role: "dialog", "aria-label": label }, [
          el("div", { class: "mmc-modal-head" }, [el("strong", { text: label }), dismiss]),
          el("pre", { text: detail }),
        ]),
      ]);
      const unmount = mountOverlay(overlay, close);
      dismiss.focus();
    } }, [icon("chevron", 12)]);
  node.appendChild(trigger);
  return node;
}
