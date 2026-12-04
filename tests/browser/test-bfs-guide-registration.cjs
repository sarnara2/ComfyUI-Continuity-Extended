const assert = require("node:assert/strict");
const {withTimelinePage} = require("./timeline-page.cjs");

withTimelinePage(async page => {
  const checks = await page.evaluate(async () => {
    const {S} = fixture;
    const importer = await import("/pack/web/creator/project-card-import.js");
    const {splitExplicitPrompt} = await import("/pack/web/creator/prompt-source.js");
    const results = [];
    const check = (condition, name) => {
      if (!condition) throw new Error(name);
      results.push(name);
    };
    const load = data => S.parseTimeline(JSON.stringify({family:"h3", render:"chained", ...data}));
    const save = piece => JSON.parse(S.serializeTimeline(piece, {runtime:false}));
    const stamps = piece => S.submittedCardStamps(S.serializeTimelineForGeneration(piece));
    const video = (filename, data = {}) => ({kind:"video", filename, ...data});
    const file = (handle, filename, kind = "image") => ({handle, kind, role:"reference", filename});
    const crop = {x:0.15, y:0.1, w:0.8, h:0.75};
    const take = {filename:"approved.mp4 [output]", duration_s:4, stamp:"saved-version"};
    const piece = load({assets:[file("ref-1", "existing.wav", "audio")],
      segments:[{}, {prompt:"Unresolved @ref-2 must stay unbound.", take, hold:true}, {prompt:"An ordinary shot."}]});
    const [card, held, ordinary] = piece.segments;
    const original = JSON.stringify(save(piece).segments[1]);
    const before = stamps(piece);
    const clip = video("source.mp4", {crop, trim:{start:1, end:4}});
    S.setAlignedGuide(card, true, clip, piece);
    check(S.getAlignedGuideTag(piece, card) === "@ref-3" && card.prompt.includes("in @ref-3 with @subject"),
      "fresh allocation respects an occupied ref and an unresolved authored tag");
    const shelf = piece.assets.find(row => row.handle === "ref-3");
    check(shelf.reference_owner === "project" && !S.citedPool(card).includes(shelf)
      && S.poolCitations(piece, shelf).includes(1), "registered on shelf, used by guide, absent from ordinary picture conditioning");
    check(stamps(piece).slice(1).every((stamp, i) => stamp === before[i+1]), "unrelated adopted and ordinary stamps preserved");
    S.setAlignedGuide(card, true, video("source.mp4", {crop:{h:0.75,w:0.8,y:0.1,x:0.15}, trim:{end:4,start:1}}), piece);
    check(piece.assets.length === 2 && card.aligned_guide.asset.handle === "ref-3", "equivalent trim/crop with different key order reuses the same row");
    S.setAlignedGuide(card, true, {...clip, trim:{start:2,end:4}}, piece);
    check(piece.assets.length === 3 && card.prompt.includes("in @ref-4 with @subject"), "a different clip interval gets a distinct registration");
    S.setAlignedGuide(card, true, clip, piece);
    S.renameProjectReference(piece, shelf, "guide-20");
    check(card.aligned_guide.asset.handle === "guide-20" && S.getAlignedGuideTag(piece, card) === "@guide-20"
      && card.prompt.includes("in @guide-20 with @subject") && card.bfs_swap_preset.block === card.prompt,
      "renamed project source follows in typed guide, template and preset block");
    ordinary.prompt = "Use @guide-20 as an ordinary reference.";
    S.syncTimeline(piece);
    check(S.citedPool(ordinary).includes(shelf), "another card still uses the same shelf row as an ordinary reference");
    const withOrdinary = stamps(piece);
    shelf.description = "A new reference description.";
    const afterAnnotation = stamps(piece);
    check(withOrdinary[1] === afterAnnotation[1] && withOrdinary[2] !== afterAnnotation[2],
      "only cards actually using the registered file see changes in their reference stamp");

    const saved = save(piece);
    const reopened = load(saved);
    check(JSON.stringify(save(reopened)) === JSON.stringify(saved)
      && S.getAlignedGuideTag(reopened, reopened.segments[0]) === "@guide-20", "reopening is idempotent for renamed/cropped guides and saved project data");
    S.removeAlignedGuide(card);
    check(!card.aligned_guide && piece.assets.includes(shelf) && ordinary.prompt.includes("@guide-20")
      && JSON.stringify(save(piece).segments[1]) === original, "removing the card binding keeps the project file, other users and retained take");
    check(!load(save(piece)).segments[0].aligned_guide, "the removed guide stays removed after reload");
    const legacy = load({segments:[
      {aligned_guide:{enabled:true, asset:video("old.mp4")}, prompt:"A handwritten shot."},
      {aligned_guide:{enabled:false, asset:video("unused.mp4")}},
    ]});
    check(legacy.assets.length === 1 && legacy.assets[0].filename === "old.mp4"
      && S.getAlignedGuideTag(legacy, legacy.segments[0]) === "@ref-1" && legacy.segments[0].prompt === "A handwritten shot.",
      "legacy active binding upgrades once; inactive and authored content are preserved");
    const shadowed = load({assets:[file("ref-1", "shadow.mp4", "video")], segments:[
      {assets:[file("ref-1", "local-still.png")]}, {}
    ]});
    S.setAlignedGuide(shadowed.segments[0], true, video("shadow.mp4", {handle:"ref-1"}), shadowed);
    check(shadowed.segments[0].aligned_guide.asset.handle === "ref-2" && shadowed.segments[0].assets[0].filename === "local-still.png",
      "legacy local collision obtains a safe project spelling");

    const target = load({assets:[file("guide-20", "target-unrelated.png")], segments:[{prompt:"Keep @guide-20."}]});
    const targetCardBefore = JSON.stringify(save(target).segments[0]);
    const bundle = importer.prepareCardImport(target, saved, [0], {references:false, cast:false});
    check(bundle.assets.length === 1 && bundle.assets[0].filename === "source.mp4" && bundle.assets[0].handle !== "guide-20",
      "import includes only the required source and reserves its destination spelling");
    const copied = [];
    await importer.copyImportedMedia(bundle, "target", async (id, paths) => {
      copied.push(...paths);
      return paths.map(path => ({path:"project-ref:" + id + "/digest/" + path}));
    });
    importer.appendImportedCards(target, bundle);
    const imported = target.segments[1], projected = S.getAlignedGuideTag(target, imported);
    check(copied.length === 1 && copied[0] === "source.mp4" && target.assets.length === 2
      && imported.aligned_guide.asset.filename === target.assets[1].filename && imported.prompt.includes("in " + projected + " with ")
      && JSON.stringify(save(target).segments[0]) === targetCardBefore, "import remaps source file, displayed tag and template without modifying the target card");
    check(save(load(save(target))).assets.length === 2, "imported project opens without creating another guide");

    const joint = load({assets:[{...file("ref-1", "dual.mp4","video"), reference_owner:"project"}],
      subjects:[{handle:"actor", motion:["ref-1"]}], segments:[{prompt:"Cast @actor in @ref-1."}, {}]});
    const actorCard = joint.segments[0];
    S.setAlignedGuide(actorCard, true, joint.assets[0], joint);
    check(S.citedPool(actorCard).includes(joint.assets[0]), "a shared cast role still conditions the same guide card");
    actorCard.prompt = "Use @ref-1.";
    actorCard.soundscape = "@ref-1";
    check(S.citedPool(actorCard).includes(joint.assets[0]), "an independently authored sound citation still conditions the same guide card");
    actorCard.soundscape = "";
    joint.assets[0].takes = "camera";
    check(S.citedPool(actorCard).includes(joint.assets[0]), "a source clip with its own camera conditioning role remains counted");

    const summary = card => card.prompt_sections?.summary ?? "";
    const opening = (source, destination) => `Replace the main person in ${source} with ${destination}.`;
    const defaultMatches = (card, source, destination) =>
      card.prompt.startsWith(opening(source, destination)) && summary(card).startsWith(opening(source, destination));
    const auto = load({assets:[file("ref-1", "scratch.wav", "audio")], segments:[{}]});
    const autoCard = auto.segments[0];
    const source = video("shot-guide.mp4");
    S.setAlignedGuide(autoCard, true, source, auto);
    check(defaultMatches(autoCard, "@ref-2", "@subject") &&
      /identity[\s\S]*fac(?:e|ial)[\s\S]*hair[\s\S]*clothing/.test(autoCard.prompt) &&
      /timing[\s\S]*pose[\s\S]*gaze[\s\S]*expressions/.test(autoCard.prompt) &&
      /background[\s\S]*lighting[\s\S]*camera[\s\S]*framing/.test(autoCard.prompt) &&
      !/body_swap:|subject_definitions:|<(?:Picture|Subject)\s*\d+>/.test(autoCard.prompt),
      "default body and separate summary identify the source and reserve the destination with model symbols deferred");
    const appended = "Move the camera to eye level.";
    const withAppend = splitExplicitPrompt(autoCard.prompt + "\n\n" + appended);
    check(withAppend.body.endsWith(appended) && !withAppend.sections.subject_definitions,
      "appending a camera instruction keeps it in the detailed body");

    auto.assets.push(file("ref-7", "replacement.png"));
    S.syncTimeline(auto);
    check(defaultMatches(autoCard, "@ref-2", "@ref-7") &&
      ![autoCard.prompt, summary(autoCard)].some(text => text.includes("@subject")),
      "late picture replaces the placeholder destination in both fields without shifting the registered guide");
    S.renameProjectReference(auto, auto.assets.find(asset => asset.handle === "ref-2"), "ref-12");
    S.renameProjectReference(auto, auto.assets.find(asset => asset.handle === "ref-7"), "ref-18");
    check(defaultMatches(autoCard, "@ref-12", "@ref-18") &&
      ![autoCard.prompt, summary(autoCard)].some(text => /@ref-(?:2|7)\b/.test(text)),
      "renaming the source and replacement rebinding both default fields follows the correct handles");
    const savedAuto = save(auto);
    const reopenedAuto = load(savedAuto);
    check(JSON.stringify(save(reopenedAuto)) === JSON.stringify(savedAuto),
      "saving and reopening the auto-filled fields keeps the text and ownership");
    const reopenedCard = reopenedAuto.segments[0];
    S.setAlignedGuide(reopenedCard, false);
    const savedOff = save(reopenedAuto);
    check(!S.activeAlignedGuide(reopenedCard) && reopenedCard.prompt === ""
      && !Object.hasOwn(reopenedCard.prompt_sections ?? {}, "summary")
      && !Object.hasOwn(savedOff.segments[0].prompt_sections ?? {}, "summary"),
      "turning off BFS clears only generated instructions from the ordinary prompt");
    const reopenedOff = load(savedOff);
    const restored = reopenedOff.segments[0];
    S.setAlignedGuide(restored, true, video("other-guide.mp4"), reopenedOff);
    const newTag = S.getAlignedGuideTag(reopenedOff, restored);
    check(newTag && newTag !== "@ref-12" && defaultMatches(restored, newTag, "@ref-18")
      && ![restored.prompt, summary(restored)].some(text => /@ref-12\b/.test(text)),
      "reopening while off and selecting another video restores owned text under the new guide");
    const genericComposer = `Replace the person in ${newTag} with @ref-18. Keep the original movement, expressions, camera framing, and background.`;
    check(S.applyBfsSwapPreset(restored, [{tag:"@ref-18"}]) === genericComposer
      && !Object.hasOwn(restored.prompt_sections ?? {}, "summary"),
      "explicit composer keeps its original wording and replaces its previous auto-filled instructions");

    const custom = load({assets:[file("ref-7", "replacement.png")], segments:[
      {prompt_sections:{summary:"An authored summary about @ref-7."}},
      {prompt:"An authored body about @ref-7.", prompt_sections:{summary:"An authored summary about @ref-7."}},
      {},
    ]});
    for (const card of custom.segments) S.setAlignedGuide(card, true, source, custom);
    const [summaryOnly, authored, revised] = custom.segments;
    check(summaryOnly.prompt.startsWith(opening(S.getAlignedGuideTag(custom, summaryOnly), "@ref-7"))
      && summary(summaryOnly) === "An authored summary about @ref-7.",
      "an existing summary is preserved while the blank detailed body gets the default");
    check(authored.prompt === "An authored body about @ref-7." && summary(authored) === "An authored summary about @ref-7.",
      "enabling BFS keeps both already-authored source fields unchanged");
    revised.prompt = revised.prompt.replace("throughout the shot", "at the start of this shot");
    revised.prompt_sections.summary += " Leave the skyline visible.";
    const revisedFields = [revised.prompt, summary(revised)];
    S.setAlignedGuide(revised, false);
    S.setAlignedGuide(revised, true, source, custom);
    check(revised.prompt === revisedFields[0] && summary(revised) === revisedFields[1],
      "manually edited auto-filled fields survive turning BFS off and back on");
    return results;
  });
  assert.equal(checks.length, 30);
  console.log("PASS " + checks.length + " BFS project registration, binding, persistence, and import checks");
}).catch(error => { console.error(error); process.exitCode = 1; });
