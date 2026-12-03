// Pure legacy prompt-section reader shared by editors and generation projections.
import { parseTechniques } from "./technique-syntax.js";
const FIELDS = new Set(["subject_definitions", "summary", "retention_analysis",
  "detailed_description", "integrated_multimodal_description", "overall_soundscape", "non_diegetic_music"]);

export function splitExplicitPrompt(text) {
  const original = String(text ?? ""), atoms = parseTechniques(original);
  let prefix = "\uE000MMC_TECHNIQUE_";
  while (original.includes(prefix)) prefix += "_";
  let source = "", previous = 0;
  const literals = [];
  for (const atom of atoms) {
    const token = `${prefix}${literals.length}\uE001`;
    source += original.slice(previous, atom.start) + token;
    literals.push([token, atom.raw]); previous = atom.end;
  }
  source += original.slice(previous);
  const restore = value => literals.reduce((result, [token, raw]) => result.split(token).join(raw), value);
  const sections = {}, plain = [];
  let name = "", lines = [], fence = "", quote = "";
  const flush = () => {
    const value = restore(lines.join("\n").trim());
    if (name) sections[name] = [sections[name], value].filter(Boolean).join("\n\n");
    else if (value) plain.push(value);
    lines = [];
  };
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trimStart();
    const mark = trimmed.match(/^(`{3,}|~{3,})/);
    if (mark && !quote) {
      if (!fence) fence = mark[1][0];
      else if (fence === mark[1][0]) fence = "";
      lines.push(line);
      continue;
    }
    let quotedLine = line;
    let matched = false;
    if (!fence && !quote) {
      const heading = line.match(/^[ \t]*([a-z_]+)[ \t]*:[ \t]*(.*)$/);
      if (heading && FIELDS.has(heading[1])) {
        flush(); name = heading[1]; lines.push(heading[2]);
        quotedLine = heading[2]; matched = true;
      }
    }
    if (!matched) lines.push(line);
    if (!fence) {
      if (quote) {
        const end = quote.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`(?<!\\\\)${end}`).test(quotedLine)) quote = "";
      } else {
        const opening = quotedLine.match(/^\s*("""|'''|[“‘])/);
        if (opening) {
          const end = ({ "“": "”", "‘": "’" })[opening[1]] ?? opening[1];
          if (!quotedLine.slice(opening[0].length).includes(end)) quote = end;
        } else if ((quotedLine.match(/(?<!\\)"/g)?.length ?? 0) % 2) quote = '"';
      }
    }
  }
  flush();
  const body = [...plain, sections.detailed_description, sections.integrated_multimodal_description];
  for (const key of ["subject_definitions", "overall_soundscape", "non_diegetic_music"]) {
    if (sections[key]) body.push(`${key}:\n${sections[key]}`);
  }
  const explicit = Object.keys(sections).length > 0;
  return { body: explicit ? body.filter(Boolean).join("\n\n") : original, sections, explicit };
}

