const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

async function pointIn(locator, u = .5, v = .5) {
  const box = await locator.boundingBox();
  assert.ok(box?.width && box.height, "A gesture target must be visible");
  return {x:box.x + box.width*u, y:box.y + box.height*v};
}

async function dragFrom(page, point, dx, dy) {
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + dx, point.y + dy, {steps:4});
  await page.mouse.up();
}

function readAxes(editor) {
  return editor.locator("[data-camera-axis]").evaluateAll(inputs => Object.fromEntries(
    inputs.filter(input => !input.closest("label").hidden).map(input => [input.dataset.cameraAxis, Number(input.value)])));
}

async function handleCentre(rig, colour) {
  return rig.evaluate((canvas, rgb) => {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let sx=0, sy=0, count=0;
    for (let i=0; i<pixels.length; i+=4) {
      if (pixels[i]!==rgb[0] || pixels[i+1]!==rgb[1] || pixels[i+2]!==rgb[2]) continue;
      sx+=(i/4)%canvas.width; sy+=Math.floor(i/4/canvas.width); count++;
    }
    if (!count) throw Error("Camera rig handle is not visible");
    const box=canvas.getBoundingClientRect();
    return {x:box.x+sx/count*box.width/canvas.width, y:box.y+sy/count*box.height/canvas.height};
  },colour);
}

async function pointOnRigPhoto(rig) {
  return rig.evaluate(canvas=>{
    // The mock photo is red on the left half. Use its centre, away from the camera grips.
    const pixels=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
    let x=0, y=0, count=0;
    for (let i=0; i<pixels.length; i+=4) {
      if (pixels[i+3]<100 || pixels[i+3]>205 || pixels[i]<190 || pixels[i+1]>65 || pixels[i+2]>90) continue;
      x+=(i/4)%canvas.width; y+=Math.floor(i/4/canvas.width); count++;
    }
    if (!count) throw Error("Mock photograph missing from camera rig");
    const box=canvas.getBoundingClientRect();
    return {x:box.x+x/count*box.width/canvas.width,y:box.y+y/count*box.height/canvas.height};
  });
}

async function checkGestureLifecycle(page) {
  await page.evaluate(()=>launch({azimuth:44}));
  const editor=page.getByRole("dialog"), rig=editor.locator("[data-camera-rig]");
  await page.waitForFunction(()=>!document.querySelector(".mmc-loc-camera-foot .primary")?.disabled);
  await page.evaluate(()=>Promise.allSettled(document.getAnimations().map(animation=>animation.finished)));
  const marker=await handleCentre(rig,[247,177,72]);
  await page.mouse.move(marker.x,marker.y);
  await page.mouse.down(); await page.mouse.move(marker.x+80,marker.y,{steps:12}); await page.mouse.up();
  assert((await readAxes(editor)).azimuth>85,"Rig orbit must continue across the camera tangent");
  await editor.getByRole("button",{name:"Reset view"}).click();
  const stage=editor.locator(".mmc-loc-camera-stage.output");
  const distanceHandle=stage.locator('[data-camera-gesture="dolly"]');
  await distanceHandle.click();
  await distanceHandle.press("ArrowDown");
  const viaKeyboard=(await readAxes(editor)).distance;
  assert.notEqual(viaKeyboard,1,"A focused distance handle must also support the keyboard");
  await dragFrom(page,await pointOnRigPhoto(rig),0,17);
  assert.notEqual((await readAxes(editor)).distance,viaKeyboard,"The selected tool must carry over to the other preview");
  await stage.locator('[data-camera-gesture="primary"]').click();
  const left=await pointIn(stage,0,.4);
  await page.mouse.move(left.x+5,left.y); await page.mouse.down();
  await page.mouse.move(left.x-8,left.y);
  const first=(await readAxes(editor)).azimuth;
  await page.mouse.move(left.x-35,left.y);
  const second=(await readAxes(editor)).azimuth;
  assert.notEqual(first,second,"Dragging outside the stage must continue the active gesture");
  await page.mouse.up(); await page.mouse.move(left.x+50,left.y);
  assert.equal((await readAxes(editor)).azimuth,second,"After release the pose must stay fixed");

  const cdp=await page.context().newCDPSession(page);
  const finger=await pointIn(stage,.45,.42);
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true});
  try {
    const touch=(type,dx=0)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:
      ["touchStart","touchMove"].includes(type)?[{x:finger.x+dx,y:finger.y,id:1}]:[]});
    await touch("touchStart"); await touch("touchMove",25);
    const touchPose=(await readAxes(editor)).azimuth;
    assert.notEqual(touchPose,second,"Touch input must drive the camera");
    await touch("touchCancel");
    const cancelled=(await readAxes(editor)).azimuth;
    await touch("touchStart"); await touch("touchMove",-17); await touch("touchEnd");
    assert.notEqual((await readAxes(editor)).azimuth,cancelled,"A cancelled touch must release the gesture for a new pointer");
  } finally {
    await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:false}); await cdp.detach();
  }
  await editor.getByRole("button",{name:"Cancel",exact:true}).click();
  assert.equal(await page.evaluate(()=>cameraResult),null,"Cancelling after real drags must not commit a view");
}

