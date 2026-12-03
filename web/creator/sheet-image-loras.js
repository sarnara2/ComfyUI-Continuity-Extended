import { openLoras } from "./loras.js";
import { imageSheetText as t } from "./sheet-image-style.js";

const FAST_LORA = "minimax_h3_pdmd_2nfe_comfyui.safetensors";

function copyRows(rows) {
  return rows.map(row => ({
    ...row,
    strength: Number(row.strength ?? 1),
    ...(Array.isArray(row.triggers) ? { triggers: [...row.triggers] } : {}),
  }));
}

function fileError(name) {
  const filename = typeof name === "string" ? name.split(/[\\/]/).at(-1).toLowerCase() : "";
  return filename === FAST_LORA ? t("Use Fast mode to apply the pDMD LoRA.") : "";
}

/** Edit a separate sheet stack with separate applied LoRA and library tabs. */
export async function openSheetLoras({ rows, onChange, signal, anchor }) {
  const state = { loras: copyRows(rows) };
  try {
    await openLoras({
      state, checkpointModes: false, scope: "prestage", family: "h3image", signal,
      unified: true, familyPins: false, viewContext: "loras:sheet",
      selection: { max: 32, fileError, limitError: t("A sheet can use up to 32 LoRAs.") },
      onChange: () => { if (!signal?.aborted) onChange(copyRows(state.loras)); },
    });
  } finally {
    if (!signal?.aborted && anchor?.isConnected) anchor.focus({ preventScroll: true });
  }
}
