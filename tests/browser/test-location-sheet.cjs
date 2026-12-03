// PreStage opens the production modal. HTTP, uploads, queue receipts and media are fixtures.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
const file = path.resolve(__dirname, "../../web/creator/presets/covers/poster-still.webp");
const projectId = "11111111-1111-4111-8111-111111111111";

async function cameraLayout(room) {
  return room.evaluate(async el => {
    // Give the camera's ResizeObserver and canvas repaint a frame each.
    for (let i = 0; i < 3; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    const main = el.querySelector(".mmc-location-main");
    const box = selector => el.querySelector(selector).getBoundingClientRect();
    const direct = box("[data-location-direct]");
    const preset = box("[data-location-preset-picker]");
    const rig = box(".mmc-loc-camera-stage.rig");
    const output = el.querySelector(".mmc-loc-camera-stage.output");
    const picture = output.querySelector("canvas");
    const bottom = main.getBoundingClientRect().bottom - parseFloat(getComputedStyle(main).paddingBottom);
    const list = box(".mmc-location-view-list");
    const lastItem = Math.max(list.bottom, ...[...el.querySelectorAll(".mmc-location-views > :not([hidden])")]
      .filter(item => item.matches(".mmc-location-note")).map(item => item.getBoundingClientRect().bottom));
    const live = el.querySelector(".mmc-sheet-render-preview");
    return {
      rigHeight:rig.height, outputHeight:output.getBoundingClientRect().height,
      pictureHeight:picture.getBoundingClientRect().height,
      fittedHeight:Math.min(output.clientHeight,output.clientWidth * picture.height / picture.width),
      tabGap:preset.left-direct.right, tabTopDelta:preset.top-direct.top,
      bottomGap:bottom-lastItem, overflow:main.scrollHeight-main.clientHeight,
      liveBelow:!!live && live.getBoundingClientRect().top >= lastItem-1,
      controlsVisible:box(".mmc-loc-camera-settings").bottom <= bottom+1 && box(".mmc-loc-camera-foot").bottom <= bottom+1,
    };
  });
}

function assertFittedLayout(layout) {
  const report = JSON.stringify(layout);
  assert(layout.tabGap >= -1 && layout.tabGap <= 16 && Math.abs(layout.tabTopDelta) <= 1, report);
  assert(Math.abs(layout.rigHeight-layout.outputHeight) <= 1, report);
  assert(Math.abs(layout.pictureHeight-layout.fittedHeight) <= 2, report);
  assert(layout.liveBelow && layout.overflow > 0 && layout.controlsVisible, report);
  assert(layout.bottomGap >= -1 && layout.bottomGap <= 16, report);
}

async function checkPhotoControls(page,room,embedded) {
  const source=room.locator("[data-location-source]");
  const azimuth=embedded.locator('[data-camera-axis="azimuth"]');
  const picker=page.locator(".mmc-modal.mmc-picker");
  const reset=embedded.getByRole("button",{name:"시점 초기화",exact:true});
  const sourceBox=await source.boundingBox();
  const x=sourceBox.x+sourceBox.width*.55, y=sourceBox.y+sourceBox.height*.55;
  assert.equal(await source.locator("img").evaluate(image=>image.draggable),false);
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+35,y+10,{steps:4});
  assert.notEqual(Number(await azimuth.inputValue()),0);
  await page.mouse.move(sourceBox.x+sourceBox.width+10,y,{steps:4});await page.mouse.up();
  const released=await azimuth.inputValue();
  await page.mouse.move(x,y,{steps:3});
  assert.equal(await azimuth.inputValue(),released);
  assert.equal(await picker.count(),0);

  // The next real click and keyboard activation must each still open the normal picker.
  for (const open of [()=>page.mouse.click(x,y),()=>source.press("Enter")]) {
    await open();await picker.waitFor();
    await picker.locator(".mmc-modal-head .mmc-close").click();
    await picker.waitFor({state:"detached"});
  }
  await reset.click();
  await source.evaluate(async button=>{
    const blob=await (await fetch(button.querySelector("img").src)).blob();
    const data=new DataTransfer();
    data.items.add(new File([blob],"dropped-location.webp",{type:"image/webp"}));
    for(const type of ["dragover","drop"]) {
      button.parentElement.querySelector('[data-camera-gesture="primary"]').dispatchEvent(
        new DragEvent(type,{dataTransfer:data,bubbles:true,cancelable:true}));
    }
  });
  await room.getByText("dropped-location.webp",{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector("[data-camera-save]")?.disabled===false);
  assert.equal(await azimuth.inputValue(),"0");
  assert.equal(await picker.count(),0);
  const depthButton=embedded.getByRole("button",{name:"깊이 미리보기",exact:true});
  const sourceFrame=room.locator(".mmc-location-source-frame");
  for (const [mode,axisName] of [["기준점 궤도","azimuth"],["카메라 자유 이동","offset_x"]]) {
    await embedded.getByRole("button",{name:mode,exact:true}).click();
    const axis=embedded.locator('[data-camera-axis="'+axisName+'"]');
    for (const depth of [false,true]) {
      if (depth) {
        await depthButton.click();
        await embedded.getByRole("button",{name:"깊이 미리보기",pressed:true}).waitFor();
      }
      const handle=sourceFrame.locator('[data-camera-gesture="primary"]');
      const box=await handle.boundingBox();
      assert(box?.width>0 && box.height>0);
      const before=await axis.inputValue();
      const hx=box.x+box.width/2, hy=box.y+box.height/2;
      await page.mouse.move(hx,hy);await page.mouse.down();
      await page.mouse.move(hx+17,hy-8,{steps:4});await page.mouse.up();
      assert.notEqual(await axis.inputValue(),before,mode+" original handle, depth "+depth);
      assert.equal(await picker.count(),0);
      if (depth) await depthButton.click();
    }
  }
  await embedded.getByRole("button",{name:"기준점 궤도",exact:true}).click();
  await reset.click();
  await room.locator("[data-location-preset-picker]").click();
  assert.equal(await sourceFrame.locator("[data-camera-gesture]:visible").count(),0);
  await room.locator("[data-location-direct]").click();
  const targetButton=embedded.getByRole("button",{name:"기준점 지정",exact:true}).first();
  const target=embedded.locator("[data-camera-target]");
  await targetButton.click();
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  const photo=await target.locator("img").boundingBox();
  const at=(fx,fy)=>[photo.x+photo.width*fx,photo.y+photo.height*fy];
  const marker=()=>target.locator("i").boundingBox();
  await page.mouse.move(...at(.3,.4));await page.mouse.down();
  await page.mouse.move(...at(.7,.65),{steps:4});
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  const moved=await marker();
  assert(Math.abs(moved.x+moved.width/2-at(.7,.65)[0])<2);
  await page.mouse.up();
  assert.equal(await target.isVisible(),false);
  await targetButton.click();
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  const prior=await marker();
  await target.evaluate(box=>box.addEventListener("gotpointercapture",e=>box.releasePointerCapture(e.pointerId),{once:true}));
  await page.mouse.move(...at(.6,.5));await page.mouse.down();
  await page.mouse.move(...at(.45,.4));
  await page.mouse.move(...at(.4,.3));await page.mouse.up();
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  assert.deepEqual(await marker(),prior,"Losing pointer capture should restore the previous marker");
  await target.press("ArrowLeft");await target.press("Enter");
  assert.equal(await target.isVisible(),false);
  await reset.click();
  console.log("PASS original photo drag/handles across flat/depth and orbit/free, outside release, picker click/keyboard, file drop, preset switch and target capture.");
}

const resultDimensions = [[4096,2160],[1536,4096]];
async function installLargeResultFixtures(page) {
  const originals = await page.evaluate(sizes => sizes.map(([width,height]) => {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#416369"; ctx.fillRect(0,0,width,height);
    return canvas.toDataURL("image/png").split(",")[1];
  }),resultDimensions);
  const match = url => url.pathname.endsWith("/view") && /^(reverse|high)_00001_\.png$/.test(url.searchParams.get("filename"));
  const serve = route => {
    const name = new URL(route.request().url()).searchParams.get("filename");
    return route.fulfill({contentType:"image/png",body:Buffer.from(originals[Number(name.startsWith("high"))],"base64")});
  };
  await page.route(match,serve);
}

async function checkResultGallery(page,room) {
  const results = room.locator("[data-location-results]");
  const latest = await page.evaluate(() => runs.at(-1).job.name);
  const cards = results.locator('[data-location-run-id="' + latest + '"]');
  const first = cards.first();
  assert((await first.boundingBox()).width < 210, "List thumbnails must stay compact when only two files exist");
  assert.match(await first.locator("img").getAttribute("src"), /\/continuity\/thumb[?]/);
  await first.click();
  const viewport = page.viewportSize();
  for (let i=0; i<2; i++) {
    if (i) await results.getByRole("button",{name:"다음",exact:true}).click();
    for (const size of [{width:380,height:690},viewport]) {
      await page.setViewportSize(size);
      const geometry = await results.locator(".mmc-location-result-stage img").evaluate(async img => {
        await img.decode();
        const r=img.getBoundingClientRect(),stage=img.parentElement.getBoundingClientRect();
        const body=img.closest(".mmc-location-main");
        return {size:[img.naturalWidth,img.naturalHeight], width:r.width, height:r.height,
          fits:r.x>=stage.x && r.y>=stage.y && r.right<=stage.right+1 && r.bottom<=stage.bottom+1,
          overflow:[body.scrollWidth-body.clientWidth,body.scrollHeight-body.clientHeight]};
      });
      assert.deepEqual(geometry.size,resultDimensions[i]);
      assert(geometry.fits && geometry.width>90 && geometry.height>90,JSON.stringify(geometry));
      assert(Math.abs(geometry.width/geometry.height-resultDimensions[i][0]/resultDimensions[i][1])<.01,JSON.stringify(geometry));
      assert(geometry.overflow.every(amount=>amount<=1),JSON.stringify(geometry));
      assert.equal(await page.getByRole("dialog").count(),1,"Viewing a result stays inside the sheet");
    }
  }
  await results.locator("[data-location-result-back]").click();
  assert.equal(await cards.count(),2);
  assert(await cards.nth(1).evaluate(node=>node===document.activeElement));
}

async function generateCurrent(page, room, run=room.locator("[data-location-current-run]"), inspectPending=false) {
  const shownSeed = Number(await room.locator(".mmc-sheet-seed-input").inputValue());
  const imageSettings = { megapixels:Number(await room.locator("[data-location-megapixels]").inputValue()),
    steps:Number(await room.locator("[data-location-steps]").inputValue()) };
  const count=await page.evaluate(()=>runs.length);
  if (inspectPending) await page.evaluate(()=>{
    window.locationHistoryGate=new Promise(resolve=>{window.finishLocationHistory=resolve;});
  });
  assert.equal(await run.isEnabled(),true);
  await run.click();
  await page.waitForFunction(count=>window.runs.length>count,count);
  if (inspectPending) {
    const instruction=room.locator("[data-camera-direction]");
    assert(await instruction.evaluate(node=>node.readOnly && !node.closest("[inert]")));
    await instruction.focus();
    await instruction.press("Control+a");
    assert(await instruction.evaluate(node=>node.selectionEnd-node.selectionStart===node.value.length));
    await room.getByRole("button",{name:"결과",exact:true}).click();
    await room.getByText("생성이 끝나면 여기에 결과가 표시됩니다.",{exact:true}).waitFor();
    assert.equal(await room.locator("[data-location-result]").count(),0);
    await room.getByRole("button",{name:"시점 설정",exact:true}).click();
    await page.evaluate(()=>{window.finishLocationHistory();window.locationHistoryGate=null;});
  }
  await room.locator("[data-location-results]").waitFor();
  const latest=await page.evaluate(()=>runs.at(-1).body);
  assert.equal(latest.seed, shownSeed);
  assert.deepEqual(latest.image_settings, imageSettings);
  assert.equal(await page.evaluate(()=>runs.length),count+1);
  assert.equal(latest.views.length,1);
  assert.match(latest.views[0].id,/^custom-[1-9]\d?$/);
  assert.equal(latest.source,"project-ref:"+projectId+"/fixture/dropped-location.webp");
  assert.equal(latest.project_id,projectId);
  await room.getByRole("button",{name:"시점 설정",exact:true}).click();
  return latest;
}

async function checkCurrentCamera(page,room,camera) {
  const axis=key=>camera.locator('[data-camera-axis="'+key+'"]');
  const instruction=camera.locator("[data-camera-direction]");
  const reset=camera.getByRole("button",{name:"시점 초기화",exact:true});
  const depth=camera.getByRole("button",{name:"깊이 미리보기",exact:true});
  const current=room.locator("[data-location-current-run]");
  assert.equal(await room.locator("[data-location-view]").count(),0);
  assert.equal(await current.isEnabled(),true);
  assert.equal(await room.locator("[data-location-run]").isVisible(),false);
  const defaultText=await instruction.inputValue();
  await instruction.scrollIntoViewIfNeeded();
  const field=await instruction.boundingBox();
  await page.mouse.move(field.x+9,field.y+10);
  await page.mouse.down();await page.mouse.move(field.x+85,field.y+10,{steps:5});await page.mouse.up();
  assert(await instruction.evaluate(el=>el.selectionEnd>el.selectionStart),"Camera text supports mouse selection");
  await instruction.press("Control+End");
  await page.keyboard.type("temporary");
  await instruction.press("Control+z");
  assert.equal(await instruction.inputValue(),defaultText,"Native undo restores the original instruction");
  await instruction.fill("A manual instruction for the initial pose");
  await axis("azimuth").evaluate(el=>{
    el.step="any";
    el.value="0.002";
    el.dispatchEvent(new Event("input",{bubbles:true}));
    el.step="1";
  });
  assert.equal(await instruction.inputValue(),defaultText,"A pose change clears the override even when the printed angle rounds to zero");
  await axis("azimuth").fill("28");
  await axis("elevation").fill("12");
  const directed=await instruction.inputValue();
  assert.notEqual(directed,defaultText);
  const flat=await generateCurrent(page,room,current,true);
  const flatView=flat.views[0];
  assert.equal(flatView.camera_instruction,undefined);
  assert.equal(directed,await page.evaluate(async pose=>{
    const {cameraDirection}=await import("/web/creator/location-camera-direction.js");
    return cameraDirection(pose);
  },flatView.camera));
  assert.equal(flatView.camera.azimuth,28);
  assert.equal(flatView.camera.elevation,12);
  assert.equal(flat.final_video,false);
  assert.match(flatView.guide,/\[temp\]$/);
  const flatGuide=await page.evaluate(()=>guideUploads.at(-1).digest);
  const edited="Pan to the far side.\nKeep the horizon level.";
  await instruction.fill(edited);
  await depth.click();
  await camera.getByRole("button",{name:"깊이 미리보기",pressed:true}).waitFor();
  assert.equal(await instruction.inputValue(),edited,"Depth repaint must preserve the editor");
  await camera.getByRole("button",{name:"크게 보기",exact:true}).click();
  const dialog=page.locator(".mmc-loc-camera.mmc-modal");
  assert.equal(await dialog.locator("[data-camera-direction]").inputValue(),edited);
  await dialog.locator('[data-camera-axis="elevation"]').fill("32");
  assert.notEqual(await dialog.locator("[data-camera-direction]").inputValue(),edited);
  await dialog.getByRole("button",{name:"취소",exact:true}).click();
  assert.equal(await instruction.inputValue(),edited,"Cancel restores the previous pose and its edited instruction");
  const depthView=(await generateCurrent(page,room)).views[0];
  assert.deepEqual(depthView.camera,flatView.camera);
  assert.equal(depthView.camera_instruction,edited,"Model receives the text shown in the editor");
  assert.equal(await instruction.inputValue(),edited);
  assert.match(depthView.guide,/\[temp\]$/);
  assert.notEqual(await page.evaluate(()=>guideUploads.at(-1).digest),flatGuide,
    "A depth-projected guide must differ from a flat projection of the same photo and pose");
  await axis("azimuth").fill("180");
  await axis("elevation").fill("0");
  const numberOfGuides=await page.evaluate(()=>guideUploads.length);
  for (const mode of ["depth","flat"]) {
    const reverse=(await generateCurrent(page,room)).views[0];
    assert.equal(reverse.camera_instruction,undefined,"Moving the camera clears the old override");
    assert.equal(reverse.camera.azimuth,180);
    assert.equal(reverse.guide,undefined,mode+" must not submit an invented back side");
    assert.equal(await page.evaluate(()=>guideUploads.length),numberOfGuides);
    if (mode==="depth") await depth.click();
  }
  await reset.click();
  assert.equal(await instruction.inputValue(),defaultText);
  await instruction.fill("Edited neutral pose.");
  await reset.click();
  assert.equal(await instruction.inputValue(),defaultText,"Reset also clears edits when already at the neutral pose");
  await instruction.fill("  ");
  await instruction.press("Tab");
  assert.equal(await instruction.inputValue(),defaultText,"Leaving an empty instruction restores automatic direction");
  const stage=await camera.locator(".mmc-loc-camera-stage.output").boundingBox();
  const centerX=stage.x+stage.width/2, centerY=stage.y+stage.height/2;
  await page.mouse.move(centerX,centerY);
  await page.mouse.down();await page.mouse.move(centerX+32,centerY-11,{steps:3});await page.mouse.up();
  assert.notEqual(await instruction.inputValue(),defaultText);
  const dragged=(await generateCurrent(page,room)).views[0];
  assert(Math.abs(dragged.camera.azimuth-Number(await axis("azimuth").inputValue()))<=.5);
  assert(dragged.camera.azimuth>0 && dragged.camera.elevation>0);
  await reset.click();
  await camera.getByRole("button",{name:"카메라 자유 이동",exact:true}).click();
  await axis("offset_x").fill("0.32");
  await axis("azimuth").fill("9");
  const note=room.locator("[data-location-current-prompt]");
  const disclosure=note.locator("xpath=ancestor::details[1]").locator("summary");
  if (!await note.isVisible()) await disclosure.click();
  await note.fill("Keep the loading dock in view.");
  await camera.getByRole("button",{name:"크게 보기",exact:true}).click();
  const expanded=page.locator(".mmc-loc-camera.mmc-modal");
  await expanded.waitFor();
  const free=(await generateCurrent(page,room,expanded.locator("[data-location-current-run]"))).views[0];
  assert.equal(free.camera.mode,"free");
  assert.equal(free.camera.offset_x,.32);
  assert.equal(free.camera.azimuth,9);
  assert.equal(free.prompt,"Keep the loading dock in view.");
  assert.equal(await expanded.count(),0);
  assert.equal(await room.locator("[data-location-view]").count(),0,
    "Generating from the live camera must not add stored views");
  await reset.click();
  await note.fill("");
  await disclosure.click();
  console.log("PASS live direct capture before adding any view, flat/depth projection, reverse fallback and free camera payload.");
}

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(6500);
  try {
    await mountOfflineModules(page, { sourceRoot: root, html: '<!doctype html><html class="dark-theme" style="--comfy-menu-bg:#171718;--fg-color:#fff;--input-text:#ddd;--descrip-text:#aaa;--bg-color:#202020"><body style="background:#202022"></body></html>' });
    await page.route(url => url.origin === "https://continuity.test" && /\/(?:view|thumb|references)$/.test(url.pathname),
      route => route.fulfill({ contentType: "image/webp", body: fs.readFileSync(file) }));
    // The completed live preview and result details intentionally share an image URL.
    await installLargeResultFixtures(page);
    await page.evaluate(async projectId => {
      const { api } = await import("/scripts/api.js");
      const { installStyles } = await import("/web/creator/styles.js");
      const { setUiLocale } = await import("/web/creator/i18n.js");
      const { setProjectOwner } = await import("/web/creator/project-scope.js");
      const { PreStageBody } = await import("/web/creator/prestage.js");
      const { emptyPreStage } = await import("/web/creator/state.js");
      window.app.extensionManager.setting.get = key => key === "Comfy.Locale" ? "ko" : undefined;
      installStyles();
      setUiLocale("ko");
      const events = new EventTarget();
      api.addEventListener = events.addEventListener.bind(events);
      api.removeEventListener = events.removeEventListener.bind(events);
      api.dispatchEvent = events.dispatchEvent.bind(events);
      api.clientId = "location-fixture";
      window.runs = [];
      window.guideUploads = [];
      window.depthRequests = 0;
      window.ready = true;
      const loraName = "H3/location-study.safetensors";
      const loraFixture = {name:loraName,base:"location-study.safetensors",card_title:"Location study",
        preview:"image",sources:["loose"],trained_words:["location study"],strength:.8};
      const folders = [{path:"",count:1},{path:"H3",count:1}];
      const priorFetch = api.fetchApi;
      api.fetchApi = async (url, options = {}) => {
        const key = String(url);
        if (key.endsWith("/location_sheet/capabilities")) {
          window.capabilityRequest = JSON.parse(options.body ?? "{}");
          return Response.json({available: window.ready, engine:"h3image", missing:window.ready ? [] : ["fixture weights"],
            video_available:true, video_missing:[], loras:[loraName], image_defaults:{megapixels:16,steps:8}});
        }
        if (key.startsWith("/continuity/loras?") || key === "/continuity/loras_named")
          return Response.json({loras:[loraFixture],folders});
        if (key === "/upload/image") {
          const file = options.body.get("image");
          const meta = {name:file.name,subfolder:options.body.get("subfolder") || "",type:options.body.get("type") || "input"};
          if (meta.type === "temp") {
            const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
            window.guideUploads.push({...meta,size:file.size,digest:Array.from(new Uint8Array(digest)).join(",")});
          }
          return Response.json(meta);
        }
        if (key.endsWith("/location_sheet/camera_depth")) {
          window.depthRequests++;
          const canvas = document.createElement("canvas");
          canvas.width=128;canvas.height=96;
          const ctx=canvas.getContext("2d");
          const grad=ctx.createLinearGradient(0,0,128,0);
          grad.addColorStop(0,"#111");grad.addColorStop(1,"#eee");
          ctx.fillStyle=grad;ctx.fillRect(0,0,128,96);
          return new Response(await new Promise(resolve=>canvas.toBlob(resolve,"image/png")));
        }
        if (key === "/continuity/projects/" + projectId + "/references") return Response.json({
          kind: "image", path: "project-ref:" + projectId + "/fixture/" + options.body.get("file").name,
        });
        if (key.endsWith("/location_sheet/run")) {
          const body = JSON.parse(options.body);
          const id = String(window.runs.length + 1);
          const job = { name: id.padStart(32, "a"), prompt_id: "fixture-" + id,
            views: body.views.map((view, i) => ({ id: view.id, node_id: String(i + 20) })),
            video_node: body.final_video ? "90" : null };
          window.runs.push({ body, job });
          return Response.json(job);
        }
        if (key.startsWith("/history/")) {
          if (window.locationHistoryGate) await window.locationHistoryGate;
          const id = key.slice(9);
          return Response.json({[id]: { status: { completed: true, status_str: "success" }, outputs:{} }});
        }
        if (key === "/queue") return Response.json({queue_running:[], queue_pending:[]});
        if (key.endsWith("/location_sheet/results")) {
          const { name } = JSON.parse(options.body);
          const { body } = window.runs.find(row => row.job.name === name);
          const files = body.views.map(({ id }) => ({kind:"image", view:id, filename:id + "_00001_.png",
            subfolder:"minimax_h3/sheets_image_location/" + name, type:"output", continuity_output:true}));
          if (body.final_video) files.push({kind:"video",view:"video",filename:"video_00001_.mp4",
            subfolder:"minimax_h3/sheets_image_location/" + name,type:"output", continuity_output:true});
          return Response.json({files});
        }
        return priorFetch(key, options);
      };
      const state = emptyPreStage();
      window.stageBody = new PreStageBody({ state, node: {id:17,properties:{},graph:{}}, nodeId:()=>17, onCommit(){} });
      stageBody.state.models.minimax = {model:"h3/location.safetensors",clip:"h3/text.safetensors",vae:"h3/vae.safetensors"};
      document.body.append(stageBody.root);
      setProjectOwner(stageBody.root, { session:{ current:{id:projectId} }, replay(){} });
    }, projectId);
    const trigger = page.getByRole("button", {name:"장소 시트",exact:true});
    assert.equal(await trigger.evaluate(button => button.previousElementSibling?.textContent), "시트 작업실");
    await trigger.click();
    const room = page.locator(".mmc-location-room");
    await room.waitFor();
    const resultsTab=room.getByRole("button",{name:"결과",exact:true});
    assert.equal(await resultsTab.isVisible(),true);
    await resultsTab.press("Enter");
    await room.getByText("아직 생성된 장소 시트가 없습니다.",{exact:true}).waitFor();
    assert.equal(await resultsTab.getAttribute("aria-pressed"),"true");
    assert.equal(await room.locator("[data-location-result]").count(),0);
    await room.getByRole("button",{name:"시점 설정",exact:true}).click();
    const view = id => room.locator('[data-location-view="' + id + '"]');
    const check = id => view(id).locator('input[type=checkbox]');
    const prompt = id => view(id).locator('[contenteditable=true]');
    const run = room.locator("[data-location-run]");
    const video = room.locator("[data-location-video]");
    const directTab = room.locator("[data-location-direct]");
    const presetsTab = room.locator("[data-location-preset-picker]");
    const preset = id => room.locator('[data-location-preset="' + id + '"]');
    const embedded = room.locator("[data-location-camera-host]");
    const screenshotDir = process.env.CONTINUITY_UX_SCREENSHOT_DIR;
    if (screenshotDir) fs.mkdirSync(screenshotDir, {recursive:true});
    assert.equal(await run.isDisabled(), true);
    assert.equal(await video.isChecked(), false);
    assert.equal(await directTab.getAttribute("aria-pressed"),"true");
    assert.equal(await room.locator("[data-location-view]").count(),0);
    assert.equal(await preset("reverse").isVisible(),false);
    const resolutions = room.locator("[data-location-megapixels] option");
    assert.deepEqual(await resolutions.allTextContents(), ["4 MP","8 MP","16 MP"]);
    const initialSize = await room.boundingBox();
    assert(initialSize.width>=1408 && initialSize.height>=868);
    for (const [name,width,height,expected] of [["square",20,20,"4096 × 4096 · 16 MP"],
      ["tall",10,90,"목표 16 MP · 2688 × 6272 · 16.08 MP"]]) {
      const filename = name + ".png";
      const png = await page.evaluate(([w,h]) => {
        const image=document.createElement("canvas");image.width=w;image.height=h;
        return image.toDataURL("image/png").split(",")[1];
      },[width,height]);
      const image = Buffer.from(png,"base64");
      const match = url => url.pathname.endsWith("/references") && url.searchParams.get("path")?.endsWith("/" + filename);
      await page.route(match, route=>route.fulfill({contentType:"image/png",body:image}));
      await room.locator("[data-location-upload]").setInputFiles({name:filename,mimeType:"image/png",buffer:image});
      await page.waitForFunction(value=>document.querySelector("[data-location-megapixels]")?.selectedOptions[0]?.textContent===value,expected);
      await page.unroute(match);
    }
    await room.locator("[data-location-upload]").setInputFiles(file);
    await embedded.locator("canvas").first().waitFor();
    await page.waitForFunction(() => document.querySelector("[data-location-megapixels] option")?.textContent.includes("2496"));
    assert.deepEqual(await resolutions.allTextContents(), ["목표 4 MP · 2496 × 1664 · 3.96 MP",
      "목표 8 MP · 3552 × 2368 · 8.02 MP", "목표 16 MP · 5024 × 3360 · 16.1 MP"]);
    await page.waitForFunction(() => document.querySelector("[data-camera-save]")?.disabled === false);
    await checkPhotoControls(page,room,embedded);
    await checkCurrentCamera(page,room,embedded);
    await page.setViewportSize({width:1870,height:880});
    const normal = await cameraLayout(room);
    assertFittedLayout(normal);
    if (screenshotDir) await room.screenshot({path:path.join(screenshotDir,"location-preview-fit.png")});
    await page.setViewportSize({width:1870,height:1080});
    const tall = await cameraLayout(room);
    assertFittedLayout(tall);
    assert(tall.rigHeight-normal.rigHeight>175, JSON.stringify({normal,tall}));
    await embedded.getByRole("button",{name:"카메라 자유 이동",exact:true}).click();
    const free = await cameraLayout(room);
    assertFittedLayout(free);
    assert(tall.rigHeight-free.rigHeight>20, JSON.stringify({tall,free}));
    await embedded.getByRole("button",{name:"기준점 궤도",exact:true}).click();
    await page.setViewportSize({width:1440,height:900});
    const noViews = await cameraLayout(room);
    assertFittedLayout(noViews);
    assert.equal(await page.evaluate(()=>capabilityRequest.models.model),"h3/location.safetensors");
    await page.evaluate(()=>{stageBody.state.models.minimax.model="h3/updated.safetensors";});
    assert.equal(await run.isDisabled(),true);
    await presetsTab.click();
    assert.equal(await preset("reverse").getAttribute("aria-pressed"),"false");
    assert.equal(await room.locator("[data-location-preset]:visible").count(),16);
    assert.equal(await room.locator("[data-location-presets] fieldset").count(),3);
    const nine = ["front","front-left","front-right","left","right","rear-left","rear-right","reverse","side"];
    for (const id of nine) await preset(id).click();
    await directTab.click();
    await page.setViewportSize({width:1280,height:680});
    const lastSelected = view(nine.at(-1));
    await lastSelected.scrollIntoViewIfNeeded();
    const listAccessible = await lastSelected.evaluate(row => {
      const main = row.closest(".mmc-location-main").getBoundingClientRect();
      const box = row.getBoundingClientRect();
      return box.top >= main.top-1 && box.bottom <= main.bottom+1;
    });
    assert(listAccessible, "The last selected viewpoint must remain reachable in a short window.");
    await page.setViewportSize({width:1440,height:900});
    await presetsTab.click();
    await video.check();
    assert.equal(await run.isDisabled(),true);
    await directTab.click();
    const singleWithVideo=await generateCurrent(page,room);
    assert.equal(singleWithVideo.final_video,true);
    assert.equal(await room.locator("[data-location-view] input[type=checkbox]:checked").count(),nine.length);
    await presetsTab.click();
    assert.equal(await run.isDisabled(),true);
    await preset("side").click();
    assert.equal(await run.isEnabled(),true);
    await video.uncheck();
    for (const id of nine.slice(0,-1)) await preset(id).click();
    await preset("reverse").click();
    const placeholder = await prompt("reverse").getAttribute("data-placeholder");
    assert.match(placeholder, /원본|첨부/);
    assert.equal(await prompt("reverse").textContent(), "");
    await preset("high").click();
    await prompt("high").fill("등대 위에서 해안선을 내려다보는 구도");
    await preset("side").click();
    await prompt("side").fill("바다 쪽에서 등대를 바라보기");
    await check("side").uncheck();
    assert.equal(await view("side").isVisible(),false);
    await preset("side").click();
    assert.equal(await prompt("side").textContent(),"바다 쪽에서 등대를 바라보기");
    await preset("side").click();
    if (screenshotDir) await room.screenshot({path:path.join(screenshotDir,"location-presets.png")});
    await directTab.click();
    const twoViews = await cameraLayout(room);
    assertFittedLayout(twoViews);
    assert(noViews.rigHeight-twoViews.rigHeight>35, JSON.stringify({noViews,twoViews}));
    console.log("Preview layout (CSS px)", JSON.stringify({
      at880:normal.rigHeight, at1080:tall.rigHeight, freeAt1080:free.rigHeight,
      emptyAt900:noViews.rigHeight, twoViewsAt900:twoViews.rigHeight, tabGap:normal.tabGap,
      scrollOverflow:[normal,tall,free,noViews,twoViews].map(layout => layout.overflow),
    }));
    if (screenshotDir) await room.screenshot({path:path.join(screenshotDir,"location-desktop.png")});
    for (const width of [1000, 390, 320]) {
      await page.setViewportSize({width,height:740});
      const bounds = await room.evaluate(el => {
        const box = el.getBoundingClientRect();
        const main = el.querySelector(".mmc-location-main");
        return [box.left,box.right,box.top,box.bottom,el.scrollWidth-el.clientWidth,main.scrollWidth-main.clientWidth];
      });
      assert.ok(bounds[0] >= -1 && bounds[1] <= width + 1 && bounds[2] >= -1 && bounds[3] <= 741 && bounds[4] <= 1 && bounds[5] <= 1,
        JSON.stringify({width,bounds}));
    }
    if (screenshotDir) await room.screenshot({path:path.join(screenshotDir,"location-mobile.png")});
    await page.setViewportSize({width:1440,height:900});
    const seedInput = room.locator(".mmc-sheet-seed-input");
    assert.equal(await room.locator('[data-sheet-seed-mode="random"]').getAttribute("aria-pressed"),"true");
    const firstSeed = Number(await seedInput.inputValue());
    await run.click();
    await room.locator("[data-location-results] img").first().waitFor();
    const first = await page.evaluate(() => runs.at(-1).body);
    assert.equal(first.seed, firstSeed);
    assert.deepEqual(first.image_settings, {megapixels:16,steps:8});
    assert.deepEqual(first.models,{model:"h3/updated.safetensors",clip:"h3/text.safetensors",vae:"h3/vae.safetensors"});
    assert.deepEqual(first.views.map(view => view.id), ["reverse","high"]);
    assert.equal(first.views[0].prompt ?? "", "");
    assert.equal(first.views[1].prompt, "등대 위에서 해안선을 내려다보는 구도");
    assert.equal(first.final_video,false);
    assert.equal(JSON.stringify(first).includes("바다 쪽에서"),false);
    const latestRunId = await page.evaluate(() => runs.at(-1).job.name);
    assert.equal(await room.locator('[data-location-run-id="' + latestRunId + '"] img').count(),2);
    assert.equal(await room.locator("[data-location-results] video").count(),0);
    await checkResultGallery(page,room);
    assert.ok(first.source.startsWith("project-ref:" + projectId + "/"));
    await room.getByRole("button",{name:"시점 설정",exact:true}).click();
    await check("reverse").uncheck();
    assert.notEqual(Number(await seedInput.inputValue()), firstSeed);
    await room.locator('[data-sheet-seed-mode="fixed"]').click();
    await seedInput.fill("0");
    await room.locator("[data-location-megapixels]").selectOption("4");
    await room.locator("[data-location-steps]").fill("6");
    await check("high").uncheck();
    assert.equal(await run.isDisabled(),true);
    await presetsTab.click();
    await preset("high").click();
    await video.check();
    await run.click();
    await room.locator("[data-location-results]").waitFor();
    const videoRunId = await page.evaluate(() => runs.at(-1).job.name);
    const finalClip = room.locator('[data-location-result="video"][data-location-run-id="' + videoRunId + '"]');
    await finalClip.waitFor();
    assert.equal(await room.locator("[data-location-results] video").count(),0);
    const matchClip = url=>url.pathname.endsWith("/continuity/output/view") && url.searchParams.get("scope")==="managed"
      && url.searchParams.get("filename")==="video_00001_.mp4";
    await page.route(matchClip,route=>route.fulfill({contentType:"video/mp4",path:path.resolve(__dirname,"../../docs/vid/motion-fix-calm.mp4")}));
    await finalClip.click();
    await page.waitForFunction(()=>document.querySelector(".mmc-location-result-stage video")?.videoWidth>0);
    assert(await room.locator(".mmc-location-result-stage video").evaluate(v=>v.controls && v.paused));
    await room.locator("[data-location-result-back]").click();
    assert.equal(await room.locator("[data-location-results] video").count(),0);
    await page.unroute(matchClip);
    assert.equal(await page.evaluate(() => runs.at(-1).body.final_video),true);
    assert.equal(await page.evaluate(() => runs.at(-1).body.seed),0);
    assert.deepEqual(await page.evaluate(() => runs.at(-1).body.image_settings),{megapixels:4,steps:6});
    assert.deepEqual(await page.evaluate(() => runs.at(-1).body.views.map(v=>v.id)),["high"]);
    await room.getByRole("button",{name:"시점 설정",exact:true}).click();
    await video.uncheck();
    await check("high").uncheck();
    await directTab.click();
    const camera = embedded;
    const save = camera.getByRole("button",{name:"시점 추가",exact:true});
    const axis = camera.locator('[data-camera-axis="azimuth"]');
    await axis.fill("25");
    await axis.dispatchEvent("input");
    const depth = camera.getByRole("button",{name:"깊이 미리보기",exact:true});
    await depth.click();
    await page.waitForFunction(()=>Array.from(document.querySelectorAll(".mmc-loc-camera button")).some(b=>b.textContent==="깊이 미리보기"&&b.getAttribute("aria-pressed")==="true"));
    assert.equal(await page.evaluate(()=>depthRequests),1);
    if (screenshotDir) await camera.screenshot({path:path.join(screenshotDir,"location-camera.png")});
    await camera.locator("[data-camera-direction]").fill("Aim from above the doorway.");
    await save.click();
    await view("custom-1").waitFor();
    assert.equal(await camera.isVisible(),true);
    await prompt("custom-1").fill("Keep the original skyline.");
    await view("custom-1").locator("[data-location-camera-edit]").click();
    const editing = page.getByRole("dialog").filter({has:page.getByRole("button",{name:"변경 저장",exact:true})}).last();
    const editAxis = editing.locator('[data-camera-axis="azimuth"]');
    assert.equal(await editAxis.inputValue(),"25");
    const editedDirection=editing.locator("[data-camera-direction]");
    assert.equal(await editedDirection.inputValue(),"Aim from above the doorway.");
    await editAxis.fill("-75");
    await editAxis.dispatchEvent("input");
    await editing.getByRole("button",{name:"취소",exact:true}).click();
    await view("custom-1").locator("[data-location-camera-edit]").click();
    assert.equal(await editedDirection.inputValue(),"Aim from above the doorway.");
    await editedDirection.fill("Pan across the threshold from above.");
    await editing.getByRole("button",{name:"변경 저장",exact:true}).click();
    await room.locator("[data-location-loras]").click();
    const manager = page.locator(".mmc-lora-manager");
    await manager.getByRole("button",{name:"LoRA 라이브러리",exact:true}).click();
    const art = manager.locator('.mmc-lora[data-lora-name="H3/location-study.safetensors"] .mmc-lora-art');
    await art.focus();
    await art.press("Enter");
    await room.locator("[data-location-lora-files]").getByText(/location-study|Location study/).first().waitFor();
    await manager.getByRole("button",{name:"완료",exact:true}).click();
    const priorUploads=await page.evaluate(()=>guideUploads.length);
    await run.click();
    await room.locator("[data-location-results] img").first().waitFor();
    const manual = await page.evaluate(()=>runs.at(-1).body);
    assert.deepEqual(manual.views.map(v=>v.id),["custom-1"]);
    assert.equal(manual.views[0].camera.azimuth,25);
    assert.equal(manual.views[0].camera_instruction,"Pan across the threshold from above.");
    assert.equal(manual.views[0].prompt,"Keep the original skyline.");
    assert.match(manual.views[0].guide,/\[temp\]$/);
    assert.equal(manual.loras[0].name,"H3/location-study.safetensors");
    const guides = await page.evaluate(before=>guideUploads.slice(before),priorUploads);
    assert.equal(guides.length,1);
    assert.ok(guides[0].size>100);
    await room.getByRole("button",{name:"시점 설정",exact:true}).click();
    await presetsTab.click();
    await preset("front-right").click();
    assert.equal(await room.locator("[data-location-current-run]").isVisible(),false);
    await directTab.click();
    await axis.fill("-40");
    const exclusive=await generateCurrent(page,room);
    assert.equal(exclusive.views[0].camera.azimuth,-40);
    assert.equal(exclusive.views[0].camera_instruction,undefined);
    assert.equal(exclusive.views[0].prompt??"","");
    assert.deepEqual(exclusive.loras,manual.loras);
    assert.equal(await prompt("custom-1").innerText(),"Keep the original skyline.");
    assert.equal(await check("custom-1").isChecked(),true);
    assert.equal(await check("front-right").isChecked(),true);
    await run.click();
    await room.locator("[data-location-results]").waitFor();
    const batch=await page.evaluate(()=>runs.at(-1).body.views);
    assert.deepEqual(batch.map(v=>v.id),["front-right","custom-1"]);
    assert.equal(batch[0].camera,undefined);
    assert.equal(batch[1].camera.azimuth,25);
    assert.equal(batch[1].camera_instruction,"Pan across the threshold from above.");
    assert.equal(batch[1].prompt,"Keep the original skyline.");
    console.log("PASS live camera and saved batch are independent with pending presets, a custom camera, and LoRA.");
    await page.evaluate(() => stageBody.closeSheetRoom());
    await room.waitFor({state:"detached"});
    await page.evaluate(() => { window.ready = false; });
    await trigger.click();
    await embedded.locator("canvas").first().waitFor();
    assert.equal(await directTab.getAttribute("aria-pressed"),"true");
    await room.getByText(/fixture weights/).waitFor();
    assert.equal(await run.isDisabled(),true);
    assert.equal(await room.locator("[data-location-current-run]").isDisabled(),true);
    assert.deepEqual(errors,[]);
    console.log("PASS adjacent camera tabs, fitted preview and controls, flexible height after resize/mode/view changes, reachable long list, camera/preset/LoRA generation flows.");
  } finally { await browser.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