async function checkPreviewGestures(page) {
  for (const layout of ["inline", "expanded", "edit"]) {
    for (const mode of ["orbit", "free"]) {
      for (const depth of [false,true]) {
        const scenario = [layout, mode, depth ? "depth" : "flat"].join("/");
        await page.evaluate(({layout})=>{
          const host = document.createElement("div");
          host.style.cssText = "width:900px;height:580px;display:flex;flex-direction:column";
          document.body.append(host);
          window.gestureHost = host;
          window.gestureSave = null;
          launch(layout === "edit" ? {} : undefined, layout === "edit" ? {} :
            {host,onSave:result=>{window.gestureSave=result;}});
        },{layout});
        const editor = page.locator(".mmc-loc-camera");
        const ready = () => page.waitForFunction(()=>document.querySelector(".mmc-loc-camera-foot .primary")?.disabled === false);
        await ready();
        if (layout === "expanded") await editor.getByRole("button",{name:"Expand camera"}).click();
        if (mode === "free") await editor.getByRole("button",{name:"Move camera"}).click();
        if (depth) {
          await editor.getByRole("button",{name:"Depth preview"}).click();
          await editor.getByRole("button",{name:"Depth preview",pressed:true}).waitFor();
        }
        await page.evaluate(async()=>{
          await Promise.allSettled(document.getAnimations().map(animation=>animation.finished));
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        });
        const output = editor.locator(".mmc-loc-camera-stage.output");
        const handle = name => output.locator('[data-camera-gesture="'+name+'"]');
        const xy = mode === "orbit" ? ["azimuth","elevation"] : ["offset_x","offset_y"];
        const z = mode === "orbit" ? "distance" : "offset_z";
        const rig=editor.locator("[data-camera-rig]");
        const beforePhoto=await readAxes(editor);
        await dragFrom(page,await pointOnRigPhoto(rig),-12,8);
        const prior=await readAxes(editor);
        for (const key of xy) assert.notEqual(prior[key],beforePhoto[key],scenario+" rig photo "+key);
        await dragFrom(page,await handleCentre(rig,[247,177,72]),12,-8);
        const fromRig=await readAxes(editor);
        for (const key of xy) assert.notEqual(fromRig[key],prior[key],scenario+" rig camera "+key);
        if (mode==="free") {
          await dragFrom(page,await handleCentre(rig,[250,224,164]),9,-7);
          const aim=await readAxes(editor);
          for (const key of ["azimuth","elevation"]) assert.notEqual(aim[key],fromRig[key],scenario+" rig aim "+key);
        }
        const initial = await readAxes(editor);
        await dragFrom(page, await pointIn(output, .39, .43), 17, -11);
        const moved = await readAxes(editor);
        for (const key of xy) assert.notEqual(moved[key],initial[key],scenario + " background drag " + key);
        for (const key of Object.keys(initial).filter(key=>!xy.includes(key))) {
          assert.equal(moved[key],initial[key],scenario + " unintended background axis " + key);
        }
        await dragFrom(page, await pointIn(handle("primary")), -13, 8);
        const fromHandle = await readAxes(editor);
        for (const key of xy) assert.notEqual(fromHandle[key],moved[key],scenario + " primary handle " + key);
        if (mode === "free") {
          await dragFrom(page, await pointIn(handle("turn")), 9, 7);
          const turned = await readAxes(editor);
          for (const key of ["azimuth","elevation"]) assert.notEqual(turned[key],fromHandle[key],scenario + " turning " + key);
          for (const key of xy) assert.equal(turned[key],fromHandle[key],scenario + " turn changed translation " + key);
        }
        await dragFrom(page, await pointIn(handle("dolly")), 0, -18);
        const dollied = await readAxes(editor);
        assert.notEqual(dollied[z],initial[z],scenario + " dolly handle");
        const wheelPoint = await pointIn(output, .65, .32);
        await page.mouse.move(wheelPoint.x,wheelPoint.y);
        await page.mouse.wheel(0,120);
        await page.waitForFunction(({key,last}) => Number(document.querySelector('[data-camera-axis="'+key+'"]').value) !== last,
          {key:z,last:dollied[z]});
        const after = await readAxes(editor);
        await editor.locator(".mmc-loc-camera-foot .primary").click();
        if (layout!=="edit") await page.waitForFunction(()=>gestureSave!==null);
        const saved = await page.evaluate(async ({layout})=>{
          const result = layout === "edit" ? await cameraResult : gestureSave;
          const bitmap = await createImageBitmap(result.guide);
          const canvas = document.createElement("canvas");
          canvas.width=bitmap.width; canvas.height=bitmap.height;
          const ctx=canvas.getContext("2d");
          ctx.drawImage(bitmap,0,0); bitmap.close();
          const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
          const colours = new Set();
          for(let i=0;i<rgba.length;i+=4) {
            if (!rgba[i+3]) continue;
            colours.add((rgba[i]<<16)|(rgba[i+1]<<8)|rgba[i+2]);
          }
          return {pose:result.camera, depth:result.useDepth, colours:[...colours].sort((a,b)=>a-b)};
        },{layout});
        assert.equal(saved.depth,depth,scenario);
        assert.deepEqual(saved.colours,[0x3879c9,0xcb344a],scenario + " guide contains editor decoration");
        for (const [key,value] of Object.entries(after)) {
          const rounding = key==="azimuth" || key==="elevation" ? .501 : key==="distance" ? .026 : .011;
          assert(Math.abs(saved.pose[key]-value)<=rounding,scenario+" saved "+key);
        }
        await page.evaluate(()=>{aborter.abort();gestureHost.remove();});
      }
    }
  }
}

