// Real Chromium frame capture and routing with an in-memory project and three fake input slots.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules, bundledVideoUrl } = require("./offline-modules.cjs");
const root=path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname,"../.."));

async function run() {
  const browser = await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE_PATH});
  try {
    const page=await browser.newPage({viewport:{width:900,height:680}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(6000);
    await mountOfflineModules(page,{sourceRoot:root,html:"<!doctype html><body><video style='width:160px;height:100px' muted></video></body>"});
    const source=fs.readFileSync(path.join(root,"web/creator/fullscreen.js"),"utf8");
    await page.route("**/web/creator/fullscreen.js",r=>r.fulfill({contentType:"text/javascript",
      body:source+"\nexport function fixtureShell(value) { open=value; }"}));
    const url=await bundledVideoUrl(page,path.resolve(__dirname,"../.."));
    await page.evaluate(async url=>{
      const {fixtureShell,sendPreviewFrameToPreStage}=await import("/web/creator/fullscreen.js");
      const {frameHandoffButton,capturePreviewFrame}=await import("/web/creator/preview-frame.js");
      const {setUiLocale}=await import("/web/creator/i18n.js");
      (await import("/web/creator/styles.js")).installStyles();
      const {api}=await import("/scripts/api.js");
      setUiLocale("ko");
      const log=window.log={captures:0,uploads:[],commits:[],spawns:0,motions:[]};
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(frames,opts){if(opts?.id)log.motions.push(opts.id);return animate.call(this,frames,opts);};
      const project=window.project={session:{current:{id:"fixture"}},navigation:0};
      const graph={_nodes:[]};
      const node={id:7,graph,mmcBody:{project}};
      const field=document.createElement("button");
      field.textContent="photo";document.body.append(field);
      const pre={comfyClass:"MiniMaxH3PreStage",mmcBody:{
        state:{peer:7,arch:"minimax",refs:[]},
        frameInputAnchor:()=>field,
        takePreviewFrame(name){log.commits.push(["h3image",name]);return true;},
        async prepareFrameDestination(id){
          const before=window.previous;
          return {previous:before,ready:()=>before===window.previous,
            apply(name){log.commits.push([id,name]);return field;}};
        },
      }};
      graph._nodes=[node,pre];
      fixtureShell({node,hosted:pre,busy:()=>false,spawnPreStage:async()=>{log.spawns++;return pre;},revealPane(){}});
      api.fetchApi=async(route,options)=>{
        if(route!=="/continuity/projects/fixture/references")throw Error("Unexpected request: "+route);
        const file=options.body.get("file");
        log.uploads.push([file.name,file.type,file.size]);
        if(window.blockUpload)await new Promise(resolve=>{window.resumeUpload=resolve;});
        return Response.json({path:"project-ref:fixture/frame.png"});
      };
      const video=window.video=document.querySelector("video");video.src=url;
      await new Promise(resolve=>video.addEventListener("loadeddata",resolve,{once:true}));
      const options={surface:()=>video,capture:isCurrent=>{log.captures++;return capturePreviewFrame(video,{filename:"take.mp4",isCurrent});},
        send:(file,isCurrent)=>sendPreviewFrameToPreStage(7,file,{isCurrent})};
      document.body.append(frameHandoffButton(options),frameHandoffButton({...options,compact:true}));
    },url);
    const buttons=page.locator(".mmc-preview-frame-handoff");
    const choices=page.locator(".mmc-frame-chooser");
    assert.equal(await buttons.first().innerText(),"프레임 추출 편집");
    assert.equal(await buttons.last().innerText(),"");
    assert.equal(await buttons.last().getAttribute("aria-label"),"프레임 추출 편집");
    const settle=()=>page.waitForFunction(()=>!document.querySelector(".mmc-preview-frame-handoff[aria-busy]"));
    await buttons.last().click();
    await choices.waitFor();
    assert.equal(await choices.locator("[data-frame-destination]").count(),3);
    assert.match(await choices.innerText(),/시트 작업실/);
    assert.match(await choices.innerText(),/장소 시트/);
    await page.setViewportSize({width:320,height:420});
    assert.ok(await choices.evaluate(node=>node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1));
    await page.setViewportSize({width:900,height:680});
    await page.keyboard.press("Escape");await settle();
    assert.deepEqual(await page.evaluate(()=>[log.captures,log.spawns,log.uploads.length,log.commits.length]),[1,0,0,0]);
    for (const destination of ["sheet","location","h3image"]) {
      const start=await page.evaluate(()=>video.currentTime);
      await buttons.first().click();await choices.waitFor();
      await page.evaluate(()=>{video.currentTime=Math.min(video.duration-.01,video.currentTime+.16);});
      await choices.locator('[data-frame-destination="'+destination+'"]').click();
      await settle();
      const state=await page.evaluate(()=>log);
      assert.deepEqual(state.commits.at(-1),[destination,"project-ref:fixture/frame.png"]);
      assert.deepEqual(state.uploads.at(-1).slice(0,2),["take_t"+start.toFixed(3)+"s.png","image/png"]);
      assert.ok(state.uploads.at(-1)[2]>100);
    }
    assert.deepEqual(await page.evaluate(()=>[log.captures,log.uploads.length,
      log.motions.filter(x=>x==="mmc-frame-shutter").length,log.motions.filter(x=>x==="mmc-extracted-frame-flight").length]),[4,3,4,3]);
    await page.evaluate(()=>{window.previous="prior.png";});
    await buttons.first().click();await choices.locator('[data-frame-destination="location"]').click();
    await page.getByRole("alertdialog").getByRole("button",{name:"취소"}).click();await settle();
    assert.equal(await page.evaluate(()=>log.uploads.length),3);
    await page.emulateMedia({reducedMotion:"reduce"});
    await buttons.first().click();await choices.locator('[data-frame-destination="sheet"]').click();
    await page.getByRole("alertdialog").getByRole("button",{name:"교체",exact:true}).click();await settle();
    assert.equal(await page.evaluate(()=>log.motions.filter(x=>x==="mmc-frame-shutter").length),5);
    assert.equal(await page.evaluate(()=>log.motions.filter(x=>x==="mmc-extracted-frame-flight").length),3);
    await page.evaluate(()=>{window.previous="";window.blockUpload=true;});
    await buttons.first().click();await choices.locator('[data-frame-destination="location"]').click();
    await page.waitForFunction(()=>!!window.resumeUpload);
    await page.evaluate(()=>{project.navigation++;project.session.current.id="other";resumeUpload();});
    await settle();
    assert.equal(await page.evaluate(()=>log.commits.length),4);
    assert.deepEqual(errors,[]);
    console.log("PASS capture-once PNG/time, text/icon, three destinations, shader flash/flight, replace cancel, reduced motion, project switch during upload.");
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
