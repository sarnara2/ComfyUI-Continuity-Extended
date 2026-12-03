import { el } from "./dom.js";
import { guideVideoGalleryCss } from "./guide-video-gallery-style.js";

export function installReferenceGalleryStyle() {
  if (!document.getElementById("mmc-guide-video-gallery-style")) {
    document.head.append(el("style", { id: "mmc-guide-video-gallery-style", text: guideVideoGalleryCss }));
  }
}

// Managed project media for a named user needs a header a native image or video
// cannot supply. The caller releases these object URLs when its preview closes.
export async function galleryMediaUrl(url, filename, owner, request, ownedUrls, isCurrent) {
  if (!owner || owner === "default" || !filename.startsWith("project-ref:")) return url;
  const response = await fetch(url, { headers: { "comfy-user": owner }, signal: request.signal });
  if (!response.ok) throw Error(String(response.status));
  const blob = await response.blob();
  if (request.signal.aborted || !isCurrent()) return null;
  const object = URL.createObjectURL(blob);
  ownedUrls.add(object);
  return object;
}