async function checkExclusivePreviewModes(page) {
  await page.evaluate(()=>{
    const host=document.body.appendChild(document.createElement("div"));
    host.style.width="900px";
    window.exclusiveHost=host;
    window.depthJobs=[];
    window.exclusiveResult=null;
    launch(undefined,{host,initialDepth:true,onSave:result=>{window.exclusiveResult=result;},
      loadDepth:signal=>new Promise(resolve=>depthJobs.push({signal,resolve}))});
  });
  const editor=page.locator(".mmc-loc-camera");
  const target=editor.locator(".mmc-loc-camera-subhead").getByRole("button",{name:"Set target",exact:true});
  const depth=editor.locator(".mmc-loc-camera-subhead button[aria-busy]");
  const marker=editor.locator("[data-camera-target]");
  const flags=async()=>[await target.getAttribute("aria-pressed"),await depth.getAttribute("aria-pressed")];
  const settle=idx=>page.evaluate(async index=>{
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=4;
    depthJobs[index].resolve(await new Promise(resolve=>canvas.toBlob(resolve)));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },idx);
  await page.waitForFunction(()=>depthJobs.length===1);
  await target.click();
  assert(await page.evaluate(()=>depthJobs[0].signal.aborted));
  assert.deepEqual(await flags(),["true","false"]);
  assert(await marker.isVisible());
  const original=await editor.locator("[data-camera-direction]").inputValue();
  await marker.press("ArrowLeft");
  await depth.click();
  assert.equal(await editor.locator("[data-camera-direction]").inputValue(),original,
    "Switching away from an unconfirmed keyboard target restores the last committed point");
  assert.deepEqual(await flags(),["false","true"]);
  assert.equal(await marker.isVisible(),false);
  await settle(0);
  assert.equal(await depth.getAttribute("aria-busy"),"true","Late cancelled depth must not complete a newer request");
  await target.click();
  await settle(1);
  assert.deepEqual(await flags(),["true","false"],"A stale depth response must never reactivate depth");
  await depth.click();
  await depth.click();
  assert.deepEqual(await flags(),["false","false"],"A second press during load returns to flat");
  await settle(2);
  await depth.click();await settle(3);
  await page.waitForFunction(()=>document.querySelector(".mmc-loc-camera-subhead [aria-busy]")?.getAttribute("aria-busy")==="false");
  assert.deepEqual(await flags(),["false","true"]);
  await editor.getByRole("button",{name:"Expand camera"}).click();
  await target.click();
  await marker.press("ArrowRight");
  await marker.press("Enter");
  assert.deepEqual(await flags(),["false","false"]);
  await editor.getByRole("button",{name:"Cancel",exact:true}).click();
  assert.deepEqual(await flags(),["false","true"],"Cancel restores the exclusively selected mode");
  await target.click();
  await marker.press("ArrowLeft");
  await marker.press("Enter");
  await depth.click();
  assert.deepEqual(await flags(),["false","true"]);
  assert.equal(await page.evaluate(()=>depthJobs.length),4,"Switching back reuses the cached depth");
  await editor.getByRole("button",{name:"Add view"}).click();
  await page.waitForFunction(()=>exclusiveResult!==null);
  assert.deepEqual(await page.evaluate(()=>[exclusiveResult.camera.target_x,exclusiveResult.useDepth]),[.48,true]);
  await page.evaluate(()=>{aborter.abort();exclusiveHost.remove();});
}

