// Camera and object interpolation and shake from Continuity's Reel/Blockout (roadmaus,
// 660ed956, MIT). Legacy scenes retain their original interpolation.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const DEG = 180 / Math.PI;

/** The default shot camera: eye height, looking down the room. */
export const START_CAMERA = { x: 0, y: 1.6, z: -3.6, yaw: 0, pitch: -0.02, mm: 32 };

/** The slope of one value at mark `k`: the two legs' slopes blended by how long
 *  each takes, or none where it stops or turns back. A hold therefore holds,
 *  and an evenly paced run keeps its pace through every mark. */
function slopeAt(times, values, k) {
  const leg = (at) => (values[at + 1] - values[at]) / Math.max(1e-6, times[at + 1] - times[at]);
  const last = times.length - 1;
  if (k === 0) return leg(0);
  if (k === last) return leg(last - 1);
  const before = leg(k - 1), after = leg(k);
  if (before * after <= 0) return 0;
  const h0 = times[k] - times[k - 1], h1 = times[k + 1] - times[k];
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / before + w1 / after);
}

/** One value through its marks at `t`, within leg `i`: a cubic over real time,
 *  so a mark sits at its moment and nothing overshoots one. */
function through(times, values, i, t) {
  const span = Math.max(1e-6, times[i + 1] - times[i]);
  const u = clamp((t - times[i]) / span, 0, 1), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * values[i] + (u3 - 2 * u2 + u) * span * slopeAt(times, values, i)
    + (-2 * u3 + 3 * u2) * values[i + 1] + (u3 - u2) * span * slopeAt(times, values, i + 1);
}

/** Whether a mark's curve was shaped by hand: bent, or made a corner. */
export const shapedMark = (mark) => Boolean(mark.bend || mark.corner);
const shapedLeg = (marks, i) => shapedMark(marks[i]) || shapedMark(marks[i + 1]);

/** How far mark `k`'s curve reaches on the side of leg `i`, as an offset from
 *  the mark: a third of the curve's own slope there. */
export function reachAt(marks, k, i) {
  const mark = marks[k];
  const sign = k === i ? 1 : -1;
  const out = {};
  for (const key of ["x", "y", "z"]) {
    if (mark.corner) out[key] = (sign * ((marks[i + 1][key] ?? 0) - (marks[i][key] ?? 0))) / 3;
    else if (mark.bend) out[key] = sign * mark.bend[key];
    else {
      const span = marks[i + 1].t - marks[i].t;
      out[key] = (sign * span * slopeAt(marks.map((m) => m.t), marks.map((m) => m[key] ?? 0), k)) / 3;
    }
  }
  return out;
}

/** Where leg `i` has got to at `t`: through its marks, or along the curve they
 *  were bent into. */
function placeOn(marks, i, t) {
  const out = {};
  if (!shapedLeg(marks, i)) {
    const times = marks.map((mark) => mark.t);
    for (const key of ["x", "y", "z"]) out[key] = through(times, marks.map((mark) => mark[key] ?? 0), i, t);
    return out;
  }
  const a = marks[i], b = marks[i + 1];
  const u = clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1), v = 1 - u;
  const p = reachAt(marks, i, i), q = reachAt(marks, i + 1, i);
  for (const key of ["x", "y", "z"]) {
    const from = a[key] ?? 0, to = b[key] ?? 0;
    out[key] = v * v * v * from + 3 * v * v * u * (from + p[key]) + 3 * v * u * u * (to + q[key]) + u * u * u * to;
  }
  return out;
}

/** The fastest a stretch may be left or arrived at, as a multiple of its
 *  average. Past three the progress below could run backwards. */
export const MOST_PACE = 3;

/** How far apart two readings are: in metres, or in degrees turned. */
const apart = (a, b, unit) => (unit === "m"
  ? Math.hypot(b.x - a.x, (b.y ?? 0) - (a.y ?? 0), b.z - a.z)
  : Math.hypot((b.yaw ?? 0) - (a.yaw ?? 0), (b.pitch ?? 0) - (a.pitch ?? 0)) * DEG);
export const legSpeed = (a, b, seconds, unit) => apart(a, b, unit) / seconds;

const LEG_STEPS = 64;

