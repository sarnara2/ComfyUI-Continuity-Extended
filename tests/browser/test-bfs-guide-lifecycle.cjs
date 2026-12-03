const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  const checks = await page.evaluate(async () => {
    const { S } = fixture;
    const { composeObjectSwapPrompt } = await import("/pack/web/creator/bfs-swap-prompt.js");
    const { rememberBfsTextInsertion } = await import("/pack/web/creator/bfs-swap-card.js");
    const { parseTechniques, serializeTechnique } = await import("/pack/web/creator/technique-syntax.js");
    const load = data => S.parseTimeline(JSON.stringify(data));
    const reopen = piece => S.parseTimeline(S.serializeTimeline(piece, { runtime:false }));
    const file = filename => ({ kind:"video", filename });
    const names = [];
    const check = (ok, name) => { if (!ok) throw Error(name); names.push(name); };
    const reference = { handle:"ref-1", kind:"image", role:"reference", filename:"portrait.png" };
    const fresh = () => {
      const piece = load({ family:"h3", assets:[reference], segments:[{ card_id:"guided", duration_s:4 }] });
      S.setAlignedGuide(piece.segments[0], true, file("first.mp4"), piece);
      return piece;
    };
    const command = (source, tag) => composeObjectSwapPrompt([{source, tag:"@ref-1"}], {medium:"video", guideTag:tag}).text;
    const normalRefs = card => S.citedPool(card).map(asset => asset.filename);
    for (const off of ["quick-off", "remove"]) {
      for (const format of ["chip", "tracked text", "legacy text"]) {
        const piece = fresh(), card = piece.segments[0], source = S.getAlignedGuideTag(piece, card);
        const replacement = command("an umbrella", source);
        const isChip = format === "chip";
        const copy = isChip
          ? serializeTechnique({id:"personal-prompt/swap-composer", title:"Replacement composer", text:replacement})
          : replacement;
        if (format === "tracked text") rememberBfsTextInsertion(card, replacement);
        card.prompt += "\n\n" + copy + "\n\nKeep the lighting.";
        const instance = parseTechniques(card.prompt)[0]?.instance;
        S.setAlignedGuide(card, true, file("second.mp4"), piece);
        S.syncTimeline(piece);
        const newSource = S.getAlignedGuideTag(piece, card);
        check(newSource !== source && !card.prompt.includes(source) && !normalRefs(card).includes("first.mp4") &&
          card.prompt.includes(command("an umbrella", newSource)) && card.prompt.endsWith("Keep the lighting.") &&
          (!isChip || parseTechniques(card.prompt)[0].instance === instance), format + " follows new guide");
        if (off === "quick-off") S.setAlignedGuide(card, false);
        else S.removeAlignedGuide(card);
        S.syncTimeline(piece);
        check(card.prompt === "Keep the lighting." && normalRefs(card).length === 0 &&
          (off === "quick-off" ? card.aligned_guide?.asset?.filename === "second.mp4" : !card.aligned_guide) &&
          piece.assets.filter(asset => asset.kind === "video").length === 2, format + " " + off);
        const opened = reopen(piece), restored = opened.segments[0];
        S.setAlignedGuide(restored, true, file("third.mp4"), opened);
        check(restored.prompt.includes(command("an umbrella", S.getAlignedGuideTag(opened, restored))) &&
          !restored.prompt.includes(newSource) && restored.prompt.endsWith("Keep the lighting."), format + " restores under new source");
      }
    }
    {
      const piece = fresh(), card = piece.segments[0], source = S.getAlignedGuideTag(piece, card);
      const written = "Keep " + source + " as a distinct ordinary reference.\n\nA speaker says <d>quoted " + source + "</d>.";
      card.prompt += "\n\n" + written;
      S.setAlignedGuide(card, true, file("second.mp4"), piece);
      S.syncTimeline(piece);
      check(card.prompt.endsWith(written) && normalRefs(card).includes("first.mp4"), "authored ordinary and spoken tags remain");
      card.prompt = card.bfs_swap_preset.block.replace("person", "selected person") + "\n\n" + written;
      const edited = card.prompt;
      S.removeAlignedGuide(card);
      check(card.prompt === edited, "manually edited generated paragraph remains the user's text");
    }
    {
      const piece = fresh(), card = piece.segments[0], source = S.getAlignedGuideTag(piece, card);
      const text = command("an umbrella", source);
      const chip = serializeTechnique({id:"personal-prompt/swap-composer", title:"Replacement composer", text});
      card.refined = {body:"Refined prose before.\n\n" + chip + "\n\nRefined prose after.", fields:["prompt"]};
      card.prompt_sections = {summary:"    Original summary.\n\n" + text + "\n\nEnd of summary.   "};
      card.retention_blocks = [{type:"text", text:"Before retention.\n\n" + chip + "\n\nAfter retention."}];
      rememberBfsTextInsertion(card, text);
      S.setAlignedGuide(card, true, file("second.mp4"), piece);
      const alias = S.getAlignedGuideTag(piece, card);
      check([card.refined.body, card.prompt_sections.summary, card.retention_blocks[0].text].every(
        value => value.includes(command("an umbrella", alias)) && !value.includes(source)),
      "stored summary, retention and refined Aa insertion update with the source");
      S.removeAlignedGuide(card);
      check(card.refined.body === "Refined prose before.\n\nRefined prose after." &&
        card.prompt_sections.summary === "    Original summary.\n\nEnd of summary.   " &&
        card.retention_blocks[0].text === "Before retention.\n\nAfter retention.",
      "disabling does not leave old guide in refined and preserves raw authoring whitespace");
    }
    {
      const piece = fresh(), card = piece.segments[0], asset = piece.assets.find(item => item.kind === "video");
      const alias = S.getAlignedGuideTag(piece, card);
      asset.trim = {start:1, end:3};
      asset.crop = {x:.1,y:0,w:.8,h:1};
      S.syncTimeline(piece);
      const snapshot = JSON.parse(S.serializeTimeline(piece));
      check(snapshot.segments[0].aligned_guide.asset.trim.start === 1 &&
        snapshot.segments[0].aligned_guide.asset.crop.w === .8 && S.getAlignedGuideTag(piece, card) === alias,
        "shelf edit keeps the guide bound to the same tag and edited clip");
      asset.filename = "explicit-new-file.mp4";
      S.updateAlignedGuideReference(piece, asset, "first.mp4");
      check(S.getAlignedGuideTag(piece, card) === alias &&
        S.activeAlignedGuide(card).filename === "explicit-new-file.mp4",
        "explicit shelf replacement follows the same row in its original scope");
      const saved = card.take = {filename:"approved.mp4 [output]", duration_s:4, stamp:"old"};
      S.removeProjectAsset(piece, piece, asset);
      S.syncTimeline(piece);
      const opened = reopen(piece);
      check(!opened.segments[0].aligned_guide && !opened.assets.some(item => item.kind === "video") &&
        card.take === saved && opened.segments[0].take.filename === saved.filename &&
        opened.segments[0].take.stamp === saved.stamp, "removing the shelf row detaches without resurrecting or altering the take");
      check(!S.setAlignedGuide(card, true, file("refmod:audit/motion-guide"), piece), "video RefMod rejected before registration");
    }
    {
      // These exact accepted take stamps were recorded by the installation
      // before BFS guides were automatically registered on the project shelf.
      const old = load({ family:"h3", assets:[reference], segments:[
        { duration_s:4, prompt:"Replace the person in the guide video with @ref-1. Keep the original movement, expressions, camera framing, and background.",
          aligned_guide:{enabled:true, asset:file("first-guide.mp4")},
          bfs_swap_preset:{rows:[{tag:"@ref-1"}], block:"Replace the person in the guide video with @ref-1. Keep the original movement, expressions, camera framing, and background."},
          face:{on:false, canvas:512, denoise:.45},
          take:{filename:"adopted-0.mp4 [output]", duration_s:4, stamp:"12arrhn"} },
        { duration_s:4, prompt:"different card", face:{on:false, canvas:512, denoise:.45},
          take:{filename:"adopted-1.mp4 [output]", duration_s:4, stamp:"fox30p"} },
      ], face_schema:1, aspect:"16:9", short_edge:768, audio_tail_s:1, models:{route:"ref2va"} });
      const reopened = reopen(old);
      check(S.editedSince(old).size === 0 && S.editedSince(reopened).size === 0 &&
        reopened.segments[0].take.stamp === "12arrhn", "legacy registration and reopen preserve accepted status and exact saved stamp");
      S.setAlignedGuide(reopened.segments[0], true, file("another.mp4"), reopened);
      check([...S.editedSince(reopened)].join(",") === "0", "an actual guide change still makes only its take stale");
    }
    return names;
  });
  assert.equal(checks.length, 28, checks.join("\n"));
  console.log(`PASS ${checks.length} BFS guide lifecycle, shelf, and accepted take regression cases`);
}).catch(error => { console.error(error); process.exitCode = 1; });
