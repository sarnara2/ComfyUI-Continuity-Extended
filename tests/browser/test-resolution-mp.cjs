const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

// Dimensions are the Python canvas resolver's output for these specific
// requests. The displayed MP must describe those axes, including ReDetail's
// doubled output and the still model's area-limited wide canvas.
async function matches(element, width, height) {
  const expected = width + " × " + height + " · " + Number((width * height / 1048576).toFixed(2)) + " MP";
  const actual = await element.textContent();
  assert(actual.includes(expected), actual + " expected " + expected);
}

withTimelinePage(async page => {
  await page.evaluate(() => {
    const { Timeline, S } = window.fixture;
    const timeline = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", aspect: "1:1",
      aspect_source: "pill", short_edge: 512, sample_edge: 768, upscale: "direct", refine_steps: 5,
      segments: [{ prompt: "Fixture A", duration_s: 5 }, { prompt: "Fixture B", duration_s: 5 }] }));
    const view = new Timeline({ timeline, onCommit: () => {} }, () => {});
    Object.assign(window.fixture, { timeline, view });
    view.mount();
    window.savedTimeline = () => S.serializeTimeline(timeline);
  });
  const pill = page.locator(".mmc-tl-canvas"), modal = page.locator(".mmc-tl-canvas-dialog");
  const size = modal.locator(".mmc-slider-read").first();
  const onePass = modal.locator(".mmc-opt").filter({ hasText: "원패스" });
  const redetail = modal.locator(".mmc-opt").filter({ hasText: /ReDetail/i });
  const original = await page.evaluate(() => savedTimeline());
  await matches(pill, 512, 512);
  await pill.click();
  await matches(size, 512, 512);
  assert((await onePass.textContent()).includes("0.25 MP"));
  assert((await redetail.textContent()).includes("1 MP"));
  await modal.locator(".mmc-close").click();
  assert.equal(await page.evaluate(() => savedTimeline()), original);
  await pill.click();
  await redetail.click();
  await matches(size, 1024, 1024);
  await matches(pill, 1024, 1024);
  assert.equal(await page.evaluate(() => fixture.timeline.upscale), "redetail");
  await modal.getByRole("radio", { name: "16:9", exact: true }).click();
  await matches(size, 1792, 1024);
  await matches(pill, 1792, 1024);
  await modal.locator("input[type=range]").first().press("ArrowRight");
  await matches(size, 1856, 1088);
  await matches(pill, 1856, 1088);
  await modal.locator(".mmc-close").click();
  const finished = await page.evaluate(() => savedTimeline());
  await pill.click();
  await matches(size, 1856, 1088);
  assert.equal(await page.evaluate(() => savedTimeline()), finished);
  await onePass.click();
  await matches(size, 928, 544);
  await matches(pill, 928, 544);
  assert.equal(await page.evaluate(() => fixture.timeline.upscale), "direct");
  await modal.locator(".mmc-close").click();
  await page.evaluate(() => {
    const { S, Timeline, view } = window.fixture;
    view.close();
    const timeline = S.parseTimeline(JSON.stringify({ family: "ltx25", render: "single", aspect: "1:1",
      aspect_source: "pill", short_edge: 768, sample_edge: 512, upscale: "two_pass",
      segments: [{ prompt: "Preserve this shot", duration_s: 4 }] }));
    const replacement = new Timeline({ timeline, onCommit() {} }, () => {});
    Object.assign(window.fixture, { view: replacement, timeline });
    replacement.mount();
    window.savedTimeline = () => S.serializeTimeline(timeline);
  });
  const ltx = await page.evaluate(() => savedTimeline());
  await matches(pill, 1024, 1024);
  await pill.click();
  await matches(size, 1024, 1024);
  const latent = modal.locator(".mmc-opt").filter({hasText:"2패스"});
  await matches(latent, 1024, 1024);
  await modal.locator(".mmc-close").click();
  assert.equal(await page.evaluate(() => savedTimeline()), ltx);
  await pill.click();
  await modal.locator(".mmc-opt").filter({hasText: "다이렉트"}).click();
  await matches(size, 768, 768);
  await matches(pill, 768, 768);
  assert.equal(await latent.getAttribute("aria-checked"), "false");
  await matches(latent, 1024, 1024);
  await modal.locator(".mmc-close").click();
  await page.evaluate(async () => {
    window.fixture.view.close();
    const { S } = window.fixture;
    const { PreStageBody } = await import("/pack/web/creator/prestage.js");
    const state = S.parsePreStage(JSON.stringify({ arch: "minimax", aspect: "16:9", short_edge: 1024,
      prompt: "Keep my still settings", sampling: { steps: 6 } }));
    const body = new PreStageBody({ state, node: { id: 17, graph: {}, properties: {} }, nodeId: () => 17,
      onCommit() {} });
    document.body.append(body.root);
    window.fixture.stage = body;
    window.savedStill = () => S.serializePreStage(body.state);
  });
  const res = page.locator(".mmc-pills .mmc-pill").filter({hasText: /\d+p.*MP/});
  const pop = page.locator(".mmc-pop.mmc-slider");
  const still = await page.evaluate(() => savedStill());
  await matches(res, 1824, 1024);
  await res.click();
  await matches(pop.locator(".mmc-slider-read"), 1824, 1024);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => savedStill()), still);
  await res.click();
  const slider = pop.locator("input[type=range]");
  await slider.press("ArrowRight");
  await matches(pop.locator(".mmc-slider-read"), 1888, 1056);
  await matches(res, 1888, 1056);
  await slider.press("End");
  await matches(pop.locator(".mmc-slider-read"), 6112, 3424);
  await page.keyboard.press("Escape");
  await page.locator(".mmc-pills .mmc-pill").filter({hasText: /^16:9$/}).click();
  await page.locator(".mmc-aspect-flip .mmc-flip-opt").last().click();
  await page.locator(".mmc-aspect-grid").getByRole("radio",{name:"9:16",exact:true}).click();
  await matches(res, 3424, 6112);
  const final = await page.evaluate(() => JSON.parse(savedStill()));
  assert.equal(final.sampling.steps, 6);
  assert.equal(final.prompt, "Keep my still settings");
  await page.evaluate(() => {
    const { stage, S } = window.fixture;
    stage.setState(S.parsePreStage(JSON.stringify({ ...JSON.parse(savedStill()), short_edge: 1017 })));
  });
  const offGrid = await page.evaluate(() => savedStill());
  await res.click();
  assert.equal(await pop.locator(".mmc-edge").textContent(), "1017");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => savedStill()), offGrid, "Opening changed a saved off-grid edge");
  console.log("PASS H3 direct/ReDetail, LTX trained 2×, PreStage area cap, ratio, slider and off-grid saved settings.");
}).catch(error => { console.error(error); process.exitCode = 1; });
