import { SWAP_FIELDS } from "./bfs-swap-catalog.js";
export { SWAP_FIELDS, swapLabel } from "./bfs-swap-catalog.js";

const choices = new Map(SWAP_FIELDS.map(field => [field.id, new Map(field.options.map(option =>
  [option.id, option.label.en.toLowerCase()]))]));
const cleanText = value => typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "";
const nameOf = (field, value) => choices.get(field)?.get(value) ?? "";

export function newSwapRow(tag = "@subject") {
  return { tag };
}

/** Keep only the public recipe schema. No display labels or inferred handles are stored. */
export function normalizeSwapRows(rows, { allowDescription = false } = {}) {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 4).map(raw => {
    const row = { tag: cleanText(raw?.tag) };
    if (allowDescription && cleanText(raw?.replacement)) row.replacement = cleanText(raw.replacement);
    for (const key of choices.keys()) {
      if (choices.get(key).has(raw?.[key])) row[key] = raw[key];
      const detail = cleanText(raw?.custom?.[key]);
      if (detail) (row.custom ??= {})[key] = detail;
    }
    if (colorDescriptions(row).length < 2) {
      delete row.colorMode;
      if (row.custom) {
        delete row.custom.colorMode;
        if (!Object.keys(row.custom).length) delete row.custom;
      }
    }
    return row;
  });
}

const AGE_NOUNS = {
  child: ["child","girl","boy"], teen: ["teenager","teenage girl","teenage boy"],
  young: ["young adult","young adult woman","young adult man"], adult: ["adult","adult woman","adult man"],
  middle: ["middle-aged adult","middle-aged woman","middle-aged man"], older: ["older adult","older woman","older man"],
};
const X = {
  farLeft: "near the left edge of the frame", left: "on the left side of the frame", slightLeft: "just left of center",
  center: "centered horizontally in the frame", slightRight: "just right of center", right: "on the right side of the frame",
  farRight: "near the right edge of the frame",
};
const Y = {
  top: "near the top of the frame", upper: "in the upper half of the frame", slightUp: "just above center",
  center: "centered vertically in the frame", slightDown: "just below center", lower: "in the lower half of the frame",
  bottom: "near the bottom of the frame",
};
const Z = {front:"in the foreground", middle:"in the middle ground", back:"in the background"};

function spatialPosition({x, y, depth}) {
  let screen;
  if (x === "center" && y === "center") screen = "in the center of the frame";
  else if (["slightLeft","slightRight"].includes(x) && ["slightUp","slightDown"].includes(y)) {
    const vertical = y === "slightUp" ? "above" : "below";
    const horizontal = x === "slightLeft" ? "left" : "right";
    screen = `just ${vertical} and to the ${horizontal} of center`;
  } else if (["farLeft","farRight"].includes(x) && ["top","bottom"].includes(y)) {
    screen = `near the ${y === "top" ? "upper" : "lower"} ${x === "farLeft" ? "left" : "right"} corner of the frame`;
  } else {
    screen = [X[x],Y[y]].filter(Boolean).join(" and ");
  }
  return [screen, Z[depth]].filter(Boolean).join(" ");
}

const LENGTH = {cropped:"close-cropped", short:"short", chin:"chin-length", shoulder:"shoulder-length", long:"long"};
const TEXTURE = {straight:"straight", wavy:"wavy", curly:"curly", coily:"tightly curled", perm:"permed"};
const STYLING = {loose:"worn loose", ponytail:"tied in a ponytail", updo:"worn up", bun:"tied in a bun", fringe:"with bangs", bob:"cut in a bob"};

function colorDescriptions(row) {
  return [...new Set(["hairColor","hairColor2"].map(key =>
    [nameOf(key, row[key]), row.custom?.[key]].filter(Boolean).join(", ")).filter(Boolean))];
}

