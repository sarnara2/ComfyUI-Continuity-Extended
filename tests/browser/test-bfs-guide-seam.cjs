const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  await page.emulateMedia({ reducedMotion:"no-preference" });
  await page.evaluate(async () => {
    const animate = Element.prototype.animate;
    window.fixture.motion = [];
    Element.prototype.animate = function (frames, options) {
      const owner = this.matches(".mmc-seam-options-content") ? "seam-controls"
        : this.matches(".mmc-tl-seam-settings,[data-seam-badge],.mmc-aligned-guide-controls") ? "card-controls"
        : options.id;
      if (owner) window.fixture.motion.push(owner);
      return animate.call(this,frames,options);
    };
    const { Timeline, S, i18n } = window.fixture;
    const { noteSettings } = await import("/pack/web/creator/api.js");
    noteSettings({ ui_locale: "en", timeline_header_visibility: "always", timeline_card_density: "expanded" });
    i18n.setUiLocale("en");
    const card = (id, guide, more = {}) => ({ card_id: id, prompt: id, duration_s: 5,
      ...(guide && { aligned_guide: { enabled: true, asset: { filename: id + ".mp4", kind: "video" } } }), ...more });
    const timeline = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", segments: [
      card("one", true), card("two", true, { continue: true, feather: 22, continue_audio: true }),
      card("three", false, { continue: true, feather: 22 }), card("four", false),
    ] }));
    const view = new Timeline({ timeline, onCommit() {}, queueAction() { throw Error("No real generation"); } }, () => {});
    Object.assign(window.fixture, { view, timeline });
    view.mount();
  });
  const seam = (index, scope = "video") => page.locator(`button[data-seam-index="${index}"][data-seam-scope="${scope}"]`);
  const dialog = page.locator(".mmc-seam-options-content");
  const close = () => page.locator(".mmc-seam-options .mmc-close").click();
  assert.equal(await page.evaluate(() => window.fixture.motion.includes("card-controls")), false);
  assert.match(await seam(0).textContent(), /BFS/);
  assert.match(await seam(1).textContent(), /BFS.*22/);
  assert.doesNotMatch(await seam(2).textContent(), /BFS/);
  await seam(1).click();
  await dialog.locator('[data-seam-option="guide_head"] [data-choice="5"]').click();
  const motion = await page.evaluate(() => window.fixture.motion.slice());
  assert.ok(motion.includes("seam-controls") && motion.includes("card-controls") && motion.includes("mmc-overlay-enter"),motion.join(","));
  assert.equal(await dialog.locator('[data-choice="5"]').getAttribute("aria-pressed"), "true");
  await close();
  assert.ok(await page.evaluate(() => window.fixture.motion.includes("mmc-overlay-exit")));
  assert.match(await seam(1).textContent(), /BFS.*5/);
  await seam(1,"audio").click();
  assert.equal(await dialog.locator('[data-seam-option="continue_audio"] [data-choice="true"]').getAttribute("aria-pressed"),"true");
  await dialog.locator('[data-seam-option="seam_audio_frames"] [data-choice="true"]').click();
  await dialog.locator('input[type="range"]').fill("27");
  await dialog.locator('input[type="range"]').dispatchEvent("change");
  await close();
  await seam(2).click();
  await page.locator(".mmc-guide-mode-switch").click();
  await page.locator('[data-guide-mode="bfs"]').click();
  assert.match(await dialog.innerText(), /BFS.*22/);
  await page.locator(".mmc-guide-mode-switch").click();
  await page.locator('[data-guide-mode="normal"]').click();
  assert.equal(await dialog.locator('[data-seam-basic="bfs"]').count(), 0);
  await page.locator(".mmc-guide-mode-switch").click();
  await page.locator('[data-guide-mode="bfs"]').click();
  await close();
  assert.match(await seam(2).textContent(), /BFS.*22/);
  const result = await page.evaluate(() => {
    const { S,timeline } = window.fixture;
    const round = S.parseTimeline(S.serializeTimeline(timeline));
    const [a,b,c] = round.segments;
    const windows = S.passWindows(round);
    const agreed = [S.alignedGuideSeam(round,1)?.frames,S.alignedGuideSeam(round,2)?.frames];
    const previous = { ...c.guide_seam };
    a.aligned_guide.enabled = false;
    const reset = S.alignedGuideSeam(round,1)?.frames;
    b.aligned_guide.enabled = false;
    const stale = S.alignedGuideSeam(round,2);
    return { agreed, previous, reset, stale, audio:b.continue_audio, audioWindow:b.seam_audio_frames, blend:b.feather,
      sameLength: windows[0].frames === windows[1].frames && windows[1].frames === windows[2].frames,
      pre: windows[1].sampled - windows[1].frames, next: windows[2].sampled - windows[2].frames };
  });
  assert.deepEqual(result, {agreed:[5,22], previous:{source:"two",mode:"bfs"},reset:0,stale:null,
    audio:true,audioWindow:27,blend:22,sameLength:true,pre:17,next:34});
  await page.evaluate(() => {
    const { timeline,view } = window.fixture;
    const [first,second] = timeline.segments;
    first.hold = true;
    first.take = {filename:"short.mp4",duration_s:5,trim:{start:0.25,end:0.56}};
    delete second.aligned_guide.head_frames;
    view.renderStrip();
  });
  assert.match(await seam(1).textContent(), /BFS.*5/);
  await seam(1).click();
  assert.equal(await dialog.locator('[data-choice="22"]').getAttribute("aria-pressed"),"true");
  assert.match(await dialog.locator(".mmc-seam-inline-hint").textContent(), /22.*5/);
  await dialog.locator('[data-choice="0"]').click();
  assert.equal(await dialog.locator('[data-choice="0"]').getAttribute("aria-pressed"),"true");
  const hint = await page.evaluate(() => window.fixture.i18n.t("This shot starts fresh without carrying over any previous frames."));
  assert.equal(await dialog.locator(".mmc-seam-inline-hint").textContent(),hint);
  await close();
  const audio = await page.evaluate(() => {
    const { S,timeline } = window.fixture;
    const [first,second,third] = timeline.segments;
    second.continue = false;
    second.aligned_guide.head_frames = 39;
    S.setSeamPreference(second,"audio_frames",27);
    third.continue_audio = true;
    third.continue_from = 1;
    const payload = JSON.parse(S.serializeTimelineForGeneration(timeline));
    return [payload.segments[1].continue ?? false,payload.segments[1].seam_audio_frames,
      payload.segments[2].continue_from, S.alignedGuideSeam(timeline,2).source.card_id];
  });
  assert.deepEqual(audio, [false,27,1,"two"]);
  await page.emulateMedia({ reducedMotion:"reduce" });
  await page.evaluate(() => { window.fixture.motion.length=0; });
  await seam(1).click();
  await dialog.locator('[data-choice="22"]').click();
  await close();
  const reduced = await page.evaluate(() => window.fixture.motion.filter(name =>
    ["seam-controls","card-controls","mmc-overlay-enter","mmc-overlay-exit"].includes(name)));
  assert.deepEqual(reduced, []);
  console.log("PASS BFS start, requested/effective head, audio toggle, audio window and donor, mode changes, persistence, duration, stale edges, targeted motion and reduced motion");
}).catch(e => {console.error(e);process.exitCode=1;});
