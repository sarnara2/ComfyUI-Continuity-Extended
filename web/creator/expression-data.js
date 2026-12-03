// The presets use visible acting cues. The English prose follows the MiniMax
// H3 Base and Ref2VA guides; the recipes are editor metadata, not model controls.
const groups = [
  ["rest", "Neutral & composed", "중립·침착", [
    ["neutral", "Resting face", "편안한 얼굴", "composure", { brows: "the brows stay relaxed", eyes: "relaxed", mouth: "the lips rest together" }],
    ["attentive", "Listening closely", "귀 기울여 듣기", "attention", { eyes: "open naturally", gaze: "the gaze stays on the other person", jaw: "the jaw rests loosely" }],
    ["resolve", "Quiet resolve", "조용한 결의", "resolve", { brows: "the brow settles", gaze: "the gaze fixes straight ahead", mouth: "the lips press into a steady line" }],
    ["blank", "Distant stillness", "멍한 얼굴", "detachment", { eyes: "heavy-lidded", gaze: "the gaze loses focus", mouth: "the lips hang slightly apart" }],
  ]],
  ["joy", "Joy & affection", "즐거움·애정", [
    ["smile", "Warm smile", "따뜻한 미소", "warmth", { cheeks: "the cheeks lift", eyes: "softened at the outer corners", mouth: "both mouth corners lift into a gentle smile" }],
    ["smile_spread", "Growing smile", "번지는 미소", "delight", { cheeks: "the cheeks gradually rise", mouth: "a small smile gradually spreads to both corners" }],
    ["quiet_amusement", "Suppressing a laugh", "웃음 참기", "amusement", { cheeks: "the cheeks bunch", mouth: "the lips stay together while the corners pull upward" }],
    ["joyful_grin", "Open grin", "활짝 웃음", "joy", { cheeks: "the cheeks round upward", eyes: "creased at the outer corners", mouth: "the upper teeth show as the mouth widens into a grin" }],
    ["shy", "Shy affection", "수줍은 호감", "affection", { gaze: "the gaze dips briefly, then returns", mouth: "a small closed-mouth smile forms" }],
    ["tender", "Tender look", "다정한 눈길", "tenderness", { eyes: "softened", gaze: "the gaze lingers on the other person", mouth: "the corners lift just enough to suggest a smile" }],
    ["playful_wink", "Playful wink", "장난스러운 윙크", "playfulness", { leftEye: "closed briefly in a deliberate wink", rightEye: "open", mouth: "a small playful smile stays in place" }],
  ]],
  ["tension", "Tension & unease", "긴장·불안", [
    ["tense", "Held tension", "긴장한 얼굴", "tension", { brows: "the inner brows draw together", mouth: "the lips press together", jaw: "the jaw tightens" }],
    ["wary", "On guard", "경계하는 얼굴", "wariness", { eyes: "slightly narrowed", gaze: "the gaze checks off to the side and returns", jaw: "the jaw stays firm" }],
    ["hesitate", "Hesitation", "망설임", "hesitation", { gaze: "the gaze wavers between two points", mouth: "the lips part, then close again" }],
    ["nervous_smile", "Nervous smile", "어색한 미소", "unease", { eyes: "tense along the lower lids", mouth: "a tight, brief smile appears and fades" }],
    ["anxious", "Trying to stay calm", "불안을 숨김", "anxiety", { brows: "the inner brows lift and briefly tighten", gaze: "the gaze breaks contact", mouth: "the lips flatten into a controlled line" }],
    ["strain", "Holding back a reaction", "반응을 억누름", "strain", { cheeks: "the cheek muscles tense", mouth: "the lips purse", jaw: "the jaw stiffens" }],
  ]],
  ["fear", "Fear & shock", "공포·충격", [
    ["startled", "Startled", "깜짝 놀람", "alarm", { brows: "the brows shoot upward", eyes: "wide open for a beat", mouth: "the lips spring apart" }],
    ["fear", "Growing fear", "공포가 커짐", "fear", { brows: "the inner brows rise and pull together", eyes: "wide with tension in the lower lids", mouth: "the lips part and draw back" }],
    ["freeze", "Frozen with fear", "얼어붙은 공포", "fear", { eyes: "held wide and still", gaze: "the gaze locks on the threat", jaw: "the jaw remains stiff" }],
    ["flinch", "Brief wince", "화들짝 움츠림", "alarm", { eyes: "squeezed shut for an instant", brows: "the brows draw down abruptly", mouth: "the mouth tightens sharply" }],
    ["disbelief", "Stunned disbelief", "믿기지 않는 충격", "disbelief", { eyes: "unusually still", gaze: "the gaze stays fixed as the reaction lands", mouth: "the mouth hangs a little open" }],
  ]],
  ["pain", "Pain & distress", "고통·괴로움", [
    ["winced_pain", "Sharp wince", "찌르는 고통", "pain", { brows: "the inner brows draw down and together", eyes: "squeezed almost shut", cheeks: "the upper cheeks tighten", mouth: "the lips pull taut" }],
    ["aching", "Dull ache", "지속되는 통증", "pain", { brows: "a small crease remains between the brows", eyes: "heavy and tense underneath", jaw: "the jaw repeatedly tightens and settles" }],
    ["pain_grimace", "Agonized grimace", "고통에 일그러짐", "distress", { brows: "the brow furrows deeply", eyes: "narrowed by tension around the eyes", cheeks: "the cheek muscles bunch sharply", mouth: "the mouth opens with its corners drawn back" }],
    ["gritted_pain", "Gritting through pain", "이를 악문 고통", "pain", { brows: "the brows knot", eyes: "narrowed", jaw: "the jaw clenches and the jaw muscles stand out" }],
    ["asymmetric_pain", "Asymmetric pain", "좌우가 다른 고통", "pain", { brows: "the inner brows pull together", leftEye: "narrowed to a slit", rightEye: "slightly more open", mouth: "the mouth opens wide with tense corners" }],
    ["exhausted", "Exhausted distress", "지쳐 가는 괴로움", "exhaustion", { eyes: "heavy-lidded", cheeks: "the cheeks lose their tension", mouth: "the lips fall apart as the face slackens" }],
  ]],
  ["sadness", "Sadness & melancholy", "슬픔·멜랑콜리", [
    ["sad", "Quiet sadness", "조용한 슬픔", "sadness", { brows: "the inner brow rises a little", gaze: "the gaze lowers", mouth: "the mouth corners sink" }],
    ["held_tears", "Holding back tears", "눈물 참기", "grief", { eyes: "moist at the rims with blinking held back", mouth: "the lower lip trembles before the lips press together" }],
    ["crumpled", "Face crumpling", "울음을 터뜨리기 직전", "grief", { brows: "the inner brows draw up and together", eyes: "tightly narrowed", cheeks: "the cheeks tighten", mouth: "the mouth corners pull downward as the face crumples" }],
    ["after_crying", "Numb after crying", "울고 난 뒤 멍한 얼굴", "numbness", { eyes: "heavy and moist", gaze: "the gaze sits low without a clear focus", jaw: "the jaw hangs loose" }],
    ["melancholy", "Melancholy", "멜랑콜리", "melancholy", { eyes: "soft and heavy-lidded", gaze: "the gaze lingers downward before slowly drifting away", mouth: "the relaxed corners sit slightly low" }],
    ["bittersweet", "Bittersweet smile", "애써 짓는 슬픈 미소", "sadness", { eyes: "heavy despite the smile", mouth: "the corners briefly lift into a fragile smile, then sink again" }],
    ["disappointment", "Disappointed", "실망한 얼굴", "disappointment", { gaze: "the gaze falls away", mouth: "the mouth corners lose their lift", jaw: "the jaw loosens" }],
  ]],
  ["anger", "Anger & aversion", "분노·불쾌", [
    ["restrained_anger", "Restrained anger", "억눌린 분노", "anger", { brows: "the brows lower and move inward", eyes: "narrowed", jaw: "the jaw sets without opening the mouth" }],
    ["anger", "Open anger", "드러나는 분노", "anger", { brows: "the brows pull sharply down", eyes: "fixed in a hard stare", mouth: "the lips pull back into a hard grimace" }],
    ["irritation", "Brief irritation", "짧은 짜증", "irritation", { gaze: "the gaze flicks aside", mouth: "the lips flatten briefly", jaw: "the jaw tightens for a beat" }],
    ["disgust", "Disgust", "혐오감", "disgust", { brows: "the brow lowers", cheeks: "the nose wrinkles above the lifted cheeks", mouth: "the upper lip curls upward" }],
    ["contempt", "One-sided smirk", "한쪽 비웃음", "contempt", { eyes: "half-lidded", mouth: "only the right corner of the mouth lifts into a tight smirk" }],
  ]],
  ["wonder", "Surprise & curiosity", "놀람·호기심", [
    ["surprise", "Surprised recognition", "알아보고 놀람", "surprise", { brows: "the brows lift", eyes: "widened", gaze: "the gaze snaps into focus", mouth: "the lips part a little" }],
    ["curious", "Curious glance", "호기심 어린 눈길", "curiosity", { brows: "one brow lifts slightly", gaze: "the gaze moves toward the point of interest and holds", mouth: "the lips stay softly together" }],
    ["skeptical", "Skeptical look", "의심하는 얼굴", "skepticism", { brows: "one eyebrow lifts while the other stays level", eyes: "slightly narrowed", mouth: "the lips take on a tight diagonal line" }],
    ["confused", "Confusion", "당황하고 혼란스러움", "confusion", { brows: "the brow creases unevenly", gaze: "the gaze searches briefly", mouth: "the lips remain partway open" }],
    ["awe", "Quiet awe", "조용한 경이", "awe", { brows: "the brows lift gently", eyes: "open wide and steady", jaw: "the jaw drops just enough to part the lips" }],
  ]],
  ["release", "Relief & recovery", "안도·진정", [
    ["relief", "Relief", "안도함", "relief", { brows: "the brow smooths out", eyes: "softened around the lids", jaw: "the jaw loses its tension" }],
    ["recover", "Settling down", "서서히 진정", "composure", { eyes: "returning to a relaxed opening", cheeks: "the cheeks soften gradually", jaw: "the jaw unclenches and rests" }],
    ["embarrassed", "Embarrassed", "멋쩍은 얼굴", "embarrassment", { gaze: "the gaze drops and glances sideways", mouth: "a brief, tight smile forms at one corner and fades" }],
    ["apologetic", "Apologetic smile", "미안한 미소", "remorse", { brows: "the inner brows lift", gaze: "the gaze drops then seeks the other person", mouth: "the lips close into a small uneven smile" }],
    ["resolve_return", "Composure returning", "침착함을 되찾음", "composure", { eyes: "steady again", gaze: "the gaze lifts and focuses again", mouth: "the mouth settles into a quiet level line" }],
  ]],
];