function hairClue(row) {
  const colors = row.custom?.hairColor || row.custom?.hairColor2 ? [] : colorDescriptions(row);
  const blend = colors.length === 2 && row.colorMode === "blend";
  const adjectives = [LENGTH[row.hairLength], TEXTURE[row.hairTexture], blend ? "" : colors.join(" or "), row.hairStyle === "braided" ? "braided" : ""].filter(Boolean);
  const styling = STYLING[row.hairStyle];
  if (!adjectives.length && !styling && !blend) return "";
  if (!adjectives.length && !blend && row.hairStyle === "fringe") return " with bangs";
  const words = [...adjectives, "hair"];
  if (blend) words.push(`showing both ${colors[0]} and ${colors[1]}`);
  if (styling) words.push(styling);
  return " with " + words.join(" ");
}

const SLEEVES = {sleeveless:"sleeveless", short:"short-sleeved", elbow:"elbow-sleeved", "three-quarter":"three-quarter-sleeved", long:"long-sleeved"};
function garment(row, slot) {
  const type = row[slot] === "tshirt" ? "T-shirt" : nameOf(slot, row[slot]);
  const color = nameOf(slot + "Color", row[slot + "Color"]);
  const material = nameOf(slot + "Material", row[slot + "Material"]);
  const sleeveless = ["tank","vest"].includes(row[slot]);
  const sleeve = sleeveless ? "" : SLEEVES[row[slot + "Sleeves"]];
  if (!type && !sleeve && !material && !color) return "";
  if (slot === "bottom") {
    const fabric = row.bottom === "jeans" && row.bottomMaterial === "denim" ? "" : material;
    const description = [color, fabric, type || "bottoms"].filter(Boolean).join(" ");
    return type === "skirt" ? (/^[aeiou]/iu.test(description) ? "an " : "a ") + description : description;
  }
  const description = [sleeve, color, material, type || (slot === "top" ? "top" : "outer layer")].filter(Boolean).join(" ");
  return (/^[aeiou]/iu.test(description) ? "an " : "a ") + description;
}

const POSES = {
  standing:"standing", seated:"sitting", kneeling:"kneeling", oneKnee:"down on one knee",
  crouching:"crouching", squatting:"squatting", lying:"lying", supine:"lying on their back",
  prone:"lying face down", side:"lying on their side", leaning:"leaning", forward:"leaning forward",
  crossLegged:"sitting cross-legged", reclining:"reclining", bending:"bending down",
  allFours:"on their hands and knees", armsCrossed:"keeping their arms folded",
};
const SUPPORTS = {
  floor:"the floor", ground:"the ground", bed:"a bed", mat:"a mat", grass:"the grass", beach:"the sand",
  chair:"a chair", bench:"a bench", sofa:"a sofa", stool:"a stool", stairs:"the steps", platform:"a platform",
  wall:"a wall", railing:"a railing", post:"a pillar", table:"a table", desk:"a desk", counter:"a counter",
  doorway:"a doorway", window:"a window", vehicle:"a vehicle", vehicleSide:"a vehicle", tree:"a tree",
};
const GROUND = new Set(["floor","ground","mat","grass","beach","stairs","platform"]);
const FURNITURE = new Set(["bed","chair","bench","sofa","stool"]);
const SEATED_POSES = new Set(["seated","crossLegged","reclining"]);
const FLOOR_POSES = new Set(["seated","kneeling","oneKnee","squatting","lying","supine","prone","side","crossLegged","reclining","allFours"]);
const LEAN_SUPPORTS = new Set(["wall","railing","post","tree","table","desk","counter"]);
const ACTION = {away:"facing away from the camera", facing:"facing the camera", profile:"in profile",
  reaching:"reaching out", holding:"holding something"};

