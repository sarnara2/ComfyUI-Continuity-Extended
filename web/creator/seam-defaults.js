import { primeSettings, settingsPrimed, uiSetting } from "./api.js";
import * as S from "./state.js";

/** Called only at explicit blank-card creation, never while parsing a saved work. */
export function initializeSeamDefaults(piece, segment, { isCurrent = () => true, changed = () => {} } = {}) {
  if (!S.canDo(piece, "seam_options") || S.isClip(segment)) return segment;
  const before = JSON.stringify(S.seamPreferences(segment));
  const apply = () => {
    if (!settingsPrimed() || !isCurrent() || !piece.segments.includes(segment) || segment.seam_preferences
        || JSON.stringify(S.seamPreferences(segment)) !== before) return false;
    const profile = uiSetting("seam_defaults", {});
    S.applySeamDefaults(segment, { ...profile,
      video_handoff: S.defaultSeamHandoff(profile, uiSetting("seam_handoff", "latent")), clown_source: "" });
    S.applyLevelLockDefault(piece, segment, profile);
    return true;
  };
  if (settingsPrimed()) apply();
  else primeSettings(() => { if (apply()) changed(); });
  return segment;
}
