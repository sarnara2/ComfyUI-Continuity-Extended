// Read field labels as structure. The text sent to the editor always comes
// from a slice of the original document, including its interior line endings.

const definitions = [
  ["prompt", "global", ["global prompt", "timeline global prompt", "global visual prompt", "전체 글로벌 프롬프트",
    "글로벌 프롬프트", "전역 프롬프트", "공통 프롬프트", "전체 프롬프트", "작품 프롬프트",
    "全体グローバルプロンプト", "グローバルプロンプト", "共通プロンプト", "整体全局提示词", "全局提示词", "全域提示詞"]],
  ["prompt", "card", ["detailed description", "integrated multimodal description", "card prompt", "segment prompt",
    "shot prompt", "상세 설명", "상세 묘사", "장면 상세 설명", "장면 묘사", "카드 프롬프트", "세그먼트 프롬프트",
    "詳細描写", "詳細説明", "カードプロンプト", "セグメントプロンプト", "详细描述", "詳細描述", "片段提示词", "卡片提示词"]],
  ["prompt", "auto", ["prompt", "프롬프트", "visual prompt", "영상 프롬프트", "プロンプト", "提示词", "提示詞"]],
  ["summary", "card", ["summary", "shot summary", "segment summary", "card summary", "scene summary",
    "요약", "장면 요약", "카드 요약", "세그먼트 요약", "要約", "場面の要約", "シーン概要", "摘要", "场景概要", "場景摘要"]],
  ["retention_analysis", "card", ["retention analysis", "retention", "reference retention",
    "유지 분석", "보존 분석", "참조 유지 분석", "참조 사용 규칙", "참조 보존",
    "保持分析", "参照保持", "参照の使用ルール", "保留分析", "参考保留", "參考保留"]],
  ["soundscape", "global", ["overall soundscape", "global soundscape", "soundscape", "ambience",
    "전체 환경음", "전체 사운드스케이프", "전역 사운드스케이프", "사운드스케이프", "환경음", "전체 소리",
    "全体の環境音", "環境音", "サウンドスケープ", "整体声景", "全局音景", "环境音", "環境音景"]],
  ["music", "global", ["non diegetic music", "global music", "music", "score", "background music",
    "전체 음악", "전역 음악", "음악", "배경음악", "배경 음악", "비현실음악", "비다이에제틱 음악", "스코어",
    "非劇中音楽", "劇伴", "背景音楽", "全局配乐", "非叙事音乐", "非敘事音樂", "背景音乐", "背景音樂"]],
];

const fields = new Map(definitions.flatMap(([field, scope, labels]) =>
  labels.map(label => [label, { field, scope }])));
const globalLabels = new Set(["global", "globals", "timeline globals", "global prompts", "timeline global prompts",
  "전체 글로벌", "전역", "전역 설정", "전체 글로벌 입력칸", "공통 입력칸", "작품 공통",
  "全体グローバル", "グローバル", "全局", "全域"]);
const cardGlobalLabels = new Set(["individual global", "individual globals", "per card global", "per card globals",
  "individual global prompts", "card globals", "individual overrides", "per card overrides",
  "개별 글로벌", "카드 개별 글로벌", "개별 글로벌 입력칸", "개별 강제 입력", "개별 입력",
  "個別グローバル", "個別設定", "独立全局", "獨立全域", "单卡全局", "單卡全域"]);