function posture(row) {
  const {pose, support} = row;
  let verb = POSES[pose] || "";
  if (pose === "lying" && !support) verb = "lying down";
  if (!support) return verb;
  let preposition = "near";
  if (support === "vehicle") preposition = "inside";
  else if (support === "vehicleSide") preposition = "beside";
  else if (support === "doorway" || support === "chair" && SEATED_POSES.has(pose)) preposition = "in";
  else if (pose === "leaning" && LEAN_SUPPORTS.has(support)) preposition = "against";
  else if (GROUND.has(support) || support === "bed" && FLOOR_POSES.has(pose)
    || FURNITURE.has(support) && (SEATED_POSES.has(pose) || ["lying","supine","prone","side"].includes(pose))) preposition = "on";
  else if (["table","desk","counter","window"].includes(support)) preposition = "at";
  return [verb, preposition, SUPPORTS[support]].filter(Boolean).join(" ");
}
const asPredicate = items => items.length <= 2 ? items.join(" and ") : items.slice(0,-1).join(", ") + ", and " + items.at(-1);
function sourceDescription(row) {
  const gender = row.person ?? "person";
  const age = AGE_NOUNS[row.age]?.[{person:0, woman:1, man:2}[gender]];
  const role = row.role === "main" ? "main character" : nameOf("role", row.role);
  const useRoleNoun = role && !age && gender === "person";
  const noun = age || (useRoleNoun ? role : gender);
  const clauses = [];
  const details = [];
  if (role && !useRoleNoun) {
    const article = row.role === "main" ? "the" : "a";
    clauses.push(`is ${article} ${role}`);
  }
  const position = spatialPosition(row);
  const action = ACTION[row.action] ?? nameOf("action", row.action);
  const pose = posture(row);
  const body = [[pose, position].filter(Boolean).join(" "), action].filter(Boolean).join(" and ");
  if (body) clauses.push("is " + body);
  if (row.order) {
    const order = nameOf("order", row.order);
    clauses.push(["left1","right1"].includes(row.order) ? `is the ${order} person` : "is " + order);
  }
  const top = garment(row, "top"), outer = garment(row, "outer"), bottom = garment(row, "bottom");
  const upperBody = [top, outer].filter(Boolean).join(" under ");
  const outfit = [upperBody, bottom].filter(Boolean).join(top && outer ? ", along with " : " and ");
  if (outfit) {
    if (clauses.length) details.push("This person is wearing " + outfit + ".");
    else clauses.push("is wearing " + outfit);
  }
  const phrase = "the " + noun + hairClue(row) + (clauses.length ? " who " + asPredicate(clauses) : "");
  return {phrase, details};
}

const CUSTOM_CUES = {
  person: "person", age: "age", role: "role", x: "horizontal position", y: "vertical position",
  depth: "position relative to the camera", order: "position among the people", pose:"posture", support:"surroundings", action: "action",
  hairLength: "hair length", hairTexture:"hair texture", hairStyle: "hairstyle", hairColor: "hair color",
  hairColor2: "second hair color", colorMode: "hair colors",
  top:"top", topSleeves:"top sleeves", topMaterial:"top material", topColor:"top color",
  outer:"outer layer", outerSleeves:"outer layer sleeves", outerMaterial:"outer layer material", outerColor:"outer layer color",
  bottom:"lower-body clothing", bottomMaterial:"lower-body clothing material", bottomColor:"lower-body clothing color",
};
const quote = value => "“" + value.replace(/[“”]/gu, '"') + "”";
function sourceNotes(row) {
  const notes = Object.entries(row.custom ?? {}).filter(([key]) => !["hairColor","hairColor2"].includes(key)).map(([key,value]) => {
    const cue = value.replace(/[“”]/gu, '"');
    if (key === "person") return `Use “${cue}” to identify this original person.`;
    return `For this original person’s ${CUSTOM_CUES[key]}, look for “${cue}”.`;
  });
  if (row.custom?.hairColor || row.custom?.hairColor2) {
    const colors = colorDescriptions(row).map(quote);
    if (colors.length === 1) notes.push(`For this original person’s hair color, look for ${colors[0]}.`);
    else if (row.colorMode === "blend") notes.push(`Look for both ${colors[0]} and ${colors[1]} in this original person’s hair.`);
    else notes.push(`This original person’s hair color matches either ${colors[0]} or ${colors[1]}.`);
  }
  return notes;
}

