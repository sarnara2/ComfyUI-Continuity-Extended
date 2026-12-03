import { api } from "../../../scripts/api.js";
import { download, previewFileStatus, viewUrl } from "./api.js";

const BASE = "/continuity/adopted-preview-cache";
const PREFIX = "preview-cache:";
const keyOf = filename => filename?.startsWith(PREFIX) ? filename.slice(PREFIX.length) : "";

async function cacheRequest(endpoint = "", body, signal) {
  const options = body === undefined ? { signal, cache: "no-store", headers: { "X-Continuity-Request": "1" } }
    : { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const response = await api.fetchApi(BASE + endpoint, options);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || "Could not access exact preview files."),
    { status: response.status, code: result.code, detail: result.detail });
  return result;
}

export const loadExactPreviewCache = () => cacheRequest();
export const clearExactPreviewCache = revision => cacheRequest("/clear", { revision });

function cacheMediaPath(key, stream) {
  const params = new URLSearchParams({ key });
  if (stream?.owner && stream.access) { params.set("owner", stream.owner); params.set("access", stream.access); }
  return `${BASE}/view?${params}`;
}

export function exactPreviewUrl(filename, stream = null) {
  const key = keyOf(filename);
  return key ? api.apiURL(cacheMediaPath(key, stream)) : viewUrl(filename);
}

export async function exactPreviewFileStatus(filename, { signal, stream } = {}) {
  const key = keyOf(filename);
  if (!key) return previewFileStatus(filename, { signal });
  const response = await api.fetchApi(cacheMediaPath(key, stream), { method: "HEAD", cache: "no-store", signal });
  return { missing: response.status === 404 || response.status === 410, status: response.status };
}

export async function exportExactPreview(filename, family, signal, projectId, isCurrent) {
  const key = keyOf(filename);
  const result = key ? await cacheRequest("/export", { key, family, ...(projectId ? { project_id: projectId } : {}) }, signal) : { filename };
  return download([result.filename], { signal, isCurrent });
}
