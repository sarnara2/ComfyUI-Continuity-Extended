// Production UI, serialization and import with intercepted browser requests.
// Chrome decodes an in-memory test clip. No live project or ComfyUI process is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withTimelinePage } = require("./timeline-page.cjs");

const projectId = "11111111-1111-4111-8111-111111111111";
const filename = `project-ref:${projectId}/${"b".repeat(64)}/Winter walk.mp4`;
const newVideo = `project-ref:${projectId}/${"c".repeat(64)}/New guide.mp4`;
const workVideo = `project-ref:${projectId}/${"d".repeat(64)}/Warehouse dolly.mp4`;
const castVideo = `project-ref:${projectId}/${"e".repeat(64)}/Actor rehearsal.mp4`;
const picture = `project-ref:${projectId}/${"f".repeat(64)}/Actor portrait.png`;
const audio = `project-ref:${projectId}/${"a".repeat(64)}/Actor recording.wav`;
const crop = { x: 0.125, y: 0.1, w: 0.75, h: 0.8, turn: 90, mirror: "h" };
const adopted = "held-take.mp4 [output]";
const control = "#guide-control";
const dialog = ".mmc-aligned-guide-dialog";

async function mockGuideMedia(page) {
  // Use the same stable decoder fixture as the card-import gallery.
  const media = fs.readFileSync(path.join(__dirname, "../../docs/vid/motion-fix-burst.mp4"));
  const requests = [];
  const respond = (route, response) => {
    const url = new URL(route.request().url());
    requests.push({path:url.pathname, file:url.searchParams.get("path") ?? url.searchParams.get("filename"), user:route.request().headers()["comfy-user"]});
    return route.fulfill(response);
  };
  await page.route("**/continuity/projects/*/references?*", route => {
    const range = route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), media.length - 1) : media.length - 1;
    const headers = { "accept-ranges": "bytes" };
    if (range) headers["content-range"] = `bytes ${start}-${end}/${media.length}`;
    return respond(route, { status: range ? 206 : 200, contentType: "video/mp4", headers,
      body: media.subarray(start, end + 1) });
  });
  await page.route("**/continuity/thumb?*", route => respond(route, {
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="54"><rect width="96" height="54" fill="#195f6f"/></svg>',
  }));
  return requests;
}

async function attachFixture(page) {
  await page.evaluate(async ({ filename, workVideo, castVideo, picture, audio, crop, adopted, projectId }) => {
    const base = "/pack/web/creator/";
    const [guide, importer, api, { setProjectOwner }] = await Promise.all([
      import(`${base}aligned-guide.js`), import(`${base}project-card-import.js`), import(`${base}api.js`),
      import(`${base}project-scope.js`),
    ]);
    const { S, Timeline, i18n } = window.fixture;
    const load = data => S.parseTimeline(JSON.stringify(data));
    const project = load({ family: "h3", render: "chained", assets: [
      { handle: "ref-1", kind: "video", filename: workVideo, trim: { start: 2, end: 6 }, crop },
      { handle: "castref-1", kind: "video", filename: castVideo, reference_owner: "cast", track: "picture" },
      { handle: "castref-2", kind: "image", filename: picture, reference_owner: "cast" },
      { handle: "castref-3", kind: "audio", filename: audio, reference_owner: "cast" },
    ], subjects: [{ handle: "subject", from: ["castref-2"], motion: ["castref-1"], voice: ["castref-3"] }], segments: [
      { card_id: "guided", prompt: "Hold the framing and performance.", duration_s: 4,
        aligned_guide: { enabled: false, asset: { kind: "video", filename, trim: { start: 1, end: 5 } } } },
      { card_id: "plain", prompt: "Normal generation", duration_s: 4 },
      { card_id: "kept", prompt: "Keep the adopted clip", duration_s: 4, hold: true,
        take: { filename: adopted, duration_s: 4 } },
    ] });
    const commits = [];
    const snapshot = () => JSON.parse(S.serializeTimeline(project, { runtime: false }));
    const queued = () => JSON.parse(S.serializeTimelineForGeneration(project));
    const widget = document.createElement("div");
    widget.id = "guide-control";
    document.querySelector("main").append(widget);
    setProjectOwner(widget, { session: { current: { id: projectId, title: "Guide test" } },
      ensureProjectForMedia: async () => projectId, replay() {} });
    function paintGuide(piece = project, index = 0) {
      const props = { card: piece.segments[index], piece, index, aspect: "16:9", canEdit: () => true,
        onCommit: () => { commits.push(snapshot()); paintGuide(piece, index); } };
      widget.replaceChildren(...[guide.alignedGuideControl(props)].flat().filter(Boolean));
    }
    paintGuide();
    Object.assign(window.fixture, { S, guide, importer, api, load, Timeline, i18n, project,
      commits, snapshot, queued, paintGuide });
  }, { filename, workVideo, castVideo, picture, audio, crop, adopted, projectId });
}

