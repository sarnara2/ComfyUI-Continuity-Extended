// The library owns one isolated stylesheet; current node styling is retained.
import { css } from "./styles/techniques.js";

export function installTechniqueStyles() {
  if (document.getElementById("mmc-technique-library-styles")) return;
  const tag = document.createElement("style");
  tag.id = "mmc-technique-library-styles";
  tag.textContent = css;
  document.head.appendChild(tag);
}
