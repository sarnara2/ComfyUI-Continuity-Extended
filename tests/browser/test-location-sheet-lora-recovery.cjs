// Exercise the real modal and the project snapshot boundary, with an in-memory LoRA chooser.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");
const sourceRoot = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH, headless: true });
  try {
    const page = await browser.newPage();
    await mountOfflineModules(page, { sourceRoot, html: "<!doctype html><body></body>" });
    await page.route("**/web/creator/sheet-image-loras.js", route => route.fulfill({
      contentType: "text/javascript",
      body: "export async function openSheetLoras({rows,onChange}) { window.initialRows = rows; onChange(window.nextRows); }",
    }));
    await page.evaluate(async () => {
      const { api } = await import("/scripts/api.js");
      const { parsePreStage } = await import("/web/creator/state.js");
      const { openLocationSheet } = await import("/web/creator/location-sheet.js");
      const { capturePreStageSnapshot, restorePreStageSnapshot } = await import("/web/creator/prestage-snapshot.js");
      const { hasProjectWork } = await import("/web/creator/project-snapshot.js");
      window.stateHasWork = saved => hasProjectWork({ prestage: saved });
      api.user = "editor A";
      api.fetchApi = async () => Response.json({ available:true, video_available:true, image_defaults:{megapixels:8,steps:12} });
      const node = { id: 1, graph:{}, properties:{}, mmcBody: {
        state: parsePreStage("{}"),
        setState(state) { this.state = state; },
        commitSheet() { window.saved = capturePreStageSnapshot(node); },
      }};
      window.node = node;
      window.capture = () => capturePreStageSnapshot(node);
      window.restore = snapshot => restorePreStageSnapshot(node, snapshot, 7);
      window.setUser = user => { api.user = user; };
      window.open = id => { window.locationRoom = openLocationSheet({ node, project: { session:{ current:{ id } } } }); };
      window.blank = capturePreStageSnapshot(node);
      window.open("project-A");
    });
    const manager = page.locator("[data-location-loras]");
    const mp = page.locator("[data-location-megapixels]");
    const steps = page.locator("[data-location-steps]");
    assert.equal(await mp.inputValue(),"8");
    assert.equal(await steps.inputValue(),"12");
    await mp.selectOption("4");
    assert.equal(await page.evaluate(() => stateHasWork(saved)), true);
    assert.deepEqual(await page.evaluate(() => JSON.parse(saved).locationImageSettings[JSON.stringify("editor A")]),{megapixels:4});
    await steps.fill("6");
    const seed = page.locator(".mmc-sheet-seed-input");
    const random = page.locator('[data-sheet-seed-mode="random"]');
    assert.equal(await random.getAttribute("aria-pressed"),"true");
    await page.locator('[data-sheet-seed-mode="fixed"]').click();
    await seed.fill("987");
    const files = page.locator("[data-location-lora-files]");
    const rows = [{name:"image/moon.safetensors",strength:0.65,enabled:true,triggers:["moonlight"]},
      {name:"image/stone.safetensors",strength:0,enabled:false}];
    await page.evaluate(rows => { window.nextRows = rows; }, rows);
    await manager.click();
    await files.getByText("0.65").waitFor();
    const saved = await page.evaluate(() => saved);
    const pristine = await page.evaluate(() => blank);
    assert.equal(JSON.parse(pristine).locationLoras, undefined);
    assert.equal(await page.evaluate(() => stateHasWork(saved)), true);
    assert.equal(JSON.parse(saved).sheet, undefined);
    assert.deepEqual(JSON.parse(saved).locationLoras[JSON.stringify("editor A")], rows);
    await page.evaluate(() => { locationRoom.close(); restore(blank); open("project-B"); });
    assert.equal(await mp.inputValue(),"8");
    assert.equal(await steps.inputValue(),"12");
    assert.equal(await random.getAttribute("aria-pressed"),"true");
    assert.equal(await files.textContent(), "");
    await page.evaluate(() => { locationRoom.close(); restore(saved); open("project-A"); });
    assert.equal(await mp.inputValue(),"4");
    assert.equal(await steps.inputValue(),"6");
    assert.equal(await seed.inputValue(),"987");
    await files.getByText("0.65").waitFor();
    await page.evaluate(() => { locationRoom.close(); setUser("editor B"); open("project-A"); });
    assert.equal(await mp.inputValue(),"8");
    assert.equal(await steps.inputValue(),"12");
    assert.equal(await random.getAttribute("aria-pressed"),"true");
    assert.equal(await files.textContent(), "");
    await page.evaluate(() => { locationRoom.close(); setUser("editor A"); open("project-A"); window.nextRows=[]; });
    await manager.click();
    await files.waitFor({ state:"hidden" });
    assert.deepEqual(await page.evaluate(() => initialRows), rows);
    assert.equal(JSON.parse(await page.evaluate(() => capture())).locationLoras, undefined);
    assert.equal(JSON.parse(saved).locationLoras[JSON.stringify("editor A")][0].strength, 0.65);
    await page.evaluate(() => { locationRoom.close(); restore(blank); });
    assert.equal(await page.evaluate(() => node.properties.continuity_location_loras), undefined);
    console.log("PASS location LoRA save/reload, version restoration, independent user/project, empty and legacy snapshots.");
  } finally { await browser.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
