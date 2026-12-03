const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

async function run() {
  const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    await mountOfflineModules(page, { sourceRoot: root, html: "<!doctype html><body></body>" });
    const arches = await page.evaluate(async () => {
      const { PreStageEditor } = await import("/web/creator/prestage.js");
      const { parsePreStage, PRESTAGE_IMAGE_ARCHES } = await import("/web/creator/state.js");
      const { installStyles } = await import("/web/creator/styles.js");
      installStyles();
      window.mountEditor = (arch, withSampler) => {
        window.editor?.destroy();
        const state = parsePreStage(JSON.stringify({ arch, loras: [
          {name: "sample.safetensors", strength: -0.5},
          {name: "muted.safetensors", strength: 0.7, enabled: false},
          {name: "zero.safetensors", strength: 0},
        ] }));
        const widgets = { seed: {value: 123}, steps: {value: 6}, cfg: {value: 1} };
        const editor = new PreStageEditor({ state, samplingWidgets: withSampler ? widgets : null });
        window.editor = editor;
        document.body.replaceChildren(editor.root);
      };
      return PRESTAGE_IMAGE_ARCHES;
    });
    const pill = page.locator("[data-prestage-loras]");
    for (const width of [350, 1280]) {
      await page.setViewportSize({width, height: 820});
      for (const arch of arches) {
        await page.evaluate(arch => window.mountEditor(arch, true), arch);
        assert.equal(await page.locator(".mmc-rail").getByText("Add LoRA", {exact:true}).count(), 0);
        assert.equal(await pill.count(), 1);
        assert.equal(await pill.locator(".mmc-pill-sub").textContent(), "1");
        const layout = await pill.evaluate(node => {
          const row = node.closest(".mmc-sampling-host");
          const rect = node.getBoundingClientRect();
          return { cfg: node.previousElementSibling?.textContent, right: rect.right, left: rect.left,
            seed: Boolean(row.querySelector(".mmc-seed-dice")), rowWidth: row.clientWidth, scrollWidth: row.scrollWidth };
        });
        assert.match(layout.cfg, /cfg/i);
        assert.ok(layout.seed && layout.left >= 0 && layout.right <= width, `${arch} at ${width}px`);
        assert.ok(layout.scrollWidth <= layout.rowWidth + 1);
      }
    }
    await page.evaluate(() => window.mountEditor("minimax", true));
    await pill.click();
    const manager = page.locator(".mmc-lora-unified");
    await manager.waitFor();
    const selected = manager.locator('[data-lora-name="sample.safetensors"].mmc-lora-added-card');
    await selected.locator(".mmc-lora-mute").click();
    assert.equal(await pill.locator(".mmc-pill-sub").textContent(), "0");
    await page.keyboard.press("Escape");
    await manager.waitFor({state:"detached"});
    await page.evaluate(() => window.mountEditor("minimax", false));
    assert.equal(await pill.count(), 1);
    await pill.click();
    await manager.waitFor();
    assert.deepEqual(errors, []);
    console.log(`Pre-stage LoRA pill: ${arches.length} image architectures at 350/1280px, count, manager and widgetless editor passed`);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
