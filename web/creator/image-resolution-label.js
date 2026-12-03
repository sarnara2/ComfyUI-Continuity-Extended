// Sheet presets and model canvas budgets count one MP as 1024 × 1024 pixels.
export function megapixelLabel(width, height) {
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) return "";
  return Number((width * height / (1024 * 1024)).toFixed(2)) + " MP";
}

export function imageResolutionLabel(width, height) {
  const mp = megapixelLabel(width, height);
  return mp ? `${width} × ${height} · ${mp}` : "";
}