async function run() {
  const browser = await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE_PATH});
  const page = await browser.newPage({viewport:{width:1200,height:800}});
  const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try {
    await mountOfflineModules(page,{sourceRoot:root,html:'<!doctype html><html class="dark-theme" style="--comfy-menu-bg:#171718;--fg-color:#fff;--input-text:#ddd;--descrip-text:#aaa;--bg-color:#202020"><body style="background:#202022"></body></html>'});
    await page.route("**/qa-photo",route=>route.fulfill({contentType:"image/webp",
      body:fs.readFileSync(path.join(root,"web/creator/presets/covers/poster-still.webp"))}));
    await page.evaluate(async()=>{
      const {installStyles}=await import("/web/creator/styles.js"); installStyles();
      const {openLocationCamera}=await import("/web/creator/location-camera.js");
      const fixture=document.createElement("canvas");fixture.width=140;fixture.height=96;
      const ctx=fixture.getContext("2d");
      ctx.fillStyle="#cb344a";ctx.fillRect(0,0,70,96);ctx.fillStyle="#3879c9";ctx.fillRect(70,0,70,96);
      const sourceUrl=fixture.toDataURL();
      const depth=document.createElement("canvas");depth.width=140;depth.height=96;
      const dc=depth.getContext("2d"),gradient=dc.createLinearGradient(0,0,140,0);
      gradient.addColorStop(0,"#353535");gradient.addColorStop(1,"#dddddd");dc.fillStyle=gradient;dc.fillRect(0,0,140,96);
      window.launch=(initial,opts={})=>{
        window.aborter=new AbortController();
        window.cameraResult=openLocationCamera({sourceUrl,initial,signal:aborter.signal,loadDepth:()=>{
          window.depthCalls=(window.depthCalls||0)+1;return new Promise(resolve=>depth.toBlob(resolve));
        },...opts});
      };launch();
    });
    const room=page.getByRole("dialog"), save=room.locator(".mmc-loc-camera-foot .primary");
    const rig=room.locator("[data-camera-rig]"), axis=key=>room.locator('[data-camera-axis="'+key+'"]');
    await room.getByRole("button",{name:"Add view",exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector(".mmc-loc-camera-foot .primary")?.disabled===false);
    await page.evaluate(()=>Promise.allSettled(document.getAnimations().map(animation=>animation.finished)));
    const full=await room.boundingBox();
    assert(full.width>1170 && full.height>770,JSON.stringify(full));
    const bounds=await rig.boundingBox();
    await dragFrom(page,await handleCentre(rig,[247,177,72]),30,-12);
    const az=Number(await axis("azimuth").inputValue());assert(az>10);
    assert(Number(await axis("elevation").inputValue())>0);
    await page.mouse.move(bounds.x+8,bounds.y+8);await page.mouse.down();await page.mouse.move(bounds.x+60,bounds.y+25);await page.mouse.up();
    assert.equal(Number(await axis("azimuth").inputValue()),az);
    await page.mouse.wheel(0,120);
    await page.waitForFunction(()=> Number(document.querySelector('[data-camera-axis=distance]').value)>1);
    await room.getByRole("button",{name:"Reset view"}).click();
    await room.getByRole("button",{name:"Depth preview"}).click();
    await room.getByRole("button",{name:"Depth preview",pressed:true}).waitFor();
    await room.getByRole("button",{name:"Depth preview"}).click();
    await room.getByRole("button",{name:"Depth preview"}).click();
    assert.equal(await page.evaluate(()=>depthCalls),1);
    await room.getByRole("button",{name:"Set target",exact:true}).first().click();
    await room.locator("[data-camera-target]").press("ArrowLeft");await room.locator("[data-camera-target]").press("Enter");
    await save.click();
    const returned=await page.evaluate(async()=>{
      const {camera,guide}=await cameraResult;
      const bitmap=await createImageBitmap(guide), canvas=document.createElement("canvas");
      canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext("2d");
      ctx.drawImage(bitmap,0,0);bitmap.close();
      const rgb=(x)=>Array.from(ctx.getImageData(Math.round(canvas.width*x),Math.round(canvas.height*.5),1,1).data);
      return {camera,type:guide.type,left:rgb(.25),right:rgb(.75)};
    });
    assert.equal(returned.camera.target_x,.48);assert.equal(returned.type,"image/png");
    assert.deepEqual(returned.left,[203,52,74,255]);assert.deepEqual(returned.right,[56,121,201,255]);
    await page.evaluate(()=>launch({azimuth:180}));await save.click();
    assert.equal(await page.evaluate(async()=>(await cameraResult).guide),null);
    await page.evaluate(()=>launch());await room.getByRole("button",{name:"Move camera"}).click();
    await axis("offset_x").press("ArrowRight");
    await axis("azimuth").press("ArrowRight");
    assert.equal(await axis("offset_x").inputValue(),"0.02");
    assert.equal(await axis("azimuth").inputValue(),"1");
    await rig.hover();await page.mouse.wheel(0,-120);
    await page.waitForFunction(()=>Number(document.querySelector('[data-camera-axis=offset_z]').value)>0);
    await save.click();
    const free=await page.evaluate(async()=>(await cameraResult).camera);
    assert.equal(free.mode,"free"); assert.equal(free.offset_x,.02); assert.equal(free.distance,1); assert.equal(free.azimuth,1);
    await page.evaluate(()=>launch(undefined,{initialDepth:true,loadDepth:async()=>null}));
    await room.getByRole("button",{name:"Use flat preview"}).waitFor();
    assert.equal(await save.isDisabled(),true);
    await room.getByRole("button",{name:"Use flat preview"}).click();
    await room.getByLabel("Camera starting angle").selectOption("1"); assert.equal(await axis("azimuth").inputValue(),"-45");
    await save.click();assert.equal(await page.evaluate(async()=>(await cameraResult).useDepth),false);
    await page.evaluate(()=>launch(undefined,{loadDepth:async()=>{throw Object.assign(Error(),{status:409});}}));
    await room.getByRole("button",{name:"Depth preview"}).click();
    await room.getByText("The renderer is busy. Retry the depth preview when it is idle.").waitFor();
    await room.getByRole("button",{name:"Cancel"}).click();
    await page.evaluate(()=>launch({azimuth:32}));await room.getByRole("button",{name:"Cancel"}).click();
    assert.equal(await page.evaluate(()=>cameraResult),null);
    await page.evaluate(()=>{
      const host=document.body.appendChild(document.createElement("div"));
      host.style.width="860px"; window.views=[];
      launch(undefined,{host,onSave:result=>views.push(result.camera.azimuth)});
    });
    const inline=page.getByRole("region",{name:"Camera placement"});
    const inlineAz=inline.locator('[data-camera-axis="azimuth"]');
    await inlineAz.press("ArrowRight");
    await inline.getByRole("button",{name:"Add view"}).click();
    await inline.getByRole("button",{name:"Expand camera"}).click();
    assert.equal(await axis("azimuth").inputValue(),"1");
    await axis("azimuth").press("ArrowRight");
    await room.getByRole("button",{name:"Cancel"}).click();
    assert.equal(await inlineAz.inputValue(),"1");
    await inline.getByRole("button",{name:"Expand camera"}).click();
    await axis("azimuth").press("ArrowRight");
    await room.getByRole("button",{name:"Return to sheet"}).click();
    assert.equal(await inlineAz.inputValue(),"2");
    await inline.getByRole("button",{name:"Expand camera"}).click();
    await axis("azimuth").press("ArrowRight");await save.click();
    assert.equal(await inlineAz.inputValue(),"3");
    assert.deepEqual(await page.evaluate(()=>views),[1,3]);
    await inline.getByRole("button",{name:"Expand camera"}).click();
    await page.evaluate(()=>aborter.abort());
    await room.waitFor({state:"detached"});
    assert.equal(await page.evaluate(()=>document.querySelector(".mmc-loc-camera")),null);
    await checkExclusivePreviewModes(page);
    await checkPreviewGestures(page);
    await checkGestureLifecycle(page);
    if(process.env.LOCATION_CAMERA_SCREENSHOT) {
      await page.evaluate(async()=>{
        const {setUiLocale}=await import("/web/creator/i18n.js");setUiLocale("ko");
        launch({azimuth:27,elevation:12},{sourceUrl:"/qa-photo"});
      });
      await room.getByRole("button",{name:"변경 저장"}).waitFor();
      await page.waitForFunction(()=>document.querySelector(".mmc-loc-camera-foot .primary")?.disabled===false);
      await page.evaluate(()=>Promise.allSettled(document.getAnimations().map(animation=>animation.finished)));
      assert(await room.evaluate(el=>el.getBoundingClientRect().bottom-el.querySelector("footer").getBoundingClientRect().bottom<3));
      await page.screenshot({path:process.env.LOCATION_CAMERA_SCREENSHOT});
      await page.evaluate(()=>aborter.abort());
    }
    await page.setViewportSize({width:320,height:620});await page.evaluate(()=>launch());
    assert.equal(await room.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await page.evaluate(()=>aborter.abort());assert.equal(await page.evaluate(()=>cameraResult),null);
    assert.deepEqual(errors,[]);console.log("PASS exclusive depth/target, late requests, keyboard confirmation, cached depth, expanded cancel, 12 preview gesture combinations, clean guides, rig, presets, observer, dolly, depth restore/fallback, reverse and mobile.");
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
