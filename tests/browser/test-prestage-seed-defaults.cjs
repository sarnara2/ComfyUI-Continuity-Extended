const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

async function run() {
  const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage();
    await mountOfflineModules(page, { sourceRoot: root, html: "<!doctype html><body></body>" });
    await page.route("**/web/creator.js", route => route.fulfill({
      contentType: "text/javascript", path: path.join(root, "web/creator.js"),
    }));
    const result = await page.evaluate(async () => {
      const s = await import("/web/creator/state.js");
      const { noteSettings } = await import("/web/creator/api.js");
      const shot = await import("/web/creator/project-snapshot.js");
      const stage = await import("/web/creator/prestage-snapshot.js");
      let extension;
      window.app.registerExtension = ext => { extension = ext; };
      await import("/web/creator.js");
      const raw = { name: "prestage_data", value: JSON.stringify({ arch: "minimax" }) };
      const control = { name: "linked_seed_mode", value: "fixed" };
      const seed = { name: "seed", value: 0, linkedWidgets: [control] };
      const node = { comfyClass: "MiniMaxH3PreStage", id: 7, pos: [0,0], size: [500,700], properties: {},
        widgets: [raw, seed], addDOMWidget() { return {}; }, graph: { setDirtyCanvas() {} } };
      await extension.nodeCreated(node);
      const body = node.mmcBody;
      const values = () => [control.value, body.widgetIO().value("steps"), seed.value];
      const standalone = values();
      // This is the order used by ComfyUI on reload or paste.
      raw.value = JSON.stringify({ version: 1, arch: "minimax", sampling: { steps: 6 } });
      seed.value = 0;
      control.value = "fixed";
      extension.loadedGraphNode(node);
      const restored = values();
      body.setArch("krea2");
      control.value = "increment";
      body.setArch("minimax");
      const returning = values();
      const roundtrip = stage.capturePreStageSnapshot(node);
      body.setArch("krea2");
      const otherMode = control.value;
      stage.restorePreStageSnapshot(node, roundtrip, 23);
      const captured = values();
      const sparse = { blob: JSON.stringify({ version: 1, arch: "minimax", sampling: { steps: 11 } }), sampling: {} };
      stage.restorePreStageSnapshot(node, sparse, 23);
      const partial = values();
      noteSettings({ prestage_default_arch: "minimax" });
      const fresh = shot.blankProjectSnapshot();
      stage.restorePreStageSnapshot(node, fresh.prestage, 23);
      const freshH3 = values();
      const empty = !shot.hasProjectWork({ prestage: fresh.prestage });
      const edited = JSON.parse(fresh.prestage);
      edited.sampling.control_after_generate = "fixed";
      const fixedIsWork = shot.hasProjectWork({ prestage: edited });
      noteSettings({ prestage_default_arch: "krea2" });
      stage.restorePreStageSnapshot(node, null, 23);
      const otherDefault = control.value;
      const legacy = s.preStageSampling("minimax").row_upgrade;
      const migrated = s.parsePreStage(JSON.stringify({ arch: "minimax", sampling: legacy.previous })).sampling;
      // A still-running ComfyUI process can serve the released six-step catalog.
      const oldCatalog = window.__MMC_FAMILIES.families.find(f => f.id === "h3image").capabilities.prestage_sampling;
      delete oldCatalog.seed_mode;
      oldCatalog.row.steps = 6;
      const bridge = s.preStageSampling("minimax");
      return { standalone, restored, returning, otherMode, captured, partial, freshH3, empty, fixedIsWork,
        otherDefault, mainMode: fresh.sampling_widgets.control_after_generate, migrated,
        bridge: [bridge.row.steps, bridge.seed_mode, bridge.row_upgrade.replacement.steps] };
    });
    for (const row of [result.standalone, result.freshH3]) {
      assert.deepEqual(row.slice(0, 2), ["randomize", 8]);
      assert(Number.isInteger(row[2]) && row[2] >= 0);
    }
    for (const row of [result.restored, result.returning, result.captured]) assert.deepEqual(row, ["fixed", 6, 0]);
    assert.deepEqual(result.partial.slice(0, 2), ["randomize", 11]);
    assert.equal(result.otherMode, "increment");
    assert.equal(result.mainMode, "fixed");
    assert.equal(result.otherDefault, "fixed");
    assert(result.empty && result.fixedIsWork);
    assert.equal(result.migrated.steps, 6);
    assert.deepEqual(result.bridge, [8, "randomize", 6]);
    console.log("PASS H3 linked native widget, fresh/old/project switches, default values, saved steps and modes, old server catalog");
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