const fieldSuffix = /(?:\s*(?:입력\s*칸|입력\s*필드|입력\s*란|필드|入力欄|入力フィールド|输入框|輸入框|输入栏|輸入欄|字段)|\s+(?:input(?: field| box)?|field|text box))$/;
const editorialTitles = /^(?:(?:한글|한국어)\s*(?:장면\s*)?요약|한글\s*안내|카메라|camera notes|샷별\s*연출\s*배분|연결\s*상태와\s*구도|연결\s*설정|장면별\s*참조|카드\s*구성|편집\s*순서|시작\s*프레임|끝\s*프레임|작품\s*레퍼런스|출연진|(?:카드\s*간\s*)?연결\s*추천|추천\s*길이|(?:소스|제작|편집)\s*메모|참고\s*사항|(?:production |editor |reference )?notes|appendix|reference inventory|cast list|shot planning|制作ノート|演出メモ|参考資料|剪辑备注|剪輯備註|制作说明|製作說明|参考资料)(?:$|\s*[·:：—–-])/i;
const connectionTitle = /^(?:card|카드)\s*#?\d+\s*(?:→|->).*?(?:연결|추천|seam|continuity|notes)/i;
const shotTitle = /^(?:(?:shot|subshot|샷|쇼트|컷|ショット|カット|镜头|鏡頭)\s*#?\s*\d+|第\s*\d+\s*(?:镜头|鏡頭|ショット|カット))(?:$|[\s.:：—–-])/i;
const divider = /^(?:[-=*_][ \t]*){3,}$/;
const cardName = "(?:story\\s+card|storyboard\\s+card|card|segment|이야기\\s*카드|세그먼트|카드|カード|セグメント|卡片|片段)";
const numbered = "(?:第|#)?\\s*\\d+\\s*(?:번|番|号|號)?";
const address = `(?:${cardName}\\s*${numbered}|${numbered}\\s*${cardName})`;
const addressSeparator = "(?:\\s+[·|—–:：-]\\s*|\\s*[_.·|—–:：-]\\s*|\\s+)";
const addressBefore = new RegExp(`^(${address})${addressSeparator}(.+)$`, "i");
const addressAfter = new RegExp(`^(.+?)${addressSeparator}(${address})$`, "i");
const cardEnd = "(?:\\s*$|\\s*[-—–:：.、)\\]]\\s*.*$|\\s*\\((?:추천|recommended|duration)(?:\\s|:|：).*\\)\\s*$)";
const cardNumberFirst = new RegExp(`^(?:第|#)?\\s*(\\d+)\\s*(?:번|番|号|號)?\\s*${cardName}${cardEnd}`, "i");
const cardNameFirst = new RegExp(`^${cardName}\\s*(?:第|#)?\\s*(\\d+)(?:번|番|号|號)?${cardEnd}`, "i");
const sceneName = "(?:scene|장면|场景|場景|シーン)";
const structuredScene = new RegExp(`^(?:${sceneName}\\s*(?:第|#)?\\s*(\\d+)(?:번|番|号|號)?|(?:第|#)?\\s*(\\d+)\\s*(?:번|番|号|號)?\\s*${sceneName})${cardEnd}`, "i");

function cleanLabel(value) {
  let text = value.normalize("NFKC").trim();
  const marks = /^(\*\*|__|\x60) *(.*?) *\1$/;
  while (marks.test(text)) text = text.match(marks)[2].trim();
  if (/^\[.*\]$/.test(text)) text = text.slice(1, -1).trim();
  return text.replace(/[:：]\s*$/, "").trim();
}

function fieldLabel(label) {
  return label.toLowerCase().replace(/[_‐‑–—-]+/g, " ").replace(/\s+/g, " ").trim();
}

function cardFromHeading(label) {
  const found = cardNameFirst.exec(label) ?? cardNumberFirst.exec(label);
  return found ? Number(found[1]) : undefined;
}

function sceneFromHeading(label) {
  const match = structuredScene.exec(label);
  return match ? { kind: "scene", card: Number(match[1] ?? match[2]) } : null;
}

function sourceHint(filename) {
  const name = String(filename).split(/[\\/]/).at(-1)
    .replace(/\.(?:txt|text|md|markdown)$/i, "").normalize("NFKC").trim();
  if (/^0+(?:$|[\s_.—–-]+(?:글로벌|전역|공통|global|globals)(?:$|[\s_.—–-]))/i.test(name)
      || /^global(?:[_ -]+prompts?)?$/i.test(name) || globalLabels.has(fieldLabel(name))) return null;
  const heading = cardFromHeading(name);
  const numeric = /^0*(\d+)(?:$|\s*[._)—–-]\s*\S.*$)/.exec(name);
  const card = heading ?? (numeric ? Number(numeric[1]) : undefined);
  return Number.isSafeInteger(card) && card > 0 ? card : undefined;
}