function hasSourceClue(row) {
  return Object.keys(row).some(key => !["tag","replacement","colorMode"].includes(key) && !(key === "person" && row.person === "person"));
}

function sourceIdentity(row) {
  // Equivalence matters for e.g. "yellow or orange" vs "orange or yellow".
  const source = { ...row };
  delete source.tag;
  delete source.replacement;
  if (source.person === "person") delete source.person;
  const colors = colorDescriptions(row).map(value => value.normalize("NFKC").toLowerCase()).sort();
  delete source.hairColor;
  delete source.hairColor2;
  if (colors.length) source.colors = colors;
  if (colors.length < 2 || source.colorMode === "either") delete source.colorMode;
  if (source.custom) {
    source.custom = Object.fromEntries(Object.entries(source.custom).filter(([key]) => !["hairColor","hairColor2"].includes(key))
      .map(([key,value]) => [key, value.normalize("NFKC").toLowerCase().replace(/[.!?,。！？]+$/u, "")]));
    if (!Object.keys(source.custom).length) delete source.custom;
  }
  return new Set(Object.entries(source).flatMap(([key,value]) =>
    key === "custom" ? Object.entries(value).map(([field,text]) => JSON.stringify([key, field, text]))
      : [JSON.stringify([key, value])]));
}

// With two people described as "left, woman" and "left, woman, short hair",
// both descriptions match the second person. Each needs a distinguishing clue.
function allCluesMatch(first, second) {
  return first.size > 0 && [...first].every(clue => second.has(clue));
}

const TAG = /^@(?:[A-Za-z][A-Za-z0-9_]{0,31}|[A-Za-z]+-\d+)$/u;
const SOURCE_TAG = /@[\p{L}\p{N}_-]+|<(?:Subject|Picture|Video|Audio)\s*\d+>/iu;

function guideSource(tag) {
  return TAG.test(tag) ? tag : "the guide video";
}

function replacementText(row, allowDescription, issues, index) {
  const description = allowDescription ? cleanText(row.replacement).replace(/[.!?。！？]+$/u, "").trim() : "";
  if (row.tag && description) issues.push({code:"ambiguous-replacement",row:index});
  else if (row.tag && !TAG.test(row.tag)) issues.push({code:"invalid-tag",row:index});
  else if (!row.tag && !description) issues.push({code:allowDescription ? "missing-replacement" : "missing-tag",row:index});
  else if (description && SOURCE_TAG.test(description)) issues.push({code:"invalid-replacement",row:index});
  return row.tag || description;
}

