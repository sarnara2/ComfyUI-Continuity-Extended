// Exercise the actual receiving rooms without a ComfyUI server, uploads or generation.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

async function test() {
  const sourceRoot = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH, headless: true });
  try {
    const page = await browser.newPage();
    await mountOfflineModules(page, { sourceRoot, html: "<!doctype html><body></body>" });
    const samples = await page.evaluate(() => [[3840, 2160], [1500, 3200], [120, 90]].map(([width,height]) => {
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      return canvas.toDataURL().split(",")[1];
    }));
    await page.route(url => /\/(view|thumb|references)$/.test(url.pathname), route => {
      const url = new URL(route.request().url());
      const sample = url.pathname.endsWith("/thumb") ? 2 : url.search.includes("-new.png") ? 1 : 0;
      return route.fulfill({ contentType: "image/png", body: Buffer.from(samples[sample], "base64") });
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.evaluate(async () => {
      const { PreStageBody } = await import("/web/creator/prestage.js");
      const { parsePreStage } = await import("/web/creator/state.js");
      const { api } = await import("/scripts/api.js");
      (await import("/web/creator/styles.js")).installStyles();
      window.requests = [];
      api.fetchApi = async (url) => {
        requests.push(url);
        return Response.json({ available: true, video_available: true });
      };
      window.project = { session: { current: { id: "project-A" } } };
      window.node = { id: 17, graph: {}, properties: {} };
      window.stage = new PreStageBody({ state: parsePreStage("{}"), node, nodeId: () => node.id, onCommit() {} });
      node.mmcBody = stage;
      document.body.append(stage.root);
      window.prepare = target => stage.prepareFrameDestination(target, project);
    });
    for (const target of ["sheet", "location"]) {
      const old = target + "-first.png";
      const replacement = target + "-new.png";
      assert.deepEqual(await page.evaluate(async target => {
        const dest = await prepare(target);
        return [dest.previous, dest.ready(), !!document.querySelector('[role="dialog"]')];
      }, target), ["", true, false]);
      assert.deepEqual(await page.evaluate(async ({ target, old }) => {
        const dest = await prepare(target);
        const el = dest.apply(old);
        return [el?.isConnected, el?.querySelector("img")?.getAttribute("src")?.includes(old)];
      }, { target, old }), [true, true]);
      assert.equal(await page.evaluate(async target => (await prepare(target)).previous, target), old);
      const dialog = page.locator(target === "sheet" ? ".mmc-sheet-room" : ".mmc-location-room");
      for (const [width,height] of [[1920,1080],[390,680]]) {
        await page.setViewportSize({width,height});
        const bounds = await dialog.boundingBox();
        assert(bounds.x >= 0 && bounds.y >= 0 && width-bounds.width <= 25 && height-bounds.height <= 25);
        const tabs = dialog.locator(target === "sheet" ? "[data-sheet-tab]" : ".mmc-location-nav button");
        for (let i = 0; i < await tabs.count(); i++) {
          await tabs.nth(i).click();
          assert.deepEqual(await dialog.boundingBox(), bounds);
        }
        await tabs.first().click();
        const photo = dialog.locator(target === "sheet" ? ".mmc-sheet-photo-preview img" : "[data-location-source] img");
        assert.deepEqual(await photo.evaluate(async img => {
          await img.decode();
          const a=img.getBoundingClientRect(), b=img.parentElement.getBoundingClientRect();
          return [img.naturalWidth, img.naturalHeight, getComputedStyle(img).objectFit, a.width<=b.width+1 && a.height<=b.height+1];
        }), [3840,2160,"contain",true]);
      }
      await page.evaluate(async target => {
        window.previousDestination = await prepare(target);
        project.session.current.id = "project-B";
      }, target);
      assert.equal(await page.evaluate(() => !!previousDestination.apply("wrong-project.png")), false);
      await page.evaluate(() => { project.session.current.id = "project-A"; });
      const applied = await page.evaluate(async ({ target, replacement }) => {
        const dest = await prepare(target);
        const el = dest.apply(replacement);
        const result = [el?.isConnected, el?.querySelector("img")?.getAttribute("src")?.includes(replacement),
          previousDestination.ready(), (await prepare(target)).previous, stage.state.init?.filename || null];
        stage.closeSheetRoom();
        return result;
      }, { target, replacement });
      assert.deepEqual(applied, [true, true, false, replacement, null]);
    }
    assert.equal(await page.evaluate(async () => {
      node.properties.continuity_sheet.queued = [{}];
      return (await prepare("sheet")).ready();
    }), false);
    assert.equal(await page.evaluate(() => requests.some(url => /\/run$|\/upload|^\/prompt$/.test(url))), false);
    assert.deepEqual(errors, []);
    console.log("PASS both extracted-frame inputs, queue and project guards; 4K source, all tabs same viewport-fit bounds on desktop and mobile; no submission.");
  } finally { await browser.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
