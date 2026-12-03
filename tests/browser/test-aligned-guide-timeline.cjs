// Exercise the real timeline, cards, and reel at a fully mocked browser origin.
const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");
const alphaName = "synthetic-guide-sample_long_basename-001.mp4";

async function mount(page, density) {
  await page.evaluate(async ({ density, alphaName }) => {
    const { Timeline, S } = window.fixture;
    const { noteSettings } = await import("/pack/web/creator/api.js");
    noteSettings({ ui_locale: "ko", timeline_header_visibility: "always", timeline_card_density: density });
    const timeline = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", segments: [
      { card_id: "card-alpha", prompt: "A", duration_s: 5, aligned_guide: {
        enabled: true, asset: { kind: "video", filename: "pool/" + alphaName },
      } },
      { card_id: "card-bravo", prompt: "B", duration_s: 5, aligned_guide: {
        enabled: true, asset: { kind: "video", filename: "pool/가이드-브라보.mp4" },
      } },
      { card_id: "card-unset", prompt: "C", duration_s: 5 },
      { card_id: "card-held", prompt: "D", duration_s: 5, hold: true,
        take: { filename: "saved.mp4 [output]", duration_s: 5, stamp: "saved" }, aligned_guide: {
          enabled: true, asset: { kind: "video", filename: "pool/가이드-잠김.mp4" },
        } },
    ] }));
    window.fixture.view?.close();
    let commits = 0;
    const renders = [];
    const cancellations = [];
    const { Stage } = await import("/pack/web/creator/stage.js");
    const stage = {
      root: document.createElement("div"),
      state: "idle",
      clockTiming: () => null,
      target: null,
      cancelTarget() { return this.target; },
      cancelInFlight: new Set(),
      cancelControls: new Set(),
      bindCancelButton: Stage.prototype.bindCancelButton,
      syncCancelButtons: Stage.prototype.syncCancelButtons,
    };
    window.__continuityApi = (endpoint, options) => {
      if (endpoint !== "/queue") return;
      if (options.method === "POST") {
        cancellations.push(...JSON.parse(options.body).delete);
        stage.target = null;
      }
      return Response.json({ queue_pending: stage.target ? [[0, stage.target]] : [] });
    };
    const view = new Timeline({ timeline, onCommit: () => { commits++; },
      stageForReel: () => stage.target ? stage : null,
      renderSelectionFromReel: data => renders.push(data), renderFromReel: () => renders.push(null) }, () => {});
    Object.assign(window.fixture, { view, timeline, stage, cancellations, renders,
      counts: () => ({ commits, renders: renders.length }) });
    view.mount();
  }, { density, alphaName });
}