/** The length of leg `i` so far, at even steps of its own parameter. */
function legLengths(marks, i, unit) {
  const times = marks.map((mark) => mark.t);
  const span = times[i + 1] - times[i];
  const turns = unit === "m" ? null : ["yaw", "pitch"].map((key) => [key, marks.map((mark) => mark[key] ?? 0)]);
  const lengths = [0];
  let last = null;
  for (let k = 0; k <= LEG_STEPS; k++) {
    const when = times[i] + (span * k) / LEG_STEPS;
    const at = turns ? Object.fromEntries(turns.map(([key, values]) => [key, through(times, values, i, when)])) : placeOn(marks, i, when);
    if (last) lengths.push(lengths[k - 1] + apart(last, at, unit));
    last = at;
  }
  return lengths;
}

/** What a leg's length is measured in: metres, unless it only turns. */
const unitOfLeg = (marks, i) => (apart(marks[i], marks[i + 1], "m") > 0.02 ? "m" : "deg");

/** How far leg `i` goes. */
export const strideOf = (marks, i, unit) => legLengths(marks, i, unit)[LEG_STEPS];

/** The speeds leg `i` is left and arrived at with, as multiples of its average:
 *  the ones its marks were given, or the ones it has by itself. */
export function legEnds(marks, i, lengths = legLengths(marks, i, unitOfLeg(marks, i))) {
  const total = lengths[LEG_STEPS];
  if (total < 1e-6) return [marks[i].out ?? 1, marks[i + 1].in ?? 1];
  // A bent leg's slope is its shape. Its speed is the one its marks would have
  // had unbent, or where the mark itself was bent, that of the legs either side.
  if (shapedLeg(marks, i)) {
    const span = marks[i + 1].t - marks[i].t;
    const average = total / Math.max(1e-6, span);
    const speed = (k) => {
      const other = k === i ? i - 1 : i + 1;
      if (other < 0 || other > marks.length - 2) return 1;
      const times = marks.map((mark) => mark.t);
      if (!shapedMark(marks[k])) {
        return Math.hypot(...["x", "y", "z"].map((key) => slopeAt(times, marks.map((mark) => mark[key] ?? 0), k))) / average;
      }
      const beside = strideOf(marks, other, "m") / Math.max(1e-6, marks[other + 1].t - marks[other].t);
      return beside < 1e-6 ? 0 : (2 * beside) / (average + beside);
    };
    return [marks[i].out ?? clamp(speed(i), 0, MOST_PACE), marks[i + 1].in ?? clamp(speed(i + 1), 0, MOST_PACE)];
  }
  // The end slope of a cubic, from its first two steps.
  const slope = (one, two) => clamp((LEG_STEPS * (4 * one - two)) / (2 * total), 0, MOST_PACE);
  return [
    marks[i].out ?? slope(lengths[1], lengths[2]),
    marks[i + 1].in ?? slope(total - lengths[LEG_STEPS - 1], total - lengths[LEG_STEPS - 2]),
  ];
}

/** The moment leg `i`'s curve is read at for `t`: `t` itself, unless the leg was
 *  given a pace. Then distance along the curve follows a cubic whose end slopes
 *  are the pace, so the shape of the path has no say in the speed. */
function pacedTime(marks, i, t) {
  if (marks[i].out === undefined && marks[i + 1].in === undefined && !shapedLeg(marks, i)) return t;
  const span = marks[i + 1].t - marks[i].t;
  if (span < 1e-6) return t;
  const lengths = legLengths(marks, i, unitOfLeg(marks, i));
  const [out, into] = legEnds(marks, i, lengths);
  const u = clamp((t - marks[i].t) / span, 0, 1), u2 = u * u, u3 = u2 * u;
  const done = clamp((u3 - 2 * u2 + u) * out + (3 * u2 - 2 * u3) + (u3 - u2) * into, 0, 1);
  const total = lengths[LEG_STEPS];
  if (total < 1e-6) return marks[i].t + span * done;
  let k = 0;
  while (k < LEG_STEPS - 1 && lengths[k + 1] < done * total) k++;
  const step = lengths[k + 1] - lengths[k];
  const along = (k + (step > 1e-9 ? clamp((done * total - lengths[k]) / step, 0, 1) : 0)) / LEG_STEPS;
  return marks[i].t + span * along;
}

/** A mark as a moment: where it is, without how it is arrived at, left or bent. */
const momentOf = ({ in: _in, out: _out, bend: _bend, corner: _corner, ...mark }) => mark;

