const { withTimelinePage } = require("./timeline-page.cjs");
const assert = require("node:assert/strict");

withTimelinePage(async page => {
  const results = await page.evaluate(async () => {
    const { S } = fixture;
    const { composeSwapPrompt } = await import("/pack/web/creator/bfs-swap-prompt.js");
    const { prepareCardImport } = await import("/pack/web/creator/project-card-import.js");
    const load = (segments, extra) => S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", ...extra, segments }));
    const asset = (handle, name, kind = "image", props = {}) => ({ kind, role: "reference", handle, filename: name, ...props });
    const guide = asset("vid-1", "test-guide.mp4", "video");
    const take = { filename: "existing.mp4 [output]", duration_s: 4, width: 832, height: 480 };
    const loadAgain = piece => S.parseTimeline(S.serializeTimeline(piece, { runtime: false }));
    const check = (ok, name) => { if (!ok) throw Error(name); return name; };
    const checks = [];
    const piece = load([{ card_id: "edited", prompt: "" }, { prompt: "Existing ordinary card", hold: true, take }]);
    const [card, other] = piece.segments;
    const snapshot = JSON.stringify(JSON.parse(S.serializeTimeline(piece)).segments[1]);
    S.setAlignedGuide(card, true, guide, piece);
    const currentGuide = S.getAlignedGuideTag(piece, card);
    const opening = `Replace the main person in ${currentGuide} with @subject.`;
    checks.push(check(currentGuide && card.prompt.startsWith(opening) && card.prompt_sections.summary.startsWith(opening)
      && card.bfs_swap_preset.pending, "empty guide starts with one matching default for body and summary"));
    card.assets.push(asset("img-7", "new-portrait.png"));
    S.syncTimeline(piece);
    checks.push(check(card.prompt.includes("@img-7") && !card.bfs_swap_preset.pending, "late card attachment binds its actual handle"));
    const pristine = card.prompt;
    S.setAlignedGuide(card, false);
    const paused = loadAgain(piece), offCard = paused.segments[0];
    checks.push(check(!offCard.prompt && offCard.bfs_swap_preset.suspended &&
      !JSON.parse(S.serializeTimelineForGeneration(paused)).segments[0].prompt, "OFF removes untouched BFS prose from ordinary generation"));
    S.setAlignedGuide(offCard, true, guide, paused);
    checks.push(check(offCard.prompt === pristine, "re-enable after reopen restores unchanged template"));
    S.setAlignedGuide(offCard, false);
    offCard.prompt = "Ordinary text written while off.";
    S.setAlignedGuide(offCard, true, guide, paused);
    checks.push(check(offCard.prompt === "Ordinary text written while off.", "editing while off takes precedence on re-enable"));
    S.setAlignedGuide(card, true, guide, piece);
    const [roundTrip] = loadAgain(piece).segments;
    checks.push(check(roundTrip.bfs_swap_preset.block === card.prompt && S.bfsSwapRows(roundTrip)[0].tag === "@img-7", "save/reopen"));
    const cloned = S.cloneSegment(card);
    cloned.bfs_swap_preset.rows[0].tag = "@independent";
    checks.push(check(S.bfsSwapRows(card)[0].tag === "@img-7" && cloned.card_id !== card.card_id, "independent duplicates"));
    const rename = new Map([["img-7","ref-8"]]);
    S.rewriteReferenceBindings({ segments: [card] }, rename);
    checks.push(check(card.prompt.includes("@ref-8") && card.bfs_swap_preset.block === card.prompt &&
      S.bfsSwapRows(card)[0].tag === "@ref-8", "reference rename rebases recipe and block"));
    card.prompt = "";
    S.setAlignedGuide(card, false);
    S.setAlignedGuide(card, true, guide, piece);
    checks.push(check(loadAgain(piece).segments[0].prompt === "", "manual clear survives toggle and reload"));
    const manuallyChanged = load([{}, {}]);
    const editable = manuallyChanged.segments[0];
    S.setAlignedGuide(editable, true, guide, manuallyChanged);
    editable.prompt = "My camera instruction.";
    editable.assets.push(asset("img-1", "untouched.png"));
    S.syncTimeline(manuallyChanged);
    checks.push(check(editable.prompt === "My camera instruction." && !editable.bfs_swap_preset.pending,
      "editing before attaching a photo cancels automatic rebinding"));

    const castPic = asset("castref-9", "cast.png", "image", { reference_owner: "cast" });
    const lonePic = asset("img-2", "explicit.png");
    const src = load([{ assets: [lonePic] }, {}], { subjects: [{ handle: "subject", from: ["castref-9"] }],
      assets: [castPic, asset("ref-1", "reference.png"), asset("ref-2", "sound.wav", "audio"),
        asset("ref-3", "video.mp4", "video"), asset("ref-4", "muted.png", "image", { enabled: false })] });
    const first = src.segments[0];
    const tags = S.bfsSwapTargets(src, first).map(item => item.tag);
    checks.push(check(tags.join(",") === "@img-2,@subject,@ref-1", "local image priority, cast and image-only destinations"));
    const gallery = (piece, selected = piece.segments[0], missing) =>
      new Map(S.bfsSwapGalleryTargets(piece, selected, missing).map(item => [item.tag,item]));
    const choices = gallery(src), profile = choices.get("@subject");
    checks.push(check(profile.kind === "cast" && !profile.unavailable && profile.filename === "cast.png" &&
      choices.get("@ref-1").filename === "reference.png" && choices.get("@ref-4").unavailable &&
      ["@castref-9","@ref-2","@ref-3"].every(tag => !choices.has(tag)), "portrait/image gallery preserves ownership, omitting voice and motion files"));
    const crop = { x:.1, y:.05, w:.75, h:.8, turn:90, mirror:"h" };
    const photos = [
      asset("castref-1","off.png","image",{enabled:false,reference_owner:"cast"}),
      asset("castref-2","look.png","image",{crop,reference_owner:"cast"}),
      asset("castref-3","voice.mp3","audio",{reference_owner:"cast"}),
      asset("castref-4","walk.mp4","video",{reference_owner:"cast"}),
      asset("ref-7","pool/guide.png"), asset("ref-8","frame-shadowed.png"),
    ];
    const selectorCard = {assets:[asset("ref-7","card/guide.png","image",{crop}),
      asset("ref-8","first.png","image",{role:"first_frame"})]};
    const castFixture = { assets:photos, segments:[selectorCard,{}], subjects:[
      {handle:"subject",from:["castref-1","castref-2"],voice:["castref-3"],motion:["castref-4"]},
      {handle:"noPhoto",from:[],motion:["castref-4"]},
    ]};
    const rowsForCard = gallery(castFixture);
    checks.push(check(rowsForCard.get("@subject").filename === "look.png" && rowsForCard.get("@subject").crop === crop &&
      !rowsForCard.get("@subject").unavailable, "first active appearance image and its actual crop; voice and motion cannot become the portrait"));
    checks.push(check(rowsForCard.get("@noPhoto").kind === "cast" && rowsForCard.get("@noPhoto").unavailable &&
      rowsForCard.get("@noPhoto").filename === "", "registered cast without an appearance photo stays visible but unselectable"));
    checks.push(check(rowsForCard.get("@ref-7").filename === "card/guide.png" && !rowsForCard.get("@ref-7").unavailable &&
      rowsForCard.get("@ref-8").unavailable && rowsForCard.get("@ref-8").filename === "frame-shadowed.png",
      "local photo wins a shared tag; local first frame cannot masquerade as a project reference photo"));
    const missingFile = "project-ref:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/" + "a".repeat(64) + "/look.png";
    const status = await import("/pack/web/creator/project-reference-status.js");
    const statusPiece = { segments:[{},{}], assets:[asset("ref-1",missingFile)], subjects:[{handle:"subject",from:["ref-1"]}] };
    status.noteDeletedProjectReferences("aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",[missingFile]);
    const gone = gallery(statusPiece,statusPiece.segments[0],status.missingProjectReference);
    status.notePresentProjectReferences("aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",[missingFile]);
    const back = gallery(statusPiece,statusPiece.segments[0],status.missingProjectReference);
    checks.push(check(gone.get("@subject").unavailable && gone.get("@ref-1").unavailable && !back.get("@subject").unavailable &&
      !back.get("@ref-1").unavailable, "actual project missing-file status disables both tags and reconnection restores them"));
    selectorCard.assets.push(asset("castref-2","different-person.png"));
    checks.push(check(gallery(castFixture).get("@subject").unavailable &&
      gallery(castFixture).get("@subject").filename === "look.png", "registered cast stays disabled when its actual portrait would be shadowed"));
    selectorCard.assets.push(asset("img-99","left.png"), asset("img-99","right.png"));
    checks.push(check(gallery(castFixture).get("@img-99").unavailable && !gallery(castFixture).get("@img-99").filename,
      "conflicting photos within the same scope cannot be selected by one tag"));
    S.setAlignedGuide(first, true, guide, src);
    const previous = first.prompt;
    const dialogue = "dialogue kept";
    first.prompt = previous + "\n\n" + dialogue;
    const start = first.prompt.indexOf(dialogue);
    first.speech_ranges = { prompt: { version: 1, text: first.prompt,
      ranges: [{ kind: "dialogue", start, end: start + dialogue.length, raw: dialogue }] } };
    first.refined = { fields: ["summary", "prompt"], sections: { summary: "Refined summary" }, body: "Refined description" };
    first.translations = { prompt: { enabled: true, text: "Translated draft" }, music: { enabled: true } };
    const rows = [{ tag: "@subject", x: "slightLeft", hairColor: "yellow", hairLength: "short", person: "woman" },
      { tag: "@ref-1", x: "right", person: "man" }];
    const combined = S.applyBfsSwapPreset(first, rows);
    const range = first.speech_ranges.prompt.ranges[0];
    const options = {guideTag:S.getAlignedGuideTag(src, first)};
    checks.push(check(combined === composeSwapPrompt(rows, options).text + "\n\n" + dialogue &&
      combined.slice(range.start, range.end) === dialogue && first.speech_ranges.prompt.text === combined,
      "explicit preset replaces generated block while preserving appended prose and confirmed speech"));
    checks.push(check(first.refined.technique_source_prompt && first.refined.body === "Refined description" &&
      first.refined.sections.summary === "Refined summary" && !first.translations.prompt.enabled &&
      first.translations.prompt.text === "Translated draft" && first.translations.music.enabled,
      "explicit apply selects authored prompt without losing other layers"));
    checks.push(check(S.applyBfsSwapPreset(first, rows) === combined, "reapply is idempotent"));
    const recorded = S.takeSettingsSnapshot(src, 0);
    const revision = S.cloneSegment(first);
    revision.take = { ...take, settings: recorded };
    const restored = loadAgain({ ...src, segments: [revision, src.segments[1]] });
    const owning = restored.segments[0], { restoreTakeSettings } = await import("/pack/web/creator/take-settings.js");
    owning.bfs_swap_preset = { rows: [{ tag: "@wrong" }] };
    checks.push(check(restoreTakeSettings(restored, owning, owning.take, owning.take.settings)
      && S.bfsSwapRows(owning)[0].tag === "@subject"
      && !S.serializeTimelineForGeneration(restored).includes('"bfs_swap_preset"'),
      "take settings restore their recorded recipe and exclude it from the generation payload"));
    const copy = S.cloneSegment(first), old = copy.bfs_swap_preset.block;
    const utterance = "(S@subject) says: <d>[en] " + old + "</d>";
    copy.prompt = "Custom prefix. " + old + " " + utterance;
    const sayAt = copy.prompt.indexOf(utterance);
    copy.speech_ranges = { prompt: { version: 1, text: copy.prompt,
      ranges: [{ kind: "dialogue", start: sayAt, end: copy.prompt.length, raw: utterance }] } };
    const nextRows = [{ tag: "@ref-1", age: "adult" }];
    const updated = composeSwapPrompt(nextRows, options).text;
    S.applyBfsSwapPreset(copy, nextRows);
    checks.push(check(copy.prompt === "Custom prefix. " + updated + " " + utterance &&
      copy.prompt.slice(copy.speech_ranges.prompt.ranges[0].start) === utterance,
      "space-adjacent chip and prefix survive reapply; exact citation inside dialogue stays literal"));
    copy.prompt = 'A sign reads “' + updated + '” and a speaker says <d>[en] ' + updated + '</d>.';
    const quoted = copy.prompt;
    S.applyBfsSwapPreset(copy, rows);
    checks.push(check(copy.prompt === quoted + "\n\n" + composeSwapPrompt(rows, options).text,
      "an instruction found only in quoted or spoken words stays untouched"));
    const stamp = first.prompt;
    checks.push(check(S.applyBfsSwapPreset(first, [{ tag: "@ref-1" }, { tag: "@subject" }]) === null && first.prompt === stamp,
      "invalid source combination does not partially write"));
    S.renameSubjectCitations([first], "subject", "actor");
    checks.push(check(S.bfsSwapRows(first)[0].tag === "@actor" && first.prompt.includes("@actor") &&
      first.bfs_swap_preset.block.includes("@actor"), "cast rename keeps original-to-target association"));
    S.renameSubjectCitations([first], "actor", "subject");
    const original = JSON.parse(S.serializeTimeline(src, { runtime: false }));
    const dest = load([{}, {}], { assets: [asset("ref-1", "unrelated.png"), castPic],
      subjects: [{ handle: "subject", from: ["castref-9"] }] });
    for (const include of [false, true]) {
      const imported = prepareCardImport(dest, original, [0], { references: include, cast: include }).segments[0];
      const rebound = S.bfsSwapRows(imported);
      checks.push(check(rebound.every((row, i) => row.tag !== rows[i].tag && imported.prompt.includes(row.tag))
        && imported.prompt.startsWith(imported.bfs_swap_preset.block)
        && S.applyBfsSwapPreset(imported, rebound) === imported.prompt
        && imported.prompt.split("throughout the shot.").length === 3,
        "card import remaps destination tags, block, and reapply with both options " + include));
    }
    S.setAlignedGuide(first, false);
    checks.push(check(S.applyBfsSwapPreset(first, rows) === null && !JSON.stringify(JSON.parse(S.serializeTimelineForGeneration(src)).segments).includes('"bfs_swap_preset"'),
      "off-card apply guard and generation excludes UI metadata"));
    const authored = load([{ prompt: "Keep my original composition" }, {}]);
    S.setAlignedGuide(authored.segments[0], true, guide, authored);
    checks.push(check(authored.segments[0].prompt === "Keep my original composition" &&
      S.applyBfsSwapPreset(authored.segments[0], [{ tag: "@subject" }]).startsWith("Keep my original composition\n\n"),
      "pre-existing prompt remains editable and gets a separate preset paragraph"));
    checks.push(check(JSON.stringify(JSON.parse(S.serializeTimeline(piece)).segments[1]) === snapshot && !other.bfs_swap_preset,
      "untouched card and adopted video unchanged"));
    return checks;
  });
  assert.ok(results.length >= 17);
  console.log("BFS card lifecycle and project import:", results.length, "checks passed");
}).catch(error => { console.error(error); process.exitCode = 1; });