withTimelinePage(async (page) => {
  const alpha = page.locator('.mmc-tl-card[data-mmc-card-id="card-alpha"]');
  const unset = page.locator('.mmc-tl-card[data-mmc-card-id="card-unset"]');
  const compact = alpha.locator(".mmc-tl-card-guide-filename");
  const expanded = alpha.locator(".mmc-tl-card-guide-tools .mmc-aligned-guide-active");
  const filename = alpha.locator(".mmc-tl-card-guide-source");
  const guideButtons = ".mmc-aligned-guide-controls button:visible, .mmc-aligned-guide-active:visible";
  for (const density of ["hover", "manual"]) {
    await page.mouse.move(1, 1);
    await mount(page, density);
    await compact.waitFor({ state: "visible" });
    assert.equal(await compact.textContent(), alphaName);
    assert.equal(await compact.evaluate(node => node.tagName), "SPAN");
    assert.equal(await compact.evaluate(node => node.tabIndex), -1);
    assert.equal(await alpha.locator(guideButtons).count(), 0);
    assert.equal(await filename.isVisible(), false);
    assert.equal(await unset.locator(guideButtons).count(), 0);
    assert.equal(await unset.locator(".mmc-tl-card-guide-filename").count(), 0);
    if (density === "hover") {
      await alpha.locator(".mmc-tl-card-head").hover();
      await expanded.waitFor({ state: "visible" });
      assert.equal(await compact.isVisible(), false);
      assert.equal(await alpha.locator(".mmc-aligned-guide-active:visible").count(), 1);
      await page.mouse.move(1, 1);
      await compact.waitFor({ state: "visible" });
      assert.equal(await alpha.locator(guideButtons).count(), 0);
    }
  }
  assert.equal(await unset.locator(".mmc-aligned-guide-active").count(), 0);
  const held = page.locator('[data-mmc-card-id="card-held"] .mmc-tl-card-guide-filename');
  assert.match(await held.textContent(), /가이드-잠김\.mp4/);
  const dialog = page.getByRole("dialog", { name: "BFS 교체 모드", exact: true });

  await alpha.locator(".mmc-tl-card-density-button").click();
  await expanded.waitFor({ state: "visible" });
  assert.equal(await compact.isVisible(), false);
  assert.equal(await alpha.locator(".mmc-aligned-guide-active").count(), 1);
  assert.equal(await alpha.locator(".mmc-aligned-guide-controls button").count(), 1);
  assert.equal(await alpha.locator(".mmc-guide-remove").count(), 0);
  assert.equal(await expanded.innerText(), "BFS 교체 모드");
  assert.equal(await filename.innerText(), alphaName);
  assert.ok((await expanded.getAttribute("aria-label")).includes(alphaName));
  assert.deepEqual(await page.evaluate(() => {
    const { S, timeline } = window.fixture;
    const { aligned_guide, assets } = JSON.parse(S.serializeTimelineForGeneration(timeline)).segments[0];
    return { file: aligned_guide.asset.filename, poolCopies: (assets ?? []).filter(a => a.filename === aligned_guide.asset.filename).length };
  }), { file: "pool/" + alphaName, poolCopies: 0 });
  for (const width of [284, 480]) {
    await alpha.evaluate((node, pixels) => {
      node.style.setProperty("transition", "none");
      node.style.setProperty("min-width", "0", "important");
      node.style.setProperty("width", pixels + "px", "important");
    }, width);
    const layout = await alpha.locator(".mmc-tl-card-guide-tools").evaluate(node => {
      const host = node.getBoundingClientRect();
      const bounds = [...node.querySelectorAll("button,.mmc-tl-card-guide-source")].map(child => child.getBoundingClientRect());
      const [hunter, mode, name] = bounds;
      return {
        boxes: bounds.map(box => [box.left, box.top, box.width, box.height]),
        contained: bounds.every(box => box.left >= host.left - 1 && box.right <= host.right + 1),
        adjacent: Math.abs(hunter.y - mode.y) < 4,
        filenameBelow: name.top >= mode.bottom - 1 && name.width >= mode.right - hunter.left - 1,
      };
    });
    if (process.env.BFS_CARD_SCREENSHOT_DIR) await alpha.screenshot({
      path: require("node:path").join(process.env.BFS_CARD_SCREENSHOT_DIR, "bfs-card-" + width + ".png"),
    });
    const { boxes, ...checks } = layout;
    assert.deepEqual(checks, { contained: true, adjacent: true, filenameBelow: true }, "guide group width " + width + " " + JSON.stringify(boxes));
  }
  await expanded.click();
  await dialog.waitFor({ state: "visible" });
  assert.deepEqual(await page.evaluate(() => window.fixture.counts()), { commits: 0, renders: 0 });
  assert.ok((await dialog.locator(".mmc-aligned-guide-file").textContent()).includes(alphaName));
  await dialog.getByRole("button", {name:"BFS 교체 모드 끄기", exact:true}).click();
  assert.deepEqual(await page.evaluate(() => {
    const { timeline, S, counts } = window.fixture;
    const saved = JSON.parse(S.serializeTimeline(timeline));
    const queued = JSON.parse(S.serializeTimelineForGeneration(timeline));
    return { ...counts(), remembered: saved.segments[0].aligned_guide,
      active: queued.segments[0].aligned_guide ?? null,
      other: queued.segments[1].aligned_guide.enabled, take: saved.segments[3].take.filename };
  }), { commits: 1, renders: 0, remembered: {
    enabled: false, asset: { kind: "video", filename: "pool/" + alphaName, handle: "ref-1" },
  }, active: null, other: true, take: "saved.mp4 [output]" });
  assert.equal(await alpha.locator(".mmc-aligned-guide-active").count(), 0);
  assert.equal(await compact.count(), 0, "remembered but disabled guides have no filename label");
  const hunter = alpha.locator(".mmc-tl-card-guide-tools .mmc-hunter-trigger");
  const nextToHunter = alpha.locator(".mmc-tl-card-guide-tools .mmc-aligned-guide-controls")
    .getByRole("button", { name: "BFS 교체 모드", exact: true });
  assert.equal(await hunter.isVisible(), true);
  assert.equal(await nextToHunter.isVisible(), true);
  assert.equal(await nextToHunter.evaluate(button => button.parentElement.previousElementSibling.classList.contains("mmc-hunter-trigger")), true);
  assert.equal(await nextToHunter.evaluate(button => getComputedStyle(button).fontSize), await hunter.evaluate(button => getComputedStyle(button).fontSize));
  await nextToHunter.click();
  await dialog.waitFor({ state: "visible" });
  assert.ok((await dialog.locator(".mmc-aligned-guide-file").textContent()).includes(alphaName));
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  await alpha.locator(".mmc-tl-card-edit-action").click();
  await page.locator(".mmc-editor-references").first().waitFor({ state: "visible" });
  assert.equal(await page.locator(".mmc-editor-references .mmc-aligned-guide-controls").count(), 0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "릴 보기", exact: true }).click();
  const dock = page.locator(".mmc-reel-preview-run");
  const render = dock.locator(".mmc-reel-render");
  await render.waitFor({ state: "visible" });
  const reelControl = page.locator(".mmc-reel-action-group .mmc-aligned-guide-controls");
  assert.equal(await reelControl.isVisible(), true);
  assert.equal(await reelControl.evaluate(node => node.previousElementSibling.classList.contains("mmc-hunter-trigger")), true);
  await reelControl.getByRole("button", { name: "BFS 교체 모드", exact: true }).click();
  await dialog.waitFor({ state: "visible" });
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  const runGuides = ".mmc-aligned-guide-run, .mmc-aligned-guide-active";
  assert.equal(await dock.locator(runGuides).count(), 0);

  const reelBravo = page.locator('.mmc-reel-script [data-reel-card="card-bravo"]');
  await reelBravo.click();
  assert.equal(await reelControl.locator("button").count(), 1);
  const reelActive = reelControl.locator(".mmc-aligned-guide-open.mmc-aligned-guide-active");
  await reelActive.click();
  await dialog.waitFor({ state:"visible" });
  assert.match(await dialog.locator(".mmc-aligned-guide-file").textContent(), /가이드-브라보\.mp4/);
  assert.deepEqual(await page.evaluate(() => window.fixture.counts()), {commits:1,renders:0});
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  await dock.locator(".mmc-reel-render-pick").click();
  assert.equal(await render.isDisabled(), true, "no cards picked");
  await reelBravo.click();
  assert.equal(await reelBravo.getAttribute("aria-pressed"), "true");
  assert.equal(await dock.locator(runGuides).count(), 0, "even when the selected card uses BFS");
  await render.click();
  await page.waitForFunction(() => window.fixture.renders.length === 1);
  assert.deepEqual(await page.evaluate(() => {
    const { renders, timeline, S, counts } = window.fixture;
    const guide = S.activeAlignedGuide(timeline.segments[1]);
    return { ...counts(), active: guide.filename,
      queued: renders[0].segments.find(card => card.card_id === "card-bravo").aligned_guide.asset.filename };
  }), { commits: 1, renders: 1, active: "pool/가이드-브라보.mp4", queued: "pool/가이드-브라보.mp4" });

  await page.evaluate(() => {
    const { view, stage } = window.fixture;
    stage.target = "mock-reel";
    view.reelView.paintSelection();
  });
  await dock.getByRole("button", { name: "취소", exact: true }).click();
  await page.waitForFunction(() => window.fixture.cancellations.includes("mock-reel"));

  await page.evaluate(async () => {
    const { S, timeline, view, stage } = window.fixture;
    view.close();
    S.setAlignedGuide(timeline.segments[0], true);
    const [{ Fullscreen }, { app }] = await Promise.all([
      import("/pack/web/creator/fullscreen.js"), import("/scripts/app.js"),
    ]);
    const fullscreenRenders = [];
    app.queuePrompt = async (...args) => {
      fullscreenRenders.push(args);
      stage.target = "mock-fullscreen";
      stage.syncCancelButtons();
    };
    const body = { timeline, stage, root: document.createElement("div") };
    const shell = new Fullscreen({ id: 7, mmcBody: body, graph: { _nodes: [] } });
    Object.assign(window.fixture, { shell, fullscreenRenders });
  });
  const fullscreen = page.locator(".mmc-fs-runbuttons");
  await fullscreen.waitFor({ state: "visible" });
  assert.deepEqual(await fullscreen.evaluate(node => [...node.children].map(button => button.className)),
    ["mmc-fs-run", "mmc-fs-cancel"]);
  await fullscreen.locator(".mmc-fs-run").click();
  await fullscreen.locator(".mmc-fs-cancel").click();
  await page.waitForFunction(() => window.fixture.cancellations.includes("mock-fullscreen"));
  assert.equal(await fullscreen.locator(runGuides).count(), 0);
  assert.deepEqual(await page.evaluate(() => {
    const { S, timeline, fullscreenRenders, cancellations } = window.fixture;
    return { fullscreenRenders, cancellations,
      active: timeline.segments.slice(0, 2).map(card => S.activeAlignedGuide(card).filename) };
  }), { fullscreenRenders: [[0, 1, ["7"]]], cancellations: ["mock-reel", "mock-fullscreen"],
    active: ["pool/" + alphaName, "pool/가이드-브라보.mp4"] });
  await page.evaluate(() => window.fixture.shell.unmount());
  await mount(page, "manual");
  await page.getByRole("button", { name: "카드 보기", exact: true }).click();
  if (!await expanded.isVisible()) await alpha.locator(".mmc-tl-card-density-button").click();
  await expanded.click();
  await dialog.waitFor({ state: "visible" });
  const remove = dialog.locator(".mmc-guide-remove");
  const retained = () => page.evaluate(() => {
    const { S, timeline, counts } = window.fixture;
    const saved = JSON.parse(S.serializeTimeline(timeline));
    return { guide: saved.segments[0].aligned_guide ?? null, pool: saved.assets,
      other: saved.segments[1], held: saved.segments[3], ...counts() };
  });
  const before = await retained();
  assert.ok(before.pool.some(asset => asset.filename === before.guide.asset.filename));
  await remove.click();
  const feedback = await remove.evaluate(async button => {
    await Promise.all(button.getAnimations().map(animation => animation.finished));
    const probe = document.createElement("span");
    probe.style.color = "var(--mmc-bad, #d44)";
    button.appendChild(probe);
    const red = getComputedStyle(probe).color;
    probe.remove();
    return { armed: button.classList.contains("armed"), color: getComputedStyle(button).backgroundColor, red };
  });
  assert.ok(feedback.armed);
  assert.equal(feedback.color, feedback.red, "first click visibly arms the X");
  assert.deepEqual(await retained(), before);
  await dialog.locator(".mmc-aligned-guide-file").click();
  assert.equal(await remove.evaluate(button => button.classList.contains("armed")), false);
  await remove.click();
  await remove.click();
  assert.deepEqual(await retained(), { ...before, guide: null, commits: before.commits + 1 });
  await nextToHunter.click();
  await dialog.waitFor({ state: "visible" });
  assert.ok(!(await dialog.locator(".mmc-aligned-guide-file").textContent()).includes(alphaName));
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  console.log("PASS compact and expanded cards, BFS management, mock Render and Cancel, two-click X and retained media");
}).catch(error => { console.error(error); process.exitCode = 1; });
