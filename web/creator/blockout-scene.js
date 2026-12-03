import { MODELS } from "./setmodels.js";

export const BLOCKOUT_OUTPUT = "blockout";
export const BLOCKOUT_OBJECT_LIMIT = 253;  // 254 and 255 are ground and sky.
export const BLOCKOUT_MARK_LIMIT = 80;
const KINDS = ["block", "wall", "post", "person"];
const PASSES = ["depth", "as_staged", "blocks", "lines", "labelled"];
const SHAKES = ["off", "barely", "hand", "walking", "running"];
const DETAILS = ["block", "shape", "detailed"];
const object = value => value && typeof value === "object" && !Array.isArray(value);
const number = (value, min, max) => typeof value === "number" && Number.isFinite(value)
  ? Math.max(min, Math.min(max, value)) : undefined;
const text = (value, max) => typeof value === "string" ? value.slice(0, max) : undefined;

export function cleanMarkStyle(mark) {
  const bend = object(mark?.bend) && ["x", "y", "z"].every(axis => typeof mark.bend[axis] === "number"
    && Number.isFinite(mark.bend[axis]))
    ? Object.fromEntries(["x", "y", "z"].map(axis => [axis, number(mark.bend[axis], -40, 40)])) : undefined;
  return {
    ...(number(mark?.in, 0, 3) !== undefined ? { in: number(mark.in, 0, 3) } : {}),
    ...(number(mark?.out, 0, 3) !== undefined ? { out: number(mark.out, 0, 3) } : {}),
    ...(bend ? { bend } : {}),
    ...(mark?.corner === true ? { corner: true } : {}),
  };
}

function camera(value) {
  return Object.fromEntries(Object.entries({
    x: number(value.x, -40, 40), y: number(value.y, 0.05, 20), z: number(value.z, -40, 40),
    yaw: number(value.yaw, -1000, 1000), pitch: number(value.pitch, -1.45, 1.45),
    mm: number(value.mm, 18, 85), ...cleanMarkStyle(value),
  }).filter(([, item]) => item !== undefined));
}

function objectMarks(value) {
  if (!Array.isArray(value)) return [];
  const marks = new Map();
  for (const mark of value.slice(0, BLOCKOUT_MARK_LIMIT)) {
    if (!object(mark)) continue;
    const t = number(mark.t, 0, 1);
    const x = number(mark.x, -40, 40), y = number(mark.y, 0, 20), z = number(mark.z, -40, 40);
    if ([t, x, y, z].some(coordinate => coordinate === undefined)) continue;
    marks.set(t, {
      t, x, y, z, rx: number(mark.rx, -Math.PI, Math.PI) ?? 0,
      ry: number(mark.ry, -Math.PI, Math.PI) ?? 0, rz: number(mark.rz, -Math.PI, Math.PI) ?? 0,
      ...cleanMarkStyle(mark),
    });
  }
  return [...marks.values()].sort((a, b) => a.t - b.t);
}

/** Scene data stored with a generated card. Measurements and locator strings
 * belong to the evaluated guide, so they are kept out of this metadata. */
export function cleanBlockoutScene(raw) {
  if (!object(raw) || !Array.isArray(raw.objects) || !Array.isArray(raw.marks)) return null;
  const objects = [];
  const ids = new Set();
  for (const value of raw.objects.slice(0, BLOCKOUT_OBJECT_LIMIT)) {
    if (!object(value) || !KINDS.includes(value.kind)) continue;
    let id = value.id;
    if (!Number.isInteger(id) || id < 1 || id > BLOCKOUT_OBJECT_LIMIT || ids.has(id)) {
      id = Array.from({ length: BLOCKOUT_OBJECT_LIMIT }, (_, i) => i + 1).find(i => !ids.has(i));
    }
    ids.add(id);
    objects.push(Object.fromEntries(Object.entries({
      id, kind: value.kind, model: MODELS.has(value.model) ? value.model : undefined,
      detail: DETAILS.includes(value.detail) ? value.detail : undefined,
      x: number(value.x, -40, 40), y: number(value.y, 0, 20), z: number(value.z, -40, 40),
      w: number(value.w, 0.05, 20), h: number(value.h, 0.05, 20), d: number(value.d, 0.05, 20),
      rx: number(value.rx, -Math.PI, Math.PI), ry: number(value.ry ?? value.rot, -Math.PI, Math.PI),
      rz: number(value.rz, -Math.PI, Math.PI), plays: text(value.plays, 32), word: text(value.word, 48),
    }).filter(([, item]) => item !== undefined)));
  }
  const people = object(raw.people) ? Object.fromEntries([...ids]
    .map(id => [id, objectMarks(raw.people[id])]).filter(([, marks]) => marks.length)) : {};
  return {
    objects, marks: raw.marks.slice(0, BLOCKOUT_MARK_LIMIT).filter(object).map(camera),
    ...(Object.keys(people).length ? { people } : {}),
    ...(object(raw.shot) ? { shot: camera(raw.shot) } : {}),
    ...(object(raw.view) ? { view: camera(raw.view) } : {}),
    ...(number(raw.duration, 1, 10) !== undefined ? { duration: number(raw.duration, 1, 10) } : {}),
    ...(text(raw.aspect ?? raw.shape, 16) ? { aspect: text(raw.aspect ?? raw.shape, 16) } : {}),
    ...(PASSES.includes(raw.pass) ? { pass: raw.pass } : {}),
    ...(raw.steady === true ? { steady: true } : {}),
    ...(Number.isInteger(raw.look) && ids.has(raw.look) ? { look: raw.look } : {}),
    ...(SHAKES.includes(raw.shake) && raw.shake !== "off" ? { shake: raw.shake } : {}),
    ...(raw.depthAlpha === true ? { depthAlpha: true } : {}),
  };
}