const eyes = [
  ["relaxed", "Relaxed", "편안하게", "relaxed"],
  ["narrow", "Narrowed", "가늘게", "narrowed"],
  ["slit", "Nearly shut", "거의 감기", "narrowed to a slit"],
  ["shut", "Shut", "감기", "closed"],
  ["wide", "Wide open", "크게 뜨기", "open wide"],
  ["partly", "Partly open", "살짝 뜨기", "partly open"],
  ["blink", "Briefly closed", "잠깐 감기", "closed briefly and then open again"],
  ["heavy", "Heavy-lidded", "무거운 눈꺼풀", "heavy-lidded"],
  ["moist", "Moist at the rim", "눈가 촉촉함", "slightly moist around the lid"],
];
const features = [
  ["brows", "Brows", "눈썹", [
    ["knit", "Draw together", "안쪽으로 모으기", "the inner brows draw down and together"],
    ["rise", "Lift both", "양쪽 올리기", "both brows lift"],
    ["left_rise", "Lift left", "왼쪽 올리기", "the person's left brow lifts while the right stays level"],
    ["right_rise", "Lift right", "오른쪽 올리기", "the person's right brow lifts while the left stays level"],
    ["inner_rise", "Lift inner brows", "눈썹 안쪽 올리기", "the inner brow corners pull upward"],
    ["release", "Release tension", "힘 풀기", "the crease between the brows smooths out"],
  ]],
  ["leftEye", "Left eye", "왼눈", eyes],
  ["rightEye", "Right eye", "오른눈", eyes],
  ["gaze", "Gaze", "시선", [
    ["down", "Look downward", "아래로", "the gaze drops"],
    ["up", "Look upward", "위로", "the gaze lifts"],
    ["left", "Look to their left", "본인 왼쪽으로", "the gaze turns to the person's own left"],
    ["right", "Look to their right", "본인 오른쪽으로", "the gaze turns to the person's own right"],
    ["hold", "Hold gaze", "시선 고정", "the gaze holds on its current point"],
    ["away", "Look away", "시선 피하기", "the gaze breaks contact and looks away"],
    ["return", "Look back", "시선 되돌리기", "the gaze returns steadily to the earlier point"],
  ]],
  ["cheeks", "Cheeks", "볼·광대", [
    ["lift", "Lift cheeks", "볼 올리기", "the cheeks lift"],
    ["taut", "Tense cheek muscles", "볼 근육에 힘주기", "the cheek muscles tense visibly"],
    ["wrinkle", "Wrinkle nose", "코 찡그리기", "the nose wrinkles above the lifted cheeks"],
    ["soften", "Relax cheeks", "볼 힘 풀기", "the cheeks soften"],
  ]],
  ["mouth", "Mouth & lips", "입·입술", [
    ["closed", "Lips together", "입 다물기", "the lips meet gently"],
    ["press", "Press lips", "입술 꾹 다물기", "the lips press into a tight line"],
    ["part", "Lips slightly apart", "입 살짝 벌리기", "the lips part slightly"],
    ["wide", "Open mouth wide", "입 크게 벌리기", "the mouth opens wide"],
    ["smile", "Smile", "입꼬리 올리기", "both mouth corners lift into a smile"],
    ["left_smile", "Lift left corner", "왼쪽 입꼬리 올리기", "only the person's left mouth corner rises"],
    ["right_smile", "Lift right corner", "오른쪽 입꼬리 올리기", "only the person's right mouth corner rises"],
    ["drop", "Lower corners", "입꼬리 내리기", "the corners of the mouth sink"],
    ["tremble", "Lower lip trembles", "아랫입술 떨기", "the lower lip starts to tremble"],
    ["curl", "Curl upper lip", "윗입술 말아 올리기", "the upper lip curls upward"],
  ]],
  ["jaw", "Jaw", "턱", [
    ["set", "Set jaw", "턱에 힘주기", "the jaw muscles tense visibly"],
    ["clench", "Clench jaw", "턱 꽉 조이기", "the jaw clenches"],
    ["release", "Release jaw", "턱 힘 풀기", "the jaw relaxes"],
    ["steady", "Hold jaw steady", "턱을 고정", "the jaw stays still"],
  ]],
];
const intensities = [
  ["subtle", "Subtle", "은은하게", "restrained"],
  ["medium", "Moderate", "보통", "visible"],
  ["strong", "Strong", "강하게", "pronounced"],
];

