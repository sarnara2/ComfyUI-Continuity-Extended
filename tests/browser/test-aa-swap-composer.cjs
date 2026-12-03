// Exercise the production Aa buttons. No ComfyUI service or model job is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withTimelinePage } = require("./timeline-page.cjs");
const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));

withTimelinePage(async page => {
  page.setDefaultTimeout(6500);
  await page.route("**/location-camera-language.json", route => route.fulfill({
    contentType: "application/json",
    body: fs.readFileSync(path.join(root, "web/creator/location-camera-language.json")),
  }));
  await page.evaluate(async () => {
    fixture.calls = [];
    window.__continuityApi = async (url, opts = {}) => {
      fixture.calls.push([url, opts.method ?? "GET"]);
      if (url === "/continuity/personal-prompt-library") return Response.json({ revision: 1, packs: [] });
      if (url === "/continuity/sheet/image/capabilities") return Response.json({
        available: true, defaults: { layout: "turnaround", changes: "", background: "" },
      });
      if (url === "/continuity/location_sheet/capabilities") return Response.json({ available:true,video_available:true });
      return undefined;
    };
    const { personalPromptField, personalPromptControl } = await import("/pack/web/creator/personal-prompt-field.js");
    const field = personalPromptField("Left | right", null);
    document.querySelector("main").append(personalPromptControl(field));
    fixture.field = field;
    field.libraryButton.dataset.fixtureAa = "plain";
  });
  const lib = page.locator(".mmc-modal.mmc-library");
  const swap = lib.locator('[data-library-panel="swap"]');
  const tab = key => lib.getByRole("tab").and(lib.locator('[data-library-tab="' + key + '"]'));
  const button = key => page.locator('[data-fixture-aa="' + key + '"]');
  const choose = kind => swap.locator('[data-swap-kind="' + kind + '"]').click();
  const original = swap.locator('[data-field="source"] input');
  const replacement = swap.locator('[data-field="replacement"] input');
  const insert = kind => swap.locator('[data-insert-mode="' + kind + '"]');
  const read = () => swap.locator(".mmc-swap-english").innerText();
  const close = () => lib.locator(".mmc-library-head").getByRole("button", { name: "닫기", exact: true }).click();
  async function openAa(key) {
    await button(key).click();
    assert.equal(await tab("library").getAttribute("aria-selected"), "true");
    await tab("swap").click();
    await swap.waitFor({ state: "visible" });
    assert.equal(await page.locator('.mmc-library-overlay .mmc-modal[role="dialog"]').count(), 1,
      "switch within the existing library rather than stacking a second composer dialog");
  }

  // Select a character in the middle rather than appending; both tabs must preserve that range.
  await page.evaluate(() => {
    const field = fixture.field;
    field.focus();
    const text = [...field.childNodes].find(node => node.nodeType === 3 && node.textContent.includes("|"));
    const pos = text.textContent.indexOf("|");
    const range = document.createRange();
    range.setStart(text, pos); range.setEnd(text, pos + 1);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    if (field.promptBox.captureInsertion().start !== 5) throw Error("fixture caret not set");
  });
  await openAa("plain");
  await choose("object");
  await original.fill("the red umbrella");
  await replacement.fill("a blue suitcase");
  const generic = await read();
  assert.match(generic, /red umbrella/); assert.match(generic, /blue suitcase/);
  assert.doesNotMatch(generic, /guide video|@subject|throughout the shot/i);
  await tab("library").click();
  await tab("swap").click();
  assert.equal(await original.inputValue(), "the red umbrella");
  assert.equal(await replacement.inputValue(), "a blue suitcase");
  await page.setViewportSize({ width: 390, height: 640 });
  const fits = await lib.evaluate(node => {
    const room = node.getBoundingClientRect();
    const apply = node.querySelector('[data-insert-mode="text"]').getBoundingClientRect();
    return room.left >= 0 && room.right <= innerWidth + 1 && room.bottom <= innerHeight + 1
      && apply.bottom <= room.bottom + 1 && node.scrollWidth <= node.clientWidth + 1;
  });
  assert.ok(fits, "the embedded composer keeps insert actions inside a narrow dialog");
  await page.setViewportSize({ width: 1280, height: 900 });
  await insert("text").click();
  await lib.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => fixture.field.value), "Left " + generic + " right");

  await page.evaluate(() => {
    fixture.field.value = "A B";
    fixture.field.focus();
    fixture.field.promptBox.placeCaret(2);
  });
  await openAa("plain");
  await swap.locator('[data-field="person"] select').selectOption("woman");
  await replacement.fill("a person in a navy coat");
  const person = await read();
  assert.match(person, /woman/); assert.match(person, /navy coat/);
  await insert("chip").click();
  await lib.waitFor({ state: "detached" });
  const chip = await page.evaluate(async () => {
    const { unwrapTechniques } = await import("/pack/web/creator/technique-syntax.js");
    return [unwrapTechniques(fixture.field.value), fixture.field.querySelectorAll(".mmc-technique-chip").length];
  });
  assert.deepEqual(chip, ["A " + person + "B", 1]);

  await openAa("plain");
  await replacement.fill("a different person");
  await page.evaluate(() => { fixture.field.value = "Changed while Aa was open."; });
  if (await insert("text").count() && await insert("text").isEnabled()) await insert("text").click();
  assert.equal(await page.evaluate(() => fixture.field.value), "Changed while Aa was open.");
  await swap.locator('[role="status"]').filter({hasText:/Aa/}).waitFor();
  if (await lib.isVisible()) await close();
  console.log("PASS plain Aa, one modal, both tabs, per-tab draft, original selection and caret, text/chip, stale field guard");

  await page.evaluate(() => {
    const { S, Timeline } = fixture;
    const piece = S.parseTimeline(JSON.stringify({family:"h3",render:"chained",
      assets:[{filename:"portrait.png",role:"reference",kind:"image",handle:"ref-1"}],
      subjects:[{handle:"subject",takes:"person",from:["ref-1"]}],
      segments:[{card_id:"guided",prompt:"A",duration_s:4},{card_id:"ordinary",prompt:"B",duration_s:4}],
    }));
    S.setAlignedGuide(piece.segments[0], true, {kind:"video",filename:"source.mp4"}, piece);
    const timeline = new Timeline({timeline:piece,onCommit(){}}, () => {});
    timeline.mount();
    fixture.openCard = i => {
      timeline.edit(i);
      const editor = timeline.segmentEditors.get(piece.segments[i].card_id);
      editor.prompt.libraryButton.dataset.fixtureAa = "card";
      return () => timeline.editors.get(editor)();
    };
    fixture.closeCard = fixture.openCard(0);
    fixture.timeline = timeline;
    fixture.bfsPiece = piece;
    fixture.guideTag = S.getAlignedGuideTag(piece, piece.segments[0]);
  });
  await openAa("card");
  await swap.locator('[data-field="person"] select').selectOption("woman");
  await replacement.fill("a person in a blue coat");
  assert.match(await read(), /woman.*blue coat/s);
  await swap.locator(".mmc-swap-target-picker").click();
  const gallery = page.locator(".mmc-swap-target-gallery");
  await gallery.locator('[data-tag="@subject"]').click();
  const sourceTag = await page.evaluate(() => fixture.guideTag);
  assert.match(sourceTag, /^@ref-\d+$/);
  assert.ok((await read()).includes("At the start of " + sourceTag + ", identify"));
  assert.deepEqual(await swap.locator(".mmc-swap-english .mmc-ref").allTextContents(),[sourceTag,"@subject"]);
  assert.match(await read(), /with @subject/);
  assert.doesNotMatch(await read(), /blue coat/);
  await choose("object"); await original.fill("the umbrella"); await replacement.fill("a parasol");
  assert.ok((await read()).startsWith("In " + sourceTag + ", replace"));
  assert.match(await read(), /umbrella.*parasol/is);
  await insert("text").click();
  await lib.waitFor({state:"detached"});
  await openAa("card");
  await swap.locator('[data-field="person"] select').selectOption("woman");
  await swap.locator(".mmc-swap-target-picker").click();
  await gallery.locator('[data-tag="@subject"]').click();
  await insert("chip").click();
  await lib.waitFor({state:"detached"});
  const renamed = await page.evaluate(async tag => {
    const { S, bfsPiece:piece } = fixture;
    const card = piece.segments[0];
    const box = fixture.timeline.segmentEditors.get(card.card_id).prompt;
    const badges = () => Array.from(box.root.querySelectorAll(".mmc-technique-chip [data-swap-citation]"), badge => badge.textContent);
    const before = badges();
    const source = piece.assets.find(asset => asset.handle === tag.slice(1));
    if (!S.renameProjectReference(piece,source,"ref-17")) throw Error("Could not rename the guide");
    const { parseTechniques, unwrapTechniques } = await import("/pack/web/creator/technique-syntax.js");
    box.setValue(card.prompt);
    return {text:unwrapTechniques(card.prompt), chips:parseTechniques(card.prompt).map(chip=>chip.text),
      before, after:badges(), same:box.getValue() === card.prompt, guide:S.getAlignedGuideTag(piece,card), target:piece.subjects[0].handle};
  }, sourceTag);
  assert.deepEqual(renamed.before,[sourceTag,"@subject"]);
  assert.deepEqual(renamed.after,["@ref-17","@subject"]);
  assert.equal(renamed.same,true);
  assert.equal(renamed.guide,"@ref-17");
  assert.equal(renamed.target,"subject");
  assert.ok(!renamed.text.includes(sourceTag));
  assert.match(renamed.text,/In @ref-17, replace.*umbrella/s);
  assert.equal(renamed.chips.length,1);
  assert.match(renamed.chips[0],/At the start of @ref-17.*with @subject throughout/s);
  const changedGuide = await page.evaluate(async () => {
    const { S, bfsPiece:piece } = fixture;
    const card = piece.segments[0];
    if (!card.bfs_swap_preset.insertions?.[0]?.includes("@ref-17")) throw Error("Aa text insertion metadata is missing");
    card.prompt += "\n\nA manually written note.";
    S.setAlignedGuide(card, true, {kind:"video", filename:"new-source.mp4"}, piece);
    S.syncTimeline(piece);
    const guideTag = S.getAlignedGuideTag(piece,card);
    const { unwrapTechniques } = await import("/pack/web/creator/technique-syntax.js");
    const text = unwrapTechniques(card.prompt);
    S.removeAlignedGuide(card);
    return {guideTag, text, after:card.prompt, oldIncluded:S.citedPool(card).some(asset => asset.filename === "source.mp4")};
  });
  assert.ok(changedGuide.text.includes("In " + changedGuide.guideTag + ", replace") &&
    changedGuide.text.includes("At the start of " + changedGuide.guideTag + ", identify") &&
    !changedGuide.text.includes("@ref-17"));
  assert.equal(changedGuide.after,"A\n\nA manually written note.");
  assert.equal(changedGuide.oldIncluded,false);
  await page.evaluate(() => { fixture.closeCard(); fixture.closeCard = fixture.openCard(1); });
  await openAa("card");
  await swap.locator('[data-field="person"] select').selectOption("woman");
  await replacement.fill("someone in a green cap");
  assert.match(await read(), /woman.*green cap/s);
  assert.doesNotMatch(await read(), /guide video|throughout the shot/i);
  await close();
  await page.evaluate(() => { fixture.closeCard(); fixture.timeline.close(); });
  console.log("PASS ordinary and BFS card editor Aa buttons share the library, with guide wording and a real scoped cast target for BFS");

  await page.evaluate(async () => {
    const { PreStageBody } = await import("/pack/web/creator/prestage.js");
    const node = {id:17, properties:{},graph:{}};
    const state = fixture.S.parsePreStage(JSON.stringify({arch:"minimax"}));
    state.init = { filename:"fixture-source.png",denoise:0.7 };
    state.refs = [{handle:"ref-1",filename:"fixture-object.png",kind:"image",role:"reference"}];
    state.prompt = "Image. ";
    const stage = new PreStageBody({state,node,nodeId:() => 17,onCommit(){}});
    document.querySelector("main").append(stage.root);
    node.mmcBody = stage;
    stage.editor.prompt.libraryButton.dataset.fixtureAa = "stage";
    fixture.stage = stage;
    fixture.stageNode = node;
  });
  await openAa("stage");
  await choose("object");
  await original.fill("a red lantern");
  await swap.locator(".mmc-swap-target-picker").click();
  assert.equal(await gallery.locator('[data-tag="@init"]').count(), 0);
  await gallery.locator('[data-tag="@ref-1"]').click();
  const image = await read();
  assert.match(image, /source image/i);
  assert.match(image, /red lantern/); assert.match(image, /@ref-1/);
  assert.doesNotMatch(image, /guide video|throughout the shot|original movement/i);
  await insert("text").click();
  await lib.waitFor({state:"detached"});
  assert.equal(await page.evaluate(() => fixture.stage.state.prompt.includes("@ref-1")), true);

  // In edit-first mode the primary reference is the image being edited,
  // even though it still has a citable handle in the editor's main field.
  await page.evaluate(() => {
    const state = fixture.stage.state;
    state.init = null; state.edit_first = true;
    state.refs.push({handle:"ref-2", filename:"replacement.png", kind:"image",role:"reference"});
  });
  await openAa("stage");
  await choose("object");
  await original.fill("a pale vase");
  await swap.locator(".mmc-swap-target-picker").click();
  assert.equal(await gallery.locator('[data-tag="@ref-1"]').count(),0);
  await gallery.locator('[data-tag="@ref-2"]').click();
  const beforeChange = await page.evaluate(() => {
    fixture.stage.state.refs[1].filename = "a-different-file.png";
    return fixture.stage.state.prompt;
  });
  await insert("text").click();
  await swap.locator('[role="status"]').filter({hasText:/Aa/}).waitFor();
  assert.equal(await page.evaluate(() => fixture.stage.state.prompt), beforeChange, "a rebound tag must be reselected");
  await close();

  await page.evaluate(async () => {
    const { openSheet } = await import("/pack/web/creator/sheet.js");
    fixture.sheet = openSheet({node:fixture.stageNode});
  });
  const sheet = page.locator(".mmc-sheet-room");
  await page.waitForFunction(() => fixture.sheet?.cap?.available);
  await sheet.locator('[data-sheet-tab="settings"]').click();
  await sheet.locator(".mmc-sheet-field .mmc-personal-prompt-launch:enabled").first().evaluate(button => {
    button.dataset.fixtureAa = "sheet";
  });
  await openAa("sheet");
  await choose("object"); await original.fill("the hat"); await replacement.fill("a blue scarf");
  const sheetPrompt = await read();
  assert.match(sheetPrompt, /source image/i);
  assert.match(sheetPrompt, /blue scarf/);
  assert.doesNotMatch(sheetPrompt, /guide video|throughout the shot|@ref-1/i);
  await insert("text").click();
  await lib.waitFor({state:"detached"});
  assert.equal(await page.evaluate(text => JSON.stringify(fixture.sheet.state.settings).includes(text),sheetPrompt), true);

  await page.evaluate(async () => {
    fixture.sheet.close();
    const { openLocationSheet } = await import("/pack/web/creator/location-sheet.js");
    openLocationSheet({ node:fixture.stageNode, getPreStageModels:() => ({}) });
  });
  const location = page.locator(".mmc-location-room");
  await location.locator("[data-location-preset-picker]").click();
  await location.locator("[data-location-preset]").first().click();
  const locationField = location.locator("[data-location-view]:visible .mmc-location-input");
  await locationField.evaluate(field => { field.libraryButton.dataset.fixtureAa = "place"; });
  await openAa("place");
  await choose("object");
  await original.fill("the bench"); await replacement.fill("a table");
  const placePrompt = await read();
  assert.match(placePrompt, /source image.*bench.*table/is);
  await insert("chip").click();
  await lib.waitFor({state:"detached"});
  assert.equal(await locationField.evaluate(field => field.value), placePrompt,
    "the view field stores clean English when inserting a visual chip");

  await location.locator("[data-location-video]").check();
  await location.locator(".mmc-location-video .mmc-personal-prompt-launch").evaluate(button => { button.dataset.fixtureAa="clip"; });
  await openAa("clip");
  await choose("object");
  await original.fill("the sign"); await replacement.fill("a streetlamp");
  const videoDirection = await read();
  assert.match(videoDirection, /sign.*streetlamp/s);
  assert.doesNotMatch(videoDirection, /source image|guide video/i, "optional final-clip directions have a different scope");
  await close();
  assert.deepEqual(await page.evaluate(() => fixture.calls.filter(([url]) => /\/run(?:\?|$)|^\/prompt(?:\?|$)/.test(url))), []);
  console.log("PASS H3 Image photo replacement, character and location sheet insertion, final-clip Aa, scoped references, no generation request");
}).catch(error => { console.error(error); process.exitCode = 1; });
