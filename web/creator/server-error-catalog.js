// Fixed diagnostic templates emitted by this node; captures remain literal.
export const SERVER_DIAGNOSTICS = [
  {
    "template": "LoRA {value1}: strength must be a number"
  },
  {
    "template": "@{value1}: only video and audio can be trimmed"
  },
  {
    "template": "@{value1}: trim needs numeric 'start' and 'end' seconds"
  },
  {
    "template": "@{value1}: trim must satisfy 0 <= start < end (got {value2} .. {value3})"
  },
  {
    "template": "@{value1}: a sound has no picture to crop"
  },
  {
    "template": "asset #{value1} has no handle"
  },
  {
    "template": "duplicate asset handle @{value1}"
  },
  {
    "template": "@{value1}: unknown kind {value2}"
  },
  {
    "template": "@{value1}: unknown role {value2}"
  },
  {
    "template": "@{value1}: only images can be a {value2}"
  },
  {
    "template": "@{value1}: a guide is something the render is aimed at, and there is nothing in a sound to aim at. Trace a picture or a clip on the ControlNet bench."
  },
  {
    "template": "@{value1}: only a reference can be muted — a {value2} is the shot's own opening or closing frame, so remove it instead"
  },
  {
    "template": "@{value1}: a saved reference is a reference — it has no frame to open or close a shot on, and nothing to aim a render at"
  },
  {
    "template": "@{value1}: an audio RefMod — voices are bound as files, not mods"
  },
  {
    "template": "@{value1}: a saved reference cannot be trimmed"
  },
  {
    "template": "@{value1}: a saved reference is already encoded — crop the picture before keeping it as a mod"
  },
  {
    "template": "@{value1}: a saved reference is already encoded — cut the picture out before keeping it as a mod"
  },
  {
    "template": "@{value1}: a saved clip carries no soundtrack"
  },
  {
    "template": "@{value1}: a saved reference is one rendition already — mods hang on the picture it was made of"
  },
  {
    "template": "@{value1}: only a reference picture or clip carries saved renditions — a {value2} {value3} is used as it is"
  },
  {
    "template": "@{value1}: 'takes' narrows a reference; a {value2} {value3} is always used whole"
  },
  {
    "template": "@{value1}: takes must be one of {value2} (got {value3})"
  },
  {
    "template": "@{value1}: only a reference picture can be a plate — panels are the pictures a composite was laid out from"
  },
  {
    "template": "@{value1}: panel #{value2} has no handle"
  },
  {
    "template": "@{value1}: rect must be [x, y, w, h] fractions of the sheet"
  },
  {
    "template": "@{value1}: only video has a track selection"
  },
  {
    "template": "@{value1}: unknown track {value2}"
  },
  {
    "template": "unknown checkpoint {value1}"
  },
  {
    "template": "@{value1} {value2} mentions {value3} but that subject is not cited in this segment. Cite the subject in a segment field to send its definition and references."
  },
  {
    "template": "audio_tail_s must be a number (got {value1})"
  },
  {
    "template": "refine_denoise must be a number (got {value1})"
  },
  {
    "template": "refine_upscaler must be one of {value1} (got {value2})"
  },
  {
    "template": "refine_steps must be a whole number (got {value1})"
  },
  {
    "template": "seam_restore must be a number (got {value1})"
  },
  {
    "template": "face canvas must be a number (got {value1})"
  },
  {
    "template": "face denoise must be a number (got {value1})"
  },
  {
    "template": "sample_edge must be a number (got {value1})"
  },
  {
    "template": "shot {value1} has no prompt — the shots of one pass are a single description with cuts in it, so an empty one would leave a cut with nothing on the far side of it"
  },
  {
    "template": "a seam can inherit {value1} frames — the runs the video VAE's temporal grid can encode — not {value2}"
  },
  {
    "template": "blending is a property of a live seam — this segment does not {value1}"
  },
  {
    "template": "only one {value1} is allowed"
  },
  {
    "template": "this shot already cites {value1} pictures, and its {value2} screen{value3} need{value4} {value5} more of the {value6} — take a picture off it, or a screen"
  },
  {
    "template": "@{value1} is the name of an attached file and of a screen — rename the file"
  },
  {
    "template": "@{value1} is the name of the sheet the timeline makes of earlier shots — rename the attached file"
  },
  {
    "template": "this shot already cites {value1} pictures, and the storyboard of earlier shots needs one of the {value2} — take a picture off it, or turn the storyboard off for this shot"
  },
  {
    "template": "a {value1}-frame blend needs a segment of at least {value2} frames (~{value3} s) — the blended run is trimmed off after decode, and this segment has only {value4}"
  },
  {
    "template": "unknown upscale mode {value1}"
  },
  {
    "template": "aspect_source @{value1} names nothing attached to this generation"
  },
  {
    "template": "@{value1} has no picture to take an aspect ratio from"
  },
  {
    "template": "unknown aspect ratio {value1}"
  },
  {
    "template": "{value1} does not support the face pass"
  },
  {
    "template": "unknown segment kind {value1}"
  },
  {
    "template": "segment {value1}: a clip card names no file"
  },
  {
    "template": "segment {value1}: a clip's length must be a number of seconds"
  },
  {
    "template": "segment {value1}: a clip card needs its length — trim it, or re-attach the file so its duration is read"
  },
  {
    "template": "segment {value1}: this card's take does not say how long it is"
  },
  {
    "template": "segment {value1}: this card's take does not say how long it is — retake it, or drop the take and shoot the card again"
  },
  {
    "template": "segment {value1}: seed must be a whole number"
  },
  {
    "template": "segment {value1}: seed cannot be negative"
  },
  {
    "template": "segment {value1} continues from segment {value2}, which is not in this render — it is held with nothing to play. Shoot segment {value3} first, or turn off the seam in front of segment {value4} to start it on nothing."
  },
  {
    "template": "segment {value1}'s storyboard shows segment {value2}, which is not in this render — it is held with nothing to play. Shoot segment {value3} first, or take it off segment {value4}'s storyboard."
  },
  {
    "template": "segment {value1} is shown a storyboard of the shot in front of it, segment {value2}, which is not in this render — it is held with nothing to play. Shoot segment {value3} first, or turn the storyboard off for segment {value4}."
  },
  {
    "template": "unknown render mode {value1}"
  },
  {
    "template": "segment {value1} is a supplied clip, so it is not generated and cannot share a generation with the segment before it"
  },
  {
    "template": "segment {value1} is merged into segment {value2}, which is a supplied clip — there is no generation there to merge into"
  },
  {
    "template": "@{value1}: a timeline-level asset is a reference any segment can cite — a {value2} belongs to one segment, so attach it there"
  },
  {
    "template": "at most {value1} segments ({value2} given)"
  },
  {
    "template": "segment {value1} is not a JSON object"
  },
  {
    "template": "unknown storyboard setting {value1} — one of {value2}, or nothing"
  },
  {
    "template": "unknown storyboard hold {value1} — one of {value2}"
  },
  {
    "template": "the storyboard's line about what carries over is {value1} characters — keep it to {value2}"
  },
  {
    "template": "segment {value1}: storyboard must be false or a list of segment numbers"
  },
  {
    "template": "segment {value1}: storyboard names must be segment numbers"
  },
  {
    "template": "this timeline runs to {value1} minutes ({value2} frames) and one node will not queue more than {value3} — shorten it, or split the piece across two Timeline nodes"
  },
  {
    "template": "segment {value1}: feather must be a number of frames"
  },
  {
    "template": "segment {value1}: this seam inherits {value2} frames, but its source on segment {value3} delivers only {value4} after trimming — shorten the blend or lengthen the source"
  },
  {
    "template": "segment 1: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "aspect source names no card: {value1}"
  },
  {
    "template": "aspect source @{value1} is not in the reference pool"
  },
  {
    "template": "aspect source names card {value1}, which is held out of this render with no take to play — put it back in, or pick another picture to take the aspect from"
  },
  {
    "template": "aspect source names card {value1}, but the strip has {value2}"
  },
  {
    "template": "aspect source @{value1} is not attached to card {value2}"
  },
  {
    "template": "the shots disagree about {value1} ({value2}) — one pass has only one, so it has to be the same across the timeline"
  },
  {
    "template": "@{value1} is both a subject and an attached file — one @ must mean one thing; rename one of them"
  },
  {
    "template": "shot {value1} has a start frame, but the pass it is in opens on shot {value2} — a start frame is the first frame a generation makes, so it can only be that shot's. Split the pass in front of shot {value3} to give it one of its own."
  },
  {
    "template": "shot {value1} has an end frame, but the pass it is in ends on shot {value2} — an end frame is the last frame a generation makes, so it can only be that shot's. Split the pass after shot {value3} to give it one of its own."
  },
  {
    "template": "cards {value1}-{value2} are merged into one pass, and screens on a merged pass are not supported — take the screens off, or split the cards into passes of their own"
  },
  {
    "template": "segment {value1} is locked on a take that is no longer on disk ({value2}) — unlock the card to shoot it again, or forget the take on its card"
  },
  {
    "template": "segment {value1}'s footage is not there to play: {value2} — put the file back, or take the card off the strip",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "the node's data is not valid JSON: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "'{value1}' is set to replace the built-in prompting, and the chat cannot run it that way — its reply contract is what turns an answer into a render. Set it to add to the built-in prompting, or pick no skill here."
  },
  {
    "template": "the magic prompt could not write a caption twice: {value1}.{value2}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "the {value1} picture has no transparency to cut out along — let the tool remove the background"
  },
  {
    "template": "missing {value1}"
  },
  {
    "template": "that render will not queue here: {value1}"
  },
  {
    "template": "{value1} keeps no saved references (these do: {value2})"
  },
  {
    "template": "pick the {value1} VAE in the weights control first"
  },
  {
    "template": "{value1} is too short — five frames at least"
  },
  {
    "template": "{value1} keeps no clips as saved references"
  },
  {
    "template": "capture is {value1}"
  },
  {
    "template": "{value1} keeps no clips as saved references — a stack is a clip"
  },
  {
    "template": "{value1} is a stack of several files — save the member again to remake it"
  },
  {
    "template": "{value1} is a clip — save the member again to remake it"
  },
  {
    "template": "no family here keeps {value1} references"
  },
  {
    "template": "{value1} was made from {value2}, which is not in the input folder any more — attach the picture again and save the member instead"
  },
  {
    "template": "{value1} is already a saved reference"
  },
  {
    "template": "{value1} keeps no saved references"
  },
  {
    "template": "family must be one of {value1}; yours was {value2}."
  },
  {
    "template": "{value1} renders clips here; for a picture use one of {value2}."
  },
  {
    "template": "{value1} draws pictures, not clips — send still: true."
  },
  {
    "template": "{value1} is not a picture, a clip or a sound."
  },
  {
    "template": "{value1} is not in models/loras on this machine — did you mean {value2}?"
  },
  {
    "template": "{value1} is not in models/loras on this machine."
  },
  {
    "template": "LoRA {value1}: strength must be a number."
  },
  {
    "template": "{value1} loads no ControlNet here, so it has nothing to read a guide with (on Qwen Image 2.1 the branch also needs a core that can load it)."
  },
  {
    "template": "{value1}: a still's guide is one picture."
  },
  {
    "template": "this machine has no file manager to open it in ({value1})",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "This needs the '{value1}' node, which is not installed. Get it from {value2}, restart ComfyUI, or switch the accelerator off."
  },
  {
    "template": "'{value1}' has no '{value2}' preset — it offers {value3}. The pack has renamed its modes; use its own node directly."
  },
  {
    "template": "This ComfyUI cannot run '{value1}' — '{value2}' offers {value3}. The kernel ships with comfy-kitchen and needs a card and a Triton it supports; switch the attention back to 'default' or to 'sage'."
  },
  {
    "template": "unknown attention backend {value1} — this build offers {value2}"
  },
  {
    "template": "unknown cache mode {value1} — this build offers {value2}"
  },
  {
    "template": "{value1} needs {value2}"
  },
  {
    "template": "{value1} is not in models/{value2} any more"
  },
  {
    "template": "{value1} could not be read as a picture"
  },
  {
    "template": "{value1} has no decodable frame"
  },
  {
    "template": "{value1} is too small to work on"
  },
  {
    "template": "frame {value1} is outside what a run can hold"
  },
  {
    "template": "\"from\" must be a list of handles from the ledger, like [\"img-1\"]; yours was {value1}."
  },
  {
    "template": "\"from\" must hold handles from the ledger, like \"img-1\"; it holds {value1}."
  },
  {
    "template": "\"from\" must hold handles from the ledger, like \"img-1\" or \"img-1:style\"; it holds {value1}."
  },
  {
    "template": "\"from\" names @{value1}, which is not in the ledger. The handles you may cite are: {value2}."
  },
  {
    "template": "@{value1}:{value2} — what a {value3} can be cited as is {value4}."
  },
  {
    "template": "\"{value1}\" must be the handle of a shot on the strip; yours was {value2}."
  },
  {
    "template": "\"{value1}\" names @{value2}, which is not a shot on the strip. The strip is: {value3}."
  },
  {
    "template": "\"seconds\" must be a number of seconds, like 6; yours was {value1}."
  },
  {
    "template": "\"seconds\" must be more than zero; yours was {value1}."
  },
  {
    "template": "\"act\" must be \"say\" or \"render\"; yours was {value1}."
  },
  {
    "template": "\"say\" must be a short line of text for the person you are talking to; yours was {value1}."
  },
  {
    "template": "\"kind\" must be \"still\" or \"video\" on a render; yours was {value1}."
  },
  {
    "template": "\"aspect\" must be one of the aspect names, like \"16:9\"; yours was {value1}."
  },
  {
    "template": "the prompt cites @{value1}, which is not in the ledger."
  },
  {
    "template": "the prompt cites @{value1}, who is not in the cast. The cast is: {value2}. Write only names the cast block lists, or write the person out in words."
  },
  {
    "template": "@{value1} is not a handle this room can attach — the ledger's handles are pic-N, clip-N and snd-N."
  },
  {
    "template": "@{value1} is not in the ledger."
  },
  {
    "template": "@{value1} is in the ledger but has no file behind it yet, so there is nothing to attach."
  },
  {
    "template": "@{value1} is a {value2} and a still can only be given pictures."
  },
  {
    "template": "@{value1}:{value2} — a picture has no start or end frame; cite it plain, or ask for a clip."
  },
  {
    "template": "@{value1} is not a shot on the strip."
  },
  {
    "template": "@{value1} has no finished take to play in front of this shot — it was cut or never landed."
  },
  {
    "template": "@{value1} is a {value2}; only a picture can be a {value3} frame."
  },
  {
    "template": "LoRA {value1}: uncond strength must be a number"
  },
  {
    "template": "{value1}: a cropped picture needs its size, and none was looked up"
  },
  {
    "template": "every {value1} must carry a filename"
  },
  {
    "template": "{value1} is a saved reference, and this family reads none — attach the picture it was made of"
  },
  {
    "template": "{value1}: a saved reference is one rendition already — mods hang on the picture it was made of"
  },
  {
    "template": "at most {value1} {value2} — {value3}",
    "translate": [
      "value3"
    ]
  },
  {
    "template": "the prompt references {value1} but no such {value2} is attached"
  },
  {
    "template": "@{value1} has no picture a still can be given here and no description — describe them, or cite one of their pictures in words."
  },
  {
    "template": "@{value1} is the guide — the ControlNet reads it, the prompt cannot cite it. Take @{value2} out of the sentence and describe the picture instead"
  },
  {
    "template": "@{value1} is the name of an attached picture and of a screen — rename the picture"
  },
  {
    "template": "unknown aspect {value1}"
  },
  {
    "template": "{value1} pictures and {value2} screen tracker{value3} is more than this model reads ({value4}: {value5}) — take a picture off, or a screen",
    "translate": [
      "value5"
    ]
  },
  {
    "template": "{value1} is not a tracing this pack knows"
  },
  {
    "template": "{value1} has no pose head in it. Pose reads SDPose specifically — sdpose_wholebody_fp16.safetensors from Comfy-Org/SDPose — and any other SD 1.5 model will load and then have nothing to answer with."
  },
  {
    "template": "{value1} has no text encoder in it, so it cannot be asked who to mask — that is not a SAM 3 checkpoint."
  },
  {
    "template": "part {value1} would come out {value2}x{value3} and part {value4} {value5}x{value6} — the parts of one render have to match. Set every card to the same resolution and upscale mode, or take the odd one off the strip."
  },
  {
    "template": "{value1}: crop must be an object"
  },
  {
    "template": "{value1}: crop needs numeric x, y, w, h fractions"
  },
  {
    "template": "{value1}: crop turn must be 0, 90, 180 or 270"
  },
  {
    "template": "{value1}: crop turn must be 0, 90, 180 or 270 (got {value2})"
  },
  {
    "template": "{value1}: crop mirror must be one of h, v, hv (got {value2})"
  },
  {
    "template": "{value1}: the crop window must lie inside the picture (got x {value2} y {value3} w {value4} h {value5})"
  },
  {
    "template": "{value1}: the crop window is too small to be a picture"
  },
  {
    "template": "at most {value1} reference images ({value2} given)"
  },
  {
    "template": "at most {value1} reference videos ({value2} given)"
  },
  {
    "template": "at most {value1} reference audio clips, counting video soundtracks ({value2} given)"
  },
  {
    "template": "at most {value1} reference files total ({value2} given)"
  },
  {
    "template": "expected a [B, C, T, h, w] video latent, got {value1}"
  },
  {
    "template": "expected [T, H, W, C] frames, got {value1}"
  },
  {
    "template": "{value1} inherited frames span {value2} latent steps covering {value3} frames — the video VAE's temporal grid no longer matches the seam's. Refusing to render a shifted join."
  },
  {
    "template": "encoding the inherited run returned shape {value1}, expected [B, C, T, H, W] — is the H3 video VAE wired to 'vae'?"
  },
  {
    "template": "the inherited run is {value1} latent steps and the target only {value2} — a seam cannot be the whole shot"
  },
  {
    "template": "the inherited latent has shape {value1}, expected [B, C, T, H, W]"
  },
  {
    "template": "@{value1}: {value2} is a {value3} RefMod, and MiniMax H3 reads {value4} ones — hang the picture it was made of on the member instead"
  },
  {
    "template": "@{value1}: reference videos need at least 5 frames (~0.2 s at 24 fps), got {value2}"
  },
  {
    "template": "unknown reference plan step {value1}"
  },
  {
    "template": "{value1} has no text encoder in it, so it cannot be asked for a {value2} — that is not a SAM3 checkpoint."
  },
  {
    "template": "a {value1}-frame window is not on H3's frame grid ({value2} is)"
  },
  {
    "template": "the crop encoded to {value1} where this window wants {value2} — the window is off H3's frame grid, which faces.windows exists to prevent"
  },
  {
    "template": "this pass is {value1} frames and the shortest generation H3 accepts is {value2} — there is nothing here to refine"
  },
  {
    "template": "a {value1}-frame pass cannot be tiled with legal windows"
  },
  {
    "template": "{value1} boxes for {value2} frames"
  },
  {
    "template": "a {value1}-frame pass is not on H3's frame grid ({value2} is) — `guidelora.padded_frames` and core disagree about the grid"
  },
  {
    "template": "the pass encoded to {value1} where a {value2}-frame target wants {value3} — is the H3 video VAE wired to 'vae'?"
  },
  {
    "template": "the pass decoded to {value1} frames where {value2} went in"
  },
  {
    "template": "a {value1}-frame slowed clip is not on H3's frame grid ({value2} is) — derope.pad_to_grid exists to prevent this"
  },
  {
    "template": "the slowed clip encoded to {value1} where a {value2}-frame run wants {value3}"
  },
  {
    "template": "the slowed clip decoded to {value1} frames, not the {value2} it was sampled at"
  },
  {
    "template": "Continuity: expected the target video rows to be the last layout segment, found {value1} spanning {value2} rows. Core's H3 layout changed; refusing to reposition seam guides."
  },
  {
    "template": "Continuity: {value1} keyframes should emit {value2} cond segments, the layout has {value3}. Core's H3 layout changed; refusing to reposition seam guides."
  },
  {
    "template": "Continuity: {value1} audio reference blocks should emit {value2} ref_audio segments, the layout has {value3}. Core's H3 layout changed; refusing to reposition seam guides."
  },
  {
    "template": "Continuity: an audio block of {value1} latent steps should span {value2} rows, found {value3}. Core's H3 layout changed; refusing to reposition seam guides."
  },
  {
    "template": "Continuity: seam guides present but the prebuilt layout is missing or does not match the sampled streams ({value1} vs {value2}) — the forward would rebuild it with the guides at stock's misplaced coordinates."
  },
  {
    "template": "unknown refine template {value1}"
  },
  {
    "template": "asked for 1 to {value1} shots and got {value2} — try again, or use a larger model"
  },
  {
    "template": "asked for {value1} shot{value2} and got {value3} — try again, or use a larger model"
  },
  {
    "template": "this request has @ references but the {value1} template is pinned — the rewrite has no six-section form to define the handles in, which may degrade the result. The pinned template was honoured; set it to auto if that is not what you wanted."
  },
  {
    "template": "'{value1}' has its audio dial turned down, which slices the adapter's modulation rows — a thing this pack's own LoRA stack does and a merge inside Raylight's workers cannot. Put the dial back to 1.0 (the file will reach the soundtrack again), or set the backend back to single-GPU."
  },
  {
    "template": "a {value1}-frame seam is not on H3's frame grid ({value2} is)"
  },
  {
    "template": "the seam encoded to {value1} where a {value2}-frame run wants {value3}"
  },
  {
    "template": "segment data is not valid JSON: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "This segment is {value1}, which needs the {value2} checkpoint — connect it to 'model_{value3}'."
  },
  {
    "template": "this seam inherits {value1} frames but only {value2} reached it — shorten the feather or lengthen the source segment"
  },
  {
    "template": "this seam blends {value1} frames of the clip that follows but only {value2} reached it — shorten the blend, or use more of the clip"
  },
  {
    "template": "latent frame {value1} does not exist in a {value2}-frame clip — it packs into {value3} latent frames (0..{value4})"
  },
  {
    "template": "unknown prompt mode {value1}"
  },
  {
    "template": "subject #{value1} is not an object"
  },
  {
    "template": "subject #{value1} has no name"
  },
  {
    "template": "@{value1}: a subject's name is letters, digits and underscores, starting with a letter — no hyphen, which is what tells it apart from a file's handle"
  },
  {
    "template": "@{value1}: relationship must be one of {value2} (got {value3})"
  },
  {
    "template": "@{value1}: notes must be an object of handle -> words"
  },
  {
    "template": "@{value1}: triggers must be an object of handle -> words"
  },
  {
    "template": "@{value1}: wears must be a map of family to what they wear there"
  },
  {
    "template": "@{value1}: wears.{value2} is not an object"
  },
  {
    "template": "@{value1}: wears.{value2}.send must be one of {value3} (got {value4})"
  },
  {
    "template": "@{value1}: loras must be a list of LoRA entries"
  },
  {
    "template": "@{value1}: LoRA #{value2} is not an object"
  },
  {
    "template": "@{value1}: feature #{value2} is neither a phrase nor an object"
  },
  {
    "template": "@{value1} speaks here, but nobody by that name is in the cast — cast them, or take the line out"
  },
  {
    "template": "@{value1} speaks here, but no such picture reference is sent"
  },
  {
    "template": "its JSON did not parse ({value1})"
  },
  {
    "template": "the caption does not follow Ideogram's schema: {value1}"
  },
  {
    "template": "the quoted words {value1} must each be the literal text of a text element, letter for letter"
  },
  {
    "template": "the choices {value1} must stay in the caption as written, braces and bars included, for the renderer to pick from"
  },
  {
    "template": "unknown Ideogram quality preset {value1}"
  },
  {
    "template": "Ideogram 4.0 at cfg {value1} samples without guidance — that is the turbo LoRA's row. Set cfg back to {value2}, or throw the turbo pill."
  },
  {
    "template": "unknown Krea 2 reference method {value1}"
  },
  {
    "template": "LTX 2.5 reads one reference image — the composite sheet the picker lays out as you choose the files. Combine these into one sheet in the picker ({value1} separate images given)."
  },
  {
    "template": "at most {value1} reference images ({value2} given) — they are the panels of one sheet, and past nine none of them is legible"
  },
  {
    "template": "{value1} has no multi-GPU path in this pack: `creator/raylight.py` is written against the Karmabu fork's MiniMax H3 nodes. Set the backend back to single-GPU in the node's 'weights' control."
  },
  {
    "template": "sampling.stg_blocks is {value1}, which names no block. Give it transformer block numbers separated by commas, or leave it empty to switch spatio-temporal guidance off."
  },
  {
    "template": "This render needs core's '{value1}' node, which this ComfyUI does not have. LTX 2.5 needs a ComfyUI new enough to ship the LTX-AV nodes; update it, or switch the piece's model pill back to MiniMax H3."
  },
  {
    "template": "This shot cites a reference sheet, and the Ingredients IC-LoRA encodes one at 1/{value1} of the canvas — so both axes have to divide by {value2} px, and {value3}x{value4} does not. Move the resolution pill's short edge until they do; the aspect pill decides the other axis, so a ratio whose canvas lands off the {value5} grid at every edge cannot carry a sheet. Or detach the references."
  },
  {
    "template": "widget {value1}: unknown type {value2}"
  },
  {
    "template": "widget {value1}: unknown group {value2}"
  },
  {
    "template": "family {value1}: manifest has no {value2}"
  },
  {
    "template": "family {value1}: widget {value2} has no {value3}"
  },
  {
    "template": "family {value1}: widget {value2} has unknown type {value3}"
  },
  {
    "template": "family {value1}: widget {value2} requires {value3}, which this family does not declare"
  },
  {
    "template": "family {value1}: widget {value2} requires {value3} to be doing something, but {value4} declares no 'off' value to be doing something against"
  },
  {
    "template": "family {value1}: widget {value2} renames {value3}, which is not one of its options"
  },
  {
    "template": "family {value1}: weight slot {value2} has no {value3}"
  },
  {
    "template": "family {value1}: prompt.templates must list the refiner's templates with 'auto' first"
  },
  {
    "template": "family {value1}: refine template {value2} has no help text"
  },
  {
    "template": "unknown Qwen Image Edit edition {value1}"
  },
  {
    "template": "refers to {value1}, which is not attached — edit it out before queueing"
  },
  {
    "template": "writes {value1}, which no attached asset will be given"
  },
  {
    "template": "the model did not return JSON: {value1}"
  },
  {
    "template": "the model's JSON could not be read ({value1}): {value2}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "families/{value1}/ is a family package with no declare.py — every family declares what it is before any of it is imported. See families/h3/declare.py."
  },
  {
    "template": "{value1} renders no video"
  },
  {
    "template": "sampling.{value1} must be a whole number"
  },
  {
    "template": "sampling.{value1} must be at least 1"
  },
  {
    "template": "sampling.{value1} must be a number"
  },
  {
    "template": "sampling.{value1} must be at least {value2} — that is the value at which it does nothing, and below it the guidance runs backwards"
  },
  {
    "template": "sampling.{value1} must be true or false"
  },
  {
    "template": "sampling.{value1} must be one of: {value2}"
  },
  {
    "template": "sampling.{value1} must be a name"
  },
  {
    "template": "send application/json, or the {value1} header"
  },
  {
    "template": "the guide's crop is not a framing: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "the guide {value1} has no picture in it"
  },
  {
    "template": "the guide {value1} has nothing at {value2} s. Re-trim it on the card, or trace it again on the ControlNet bench."
  },
  {
    "template": "{value1} does not contain '{value2}'"
  },
  {
    "template": "adaLN table grid ({value1}) and silu grid ({value2}) have different resolutions; they must come from the same bake"
  },
  {
    "template": "adaLN tables have different grid resolutions ({value1} vs {value2})"
  },
  {
    "template": "no {value1} found; put it in models/h3_adaln/ to enable adaLN porting"
  },
  {
    "template": "this looks like a PDD acceleration LoRA but has no {value1}.weight — the file is incomplete"
  },
  {
    "template": "{value1} is neither a LoRA pair nor part of the head bank"
  },
  {
    "template": "{value1} has half a LoRA pair"
  },
  {
    "template": "{value1} has {value2} but no {value3}"
  },
  {
    "template": "{value1}: q, k and v were trained at different ranks"
  },
  {
    "template": "{value1} is not a layer this pack knows how to place"
  },
  {
    "template": "invalid rows selector: {value1}"
  },
  {
    "template": "invalid rows range: {value1}"
  },
  {
    "template": "unknown strength curve: {value1}"
  },
  {
    "template": "unknown schedule domain: {value1}"
  },
  {
    "template": "quality must be one of {value1}; yours was {value2}."
  },
  {
    "template": "no turbo LoRA for {value1} is in models/loras, so this cannot render fast. Name one with turbo_lora, say merged: true if the checkpoint has the distillation merged in, or ask for a native render (fast: false) — at the family's full step count."
  },
  {
    "template": "more than one LoRA could be the turbo for {value1}: {value2}. Name the one to use with turbo_lora, or say merged: true if the checkpoint has the distillation merged in."
  },
  {
    "template": "{value1}'s turbo is its distilled checkpoint, and none is picked on this machine — pick one for '{value2}' (models: {\"{value3}\": ...}), or ask for a native render (fast: false)."
  },
  {
    "template": "there is no {value1} job in this pack"
  },
  {
    "template": "this job could not be queued: {value1}"
  },
  {
    "template": "texture size must be one of {value1}"
  },
  {
    "template": "{value1} must be one of {value2}"
  },
  {
    "template": "{value1} must be a whole number"
  },
  {
    "template": "{value1} is not a side of the rig"
  },
  {
    "template": "{value1} added twice"
  },
  {
    "template": "the {value1} stage made an empty mesh"
  },
  {
    "template": "the {value1} stage was handed a record that is not JSON"
  },
  {
    "template": "LoRA not found in models/loras: {value1}"
  },
  {
    "template": "LoRA {value1}: audio must be a number"
  },
  {
    "template": "{value1} patched nothing: none of its keys belong to the transformer this piece renders with. It is a LoRA for other weights — take it out of the stack, or switch the piece back to the family it was trained against."
  },
  {
    "template": "{value1} is not a style frame this pack ships"
  },
  {
    "template": "{value1} could not be read: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "{value1} has no picture to take a size from"
  },
  {
    "template": "{value1}: the {value2}–{value3} s segment is past the end of the audio"
  },
  {
    "template": "{value1} has no video frames"
  },
  {
    "template": "{value1}: the {value2}–{value3} s segment is past the end of the clip"
  },
  {
    "template": "{value1}: no frame could be read at {value2} s for the storyboard"
  },
  {
    "template": "{value1}: this seam needs {value2} frames and the clip's segment only holds {value3} at 24 fps — shorten the blend, or use more of the clip"
  },
  {
    "template": "{value1}: the clip's audio window is empty"
  },
  {
    "template": "{value1}: No audio stream found in the file."
  },
  {
    "template": "{value1}: No audio frames decoded."
  },
  {
    "template": "{value1}{value2} has not been picked. Open the node's 'weights' control and choose a file from models/{value3}."
  },
  {
    "template": "'{value1}' is a GGUF file, and nothing loads a GGUF {value2} — not even ComfyUI-GGUF. Pick a safetensors file instead."
  },
  {
    "template": "'{value1}' is a GGUF checkpoint, which needs the '{value2}' node from ComfyUI-GGUF ({value3}). Install it and restart ComfyUI, or pick a safetensors file in the node's 'weights' control."
  },
  {
    "template": "This is set to load on '{value1}', which needs the '{value2}' node from ComfyUI-MultiGPU ({value3}). Install it and restart ComfyUI, or set the device back to default in the node's 'weights' control."
  },
  {
    "template": "part {value1} is {value2}x{value3} and part 1 is {value4}x{value5} — the parts of one render have to match"
  },
  {
    "template": "part {value1} has {value2} channels at {value3} Hz and the reel is {value4} at {value5} — the parts of one render have to match"
  },
  {
    "template": "cannot write {value1}-channel audio"
  },
  {
    "template": "{value1} has no video stream"
  },
  {
    "template": "{value1} has no video to play"
  },
  {
    "template": "{value1} has no frames in the {value2}–{value3} s segment asked for"
  },
  {
    "template": "The neural refiner is not ready: it needs {value1}"
  },
  {
    "template": "the {value1} step failed: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "a frame has to be (height, width, 3); got {value1}"
  },
  {
    "template": "a mask has to be (height, width); got {value1}"
  },
  {
    "template": "output folder {value1}: absolute paths are not allowed — the prefix is relative to ComfyUI's output folder. Use --output-directory to move the output folder itself."
  },
  {
    "template": "output folder {value1}: empty folder name."
  },
  {
    "template": "output folder {value1}: '.' and '..' are not allowed."
  },
  {
    "template": "output folder {value1}: folder names cannot start with a dot."
  },
  {
    "template": "output folder {value1}: a name cannot contain any of < > : \" | ? *"
  },
  {
    "template": "output folder {value1}: a name cannot end with a space or a dot."
  },
  {
    "template": "prestage_data is not valid JSON: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "unknown model architecture {value1}"
  },
  {
    "template": "This is not a video latent — it has {value1} dimensions, and an H3 latent has five [B, 24, T, H/16, W/16]."
  },
  {
    "template": "Latent frame {value1} does not exist: this clip packs into {value2} latent frames (0..{value3})."
  },
  {
    "template": "Multi-GPU sampling needs the '{value1}' node from the Raylight community fork ({value2}). Install it and restart ComfyUI, or set the backend back to single-GPU in the node's 'weights' control."
  },
  {
    "template": "Multi-GPU sampling through Raylight and ComfyUI-MultiGPU are two answers to the same question, and this piece is asking both: {value1} is pinned to a device. Raylight's workers take the cards themselves. Clear the device pins in the node's 'weights' control, or set the backend back to single-GPU."
  },
  {
    "template": "This render routes to both {value1}, and Raylight's workers hold one transformer — sampling it would reload the weights across every card between shots. Open the node's 'weights' control and set the route to one checkpoint (Ref2VA takes everything FL2VA does), or set the backend back to single-GPU."
  },
  {
    "template": "The '{value1}' step cache patches the model on this side of the wire, and a Ray render's model is in the workers. Switch the cache off under Settings -> Rendering, or use Raylight's own 'MiniMax H3 Block Cache' node in a hand-built graph. (It is not wired up here because its thresholds are its own and this pack's three presets are not those numbers.)"
  },
  {
    "template": "{value1}the turbo lead-in samples the opening steps on the same checkpoint with the distillation held off it, which means the weights loaded twice — and Raylight's workers hold one model. Set the turbo lead-in to 0 steps under Settings -> Rendering, which sends the whole schedule to one sampler, or set the backend back to single-GPU."
  },
  {
    "template": "{value1}this seam carries the soundtrack across the cut, but this ComfyUI did not pass the native audio timeline-anchor check. The fallback forward wrapper never reaches Raylight's workers, so it cannot place this sound as a continuation. Update ComfyUI to a build with native audio timeline anchors, switch the sound seam off for this shot, or set the backend back to single-GPU."
  },
  {
    "template": "{value1}{value2} samples in-process against a real model, which a Ray render does not have on this side of the wire. Switch the {value3} pass off for this shot, or set the backend back to single-GPU."
  },
  {
    "template": "{value1}this seam pins the previous shot's last frames alongside the references, which this ComfyUI places by a wrapper around the forward pass — and that wrapper does not reach Raylight's workers. Update ComfyUI to 2026-08-14 or later (e01fb4c5, \"Add MiniMaxH3AddGuide\"), which anchors them itself, or set the backend back to single-GPU."
  },
  {
    "template": "This Raylight cannot run sage attention — '{value1}' offers {value2}. Its kernels come from the yunchang package; install a build with sage in it, or set the attention back to 'default' under Settings -> Rendering."
  },
  {
    "template": "'{value1}' is a GGUF checkpoint, and Raylight registers its '{value2}' only when city96's ComfyUI-GGUF is installed beside it ({value3}). Install that and restart ComfyUI, or pick a safetensors checkpoint."
  },
  {
    "template": "ReDetail renders on a /{value1} grid and {value2}x{value3} at x{value4} is {value5}x{value6}, which is not on it"
  },
  {
    "template": "This piece is set to finish through ReDetail, and {value1} has not been picked. Open the node's 'weights' control and choose a file from models/{value2} under 'ReDetail', or set the upscale pill back to a pass this family makes on its own."
  },
  {
    "template": "the re-detail pass needs core's '{value1}' node, which this ComfyUI does not have. It runs on LTX 2.5, so it needs a ComfyUI new enough to ship the LTX-AV nodes; update it, or set the upscale pill back to a pass this family makes on its own."
  },
  {
    "template": "this pass is {value1}x{value2} and the re-detail pass was built for {value3}x{value4} — every part of one reel is rendered at one canvas, so this is a graph built against a different piece than the one it ran on."
  },
  {
    "template": "'{value1}' is H3's own conditioning encoder — Qwen3-VL-32B truncated to 50 of its 64 layers, with no final norm and no language head. It has nothing to decode text with. Load a separate Qwen3-VL or Qwen3.5 text encoder for the refiner."
  },
  {
    "template": "'{value1}' loads as {value2}. The refiner writes Qwen's chat format, so it needs a Qwen3-VL (4B, 8B) or Qwen3.5 (0.8B to 27B) text encoder."
  },
  {
    "template": "'{value1}' is a truncated conditioning checkpoint — no final norm, so no usable output layer. Load a full Qwen3-VL text encoder instead."
  },
  {
    "template": "'{value1}' could not be loaded as a text encoder: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "'{value1}' failed while generating: {value2}: {value3}",
    "translate": [
      "value3"
    ]
  },
  {
    "template": "'{value1}' returned nothing. It may have hit the token limit before writing anything, or the prompt may be longer than its context."
  },
  {
    "template": "'{value1}' ran out of room after {value2} tokens and the reply is cut off. Raise the reply length in the refiner's settings, or refine fewer cards at once."
  },
  {
    "template": "the refiner will not send your API key over plain http to {value1} — use https, or clear the key for an open local server"
  },
  {
    "template": "the server answered {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "the server answered {value1}: {value2}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "could not reach {value1}: {value2} — is the server running?"
  },
  {
    "template": "the server's reply could not be read: {value1}"
  },
  {
    "template": "the server's reply is not a chat completion: {value1}"
  },
  {
    "template": "'{value1}' spent its whole reply of {value2} tokens thinking and never reached the answer. This build reasons even when asked not to: raise the reply length in the refiner's settings, or pick a model that does not think."
  },
  {
    "template": "'{value1}' spent its whole reply thinking and never reached the answer. This build reasons even when asked not to: raise the reply length in the refiner's settings, or pick a model that does not think."
  },
  {
    "template": "'{value1}' returned nothing — a reasoning model may have spent the whole budget thinking. Raise the reply length, or pick another model."
  },
  {
    "template": "unknown refine target {value1}"
  },
  {
    "template": "there is no segment {value1}"
  },
  {
    "template": "segment {value1} is a supplied clip — it is played as it is, so there is nothing to rewrite"
  },
  {
    "template": "{value1} attached file{value2} not shown to the model — one call looks at at most {value3}"
  },
  {
    "template": "the rewrite never mentions @{value1} — the file is still attached, but nothing in the prompt will point at it. Refine again, or write it in yourself."
  },
  {
    "template": "Shot {value1} {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "Shot {value1} has @ references and the rewrite wrote no reference analysis for it — refine again, or refine that card alone"
  },
  {
    "template": "{value1} never mentions @{value2} — the file is still attached, but nothing in that card's prompt will point at it. Refine again, or write it in yourself."
  },
  {
    "template": "the rewritten global prompt mentions {value1} — it stands in front of every segment, and only a piece reference's @handle means the same thing in all of them. Edit it out before queueing."
  },
  {
    "template": "the request quotes \"{value1}\" and the rewrite never writes it — those exact words will not reach the video model. Refine again, or edit them in."
  },
  {
    "template": "the request leaves {value1} to the seed and the rewrite no longer offers that choice — every render would make the same video. Refine again, or write the braces back in."
  },
  {
    "template": "{value1} is not a skill name"
  },
  {
    "template": "'{value1}.skill' is not a readable skill package: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "'{value1}' could not be read as text: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "'{value1}' is empty — there is nothing to tell the model"
  },
  {
    "template": "no skill named '{value1}' — put a '{value2}.skill' file, a '{value3}.md' file or a '{value4}/' folder with a SKILL.md in it under the node's skills/ directory"
  },
  {
    "template": "'{value1}' has no {value2}, so it is not a skill"
  },
  {
    "template": "{value1} is not a RefMod name"
  },
  {
    "template": "{value1}: not a safetensors file"
  },
  {
    "template": "{value1}: not a safetensors file ({value2})",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "{value1}: an audio RefMod — voices are bound as files, not mods"
  },
  {
    "template": "{value1}: a LoRA, not a RefMod — it goes in models/loras and onto a member's *wears* row, not their looks"
  },
  {
    "template": "{value1}: no RefMod metadata in the header"
  },
  {
    "template": "{value1}: RefMod metadata is not JSON"
  },
  {
    "template": "{value1}: RefMod metadata is not an object"
  },
  {
    "template": "{value1}: RefMod format {value2} is newer than this pack reads ({value3}) — update Continuity"
  },
  {
    "template": "{value1}: unknown RefMod kind {value2}"
  },
  {
    "template": "{value1}: no {value2} tensor in the file"
  },
  {
    "template": "{value1}: latent is {value2}, not {value3} ({value4})"
  },
  {
    "template": "{value1}: a video RefMod in a still space ({value2})"
  },
  {
    "template": "{value1}: an image RefMod with {value2} latent frames"
  },
  {
    "template": "{value1}: latent grid {value2}x{value3} is too small"
  },
  {
    "template": "{value1}: latent grid {value2}x{value3} is not even"
  },
  {
    "template": "{value1}: Klein RefMod metadata is not JSON"
  },
  {
    "template": "{value1}: Klein RefMod metadata is not an object"
  },
  {
    "template": "{value1}: Klein 'samples' is {value2}, not [B, 128, H, W]"
  },
  {
    "template": "{value1}: Klein {value2} is {value3}, not [1, 128, H, W]"
  },
  {
    "template": "{value1}: a Klein RefMod with no reference tensors"
  },
  {
    "template": "{value1}: a RefMod for {value2}, which this pack does not read (it reads {value3})"
  },
  {
    "template": "{value1}: a RefMod bundle with no members"
  },
  {
    "template": "{value1}: a bundle of {value2} references — one RefMod is one reference here; split it with the sibling pack's Save node"
  },
  {
    "template": "{value1}mods must be a map of latent space to RefMod"
  },
  {
    "template": "{value1}mods names a latent space {value2} this pack does not read (it reads {value3})"
  },
  {
    "template": "{value1}mods for {value2} means nothing here"
  },
  {
    "template": "{value1}mods[{value2}] is not a RefMod name: {value3}"
  },
  {
    "template": "RefMod {value1} is not in models/{value2}/ (or any mapped refmods folder)"
  },
  {
    "template": "a RefMod named {value1} is already there"
  },
  {
    "template": "{value1}: a set of {value2} references, not one"
  },
  {
    "template": "{value1}: latent is {value2}, header says {value3}"
  },
  {
    "template": "{value1} is not a latent space this pack writes"
  },
  {
    "template": "a {value1} RefMod latent is [1, {value2}, {value3}], got {value4}"
  },
  {
    "template": "{value1} is a {value2} RefMod, and this family reads {value3} ones — hang the picture it was made of on the member instead"
  },
  {
    "template": "{value1} has not been picked. Open the pre-stage node's 'weights' control and choose a file from models/{value2}."
  },
  {
    "template": "This still has a guide on it and no ControlNet branch has been picked. Open the pre-stage node's 'weights' control and choose a file from models/{value1} — the family's Fun ControlNet-Union — or take the guide off."
  },
  {
    "template": "{value1} is the text-only cut of this encoder — it has no vision tower, so the references would not be read at all. Pick the full VL encoder from models/{value2}, or clear the references."
  },
  {
    "template": "screen_tracker pattern must be one of {value1}"
  },
  {
    "template": "screen_tracker colour must be one of {value1}"
  },
  {
    "template": "a custom screen can be at most {value1}:1 — the tracker's markers stop fitting past that"
  },
  {
    "template": "{value1} has nothing to show — pick a picture or a clip for it"
  },
  {
    "template": "{value1}'s content must be a picture or a clip, not {value2}"
  },
  {
    "template": "{value1}'s {value2} must be one of {value3}, not {value4}"
  },
  {
    "template": "a shot can replace at most {value1} screens"
  },
  {
    "template": "{value1} must be an object"
  },
  {
    "template": "{value1} has no handle to be cited by — it needs one like @{value2}-1"
  },
  {
    "template": "{value1}'s start offset must be between 0 and {value2} seconds"
  },
  {
    "template": "two screens on one shot are both called @{value1}"
  },
  {
    "template": "unknown tracker pattern {value1}"
  },
  {
    "template": "{value1} is not a tracker this pack draws"
  },
  {
    "template": "could not write the settings file: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "could not remove the settings file: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "could not clear the cache: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "unreadable request: {value1}",
    "translate": [
      "value1"
    ]
  },
  {
    "template": "video_crf must be between {value1} and {value2}"
  },
  {
    "template": "turbo_lead_in must be between 0 and {value1}"
  },
  {
    "template": "text_scale must be between {value1} and {value2}"
  },
  {
    "template": "surface_lift must be between {value1} and {value2}"
  },
  {
    "template": "theme must be one of: {value1}"
  },
  {
    "template": "prompt_accent must be one of: {value1}"
  },
  {
    "template": "ui_locale must be one of: {value1}"
  },
  {
    "template": "latent_cache_gb must be between 0 and {value1}"
  },
  {
    "template": "latent_cache_days must be between 0 and {value1}"
  },
  {
    "template": "{value1} must be a whole number{value2}"
  },
  {
    "template": "{value1} must be between {value2} and {value3}"
  },
  {
    "template": "seam_handoff must be one of {value1}"
  },
  {
    "template": "lora_loader must be one of {value1}"
  },
  {
    "template": "preview_audio must be one of {value1}"
  },
  {
    "template": "{value1} must be true or false"
  },
  {
    "template": "{value1} must map a family id to a folder"
  },
  {
    "template": "{value1}: a family id must be a string"
  },
  {
    "template": "seam_defaults.video_handoff must be one of {value1}"
  },
  {
    "template": "seam_defaults.{value1} must be true or false"
  },
  {
    "template": "{value1} must map a family id to a block of files"
  },
  {
    "template": "{value1}: a slot id must be a string"
  },
  {
    "template": "{value1}: {value2}.{value3} must be a filename"
  },
  {
    "template": "chat.{value1} must be a name"
  },
  {
    "template": "chat.{value1} must be true or false"
  },
  {
    "template": "chat.{value1} must be a whole number"
  },
  {
    "template": "chat.{value1} must be {value2} or more"
  },
  {
    "template": "chat.{value1} must be a number from 0 to 1"
  },
  {
    "template": "chat.seed_policy must be one of {value1}"
  },
  {
    "template": "translator.{value1} must be a name"
  },
  {
    "template": "translator.{value1} must be a number"
  },
  {
    "template": "refiner.backend must be one of {value1}"
  },
  {
    "template": "refiner.{value1} must be a name"
  },
  {
    "template": "refiner.{value1} must be true or false"
  },
  {
    "template": "refiner.{value1} must be a number"
  },
  {
    "template": "refiner.{value1} must map names to names"
  },
  {
    "template": "{value1}: {value2} must be a word"
  },
  {
    "template": "{value1}: {value2} must be a number"
  },
  {
    "template": "{value1}: on must be true or false"
  },
  {
    "template": "missing registered node: {value1}"
  },
  {
    "template": "unsupported {value1}: {value2}"
  },
  {
    "template": "{value1} must be text"
  },
  {
    "template": "{value1} must be a boolean"
  },
  {
    "template": "{value1} must be an integer"
  },
  {
    "template": "{value1} must be a number"
  },
  {
    "template": "unsupported Builder input: {value1}"
  },
  {
    "template": "unsupported required {value1} input: {value2}"
  },
  {
    "template": "unsupported {value1} inputs: {value2}"
  },
  {
    "template": "choose an installed {value1} file"
  },
  {
    "template": "missing model file: {value1}"
  },
  {
    "template": "unsupported Builder settings: {value1}"
  },
  {
    "template": "{value1} names no file"
  },
  {
    "template": "{value1} ({value2}) has no readable in/out point"
  },
  {
    "template": "{value1} ({value2}) is {value3} s long — the shortest a block goes is {value4} s"
  },
  {
    "template": "{value1} ({value2}) starts before the piece does"
  },
  {
    "template": "{value1}: {value2} and {value3} overlap. One stretch of the piece has one soundtrack — move one of them, or trim the first so it ends where the second begins"
  },
  {
    "template": "{value1}: {value2} runs past the end of the piece. Trim it, move it earlier, or lengthen the piece to reach it"
  },
  {
    "template": "could not write this pass to {value1}: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "could not write this pass's sound to {value1}: {value2}",
    "translate": [
      "value2"
    ]
  },
  {
    "template": "a rewritten pass has to be the size its spec says: {value1}x{value2} written where the spec says {value3}x{value4}"
  },
  {
    "template": "a rewritten pass has to be as long as the one it replaces: {value1} frames written over {value2}"
  },
  {
    "template": "this render's pass is no longer on disk at {value1}. Passes are written to ComfyUI's temp directory, which core empties when it restarts and which drops anything nothing has read for {value2} hours. Change something on the timeline, or restart, and render it again — an unchanged re-queue would replay the same missing file."
  },
  {
    "template": "the source pass has {value1} frames and this seam inherits {value2} — shorten the blend or lengthen the source"
  },
  {
    "template": "this render's sound is no longer on disk at {value1} — see the frames it went with. Queue the render again."
  },
  {
    "template": "cannot trim {value1} blended frames off a {value2}-frame pass"
  },
  {
    "template": "items must be a list of at most {value1} text fields"
  },
  {
    "template": "each translation text must be a string of at most {value1} characters"
  },
  {
    "template": "{value1} is not a backend this pack knows"
  },
  {
    "template": "{value1} is not a SeedVR2 model. Restore reads SeedVR2 specifically — Comfy-Org/SeedVR2 on Hugging Face — and any other model in that folder will load and then have no conditioning to restore with."
  },
  {
    "template": "Refine (DLSS 5) needs {value1}"
  },
  {
    "template": "{value1} is {value2}. This family decodes with {value3} — pick that one from models/vae."
  },
  {
    "template": "mixed alpha/rank across qkv projections of {value1}: {value2}; cannot fold into one fused pair"
  },
  {
    "template": "This VDN adapter updates the adaln projections, but the loaded base is a pruned (curve) MiniMax-H3 whose adaln weights were collapsed. Re-injection needs the silu(t_emb) grid bundled with the ComfyUI-MiniMax-H3-Turbo node; expected it at: {value1}"
  },
  {
    "template": "ApplyVDNH3: checkpoint has {value1} blocks but the loaded model has {value2}; the VDN checkpoint and the base model do not belong together."
  },
  {
    "template": "VDN checkpoint has {value1} blocks but the loaded model has {value2}; this VDN checkpoint belongs to a different base."
  },
  {
    "template": "VDN checkpoint/{value1}: {value2} has shape {value3}, expected {value4} for this base (heads={value5}, head_dim={value6}, hidden={value7})."
  },
  {
    "template": "{value1}: the 'default' (Stage-B) adapter is missing; this checkpoint cannot reproduce the released model. Re-download the stage directory."
  },
  {
    "template": "{value1}: quantized weight {value2} is missing {value3}"
  },
  {
    "template": "VDN checkpoint {value1} not found under {value2}. Download the release from huggingface.co/OpenVDN/vdn-minimax-h3 (hf download OpenVDN/vdn-minimax-h3 --local-dir <ComfyUI>/models/vdn) and keep the stage-... directory layout intact."
  },
  {
    "template": "model_spec.json must carry exactly one hybrid_attention transform, got {value1}"
  },
  {
    "template": "hybrid_attention transform version {value1}; this node reads version 2 (the released VDN-H3 format)"
  },
  {
    "template": "delta_rule {value1} not supported"
  },
  {
    "template": "bridge {value1} not supported"
  },
  {
    "template": "short_conv targets {value1} not supported"
  },
  {
    "template": "anchor_frames {value1} not supported"
  },
  {
    "template": "{value1} has linear_branch/ but no model_spec.json; keep the official release directory layout intact"
  },
  {
    "template": "block {value1} of {value2} is missing branch tensors: {value3}"
  },
  {
    "template": "unknown GGUF value type {value1}"
  },
  {
    "template": "{value1} must be a JSON object"
  },
  {
    "template": "two files are called {value1}"
  },
  {
    "template": "{value1} must be a list of names"
  },
  {
    "template": "{value1} already has a pose set called {value2}; say replace to import over it"
  },
  {
    "template": "{value1}'s axes are not orthonormal"
  },
  {
    "template": "there is no joint called {value1}; the joints are {value2}"
  },
  {
    "template": "{value1} must be a number of degrees"
  },
  {
    "template": "a hand is one of {value1}; got {value2}"
  },
  {
    "template": "{value1} moves by {value2}; got {value3}"
  },
  {
    "template": "{value1} goes from {value2} to {value3} degrees; got {value4}"
  },
  {
    "template": "{value1} is not a kind of asset; the kinds are {value2}"
  },
  {
    "template": "{value1}: no field called {value2} on a {value3} (see `forge.py schema {value4}`)"
  },
  {
    "template": "{value1}: directions must be 1, 4 or 8"
  },
  {
    "template": "{value1}: every animation needs a name of letters, digits, - and _ (at most 32)"
  },
  {
    "template": "{value1}: animation {value2} needs an fps from 1 to 120"
  },
  {
    "template": "{value1}: animation {value2}: loop must be true or false"
  },
  {
    "template": "{value1}: animation {value2} needs 1 to 64 frames"
  },
  {
    "template": "{value1} draws clips, not pictures; a forge asset is made by a still family"
  },
  {
    "template": "this server has no family called {value1}"
  },
  {
    "template": "{value1}: seamless tiling is not built yet, so a render would not wrap; set seamless to none to make it anyway, or import a tile that wraps"
  },
  {
    "template": "{value1}: slicing a scene into parallax layers is not built yet; make it with layers 1, or import the layers"
  },
  {
    "template": "{value1} is already being made; wait for its take"
  },
  {
    "template": "{value1} must be three numbers"
  },
  {
    "template": "{value1} must be three finite numbers"
  },
  {
    "template": "a pose's {value1} must be an object of bone: [x, y, z]"
  },
  {
    "template": "the mannequin has no bone called {value1}"
  },
  {
    "template": "{value1} is a number from {value2} to {value3}"
  },
  {
    "template": "a pose set holds at most {value1} poses"
  },
  {
    "template": "a key is a frame from 0 to {value1}; got {value2}"
  },
  {
    "template": "an ease is one of {value1}; got {value2}"
  },
  {
    "template": "one key moves {value1} and the other leaves it where the body puts it, and the server cannot blend between those; give both keys a position for it, or neither"
  },
  {
    "template": "{value1} has no pose set called {value2}"
  },
  {
    "template": "{value1} is not a pose set this version can read"
  },
  {
    "template": "{value1} already has a pose set called {value2}"
  },
  {
    "template": "{value1} is not a frame number"
  },
  {
    "template": "{value1} has frames 0 to {value2}"
  },
  {
    "template": "a set is 1 to {value1} frames long"
  },
  {
    "template": "{value1} would lose every key; keep frame {value2} or clear the keys"
  },
  {
    "template": "a frame's {value1} is two numbers"
  },
  {
    "template": "a frame is {value1} to {value2} pixels on each side"
  },
  {
    "template": "pitch is from -{value1} to {value2} degrees"
  },
  {
    "template": "one render draws at most {value1} frames; ask for fewer"
  },
  {
    "template": "a sheet holds at most {value1} pictures; ask for fewer frames or views"
  },
  {
    "template": "frames {value1} are not drawn yet; render them first"
  },
  {
    "template": "there is no pose job {value1}; finished jobs are forgotten after {value2} minutes"
  },
  {
    "template": "a frame came back that is not a {value1}x{value2} PNG"
  },
  {
    "template": "the render should come back with {value1} frames"
  },
  {
    "template": "{value1} is not a usable {value2}: lowercase letters, digits, - and _, starting with a letter or digit, at most 64"
  },
  {
    "template": "there is no project called {value1}"
  },
  {
    "template": "{value1}/project.json is not a forge project this version can read"
  },
  {
    "template": "there is already a project called {value1}"
  },
  {
    "template": "{value1} does not export to {value2}"
  },
  {
    "template": "{value1} has no asset called {value2}"
  },
  {
    "template": "a plan has style, targets and assets; not {value1}"
  },
  {
    "template": "the plan names {value1} twice"
  },
  {
    "template": "{value1} is a {value2}, not a {value3}; remove it first to make it something else"
  },
  {
    "template": "{value1} already has an asset called {value2}; edit it, or plan it"
  },
  {
    "template": "{value1} is a {value2}; remove it first to make it something else"
  },
  {
    "template": "{value1} is not a usable file name"
  },
  {
    "template": "{value1} is a {value2} now, not the {value3} these files were made for"
  },
  {
    "template": "no post-step called {value1}; the steps are {value2}"
  },
  {
    "template": "no style field called {value1}; the fields are {value2}"
  },
  {
    "template": "{value1} is not a render mode; the modes are {value2}"
  },
  {
    "template": "{value1} is not a target; the targets are {value2}"
  },
  {
    "template": "{value1} does not export to {value2}; add it first"
  },
  {
    "template": "exporting to {value1} is not in this version of the forge"
  },
  {
    "template": "cannot pixelize {value1}×{value2} up to {value3}×{value4}"
  },
  {
    "template": "{value1}×{value2} is not a whole number of {value3}×{value4} tiles"
  },
  {
    "template": "{value1} is outside the {value2} folder"
  },
  {
    "template": "{value1} is not there any more"
  },
  {
    "template": "{value1} saves its weights without the 'model.' key prefix, and ComfyUI's text-encoder loader does not recognise it as Qwen3.5 that way — it only loads through the MOSS-Image plugin's own loader. Pick Comfy-Org's qwen3.5_9b file from models/text_encoders instead."
  },
  {
    "template": "the reference likeness must be a number from {value1} to {value2}, not {value3}"
  },
  {
    "template": "unknown reference placement {value1} — {value2}"
  },
  {
    "template": "{value1} reads an attached picture only through a Krea 2 Edit LoRA, and there is none in models/loras — download krea2_identity_edit_v2 or krea2_general_edit_v2 from conradlocke/krea2-identity-edit"
  },
  {
    "template": "unknown ref_position {value1}"
  }
];
