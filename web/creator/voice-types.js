// Ordinary vocal descriptions, not model control tokens or audio transforms.
// Each dimension is exclusive; dimensions combine inside the protected lead.
const GENDERS = [
  ["female", "Female voice", "a female voice"],
  ["male", "Male voice", "a male voice"],
];

const GENDERED_AGES = {
  child: { female: "a young girl", male: "a young boy" },
  older_child: { female: "a girl in late childhood", male: "a boy in late childhood" },
  teen: { female: "a teenage girl", male: "a teenage boy" },
  young_adult: { female: "a young adult woman", male: "a young adult man" },
  adult: { female: "an adult woman", male: "an adult man" },
  middle_aged: { female: "a middle-aged woman", male: "a middle-aged man" },
  mature: { female: "a mature woman", male: "a mature man" },
  older_adult: { female: "an older woman", male: "an older man" },
  elderly: { female: "an elderly woman", male: "an elderly man" },
};

const genderedAgePrefix = (age, gender) => `in the voice of ${GENDERED_AGES[age][gender]}`;
const GENDER_PREFIXES = new Map(GENDERS.flatMap(([gender, , phrase]) => [
  [`in ${phrase}`, { gender, age: "" }],
  ...Object.keys(GENDERED_AGES).map(age => [genderedAgePrefix(age, gender), { gender, age }]),
]));

export const VOICE_TYPE_GROUPS = [
  { id: "gender", label: "Voice gender", options: GENDERS },
  { id: "age", label: "Perceived voice age", options: [
    ["child", "Childlike voice", "a childlike vocal age"],
    ["older_child", "Older child voice", "an older-child vocal age"],
    ["teen", "Teenage voice", "a teenage vocal age"],
    ["young_adult", "Young adult voice", "a young-adult vocal age"],
    ["adult", "Adult voice", "an adult vocal age"],
    ["middle_aged", "Middle-aged voice", "a middle-aged vocal age"],
    ["mature", "Mature voice", "a mature vocal age"],
    ["older_adult", "Older adult voice", "an older-adult vocal age"],
    ["elderly", "Elderly voice", "an elderly vocal age"],
  ] },
  { id: "pitch", label: "Voice pitch", options: [
    ["very_low", "Very low pitch", "a very low pitch"],
    ["low", "Low pitch", "a low pitch"],
    ["mid_low", "Medium-low pitch", "a medium-low pitch"],
    ["mid", "Middle pitch", "a middle pitch"],
    ["mid_high", "Medium-high pitch", "a medium-high pitch"],
    ["high", "High pitch", "a high pitch"],
    ["very_high", "Very high pitch", "a very high pitch"],
    ["bass", "Bass register", "a bass vocal register"],
    ["baritone", "Baritone register", "a baritone vocal register"],
    ["tenor", "Tenor register", "a tenor vocal register"],
    ["alto", "Alto register", "an alto vocal register"],
    ["soprano", "Soprano register", "a soprano vocal register"],
  ] },
  { id: "timbre", label: "Voice timbre", options: [
    ["warm", "Warm timbre", "a warm timbre"],
    ["bright", "Bright timbre", "a bright timbre"],
    ["dark", "Dark timbre", "a dark timbre"],
    ["rich", "Rich timbre", "a rich timbre"],
    ["light", "Light timbre", "a light timbre"],
    ["rounded", "Rounded timbre", "a rounded timbre"],
    ["resonant", "Resonant timbre", "a resonant timbre"],
    ["nasal", "Nasal timbre", "a nasal timbre"],
    ["airy", "Airy timbre", "an airy timbre"],
    ["metallic", "Metallic timbre", "a metallic timbre"],
    ["hollow", "Hollow timbre", "a hollow timbre"],
    ["velvety", "Velvety timbre", "a velvety timbre"],
  ] },
  { id: "texture", label: "Voice texture", options: [
    ["clean", "Clean texture", "a clean vocal texture"],
    ["smooth", "Smooth texture", "a smooth vocal texture"],
    ["breathy", "Breathy texture", "a breathy vocal texture"],
    ["husky", "Husky texture", "a husky vocal texture"],
    ["raspy", "Raspy texture", "a raspy vocal texture"],
    ["gravelly", "Gravelly texture", "a gravelly vocal texture"],
    ["hoarse", "Hoarse texture", "a hoarse vocal texture"],
    ["creaky", "Creaky texture", "a creaky vocal texture"],
    ["soft_grain", "Lightly grainy texture", "a lightly grainy vocal texture"],
    ["reedy", "Reedy texture", "a reedy vocal texture"],
    ["delicate", "Delicate texture", "a delicate vocal texture"],
    ["rounded_edge", "Soft-edged texture", "a soft-edged vocal texture"],
  ] },
  { id: "articulation", label: "Voice articulation", options: [
    ["clear", "Clear articulation", "clear articulation"],
    ["crisp", "Crisp consonants", "crisp consonants"],
    ["rounded", "Rounded vowels", "rounded vowels"],
    ["soft", "Soft consonants", "soft consonants"],
    ["precise", "Precise diction", "precise diction"],
    ["relaxed", "Relaxed diction", "relaxed diction"],
    ["connected", "Connected phrasing", "connected phrasing"],
    ["clipped", "Clipped phrasing", "clipped phrasing"],
    ["measured", "Measured enunciation", "measured enunciation"],
    ["conversational", "Conversational diction", "conversational diction"],
  ] },
  { id: "character", label: "Voice character", options: [
    ["feminine", "Feminine voice character", "a feminine voice character"],
    ["masculine", "Masculine voice character", "a masculine voice character"],
    ["androgynous", "Androgynous voice character", "an androgynous voice character"],
    ["neutral", "Neutral voice character", "a neutral voice character"],
    ["narrator", "Narrator voice character", "a narrator voice character"],
    ["broadcast", "Broadcast voice character", "a broadcast voice character"],
    ["synthetic", "Synthetic voice character", "a synthetic voice character"],
  ] },
].map(group => ({ ...group, options: group.options.map(([id, label, phrase]) => ({ id, label, phrase })) }));

