// Verify prompts at real Timeline duplication/reorder entry points, with the Comfy host mocked.
const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    const { Timeline, S } = window.fixture;
    const { noteSettings } = await import("/pack/web/creator/api.js");
    noteSettings({ ui_locale: "ko", timeline_header_visibility: "always", timeline_card_density: "expanded" });
    const timeline = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", segments: [
      { card_id: "guided-alpha", prompt: "A", duration_s: 4, aligned_guide: { enabled: true,
        asset: { kind: "video", filename: "pool/scene.mp4" }, head_frames: 39 } },
      { card_id: "normal-bravo", prompt: "B", duration_s: 4,
        guide_seam: { source: "guided-alpha", mode: "normal" } },
      { card_id: "normal-charlie", prompt: "C", duration_s: 4 },
    ] }));
    const view = new Timeline({ timeline, onCommit() {} }, () => {});
    Object.assign(window.fixture, { view, timeline });
    view.mount();
    const animate = Element.prototype.animate;
    window.fixture.motion = [];
    Element.prototype.animate = function(keyframes, options) {
      if (options?.id) window.fixture.motion.push({ id: options.id, delay: options.delay ?? 0 });
      return animate.call(this, keyframes, options);
    };
  });
  const chooser = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "일반 이음새", exact: true }) });
  const state = () => page.evaluate(() => window.fixture.timeline.segments.map(c => ({
    id: c.card_id, guide: c.aligned_guide, edge: c.guide_seam })));
  const length = n => page.waitForFunction(count => window.fixture.timeline.segments.length === count, n);
  const motion = () => page.evaluate(() => window.fixture.motion.splice(0));
  await page.evaluate(() => window.fixture.view.duplicate(0));
  await length(4);
  let cards = await state();
  assert.deepEqual(cards[0].guide, cards[1].guide);
  assert.equal(cards[2].edge.source, cards[1].id);
  assert.equal(cards[2].edge.mode, "normal");
  assert.equal(await chooser.count(), 0);
  assert.ok((await motion()).some(effect => effect.id === "continuity-card-arrive" && effect.delay === 0));
  await page.evaluate(() => window.fixture.view.duplicate(3));
  await length(5);
  cards = await state();
  const moved = cards[4].id, donor = cards[1].id;
  assert.equal(await chooser.count(), 0);
  // The ordinary duplicate becomes a new neighbour only when the move commits.
  await motion();
  await page.evaluate(() => window.fixture.view.reorderCards(4, 2));
  await chooser.waitFor();
  const opening = await motion();
  assert.ok(opening.some(effect => effect.id === "continuity-card-shift" && effect.delay === 0));
  assert.equal(opening.filter(effect => effect.id === "mmc-overlay-enter").length, 1);
  await chooser.getByRole("button", { name: "BFS 이어받기", exact: true }).click();
  await chooser.waitFor({ state: "detached" });
  cards = await state();
  assert.equal(cards[2].id, moved);
  assert.deepEqual(cards[2].edge, { source: donor, mode: "bfs" });
  await page.evaluate(() => window.fixture.view.duplicate(2));
  await length(6);
  cards = await state();
  assert.deepEqual(cards[3].edge, { source: moved, mode: "bfs" });
  assert.equal(await chooser.count(), 0);
  await page.evaluate(() => {
    const { S, timeline, view, Timeline } = window.fixture;
    const saved = S.parseTimeline(S.serializeTimeline(timeline));
    view.close();
    const reopened = new Timeline({ timeline: saved, onCommit() {} }, () => {});
    Object.assign(window.fixture, { timeline: saved, view: reopened });
    reopened.mount();
    reopened.commit();
  });
  assert.equal(await chooser.count(), 0);
  cards = await state();
  assert.equal(cards[3].edge.source, moved);
  // A new ordinary card moved under the same guided donor can explicitly keep a normal seam.
  await page.evaluate(() => window.fixture.view.reorderCards(5, 2));
  await chooser.waitFor();
  await chooser.getByRole("button", { name: "일반 이음새", exact: true }).click();
  assert.deepEqual((await state())[2].edge, { source: donor, mode: "normal" });
  // A queued question must disappear if another action moves its card away.
  await page.evaluate(() => window.fixture.view.duplicate(5));
  await length(7);
  await page.evaluate(() => window.fixture.view.reorderCards(6, 2));
  await chooser.waitFor();
  await page.evaluate(() => window.fixture.view.reorderCards(2, 6));
  await chooser.waitFor({ state: "detached" });
  assert.equal((await state())[6].edge, undefined);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await motion();
  await page.evaluate(() => window.fixture.view.reorderCards(6, 2));
  await chooser.waitFor();
  await chooser.getByRole("button", { name: "일반 이음새", exact: true }).click();
  await chooser.waitFor({ state: "detached" });
  assert.deepEqual((await state())[2].edge, { source: donor, mode: "normal" });
  assert.ok(!(await motion()).some(effect => /^(continuity-card-|mmc-overlay-)/.test(effect.id)));
  await page.evaluate(() => window.fixture.view.close());
  console.log("PASS BFS duplicate, ordinary duplicate moved after BFS, remembered choices and reopen");
}).catch(error => { console.error(error); process.exitCode = 1; });