/** The leg `t` falls in. `t` is inside the marks. */
function legAt(marks, t) {
  let i = 0;
  while (i < marks.length - 2 && marks[i + 1].t <= t) i++;
  return i;
}

/**
 * The shot camera at `t` seconds, through its marks at a steady pace: it is
 * already moving on the first frame and still moving on the last.
 */
export function cameraAt(marks, t) {
  if (!marks?.length) return { ...START_CAMERA };
  if (marks.length === 1 || t <= marks[0].t) return momentOf(marks[0]);
  const last = marks[marks.length - 1];
  if (t >= last.t) return momentOf(last);
  const i = legAt(marks, t);
  const times = marks.map((mark) => mark.t);
  const when = pacedTime(marks, i, t);
  const out = { t, ...placeOn(marks, i, when) };
  for (const key of ["yaw", "pitch", "mm"]) out[key] = through(times, marks.map((mark) => mark[key]), i, when);
  return out;
}

const shortest = (a, b) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

const poseKeys = ["x", "y", "z", "rx", "ry", "rz"];
export const piecePose = (piece) => Object.fromEntries(poseKeys.map(key => [key, piece[key] ?? 0]));

/** Follow the marks while rotating through the shorter angle on each axis. */
export function poseAt(marks, time) {
  if (!marks?.length) return null;
  if (marks.length === 1 || time <= marks[0].t) return piecePose(marks[0]);
  const last = marks[marks.length - 1];
  if (time >= last.t) return piecePose(last);
  const i = legAt(marks, time);
  const a = marks[i], b = marks[i + 1];
  const moment = pacedTime(marks, i, time);
  const u = clamp((moment - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
  const pose = placeOn(marks, i, moment);
  for (const axis of ["rx", "ry", "rz"]) {
    const angle = (a[axis] ?? 0) + shortest(a[axis] ?? 0, b[axis] ?? 0) * u;
    pose[axis] = Math.atan2(Math.sin(angle), Math.cos(angle));
  }
  return pose;
}

export function blockoutObjects(scene, progress) {
  if (!scene.people || !Object.keys(scene.people).length) return scene.objects;
  return scene.objects.map(piece => {
    const pose = poseAt(scene.people[piece.id], clamp(progress, 0, 1));
    return pose ? { ...piece, ...pose } : piece;
  });
}

/** What each shake does: degrees turned, metres carried, how often a second,
 *  and the steps of whoever is carrying it. */
const SHAKE_FEEL = {
  barely: { turn: 0.25, drift: 0.006, often: 0.45 },
  hand: { turn: 0.75, drift: 0.015, often: 0.8 },
  walking: { turn: 0.8, drift: 0.015, often: 0.9, steps: 1.8, bob: 0.03, nod: 0.35 },
  running: { turn: 1.6, drift: 0.03, often: 1.5, steps: 2.8, bob: 0.07, nod: 0.9 },
};

/** A smooth wander between -1 and 1 over time, its own for each seed and channel. */
function wander(seed, channel, time) {
  const at = (n) => {
    let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(channel + 1, 0x85ebca6b) ^ Math.imul(n, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 0x7fffffff - 1;
  };
  const one = (x) => {
    const n = Math.floor(x), f = x - n;
    return at(n) + (at(n + 1) - at(n)) * f * f * f * (f * (f * 6 - 15) + 10);
  };
  return (one(time) + 0.45 * one(time * 2.3 + 17.5)) / 1.45;
}

/** One shake at a moment: turned, and carried along the camera's right and up. */
export function shakeAt(shake, seed, time) {
  if (!shake) return [0, 0, 0, 0];
  const feel = SHAKE_FEEL[shake.kind], k = shake.amount;
  const x = time * feel.often * 2 * shake.rate;
  const step = time * (feel.steps ?? 0) * shake.rate * 2 * Math.PI;
  return [
    (wander(seed, 0, x) * feel.turn * k) / DEG,
    ((wander(seed, 1, x) * feel.turn * 0.8 + Math.sin(step + 0.8) * (feel.nod ?? 0)) * k) / DEG,
    (wander(seed, 2, x) * feel.drift + Math.sin(step / 2) * (feel.bob ?? 0) * 0.6) * k,
    (wander(seed, 3, x) * feel.drift - Math.cos(step) * (feel.bob ?? 0)) * k,
  ];
}

