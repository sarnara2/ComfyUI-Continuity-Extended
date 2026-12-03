// Offline Chromium integration. The exact-job host API and image bytes are simulated.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");
const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
const roomSelector = ".mmc-sheet-room";
const legacyName = "continuity_sheet_" + "a".repeat(32);
const projectId = "11111111-1111-4111-8111-111111111111";
const projectPhoto = "project-ref:" + projectId + "/fixture/identity.png";
const legacyPath = "minimax_h3/sheets_image/" + legacyName + "/legacy.png [continuity-output]";

async function fixture(page) {
  await mountOfflineModules(page, { sourceRoot: root, html: `<!doctype html>
    <html class="dark-theme" style="--comfy-menu-bg:#171718;--fg-color:#fff;--input-text:#ddd;--descrip-text:#999;--bg-color:#202020">
    <body style="margin:0;background:#171718"></body></html>` });
  await page.route(url => url.hostname === "continuity.test" && /(?:view|thumb|lora_preview|references)$/.test(url.pathname),
    route => route.fulfill({ contentType: "image/png", body: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAHgAAABaCAIAAAD8YgW4AAAA4UlEQVR4nO3SMQ0AIADEQMD/hBjUIAYVdLoz8Enz8549+G8FGwjd8eiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEToidEToiNARoSNCR4SOCB0ROiJ0ROiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEToidEToiNARoSNCR4SOCB0ROiJ0ROiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEToidEToiNARoSNCR4SOCB0ROiJ0ROiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEXo0HticAthsFKUiAAAAAElFTkSuQmCC", "base64") }));
  await page.evaluate(async ({ legacyName, projectId, projectPhoto, legacyPath }) => {
    const { api } = await import("/scripts/api.js");
    const { installStyles } = await import("/web/creator/styles.js");
    const { setUiLocale } = await import("/web/creator/i18n.js");
    const S = await import("/web/creator/state.js");
    const { openSheet } = await import("/web/creator/sheet.js");
    const { addSheetToCast, sheetCastChoices } = await import("/web/creator/sheet-cast.js");
    const { capturePreStageSnapshot, restorePreStageSnapshot } = await import("/web/creator/prestage-snapshot.js");
    installStyles(); setUiLocale("en");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async text => { window.copiedPrompt = text; },
    } });

    const listeners = new EventTarget();
    api.clientId = "isolated-sheet-test";
    api.addEventListener = listeners.addEventListener.bind(listeners);
    api.removeEventListener = listeners.removeEventListener.bind(listeners);
    api.dispatchEvent = listeners.dispatchEvent.bind(listeners);
    const owner = { session: { current: { id: projectId } }, ensureProjectForMedia: async () => owner.session.current.id };
    const timeline = S.parseTimeline(JSON.stringify({ family: "h3", version: 2,
      segments: [{ prompt: "Card text stays unchanged." }] }));
    addSheetToCast(timeline, { files: [{ filename: legacyPath }], handle: "portrait", description: "Existing identity." });
    const node = { id: 42, properties: { continuity_sheet: {
      version: 1, title: "Existing sheet", sheet_data: { refs: { pictures: [{ imageFile: projectPhoto }] }, cells: [{ name: "Legacy view" }] },
      settings: { steps: 18 }, models: { model: "legacy-video" }, history: [{ name: legacyName }], last_run: legacyName,
    } }, mmcBody: {
      state: S.parsePreStage("{}"),
      setState(state) { this.state = state; },
      commitSheet() { window.savedSheet = capturePreStageSnapshot(node); },
    } };
    node.graph = { _nodes: [node], getNodeById: id => id === node.id ? node : null,
      setDirtyCanvas() { window.savedSheet = capturePreStageSnapshot(node); } };
    const choices = {
      model: ["minimax_h3_image_pruned_int8_convrot.safetensors"], clip: ["qwen3vl_32b_minimax_h3_int8_convrot.safetensors"],
      vae: ["minimax_h3_image_vae_fp16.safetensors"], fast_lora: ["minimax_h3_pdmd_2nfe_comfyui.safetensors"],
    };
    const layouts = {
      "wide-turnaround": { label: "Wide turnaround", view_rows: [["front", "profile-right", "back"]],
        aspect_ratio: "16:9", portrait_weight: 1.3 },
      "wide-front-angles": { label: "Wide front angles", view_rows: [["front", "three-quarter-left", "profile-left"]],
        aspect_ratio: "3:2", portrait_weight: 2.5 },
      "front-face-portrait": { label: "Portrait · frontal face close-up", view_rows: [["front"]],
        aspect_ratio: "2:3", closeups: true, single_portrait: true },
      turnaround: { label: "Classic four views", view_rows: [["front", "three-quarter-left", "profile-left", "back"]] },
      "both-sides": { label: "Both profiles", view_rows: [["front", "profile-left", "profile-right", "back"]] },
      "front-angles": { label: "Three front angles", view_rows: [["front", "three-quarter-left", "three-quarter-right"]] },
      "six-views": { label: "Six-view turnaround", view_rows: [["front", "three-quarter-left", "profile-left"],
        ["back", "three-quarter-right", "profile-right"]] },
    };
    const viewLabels = {
      front: "Front", "three-quarter-left": "Left three-quarter", "profile-left": "Left profile",
      "three-quarter-right": "Right three-quarter", "profile-right": "Right profile", back: "Back", portrait: "Face close-up",
    };
    const defaults = { title: "", layout: "turnaround", portrait_side: "left", megapixels: 4, body: "regular", framing: "source", background: "", details: "",
      faces: "none", expressions: ["Neutral", "Smile", "Surprised", "Frown"], speed: "standard", grain: "off",
      save_views: false, include_photo: false, seed: 20261014, loras: [] };
    const sampling = { row: { steps: 6, cfg: 1, sampler_name: "lcm", scheduler: "simple" },
      legacy_row: { steps: 6, cfg: 1, sampler_name: "euler", scheduler: "simple" }, step_presets: [6, 8],
      grain_custom_sigmas: true, grain_lcm_steps: 8,
      exact_sigmas: { steps: 6, samplers: ["euler", "lcm"], fallback_sampler: "euler" },
      choices: { sampler_name: ["euler", "lcm", "dpmpp_2m"], scheduler: ["simple", "normal"] } };
    const newSheetDefaults = { layout: "wide-turnaround", portrait_side: "left", megapixels: 16,
      seed: null, seed_mode: "random", sampling: { ...sampling.row, steps: 8, exact_image_sigmas: true } };
    const loraEntry = { name: "H3/sheet-wardrobe.safetensors", base: "sheet-wardrobe.safetensors",
      card_title: "Wardrobe study", preview: "image", sources: ["loose"], trained_words: ["wardrobe"], strength: 0.8 };
    const pdmd = { ...loraEntry, name: "H3/minimax_h3_pdmd_2nfe_comfyui.safetensors",
      base: "minimax_h3_pdmd_2nfe_comfyui.safetensors", card_title: "pDMD" };
    const loraFolders = [{ path: "", count: 2 }, { path: "H3", count: 2 }];
    const preferences = new Map();
    api.getUserData = async name => preferences.has(name) ? Response.json(preferences.get(name)) : new Response("", { status: 404 });
    api.storeUserData = async (name, data) => { preferences.set(name, JSON.parse(JSON.stringify(data))); return new Response(""); };
    window.sheetFixture = { node, timeline, owner, runs: [], requests: [], completed: {}, pending: ["unrelated-job"],
      cancel: [], snapshots: [], holdReceipt: false, tracks: 0, records: {}, uploads: [], deleted: [] };
    const mock = window.sheetFixture;
    const answer = (value, status = 200) => ({ ok: status < 400, status, json: async () => value });
    const output = (name, filename, role, extra = {}) => ({ name, subfolder: "minimax_h3/sheets_image_subject_object/" + name,
      filename, continuity_output: true, type: "output", kind: "image", role, width: 2688, height: 1472, ...extra });
    api.fetchApi = async (url, options = {}) => {
      const data = typeof options.body === "string" ? JSON.parse(options.body) : null;
      mock.requests.push({ url, method: options.method ?? "GET", data });
      if (url === "/continuity/sheet/image/capabilities") return answer({ available: true, models: choices,
        defaults: mock.oldBackend || mock.previousBackend ? defaults : { ...defaults, changes: "", change_refs: {},
          ...(mock.mainExpression ? { sheet_expression: "" } : {}) },
        ...(mock.oldBackend || mock.previousBackend ? {} : { change_reference_roles: ["outfit", "body", "pose", "prop", "expression"] }),
        ...(mock.oldBackend ? {} : { layouts, view_labels: viewLabels, new_sheet_defaults: newSheetDefaults }),
        ...(mock.oldBackend || mock.previousBackend ? {} : { sampling }),
        render_sizes: { "wide-turnaround": { regular: { 4:[2560,1440], 8:[3584,2016], 16:[5120,2880] } } },
        model_defaults: Object.fromEntries(Object.entries(choices).map(([key, files]) => [key, files[0]])) });
      if (url === "/continuity/sheet/image/plan") {
        const { layout, portrait_side: side, faces, changes, loras } = data.settings;
        const { label, aspect_ratio: aspect, single_portrait: portrait } = layouts[layout];
        const prefix = (loras ?? []).flatMap(row => row.enabled === false ? [] : row.triggers ?? []).join(", ");
        const appearance = changes ? "\nApply in every view:\n" + changes : "";
        const lead = prefix ? prefix + ", " : "";
        return answer({ width: 2688, height: { "16:9": 1512, "3:2": 1792, "2:3": 4032 }[aspect] ?? 1472,
          prompt: mock.longPrompt ?? lead + label + " from <Picture 1>." + (aspect && !portrait ? " Large face close-up on the " + side + "." : "") + appearance,
          face_height: faces === "none" ? 0 : 672,
          face_prompt: faces === "none" ? null : lead + "Face row from <Picture 1> and <Picture 2>." + appearance });
      }
      if (url.startsWith("/continuity/loras?")) return answer({ loras: [loraEntry, pdmd], folders: loraFolders });
      if (url === "/continuity/loras_named") return answer({ loras: data.names.includes(loraEntry.name) ? [loraEntry] : [], folders: loraFolders });
      if (url === "/continuity/sheet/image/run") {
        const number = mock.runs.length + 1;
        const run = { data, name: "continuity_h3image_sheet_" + String(number).padStart(32, "0"), prompt_id: "fixture-job-" + number };
        mock.runs.push(run); mock.pending.push(run.prompt_id);
        if (mock.holdReceipt) await new Promise(resolve => { mock.release = resolve; });
        return answer({ name: run.name, prompt_id: run.prompt_id });
      }
      if (url === "/continuity/sheet/results") return answer({ files: [output(legacyName, "legacy.png", "sheet")] });
      if (url === "/continuity/sheet/image/results") {
        const run = mock.completed[data.name];
        if (!run) return answer({ files: [] });
        const settings = run.data.settings;
        const files = [output(run.name, run.displayName ?? "sheet.png", "sheet")];
        if (settings.faces !== "none") files.push(output(run.name, "faces.png", "faces"));
        if (settings.faces !== "none" || settings.include_photo) files.push(output(run.name, "comparison.png", "composite"));
        const views = layouts[settings.layout].view_rows.flat();
        if (layouts[settings.layout].portrait_weight) {
          if (settings.portrait_side === "right") views.push("portrait");
          else views.unshift("portrait");
        }
        if (settings.save_views) views.forEach((view, index) => files.push(output(run.name, view + ".png",
          "view", { index: index + 1, view, view_label: viewLabels[view] })));
        return answer({ files });
      }
      if (url.endsWith("/export")) return answer({ saved: true, path: "fixture.png" });
      if (url === "/continuity/sheet/image/delete") {
        mock.deleted.push(data.name);
        delete mock.completed[data.name];
        return answer({ kept: false });
      }
      if (url.startsWith("/continuity/projects/") && options.body instanceof FormData) {
        const uploaded = options.body.get("file");
        mock.uploads.push(uploaded);
        return answer({ path: projectPhoto.replace("identity.png", uploaded.name), kind: "image" });
      }
      if (url.startsWith("/history/")) {
        const id = decodeURIComponent(url.split("/").at(-1));
        return answer(mock.records[id] ? { [id]: mock.records[id] } : {});
      }
      if (url === "/queue") {
        if (options.method === "POST") {
          mock.cancel.push(data);
          mock.pending = mock.pending.filter(id => !data.delete.includes(id));
        }
        return answer({ queue_pending: mock.pending.map(id => [0, id]), queue_running: [] });
      }
      return answer({});
    };

    window.openFixtureSheet = ({ restore = false } = {}) => {
      if (restore && window.savedSheet) restorePreStageSnapshot(node, window.savedSheet, 42);
      window.room = openSheet({ node, project: () => owner,
        trackSubmission: promise => { mock.tracks++; return promise; },
        references: () => [{ path: projectPhoto, label: "@portrait" }, ...Array.from({ length: 7 }, (_, index) => ({
          path: projectPhoto.replace("identity.png", "identity-" + index + ".png"), label: "@extra" + index,
        }))],
        peer: () => ({
          sheetCast: () => sheetCastChoices(timeline),
          attachSheet: request => ({ handle: addSheetToCast(timeline, request).handle }),
        }),
      });
    };
    window.finishFixtureSheet = (index, duration) => {
      const run = mock.runs[index];
      mock.completed[run.name] = run;
      mock.pending = mock.pending.filter(id => id !== run.prompt_id);
      const end = Date.now();
      const start = end - duration;
      if (duration) {
        mock.records[run.prompt_id] = { status: { status_str: "success", messages: [
          ["execution_start", { timestamp: start }], ["execution_success", { timestamp: end }],
        ] } };
        listeners.dispatchEvent(new CustomEvent("execution_start", { detail: { prompt_id: run.prompt_id, timestamp: start } }));
      }
      listeners.dispatchEvent(new CustomEvent("execution_success", { detail: { prompt_id: run.prompt_id, timestamp: end } }));
    };
    window.openFixtureSheet();
  }, { legacyName, projectId, projectPhoto, legacyPath });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1480, height: 960 } });
  const errors = [], external = [], results = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.hostname !== "continuity.test") external.push(url.href);
  });
  const test = async (name, action) => { await action(); results.push(name); console.log("PASS " + name); };
  const room = () => page.locator(roomSelector);
  const openRun = async name => {
    const run = room().locator('[data-sheet-run="' + name + '"]');
    await run.click();
    await room().locator(".mmc-sheet-result-detail .mmc-sheet-image-card").first().waitFor();
  };
  const currentRun = async index => openRun(await page.evaluate(i => sheetFixture.runs[i].name, index));
  const tab = name => room().locator('[data-sheet-tab="' + name + '"]');
  const labelled = name => room().locator("label,div.mmc-sheet-field")
    .filter({ has: page.getByText(name, { exact: true }) }).locator("select,input,textarea,[contenteditable]");
  const button = name => room().getByRole("button", { name, exact: true });
  const expressionSlot = async number => {
    await room().getByRole("button", { name: /^Facial expression(?: ·|$)/ }).click();
    const modal = page.getByRole("dialog", { name: "Facial expression", exact: true });
    await modal.locator('[data-sheet-expression-slot="' + number + '"]').click();
    return modal;
  };
  const setting = key => room().locator('[data-sheet-setting="' + key + '"]');
  const pick = async (key, id) => {
    await setting(key).click();
    await page.locator('.mmc-sheet-choice-dialog [data-sheet-option="' + id + '"]').click();
  };
  const evidence = process.env.CONTINUITY_UX_SCREENSHOT_DIR;
  const shot = async (name, target) => {
    if (!evidence) return;
    fs.mkdirSync(evidence, { recursive: true });
    await target.screenshot({ path: path.join(evidence, name + ".png") });
  };
  try {
    await fixture(page);
    await test("Old and new character-sheet URLs, Cast locators and native-output scopes stay distinct", async () => {
      const checked = await page.evaluate(async () => {
        const { sheetFile, managedSheetUrl } = await import("/web/creator/sheet-support.js");
        const { sheetCastFiles } = await import("/web/creator/sheet-cast.js");
        const { viewUrl } = await import("/web/creator/api.js");
        const shelves = ["minimax_h3/sheets_image", "minimax_h3/sheets_image_subject_object"];
        const filename = "portrait_002.png";
        const base = location.href;
        const addresses = shelves.map(subfolder => sheetFile("/api/view?" + new URLSearchParams({
          filename, subfolder, type: "output", scope: "managed",
        }), base));
        const parsed = addresses.map(row => {
          const [{filename: ref}] = sheetCastFiles([{ filename: row.subfolder + "/" + filename + " [continuity-output]" }]);
          const url = new URL(viewUrl(ref), base);
          return [url.pathname, url.searchParams.get("subfolder"), url.searchParams.get("scope")];
        });
        const old = "/api/view?" + new URLSearchParams({filename, subfolder:shelves[0], scope:"managed", type:"output"});
        const rewrite = new URL(managedSheetUrl(old, [addresses[1]], base), base);
        const unmanaged = old.replace("scope=managed", "scope=legacy");
        return { parsed, rewritten: [rewrite.pathname, rewrite.searchParams.get("subfolder")],
          native: managedSheetUrl(unmanaged, [addresses[1]], base) === unmanaged };
      });
      const next = "minimax_h3/sheets_image_subject_object";
      assert.deepEqual(checked.parsed.map(row => row.slice(1)), [["minimax_h3/sheets_image","managed"],[next,"managed"]]);
      assert.ok(checked.parsed.every(([route]) => route.endsWith("/continuity/output/view")));
      assert.deepEqual(checked.rewritten, ["/api/continuity/output/view", next]);
      assert.equal(checked.native, true);
    });
    await test("Desktop settings fit without a scrollbar and keep the existing preview on the right", async () => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await tab("settings").click();
      const geometry = await room().evaluate(dialog => {
        const body = dialog.querySelector(".mmc-sheet-body");
        const form = body.querySelector(".mmc-sheet-settings-column");
        const rail = body.querySelector(".mmc-sheet-preview-rail");
        const media = rail.querySelector(".mmc-sheet-render-preview");
        return { width: dialog.offsetWidth, vertical: body.scrollHeight - body.clientHeight,
          horizontal: body.scrollWidth - body.clientWidth, right: rail.offsetLeft > form.offsetLeft,
          onePreview: body.querySelectorAll(".mmc-sheet-render-preview").length === 1,
          firstPreview: rail.firstElementChild === media };
      });
      assert.ok(geometry.width > 1300);
      assert.ok(geometry.vertical <= 1 && geometry.horizontal <= 1, JSON.stringify(geometry));
      assert.ok(geometry.right && geometry.onePreview && geometry.firstPreview);
      await tab("results").click();
      await page.setViewportSize({ width: 1480, height: 960 });
    });
    await test("Legacy sheet history opens in the replacement workspace without changing the existing cast link", async () => {
      await openRun(legacyName);
      await room().locator(".mmc-sheet-image-card").first().waitFor();
      const before = await page.evaluate(() => ({
        state: sheetFixture.node.properties.continuity_sheet,
        description: sheetFixture.timeline.subjects[0].description,
        files: [...sheetFixture.timeline.assets, ...sheetFixture.timeline.segments[0].assets].map(asset => asset.filename),
      }));
      assert.equal(before.state.version, 2);
      assert.equal(before.state.reference, projectPhoto);
      assert.equal(before.state.history[0].engine, "legacy");
      assert.equal(before.state.legacy.settings.steps, 18);
      assert.equal(before.description, "Existing identity.");
      assert.deepEqual(before.files, [legacyPath]);
      await button("Save PNG…").click();
      await page.waitForFunction(() => sheetFixture.requests.some(item => item.url === "/continuity/sheet/export"));
    });
    await test("Shared results open a separate detail and return to the same page, filter, scroll and keyboard focus", async () => {
      const previewState = () => page.evaluate(() => [room.resultName, room.runPreview.result,
        sheetFixture.node.properties.continuity_sheet.last_run]);
      const beforePreview = await previewState();
      assert.equal(beforePreview[0], legacyName);
      await page.evaluate(async () => {
        const { api } = await import("/scripts/api.js");
        const previous = api.fetchApi;
        const runs = Array.from({length: 169}, (_, i) => {
          const name = "continuity_h3image_sheet_" + (900 + i).toString(16).padStart(32,"0");
          const cover = {filename: "shared-" + i + ".png", subfolder: "minimax_h3/sheets_image_subject_object",
            type: "output", continuity_output: true, role: "sheet", run: name, width: 1280, height: 720};
          return {name, cover, title: cover.filename, engine: "h3image", file_count: 2,
            created_at: new Date(2026, 9, 26 - i, 12).getTime(), elapsed_ms: 1200};
        });
        window.sharedTest = {detailReads: [], pages: [], restore() { api.fetchApi = previous; }};
        api.fetchApi = async (url, options) => {
          if (url.startsWith("/continuity/sheet/image/library?")) {
            const q = new URL(url, location.href).searchParams;
            const matches = runs.filter(row => row.title.includes(q.get("query")) &&
              (!q.has("from_ms") || row.created_at >= Number(q.get("from_ms"))) &&
              (!q.has("until_ms") || row.created_at < Number(q.get("until_ms"))));
            const start = Number(q.get("cursor") || 0);
            sharedTest.pages.push(start);
            if (start===48 && !sharedTest.failed) {
              sharedTest.failed=true;
              return {ok:false,status:503,json:async()=>({error:"Test page retry"})};
            }
            if (q.get("query")==="delayed") await new Promise(done=>{sharedTest.release=done;});
            const rows=matches.slice(start,start+24);
            if(start && rows.length) rows.unshift(matches[start-1]);
            return {ok:true,json:async()=>({runs:rows, next_cursor:matches.length>start+24 ? String(start+24) : null})};
          }
          if (url === "/continuity/sheet/image/results") {
            const run = runs.find(r => r.name === JSON.parse(options.body).name);
            if (run) {
              sharedTest.detailReads.push(run.name);
              return {ok:true,json:async()=>({files:[run.cover, {...run.cover, filename: "variant.png", role: "faces"}]})};
            }
          }
          return previous(url, options);
        };
        room.invalidateLibrary(); room.show("results");
      });
      await page.waitForFunction(() => room.libraryRows.size >= 24);
      assert.deepEqual(await page.evaluate(() => sharedTest.detailReads), []);
      assert.equal(await button("Load more").count(),0);
      const body = room().locator(".mmc-sheet-body");
      assert.ok((await room().boundingBox()).width > 1060);
      await page.setViewportSize({width:640,height:460});
      for(let count=48;count<=192;count+=24) {
        await body.evaluate(el=>el.scrollTop=el.scrollHeight);
        if(count===72) {
          const retry=room().getByRole("button",{name:"Retry",exact:true});
          await retry.waitFor();
          assert.equal(await page.evaluate(()=>sharedTest.pages.filter(n=>n===48).length),1);
          await retry.click();
        }
        await page.waitForFunction(n=>room.libraryRows.size>=n,Math.min(count,169));
      }
      await body.evaluate(el=>el.scrollTop=el.scrollHeight);
      const last = room().getByRole("button",{name:/shared-168\.png/}).first();
      await last.waitFor();
      assert.ok(await room().locator(".mmc-sheet-run-card img").count()<100);
      await last.focus();
      const beforeScroll = await body.evaluate(el => el.scrollTop);
      assert.ok(beforeScroll > 0, "page two has a saved scroll position");
      await last.press("Enter");
      await room().getByText("variant.png", {exact:true}).waitFor();
      assert.equal(await room().locator(".mmc-sheet-run-card,.mmc-sheet-library-filters").count(), 0);
      const back = room().locator(".mmc-sheet-list-back");
      assert.ok(await back.evaluate(el => el === document.activeElement));
      for (const [width,height,scale] of [[1920,1080,1],[320,440,1.6],[640,460,1]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(async scale => (await import("/web/creator/styles.js")).applyTextScale(scale), scale);
        const bounds = await room().evaluate(node => {
          const body = node.querySelector(".mmc-sheet-body"), image = node.querySelector(".mmc-sheet-image-card img");
          const back = node.querySelector(".mmc-sheet-list-back").getBoundingClientRect();
          return {dialog:node.getBoundingClientRect().toJSON(), body:body.getBoundingClientRect().toJSON(),
            back:back.toJSON(), image:image.getBoundingClientRect().toJSON(), fit:getComputedStyle(image).objectFit,
            overflow:body.scrollWidth - body.clientWidth};
        });
        assert.ok(bounds.dialog.right <= width && bounds.dialog.bottom <= height && bounds.overflow <= 1, JSON.stringify(bounds));
        assert.equal(bounds.fit,"contain");
        assert.ok(bounds.image.width <= bounds.body.width && bounds.image.height <= height);
        assert.ok(bounds.back.x < bounds.body.x+30 && bounds.back.y >= bounds.body.y && bounds.back.y < bounds.body.y+30);
      }
      await back.press("Enter");
      assert.equal(await page.evaluate(()=>room.libraryRows.size),169);
      assert.ok(await last.evaluate(el => el === document.activeElement));
      assert.ok(Math.abs(await body.evaluate(el => el.scrollTop) - beforeScroll) < 2);
      await page.setViewportSize({width:1480,height:960});
      const filter = room().getByRole("searchbox", {name:"Filter by filename"});
      await filter.fill("delayed");
      await page.waitForFunction(()=>!!sharedTest.release);
      await filter.fill("shared-168.png");
      await page.waitForFunction(() => document.querySelectorAll(".mmc-sheet-run-card").length === 1);
      await page.evaluate(()=>sharedTest.release());
      await room().locator(".mmc-sheet-run-card").click();
      await room().getByText("variant.png", {exact:true}).waitFor();
      assert.deepEqual(await previewState(), beforePreview, "browsing and filtering do not rewrite the completed render preview");
      assert.equal(await page.evaluate(() => sharedTest.detailReads.length), 1);
      assert.equal(await room().locator(".mmc-sheet-run-card").count(),0);
      await back.click();
      assert.equal(await filter.inputValue(),"shared-168.png");
      assert.equal(await room().locator(".mmc-sheet-image-card").count(), 0);
      await filter.fill("");
      await page.waitForFunction(() => room.libraryRows.size>=24);
      await room().getByLabel("From date", {exact:true}).fill("2026-10-26");
      await page.waitForFunction(() => document.querySelectorAll(".mmc-sheet-run-card").length === 1);
      assert.match(await room().locator(".mmc-sheet-run-card").textContent(), /shared-0\.png/);
      const dialogBefore = await room().boundingBox();
      await tab("photo").click();
      assert.deepEqual(await room().boundingBox(), dialogBefore);
      await page.evaluate(() => {
        sharedTest.restore(); room.libraryFilters = {query:"",from:"",until:""};
        room.invalidateLibrary();
      });
    });
    await test("Registered photographs use one list of thumbnail cards", async () => {
      await tab("photo").click();
      await button("From PreStage or cast").click();
      const photos = page.getByRole("dialog", { name: "Registered photos", exact: true });
      await photos.locator(".mmc-sheet-photo-thumb img").first().waitFor();
      assert.equal(await photos.locator(".mmc-sheet-photo-thumb img").count(), 8);
      await photos.locator(".mmc-sheet-photo-thumb img").first().evaluate(image => image.decode());
      assert.equal(await photos.locator(".mmc-sheet-photo-thumb").first().getAttribute("aria-pressed"), "true");
      await shot("desktop-photo-grid", photos);
      assert.equal(await photos.getByRole("button", { name: /^(Previous|Next)$/ }).count(), 0);
      await photos.getByRole("button", { name: "@portrait", exact: true }).click();
      await photos.waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => sheetFixture.node.properties.continuity_sheet.reference), projectPhoto);
    });
    await test("Six directions preview the actual slot arrangement and use separate face and side PNGs", async () => {
      await page.waitForFunction(() => window.room?.cap?.available);
      await tab("settings").click();
      await setting("layout").click();
      const options = page.locator(".mmc-sheet-choice-dialog");
      await options.locator('[data-sheet-option="closeup-turnaround"]').waitFor({ state: "attached" });
      assert.equal(await options.locator("[data-sheet-option]").count(), 8);
      assert.equal(await options.locator('[data-sheet-preview="layout"]').count(), 8);
      assert.equal(await options.getByRole("button", { name: /^(Previous|Next)$/ }).count(), 0);
      assert.equal(await options.locator('[data-sheet-option="six-views"] .mmc-sheet-visual-view').count(), 6);
      await shot("designer-layout-presets", options);
      await options.locator('[data-sheet-option="six-views"]').click();
      await pick("body", "short");
      await pick("faces", "angles");
      await pick("save_views", "yes");
      await pick("include_photo", "yes");
      const visual = room().locator(".mmc-sheet-settings-preview");
      assert.equal(await visual.locator(".mmc-sheet-visual-view").count(), 10);
      assert.equal(await visual.locator(".mmc-sheet-visual-reference img").count(), 1);
      assert.equal(await visual.locator(".composed").evaluate(node => node.style.getPropertyValue("--sheet-body-ratio")), "1.7");
      await shot("desktop-sheet-designer", room());
      await button("What the model reads").click();
      const prompt = page.getByRole("dialog", { name: "What the model reads", exact: true });
      await prompt.getByText("Six-view turnaround from <Picture 1>.", { exact: true }).waitFor();
      await prompt.getByText("Face row from <Picture 1> and <Picture 2>.", { exact: true }).waitFor();
      assert.equal(await prompt.locator(".mmc-sheet-prompt-block pre").count(), 2);
      await shot("desktop-model-text", prompt);
      await prompt.getByRole("region", { name: "Face row", exact: true })
        .getByRole("button", { name: "Copy prompt", exact: true }).click();
      assert.equal(await page.evaluate(() => copiedPrompt), "Face row from <Picture 1> and <Picture 2>.");
      await page.keyboard.press("Escape");
      await button("Generate sheet").click();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.active?.prompt_id === "fixture-job-1");
      const data = await page.evaluate(() => sheetFixture.runs[0].data);
      assert.equal(data.reference, projectPhoto);
      assert.equal(data.settings.layout, "six-views");
      assert.equal(data.settings.faces, "angles");
      assert.equal(data.settings.speed, "standard");
      assert.equal(data.settings.save_views, true);
      await page.evaluate(() => finishFixtureSheet(0));
      await tab("results").click();
      await currentRun(0);
      await room().locator(".mmc-sheet-image-card").nth(8).waitFor();
      assert.equal(await room().locator(".mmc-sheet-image-card").count(), 9);
      const pic = room().locator(".mmc-sheet-image-card").filter({ hasText: /Right profile/ });
      await pic.getByRole("button", { name: "Save PNG…", exact: true }).click();
      await page.waitForFunction(() => sheetFixture.requests.some(r => r.url === "/continuity/sheet/image/export" && r.data.filename === "profile-right.png"));
    });
    await test("The clean native sheet can extend existing Cast without removing its legacy reference", async () => {
      await button("Add to existing cast").click();
      const modal = page.getByRole("dialog", { name: "Add to existing cast", exact: true });
      assert.equal(await modal.locator(".mmc-sheet-photo-thumb img").count(), 1);
      await modal.getByRole("button", { name: "Attach", exact: true }).click();
      await modal.waitFor({ state: "detached" });
      const state = await page.evaluate(() => {
        const { timeline } = sheetFixture;
        const member = timeline.subjects[0];
        const assets = [...timeline.assets, ...timeline.segments[0].assets];
        return { handle: member.handle, description: member.description, files: member.from.map(handle => assets.find(file => file.handle === handle).filename) };
      });
      assert.equal(state.handle, "portrait");
      assert.equal(state.description, "Existing identity.");
      assert.equal(state.files[0], legacyPath);
      assert.match(state.files[1], /continuity_h3image_sheet_\w+\/sheet\.png \[continuity-output\]$/);
      assert.equal(state.files.length, 2);
    });
    await test("Fast expressions and authored photo settings survive reopening and cancel only their own queued job", async () => {
      await tab("photo").click();
      await labelled("Photo padding (px)").fill("24");
      await tab("settings").click();
      await pick("layout", "both-sides");
      await pick("faces", "expressions");
      let modal = await expressionSlot(2);
      await modal.locator("[data-sheet-expression-prompt]").fill("wry half smile");
      await modal.locator("[data-sheet-expression-save]").click();
      await pick("grain", "strong");
      await pick("speed", "fast");
      assert.equal(await setting("grain").isDisabled(), true);
      const seedInput = room().locator(".mmc-sheet-seed-input");
      await room().locator('[data-sheet-seed-mode="random"]').click();
      const chosenSeed = await seedInput.inputValue();
      assert.match(chosenSeed, /^\d+$/);
      assert.equal(await seedInput.evaluate(input => input.readOnly), true);
      await page.evaluate(() => {
        const node = sheetFixture.node;
        node.properties.continuity_sheet.models.model = "ssd-h3-image\\minimax_h3_image_pruned_int8_convrot.safetensors";
        node.mmcBody.commitSheet();
      });
      await button("Close").click();
      await page.evaluate(() => openFixtureSheet({ restore: true }));
      await tab("settings").click();
      assert.match(await setting("speed").innerText(), /Fast pDMD/);
      assert.equal(await room().locator('[data-sheet-seed-mode="random"]').getAttribute("aria-pressed"), "true");
      assert.equal(await seedInput.inputValue(), chosenSeed);
      assert.equal(await room().locator('[data-sheet-setting="model"],[data-sheet-setting="clip"],[data-sheet-setting="vae"]').count(), 0);
      assert.equal(await room().getByRole("heading", {name:"Sheet LoRAs",exact:true}).count(), 1);
      modal = await expressionSlot(2);
      assert.equal(await modal.locator("[data-sheet-expression-prompt]").evaluate(field => field.value), "wry half smile");
      await modal.locator("[data-sheet-expression-save]").click();
      await button("Generate sheet").click();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.active?.prompt_id === "fixture-job-2");
      const fast = await page.evaluate(() => sheetFixture.runs[1].data);
      assert.equal(fast.models.model, "minimax_h3_image_pruned_int8_convrot.safetensors");
      assert.equal(fast.model_source, "prestage");
      assert.equal(fast.settings.faces, "expressions");
      assert.equal(fast.settings.layout, "both-sides");
      assert.equal(fast.settings.expressions[1], "wry half smile");
      assert.equal(fast.padding, 24);
      assert.equal(fast.models.fast_lora, "minimax_h3_pdmd_2nfe_comfyui.safetensors");
      assert.equal(fast.settings.seed, Number(chosenSeed));
      assert.equal(await seedInput.inputValue(), chosenSeed);
      await button("Cancel sheet work").click();
      await page.waitForFunction(() => sheetFixture.cancel.length === 1);
      assert.deepEqual(await page.evaluate(() => sheetFixture.cancel), [{ delete: ["fixture-job-2"] }]);
      assert.deepEqual(await page.evaluate(() => sheetFixture.pending), ["unrelated-job"]);
      await page.waitForFunction(() => !sheetFixture.node.properties.continuity_sheet.active);
      await page.waitForFunction(previous =>
        /^\d+$/.test(document.querySelector(".mmc-sheet-seed-input")?.value)
        && document.querySelector(".mmc-sheet-seed-input").value !== previous, chosenSeed);
    });
    await test("A Fast expression job resumes across closing and reopens with a distinct face row", async () => {
      await button("Generate sheet").click();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.active?.prompt_id === "fixture-job-3");
      await button("Close").click();
      await page.evaluate(() => openFixtureSheet({ restore: true }));
      await page.waitForFunction(() => sheetFixture.requests.some(item => item.url === "/history/fixture-job-3"));
      assert.equal(await button("Cancel sheet work").isEnabled(), true);
      await page.evaluate(() => finishFixtureSheet(2));
      await tab("results").click();
      await currentRun(2);
      await room().getByText("Face close-ups", { exact: true }).waitFor();
      assert.equal(await room().locator(".mmc-sheet-image-card").count(), 7);
      const snapshot = await page.evaluate(() => JSON.parse(savedSheet).sheet);
      assert.equal(snapshot.active, null);
      assert.equal(snapshot.settings.expressions[1], "wry half smile");
      assert.ok(snapshot.history.some(run => run.name === legacyName && run.engine === "legacy"), JSON.stringify(snapshot.history));
    });
    await test("With the previous backend loaded, the classic preset remains usable and new directions cannot run as classic", async () => {
      await page.evaluate(() => { sheetFixture.oldBackend = true; openFixtureSheet({ restore: true }); });
      await tab("settings").click();
      await room().getByText("This preset becomes available after ComfyUI loads the updated sheet backend.", { exact: true }).waitFor();
      assert.equal(await button("Generate sheet").isDisabled(), true);
      assert.equal(await button("What the model reads").isDisabled(), true);
      await pick("layout", "turnaround");
      await button("Generate sheet").waitFor({ state: "visible" });
      assert.equal(await button("Generate sheet").isEnabled(), true);
      assert.equal(await page.evaluate(() => sheetFixture.runs.length), 3);
      await page.evaluate(() => { sheetFixture.oldBackend = false; openFixtureSheet({ restore: true }); });
    });
    await test("Korean compact controls fit the viewport and long prompts stay fully readable", async () => {
      await page.setViewportSize({ width: 382, height: 667 });
      await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        const { applyTextScale } = await import("/web/creator/styles.js");
        setUiLocale("ko"); applyTextScale(1.35); openFixtureSheet({ restore: true });
      });
      await tab("settings").click();
      const textSize = await room().evaluate(node => Number.parseFloat(getComputedStyle(node).fontSize));
      assert.ok(textSize <= 17 && textSize >= 13, String(textSize));
      await setting("layout").click();
      const dialog = page.locator(".mmc-sheet-choice-dialog");
      const within = target => target.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
          && node.scrollWidth <= node.clientWidth + 1;
      });
      assert.equal(await within(dialog), true);
      await shot("compact-korean-presets", dialog);
      await page.keyboard.press("Escape");
      await button("모델이 읽는 문장").click();
      const prompt = page.getByRole("dialog", { name: "모델이 읽는 문장", exact: true });
      await prompt.locator("pre").first().waitFor();
      assert.equal(await within(prompt), true);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 320, height: 440 });
      await page.evaluate(async () => {
        const { applyTextScale } = await import("/web/creator/styles.js");
        applyTextScale(1.6);
        sheetFixture.longPrompt = Array.from({ length: 30 }, (_, index) => "Preserve source detail " + index + ".").join("\n");
        openFixtureSheet({ restore: true });
      });
      await tab("photo").click();
      await button("프리스테이지·출연진에서 선택").click();
      const photos = page.locator(".mmc-sheet-photo-menu");
      assert.equal(await photos.locator(".mmc-sheet-photo-thumb").count(), 8);
      assert.equal(await photos.getByRole("button", { name: /^(이전|다음)$/ }).count(), 0);
      assert.equal(await within(photos), true);
      await page.keyboard.press("Escape");
      await tab("settings").click();
      await setting("layout").click();
      const directionList = dialog.locator(".mmc-sheet-choice-grid");
      await directionList.locator("[data-sheet-option]").last().waitFor({ state: "attached" });
      assert.equal(await directionList.locator("[data-sheet-option]").count(), 8);
      assert.equal(await within(dialog), true);
      await directionList.evaluate(node => { node.scrollTop = 0; });
      await directionList.hover();
      await page.mouse.wheel(0, 160);
      await page.waitForFunction(() => document.querySelector(".mmc-sheet-choice-dialog.is-scrollable .mmc-sheet-choice-grid")?.scrollTop > 0);
      assert.equal(await dialog.evaluate(node => node.parentElement.scrollTop), 0);
      await page.keyboard.press("Escape");
      await button("모델이 읽는 문장").click();
      const firstPrompt = prompt.locator(".mmc-sheet-prompt-block").first();
      const sourceText = await page.evaluate(() => sheetFixture.longPrompt);
      await firstPrompt.locator("pre").waitFor();
      assert.equal(await firstPrompt.locator("pre").textContent(), sourceText);
      assert.equal(await prompt.getByRole("button", { name: /^(이전|다음)$/ }).count(), 0);
      assert.equal(await prompt.evaluate(node => node.scrollWidth <= node.clientWidth + 1
        && node.parentElement.scrollHeight > node.parentElement.clientHeight), true);
      await firstPrompt.getByRole("button", { name: "프롬프트 복사", exact: true }).click();
      assert.equal(await page.evaluate(() => copiedPrompt === sheetFixture.longPrompt), true);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1480, height: 960 });
      await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        const { applyTextScale } = await import("/web/creator/styles.js");
        setUiLocale("en"); applyTextScale(1); delete sheetFixture.longPrompt; openFixtureSheet({ restore: true });
      });
    });
    await test("Switching projects during a delayed receipt never writes the old job into the new sheet", async () => {
      await page.evaluate(() => { sheetFixture.holdReceipt = true; });
      await button("Generate sheet").click();
      await page.waitForFunction(() => !!sheetFixture.release);
      await page.evaluate(() => {
        sheetFixture.owner.session.current = { id: "22222222-2222-4222-8222-222222222222" };
        sheetFixture.node.properties.continuity_sheet = { version: 2, reference: "", settings: {}, models: {}, history: [], active: null };
        sheetFixture.release();
      });
      await page.waitForFunction(() => sheetFixture.cancel.length === 2);
      const after = await page.evaluate(() => ({
        newState: sheetFixture.node.properties.continuity_sheet, cancelled: sheetFixture.cancel, tracks: sheetFixture.tracks,
      }));
      assert.deepEqual(after.newState.history, []);
      assert.equal(after.newState.active, null);
      assert.deepEqual(after.cancelled.at(-1), { delete: ["fixture-job-4"] });
      assert.equal(after.tracks, 4);
    });
    await test("New sheets default to 16:9 with a large left close-up and three full-body panels", async () => {
      await page.evaluate(({ projectId, projectPhoto }) => {
        sheetFixture.holdReceipt = false;
        sheetFixture.owner.session.current = { id: projectId };
        sheetFixture.node.properties.continuity_sheet = { version: 2, reference: projectPhoto,
          settings: {}, models: {}, history: [], active: null };
        openFixtureSheet();
      }, { projectId, projectPhoto });
      await setting("layout").getByText("Wide turnaround", { exact: true }).waitFor();
      assert.equal(await setting("framing").count(), 0);
      assert.equal(await setting("body").count(), 0);
      assert.equal(await room().locator(".mmc-sheet-preview-aspect").textContent(), "16:9");
      await setting("megapixels").getByText("16 MP", { exact: true }).waitFor();
      assert.equal(await setting("megapixels").locator(".mmc-sheet-choice-metric").innerText(), "5120 × 2880 · 14.06 MP");
      const row = room().locator("[data-sheet-sampling]");
      assert.match(await row.innerText(), /8 steps/);
      assert.match(await row.innerText(), /cfg 1\.0/i);
      await row.getByText("lcm", { exact: true }).waitFor();
      await row.getByText("simple", { exact: true }).waitFor();
      const seed = room().locator(".mmc-sheet-seed-pill");
      assert.equal(await seed.locator('[data-sheet-seed-mode="random"]').getAttribute("aria-pressed"), "true");
      const visibleSeed = await seed.locator("input").inputValue();
      assert.match(visibleSeed, /^\d+$/);
      await button("What the model reads").click();
      const prompt = page.getByRole("dialog", { name: "What the model reads", exact: true });
      await prompt.locator("pre").first().waitFor();
      const sent = await page.evaluate(() => sheetFixture.requests.filter(request => request.url.endsWith("/plan")).at(-1).data.settings);
      assert.deepEqual(sent.sampling, { steps: 8, cfg: 1, sampler_name: "lcm", scheduler: "simple", exact_image_sigmas: true });
      assert.equal(sent.megapixels, 16);
      assert.equal(sent.seed, Number(visibleSeed));
      await page.keyboard.press("Escape");
      const frame = room().locator('.mmc-sheet-settings-preview [data-sheet-wide-aspect="16:9"]');
      const widths = await frame.locator(".mmc-sheet-visual-view").evaluateAll(panels =>
        panels.map(panel => panel.getBoundingClientRect().width));
      assert.equal(widths.length, 4);
      assert.ok(widths[0] / widths[1] > 1.2);
      assert.ok(Math.abs(widths[1] - widths[3]) < 1);
      assert.equal(await frame.locator('[data-sheet-portrait-side="left"]').count(), 1);
      const aspect = await frame.evaluate(node => node.clientWidth / node.clientHeight);
      assert.ok(Math.abs(aspect - 16 / 9) < 0.04, String(aspect));
      await setting("layout").click();
      await shot("wide-direction-presets", page.locator(".mmc-sheet-choice-dialog"));
      await page.keyboard.press("Escape");
      await shot("wide-left-16x9", room().locator(".mmc-sheet-settings-preview"));
    });
    await test("3:2 and right close-up survive save, match the plan, and retain the portrait in individual exports", async () => {
      await pick("layout", "wide-front-angles");
      await pick("portrait_side", "right");
      await pick("faces", "angles");
      await pick("save_views", "yes");
      await pick("include_photo", "yes");
      await button("Close").click();
      await page.evaluate(() => openFixtureSheet({ restore: true }));
      await setting("portrait_side").getByText("Close-up on the right", { exact: true }).waitFor();
      const preview = room().locator(".mmc-sheet-settings-preview");
      assert.equal(await preview.locator(".mmc-sheet-preview-aspect").textContent(), "3:2");
      const frame = preview.locator('[data-sheet-wide-aspect="3:2"]');
      assert.equal(await frame.locator(".mmc-sheet-visual-view").last().getAttribute("data-sheet-portrait-side"), "right");
      assert.equal(await preview.locator(".mmc-sheet-visual-reference img").count(), 1);
      assert.equal(await preview.locator(".mmc-sheet-visual-view").count(), 8);
      const aspect = await frame.evaluate(node => node.clientWidth / node.clientHeight);
      assert.ok(Math.abs(aspect - 3 / 2) < 0.04, String(aspect));
      await shot("wide-right-3x2-comparison", preview);
      await button("What the model reads").click();
      const prompt = page.getByRole("dialog", { name: "What the model reads", exact: true });
      await prompt.getByText("Wide front angles from <Picture 1>. Large face close-up on the right.", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await button("Generate sheet").click();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.active?.prompt_id === "fixture-job-5");
      const data = await page.evaluate(() => ({
        plan: sheetFixture.requests.filter(request => request.url.endsWith("/plan")).at(-1).data,
        run: sheetFixture.runs.at(-1).data,
      }));
      assert.deepEqual(data.plan, data.run);
      assert.equal(data.run.settings.portrait_side, "right");
      await page.evaluate(() => finishFixtureSheet(4));
      await tab("results").click();
      await currentRun(4);
      const cards = room().locator(".mmc-sheet-image-card");
      await cards.nth(6).waitFor();
      assert.equal(await cards.count(), 7);
      await cards.last().getByText("Face close-up", { exact: true }).waitFor();
      await cards.last().getByRole("button", { name: "Save PNG…", exact: true }).click();
      await page.waitForFunction(() => sheetFixture.requests.some(r => r.url.endsWith("/image/export") && r.data.filename === "portrait.png"));
    });
    await test("Korean wide layouts and the close-up side selector fit at 320 pixels and 160% text", async () => {
      await page.setViewportSize({ width: 320, height: 440 });
      await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        const { applyTextScale } = await import("/web/creator/styles.js");
        setUiLocale("ko"); applyTextScale(1.6); openFixtureSheet({ restore: true });
      });
      await tab("settings").click();
      const dialog = page.locator(".mmc-sheet-choice-dialog");
      const within = () => dialog.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
          && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
      });
      await setting("layout").click();
      assert.equal(await dialog.locator("[data-sheet-wide-aspect]").count(), 2);
      assert.equal(await within(), true);
      await shot("wide-compact-presets-ko", dialog);
      await page.keyboard.press("Escape");
      await setting("portrait_side").click();
      assert.equal(await within(), true);
      await shot("wide-compact-closeup-side-ko", dialog);
      await dialog.locator('[data-sheet-option="left"]').click();
      assert.equal(await room().locator('.mmc-sheet-settings-preview [data-sheet-portrait-side="left"]').count(), 1);
    });
    await test("The shared H3 Image row exposes 6 and 8, manual 4, and the official-sigma toggle", async () => {
      await page.setViewportSize({ width: 1480, height: 960 });
      await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        const { applyTextScale } = await import("/web/creator/styles.js");
        setUiLocale("en"); applyTextScale(1);
        const { settings } = sheetFixture.node.properties.continuity_sheet;
        settings.sampling = { steps: 6, cfg: 1, sampler_name: "lcm", scheduler: "simple", exact_image_sigmas: true };
        sheetFixture.node.mmcBody.commitSheet();
        openFixtureSheet({ restore: true });
      });
      await tab("settings").click();
      const row = room().locator("[data-sheet-sampling]");
      const menu = page.locator(".mmc-step-presets");
      await row.getByText("Official sigmas applied", { exact: true }).waitFor();
      await row.getByRole("button", { name: "6 steps", exact: true }).click();
      assert.equal(await menu.getByRole("button", { name: "6 steps", exact: true }).count(), 1);
      assert.equal(await menu.getByRole("button", { name: "8 steps", exact: true }).count(), 1);
      assert.notEqual(await menu.evaluate(node => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
      await shot("sheet-shared-step-presets", menu);
      await menu.getByRole("button", { name: "8 steps", exact: true }).click();
      assert.equal(await row.locator(".mmc-official-sigmas").count(), 0);
      await row.getByRole("button", { name: "8 steps", exact: true }).click();
      await menu.getByRole("spinbutton").fill("4");
      await menu.getByRole("button", { name: "Apply", exact: true }).click();
      await row.getByRole("button", { name: "4 steps", exact: true }).click();
      await menu.getByRole("switch", { name: "Use official image sigmas" }).click();
      await row.getByRole("button", { name: "4 steps", exact: true }).click();
      await menu.getByRole("button", { name: "6 steps", exact: true }).click();
      assert.equal(await row.locator(".mmc-official-sigmas").count(), 0);
      await row.getByRole("button", { name: "6 steps", exact: true }).click();
      assert.equal(await menu.getByRole("switch").getAttribute("aria-checked"), "false");
      await menu.getByRole("switch").click();
      await row.getByText("Official sigmas applied", { exact: true }).waitFor();
      await row.getByRole("button", { name: "6 steps", exact: true }).click();
      await menu.getByRole("button", { name: "8 steps", exact: true }).click();
    });
    await test("Sheet changes, shared LoRA edits and compact seed round-trip into the same plan and run", async () => {
      const changes = "검정 수영복으로 바꾸고 어깨를 조금 넓게.\nKeep the original face and hair.";
      await labelled("Changes from reference").fill(changes);
      await labelled("Changes from reference").fill("x".repeat(2001));
      assert.equal(await labelled("Changes from reference").evaluate(field => field.value), changes);
      await page.evaluate(() => { sheetFixture.node.mmcBody.state.loras = [{ name: "prestage-only.safetensors", strength: .25 }]; });
      await page.evaluate(async () => {
        const { patchViewPrefs } = await import("/web/creator/viewprefs.js");
        patchViewPrefs("loras:normal", { tab: "stacks", query: "video only" });
      });
      await button("Manage LoRAs").click();
      const lora = page.locator(".mmc-lora-manager");
      const applied = lora.getByRole("button", { name: "LoRA active status", exact: true });
      const library = lora.getByRole("button", { name: "LoRA library", exact: true });
      await lora.getByRole("button", { name: "Stacks", exact: true }).waitFor();
      assert.equal(await applied.getAttribute("aria-selected"), "true");
      await lora.locator(".mmc-lora-added-empty").waitFor();
      await library.click();
      const search = lora.getByRole("searchbox", { name: "Search LoRAs..." });
      assert.equal(await search.inputValue(), "");
      await search.fill("wardrobe");
      const wardrobe = lora.locator('.mmc-lora[data-lora-name="H3/sheet-wardrobe.safetensors"] .mmc-lora-art');
      await wardrobe.locator("img").waitFor();
      await wardrobe.press("Enter");
      await room().getByText("1 applied", { exact: true }).waitFor();
      await search.fill("pDMD");
      await applied.click();
      const attachment = lora.locator(".mmc-lora-added-card").filter({ hasText: "sheet-wardrobe.safetensors" });
      await attachment.locator(".mmc-lora-added-thumb img").waitFor();
      assert.equal(await attachment.locator(".mmc-lora-added-actions [aria-pressed]").count(), 0);
      const setStrength = value => attachment.locator(".mmc-lora-num").evaluate((input, value) => {
        input.value = value;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, value);
      await setStrength("0");
      await lora.getByText("0 on MiniMax H3 Image (1 idle)", { exact: true }).waitFor();
      await room().getByText("0 applied", { exact: true }).waitFor();
      await setStrength("0.65");
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.settings.loras[0]?.strength === .65);
      await lora.getByText("1 on MiniMax H3 Image", { exact: true }).waitFor();
      await attachment.getByRole("button", { name: /replace|swap/i }).click();
      const swap = page.locator(".mmc-lora-manager").last();
      await swap.locator('.mmc-lora[data-lora-name="H3/minimax_h3_pdmd_2nfe_comfyui.safetensors"] .mmc-lora-art').press("Enter");
      await swap.getByText("Use Fast mode to apply the pDMD LoRA.", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await attachment.waitFor();
      await shot("sheet-shared-lora-picker", lora);
      await lora.getByRole("button", { name: "Done", exact: true }).click();
      assert.equal(await button("Manage LoRAs").evaluate(node => node === document.activeElement), true);
      await button("Manage LoRAs").click();
      assert.equal(await applied.getAttribute("aria-selected"), "true");
      await attachment.waitFor();
      assert.equal(Number(await attachment.locator(".mmc-lora-num").inputValue()), .65);
      assert.deepEqual(await page.evaluate(async () => {
        const { readViewPrefs } = await import("/web/creator/viewprefs.js");
        return readViewPrefs("loras:normal");
      }), { tab: "stacks", query: "video only" });
      await lora.getByRole("button", { name: "Done", exact: true }).click();
      const seed = room().locator(".mmc-sheet-seed-pill");
      assert.equal(await seed.locator(".mmc-sheet-seed-dice,[data-sheet-seed-mode],input").count(), 4);
      await seed.locator('[data-sheet-seed-mode="fixed"]').click();
      await seed.locator("input").fill("523091");
      await seed.locator('[data-sheet-seed-mode="random"]').click();
      await button("Close").click();
      await page.evaluate(() => openFixtureSheet({ restore: true }));
      await tab("settings").click();
      assert.equal(await labelled("Changes from reference").evaluate(field => field.value), changes);
      await room().locator("[data-sheet-sampling]").getByRole("button", { name: "8 steps", exact: true }).waitFor();
      assert.equal(await seed.locator('[data-sheet-seed-mode="random"]').getAttribute("aria-pressed"), "true");
      await seed.locator('[data-sheet-seed-mode="fixed"]').click();
      assert.equal(await seed.locator("input").inputValue(), "523091");
      const state = await page.evaluate(() => ({ sheet: sheetFixture.node.properties.continuity_sheet.settings,
        prestage: sheetFixture.node.mmcBody.state.loras }));
      assert.deepEqual(state.prestage, [{ name: "prestage-only.safetensors", strength: 0.25 }]);
      assert.equal(state.sheet.loras[0].strength, .65);
      assert.deepEqual(state.sheet.loras[0].triggers, ["wardrobe"]);
      await shot("sheet-appearance-settings", room().locator(".mmc-sheet-settings-card").first());
      await button("What the model reads").click();
      const prompt = page.getByRole("dialog", { name: "What the model reads", exact: true });
      const main = prompt.getByRole("region", { name: "Main sheet", exact: true });
      const face = prompt.getByRole("region", { name: "Face row", exact: true });
      await main.locator("pre").waitFor();
      await main.getByRole("button", { name: "Copy prompt", exact: true }).click();
      assert.match(await page.evaluate(() => copiedPrompt), /^wardrobe,.*\nApply in every view:\n/);
      assert.ok((await page.evaluate(() => copiedPrompt)).endsWith(changes));
      await face.getByRole("button", { name: "Copy prompt", exact: true }).click();
      assert.equal(await page.evaluate(() => copiedPrompt), "wardrobe, Face row from <Picture 1> and <Picture 2>.\nApply in every view:\n" + changes);
      await page.keyboard.press("Escape");
      await button("Generate sheet").click();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.active?.prompt_id === "fixture-job-6");
      const data = await page.evaluate(() => ({ plan: sheetFixture.requests.filter(request => request.url.endsWith("/plan")).at(-1).data,
        run: sheetFixture.runs.at(-1).data }));
      assert.deepEqual(data.plan, data.run);
      assert.equal(data.run.settings.sampling.steps, 8);
      assert.equal(data.run.settings.seed, 523091);
      assert.equal(data.run.settings.changes, changes);
      await page.evaluate(() => finishFixtureSheet(5));
      await tab("results").click();
      await currentRun(5);
      await room().locator(".mmc-sheet-image-card").nth(6).waitFor();
    });
    await test("A running prior backend cannot silently ignore saved appearance or sampling edits", async () => {
      await page.evaluate(() => { sheetFixture.previousBackend = true; openFixtureSheet({ restore: true }); });
      await tab("settings").click();
      await room().getByText("These settings need the updated sheet backend.", { exact: true }).first().waitFor();
      assert.equal(await labelled("Changes from reference").isDisabled(), true);
      assert.equal(await button("Generate sheet").isDisabled(), true);
      assert.equal(await button("What the model reads").isDisabled(), true);
      await page.evaluate(() => { sheetFixture.previousBackend = false; openFixtureSheet({ restore: true }); });
      await tab("settings").click();
      await button("Generate sheet").waitFor({ state: "visible" });
      assert.equal(await button("Generate sheet").isEnabled(), true);
      assert.equal(await page.evaluate(() => sheetFixture.runs.length), 6);
    });
    await test("Compact Korean settings keep the shared step menu and seed controls inside the viewport", async () => {
      await page.setViewportSize({ width: 320, height: 440 });
      await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        const { applyTextScale } = await import("/web/creator/styles.js");
        setUiLocale("ko"); applyTextScale(1.6); openFixtureSheet({ restore: true });
      });
      await tab("settings").click();
      const seed = room().locator(".mmc-sheet-seed-pill");
      await seed.scrollIntoViewIfNeeded();
      assert.equal(await seed.evaluate(node => {
        const boxes = [...node.querySelectorAll("input,button")].map(el => el.getBoundingClientRect());
        const center = box => box.top + box.height / 2;
        return boxes.every(box => box.left > 0 && box.right < innerWidth && Math.abs(center(box) - center(boxes[0])) < 3);
      }), true);
      const digits = await seed.locator("input").evaluate(input => {
        const style = getComputedStyle(input);
        const canvas = document.createElement("canvas").getContext("2d");
        canvas.font = `${style.fontSize} ${style.fontFamily}`;
        return { available: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          needed: canvas.measureText(input.value).width, pill: input.parentElement.clientWidth,
          field: input.closest(".mmc-sheet-seed").clientWidth };
      });
      assert.ok(digits.available >= digits.needed, JSON.stringify(digits));
      await shot("sheet-compact-seed-ko", seed);
      await room().locator("[data-sheet-sampling] .mmc-step-value").click();
      const menu = page.locator(".mmc-step-presets");
      assert.equal(await menu.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
          && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
      }), true);
      await shot("sheet-shared-step-presets-ko", menu);
      await menu.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });
      assert.equal(await room().count(), 1);
    });
    await test("Three rapid clicks enqueue exact jobs, cancel the head, and recover completed results and times on re-open", async () => {
      await page.setViewportSize({ width: 1280, height: 850 });
      const offset = await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        setUiLocale("en");
        window.room.close();
        openFixtureSheet({ restore: true });
        sheetFixture.holdReceipt = true;
        return sheetFixture.runs.length;
      });
      await tab("settings").click();
      await button("Random").click();
      const generate = button("Generate sheet");
      for (const folder of ["A","B","C"]) {
        await page.evaluate(folder => {
          const stage = sheetFixture.node.mmcBody.state;
          stage.arch = "krea2";
          stage.models.minimax = { model:folder+"/weights.safetensors",clip:folder+"/text.safetensors",vae:folder+"/vae.safetensors" };
        }, folder);
        await generate.click();
      }
      await room().getByText("2 sheets waiting", { exact: true }).waitFor();
      await page.evaluate(() => { sheetFixture.holdReceipt = false; sheetFixture.release(); });
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.queued?.length === 2);
      const jobs = await page.evaluate(offset => sheetFixture.runs.slice(offset), offset);
      assert.deepEqual(jobs.map(job => [job.data.models.model,job.data.models.clip,job.data.models.vae]),
        ["A","B","C"].map(folder => [folder+"/weights.safetensors",folder+"/text.safetensors",folder+"/vae.safetensors"]));
      const seeds = jobs.map(job => job.data.settings.seed);
      assert.equal(new Set(seeds).size, 3);
      await button("Cancel sheet work").click();
      await page.waitForFunction(id => sheetFixture.node.properties.continuity_sheet.active?.prompt_id === id, jobs[1].prompt_id);
      await room().getByText("1 sheet waiting", { exact: true }).waitFor();
      assert.deepEqual(await page.evaluate(() => sheetFixture.cancel.at(-1)), { delete: [jobs[0].prompt_id] });
      await button("Close").click();
      await page.evaluate(offset => {
        sheetFixture.runs[offset + 1].displayName = "Character_reference_sheet_with_a_long_wrapping_filename_021.png";
        finishFixtureSheet(offset + 1, 2400);
        finishFixtureSheet(offset + 2, 7800);
        openFixtureSheet({ restore: true });
      }, offset);
      await page.waitForFunction(() => {
        const state = sheetFixture.node.properties.continuity_sheet;
        return !state.active && !state.queued.length && state.history[0]?.elapsed_ms === 7800;
      });
      assert.equal(await page.evaluate(name => sheetFixture.node.properties.continuity_sheet.history
        .find(run => run.name === name)?.elapsed_ms, jobs[1].name), 2400);
      await tab("results").click();
      const filename = page.locator(".mmc-sheet-run-filename").filter({ hasText: "Character_reference_sheet_with_a_long_wrapping_filename_021.png" });
      await filename.waitFor();
      assert.equal(await filename.evaluate(el => getComputedStyle(el).overflowWrap), "anywhere");
      await shot("sheet-queued-results", room());
      const item = filename.locator("../..");
      assert.match(await item.locator(".mmc-sheet-run-time").textContent(), /Total generation time.*0:02/);
      const remove = item.locator(".mmc-sheet-run-delete");
      await remove.click();
      await page.locator(".mmc-remove-option[data-mode=local]").waitFor();
      assert.deepEqual(await page.evaluate(() => sheetFixture.deleted), []);
      await page.keyboard.press("Escape");
      await remove.click();
      await page.locator(".mmc-remove-option[data-mode=local]").click();
      await item.waitFor({ state: "detached" });
      assert.deepEqual(await page.evaluate(() => sheetFixture.deleted), [jobs[1].name]);
      assert.ok(await page.locator('[data-sheet-run="' + jobs[2].name + '"]').count());
      const keptFile = page.locator('[data-sheet-run="' + jobs[2].name + '"]');
      await page.locator('[data-sheet-delete-run="' + jobs[2].name + '"]').click();
      await page.locator(".mmc-remove-option[data-mode=node]").click();
      await keptFile.waitFor({ state: "detached" });
      assert.deepEqual(await page.evaluate(() => sheetFixture.deleted), [jobs[1].name]);
      assert.equal(await page.locator(".mmc-sheet-queue-count").isVisible(), false);
    });
    await test("Expression and body references can be edited independently with crop, brush, eraser, eyedropper, flip and zoom", async () => {
      await tab("settings").click();
      await room().getByRole("button", { name: /^Change references/ }).click();
      const changes = page.getByRole("dialog", { name: "Change references", exact: true });
      const role = key => changes.locator('[data-sheet-change-role="' + key + '"]');
      const state = () => page.evaluate(() => sheetFixture.node.properties.continuity_sheet.settings.change_refs);
      const upload = () => changes.locator('input[type="file"]').setInputFiles({
        name: "source.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAHgAAABaCAIAAAD8YgW4AAAA4UlEQVR4nO3SMQ0AIADEQMD/hBjUIAYVdLoz8Enz8549+G8FGwjd8eiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEToidEToiNARoSNCR4SOCB0ROiJ0ROiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEToidEToiNARoSNCR4SOCB0ROiJ0ROiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEToidEToiNARoSNCR4SOCB0ROiJ0ROiI0BGhI0JHhI4IHRE6InRE6IjQEaEjQkeEjggdEXo0HticAthsFKUiAAAAAElFTkSuQmCC", "base64"),
      });
      await role("expression").click();
      await changes.locator('[data-sheet-change-prompt="expression"]').fill("Subtle smile");
      await upload();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.settings.change_refs.expression.path?.endsWith("source.png"));
      await role("body").click();
      await upload();
      const editor = page.getByRole("dialog", { name: "Edit reference photo", exact: true });
      await changes.getByRole("button", { name: "Edit reference photo", exact: true }).click();
      await editor.getByRole("button", { name: "Use", exact: true }).waitFor();
      const canvas = editor.locator(".mmc-crop-canvas");
      await page.waitForFunction(() => document.querySelector(".mmc-reference-paint .mmc-crop-canvas")?.width === 120);
      const bounds = () => editor.evaluate(dialog => {
        const outer = dialog.getBoundingClientRect();
        const frame = dialog.querySelector(".mmc-crop-frame").getBoundingClientRect();
        const image = dialog.querySelector(".mmc-crop-canvas").getBoundingClientRect();
        const actions = dialog.querySelector(".mmc-trim-foot").getBoundingClientRect();
        return { width: outer.width, height: outer.height, imageWidth: image.width, imageHeight: image.height,
          fits: outer.left >= 0 && outer.top >= 0 && outer.right <= innerWidth + 1 && outer.bottom <= innerHeight + 1
            && actions.bottom <= outer.bottom && frame.width >= image.width - 1 && frame.height >= image.height - 1 };
      });
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.waitForFunction(() => document.querySelector(".mmc-reference-paint .mmc-crop-canvas").clientHeight > 700);
      const desktop = await bounds();
      assert.ok(desktop.fits && desktop.width >= 1750 && desktop.height >= 950, JSON.stringify(desktop));
      await shot("sheet-paint-tools-large", editor);
      await page.setViewportSize({ width: 320, height: 460 });
      await page.waitForFunction(() => document.querySelector(".mmc-reference-paint .mmc-crop-canvas").clientWidth < 310);
      await shot("sheet-paint-tools-compact", editor);
      const compact = await bounds();
      assert.ok(compact.fits && compact.imageHeight >= 100, JSON.stringify(compact));
      await editor.getByRole("button", { name: "Brush color", exact: true }).click();
      assert.equal(await editor.locator(".mmc-picture-color-panel").evaluate(panel => {
        const box = panel.getBoundingClientRect();
        return box.top > 0 && box.bottom <= innerHeight && box.left > 0 && box.right <= innerWidth;
      }), true);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1280, height: 850 });
      await page.waitForFunction(() => document.querySelector(".mmc-reference-paint .mmc-crop-canvas").clientWidth > 550);
      const px = () => canvas.evaluate(c => [...c.getContext("2d").getImageData(60, 45, 1, 1).data]);
      const box = await canvas.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const original = await px();
      await editor.locator('[data-reference-tool="paint"]').click();
      await page.mouse.click(x, y);
      const painted = await px();
      assert.notDeepEqual(painted, original);
      const color = editor.getByRole("button", { name: "Brush color", exact: true });
      const palette = editor.locator(".mmc-picture-color-panel");
      const hex = palette.getByRole("textbox", { name: "Hex color" });
      await color.click();
      await palette.waitFor();
      await hex.fill("#2266bb");
      const dropper = editor.getByRole("button", { name: "Eyedropper", exact: true });
      await dropper.click();
      assert.equal(await palette.isVisible(), false);
      assert.equal(await color.getAttribute("aria-expanded"), "false");
      assert.equal(await dropper.getAttribute("aria-pressed"), "true");
      await canvas.click({ position: { x: (await canvas.boundingBox()).width / 2, y: (await canvas.boundingBox()).height / 2 } });
      assert.equal(await editor.locator('[data-reference-tool="paint"]').getAttribute("aria-pressed"), "true");
      assert.deepEqual(await px(), painted);
      await color.click();
      assert.equal(await hex.inputValue(), "#1c1c1c");
      await page.keyboard.press("Escape");
      assert.equal(await palette.isVisible(), false);
      assert.equal(await editor.isVisible(), true);
      await editor.locator('[data-reference-tool="erase"]').click();
      await page.mouse.click(x, y);
      assert.deepEqual(await px(), original);
      await editor.locator('[data-reference-tool="paint"]').click();
      await page.mouse.click(x, y);
      await editor.getByRole("button", { name: "Zoom in", exact: true }).click();
      assert.equal(await editor.locator("output").textContent(), "125%");
      await editor.getByRole("button", { name: "Zoom out", exact: true }).click();
      await editor.getByRole("button", { name: "Turn a quarter clockwise", exact: true }).click();
      await editor.getByRole("button", { name: "Mirror left to right", exact: true }).click();
      await editor.locator('[data-reference-tool="crop"]').click();
      const top = editor.locator(".mmc-crop-handle.mmc-crop-n");
      const topBox = await top.boundingBox();
      await page.mouse.move(topBox.x + topBox.width / 2, topBox.y + topBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(topBox.x + topBox.width / 2, topBox.y + topBox.height / 2 + 18);
      await page.mouse.up();
      await editor.getByRole("button", { name: "Use", exact: true }).click();
      await page.waitForFunction(() => sheetFixture.node.properties.continuity_sheet.settings.change_refs.body.path?.endsWith("-edited.png"));
      const refs = await state();
      assert.equal(refs.expression.prompt, "Subtle smile");
      assert.ok(refs.expression.path.endsWith("/source.png"));
      assert.equal(refs.body.crop.turn, 90);
      assert.equal(refs.body.crop.mirror, "h");
      assert.ok(refs.body.crop.y > 0);
      const saved = await page.evaluate(async () => {
        const bitmap = await createImageBitmap(sheetFixture.uploads.at(-1));
        const draw = document.createElement("canvas");
        draw.width = bitmap.width; draw.height = bitmap.height;
        const ctx = draw.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        return { size: [bitmap.width, bitmap.height], center: [...ctx.getImageData(60, 45, 1, 1).data] };
      });
      assert.deepEqual(saved.size, [120, 90]);
      assert.notDeepEqual(saved.center, original);
      await changes.getByRole("button", { name: "Close", exact: true }).click();
      await button("Close").click();
      await page.evaluate(() => openFixtureSheet({ restore: true }));
      assert.deepEqual(await state(), refs);
    });
    await test("The portrait preset previews a single frontal face and preserves hidden panel settings", async () => {
      await button("Close").click();
      await page.evaluate(async ({ projectPhoto }) => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        setUiLocale("ko");
        sheetFixture.mainExpression = true;
        sheetFixture.node.properties.continuity_sheet = { version: 2, reference: projectPhoto,
          settings: { layout: "turnaround", faces: "expressions", save_views: true, include_photo: true },
          models: {}, history: [], active: null };
        openFixtureSheet();
      }, { projectPhoto });
      await tab("settings").click();
      await setting("layout").click();
      const choice = page.locator('[data-sheet-option="front-face-portrait"]');
      await choice.getByText("세로형 · 정면 얼굴 클로즈업", { exact: true }).waitFor();
      assert.equal(await choice.locator(".mmc-sheet-visual-view").count(), 1);
      await choice.click();
      const preview = room().locator(".mmc-sheet-settings-preview");
      assert.equal(await preview.locator(".mmc-sheet-preview-aspect").textContent(), "2:3");
      const frame = preview.locator(".mmc-sheet-single-portrait");
      const rect = await frame.boundingBox();
      assert.ok(Math.abs(rect.width / rect.height - 2 / 3) < .02);
      assert.equal(await frame.locator(".mmc-sheet-figure.front").count(), 1);
      assert.equal(await frame.locator(".mmc-sheet-figure-body").isVisible(), false);
      for (const key of ["faces", "save_views", "include_photo", "body", "framing", "portrait_side"])
        assert.equal(await setting(key).count(), 0);
      await shot("portrait-face-ko", preview);
      await room().locator("[data-sheet-expressions]").click();
      assert.equal(await page.locator(".mmc-sheet-expression-menu [data-sheet-expression-slot]").count(), 0);
      assert.equal(await page.locator(".mmc-sheet-expression-menu [data-sheet-expression-target]").count(), 0);
      await page.keyboard.press("Escape");
      await button("모델이 읽는 문장").click();
      const planDialog = page.getByRole("dialog", { name: "모델이 읽는 문장", exact: true });
      await planDialog.locator("pre").first().waitFor();
      assert.equal(await planDialog.locator("pre").count(), 1);
      const sent = await page.evaluate(() => sheetFixture.requests.filter(request => request.url.endsWith("/plan")).at(-1).data.settings);
      assert.deepEqual([sent.layout, sent.faces, sent.save_views, sent.include_photo], ["front-face-portrait", "none", false, false]);
      await page.keyboard.press("Escape");
      await pick("layout", "turnaround");
      const restored = await page.evaluate(() => room.payload().settings);
      assert.deepEqual([restored.faces, restored.save_views, restored.include_photo], ["expressions", true, true]);
    });
    await test("A completed render keeps the open sheet detail and refreshes its shared list on return", async () => {
      const index = await page.evaluate(async () => {
        const { setUiLocale } = await import("/web/creator/i18n.js");
        setUiLocale("en");
        room.close();
        openFixtureSheet();
        return sheetFixture.runs.length;
      });
      await tab("settings").click();
      await button("Generate sheet").click();
      await page.waitForFunction(() => room.state.active?.prompt_id && room.following);
      const active = await page.evaluate(async ({ index, legacyName }) => {
        const { api } = await import("/scripts/api.js");
        const previous = api.fetchApi;
        const running = sheetFixture.runs[index].name;
        const make = (name, filename, engine) => ({ name, cover: { filename, role: "sheet", type: "output",
          continuity_output: true, subfolder: "minimax_h3/sheets_image/" + name },
          engine, elapsed_ms: 3100, file_count: 1, title: filename, created_at: Date.now() });
        api.fetchApi = async (url, options) => url.startsWith("/continuity/sheet/image/library?")
          ? Response.json({ runs: [make(running, "new-sheet.png", "h3image"), make(legacyName, "legacy.png", "legacy")] })
          : previous(url, options);
        return running;
      }, { index, legacyName });
      await tab("results").click();
      await room().locator('[data-sheet-run="' + legacyName + '"]').waitFor();
      assert.equal(await room().locator('[data-sheet-run="' + active + '"]').count(), 0);
      await openRun(legacyName);
      await room().getByText("legacy.png", {exact:true}).waitFor();
      assert.equal(await page.evaluate(name => room.runResults.has(name), active), false);
      await page.evaluate(index => finishFixtureSheet(index, 3100), index);
      await page.waitForFunction(name => room.resultName === name && !room.finishing && !room.following, active);
      assert.equal(await room().locator(".mmc-sheet-result-detail").count(), 1);
      await room().getByText("legacy.png", {exact:true}).waitFor();
      await button("← Back to list").click();
      await room().getByText("new-sheet.png", {exact:true}).waitFor();
      assert.equal(await page.evaluate(() => room.runPreview.resultMs), 3100);
    });
    await test("Sheet prompt inputs have names and accept a library chip at the cursor", async () => {
      await page.evaluate(async () => {
        const { api } = await import("/scripts/api.js");
        const previous = api.fetchApi;
        api.fetchApi = async (url, options) => url === "/continuity/personal-prompt-library"
          ? Response.json({ revision: 1, packs: [{ id: "fixture", title: "Sheet notes", prompts: [{
            id: "lighting", title: "Window light", prompt: "soft light", note: "Private note",
          }] }] }) : previous(url, options);
      });
      await tab("settings").click();
      for (const label of ["Changes from reference", "Background", "Details outside the photo"]) {
        const field = room().getByRole("textbox", { name: label, exact: true });
        assert.equal(await field.count(), 1);
        const launcher = field.locator("..").getByRole("button", {name:"Insert personal prompt"});
        assert.equal(await launcher.isEnabled(), true);
      }
      const background = room().getByRole("textbox", {name:"Background", exact:true});
      await background.fill("Warm blue");
      await background.evaluate(field => field.promptBox.placeCaret(5));
      await background.locator("..").getByRole("button", {name:"Insert personal prompt"}).click();
      const library = page.getByRole("dialog", {name:"Personal prompt library"});
      await library.getByRole("button", {name:"Window light", exact:true}).click();
      await library.getByRole("button", {name:"Insert chip", exact:true}).click();
      await library.waitFor({state:"detached"});
      assert.equal(await background.locator(".mmc-personal-prompt-chip").count(), 1);
      assert.equal(await page.evaluate(async () => {
        const { unwrapTechniques } = await import("/web/creator/technique-syntax.js");
        return unwrapTechniques(room.payload().settings.background);
      }), "Warm soft lightblue");
    });
    await test("Partial, older-backend and legacy sheet defaults randomize while authored fixed seeds survive", async () => {
      for (const [saved, expected] of [[{},null],[{title:"Untitled",seed:20261014},null],
        [{seed:0},0],[{seed:73},73],[{seed:20261014,seed_mode:"fixed"},20261014]]) {
        await page.evaluate(({saved,reference})=>{
          sheetFixture.oldBackend=true;
          sheetFixture.node.properties.continuity_sheet={version:2,reference,settings:saved,models:{},history:[]};
          openFixtureSheet();
        },{saved,reference:projectPhoto});
        await tab("settings").click();
        // Opening initially paints a loading placeholder. Compare only the merged capability result.
        await page.waitForFunction(()=>!!window.room.cap?.available && typeof window.room.state.settings.seed_mode==="string");
        const pill=room().locator(".mmc-sheet-seed-pill");
        assert.equal(await pill.locator('[data-sheet-seed-mode="'+(expected===null?"random":"fixed")+'"]').getAttribute("aria-pressed"),"true");
        const shown=await pill.locator("input").inputValue();
        assert.match(shown,/^\d+$/);
        if (expected!==null) assert.equal(Number(shown),expected);
        assert.equal(await page.evaluate(()=>window.room.payload().settings.seed),Number(shown));
      }
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(JSON.stringify({ passed: results.length, pageErrors: errors, externalRequests: external }));
  } catch (error) {
    console.error(await room().first().ariaSnapshot({ timeout: 1000 }).catch(() => ""));
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
