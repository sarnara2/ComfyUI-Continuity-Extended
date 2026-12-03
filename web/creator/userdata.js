// Node-owned user files. ComfyUI's other userdata stays on its own API.
import { api } from "../../../scripts/api.js";
import { t } from "./i18n.js";

export function storageProblem(answer, status) {
  const messages = {
    storage_conflict: "The destination contains different saved files. Choose an empty folder or another location.",
    storage_unwritable: "The saved data folder could not be written. Check permissions and free space.",
    storage_invalid_path: "Choose a valid saved data folder that does not overlap the current folder.",
    storage_local_only: "Open ComfyUI on localhost to choose or open folders on this computer.",
    storage_verification: "The copied data could not be verified. The previous storage location is still in use.",
    storage_failed: "The saved data operation failed. Check the folder and try again.",
  };
  return answer?.code && messages[answer.code] ? t(messages[answer.code])
    : t("saved data folder request failed ({status})", { status });
}

async function request(file, options) {
  const response = await api.fetchApi(`/continuity/storage/userdata/${encodeURIComponent(file)}`, options);
  // A missing route before the backend update is different from an empty file.
  // Throw so existing callers can use their browser mirror while offline.
  if (response.status >= 400) {
    const json = response.headers?.get?.("Content-Type")?.includes("application/json");
    const answer = json ? await response.clone().json().catch(() => ({})) : {};
    if (response.status === 404 && answer.code === "storage_missing") return response;
    throw new Error(response.status === 404 && !json
      ? t("Restart ComfyUI to enable the saved data folder.") : storageProblem(answer, response.status));
  }
  return response;
}

export const userData = {
  getUserData: (file) => request(file),
  storeUserData: (file, value) => request(file, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
  }),
  deleteUserData: (file) => request(file, {
    method: "DELETE", headers: { "Content-Type": "application/json" },
  }),
};