export const EXPRESSION_GROUPS = groups.map(([id, label, , presets]) => ({
  id, label, presets: presets.map(([id, label]) => ({ id, label })),
}));
export const EXPRESSION_FEATURES = features.map(([id, label, , options]) => ({
  id, label, options: options.map(([id, label]) => ({ id, label })),
}));
export const EXPRESSION_INTENSITIES = intensities.map(([id, label]) => ({ id, label }));
export const EXPRESSION_KO_LABELS = Object.fromEntries([
  ...groups.flatMap(([, label, ko, presets]) => [[label, ko], ...presets.map(([, label, ko]) => [label, ko])]),
  ...features.flatMap(([, label, ko, options]) => [[label, ko], ...options.map(([, label, ko]) => [label, ko])]),
  ...intensities.map(([, label, ko]) => [label, ko]),
]);
export const MAX_EXPRESSION_PHASES = 12;
const presets = new Map(groups.flatMap(([, , , rows]) => rows.map(([id, , , emotion, cues]) => [id, { emotion, cues }])));
const strengths = new Map(intensities.map(([id, , , prose]) => [id, prose]));
const choices = new Map(features.map(([id, , , rows]) => [id, new Map(rows.map(([id, , , prose]) => [id, prose]))]));
const handle = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const cardId = /^[A-Za-z0-9_-]{1,128}$/;
const openMouth = new Set(["wide", "part"]);
const closedMouth = new Set(["closed", "press"]);

