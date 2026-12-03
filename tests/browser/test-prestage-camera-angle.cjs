const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

async function run() {
  const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname,"../.."));
  const browser = await chromium.launch({headless:true, executablePath:process.env.BROWSER_EXECUTABLE_PATH});
  const page = await browser.newPage({viewport:{width:1300,height:900}});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await mountOfflineModules(page,{sourceRoot:root,html:"<!doctype html><body></body>"});
    await page.route(url=>/\/(view|thumb)$/.test(url.pathname),route=>route.fulfill({
      contentType:"image/webp",path:path.join(root,"web/creator/presets/covers/poster-still.webp")}));
    await page.evaluate(async()=>{
      const { api } = await import("/scripts/api.js");
      const { PreStageBody } = await import("/web/creator/prestage.js");
      const { parsePreStage,serializePreStage } = await import("/web/creator/state.js");
      const { installStyles } = await import("/web/creator/styles.js");
      const { setProjectOwner } = await import("/web/creator/project-scope.js");
      const requests=[];
      const fetchApi=api.fetchApi;
      api.fetchApi=async(key,options)=>{
        if(key.startsWith("/continuity/projects/place/references")){
          const file=options.body.get("file");requests.push(file.size);
          return Response.json({path:"project-ref:place/projected.png"});
        }
        return fetchApi(key,options);
      };
      const state=parsePreStage(JSON.stringify({arch:"minimax"}));
      state.prompt="Keep @ref-1.";
      state.refs=[{handle:"ref-1",filename:"room.png"}];
      installStyles();
      window.stage=new PreStageBody({state,node:{id:17,properties:{},graph:{}},nodeId:()=>17,onCommit(){}});
      window.snapshot=()=>JSON.parse(serializePreStage(stage.state));
      window.reopen=()=>stage.setState(parsePreStage(serializePreStage(stage.state)));
      document.body.append(stage.root);
      setProjectOwner(stage.root,{session:{current:{id:"place"}},replay() {}});
      window.uploads=requests;
    });
    const open=page.locator("[data-prestage-angle]"), save=page.locator("[data-camera-save]");
    assert.match(await open.evaluate(node=>node.previousElementSibling.textContent),/4096p/);
    const resolutions = await page.evaluate(async () => {
      const s = await import("/web/creator/state.js");
      const { freshPreStageState } = await import("/web/creator/prestage-snapshot.js");
      const { noteSettings } = await import("/web/creator/api.js");
      return s.PRESTAGE_ARCHES.map(arch => {
        noteSettings({ prestage_default_arch: arch });
        const fresh = freshPreStageState();
        const saved = s.parsePreStage(JSON.stringify({ arch, short_edge: 1024 }));
        const reopened = s.parsePreStage(s.serializePreStage(saved));
        const legacy = s.parsePreStage(JSON.stringify({ arch, prompt: "Previously authored" }));
        return [arch, s.preStageCanvas(arch).max_short_edge, fresh.short_edge, reopened.short_edge, reopened.use_max_edge, legacy.short_edge];
      });
    });
    for (const [arch, max, fresh, saved, automatic, legacy] of resolutions) {
      assert.equal(fresh, max, arch);
      assert.equal(saved, 1024, arch);
      assert.equal(automatic, false, arch);
      assert.equal(legacy, 1024, arch);
    }
    await open.click();
    await save.waitFor();
    await page.locator('[data-camera-axis="azimuth"]').focus();
    await page.locator('[data-camera-axis="azimuth"]').press("ArrowRight");
    await page.locator("[data-camera-direction]").fill("Change the camera viewpoint.");
    await save.click();
    await page.locator("[data-prestage-angle-off]").waitFor();
    let row=(await page.evaluate(()=>snapshot())).refs[0];
    assert.equal(row.camera_angle.source,row.filename);
    assert.equal(row.camera_angle.projection.filename,"project-ref:place/projected.png");
    assert.equal(row.camera_angle.instruction,"Change the camera viewpoint.");
    assert.equal(await page.evaluate(()=>uploads.length),1);
    await page.evaluate(()=>reopen());
    await open.click();
    assert.equal(await page.locator("[data-camera-direction]").inputValue(),"Change the camera viewpoint.");
    await page.locator(".mmc-loc-camera").getByRole("button",{name:"Cancel"}).click();
    await page.evaluate(()=>stage.takePreviewFrame("captured.png"));
    await open.click();
    await page.locator(".mmc-pop .mmc-opt").filter({hasText:"captured.png"}).click();
    await save.click();
    await page.waitForFunction(()=>Boolean(snapshot().init?.camera_angle));
    const data=await page.evaluate(()=>snapshot());
    assert.equal(data.init.camera_angle.source,"captured.png");
    assert.equal(data.refs[0].camera_angle,undefined);
    assert.equal(data.prompt,"Keep @ref-1.");
    await page.locator("[data-prestage-angle-off]").click();
    assert.equal((await page.evaluate(()=>snapshot())).init.camera_angle,undefined);
    await page.evaluate(()=>{stage.state.refs=[];stage.state.init=null;stage.commit();});
    assert(await open.isDisabled());
    await page.evaluate(()=>{stage.state.arch="krea2";stage.mount();});
    assert.equal(await open.count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS H3-only angle pill, source picker, projection upload, durable angle, captured init, cancel, disable, empty input and source prompt preservation.");
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
