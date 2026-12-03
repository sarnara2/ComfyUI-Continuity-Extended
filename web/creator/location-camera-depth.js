import { api } from "../../../scripts/api.js";
import { JSON_HEADERS } from "./api.js";

export async function locationCameraDepth(source, signal, crop = null) {
  const response = await api.fetchApi("/continuity/location_sheet/camera_depth", {
    method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ source, ...(crop ? {crop} : {}) }), signal,
  });
  if (response.status === 204) return null;
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw Object.assign(new Error(detail.error || response.statusText), { status: response.status });
  }
  return response.blob();
}