export function validateExpression(recipe, { duration = null } = {}) {
  const phases = recipe?.phases;
  if (recipe?.kind !== "expression" || recipe.version !== 1 || typeof recipe.actor !== "string"
      || !handle.test(recipe.actor) || (recipe.card_id != null && (typeof recipe.card_id !== "string" || !cardId.test(recipe.card_id)))
      || !Array.isArray(phases) || phases.length < 1 || phases.length > MAX_EXPRESSION_PHASES) {
    throw new Error("Choose a cast member and a valid expression sequence.");
  }
  const untimed = phases.length === 1 && phases[0]?.seconds == null && recipe.card_id == null;
  let tenths = 0;
  for (const phase of phases) {
    if (!presets.has(phase?.preset) || !strengths.has(phase?.intensity)
        || (phase.features != null && (typeof phase.features !== "object" || Array.isArray(phase.features)
          || Object.entries(phase.features).some(([key, value]) => !choices.get(key)?.has(value))))) {
      throw new Error("Choose valid expression options.");
    }
    if (openMouth.has(phase.features?.mouth) && phase.features?.jaw === "clench") {
      throw new Error("An open mouth cannot be combined with a clenched jaw.");
    }
    if (!untimed) {
      const seconds = phase.seconds;
      if (!Number.isFinite(seconds) || seconds < .1 || seconds > 120
          || Math.abs(seconds * 10 - Math.round(seconds * 10)) > 1e-6) {
        throw new Error("Enter a valid duration for each expression.");
      }
      tenths += Math.round(seconds * 10);
    }
  }
  if (Number.isFinite(duration) && tenths / 10 > duration + 1e-6) {
    throw new Error("The expression sequence is longer than this card.");
  }
  return { tenths, untimed };
}

