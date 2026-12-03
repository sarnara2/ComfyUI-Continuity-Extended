const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withTimelinePage } = require("./timeline-page.cjs");

const filename = `project-ref:${"a".repeat(32)}/${"b".repeat(64)}/stage-guide.mp4`;
const prompt = "detailed_description:\nReplace the person in the guide video with <Subject 1>.";
const clip = fs.readFileSync(path.join(__dirname, "../../docs/vid/motion-fix-burst.mp4"));

withTimelinePage(async page => {
  const requested = [];
  await page.route(/\/continuity\/projects\/.+\/references\?/, async route => {
    requested.push({ user: route.request().headers()["comfy-user"],
      file: new URL(route.request().url()).searchParams.get("path") });
    await route.fulfill({ contentType: "video/mp4", body: clip });
  });
  await page.evaluate(async ({ filename, prompt }) => {
    const { openCompiledPrompt } = await import("/pack/web/creator/prompt-sections.js");
    const { api } = await import("/scripts/api.js");
    const { setUiLocale } = await import("/pack/web/creator/i18n.js");
    const { noteSettings } = await import("/pack/web/creator/api.js");
    noteSettings({ ui_locale: "en" });
    setUiLocale("en");
    api.user = "fixture-user";
    Object.defineProperty(navigator, "clipboard", { configurable: true,
      value: { writeText(text) { window.fixture.copied = text; } } });
    const guide = { handle: "ref-1", filename, kind: "video", role: "guide", track: "picture",
      trim: { start: 1, end: 3 }, crop: { x: .2, y: 0, w: .6, h: 1 }, start_frame: 0 };
    const photo = { filename: "test-cast.png", kind: "image", handle: "img-1" };
    const tag = { label: "<Subject 1>", handles: ["subject"], assets: [photo] };
    const record = { status: "prepared", width: 832, height: 480,
      rows: [{ ...photo, label: tag.label, frames: [], cache: "memory" }] };
    window.__continuityApi = async url => url === "/continuity/reference-inputs/sample-key" ? Response.json(record) : null;
    Object.assign(fixture, { guide, tag, enabled: false, draft: "", answer: { text: prompt,
      tags: [tag], prepared_key: "sample-key", aligned_guide: guide } });
    fixture.view = openCompiledPrompt(async () => {
      if (fixture.pending) await new Promise(resolve => { fixture.resolve = resolve; });
      return { ...fixture.answer, text: fixture.enabled ? fixture.draft : fixture.answer.text,
        override: { enabled: fixture.enabled, set(enabled, draft) {
          Object.assign(fixture, { enabled, draft });
          return true;
        } } };
    });
  }, { filename, prompt });

  const main = page.locator(".mmc-final-prompt");
  const guide = main.locator(".mmc-final-guide");
  const prepared = page.getByRole("dialog", { name: "Prepared references" });
  const dock = prepared.locator(".mmc-prepared-handles");
  await guide.waitFor({ state: "visible" });
  assert.match(await guide.innerText(), /BFS guide · @ref-1[\s\S]*stage-guide\.mp4[\s\S]*Frame-aligned video input/);
  assert.equal(await main.locator("pre").textContent(), prompt);
  assert.equal(await main.locator("pre").evaluate(node => {
    const selection = getSelection(), range = document.createRange();
    range.selectNodeContents(node); selection.removeAllRanges(); selection.addRange(range);
    const copied = selection.toString(); selection.removeAllRanges();
    return copied;
  }), prompt);
  await main.getByRole("button", { name: "Copy prompt", exact: true }).click();
  assert.equal(await page.evaluate(() => fixture.copied), prompt);

  await guide.getByRole("button").click();
  await prepared.waitFor({ state: "visible" });
  await dock.waitFor({ state: "visible" });
  const rows = prepared.getByRole("combobox", { name: "Reference", exact: true });
  assert.equal(await rows.locator("option").count(), 2);
  assert.match(await rows.locator("option").first().textContent(), /BFS guide · @ref-1/);
  assert.equal(await dock.getAttribute("data-input-role"), "aligned-guide");
  assert.equal(await prepared.getByRole("heading", { name: "Reference plan" }).count(), 1);
  assert.equal(await prepared.getByRole("heading", { name: "Actual prepared sample" }).count(), 0);
  await page.waitForFunction(() => document.querySelector(".mmc-prepared-pair video")?.videoWidth > 0);
  assert.deepEqual(requested, [{ user: "fixture-user", file: filename }]);
  assert.equal(await prepared.locator("video").evaluate(video => video.muted && video.paused), true);
  await rows.selectOption("1");
  assert.match(await dock.innerText(), /Subject 1/);
  assert.equal(await prepared.getByRole("heading", { name: "Actual prepared sample" }).count(), 1);
  await prepared.getByRole("button", { name: "Close", exact: true }).click();

  const force = main.getByRole("switch");
  await force.click();
  await main.locator(".mmc-final-prompt-edit").waitFor({ state: "visible" });
  assert.equal(await guide.isVisible(), true);
  assert.equal(await page.evaluate(() => fixture.draft), prompt);
  await force.click();
  await main.locator("pre").waitFor({ state: "visible" });

  await page.evaluate(() => {
    fixture.pending = true;
    fixture.answer = { text: "Next pass.", tags: [] };
    fixture.view.refresh();
  });
  assert.equal(await guide.isVisible(), false);
  await page.evaluate(() => { fixture.pending = false; fixture.resolve(); });
  await page.waitForFunction(() => document.querySelector(".mmc-final-prompt-doc")?.textContent === "Next pass.");
  assert.equal(await guide.isVisible(), false);

  await page.evaluate(() => {
    fixture.answer = { text: "Use the guide video.", tags: [], aligned_guide: fixture.guide };
    fixture.view.refresh();
  });
  assert.equal(await main.locator(".mmc-compiled-guide-alias").getAttribute("data-guide-alias"), "@" + "ref-1");
  await main.getByRole("button", { name: "Prepared references", exact: true }).click();
  await dock.waitFor({ state: "visible" });
  assert.equal(await rows.locator("option").count(), 1);
  assert.equal(await dock.getAttribute("data-input-role"), "aligned-guide");
  await prepared.getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate(() => { fixture.answer = { problem: "Fixture failure", aligned_guide: fixture.guide }; fixture.view.refresh(); });
  await page.waitForFunction(() => document.querySelector(".mmc-final-prompt-doc")?.classList.contains("problem"));
  assert.equal(await guide.isVisible(), false);
  assert.equal(await main.locator(".mmc-compiled-guide-alias").count(), 0);

  const rendered = await page.evaluate(async () => {
    const { compiledTagNodes } = await import("/pack/web/creator/compiled-tags.js");
    const target = document.createElement("div");
    target.append(...compiledTagNodes("Follow the guide video. (S1)<d>Talk about the guide video.</d>",
      [], null, { guideHandle: "ref-3" }));
    return [...target.querySelectorAll(".mmc-compiled-guide-alias")].map(node => node.dataset.guideAlias);
  });
  assert.deepEqual(rendered, ["@ref-3"]);

  console.log("PASS BFS guide display, unchanged prompt copy and Force Edit, separately planned guide, prepared cast, authorized source and stale/disabled handling");
}).catch(error => { console.error(error); process.exitCode = 1; });