function classifyField(label, card) {
  const normalized = fieldLabel(label);
  if (cardGlobalLabels.has(normalized)) return { kind: "card_global", card };
  if (globalLabels.has(normalized)) return card === undefined ? { kind: "global" } : { kind: "card_global", card };
  const name = normalized.replace(fieldSuffix, "").trim();
  const individual = /^(?:(?:개별(?: 카드)?|individual|per card)\s+|(?:個別|个别|独立|獨立|单卡|單卡)\s*)/.exec(name);
  if (individual) {
    const field = fields.get(name.slice(individual[0].length));
    if (field?.scope === "card") return { kind: "invalid_field_scope", field: field.field, card };
    if (field) return { kind: "field", field: field.field, scope: "card_global", card };
  }
  const field = fields.get(name);
  if (field) return { kind: "field", field: field.field, card,
    scope: card !== undefined ? field.scope === "global" ? "card_global" : "card" : field.scope };
  return name !== normalized ? { kind: "unknown_field" } : null;
}

function classifyLabel(label) {
  if (connectionTitle.test(label)) return { kind: "metadata" };
  if (shotTitle.test(label)) return null;
  const before = addressBefore.exec(label);
  const after = addressAfter.exec(label);
  const addressed = before ? classifyField(before[2], cardFromHeading(before[1]))
    : after ? classifyField(after[1], cardFromHeading(after[2])) : null;
  if (addressed) return addressed;
  const card = cardFromHeading(label);
  if (card !== undefined) return { kind: "card", card };
  if (editorialTitles.test(label)) return { kind: "metadata" };
  return classifyField(label);
}

