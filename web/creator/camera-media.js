// These are Melies motion examples, not the Loop Forge recipe's H3 renders.
// Share the beta library's local files; do not infer a match from display names.
const ROOT = new URL("./techniques/", import.meta.url);
const LINKS = [
  ["crash-zoom-in", "camera-movement/crash-zoom-in"],
  ["crash-zoom-out", "camera-movement/crash-zoom-out"],
  ["super-dolly-in", "camera-movement/super-dolly-in"],
  ["dolly-zoom", "camera-movement/dolly-zoom"],
  ["yoyo-zoom", "camera-movement/yoyo-zoom"],
  ["eyes-in", "camera-movement/eyes-in"],
  ["whip-pan", "camera-movement/whip-pan"],
  ["slow-pan-reveal", "camera-movement/pan-right", true],
  ["tilt-up-reveal", "camera-movement/tilt-up", true],
  ["orbit-360", "camera-movement/orbit-360"],
  ["hero-spin", "camera-movement/orbit-360", true],
  ["dutch-angle", "camera-angles/dutch-angle"],
  ["low-angle-hero", "camera-angles/low-angle", true],
  ["fisheye", "lenses/fisheye"],
  ["crane-rise", "camera-movement/crane-up", true],
  ["aerial-pullback", "camera-movement/aerial-pullback"],
  ["crane-down", "camera-movement/crane-down"],
  ["jib-up", "camera-movement/jib-up"],
  ["fpv-drone", "camera-movement/fpv-drone"],
  ["handheld", "camera-movement/handheld"],
  ["snorricam", "camera-movement/snorricam"],
  ["rack-focus", "effects/rack-focus"],
  ["pov", "camera-angles/pov"],
  ["split-screen", "editing/split-screen"],
  ["cutaway-montage", "editing/montage", true],
  ["time-lapse", "time-and-motion/time-lapse"],
  ["bullet-time", "time-and-motion/bullet-time"],
];
let loading = null;

function mediaUrl(path, video = false) {
  const extension = video ? "(?:mp4|webm)" : "(?:webp|png|jpe?g|avif|gif)";
  if (typeof path !== "string" || !new RegExp(`^media/[A-Za-z0-9][A-Za-z0-9._-]{0,180}\\.${extension}$`, "i").test(path)) return null;
  const url = new URL(path, ROOT);
  return url.origin === ROOT.origin && url.pathname.startsWith(ROOT.pathname + "media/") ? url.href : null;
}

export function loadCameraMedia() {
  if (loading) return loading;
  loading = fetch(new URL("catalog.json", ROOT), { credentials: "same-origin" }).then(async response => {
    if (!response.ok) throw new Error("camera_media_catalog_unavailable");
    const catalog = await response.json();
    if (!Array.isArray(catalog?.items)) throw new Error("camera_media_catalog_invalid");
    const items = new Map(catalog.items.filter(item => item && typeof item.id === "string").map(item => [item.id, item]));
    const result = new Map();
    for (const [recipeId, catalogId, similar = false] of LINKS) {
      const item = items.get(catalogId), thumbnail = mediaUrl(item?.thumbnail);
      if (!thumbnail) continue;
      result.set(recipeId, Object.freeze({ thumbnail, video: mediaUrl(item.video, true), similar, catalogId }));
    }
    return result;
  }).catch(error => { loading = null; throw error; });
  return loading;
}