function facialCues(preset, overrides = {}) {
  const cues = { ...preset };
  for (const [feature, id] of Object.entries(overrides)) cues[feature] = choices.get(feature).get(id);
  if (!overrides.jaw && ((openMouth.has(overrides.mouth) && /clenches|without opening/.test(cues.jaw ?? ""))
      || (closedMouth.has(overrides.mouth) && /drops/.test(cues.jaw ?? "")))) delete cues.jaw;
  if (overrides.jaw === "clench" && !overrides.mouth && /opens|open|part/.test(cues.mouth ?? "")) delete cues.mouth;
  const parts = [];
  if (cues.brows) parts.push(cues.brows);
  const left = cues.leftEye ?? cues.eyes;
  const right = cues.rightEye ?? cues.eyes;
  if (left && left === right) parts.push("both eyes are " + left);
  else {
    if (left) parts.push("the person's left eye is " + left);
    if (right) parts.push("the person's right eye is " + right);
  }
  for (const feature of ["gaze", "cheeks", "mouth", "jaw"]) {
    if (cues[feature]) parts.push(cues[feature]);
  }
  return parts;
}

/** An untimed expression for a still, using the same visible facial cues. */
export function stillExpressionPreset(id) {
  const preset = presets.get(id);
  if (!preset) return "";
  const parts = facialCues(preset.cues);
  return parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1) : parts[0];
}

export function buildExpression(recipe) {
  const { untimed } = validateExpression(recipe);
  let elapsed = 0;
  return recipe.phases.map((phase, index) => {
    const preset = presets.get(phase.preset);
    const end = elapsed + (untimed ? 0 : Math.round(phase.seconds * 10));
    const timing = untimed ? "" : index === 0 ? " for the first " + end / 10 + " seconds"
      : " from " + elapsed / 10 + " to " + end / 10 + " seconds";
    elapsed = end;
    const author = "@" + recipe.actor + " shows " + strengths.get(phase.intensity) + " " + preset.emotion + timing;
    const parts = facialCues(preset.cues, phase.features ?? {});
    const visible = parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1) : parts[0];
    return author + " as " + visible + ".";
  }).join(" ");
}
