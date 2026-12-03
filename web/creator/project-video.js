import { api } from "../../../scripts/api.js";

const WIDGETS = { MiniMaxH3Creator: "creator_data", MiniMaxH3Timeline: "timeline_data" };
const requests = new WeakMap();

const route = id => `/continuity/projects/${encodeURIComponent(id)}/last-video`;

export function submittedProjectId(output, id) {
  const node = output?.[String(id)];
  const widget = WIDGETS[node?.class_type];
  if (!widget || typeof node.inputs?.[widget] !== "string") return null;
  try {
    const projectId = JSON.parse(node.inputs[widget]).project_id;
    return typeof projectId === "string" && projectId ? projectId : null;
  } catch { return null; }
}

export const projectStageKey = (workflowKey, projectId) =>
  workflowKey && projectId ? `${workflowKey}:${projectId}` : workflowKey;

// Both tools use the regular project storage ticket and their own viewers.
export function submittedPrivateVideoAction(output, id) {
  const node = output?.[String(id)];
  const raw = node?.inputs?.[WIDGETS[node?.class_type]];
  if (typeof raw !== "string" || !/"(?:seed_hunter_action|joint_upscale_action)"/.test(raw)) return false;
  try {
    const piece = JSON.parse(raw);
    return Boolean(piece?.seed_hunter_action || piece?.joint_upscale_action);
  }
  catch { return false; }
}

export function bindProjectVideoTickets(output, targets) {
  const ids = targets.length ? new Set(targets) : Object.keys(output ?? {});
  const projects = [...ids].map(id => [id, submittedProjectId(output, id)]).filter(([, projectId]) => projectId);
  if (!projects.length) return null;
  return Promise.all(projects.map(async ([id, projectId]) => {
    try {
      const response = await api.fetchApi(`${route(projectId)}/ticket`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node: id }), signal: AbortSignal.timeout?.(3000),
      });
      if (!response.ok) return null;
      const { ticket } = await response.json();
      if (typeof ticket !== "string" || !ticket) return null;
      return [id, { ...output[id], _meta: { ...output[id]._meta, continuity_last_video_ticket: ticket } }];
    } catch { return null; }
  })).then(entries => {
    const bound = entries.filter(Boolean);
    return bound.length ? { ...output, ...Object.fromEntries(bound) } : output;
  });
}

/** Open one project's stage; its completion lookup may never cross navigation. */
export function showProjectVideo(stage, id, visible, previousResult = null) {
  if (!stage) return;
  const previous = requests.get(stage);
  previous?.abort();
  requests.delete(stage);
  stage.useProjectVideo(id ?? null, visible);
  const refreshing = previousResult && stage.state === "done" && stage.result === previousResult;
  if (!visible || !id || stage.promptId || (stage.state !== "idle" && !refreshing)) return;
  const request = new AbortController();
  requests.set(stage, request);
  void (async () => {
    try {
      const response = await api.fetchApi(route(id), { signal: request.signal });
      if (!response.ok) return;
      const { video } = await response.json();
      if (request.signal.aborted || !video?.filename || !/^[0-9a-f]{64}$/.test(video.version ?? "")) return;
      const { owner, access, version, ...saved } = video;
      const url = owner && access
        ? api.apiURL(`${route(id)}/content?${new URLSearchParams({ owner, access, version })}`)
        : (await import("./api.js")).outputUrl(saved);
      if (!request.signal.aborted) stage.restoreProjectVideo(id, saved, url, previousResult);
    } catch { /* old server, unavailable media or a superseded project */ }
    finally { if (requests.get(stage) === request) requests.delete(stage); }
  })();
}
