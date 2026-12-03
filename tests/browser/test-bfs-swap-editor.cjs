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
  console.log("PASS real timeline card editor, BFS-only toolbar and spoken-language shortcuts, cancel, nested dialogue draft, explicit replacement and save");
}).catch(error => {console.error(error);process.exitCode=1;});
