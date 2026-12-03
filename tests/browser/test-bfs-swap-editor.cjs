const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  await page.evaluate(() => {
    const { S, Timeline } = fixture;
    const project = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained",
      assets: [{ role:"reference", kind:"image", filename:"portrait.png", handle:"ref-1" }],
      subjects: [{ handle:"subject", takes:"person", from:["ref-1"] }],
      segments: [{ card_id:"guided", prompt:"", duration_s:5 }, { card_id:"normal", prompt:"A quiet room.", duration_s:4 }] }));
    S.setAlignedGuide(project.segments[0], true, { kind:"video", filename:"guide.mp4" }, project);
    const view = new Timeline({ timeline:project, onCommit(){}, onPromptCommit(){ fixture.saved++; } }, () => {});
    Object.assign(fixture,{ view, project, saved:0 });
    view.mount(); view.edit(0);
  });
  const text = () => page.evaluate(() => fixture.project.segments[0].prompt);
  const source = await text();
  const guideTag = await page.evaluate(() => fixture.S.getAlignedGuideTag(fixture.project, fixture.project.segments[0]));
  assert.match(guideTag, /^@ref-\d+$/);
  assert.notEqual(guideTag,"@ref-1", "the original portrait keeps its tag");
  assert.ok(source.includes("in " + guideTag + " with @subject."));
  const editorHandles = await page.evaluate(() => Array.from(fixture.view.segmentEditors.get("guided").prompt.root.querySelectorAll(".mmc-ref"), chip => [chip.dataset.handle,chip.classList.contains("mmc-ref-missing")]));
  assert.deepEqual(editorHandles,[[guideTag.slice(1),false],["subject",false]]);
  const guide = page.locator(".mmc-editor-references .mmc-editor-bfs-guide");
  const guideContents = () => guide.locator(".mmc-asset-handle, .mmc-asset-role, .mmc-editor-bfs-filename").allTextContents();
  assert.deepEqual(await guideContents(), [guideTag,"BFS 가이드","guide.mp4"]);
  assert.equal(await guide.getByRole("button").count(), 1, "the dedicated row only previews");
  const guideThumb = guide.getByRole("button", {name:/참조 미리보기.*guide\.mp4/});
  assert.match(await guideThumb.locator("img").getAttribute("src"), /guide\.mp4/);
  const beforePreview = await page.evaluate(() => fixture.S.serializeTimeline(fixture.project));
  await guideThumb.click();
  const guidePreview = page.getByRole("dialog", {name:"BFS 가이드",exact:true});
  await guidePreview.waitFor({state:"visible"});
  assert.match(await guidePreview.locator(".mmc-reference-preview-name").textContent(), /guide\.mp4/);
  await guidePreview.getByRole("button",{name:"닫기",exact:true}).click();
  assert.equal(await page.evaluate(() => fixture.S.serializeTimeline(fixture.project)), beforePreview);
  const direct = page.locator("[data-bfs-swap-open]:visible");
  await direct.click();
  const modal = page.locator(".mmc-swap-room");
  const draft = modal.locator('[data-field="person"] select');
  assert.deepEqual(await modal.locator(".mmc-swap-english .mmc-ref").allTextContents(), [guideTag,"@subject"]);
  await draft.selectOption("woman");
  await modal.getByRole("button",{name:"취소",exact:true}).click();
  assert.equal(await text(), source);
  await page.locator("[data-dialogue-open]:visible").click();
  const dialogue = page.locator(".mmc-dialogue-dialog");
  const adjacent = dialogue.locator(".mmc-dialogue-swap-language");
  assert.equal(await adjacent.locator("select").count(), 1);
  const words = dialogue.locator(".mmc-dialogue-words");
  await words.fill("Keep this unsaved line.");
  await adjacent.getByRole("button",{name:"교체 프리셋"}).click();
  await draft.selectOption("man");
  await modal.locator(".mmc-swap-apply").click();
  await modal.waitFor({state:"hidden"});
  assert.match(await text(), /identify the man\./i);
  assert.equal(await words.evaluate(node => node.value),"Keep this unsaved line.");
  const applyDialogue = dialogue.locator("[data-dialogue-apply]");
  await applyDialogue.click();
  await dialogue.waitFor({state:"hidden"});
  assert.match(await text(), /Keep this unsaved line/);
  assert.match(await text(), /Replace that person with @subject/);
  assert.equal(await page.evaluate(() => fixture.saved >= 2), true);
  await direct.click();
  await draft.selectOption("woman");
  await modal.locator(".mmc-swap-apply").click();
  assert.match(await text(), /identify the woman\./i);
  assert.match(await text(), /Keep this unsaved line/);
  assert.equal((await text()).match(/Replace that person with @subject/g).length,1);
  await page.evaluate(() => {
    const { S, view, project } = fixture;
    const card = project.segments[0], handle = S.getAlignedGuideTag(project, card).slice(1);
    const row = project.assets.find(asset => asset.handle === handle);
    S.renameProjectReference(project, row, "ref-17");
    view.commitGuideChange(card);
  });
  assert.deepEqual(await guideContents(), ["@ref-17","BFS 가이드","guide.mp4"]);
  await page.evaluate(() => {
    const { S, view, project } = fixture;
    const card = project.segments[0];
    S.setAlignedGuide(card, true, {kind:"video",filename:"replacement-guide.mp4"}, project);
    view.commitGuideChange(card);
  });
  assert.equal(await guide.locator(".mmc-editor-bfs-filename").textContent(),"replacement-guide.mp4");
  await page.evaluate(() => {
    const { S, view, project } = fixture;
    const card = project.segments[0];
    S.setAlignedGuide(card, false); view.commitGuideChange(card);
  });
  assert.equal(await guide.count(),0);
  await page.evaluate(() => {
    const ed = fixture.view.segmentEditors.get("guided");
    fixture.view.editors.get(ed)(); fixture.view.edit(1);
  });
  assert.equal(await page.locator("[data-bfs-swap-open]:visible").count(),0);
  await page.locator("[data-dialogue-open]:visible").click();
  assert.equal(await dialogue.locator("[data-bfs-dialogue-swap]").count(),0);
  await dialogue.locator(".mmc-close").click();
  await page.evaluate(() => {
    const {view, project, S} = fixture, card = project.segments[1], editor = view.segmentEditors.get("normal");
    editor.prompt.setValue(""); editor.sectionEditor.inputBody("");
    view.editors.get(editor)();
    S.setAlignedGuide(card, true, {kind:"video",filename:"new-guide.mp4"}, project);
    view.commitGuideChange(card); view.edit(1);
    if (editor.prompt.getValue() !== card.prompt || !card.prompt.includes("@subject")) throw Error("Cached BFS editor did not pick up the new default");
    view.editors.get(editor)();
    S.setAlignedGuide(card, false); view.commitGuideChange(card); view.edit(1);
    if (editor.prompt.getValue() !== "" || card.prompt !== "") throw Error("Cached editor retained a suspended BFS instruction");
  });
  console.log("PASS timeline editor guide row, read-only preview, rename, replace, disable, BFS toolbar, nested dialogue draft and save");
}).catch(error => {console.error(error);process.exitCode=1;});