/** No automatic handle creation here. The owner selects exact handles from the receiving card. */
export function composeSwapPrompt(input, {medium = "video", allowDescription = false, guideTag = ""} = {}) {
  const issues = [];
  if (!Array.isArray(input) || input.length < 1 || input.length > 4) {
    return { text: "", descriptions: [], issues: [{ code: "invalid-count", row: 0 }] };
  }
  const video = medium === "video";
  const guide = video ? guideSource(guideTag) : "";
  const rows = normalizeSwapRows(input, { allowDescription });
  const descriptions = [];
  const paragraphs = [];
  const sources = [];
  for (const [index, row] of rows.entries()) {
    const replacement = replacementText(row, allowDescription, issues, index);
    if (video && row.tag && row.tag === guideTag) issues.push({code:"invalid-tag",row:index});
    const generic = !hasSourceClue(row);
    if (generic && rows.length > 1) issues.push({code:"missing-source",row:index});
    if (Object.values(row.custom ?? {}).some(text => SOURCE_TAG.test(text))) issues.push({code:"source-tag",row:index});
    for (const slot of ["top","outer"]) {
      const sleeves = row[slot + "Sleeves"];
      if (["tank","vest"].includes(row[slot]) && sleeves && sleeves !== "sleeveless") {
        issues.push({code:"incompatible-sleeves",row:index,field:slot + "Sleeves"});
      }
    }
    if ((row.pose === "standing" || FLOOR_POSES.has(row.pose)) && ["walking","running"].includes(row.action)) {
      issues.push({code:"incompatible-motion",row:index,field:"action"});
    }
    const clues = sourceIdentity(row);
    const {phrase, details} = sourceDescription(row);
    const notes = [...details, ...sourceNotes(row)];
    const description = notes.length ? [phrase + ".", ...notes].join(" ") : phrase;
    descriptions.push(description);
    const wording = description.normalize("NFKC").toLowerCase();
    const other = sources.findIndex(previous => previous.wording === wording ||
      allCluesMatch(previous.clues, clues) || allCluesMatch(clues, previous.clues));
    if (other >= 0) issues.push({code:"ambiguous-source",row:index,other});
    sources.push({clues, wording});
    if (generic && rows.length === 1) {
      const where = video ? ` in ${guide}` : medium === "image" ? " in the source image" : "";
      paragraphs.push(`Replace ${phrase}${where} with ${replacement}.`);
    } else {
      let identify = medium === "image" ? "In the source image, identify" : "Identify";
      if (video) identify = index === 0 ? `At the start of ${guide}, identify` : "At that same starting moment, identify";
      paragraphs.push([`${identify} ${phrase}.`, ...notes, `Replace that person with ${replacement}${video ? " throughout the shot" : ""}.`].join(" "));
    }
  }
  const preserve = video ? "Keep the original movement, expressions, camera framing, and background."
    : "Keep the original pose, expression, framing, and background.";
  let text = paragraphs.join("\n") + (paragraphs.length === 1 ? " " : "\n") + preserve;
  if (rows.length > 1 || hasSourceClue(rows[0])) text += " Leave everyone else unchanged.";
  return { text: issues.length ? "" : text, descriptions, issues };
}

/** The source describes the object already in the scene. Only the destination may use a bound tag. */
export function composeObjectSwapPrompt(input, {medium = "generic", allowDescription = true, guideTag = ""} = {}) {
  const issues = [], descriptions = [], paragraphs = [];
  if (!Array.isArray(input) || input.length < 1 || input.length > 4)
    return {text:"", descriptions, issues:[{code:"invalid-count",row:0}]};
  const sources = [];
  for (const [index, raw] of input.entries()) {
    const source = cleanText(raw?.source);
    const row = normalizeSwapRows([raw], {allowDescription})[0];
    const position = spatialPosition(row);
    const replacement = replacementText(row, allowDescription, issues, index);
    if (medium === "video" && row.tag && row.tag === guideTag) issues.push({code:"invalid-tag",row:index});
    if (!source) issues.push({code:"missing-source",row:index});
    else if (SOURCE_TAG.test(source)) issues.push({code:"source-tag",row:index});
    const clues = [source.normalize("NFKC").toLowerCase()];
    for (const key of ["x","y","depth"]) if (row[key]) clues.push(key + "=" + row[key]);
    const signature = new Set(clues);
    const other = sources.findIndex(previous => allCluesMatch(previous, signature) || allCluesMatch(signature, previous));
    if (other >= 0) issues.push({code:"ambiguous-source",row:index,other});
    sources.push(signature);
    const object = ["the object",position,"described as",quote(source)].filter(Boolean).join(" ");
    descriptions.push(object);
    const where = medium === "image" ? "In the source image, replace" : medium === "video" ? `In ${guideSource(guideTag)}, replace` : "Replace";
    paragraphs.push(`${where} ${object} with ${replacement}.`);
  }
  paragraphs.push("Keep everything else in the scene unchanged.");
  return {text:issues.length ? "" : paragraphs.join(input.length === 1 ? " " : "\n"), descriptions, issues};
}
