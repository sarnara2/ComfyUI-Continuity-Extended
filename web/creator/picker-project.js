import { kindOf } from "./api.js";
import { t } from "./i18n.js";
import { projectRequest } from "./project-editor.js";

export function projectPickerPath(path, id) {
  const prefix = `project-ref:${id}/`;
  return Boolean(id && typeof path === "string" && path.startsWith(prefix)
    && /^[0-9a-f]{64}\/[^/\\]+$/.test(path.slice(prefix.length)));
}

function savedReferenceRows(snapshot, id) {
  const rows = new Map();
  function walk(value, key) {
    if (typeof value === "string") {
      if (projectPickerPath(value, id) && !rows.has(value)) {
        const name = value.split("/").at(-1);
        const kind = kindOf({}, name);
        if (kind) rows.set(value, { path: value, name, kind, subfolder: "", size: 0, mtime: 0 });
      } else if ((key === "prestage" || key === "blob") && value.trimStart().startsWith("{")) {
        let parsed;
        try { parsed = JSON.parse(value); } catch { return; }
        walk(parsed);
      }
    } else if (Array.isArray(value)) {
      for (const item of value) walk(item);
    } else if (value && typeof value === "object") {
      for (const [field, item] of Object.entries(value)) walk(item, field);
    }
  }
  walk(snapshot);
  return [...rows.values()];
}

export async function listProjectPickerAssets(owner, project) {
  try {
    const listing = await projectRequest(`/${encodeURIComponent(project.id)}/reference-assets`);
    const assets = Array.isArray(listing.assets) ? listing.assets.filter(row => projectPickerPath(row?.path, project.id)) : [];
    return { assets, truncated: listing.truncated === true, canDelete: listing.can_delete === true };
  } catch (error) {
    // The picker can be refreshed while the server is still on the previous
    // build. In that case browse the references already saved in this project.
    if (![404, 405].includes(error.status) || error.code) throw error;
    return { assets: savedReferenceRows(owner.capture?.() ?? project.snapshot, project.id), truncated: false, canDelete: false };
  }
}

export async function deleteProjectPickerAssets(id, paths) {
  if (!id || (paths !== null && (!Array.isArray(paths) || !paths.length || paths.some(path => !projectPickerPath(path, id))))) {
    throw new Error(t("Could not delete project references."));
  }
  const body = paths === null ? {} : { paths };
  const result = await projectRequest(`/${encodeURIComponent(id)}/references/delete`, "POST", body);
  if (!Array.isArray(result.removed) || result.removed.some(path => !projectPickerPath(path, id))) {
    throw new Error(t("Could not delete project references."));
  }
  return result.removed;
}