function readHeading(raw) {
  if (/^(?: {4}|\t|\s*>)/.test(raw)) return null;
  const prefix = /^\s*(?:(#{1,6})[ \t]+|(?:[-+*]|\d+[.)])[ \t]+)?/.exec(raw);
  const rest = raw.slice(prefix[0].length);
  const depth = prefix[1]?.length ?? null;
  const base = prefix[0].length;
  const hadListMarker = !depth && prefix[0].trim().length > 0;
  const decorated = /^(?:([*]{2}|__|\x60)(.+?)\1|\[([^\]]+)\]|［([^］]+)］|【([^】]+)】|「([^」]+)」)/.exec(rest);
  if (decorated) {
    const label = cleanLabel(decorated.slice(2).find(value => value !== undefined));
    const item = classifyLabel(label) ?? sceneFromHeading(label);
    if (item) {
      const suffix = rest.slice(decorated[0].length);
      if (item.kind === "card") {
        const extra = /^\s*(?:[-·|—–:：]\s*)?\[([^\]]+)\][ \t]*(?:[:：][ \t]*)?/.exec(suffix);
        const field = extra && classifyField(cleanLabel(extra[1]), item.card);
        if (field) return { ...field, depth, offset: base + decorated[0].length + extra[0].length, decorated: true };
      }
      if (depth && /^\s+#+\s*$/.test(suffix)) return { ...item, depth, offset: raw.length, decorated: true };
      const tail = /^[ \t]*(?:[:：][ \t]*)?/.exec(suffix)[0];
      return { ...item, depth, offset: base + decorated[0].length + tail.length, decorated: true };
    }
  }
  const standalone = cleanLabel(depth ? rest.replace(/[ \t]+#+[ \t]*$/, "") : rest);
  const candidate = classifyLabel(standalone) ?? (depth ? sceneFromHeading(standalone) : null);
  // Ordinary prose can end in the word “field”. An unknown field needs an
  // explicit label, colon or Markdown heading before it becomes a boundary.
  const full = !depth && candidate?.kind === "unknown_field" ? null : candidate;
  if (full && (!hadListMarker || /^\s*\d/.test(prefix[0])) && full.kind !== "card") {
    return { ...full, depth, offset: raw.length, plain: !depth };
  }
  let fallback = null;
  for (const colon of rest.slice(0, 100).matchAll(/[:：][ \t]*/g)) {
    const item = classifyLabel(cleanLabel(rest.slice(0, colon.index)));
    if (!item) continue;
    const candidate = { ...item, depth, offset: base + colon.index + colon[0].length, plain: !depth };
    if (item.kind !== "card") return candidate;
    fallback ??= candidate;
  }
  if (full && !hadListMarker) return { ...full, depth, offset: raw.length, plain: !depth };
  if (fallback) return fallback;
  if (depth && !shotTitle.test(standalone)) return { kind: "unknown_heading", depth, offset: raw.length };
  return null;
}

function linesOf(source) {
  const lines = [];
  for (const match of source.matchAll(/[^\r\n]*(?:\r\n|[\r\n]|$)/g)) {
    if (!match[0]) break;
    const skip = match.index === 0 && match[0].startsWith("\uFEFF") ? 1 : 0;
    const raw = match[0].replace(/[\r\n]+$/, "").slice(skip);
    const start = match.index + skip;
    lines.push({ raw, start, end: start + raw.length, number: lines.length + 1 });
  }
  return lines;
}

function openingFence(line) {
  return /^[ \t]*(\x60{3,}|~{3,})([^\r\n]*)$/.exec(line);
}

function closesFence(line, fence) {
  const end = /^[ \t]*(\x60{3,}|~{3,})[ \t]*$/.exec(line);
  return !!end && end[1][0] === fence[1][0] && end[1].length >= fence[1].length;
}

function documentBounds(lines) {
  let start = lines.findIndex(row => row.raw.trim());
  if (start < 0) return [0, 0];
  let end = lines.length - 1;
  while (end > start && !lines[end].raw.trim()) end--;
  const fence = openingFence(lines[start].raw);
  if (fence && start < end && closesFence(lines[end].raw, fence)
      && !lines.slice(start + 1, end).some(row => closesFence(row.raw, fence))) return [start + 1, end];
  // Markdown front matter may contain a title or summary of the document.
  if (lines[start].raw.trim() === "---") {
    const close = lines.findIndex((row, index) => index > start && row.raw.trim() === "---");
    if (close > start + 1 && lines.slice(start + 1, close).some(row => /^[\w-]+\s*:/.test(row.raw))) start = close + 1;
  }
  return [start, end + 1];
}

function fieldBody(source, lines, current, stop) {
  let first = current.index;
  let last = stop - 1;
  while (first <= last && !(first === current.index
    ? lines[first].raw.slice(current.offset) : lines[first].raw).trim()) first++;
  while (last >= first && (!lines[last].raw.trim() || divider.test(lines[last].raw.trim()))) last--;
  const fence = first < last && first !== current.index ? openingFence(lines[first].raw) : null;
  if (fence && closesFence(lines[last].raw, fence)
      && !lines.slice(first + 1, last).some(row => closesFence(row.raw, fence))) {
    first++;
    last--;
    while (first <= last && !lines[first].raw.trim()) first++;
    while (last >= first && !lines[last].raw.trim()) last--;
  }
  if (first > last) return null;
  const start = lines[first].start + (first === current.index ? current.offset : 0);
  if (start >= lines[last].end) return null;
  return { text: source.slice(start, lines[last].end), sourceLine: lines[first].number, sourceEndLine: lines[last].number };
}

function followedByLocalField(lines, index, end) {
  while (index < end && !lines[index].raw.trim()) index++;
  if (index >= end) return false;
  const next = readHeading(lines[index].raw);
  return next?.kind === "field" && next.card === undefined && (next.scope === "card" || next.scope === "auto");
}

/** Parse headings in a user text file without rewriting or guessing its prose. */
export function parsePromptDocument(source, filename = "") {
  const result = { targets: [], diagnostics: [] };
  if (typeof source !== "string") {
    result.diagnostics.push({ code: "unrecognized_document", line: 1 });
    return result;
  }
  const lines = linesOf(source);
  const [start, end] = documentBounds(lines);
  const ready = new Map();
  const seen = new Set();
  let owner = sourceHint(filename);
  let ownerKind = owner > 0 ? "file" : null;
  let individual = false;
  let active = null;
  let fence = null;
  let dialogue = false;
  let fieldCount = 0;
  let noteArea = false;
  const diagnose = (code, line, extra) => result.diagnostics.push({ code, line, ...extra });
  const finish = stop => {
    if (!active) return;
    const { scope, cardNumber, field, index } = active;
    const key = JSON.stringify([scope, cardNumber, field]);
    if (seen.has(key)) {
      ready.delete(key);
      diagnose("duplicate_target", lines[index].number, { scope, cardNumber, field });
    } else {
      const body = fieldBody(source, lines, active, stop);
      if (body) ready.set(key, { scope, cardNumber, field, ...body });
      else diagnose("empty_field", lines[index].number, { scope, cardNumber, field });
    }
    seen.add(key);
    active = null;
  };

  for (let index = start; index < end; index++) {
    const { raw, number } = lines[index];
    if (fence) {
      if (closesFence(raw, fence)) fence = null;
      continue;
    }
    if (!dialogue && (fence = openingFence(raw))) continue;
    const heading = dialogue ? null : readHeading(raw);
    // A numbered scene can address a field only with explicit heading markup
    // and a following real input label. Card headings take precedence and
    // nested scene/shot markers inside their descriptions remain literal.
    const nestedScene = heading?.kind === "scene"
      && ((ownerKind === "card" || ownerKind === "file") && active
        || (active?.depth && heading.depth > active.depth)
        || !followedByLocalField(lines, index + 1, end));
    if (!heading || nestedScene || (heading.kind === "unknown_heading" && (!active || (active.depth && heading.depth > active.depth)))
        || (noteArea && heading.plain && ["card", "global", "card_global"].includes(heading.kind)
          && /[:：]\s*\S/.test(raw))) {
      if (active) for (const match of raw.matchAll(/<\/?d(?:\s[^>]*)?>/gi)) dialogue = match[0][1] !== "/";
      continue;
    }
    finish(index);
    if (heading.kind === "card" || heading.kind === "scene") {
      owner = Number.isSafeInteger(heading.card) && heading.card > 0 ? heading.card : undefined;
      ownerKind = heading.kind;
      if (owner === undefined) diagnose("invalid_card_number", number);
      individual = false;
      noteArea = false;
      continue;
    }
    if (heading.kind === "global") {
      owner = null;
      ownerKind = null;
      individual = false;
      noteArea = false;
      continue;
    }
    if (heading.kind === "card_global") {
      owner = heading.card ?? owner;
      ownerKind = "card";
      if (!Number.isSafeInteger(owner) || owner < 1) diagnose("missing_card_number", number);
      individual = true;
      noteArea = false;
      continue;
    }
    if (heading.kind === "metadata") {
      noteArea = true;
      continue;
    }
    if (["unknown_field", "unknown_heading", "invalid_field_scope"].includes(heading.kind)) {
      diagnose(heading.kind, number, heading.field ? { field: heading.field } : undefined);
      continue;
    }

    fieldCount++;
    noteArea = false;
    const { field } = heading;
    const named = heading.card ?? owner;
    if (heading.scope === "card") individual = false;
    const scope = heading.scope === "auto" ? individual ? "card_global" : named > 0 ? "card" : "global"
      : individual && heading.scope === "global" ? "card_global" : heading.scope;
    const cardNumber = scope === "global" ? null : named;
    if (scope !== "global" && (!Number.isSafeInteger(cardNumber) || cardNumber < 1)) {
      diagnose("missing_card_number", number, { field });
      continue;
    }
    if (heading.scope === "auto" && named === undefined && !individual) {
      diagnose("ambiguous_scope", number, { field });
      continue;
    }
    active = { scope, cardNumber, field, index, offset: heading.offset, depth: heading.depth };
    const content = raw.slice(heading.offset);
    for (const match of content.matchAll(/<\/?d(?:\s[^>]*)?>/gi)) dialogue = match[0][1] !== "/";
    if (!content.trim() && index + 1 < end && /^[ \t]*(?:={2,}|-{2,})[ \t]*$/.test(lines[index + 1].raw)) {
      index++;
      active.index = index;
      active.offset = lines[index].raw.length;
    }
  }
  if (active && (fence || dialogue)) {
    diagnose("unclosed_literal", lines[active.index].number, { scope: active.scope, cardNumber: active.cardNumber, field: active.field });
    // A replaced/duplicated field cannot safely keep an earlier occurrence.
    ready.delete(JSON.stringify([active.scope, active.cardNumber, active.field]));
  } else finish(end);

  if (!fieldCount && !result.diagnostics.length) diagnose("unrecognized_document", lines[start]?.number ?? 1);
  result.targets = [...ready.values()];
  return result;
}
