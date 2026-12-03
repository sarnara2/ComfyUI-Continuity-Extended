/*
 * Camera-only adaptations of https://github.com/loopforge0/minimaxh3-shots-skills
 * Source: .claude/skills/h3-camera-shots/shots and associated references.
 *
 * MIT License
 *
 * Copyright (c) 2026 Loop Forge
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// The original builder also owns cast, environment, style and audio. None of
// those scaffold sections belong in this composer. Fields below are supplied
// by the author; a recipe never brings the source scene or its soundtrack.
export const CAMERA_SOURCE = "https://github.com/loopforge0/minimaxh3-shots-skills";
export const CAMERA_GROUPS = Object.freeze([
  ["zoom", "Zoom & approach"], ["reveal", "Pan & reveal"], ["angle", "Orbit & angle"],
  ["aerial", "Rise, descent & aerial"], ["tracking", "Follow the subject"],
  ["focus", "Focus & viewpoint"], ["sequence", "Panels, cuts & time"], ["experiment", "Experiment notes"],
].map(([id, label]) => Object.freeze({ id, label })));

const target = (key, label, required = true) => ({ key, label, type: "target", required });
const text = (key, label, required = true) => ({ key, label, type: "text", required });
const choice = (key, label, options, value) => ({ key, label, type: "choice", options, value });
const pan = choice("direction", "Pan direction", [["right", "Right"], ["left", "Left"]], "right");
const run = choice("movement", "Subject movement", [["runs steadily", "Running"], ["travels quickly", "Moving vehicle or object"]], "runs steadily");
const walk = choice("movement", "Subject movement", [["walks steadily forward", "Walking"], ["travels steadily forward", "Moving vehicle or object"]], "walks steadily forward");
const broad = "A wide opening";
const medium = "A medium opening";
const tight = "A tight opening";
const base = (id, name, group, description, clause, options = {}) => Object.freeze({
  id, name, group, description, clause, evidence: "Source visually reviewed", frames: 124,
  framing: medium, fields: [], requirements: [], notes: [], modifiers: false, ...options,
});

export const CAMERA_RECIPES = Object.freeze([
  base("crash-zoom-in", "Crash zoom in", "zoom", "Flat magnification from wide to tight; the camera body stays in place.",
    "The camera stays in place and zooms in{modifiers} from a wide view to a tight view of {subject}. The background magnifies flat with the target, without foreground parallax; hold the final framing.",
    { framing: broad, modifiers: true, amplitude: "large", speed: "fast", requirements: ["Begin wide enough to leave room for magnification."], notes: ["The source's final crash zoom used speed correction after rendering. A prompt alone did not produce the requested snap. This composer adds no postprocessing."], evidence: "Source result used postprocessing" }),
  base("crash-zoom-out", "Crash zoom out", "zoom", "Flat magnification from tight to wide, with a held opening and ending.",
    "The camera stays in place, holds a tight view of {subject}, then zooms out{modifiers} to a wide view. The background shrinks flat with the target, without foreground parallax; hold the final wide framing.",
    { framing: tight, modifiers: true, amplitude: "large", speed: "fast", requirements: ["Begin tight; the target should be small and complete at the end."], notes: ["The source's final crash zoom used speed correction after rendering. A prompt alone did not produce the requested snap. This composer adds no postprocessing."], evidence: "Source result used postprocessing" }),
  base("super-dolly-in", "Super dolly in", "zoom", "Travel rapidly through a space while foreground objects sweep past the lens.",
    "The camera starts in an extreme wide view with {subject} small and distant at the end of {path}, then pushes in{modifiers} toward {subject}. {foreground} sweep outward past the frame edges as the camera passes them, {middle} rush past on both sides, and {ground} streams underneath. End in a tight view of {subject}.",
    { framing: "An extreme wide opening", modifiers: true, amplitude: "large", speed: "fast", fields: [text("path", "Travel corridor or path"), target("foreground", "Near objects at the frame edges"), target("middle", "Objects farther along the path"), text("ground", "Ground below the camera")], requirements: ["Begin extreme wide, with the target small and distant.", "Near foreground objects must pass the lens and leave the frame."] }),
  base("dolly-zoom", "Dolly zoom — widening depth", "zoom", "Keep the target the same size as the background recedes and spreads apart.",
    "The camera pushes toward {subject} while the lens zooms out by the cancelling amount. Keep {subject} centred at exactly the same apparent size and position throughout. The background recedes, shrinks and spreads apart into greater depth while perspective changes.",
    { requirements: ["Begin at the framing you want to keep; do not begin wide.", "Visible, trackable background structure makes the perspective change readable."], evidence: "Source subject lock was inconsistent" }),
  base("dolly-zoom-telephoto", "Dolly zoom — compressing depth", "zoom", "Keep the target the same size as the background flattens and looms closer.",
    "The camera pulls away from {subject} while the lens zooms in by the cancelling amount. Keep {subject} centred at exactly the same apparent size and position throughout. The background flattens and looms closer as perspective compresses.",
    { requirements: ["Begin at the framing you want to keep; do not begin wide.", "Visible, trackable background structure makes the perspective change readable."], evidence: "Weaker source evidence", notes: ["The source did not validate this direction with a working identity reference attached."] }),
  base("yoyo-zoom", "Yo-yo zoom", "zoom", "Zoom out, hold the distant view, then return to the original tight framing.",
    "Open tight on {subject}. The camera body stays in place as the lens zooms out with increasing speed until {subject} is small in a wide view. Hold the wide view, then zoom in quickly to the identical original close-up and hold it.",
    { framing: tight, frames: 192, requirements: ["Leave enough time for zoom out, a hold and the return."], evidence: "Source proportions were imperfect" }),
  base("eyes-in", "Eyes in / detail push", "zoom", "Push past the whole target until one small detail fills the frame.",
    "The camera pushes in{modifiers} toward {subject}, continues beyond the overall close-up, and keeps moving until {detail} fills the entire frame edge to edge.",
    { modifiers: true, amplitude: "large", speed: "slow", fields: [target("detail", "Final eye or structural detail")], requirements: ["Choose a small destination beyond an ordinary close-up."] }),
  base("whip-pan", "Whip pan", "reveal", "Leave one target, blur across the space, and land on a second target.",
    "Open on {subject}. The camera pans sharply to the {direction}{modifiers}, sweeping off {subject} and across the intervening space to land cleanly on {destination}, {destinationPlace}. Hold the destination framing.",
    { modifiers: true, amplitude: "large", speed: "fast", fields: [target("destination", "Arrival target"), text("destinationPlace", "Arrival target's position"), pan], requirements: ["Name both the departure and arrival targets."] }),
  base("slow-pan-reveal", "Slow pan reveal", "reveal", "Pan across a place and discover the target at the end.",
    "The camera opens on {opening}, with {subject} outside the frame to the {direction}. It remains in the same position and pans slowly to the {direction}, revealing {subject}, {revealAction}, then settles on the revealed target.",
    { framing: broad, fields: [text("opening", "What is visible before the reveal"), text("revealAction", "Revealed target's position and action"), pan], requirements: ["The target begins outside the frame and is doing something when revealed."] }),
  base("walk-past-camera", "Walk past camera", "reveal", "The target approaches and passes beside the lens; the camera pans to follow.",
    "Open wide on {subject}. {subject} {movement} toward the camera, passes close beside the lens on the {direction}, and continues past it. The camera stays in place and pans quickly to the {direction} to follow the passing target.",
    { framing: broad, fields: [walk, pan], requirements: ["The target must travel toward and past the camera."] }),
  base("tilt-up-reveal", "Tilt up reveal", "reveal", "Tilt from the target's lower detail to its upper detail without moving the camera.",
    "The camera opens on {lower}, with {upper} outside the frame. From the same fixed position, it tilts upward slowly along {subject} and settles on {upper}.",
    { framing: "A lower-detail opening", fields: [target("lower", "Starting lower detail"), target("upper", "Ending upper detail")], requirements: ["Keep the ending detail outside the opening frame."] }),
  base("orbit-360", "360 orbit", "angle", "Complete a circle around the target and return to the original front view.",
    "The camera performs an arc shot{modifiers} around {subject}, completes a full 360-degree circle, passes the side and rear views, and returns to the original front view. Keep {subject} centred as the environment changes behind it.",
    { modifiers: true, amplitude: "large", speed: "fast", requirements: ["Leave space around the target for a complete orbit."] }),
  base("hero-spin", "Hero spin", "angle", "Orbit low around a target rising from a crouch.",
    "Open from a low angle on {subject} in {startingPose}. The camera performs an arc shot{modifiers}, circling low and looking upward as {subject} rises into {endingPose}. Keep the target central throughout the rise.",
    { framing: "A low-angle medium opening", modifiers: true, amplitude: "large", speed: "fast", fields: [text("startingPose", "Starting crouch or lowered pose"), text("endingPose", "Ending raised pose")], requirements: ["The target begins lowered and rises during the orbit."] }),
  base("dutch-angle", "Dutch angle", "angle", "Roll into a tilted horizon and hold the canted composition.",
    "The camera rolls {rotation} into a distinctly canted view of {subject}, tilting the horizon and vertical lines. Hold the rolled framing rather than levelling it again.",
    { fields: [choice("rotation", "Roll direction", [["counterclockwise", "Counterclockwise"], ["clockwise", "Clockwise"]], "counterclockwise")], requirements: ["A visible horizon or vertical structure makes the roll readable."] }),
  base("low-angle-hero", "Low-angle hero", "angle", "Look up from near ground level and push toward the target.",
    "The camera begins low, close to the ground and angled upward at {subject}, then pushes in{modifiers} so the target increasingly towers over the frame. Keep the low viewpoint and the background above the target readable.",
    { framing: "A low-angle medium opening", modifiers: true, speed: "slow", evidence: "Source angle was gentler than the name" }),
  base("fisheye", "Fisheye-style close-up", "angle", "Describe curved edges and exaggerated near perspective around a close target.",
    "The camera is very close to {subject}, looking through an extremely wide, visibly warped view. The middle of the picture swells toward the viewer and the outer edges curve around it. Push in slowly toward {subject}, exaggerating the difference between near and far details.",
    { framing: "A warped close-up opening", evidence: "Source did not achieve a true fisheye bulge", requirements: ["Describe the visible distortion rather than relying on a lens name."] }),
  base("crane-rise", "Crane rise", "aerial", "Follow a moving target from ground level, rise above it, and tilt down.",
    "The camera starts low beside {subject} as {subject} {movement}. It tracks the target, pedestals upward and tilts down in one continuous rising arc, ending high overhead while keeping {subject} centred and sharp.",
    { fields: [run], requirements: ["The target travels during the tracking move."] }),
  base("aerial-pullback", "Aerial pullback", "aerial", "Retreat and rise until the target becomes small and the wider place opens out.",
    "Open relatively close on {subject}. The camera pulls backward and pedestals upward together, retreating higher and farther until {subject} becomes a small shape and {widerPlace} opens out around the target.",
    { fields: [text("widerPlace", "Wider place revealed")], requirements: ["Begin relatively close so the reveal has room to expand."] }),
  base("crane-down", "Crane down", "aerial", "Descend from a high wide view and level out on the target.",
    "Open high above {subject} in a wide downward-looking view. The camera pedestals down and tilts upward together, approaching the target and levelling the lens as it descends. End face-on in a medium view of {subject}.",
    { framing: "A high wide opening", evidence: "Source reviewed one render", requirements: ["Begin high, wide and looking downward."] }),
  base("jib-up", "Jib up", "aerial", "Rise up and over the target, tilting down to reveal the place around it.",
    "Open in a medium view of {subject}. The camera rises up and over the target in one smooth arc while tilting downward, keeping the target in view. End above {subject}, looking down with the surrounding place visible.",
    { evidence: "Source reviewed one render", requirements: ["Begin in a medium view with room above the target."] }),
  base("fpv-drone", "FPV-style dive", "aerial", "Dive from high above, bank, skim low, then pull up to the target.",
    "Open in a high aerial wide view with {subject} small below. The viewpoint dives down {flightPath}, banks through the turn, skims low over {skimSurface}, then pulls upward and levels into a medium view of {subject}. This is the camera's view, with no camera apparatus visible.",
    { framing: "A high aerial wide opening", fields: [text("flightPath", "Descent route"), text("skimSurface", "Low flight surface")], requirements: ["Begin high and wide; provide a clear route toward the target."] }),
  base("overhead-swing", "Overhead swing down", "aerial", "Travel a quarter-circle from straight overhead to a face-on view.",
    "Open directly above {subject}, looking straight down. The camera swings down in front of the target in a slow quarter-circle, keeping the same distance as it travels from overhead to eye level. Tilt from straight down to level, keep {subject} centred, and end face-on. The camera never passes behind the target.",
    { framing: "A straight overhead opening", requirements: ["Use an open place; nearby tall structures may interfere with the arc."], notes: ["The source describes the viewpoint instead of naming a visible drone or rig."] }),
  base("handheld", "Handheld tracking", "tracking", "Follow a moving target with strong stride-driven lurches and corrections.",
    "The camera tracks alongside {subject} as {subject} {movement}, shaking strongly with uneven handheld lurches and framing corrections earned by the movement. Keep the target readable while the background travels past.",
    { fields: [run], requirements: ["The target moves quickly; the camera shake follows that movement."] }),
  base("snorricam", "Snorricam-style subject lock", "tracking", "Lock the target at constant size while the moving world lurches behind it.",
    "{subject} {movement}. Keep the target locked dead centre at a constant size and distance from the viewpoint while the world behind lurches and sways with the travel. The target continues forward without turning or changing direction. No camera apparatus appears in view.",
    { fields: [walk], requirements: ["The target must travel; a moving vehicle works, an immobile structure does not."], notes: ["Describe the locked picture without naming a body-mounted rig."] }),
  base("rooftop-swing", "Rooftop swing", "tracking", "Track an airborne swing, landing and turn between elevated structures.",
    "Open wide on {subject} at {departure}, ready to swing along {swingPath}. Track behind and slightly to one side as the target leaps and swings across the gap, facing the landing point with its back toward the camera. Follow the ascent and release, then the landing at {landing}, still facing away. After landing, the target turns fully on the spot to face the camera.",
    { framing: broad, fields: [text("departure", "Departure ledge or platform"), text("swingPath", "Swing line and route"), text("landing", "Landing ledge or platform")], requirements: ["Provide elevated structures, a connected swing path and a landing point.", "State facing consistently during the swing, landing and turn."], notes: ["This template does not add the source's music, sound effects or character performance."] }),
  base("rack-focus", "Rack focus", "focus", "Hold the camera still and transfer sharpness between two depth planes.",
    "Hold a static medium-wide view with two distinct depth planes visible together. {subject} is near the camera and initially sharp; {focusTo} is farther behind and initially soft. {focusCue} motivates a smooth focus transfer from {subject} to {focusTo}. The near plane falls into blur exactly as the far plane becomes sharp; the camera does not move.",
    { framing: "A medium-wide opening with two depth planes", fields: [target("focusTo", "Far focus target or targets"), text("focusCue", "Action or visual cue motivating focus")], requirements: ["Two visible depth planes and a clear focus destination are essential."], notes: ["The source used one near person and a far pair. That three-person arrangement is an example, not a universal requirement."] }),
  base("pov", "First-person POV", "focus", "View the scene through an unseen viewer's eyes, with only their hand appearing.",
    "The camera is the eyes of an unseen viewer, seeing {subject}. It moves as the viewer's head moves and sways gently when the viewer walks. Only the viewer's own hand may enter from the bottom of the frame when needed; the viewer's face and body stay unseen. {viewerAction}",
    { framing: "A first-person opening", frames: 192, fields: [text("viewerAction", "Viewer's action and target's starting position")], requirements: ["Specify where the seen target starts and what the viewer does."] }),
  base("split-screen", "Three-panel split screen", "sequence", "Show one continuous action from three angles in panels revealed in order.",
    "Divide the frame into three equal vertical panels with thin black gutters. All panels show {subject} performing the same continuous action: {action}. Lock every panel's camera off. The left panel opens first from {angle1}; the centre and right remain solid black. The centre opens next from {angle2}, and the right opens last from {angle3}. Once open, all three show the same moment of the same action in sync. State the reveal order without relying on exact onset times.",
    { framing: "Three equal vertical panels", frames: 192, fields: [text("action", "Common continuous action"), text("angle1", "Left panel angle"), text("angle2", "Centre panel angle"), text("angle3", "Right panel angle")], requirements: ["Choose one action readable from all three angles."], evidence: "Source layout worked; exact timing did not", notes: ["Panel reveals are ordered requests. Their exact timing is not guaranteed."] }),
  base("cutaway-montage", "Cutaway montage", "sequence", "Cut from the target to four authored inserts, then return to the target.",
    "Build a rapid visual cutaway montage around {subject}. Begin with a tight view of the target. Cut in order to four close inserts: first, {insert1}; next, {insert2}; then, {insert3}; finally, {insert4}. Return to a close view of {subject} at {finish}. Preserve the same target and continuity across the inserts. These are ordered cuts within the current segment, without absolute timestamps.",
    { framing: tight, fields: [text("insert1", "Insert 1 — object, action and hand"), text("insert2", "Insert 2 — object, action and hand"), text("insert3", "Insert 3 — object, action and hand"), text("insert4", "Insert 4 — object, action and hand"), text("finish", "Final position and visible results")], requirements: ["Name each insert's object, action location and acting hand, then the ending position."], notes: ["This composer keeps cuts inside the current segment. It does not add timeline segments, timestamps or sounds."] }),
  base("time-lapse", "Time-lapse surroundings", "sequence", "Keep the target at normal speed while surrounding activity rushes past.",
    "Hold a static medium-wide view of {subject}, centred and sharp. Only the target moves at normal speed with {normalMotion}. Around the target, {activity} plays as a fast time-lapse, with the surrounding movement and changing light rushing past. The camera stays locked off.",
    { framing: "A static medium-wide opening", fields: [text("normalMotion", "Target's subtle normal-speed movement"), text("activity", "Surrounding activity and changes")], requirements: ["Use a busy or visibly changing place so time-lapse has something to show."] }),
  base("bullet-time", "Bullet time — source experiment", "experiment", "Read the source's failed freeze-and-orbit experiment; no usable recipe was supplied.", "",
    { framing: "", frames: null, informational: true, evidence: "Source experiment failed; no recipe", notes: ["In this source experiment, freezing the person while orbiting reduced camera travel. That observation does not prove universal impossibility.", "The source supplies no bullet-time recipe. Choose a normal orbit or write your own experimental camera direction; this composer does not add freeze-frame editing."] }),
]);

const ids = new Map(CAMERA_RECIPES.map(recipe => [recipe.id, recipe]));
export const cameraRecipeById = id => ids.get(id) ?? CAMERA_RECIPES[0];
const clean = value => typeof value === "string" ? value.slice(0, 12000) : "";
export function cameraConfig(raw = {}) {
  const recipe = cameraRecipeById(raw.shot);
  const values = { subject: "" };
  for (const field of recipe.fields) values[field.key] = field.value ?? "";
  for (const key of Object.keys(values)) {
    if (typeof raw.values?.[key] === "string") values[key] = clean(raw.values[key]);
    const field = recipe.fields.find(entry => entry.key === key);
    if (field?.type === "choice" && !field.options.some(([option]) => option === values[key])) values[key] = field.value;
  }
  const enumValue = (key, list, fallback) => list.includes(raw[key]) ? raw[key] : fallback;
  const bindingSelections = {};
  for (const key of Object.keys(values)) {
    const rows = raw.bindingSelections?.[key];
    if (Array.isArray(rows)) bindingSelections[key] = rows.filter(row => row && typeof row.id === "string" && typeof row.handle === "string")
      .slice(0, 100).map(({ id, handle }) => ({ id: clean(id), handle: clean(handle) }));
  }
  return { kind: "camera", version: 1, shot: recipe.id, values, bindingSelections,
    subjectKind: enumValue("subjectKind", ["person", "animal", "bird", "object"], "person"),
    opening: raw.opening === undefined ? recipe.framing : clean(raw.opening),
    amplitude: enumValue("amplitude", ["default", "small", "large"], recipe.amplitude ?? "default"),
    speed: enumValue("speed", ["default", "slow", "fast"], recipe.speed ?? "default"),
    previewText: clean(raw.previewText), generatedText: clean(raw.generatedText),
  };
}
export function cameraMissingFields(config) {
  const recipe = cameraRecipeById(config.shot);
  if (recipe.informational) return [];
  return [{ key: "subject", label: "Camera target", required: true }, ...recipe.fields]
    .filter(field => field.required && !String(config.values?.[field.key] ?? "").trim());
}
export function composeCamera(raw) {
  const config = cameraConfig(raw), recipe = cameraRecipeById(config.shot);
  if (recipe.informational) return "";
  let modifiers = "";
  if (recipe.modifiers && config.amplitude !== "default") modifiers += ` with ${config.amplitude} amplitude`;
  if (recipe.modifiers && config.speed !== "default") modifiers += ` at ${config.speed} speed`;
  const values = { ...config.values, modifiers };
  // Empty controls remain visibly unresolved in the draft. Apply is blocked
  // until they are supplied; the labels are never sent to the model.
  const clause = recipe.clause.replace(/\{([A-Za-z0-9]+)\}/g, (_, key) =>
    key === "modifiers" ? modifiers : String(values[key] ?? "").trim() || `{${key}}`);
  return `${config.opening.trim() ? `Opening composition: ${config.opening.trim()}. ` : ""}${clause}`;
}

// Exporting source keys keeps data-driven labels as reviewable as literal t().
export const CAMERA_DATA_UI_STRINGS = [...new Set([
  ...CAMERA_GROUPS.map(row => row.label),
  ...CAMERA_RECIPES.flatMap(row => [row.name, row.description, row.evidence, ...row.requirements, ...row.notes,
    ...row.fields.flatMap(field => [field.label, ...(field.options?.map(([, label]) => label) ?? [])])]),
])];
