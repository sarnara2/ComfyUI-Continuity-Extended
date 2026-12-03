// Mirrors creator/prompt_text.py. Only the outside end of a field is completed;
// quoted words, dialogue/sound chips and authored punctuation stay literal.
import { unwrapTechniques } from "./technique-syntax.js";
export function terminalPeriod(text) {
  const value = String(text ?? ""), core = value.replace(/[\s\u001c-\u001f\u0085]+$/u, "");
  const plain = unwrapTechniques(core).replace(/[\s\u001c-\u001f\u0085]+$/u, "");
  const trimmed = plain.replace(/^[\s\u001c-\u001f\u0085]+/u, "");
  if (!trimmed || trimmed.toUpperCase() === "N/A" || /[.。．｡]$/.test(plain)) return value;
  const stop = /(?:^|[\r\n])[ \t]*(?:`{3,}|~{3,})[ \t]*$/.test(plain) ? "\n." : ".";
  return core + stop + value.slice(core.length);
}