withTimelinePage(async page => {
  page.setDefaultTimeout(5000);
  await attachFixture(page);
  const stored = () => page.evaluate(() => fixture.snapshot());
  const queued = () => page.evaluate(() => fixture.queued());
  const stamps = () => page.evaluate(() => fixture.S.submittedCardStamps(fixture.queued()));
  const editor = page.locator(control);
  const confirm = page.locator(dialog);
  const initial = await stored();
  const normal = await queued();
  const originalStamps = await stamps();
  assert.equal(initial.segments[0].aligned_guide.enabled, false);
  assert.equal(initial.segments[1].aligned_guide, undefined);
  assert.equal(normal.segments[0].aligned_guide, undefined);

  const open = () => editor.locator(".mmc-aligned-guide-open").click();
  await open();
  await confirm.waitFor({ state: "visible" });
  assert.match(await confirm.innerText(), /첫 프레임/);
  assert.equal(await confirm.locator(".mmc-aligned-guide-recommended").innerText(), "BFS Character Swap에 최적화된 설정입니다.");
  assert.equal(await confirm.locator(".mmc-aligned-guide-recommended + p").innerText(),
    "정렬 가이드를 지원하는 캐릭터·머리·의상 교체 LoRA와 함께 사용할 때도 권장합니다.");
  await page.setViewportSize({ width: 390, height: 640 });
  assert.equal(await confirm.evaluate(node => node.scrollHeight <= node.clientHeight + 1), true);
  assert.equal(await confirm.evaluate(node => node.getBoundingClientRect().width < innerWidth), true);
  assert.deepEqual(await stored(), initial, "opening the confirmation must not toggle the card");
  await confirm.getByRole("button", { name: "취소", exact: true }).click();
  await confirm.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.deepEqual(await stored(), initial, "cancel preserves the off setting and remembered source");

  await open();
  const enable = confirm.getByRole("button", { name: "BFS 교체 모드 켜기", exact: true });
  await enable.click();
  await confirm.waitFor({ state: "hidden" });
  const active = await queued();
  assert.equal(active.segments[0].aligned_guide.enabled, true);
  assert.equal(active.segments[0].aligned_guide.asset.filename, filename);
  const registered = active.assets.filter(asset => asset.filename === filename);
  assert.equal(registered.length, 1);
  assert.equal(registered[0].handle, "ref-2");
  assert.equal(active.segments[0].aligned_guide.asset.handle, registered[0].handle);
  assert.deepEqual(active.segments[0].aligned_guide.asset.trim, { start: 1, end: 5 });
  assert.equal(active.segments[1].aligned_guide, undefined, "guide never carries into the next card");
  assert.deepEqual(active.segments[2], initial.segments[2], "adopted card unchanged");
  const activeStamps = await stamps();
  assert.notEqual(activeStamps[0], originalStamps[0]);
  assert.deepEqual(activeStamps.slice(1), originalStamps.slice(1));
  console.log("PASS legacy/default off, confirmation copy, cancel, apply to one card");

  const relocated = await page.evaluate(async () => {
    const { importer, load, snapshot } = fixture;
    const target = load({ family: "h3", render: "chained", segments: [] });
    const bundle = importer.prepareCardImport(target, snapshot(), [0], { references: false, cast: false });
    const requests = [];
    await importer.copyImportedMedia(bundle, "guide-destination", async (id, paths) => {
      requests.push(...paths);
      return paths.map(() => ({ path: `project-ref:${id}/fixture/copy.mp4` }));
    });
    importer.appendImportedCards(target, bundle);
    return { requests, guide: target.segments[0].aligned_guide };
  });
  assert.deepEqual(relocated.requests, [filename]);
  assert.equal(relocated.guide.asset.filename, "project-ref:guide-destination/fixture/copy.mp4");
  assert.equal(relocated.guide.enabled, true);
  console.log("PASS cross-project card copy remaps the guide with both optional imports off");

  await page.evaluate(() => {
    const { api, Timeline, project, snapshot, queued } = fixture;
    api.noteSettings({ ui_locale: "ko", timeline_header_visibility: "always", timeline_card_density: "manual" });
    fixture.timelineWrites = [];
    fixture.rendered = [];
    const view = new Timeline({ timeline: project,
      onCommit: () => fixture.timelineWrites.push(snapshot()),
      renderFromReel: async () => { fixture.rendered.push(queued()); } }, () => {});
    view.previewMode = false;
    view.mount();
    fixture.view = view;
  });
  const card = page.locator('[data-mmc-card-id="guided"]');
  const compactBadge = card.locator(".mmc-tl-card-guide-filename");
  await compactBadge.waitFor({ state: "visible" });
  assert.match(await compactBadge.innerText(), /Winter walk\.mp4/);
  assert.equal(await card.locator(".mmc-seam-pin-actions").isVisible(), false, "card is actually collapsed");

  await page.locator('button[data-layout="reel"]').click();
  const renderRow = page.locator(".mmc-reel-preview-run");
  const render = renderRow.locator(".mmc-reel-render");
  await render.waitFor({ state: "visible" });
  assert.equal(await renderRow.locator(".mmc-aligned-guide-active").count(), 0);
  const manage = page.locator(".mmc-reel-action-group .mmc-aligned-guide-open");
  await manage.click();
  assert.match(await confirm.locator(".mmc-aligned-guide-file").innerText(), /Winter walk\.mp4/);
  await confirm.getByRole("button", { name: "BFS 교체 모드 끄기", exact: true }).click();
  await confirm.waitFor({ state: "hidden" });
  assert.equal((await stored()).segments[0].aligned_guide.asset.filename, filename);
  assert.equal((await stored()).segments[0].aligned_guide.enabled, false);
  assert.deepEqual(await queued(), { ...normal, assets: active.assets }, "turning off in the BFS manager restores ordinary generation with the registered shelf item retained");
  assert.deepEqual(await stamps(), originalStamps);
  await render.click();
  await page.waitForFunction(() => fixture.rendered.length === 1);
  assert.deepEqual(await page.evaluate(() => fixture.rendered[0]), await queued());
  assert.deepEqual((await stored()).segments[2], initial.segments[2]);
  console.log("PASS collapsed filename, BFS manager turn-off, ordinary queue payload and retained take");

  const reopened = await page.evaluate(() => fixture.load(fixture.snapshot()).segments[0].aligned_guide);
  assert.deepEqual(reopened, {enabled:false, asset:active.segments[0].aligned_guide.asset});
  console.log("PASS remembered source and off state survive reload");

  await page.evaluate(() => {
    fixture.view.close();
    fixture.paintGuide();
    fixture.pickerCalls = [];
    window.__continuityApi = async (endpoint, options) => {
      fixture.pickerCalls.push([endpoint, options.method ?? "GET"]);
    };
  });
  const mediaRequests = await mockGuideMedia(page);
  const openProjectReferences = () => confirm.getByRole("button", { name: "프로젝트 참조 영상", exact: true }).click();
  const gallery = page.getByRole("dialog", { name: "프로젝트 참조 영상", exact: true });
  const tile = name => gallery.getByRole("button", { name: new RegExp(name) });
  const chooseExisting = async name => {
    await tile(name).click();
    await gallery.waitFor({ state: "hidden" });
  };
  await open();
  await openProjectReferences();
  await gallery.waitFor({ state: "visible" });
  assert.equal(await gallery.getByRole("combobox").count(), 0);
  const group = name => gallery.getByRole("region", { name });
  assert.equal(await group("작품 레퍼런스").getByRole("button",{ name: /Warehouse dolly.*@ref-1/ }).count(), 1);
  assert.equal(await group("출연진").getByRole("button",{ name: /Actor rehearsal.*@subject/ }).count(), 1);
  assert.equal(await gallery.locator(".mmc-guide-video-tile").count(), 3, "both project videos and the cast video are available");
  const desktop = await gallery.boundingBox();
  assert.ok(desktop.width >= 760 && desktop.height >= 450, "the video list opens in a large modal");
  const actor = tile("Actor rehearsal");
  await actor.locator("img").evaluate(image => image.decode());
  assert.equal(await actor.locator("img").evaluate(image => image.naturalWidth), 96);
  await actor.hover();
  await page.waitForFunction(() => {
    const video = document.querySelector(".mmc-guide-video-tile video");
    return video && !video.paused && video.readyState >= 2 && video.currentTime > 0;
  });
  const playing = await actor.locator("video").elementHandle();
  assert.equal(await playing.evaluate(video => video.muted), true);
  assert.equal((await stored()).segments[0].aligned_guide.asset.filename, filename, "hover does not choose a guide");
  await gallery.getByRole("heading", { name: "출연진", exact: true }).hover();
  await page.waitForFunction(video => video.paused && !video.getAttribute("src"), playing);
  await actor.hover();
  await actor.locator("video").waitFor({ state: "visible" });
  const closing = await actor.locator("video").elementHandle();
  await page.keyboard.press("Escape");
  await gallery.waitFor({ state: "hidden" });
  await page.waitForFunction(video => video.paused && !video.getAttribute("src"), closing);
  assert.equal(await confirm.isVisible(), true);
  assert.equal((await stored()).segments[0].aligned_guide.asset.filename, filename);
  await openProjectReferences();
  await page.setViewportSize({ width: 390, height: 640 });
  await page.waitForFunction(() => {
    const node = document.querySelector(".mmc-guide-video-tile")?.closest('[role="dialog"]');
    if (!node) return false;
    const {left,top,right,bottom} = node.getBoundingClientRect();
    return left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1 && node.scrollWidth <= node.clientWidth + 1;
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await chooseExisting("Warehouse dolly");
  assert.equal((await stored()).segments[0].aligned_guide.asset.filename, filename, "choice is provisional until confirm");
  await confirm.getByRole("button", { name: "취소", exact: true }).click();
  assert.deepEqual((await stored()).segments[0].aligned_guide, reopened);
  assert.equal(await page.evaluate(() => fixture.commits.length), 1, "cancel must not save a provisional choice");

  await open();
  await openProjectReferences();
  await chooseExisting("Warehouse dolly");
  await enable.click();
  await confirm.waitFor({ state: "hidden" });
  const workChoice = await queued();
  assert.deepEqual(workChoice.segments[0].aligned_guide, { enabled: true, asset: {
    kind: "video", filename: workVideo, handle:"ref-1", trim: { start: 2, end: 6 }, crop,
  } });
  assert.deepEqual(workChoice.assets, active.assets, "reusing a guide leaves project references unchanged");
  assert.deepEqual(workChoice.subjects, normal.subjects, "reusing a guide leaves cast claims unchanged");
  assert.equal(workChoice.segments[1].aligned_guide, undefined);
  await open();
  const applyChange = confirm.getByRole("button", { name: "영상 변경 적용", exact: true });
  assert.equal(await applyChange.isDisabled(), true, "opening active management does not commit an unchanged video");
  await openProjectReferences();
  assert.equal(await tile("Warehouse dolly").getAttribute("aria-pressed"), "true", "show the current trimmed/cropped guide");
  assert.equal(await tile("Actor rehearsal").getAttribute("aria-pressed"), "false");
  await chooseExisting("Actor rehearsal");
  assert.equal(await confirm.locator(".mmc-guide-remove").isVisible(), false, "a provisional selection does not offer removal of the saved video");
  await applyChange.click();
  assert.equal((await queued()).segments[0].aligned_guide.asset.filename, castVideo);
  const castPromotion = await queued();
  const promoted = castPromotion.assets.filter(row => row.filename === castVideo && row.reference_owner === "project");
  assert.equal(promoted.length, 1);
  assert.equal(promoted[0].handle, castPromotion.segments[0].aligned_guide.asset.handle);
  assert.deepEqual(castPromotion.subjects, normal.subjects, "the cast keeps its original motion reference");
  assert.deepEqual(await page.evaluate(() => fixture.pickerCalls.filter(([path, method]) =>
    path.endsWith("/reference-assets") || method === "POST")), [], "reuse never opens or imports through the file picker");
  console.log("PASS grouped thumbnails, decoded muted hover playback and cleanup, responsive gallery, selection cancel, crop and trim, and no re-import");

  await page.evaluate(async ({ workVideo, crop }) => {
    const {api} = await import("/scripts/api.js");
    api.user = "guide-test-user";
    const assets = Array.from({length: 45}, (_, i) => ({
      handle: "ref-" + (i + 1), kind:"video", role:"reference", filename: workVideo.replace("Warehouse dolly", "Gallery clip " + (i + 1)),
      ...(i === 0 ? {trim:{start:.1,end:.6}, crop} : {}),
    }));
    fixture.paintGuide(fixture.load({ family:"h3", assets, segments:[{prompt:"Large gallery"}] }));
  }, {workVideo, crop});
  await open();
  await openProjectReferences();
  const framed = tile("Gallery clip 1\\.mp4");
  await framed.locator('img[src^="blob:"]').evaluate(image => image.decode());
  await framed.hover();
  await framed.locator("canvas").waitFor({state:"visible"});
  assert.equal(await framed.locator("canvas").evaluate(canvas => canvas.width > 0 && canvas.height > 0), true);
  const framedVideo = await framed.locator("video").elementHandle();
  await page.waitForFunction(video => !video.paused && video.currentTime >= .1 && video.currentTime < .6, framedVideo);
  const firstFile = workVideo.replace("Warehouse dolly", "Gallery clip 1");
  for (const route of ["/thumb", "/references"]) {
    assert.ok(mediaRequests.some(request => request.file === firstFile && request.path.endsWith(route)
      && request.user === "guide-test-user"), "named-user header on " + route);
  }
  const last = tile("Gallery clip 45");
  await last.scrollIntoViewIfNeeded();
  await page.waitForFunction(video => video.paused && !video.getAttribute("src"), framedVideo);
  await last.focus();
  await page.keyboard.press("Enter");
  await gallery.waitFor({ state: "hidden" });
  assert.match(await confirm.innerText(), /Gallery clip 45\.mp4/);
  await openProjectReferences();
  assert.equal(await last.getAttribute("aria-pressed"), "true", "preserve provisional selection when the list reopens");
  await page.evaluate(() => fixture.paintGuide(fixture.project, 1));
  await gallery.waitFor({ state: "hidden" });
  await confirm.waitFor({ state: "hidden" });
  await page.evaluate(async () => { const {api} = await import("/scripts/api.js"); delete api.user; });
  assert.equal((await queued()).segments[0].aligned_guide.asset.filename, castVideo);
  console.log("PASS long list keyboard selection, retained draft, teardown on card switch");

  await page.evaluate(() => fixture.paintGuide(fixture.load({ family: "h3", segments: [{ prompt: "No references" }] })));
  await open();
  await openProjectReferences();
  await gallery.getByText(/등록된 참조 영상이 없습니다/).waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await gallery.waitFor({ state: "hidden" });
  assert.equal(await enable.isDisabled(), true);
  assert.equal(await confirm.getByRole("button", { name: "파일 탐색기", exact: true }).isEnabled(), true);
  await confirm.getByRole("button", { name: "취소", exact: true }).click();
  console.log("PASS empty project shows an explanation and keeps the file picker available");

  await page.evaluate(({ projectId, newVideo }) => {
    const calls = [];
    window.__continuityApi = async (endpoint) => {
      calls.push(endpoint);
      if (endpoint === `/continuity/projects/${projectId}/reference-assets`) {
        return Response.json({ assets: [{ path: newVideo, name: "New guide.mp4", kind: "video",
          size: 10, mtime: 1, subfolder: "" }] });
      }
      if (endpoint === "/continuity/folders/list") return Response.json({ folders: [] });
    };
    fixture.pickerCalls = calls;
    fixture.paintGuide(fixture.project, 1);
  }, { projectId, newVideo });
  await open();
  assert.equal(await enable.isDisabled(), true);
  await confirm.getByRole("button", { name: "파일 탐색기", exact: true }).click();
  const picker = page.locator(".mmc-picker");
  try { await picker.getByText("New guide.mp4", { exact: true }).first().click(); }
  catch (error) {
    const evidence = await page.evaluate(() => ({ calls: fixture.pickerCalls, picker: document.querySelector(".mmc-picker")?.innerText }));
    throw new Error(`Project video selection failed: ${JSON.stringify(evidence)}`, { cause: error });
  }
  await picker.locator("button.mmc-add").click();
  await picker.waitFor({ state: "hidden" });
  assert.match(await confirm.innerText(), /New guide\.mp4/);
  assert.equal((await queued()).segments[1].aligned_guide, undefined, "picking alone cannot enable the guide");
  await enable.click();
  assert.equal((await queued()).segments[1].aligned_guide.asset.filename, newVideo);
  const pickerChoice = await queued();
  const workReference = pickerChoice.assets.filter(row => row.filename === newVideo && row.reference_owner === "project");
  assert.equal(workReference.length, 1);
  assert.equal(workReference[0].handle, pickerChoice.segments[1].aligned_guide.asset.handle);
  assert.equal(await page.evaluate(() => fixture.pickerCalls.filter(call => call.endsWith("/reference-assets")).length), 1);
  console.log("PASS project-owned picker, confirmation required after selection, new source active");
}).catch(error => { console.error(error); process.exitCode = 1; });