export const MAX_VOICE_PREFIX = 240;

export function normalizeVoiceTypes(raw = {}) {
  return Object.fromEntries(VOICE_TYPE_GROUPS.map(group => [group.id,
    group.options.some(option => option.id === raw?.[group.id]) ? raw[group.id] : ""]));
}

export function voiceTypePrefix(raw = {}) {
  const selected = normalizeVoiceTypes(raw);
  const gender = GENDERS.find(([id]) => id === selected.gender);
  const identity = !gender ? "" : selected.age
    ? genderedAgePrefix(selected.age, selected.gender) : `in ${gender[2]}`;
  const phrases = VOICE_TYPE_GROUPS.flatMap(group => {
    if (group.id === "gender" || gender && group.id === "age") return [];
    const option = group.options.find(value => value.id === selected[group.id]);
    return option ? [option.phrase] : [];
  });
  return [identity, phrases.length ? `with ${phrases.join(", ")}` : ""].filter(Boolean).join(" ");
}

export function combinedVoiceDescription(raw = {}, custom = "") {
  return [voiceTypePrefix(raw), String(custom ?? "").trim().replace(/[,.]+$/, "")].filter(Boolean).join("; ");
}

/** Recognize only our exact vocabulary. Unknown authored wording stays intact. */
export function splitVoiceDescription(value = "") {
  const original = String(value ?? "");
  let [prefix, ...rest] = original.split("; ");
  const types = normalizeVoiceTypes();
  const separator = prefix.indexOf(" with ");
  const gender = GENDER_PREFIXES.get(separator < 0 ? prefix : prefix.slice(0, separator));
  if (gender) {
    Object.assign(types, gender);
    if (separator < 0) return { voiceTypes: types, voice: rest.join("; ") };
    prefix = prefix.slice(separator + 1);
  }
  if (!prefix.startsWith("with ")) return { voiceTypes: types, voice: original };
  for (const phrase of prefix.slice(5).split(", ")) {
    const group = VOICE_TYPE_GROUPS.find(entry => entry.id !== "gender"
      && !(gender && entry.id === "age") && entry.options.some(option => option.phrase === phrase));
    if (!group || types[group.id]) return { voiceTypes: normalizeVoiceTypes(), voice: original };
    types[group.id] = group.options.find(option => option.phrase === phrase).id;
  }
  return { voiceTypes: types, voice: rest.join("; ") };
}
