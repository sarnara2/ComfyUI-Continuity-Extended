const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
const { withTimelinePage } = require(path.join(root, "tests/browser/timeline-page.cjs"));

const video = fs.readFileSync(path.join(root, "docs/vid/motion-fix-burst.mp4"));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aELkAAAAASUVORK5CYII=", "base64");
const routeVideo = route => {
  const range = route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), video.length - 1) : video.length - 1;
  const headers = { "accept-ranges": "bytes" };
  if (range) headers["content-range"] = `bytes ${start}-${end}/${video.length}`;
  return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", headers, body: video.subarray(start, end + 1) });
};

withTimelinePage(async page => {
  const requested = [];
  await page.route(/https:\/\/seam\.test\/(?:continuity\/(?:output\/view|thumb|projects\/.*\/references)|view)\?/, route => {
    const url = new URL(route.request().url());
    requested.push({ url, owner: route.request().headers()["comfy-user"] });
    if (url.pathname.endsWith("/thumb")) return route.fulfill({ contentType: "image/png", body: png });
    return routeVideo(route);
  });
  await page.evaluate(async () => {
    const base = "/pack/web/creator/";
    const { openProjectCardImport } = await import(base + "project-card-import.js");
    const { serializeTechnique } = await import(base + "technique-syntax.js");
    const { api } = await import("/scripts/api.js");
    api.user = "fixture-owner";
    const { S } = fixture;
    const id = {
      target: "6ed29a05-5676-4139-9e9c-977802d5c0b8",
      a: "6763d5ec-1aee-4e2d-bebb-37ed623cfd6b",
      b: "bc972fd7-8e88-4f82-93de-0bfd85f473ed",
    };
    const output = (project, file) => `project-video/${project}/video_takes/${file}.mp4 [continuity-output]`;
    const take = (project, file) => ({ filename: output(project, file), width: 832, height: 480, duration_s: 4, has_audio: true });
    const sources = [
      { id: id.a, title: "원본 프로젝트 A", revision: 1, previews: [{ path: output(id.a, "cover-a"), kind: "video" }], snapshot: { timeline: {
        render: "chained", family: "h3", refs: [],
        segments: [{ card_id: "source-a-take", prompt: "source A card", duration_s: 4, hold: true, take: take(id.a, "local-a") },
          { card_id: "source-a-empty", prompt: "source A blank", duration_s: 4 },
          { card_id: "source-a-foreign", prompt: "source A foreign take", duration_s: 4, take: take(id.b, "wrong-b") },
          { card_id: "source-a-private-clip", kind: "clip", filename: `project-ref:${id.a}/refs/private-a.mp4`, duration_s: 4, width: 832, height: 480 },
          ...Array.from({ length: 16 }, (_, n) => ({ card_id: `source-a-extra-${n}`, duration_s: 3,
            prompt: n === 0 ? serializeTechnique({ id: "personal-prompt/list-test", instance: "list-chip",
              title: "카메라 메모", text: "Keep @Hero in view." }) : "long list" }))],
      } } },
      { id: id.b, title: "원본 프로젝트 B", revision: 2, previews: [], snapshot: { timeline: {
        render: "chained", family: "h3", segments: [{ card_id: "source-b-only", prompt: "source B only", duration_s: 3 }],
      } } },
    ];
    const timeline = S.parseTimeline(JSON.stringify({ render: "chained", family: "h3",
      segments: [{ card_id: "target-card", prompt: "target original", duration_s: 4, hold: true, take: take(id.target, "existing") }],
    }));
    const view = { timeline, projectId: id.target, overlay: document.querySelector("main"), commit() { fixture.commits++; } };
    window.__continuityApi = async (url, opts = {}) => {
      fixture.requests.push([url, opts.method || "GET"]);
      if (url === "/continuity/projects")
        return Response.json({ projects: [{ id: id.target, title: "대상" }, ...sources.map(({ snapshot, ...row }) => row)] });
      if (url === `/continuity/projects/${id.target}/references/import` && opts.method === "POST") {
        if (!fixture.deferCopy) throw Error("Unexpected copy");
        fixture.copied = JSON.parse(opts.body).paths;
        await new Promise(resolve => { fixture.releaseCopy = resolve; });
        return Response.json({ assets: [{ path: `project-ref:${id.target}/refs/copied-a.mp4` }] });
      }
      const source = sources.find(item => url === `/continuity/projects/${item.id}`);
      if (source) {
        if (fixture.defer === source.id) await new Promise(resolve => { fixture.release = resolve; });
        return Response.json({ project: source, video_access: [{ project: source.id, owner: api.user, access: `grant-${source.id}` }] });
      }
      throw Error(`Unexpected call ${url}`);
    };
    fixture.commits = 0;
    fixture.id = id;
    fixture.requests = [];
    fixture.snapshots = sources.map(source => JSON.stringify(source));
    fixture.sources = sources;
    fixture.view = view;
    fixture.openImport = () => openProjectCardImport(view);
    fixture.openImport();
  });
  const modal = page.locator(".mmc-card-import");
  const projectA = modal.getByRole("button", { name: "원본 프로젝트 A" });
  const projectB = modal.getByRole("button", { name: "원본 프로젝트 B" });
  const back = modal.getByRole("button", { name: "원본 프로젝트 바꾸기" });
  assert.equal(await modal.locator("select").count(), 0);
  await projectA.waitFor();
  assert.equal(await modal.locator(".mmc-project-card").count(), 2, "current project filtered out");
  const galleryBounds = await modal.boundingBox();
  const sourceBounds = await projectA.boundingBox();
  assert.ok(galleryBounds.width > 1080 && galleryBounds.height > 744, "desktop dialog grows in both directions");
  const projectGrid = modal.locator(".mmc-card-import-projects");
  assert.equal(await projectGrid.getAttribute("data-view"), "small");
  assert.ok(sourceBounds.width >= 150 && sourceBounds.width < 220, "source thumbnails start in the small desktop grid");
  await modal.locator('[data-card-import-view="large"]').click();
  assert.equal(await projectGrid.getAttribute("data-view"), "large");
  assert.ok((await projectA.boundingBox()).width > sourceBounds.width);
  await modal.locator('[data-card-import-view="details"]').click();
  assert.equal(await projectGrid.getAttribute("data-view"), "details");
  assert.ok((await projectA.boundingBox()).width > 900);
  await modal.locator('[data-card-import-view="small"]').click();
  await page.waitForFunction(() => document.querySelector(".mmc-card-import-projects img")?.naturalWidth > 0);
  assert.ok(requested.some(({ url, owner }) => url.searchParams.get("filename")?.includes("cover-a") && owner === "fixture-owner"));
  const close = modal.getByRole("button", { name: "닫기" });
  await close.press("Shift+Tab");
  assert.equal(await projectB.evaluate(node => document.activeElement === node), true);
  await projectB.press("Tab");
  assert.equal(await close.evaluate(node => document.activeElement === node), true);
  await projectA.click();
  assert.equal(await modal.locator('[data-card-import-view="small"]').isVisible(), false);
  const cards = modal.locator(".mmc-card-import-tile");
  const scroll = modal.locator(".mmc-card-import-scroll");
  await cards.first().waitFor({timeout: 5000}).catch(async error => { console.error(await modal.innerText()); throw error; });
  assert.equal(await cards.count(), 20);
  assert.equal(await cards.nth(4).locator("small").getAttribute("title"), "Keep @Hero in view.");
  assert.ok(await scroll.evaluate(node => node.scrollHeight > node.clientHeight && node.scrollWidth <= node.clientWidth));
  assert.deepEqual(await modal.locator(".mmc-card-import-options input").evaluateAll(items => items.map(item => item.checked)), [false, false]);

  const refs = modal.getByRole("checkbox", { name: /작품 레퍼런스.*참조 파일과 설명/ });
  const cast = modal.getByRole("checkbox", { name: /출연진.*참조 파일과 프롬프트/ });
  await refs.focus();
  await refs.press("Space");
  assert.ok(await refs.isChecked());
  assert.equal(await cast.isChecked(), false);
  await cast.check();
  assert.ok(await modal.getByText("태그는 @ 형식으로 유지됩니다.", { exact: false }).isVisible());
  const player = cards.nth(0).locator(".mmc-card-preview");
  await player.locator(".mmc-card-preview-stage").hover();
  await page.waitForFunction(() => {
    const media = document.querySelector(".mmc-card-preview video");
    return media && !media.paused && media.muted;
  });
  const validOutput = requested.find(({ url }) => url.searchParams.toString().includes("local-a.mp4") && !url.pathname.endsWith("/thumb"));
  assert.equal(validOutput?.url.searchParams.get("owner"), "fixture-owner");
  assert.match(validOutput?.url.searchParams.get("access"), /^grant-/);
  assert.ok(!requested.some(({ url }) => url.href.includes("wrong-b")), "mismatched project-scoped take is not requested");
  assert.equal(await cards.nth(1).locator(".mmc-card-import-empty").count(), 1);
  assert.equal(await cards.nth(2).locator(".mmc-card-import-empty").count(), 1);
  await player.locator(".mmc-card-preview-mute").click();
  assert.deepEqual(await player.locator("video").evaluate(media => [media.muted, media.volume]), [false, 0.5]);
  const privateClip = cards.nth(3);
  await privateClip.locator(".mmc-card-import-still-box").hover();
  await privateClip.locator("video").waitFor({ state: "attached" });
  assert.ok(requested.some(({ url, owner }) => url.pathname.endsWith("/references") &&
    url.searchParams.get("path")?.includes("private-a.mp4") && owner === "fixture-owner"));

  for (const [width, height, scale] of [[1280, 900, 1], [500, 610, 1.2], [320, 480, 1.6], [640, 320, 1]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(scale => document.documentElement.style.setProperty("--mmc-type", scale), scale);
    const metrics = await modal.evaluate(dialog => ({ modal: dialog.getBoundingClientRect().toJSON(),
      button: dialog.querySelector(".mmc-project-primary").getBoundingClientRect().toJSON(),
      scroll: dialog.querySelector(".mmc-card-import-scroll").getBoundingClientRect().toJSON() }));
    assert.ok(metrics.modal.right <= width && metrics.modal.bottom <= height);
    assert.ok(metrics.button.bottom <= metrics.modal.bottom && metrics.button.width > 0, JSON.stringify(metrics));
    assert.ok(metrics.scroll.height > 40, JSON.stringify(metrics));
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => document.documentElement.style.setProperty("--mmc-type", 1));
  await back.click();
  assert.equal(await modal.locator("video").count(), 0, "source change disposes previews");
  await page.evaluate(() => { fixture.defer = fixture.id.a; });
  await projectA.click();
  await page.waitForFunction(() => !!fixture.release);
  await back.click();
  await projectB.click();
  await modal.getByText("source B only").waitFor();
  await page.evaluate(() => { fixture.release(); fixture.defer = null; });
  assert.equal(await cards.count(), 1, "stale project response cannot change selected source");
  assert.deepEqual(await modal.locator(".mmc-card-import-options input").evaluateAll(items => items.map(item => item.checked)), [false, false],
    "optional groups reset when changing source");

  await back.click();
  await projectA.click();
  await cards.nth(1).getByRole("checkbox").check();
  await cards.nth(0).getByRole("checkbox").check();
  assert.equal(await modal.locator(".mmc-project-primary").innerText(), "카드 2개 가져오기");
  await modal.locator(".mmc-project-primary").click();
  await modal.waitFor({ state: "detached" });
  const result = await page.evaluate(() => ({
    cards: fixture.view.timeline.segments,
    commits: fixture.commits,
    requests: fixture.requests,
    sourcesUnchanged: fixture.sources.every((source, index) => JSON.stringify(source) === fixture.snapshots[index]),
  }));
  assert.deepEqual(result.cards.map(card => card.prompt), ["target original", "source A card", "source A blank"]);
  assert.equal(result.cards[0].card_id, "target-card");
  assert.match(result.cards[0].take.filename, /existing\.mp4/);
  assert.ok(!result.cards[1].take);
  assert.notEqual(result.cards[1].card_id, "source-a-take");
  assert.equal(result.commits, 1);
  assert.ok(result.sourcesUnchanged);
  assert.ok(result.requests.every(([url, method]) => url.startsWith("/continuity/projects") && method === "GET"));

  await page.evaluate(() => { fixture.deferCopy = true; fixture.openImport(); });
  await projectA.click();
  await cards.nth(3).getByRole("checkbox").check();
  await modal.locator(".mmc-project-primary").click();
  await page.waitForFunction(() => !!fixture.releaseCopy);
  await page.evaluate(() => {
    fixture.view.timeline.segments[0].translations = { prompt: {
      source_kind: "original", source: "target original", text: "Translation added during the copy @img-2",
    } };
    fixture.releaseCopy();
  });
  await modal.locator(".mmc-project-note").waitFor();
  assert.equal(await page.evaluate(() => fixture.commits), 1, "a concurrent translation may add a newly reserved tag");
  assert.equal(await page.evaluate(() => fixture.view.timeline.segments.length), 3);
  assert.equal(await page.evaluate(() => fixture.view.timeline.segments[0].translations.prompt.text),
    "Translation added during the copy @img-2");
  await modal.getByRole("button", { name: "닫기" }).click();

  const prompts = await page.evaluate(async () => {
    const base = "/pack/web/creator/";
    const [importer, dialogue, techniques, translations, ranges] = await Promise.all(
      ["project-card-import", "dialogue", "technique-syntax", "translation-state", "speech-ranges"]
        .map(module => import(`${base}${module}.js`)));
    const { S } = fixture;
    const asset = (handle, filename, extra = {}) => ({ handle, filename, kind: "image", role: "reference", ...extra });
    const words = "@Hero라는 글자도 말해요.";
    const speech = dialogue.sayLine({ who: ["Hero"], language: "Korean", delivery: "says" }, words);
    const sound = `(S@Hero) ${dialogue.formatSoundCue("Sighs softly")}`;
    const camera = techniques.serializeTechnique({ id: "camera", instance: "camera-fixture", title: "카메라",
      text: "Follow @Hero and @ref-1.", recipe: { kind: "camera", version: 1, values: { actor: "@Hero" },
        opening: "Start at @ref-1", bindingSelections: { actor: [{ id: "old:Hero", handle: "Hero" }] } } });
    const expression = techniques.serializeTechnique({ id: "expression", instance: "expression-fixture", title: "표정",
      text: "Subtle expression.", recipe: { kind: "expression", version: 1, actor: "Ghost" } });
    const inscription = `@Hero "@ref-1" 안내`;
    const screenBody = `On-screen text: ${JSON.stringify(inscription)}. Display it on @ref-1.`;
    const screen = techniques.serializeTechnique({ id: "screen-text", instance: "screen-fixture", title: "화면 글자",
      text: screenBody, recipe: { kind: "screen-text", version: 1, literal: inscription, target: "@Aux", customPreview: screenBody } });
    const personal = techniques.serializeTechnique({ id: "personal-prompt/shot", instance: "personal-fixture",
      title: "내 연출", text: "Keep @Hero in view beside @ref-1." });
    const prompt = ["@Hero waits by @ref-1:first, @ref-2, @ref-3, @ref-4 and @castref-1. a@Hero.example",
      speech, sound, camera, expression, screen, personal].join("\n\n");
    const sourceCardId = "source-prompt";
    const source = { render: "chained", family: "h3",
      assets: [asset("ref-1", "source-main.png", { description: "With @Hero" }), asset("ref-2", "source-secondary.png"),
        asset("castref-1", "source-cast.png", { reference_owner: "cast" })],
      subjects: [{ handle: "Hero", from: ["castref-1"], description: "Arrives from @ref-1" }],
      segments: [{ card_id: sourceCardId, prompt, duration_s: 4,
        speech_ranges: { prompt: { version: 1, text: prompt, ranges: dialogue.automaticSpeechRanges(prompt) } },
        soundscape: "Ambient @ref-1", prompt_sections: { summary: "About @Hero" },
        refined: { body: "Refined @Hero @ref-1", fields: ["prompt"] },
        global_overrides: { enabled: true, prompt: "Global @Hero @ref-1", soundscape: "Sound @ref-2" } }],
    };
    const records = { cards: { [sourceCardId]: {
      prompt: { source_kind: "original", source_mode: "original", source: prompt, text: `번역 @Hero @ref-1\n\n${speech}` },
    } } };
    const makeTarget = (conflicts) => S.parseTimeline(JSON.stringify({ render: "chained", family: "h3",
      assets: conflicts ? [asset("ref-1", "wrong-destination.png", { reference_owner: "project" })] : [],
      subjects: conflicts ? [{ handle: "Hero", from: ["ref-1"] }, { handle: "Ghost", from: [] }, { handle: "Aux", from: [] }] : [],
      segments: [{ card_id: "destination-prompt", prompt: "Existing spare @Hero_1 @ref-4", duration_s: 4 }],
    }));
    const outcomes = [];
    for (const [references, cast, conflicts] of [[false, false, false], [false, false, true], [true, false, true],
      [false, true, true], [true, true, true]]) {
      const target = makeTarget(conflicts), paths = [];
      const bundle = importer.prepareCardImport(target, source, [0], { references, cast, translations: records });
      await importer.copyImportedMedia(bundle, fixture.id.target, async (id, picked) => {
        paths.push(...picked);
        return picked.map(path => ({ path: `project-ref:${id}/scoped/${path}` }));
      });
      importer.appendImportedCards(target, bundle);
      S.syncTimeline(target);
      const opened = S.parseTimeline(S.serializeTimeline(target, { runtime: false }));
      translations.restoreTranslationData(opened, translations.captureTranslationData(target));
      const card = opened.segments[1], [cameraChip, expressionChip, screenChip, personalChip] = techniques.parseTechniques(card.prompt);
      const [spoken] = dialogue.parseDialogue(card.prompt);
      outcomes.push({ references, cast, conflicts, paths, prompt: card.prompt, summary: card.prompt_sections.summary,
        refined: card.refined.body, override: card.global_overrides.prompt, translation: card.translations.prompt.text,
        translationSource: card.translations.prompt.source, original: opened.segments[0].prompt,
        words: spoken.words, speaker: dialogue.parseSpeech(card.prompt, spoken).who[0],
        sound: dialogue.parseNonverbal(card.prompt).map(cue => cue.raw),
        ranges: ranges.normalizeSpeechRangeRecord(card.speech_ranges?.prompt, card.prompt)?.ranges.map(range => range.kind),
        camera: cameraChip.recipe, expression: expressionChip.recipe, instances: [cameraChip.instance, expressionChip.instance],
        screen: screenChip, personal: personalChip,
        missing: S.missingPromptHandles([card.prompt], opened.assets, opened.subjects),
        sourceSubject: opened.subjects.find(row => row.description?.startsWith("Arrives")) });
    }
    const singlePrompt = "@Local with @img-3, and a disconnected @castref-1.";
    const singleSource = { segments: [{ card_id: "local-source", duration_s: 4, prompt: singlePrompt,
      assets: [asset("img-3", "local-source.png", { reference_owner: "cast" })] }],
      subjects: [{ handle: "Local", from: ["img-3"] }] };
    const singleTranslations = { cards: { "local-source": {
      prompt: { text: "번역 @Local @img-3", source: singlePrompt, source_kind: "original" },
    } } };
    const emptyTarget = S.parseTimeline(JSON.stringify({ segments: [] }));
    const single = importer.prepareCardImport(emptyTarget, singleSource, [0], { cast: true, translations: singleTranslations });
    importer.appendImportedCards(emptyTarget, single);
    S.syncTimeline(emptyTarget);
    const reopened = S.parseTimeline(S.serializeTimeline(emptyTarget, { runtime: false }));
    translations.restoreTranslationData(reopened, translations.captureTranslationData(emptyTarget));
    const singleResult = { prompt: reopened.segments[0].prompt, asset: reopened.segments[0].assets[0].handle,
      targetPool: reopened.assets.length, subject: reopened.subjects[0].from[0],
      translation: reopened.segments[0].translations.prompt.text };

    const oneCardTarget = S.parseTimeline(JSON.stringify({ segments: [{ prompt: "@Destination uses @img-1.",
      duration_s: 4, assets: [asset("img-1", "destination-local.png", { reference_owner: "cast" })] }],
      subjects: [{ handle: "Destination", from: ["img-1"] }] }));
    const excluded = importer.prepareCardImport(oneCardTarget, singleSource, [0], { cast: false });
    importer.appendImportedCards(oneCardTarget, excluded);
    S.syncTimeline(oneCardTarget);
    const anchor = (card_id, filename) => ({ card_id, filename, duration_s: 4 });
    const loopTarget = S.parseTimeline(JSON.stringify({ family: "h3", render: "chained", segments: [
      { card_id: "loop-first", prompt: "The first shot", duration_s: 4 },
      { card_id: "loop-left", prompt: "The clip's original predecessor", duration_s: 4 },
      { card_id: "loop-clip", kind: "clip", filename: "positional.mp4", duration_s: 4, continue_audio: true },
      { card_id: "loop-closure", prompt: "Close the loop", duration_s: 4, seam_pin: { mode: "loop",
        left: anchor("loop-clip", "positional.mp4"), right: anchor("loop-first", "opening.mp4") } },
    ] }));
    importer.appendImportedCards(loopTarget, importer.prepareCardImport(loopTarget, source, [0], {}));
    const loopReopened = S.parseTimeline(S.serializeTimeline(loopTarget, { runtime: false }));
    const clipIndex = loopReopened.segments.findIndex(card => card.card_id === "loop-clip");
    return { outcomes, words, inscription, singlePrompt, singleResult,
      clipConnection: [loopReopened.segments[clipIndex - 1].card_id, loopReopened.segments[clipIndex].continue_audio],
      stillDetached: {
      prompt: oneCardTarget.segments[1].prompt, missing: S.missingPromptHandles([oneCardTarget.segments[1].prompt],
        oneCardTarget.assets, oneCardTarget.subjects),
    } };
  });
  for (const row of prompts.outcomes) {
    const hero = row.conflicts ? "Hero_2" : "Hero";
    const ref = row.conflicts ? "ref-5" : "ref-1";
    assert.equal(row.prompt.split("\n")[0], `@${hero} waits by @${ref}:first, @ref-2, @ref-3, @ref-4 and @castref-1. a@Hero.example`);
    assert.equal(row.words, prompts.words);
    assert.equal(row.speaker, hero);
    assert.deepEqual(row.sound, [`(S@${hero}) (Sighs softly.)`]);
    assert.deepEqual(row.ranges, ["dialogue", "sound"]);
    assert.equal(row.summary, `About @${hero}`);
    assert.equal(row.refined, `Refined @${hero} @${ref}`);
    assert.equal(row.override, `Global @${hero} @${ref}`);
    assert.ok(row.translation.startsWith(`번역 @${hero} @${ref}`));
    assert.equal(row.translationSource, row.prompt);
    assert.equal(row.original, "Existing spare @Hero_1 @ref-4");
    assert.deepEqual(row.instances, ["camera-fixture", "expression-fixture"]);
    assert.equal(row.camera.values.actor, `@${hero}`);
    assert.equal(row.camera.opening, `Start at @${ref}`);
    assert.deepEqual(row.camera.bindingSelections, {});
    assert.equal(row.expression.actor, row.conflicts ? "Ghost_1" : "Ghost");
    const expectedScreen = `On-screen text: ${JSON.stringify(prompts.inscription)}. Display it on @${ref}.`;
    assert.equal(row.screen.text, expectedScreen, "quoted @ text is part of the exact inscription");
    assert.equal(row.screen.recipe.literal, prompts.inscription);
    assert.equal(row.screen.recipe.target, row.conflicts ? "@Aux_1" : "@Aux", "the hidden source selector must not bind the destination Cast accidentally");
    assert.equal(row.screen.recipe.customPreview, expectedScreen);
    assert.equal(row.screen.instance, "screen-fixture");
    assert.equal(row.personal.text, `Keep @${hero} in view beside @${ref}.`);
    assert.equal(row.personal.instance, "personal-fixture");
    assert.equal(row.missing.includes(hero), !row.cast);
    assert.equal(row.missing.includes(ref), !row.references);
    assert.ok(row.missing.includes("ref-3") && row.missing.includes("ref-4"));
    assert.deepEqual(row.paths, [...(row.references ? ["source-main.png", "source-secondary.png"] : []),
      ...(row.cast ? ["source-cast.png"] : [])]);
    if (row.cast) assert.deepEqual(row.sourceSubject.from, ["castref-1"]);
  }
  assert.deepEqual(prompts.singleResult, { prompt: prompts.singlePrompt, asset: "img-3", targetPool: 0,
    subject: "img-3", translation: "번역 @Local @img-3" });
  assert.equal(prompts.stillDetached.prompt, prompts.singlePrompt);
  assert.deepEqual(prompts.stillDetached.missing, ["Local", "img-3", "castref-1"]);
  assert.deepEqual(prompts.clipConnection, ["loop-left", true], "save/reopen must keep the original predecessor of a positional clip seam");
  console.log("project card import: gallery, viewport, media, independent options, prompt chips, and save/reopen passed");
}).catch(error => { console.error(error); process.exitCode = 1; });
