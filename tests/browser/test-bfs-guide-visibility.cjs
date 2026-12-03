// Keep a bound BFS video visible in both inspectors without adding an ordinary model tag.
const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  page.setDefaultTimeout(8000);
  const expected = "detailed_description:\nReplace the person in the guide video with <Subject 1>.";
  await page.evaluate(expected => {
    const { S, Timeline } = fixture;
    const timeline = S.parseTimeline(JSON.stringify({ family:"h3", render:"chained",
      assets:[
        { handle:"castref-1", kind:"image", role:"reference", filename:"portrait.png", reference_owner:"cast" },
        { handle:"ref-1", kind:"video", role:"reference", filename:"guide.mp4", reference_owner:"project" },
      ],
      subjects:[{ handle:"subject", takes:"person", from:["castref-1"] }],
      segments:[{card_id:"guided", prompt:"", duration_s:5}, {card_id:"ordinary", prompt:"A room.", duration_s:5}],
    }));
    S.setAlignedGuide(timeline.segments[0], true, timeline.assets.find(file => file.handle === "ref-1"), timeline);
    const view = new Timeline({ timeline, onCommit(){} }, () => {});
    Object.assign(fixture,{view,timeline,requests:[],backend:"legacy",clipboard:[],subjectOrdinal:1});
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
      writeText(value) { fixture.clipboard.push(value); return Promise.resolve(); },
    }});
    window.__continuityApi = (url, options) => {
      if (url !== "/continuity/compiled_prompt") return;
      const request = JSON.parse(options.body);
      fixture.requests.push(request);
      const guide = request.creator_data.segments[request.card]?.aligned_guide?.asset;
      const subject = request.creator_data.subjects?.[0]?.handle;
      const modelSubject = `<Subject ${fixture.subjectOrdinal}>`;
      if (fixture.backend === "error") return Response.json({problem:"Cannot read the fixture video."});
      const pass = {
        mode:guide ? "REF2VA" : "T2VA",
        prompt:guide ? expected.replace("<Subject 1>",modelSubject) : "detailed_description:\nA room.",
        tags:guide ? [{label:modelSubject, handles:[subject], assets:[]}] : [],
      };
      if (fixture.backend === "current") pass.aligned_guide = guide
        ? {...guide, role:"guide", track:"picture", start_frame:0} : null;
      const passes = [{skipped:true},{skipped:true}];
      passes[request.card] = pass;
      return Response.json({passes,cards:{0:0,1:1}});
    };
    view.mount(); view.edit(0);
  },expected);
  const guideRow = page.locator(".mmc-editor-bfs-guide:visible");
  const promptButton = page.getByRole("button",{name:"모델이 읽는 문장",exact:true}).last();
  const compiled = page.locator(".mmc-final-prompt");
  const compiledGuide = compiled.locator(".mmc-final-guide");
  const prepared = page.locator(".mmc-prepared-dialog");
  assert.equal(await guideRow.locator(".mmc-asset-handle").innerText(),"@ref-1");
  assert.match(await guideRow.innerText(),/BFS 가이드/);
  assert.match(await guideRow.innerText(),/guide\.mp4/);
  const referenceSection = page.locator(".mmc-editor-references").filter({has:page.locator(".mmc-editor-bfs-guide")});
  assert.match(await referenceSection.innerText(),/출연진 1명 · 참조 0개/);

  for (const [tag, subject, mode, ordinal] of [
    ["ref-1","subject","legacy",1],
    ["ref-2","subject_2","legacy",2],
    ["ref-3","actor_main","current",1],
    ["ref-17","subject_4","current",2],
  ]) {
    await page.evaluate(({ tag, subject, mode, ordinal }) => {
      const { S, view, timeline } = fixture, card = timeline.segments[0];
      const file = timeline.assets.find(asset => asset.filename === "guide.mp4");
      const actor = timeline.subjects[0];
      if (file.handle !== tag || actor.handle !== subject) {
        view.editors.get(view.segmentEditors.get("guided"))();
        if (file.handle !== tag) S.renameProjectReference(timeline,file,tag);
        if (actor.handle !== subject) {
          S.renameSubjectCitations([timeline,...timeline.segments],actor.handle,subject);
          actor.handle = subject;
        }
        view.commitGuideChange(card); view.edit(0);
      }
      fixture.backend = mode;
      fixture.subjectOrdinal = ordinal;
    },{ tag, subject, mode, ordinal });
    assert.equal(await guideRow.locator(".mmc-asset-handle").innerText(),"@" + tag);
    assert.match(await referenceSection.innerText(),new RegExp("@" + subject + "\\b"));
    const modelSubject = `<Subject ${ordinal}>`;
    await promptButton.click();
    await compiled.getByRole("button",{name:"실제 참조 자료",exact:true}).waitFor({state:"visible"});
    await compiledGuide.waitFor({state:"visible"});
    assert.match(await compiledGuide.innerText(),new RegExp("@" + tag + "\\b"));
    assert.ok((await compiled.locator(".mmc-final-prompt-doc").textContent()).includes("the guide video with " + modelSubject));
    assert.doesNotMatch(await compiled.locator(".mmc-final-prompt-doc").textContent(),/@ref-\d+|<Video 1>/);
    const alias = compiled.locator(".mmc-final-prompt-doc .mmc-compiled-guide-alias");
    assert.deepEqual(await alias.evaluate(node => ({
      previousText: node.previousSibling?.textContent,
      label: getComputedStyle(node,"::before").content,
      focusable: node.tabIndex >= 0,
    })), {previousText:"\nReplace the person in the guide video",label:JSON.stringify("@" + tag),focusable:false});
    await compiled.locator(`[data-model-tag="${modelSubject}"]`).press("Enter");
    const subjectPreview = page.locator(".mmc-compiled-tag-details");
    await subjectPreview.waitFor({state:"visible"});
    assert.deepEqual(await subjectPreview.locator(".mmc-compiled-tag-handle").allTextContents(),["@" + subject]);
    await page.keyboard.press("Escape");
    await subjectPreview.waitFor({state:"hidden"});
    await compiled.getByRole("button",{name:"프롬프트 복사",exact:true}).click();
    assert.equal(await page.evaluate(() => fixture.clipboard.at(-1)),expected.replace("<Subject 1>",modelSubject));
    await compiled.getByRole("button",{name:"실제 참조 자료",exact:true}).click();
    await prepared.locator('[data-input-role="aligned-guide"]').getByText("BFS 가이드",{exact:true}).waitFor({state:"visible"});
    assert.match(await prepared.innerText(),new RegExp("@" + tag + "\\b"));
    assert.doesNotMatch(await prepared.innerText(),/<Video 1>/);
    await page.keyboard.press("Escape");
    await prepared.waitFor({state:"hidden"});
    await page.keyboard.press("Escape");
    await compiled.waitFor({state:"hidden"});
  }
  await page.evaluate(() => {
    fixture.backend = "error";
  });
  await promptButton.click();
  await compiled.getByText("Cannot read the fixture video.",{exact:true}).waitFor({state:"visible"});
  assert.equal(await compiledGuide.isVisible(),false);
  assert.equal(await compiled.locator(".mmc-compiled-guide-alias").count(),0);
  await page.keyboard.press("Escape");
  await compiled.waitFor({state:"hidden"});
  await page.evaluate(() => {
    const {view,timeline,S} = fixture;
    fixture.backend = "current";
    const activeEditor = view.segmentEditors.get("guided");
    view.editors.get(activeEditor)();
    S.setAlignedGuide(timeline.segments[0],false);
    view.commitGuideChange(timeline.segments[0]);
    view.edit(0);
  });
  assert.equal(await guideRow.count(),0);
  await promptButton.click();
  await page.waitForFunction(() => document.querySelector(".mmc-final-prompt-doc")?.textContent.includes("A room."));
  assert.equal(await compiledGuide.isVisible(),false);
  assert.equal(await compiled.locator(".mmc-compiled-guide-alias").count(),0);
  console.log("PASS four guide tags and cast aliases across segment, both model inspectors, old/new API, literal clipboard, errors and disable");
}).catch(error => { console.error(error); process.exitCode = 1; });
