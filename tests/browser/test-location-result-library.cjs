// Exercise the real Results tab with multiple saved runs and no active node draft.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

async function test() {
  const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH, headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await mountOfflineModules(page, { sourceRoot: root, html: "<!doctype html><html><body></body></html>" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.evaluate(async () => {
      const { api } = await import("/scripts/api.js");
      const { openLocationSheet } = await import("/web/creator/location-sheet.js");
      const { installStyles } = await import("/web/creator/styles.js");
      installStyles();
      window.openRoom = () => openLocationSheet({ node: { properties: {}, graph: {} } });
      const idA = "a".repeat(32), idB = "b".repeat(32);
      function file(run, view) {
        const kind = view === "video" ? "video" : "image";
        return { filename: view + "_00001_." + (kind === "video" ? "mp4" : "png"), run, kind, view,
          subfolder: "minimax_h3/sheets_image_location/" + run, type: "output", continuity_output: true, run_mtime: 1730000000 };
      }
      const frontA = file(idA, "front"), frontB = file(idB, "front"), video = file(idB, "video");
      window.mode = "paged";
      window.perRunCalls = [];
      const fallback = api.fetchApi;
      api.fetchApi = async (url, options) => {
        const route = new URL(url, location.origin);
        if (route.pathname.endsWith("/location_sheet/library")) {
          if (window.mode === "older") return new Response(null, { status: 404 });
          if (window.mode === "error") return new Response(null, { status: 503 });
          if (!route.searchParams.has("cursor")) return Response.json({ files: [frontA], next_cursor: "1:" + idA });
          if (route.searchParams.get("cursor") !== "1:" + idA) throw Error("bad pagination cursor");
          await new Promise(resolve => { window.finishPage = resolve; });
          return Response.json({ files: [frontB, video], next_cursor: null });
        }
        if (url === "/continuity/assets?root=output") {
          const row = { ...frontA, name: frontA.filename, output_scope: "managed", mtime: 1730000000 };
          return Response.json({ assets: [row, { ...row, name: "other_00001_.png" },
            { ...row, subfolder: "unrelated/" + idA }], folders: [frontA.subfolder, frontB.subfolder], truncated: true });
        }
        if (route.pathname.endsWith("/location_sheet/results")) {
          const { name } = JSON.parse(options.body);
          window.perRunCalls.push(name);
          return Response.json({ files: name === idB ? [frontB, video] : [] });
        }
        if (route.pathname.endsWith("/location_sheet/run") || route.pathname === "/prompt") throw Error("unexpected generation");
        return fallback(url, options);
      };
    });
    const room = page.locator(".mmc-location-room");
    const result = room.locator("[data-location-result]");
    const back = room.locator("[data-location-result-back]");
    const openResults = async () => {
      await page.evaluate(() => { openRoom(); });
      await room.getByRole("button", { name: "Results", exact: true }).click();
    };
    await openResults();
    await page.waitForFunction(() => !!window.finishPage);
    await result.first().click();
    const first = await room.locator(".mmc-location-result-stage img").getAttribute("src");
    assert.match(new URL(first, "https://continuity.test").searchParams.get("subfolder"), /a{32}$/);
    await page.evaluate(() => window.finishPage());
    await back.click();
    await result.nth(2).waitFor();
    assert(await result.first().evaluate(el => el === document.activeElement));
    const second = result.nth(1);
    assert.equal(await second.getAttribute("data-location-filename"), await result.first().getAttribute("data-location-filename"));
    await second.click();
    const next = await room.locator(".mmc-location-result-stage img").getAttribute("src");
    assert.match(new URL(next, "https://continuity.test").searchParams.get("subfolder"), /b{32}$/);
    await back.click();
    await result.nth(2).click();
    const src = new URL(await room.locator(".mmc-location-result-stage video").getAttribute("src"), "https://continuity.test");
    assert.equal(src.pathname, "/continuity/output/view");
    assert.equal(src.searchParams.get("scope"), "managed");
    assert.equal(src.searchParams.get("filename"), "video_00001_.mp4");

    await page.evaluate(() => { window.mode = "error"; });
    await openResults();
    const retry = room.locator("[data-location-results]").getByRole("button", { name: "Retry" });
    await retry.waitFor();
    await page.evaluate(() => { window.mode = "older"; });
    await retry.click();
    await result.nth(2).waitFor();
    assert.equal(await result.count(), 3);
    assert.deepEqual(await page.evaluate(() => perRunCalls.sort()), ["a".repeat(32), "b".repeat(32)]);
    await room.locator('[data-location-result="video"]').click();
    assert.equal(await room.locator(".mmc-location-result-stage video").getAttribute("src"), src.pathname + src.search);
    assert.deepEqual(errors, []);
    console.log("PASS fresh Results: paginated saved runs, duplicate filenames, detail and back during load, managed MP4, retry, truncated old-server fallback.");
  } finally {
    await browser.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
