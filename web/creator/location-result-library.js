// Older running servers expose the same files through the output picker's listing.
// Only request that broader listing when the location-specific route is unavailable.
const runFolder = /^(minimax_h3\/sheets_image_location|continuity\/location_sheets)\/([0-9a-f]{32})$/;
const outputName = /^([a-z]+(?:-[a-z0-9]+)?)_\d{5,}_\.(png|mp4)$/;

export async function pickerLocationLibrary(request, endpoint, signal, presets) {
  const listing = await request("/continuity/assets?root=output", undefined, signal);
  const byRun = new Map();
  function runFor(folder) {
    const id = runFolder.exec(folder)?.[2];
    if (!id) return null;
    if (!byRun.has(id)) byRun.set(id, { id, time: 0, files: new Map() });
    return byRun.get(id);
  }
  for (const row of listing.assets ?? []) {
    const run = runFor(row.subfolder);
    const match = outputName.exec(row.name);
    if (!run || !match) continue;
    const [, view, extension] = match;
    if ((view === "video") !== (extension === "mp4")) continue;
    if (view !== "video" && !presets.has(view) && !/^custom-[1-9]\d?$/.test(view)) continue;
    const managed = row.output_scope === "managed" || row.path?.endsWith(" [continuity-output]");
    if ((row.subfolder.startsWith("minimax_h3/")) !== Boolean(managed)) continue;
    run.time = Math.max(run.time, Number(row.mtime) || 0);
    if (!run.files.has(row.name) || managed) run.files.set(row.name, { run: run.id, view,
      kind: extension === "mp4" ? "video" : "image", filename: row.name,
      subfolder: row.subfolder, type: "output", continuity_output: Boolean(managed) });
  }
  // The picker's media list is capped, but it returns every folder. Recover the
  // remaining outputs via the existing per-run endpoint in bounded batches.
  if (listing.truncated) for (const folder of listing.folders ?? []) runFor(folder);
  const runs = [...byRun.values()].sort((a, b) => b.time - a.time || b.id.localeCompare(a.id));
  const pageSize = 12;
  return async cursor => {
    const offset = Number(cursor) || 0;
    const page = runs.slice(offset, offset + pageSize);
    const groups = await Promise.all(page.map(async run => {
      if (listing.truncated) {
        const result = await request(endpoint + "/results", { name: run.id }, signal);
        for (const file of result.files ?? []) {
          if (!run.files.has(file.filename) || file.continuity_output)
            run.files.set(file.filename, { ...file, run: run.id });
        }
      }
      return [...run.files.values()].sort((a, b) => (a.kind === "video") - (b.kind === "video") ||
        a.filename.localeCompare(b.filename, undefined, { numeric: true }))
        .map(file => ({ ...file, run_mtime: run.time }));
    }));
    return { files: groups.flat(), next_cursor: offset + page.length < runs.length ? String(offset + page.length) : null };
  };
}
