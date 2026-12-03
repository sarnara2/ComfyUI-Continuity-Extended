// Follow the actual Aa insertion through serialization to the H3 Image encoder.
// COMFYUI_PATH points to a ComfyUI tree. No HTTP request leaves this fixture.
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  const pngs = await page.evaluate(() => {
    const image = (color, width = 64, height = 32) => {
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = color; ctx.fillRect(0, 0, width, height);
      return canvas.toDataURL("image/png").split(",")[1];
    };
    window.__continuityApi = async (url, opts = {}) => {
      if (opts.method && opts.method !== "GET") throw Error("Unexpected write: " + url);
      if (url === "/continuity/personal-prompt-library") return Response.json({ revision:1, packs:[] });
    };
    return { "original.png":image("red"), "replacement.png":image("blue"),
      "angled-source.png":image("#0f0",36,64), "projection.png":image("yellow"), "mask.png":image("white") };
  });
  await page.route(url => ["/view","/continuity/thumb"].includes(url.pathname), route => {
    const url = new URL(route.request().url());
    const name = ["filename","file"].map(key => url.searchParams.get(key)).find(file => pngs[file]);
    return name ? route.fulfill({ contentType:"image/png", body:Buffer.from(pngs[name],"base64") }) : route.fallback();
  });
  const rows = [];
  for (const setup of ["explicit-init","edit-first","two-refs","camera","camera-edit","camera-projection",
    "camera-init","camera-init-projected","masked-camera"]) for (const insertion of ["text","chip"]) {
    const tag = setup === "explicit-init" || setup.startsWith("camera") ? "@ref-1" : "@ref-2";
    await page.evaluate(async setup => {
      const {PreStageBody} = await import("/pack/web/creator/prestage.js");
      const node = { id:17, properties:{}, graph:{} };
      const hasAngle = setup.startsWith("camera") || setup === "masked-camera";
      const mask = setup === "masked-camera";
      const projected = ["camera-projection","camera-init-projected"].includes(setup);
      const camera = {handle:"ref-2", filename:"angled-source.png", camera_angle:{
        source:"angled-source.png", pose:{azimuth:45,elevation:0,distance:1,target_x:.5,target_y:.5},
        ...(projected ? {projection:{filename:"projection.png"}} : {}),
      }};
      const refs = hasAngle ? [{handle:"ref-1",filename:mask ? "original.png" : "replacement.png"}, camera]
        : setup === "explicit-init" ? [{handle:"ref-1",filename:"replacement.png"}]
          : [{handle:"ref-1",filename:"original.png"},{handle:"ref-2",filename:"replacement.png"}];
      if (mask) refs.unshift({handle:"mask",role:"guide", guide:"matte", filename:"mask.png"});
      const state = fixture.S.parsePreStage(JSON.stringify({
        arch:"minimax", aspect:"1:1", short_edge:1024,
        edit_first:["edit-first","camera-edit","camera-projection"].includes(setup),
        init:setup === "explicit-init" || setup.startsWith("camera-init")
          ? { filename:"original.png", denoise:.65 } : null,
        refs,
      }));
      const stage = new PreStageBody({ state,node,nodeId:() => 17,onCommit(){} });
      node.mmcBody = stage;
      document.querySelector("main").replaceChildren(stage.root);
      stage.editor.prompt.libraryButton.dataset.binding = "launcher";
      fixture.stage = stage;
    }, setup);
    if (!["two-refs","camera"].includes(setup)) {
      await page.waitForFunction(() => fixture.stage.editor.sourceSize() !== null);
    }
    await page.locator('[data-binding="launcher"]').click();
    const library = page.locator(".mmc-modal.mmc-library");
    await library.locator('[data-library-tab="swap"]').click();
    await library.locator('[data-swap-kind="object"]').click();
    await library.locator('[data-field="source"] input').fill("a red lantern");
    await library.locator(".mmc-swap-target-picker").click();
    const gallery = page.locator(".mmc-swap-target-gallery");
    assert.deepEqual(await gallery.locator("[data-tag]").evaluateAll(nodes => nodes.map(n => n.dataset.tag)),
      setup === "two-refs" ? ["@ref-1","@ref-2"] : [tag]);
    await gallery.locator('[data-tag="' + tag + '"]').click();
    const preview = await library.locator(".mmc-swap-english").innerText();
    assert.ok(preview.includes("with " + tag + "."));
    if (setup === "camera" && insertion === "chip") {
      await page.evaluate(() => { fixture.stage.state.refs[1].camera_angle.pose.azimuth = 60; });
      await library.locator('[data-insert-mode="chip"]').click();
      assert.equal(await page.evaluate(() => fixture.stage.state.prompt), "",
        "a camera angle changed after opening Aa must make the picker stale");
      assert.ok(await library.isVisible());
      await page.keyboard.press("Escape");
      await library.waitFor({state:"detached"});
      continue;
    }
    await library.locator('[data-insert-mode="' + insertion + '"]').click();
    await library.waitFor({state:"detached"});
    const { saved, displayed } = await page.evaluate(() => {
      const displayed = fixture.stage.editor.frame();
      const data = JSON.parse(fixture.S.serializePreStage(fixture.stage.state));
      fixture.stage.destroy();
      return {saved:data, displayed};
    });
    assert.equal(saved.prompt.includes("<mmc-technique"),insertion === "chip");
    if (insertion === "text") assert.equal(saved.prompt,preview);
    rows.push({ setup, insertion, tag, preview, saved, displayed });
  }
  const python = process.env.PYTHON_EXECUTABLE_PATH || process.env.PYTHON || "python";
  const report = execFileSync(python, ["-B",path.join(__dirname,"../h3_aa_object_binding.py")], {
    input:JSON.stringify({rows,pngs}), encoding:"utf8", env:{...process.env,PYTHONUTF8:"1"},
  });
  process.stdout.write(report);
}).catch(error => { console.error(error); process.exitCode=1; });
