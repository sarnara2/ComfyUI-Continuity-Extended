// The production location sheet, with controlled queue receipts, events and two simulated GPUs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { mountOfflineModules } = require("./offline-modules.cjs");

const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
const photo = path.resolve(__dirname, "../../web/creator/presets/covers/poster-still.webp");

async function test() {
  const browser = await chromium.launch({ executablePath:process.env.BROWSER_EXECUTABLE_PATH, headless:true });
  try {
    const page = await browser.newPage({viewport:{width:1440,height:850}});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(8000);
    await mountOfflineModules(page,{sourceRoot:root,html:'<!doctype html><html class="dark-theme"><body></body></html>'});
    await page.route(url=>url.origin==="https://continuity.test" && /\/(view|thumb)$/.test(url.pathname),
      route=>route.fulfill({contentType:"image/webp",body:fs.readFileSync(photo)}));
    await page.evaluate(async()=>{
      const {api}=await import("/scripts/api.js");
      const {openLocationSheet}=await import("/web/creator/location-sheet.js");
      const {installStyles}=await import("/web/creator/styles.js");
      const {noteSettings}=await import("/web/creator/api.js");
      installStyles();
      const node={id:2,properties:{}};
      const otherNode={id:7,properties:{}};
      window.mountSheet=(other=false)=>{window.modal=openLocationSheet({node:other?otherNode:node});};
      const source=new EventTarget(), listeners=new Map();
      api.addEventListener=(key,fn)=>{
        if (!listeners.has(key)) listeners.set(key,new Set());
        listeners.get(key).add(fn); source.addEventListener(key,fn);
      };
      api.removeEventListener=(key,fn)=>{listeners.get(key)?.delete(fn);source.removeEventListener(key,fn);};
      window.listening=()=>listeners.get("progress_state")?.size ?? 0;
      window.emit=(type,detail)=>source.dispatchEvent(new CustomEvent(type,{detail}));
      window.monitorSettings=overrides=>noteSettings({ui_locale:"en",system_monitor:{enabled:true,...overrides}});
      monitorSettings({});
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=4;
      window.colors=["#e94839","#2751de","#49a557"].map(color=>{
        const ctx=canvas.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,4,4);
        return canvas.toDataURL("image/png").split(",")[1];
      });
      window.frame=(id,index=0)=>emit("mmc_preview",{prompt_id:id,node_id:"sample-a",mime:"image/png",image:colors[index]});
      window.monitorReads=0;
      let jobs=0;
      api.fetchApi=async(url,options={})=>{
        const key=String(url);
        if (key.endsWith("/location_sheet/capabilities")) return Response.json({available:true,video_available:true});
        if (key==="/upload/image") return Response.json({name:options.body.get("image").name,type:"input"});
        if (key.endsWith("/location_sheet/run")) {
          const body=JSON.parse(options.body);
          const id=++jobs;
          const job=window.job={id:"location-"+id,name:String(id).padStart(32,"a"),state:"pending",views:body.views};
          await new Promise(resolve=>{window.receipt=resolve;});
          return Response.json({prompt_id:job.id,name:job.name,views:job.views.map(v=>({id:v.id,node_id:"save-"+v.id})),video_node:null});
        }
        if (key==="/queue") {
          const row=[1,job.id];
          return Response.json({queue_running:job.state==="running"?[row]:[],queue_pending:job.state==="pending"?[row]:[]});
        }
        if (key.startsWith("/history/")) {
          const stopped=job.state==="cancelled";
          if (job.state!=="done" && !stopped) return Response.json({});
          return Response.json({[job.id]:{status:{completed:!stopped,status_str:stopped?"error":"success",
            messages:[["execution_start",{timestamp:job.start}],[stopped?"execution_interrupted":"execution_success",
              {timestamp:job.start+9135}]]},outputs:{}}});
        }
        if (key.endsWith("/location_sheet/results")) return Response.json({files:(job.state==="cancelled"?[]:job.views).map(view=>({
          kind:"image",view:view.id,filename:view.id+"_00001_.png",subfolder:"continuity/location_sheets/"+job.name,type:"output",
        }))});
        if (key.endsWith("/continuity/system-monitor")) {
          monitorReads++;
          const GiB=1024**3;
          return Response.json({cpu_percent:61,ram:{used_bytes:8*GiB,total_bytes:24*GiB},gpus:[0,1].map(index=>({
            index,id:"sim"+index,name:"Display "+index,utilization_percent:77+index,vram_used_bytes:4*GiB,
            vram_total_bytes:10*GiB,temperature_c:65,power_w:123}))});
        }
        return Response.json({});
      };
      mountSheet();
    });
    const room=page.locator(".mmc-location-room");
    const panel=room.locator(".mmc-sheet-render-preview");
    const monitor=room.locator(".mmc-system-monitor");
    const picture=panel.locator(".mmc-sheet-render-media img");
    const pictureSrc=()=>picture.getAttribute("src");
    const phase=state=>room.locator('.mmc-sheet-render-preview[data-phase="'+state+'"]').waitFor({state:"attached"});
    const numberOfPolls=()=>page.evaluate(()=>monitorReads);
    await phase("idle");
    await room.locator("[data-location-upload]").setInputFiles(photo);
    await room.locator("[data-location-preset-picker]").click();
    await room.locator('[data-location-preset="reverse"]').click();
    await room.locator('[data-location-preset="side"]').click();
    await room.locator("[data-location-direct]").click();
    await monitor.scrollIntoViewIfNeeded();
    assert(await monitor.evaluate(el=>{
      const main=el.closest(".mmc-location-main"),viewport=main.getBoundingClientRect(),rect=el.getBoundingClientRect();
      const camera=main.querySelector(".mmc-loc-camera").getBoundingClientRect();
      return rect.top>=camera.bottom && rect.bottom<=viewport.bottom+1 && main.scrollTop>0;
    }),"The live preview should be reachable below the camera controls by scrolling.");
    await monitor.locator('[data-monitor-metric="cpu"]').getByText("61%").waitFor();
    assert.equal(await monitor.locator("[data-monitor-gpu]").count(),2);
    assert.match(await monitor.innerText(),/GPU 1/);
    await page.evaluate(()=>monitorSettings({enabled:false}));
    await monitor.waitFor({state:"hidden"});
    const pollsAtDisable=await numberOfPolls();
    await page.waitForTimeout(650);
    assert.equal(await numberOfPolls(),pollsAtDisable);
    await page.evaluate(()=>monitorSettings({style:"numbers",ram:false,temperature:false,power:false}));
    await monitor.scrollIntoViewIfNeeded();
    await monitor.locator('[data-monitor-metric="gpu"]').first().waitFor();
    assert.equal(await monitor.getAttribute("data-style"),"numbers");
    assert.equal(await monitor.locator('[data-monitor-metric="ram"]').count(),0);

    await room.locator("[data-location-run]").click();
    await page.waitForFunction(()=>typeof window.receipt==="function");
    const jump=room.locator("[data-location-preview-jump]");
    // A footer action must be able to reach the live picture from the top of a long settings page.
    await room.locator(".mmc-location-main").evaluate(main=>{main.scrollTop=0;});
    await jump.click();
    await page.waitForFunction(()=>{
      const main=document.querySelector(".mmc-location-main"), panel=main.querySelector(".mmc-sheet-render-media");
      const view=main.getBoundingClientRect(), image=panel.getBoundingClientRect();
      return main.scrollTop>0 && image.bottom>view.top && image.top<view.bottom;
    });
    const resultsTab=room.getByRole("button",{name:"Results",exact:true});
    assert(await resultsTab.isEnabled());
    const clock=panel.locator(".mmc-sheet-render-clock:not([data-location-wait]):not([data-location-total])");
    const wait=panel.locator("[data-location-wait]"), total=panel.locator("[data-location-total]");
    const sentAt=Date.now()-7250;
    await page.evaluate(start=>{
      job.start=start;
      frame("someone-else",2);
      emit("execution_start",{prompt_id:job.id,timestamp:job.start});
      frame(job.id);
      emit("progress_state",{prompt_id:job.id,nodes:{"sample-a":{state:"running",value:3,max:8}}});
    },sentAt);
    assert.equal(await pictureSrc(),null,"The preview cannot identify early frames until the receipt arrives.");
    await page.evaluate(()=>receipt());
    await phase("running");
    await page.waitForFunction(()=>document.querySelector(".mmc-sheet-render-media img")?.src?.endsWith(colors[0]));
    assert.match(await panel.locator(".mmc-sheet-render-steps").innerText(),/3\s*\/\s*8/);
    assert(await clock.isVisible());
    const owned=await pictureSrc();
    await page.evaluate(()=>{
      frame("someone-else",2);
      emit("mmc_preview",{prompt_id:job.id,jobId:"someone-else",mime:"image/png",image:colors[2]});
      emit("mmc_preview",{prompt_id:job.id,nodeId:"continuity-hunter-preview:other",mime:"image/png",image:colors[2]});
      emit("b_preview_with_metadata",{jobId:"someone-else",nodeId:"foreign-sampler",blob:new Blob([atob(colors[2])])});
      emit("kj_preview_override",{mime:"image/png",image:colors[2]});
      emit("execution_start",{prompt_id:job.id,timestamp:job.start});
      emit("b_preview",new Blob([new Uint8Array([7,7,7])],{type:"image/png"}));
      emit("execution_success",{prompt_id:"someone-else"});
    });
    assert.equal(await pictureSrc(),owned);
    await page.evaluate(()=>{
      emit("executing",{prompt_id:job.id,node:"sample-b"});
      emit("progress_state",{prompt_id:job.id,nodes:{"sample-b":{state:"running",value:1,max:5}}});
      frame(job.id,1);job.state="running";
    });
    await panel.locator(".mmc-sheet-render-steps").getByText(/1\s*\/\s*5/).waitFor();
    assert.notEqual(await pictureSrc(),owned,"A second sampling node on the same prompt must be displayed.");
    assert.equal(await page.evaluate(()=>listening()),1);
    await page.evaluate(()=>modal.close());
    assert.equal(await page.evaluate(()=>listening()),0);
    await page.evaluate(()=>mountSheet(true));
    await phase("idle");
    assert.equal(await pictureSrc(),null);
    await page.evaluate(()=>{modal.close();mountSheet();});
    await phase("running");
    assert(await clock.isVisible());
    assert.equal(await page.evaluate(()=>listening()),1,"Reopening should attach exactly one preview listener.");
    await page.evaluate(()=>{
      emit("executing",{prompt_id:job.id,node:"sample-b"});
      emit("b_preview",new Blob([new Uint8Array([4,5,6])],{type:"image/png"}));
      emit("kj_preview_override",{image:colors[2],mime:"image/png"});
      frame("someone-else",2);
    });
    assert.equal(await pictureSrc(),null,"After reopening, anonymous or other jobs' previews cannot take over.");
    await page.evaluate(async()=>{
      const blob=await (await fetch("data:image/png;base64,"+colors[1])).blob();
      emit("b_preview_with_metadata",{jobId:job.id,nodeId:"sample-b",blob});
      emit("b_preview",blob); // The installed frontend dispatches this legacy twin immediately afterward.
    });
    assert.match(await pictureSrc(),/^blob:/);
    await page.evaluate(()=>{
      job.state="done";
      emit("execution_success",{prompt_id:job.id,timestamp:job.start+9135});
    });
    await room.locator('[data-location-result="image"]').first().waitFor();
    await room.getByRole("button",{name:"View settings",exact:true}).click();
    await phase("completed");
    assert.match(await clock.innerText(),/0:09|9\s*s(?:ec)?\b/i);
    assert(await wait.isVisible());
    assert(await total.isVisible());
    assert.match(await pictureSrc(),/reverse|side/);
    assert.equal(await page.evaluate(()=>listening()),0);
    await room.locator("[data-location-run]").click();
    await page.waitForFunction(()=>job.id==="location-2");
    await page.evaluate(()=>receipt());
    await phase("queued");
    assert(await wait.isVisible());
    await resultsTab.click();
    assert.equal(await room.locator('[data-location-result="image"]').count(),2);
    await room.getByRole("button",{name:"View settings",exact:true}).click();
    assert.equal(await pictureSrc(),null,"A new queued run must not show a previous run's picture.");
    await page.evaluate(()=>{
      job.start=Date.now();job.state="running";
      emit("execution_start",{prompt_id:job.id,timestamp:job.start});frame(job.id,1);
    });
    await phase("running");
    await page.evaluate(()=>{
      job.state="cancelled";
      emit("execution_interrupted",{prompt_id:job.id,timestamp:job.start+100});
    });
    await phase("cancelled");
    assert.equal(await pictureSrc(),null);
    await page.waitForFunction(()=>!document.querySelector("[data-location-run]").disabled);
    await resultsTab.click();
    assert.equal(await room.locator('[data-location-result="image"]').count(),2);
    await page.evaluate(()=>modal.close());
    const pollsAtClose=await numberOfPolls();
    await page.waitForTimeout(650);
    assert.equal(await numberOfPolls(),pollsAtClose);
    assert.deepEqual(errors,[]);
    console.log("PASS scoped location preview, early receipt, multi-node steps, anonymous/foreign frames, terminal history time, owner-isolated reopen and listener cleanup; monitor visibility/settings and two GPUs.");
  } finally {await browser.close();}
}
test().catch(error=>{console.error(error);process.exitCode=1;});
