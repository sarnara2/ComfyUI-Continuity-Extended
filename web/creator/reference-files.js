/** Only actual attachment rows and sheet panels are candidates for deletion.
 * An asset's restoration or frame-source metadata can name a different original. */
export function attachedFilenames(assets) {
  return [...new Set(assets.flatMap(asset => [
    ...(asset?.filename ? [asset.filename] : []),
    ...attachedFilenames(asset?.panels ?? []),
  ]))];
}

/** File locators still attached to the live editor, including sheet panels and
 * card-local copies. Never interpret a prompt or a model name as a file. */
export function referenceMediaPaths(...sources) {
  const paths = new Set(), visited = new Set();
  function visit(value) {
    if (!value || typeof value !== "object" || visited.has(value)) return;
    visited.add(value);
    for (const [key, item] of Object.entries(value)) {
      if (["filename", "path", "reference"].includes(key) && typeof item === "string" && item) paths.add(item);
      else if (typeof item === "object") visit(item);
    }
  }
  for (const source of sources) visit(source);
  return [...paths];
}
