const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname,"../.."));
const { withTimelinePage } = require(path.join(root,"tests/browser/timeline-page.cjs"));

withTimelinePage(async page => {
  const base = "/continuity/personal-prompt-library";
  const movie = fs.readFileSync(path.join(root,"docs/vid/motion-fix-burst.mp4"));
  await page.route("**/personal-prompt-library/media/**", route => route.fulfill({ contentType:"video/mp4", body:movie }));
  await page.evaluate(async base => {
    const {openPersonalPromptLibrary} = await import("/pack/web/creator/personal-prompt-library.js");
    const {Picker} = await import("/pack/web/creator/picker.js");
    Picker.prototype.mount = function () {
      window.pickOptions = this.options;
      this.resolve([{path:"demo.mp4"}]);
    };
    const {api} = await import("/scripts/api.js"); api.user = "fixture-user";
    const prompt = (id,title,starred_at=null) => ({id,title,prompt:"Text "+title,note:"Note "+title,thumbnail:null,starred_at});
    const pack = (id,title,prompts,starred_at=null) => ({id,title,prompts,starred_at});
    window.lib = {revision:1,packs:[pack("a","A",[prompt("a1","Alpha",300),prompt("a2","Beta")],80),
      pack("b","B",[prompt("b1","Gamma",100)],20)]};
    window.__continuityApi = async (url,opts={}) => {
      if (url===base+"/media" && opts.method==="POST") {
        const body=JSON.parse(opts.body); if (body.path!=="demo.mp4") throw Error("wrong path");
        return Response.json({thumbnail:{kind:"video",name:"demo.mp4",src:base+"/media/fixture/item.mp4"}});
      }
      if (url!==base) throw Error("unexpected "+url);
      if (opts.method==="PUT") {
        const sent=JSON.parse(opts.body);
        if (window.conflict) { window.conflict=false; window.lib.revision++; return Response.json({error:"stale"}, {status:409}); }
        if (sent.revision!==window.lib.revision) return Response.json({error:"stale"}, {status:409});
        window.lib={revision:sent.revision+1,packs:sent.packs};
        if (window.loseReply) { window.loseReply=false; throw TypeError("simulated lost reply"); }
      }
      return Response.json(window.lib);
    };
    const field=document.createElement("textarea"); field.id="destination"; document.querySelector("main").append(field);
    window.openLibrary = () => openPersonalPromptLibrary({ onInsert: ({mode,entry}) => {
      if (window.mode==="throw") throw Error("fixture insertion detail");
      if (window.mode==="refuse") return false;
      field.focus(); window.inserted={mode,entry}; return true;
    }});
    window.openLibrary();
  },base);
  const library=page.getByRole("dialog",{name:"개인 프롬프트 라이브러리"});
  const cards=library.getByLabel("프롬프트 카드",{exact:true});
  const prompts=library.getByLabel("프롬프트",{exact:true});
  const select=(list,title) => list.getByRole("button",{name:title,exact:true});
  await select(cards,"A").waitFor();
  await select(prompts,"Alpha").click();
  // Inspect the replacement row in its first frame. Waiting for a button after a
  // save can outlast the erroneous 150 ms fade and hide this regression.
  const alpha = prompts.locator("[data-item='a/a1']");
  await alpha.evaluate(row => Promise.all(row.getAnimations().map(animation => animation.finished)));
  const opacityOnFavorite = await alpha.evaluate(row => new Promise(resolve => {
    const list = row.parentElement;
    const observer = new MutationObserver(() => {
      const next = list.querySelector("[data-item='a/a1']");
      if (!next || next === row) return;
      observer.disconnect();
      resolve(next.getAnimations().some(a => a.effect.getKeyframes().some(frame => "opacity" in frame)));
    });
    observer.observe(list, { childList:true });
    row.querySelector(".mmc-library-icon[aria-pressed]").click();
  }));
  assert.equal(opacityOnFavorite,false,"a favorite change must not flash the open prompt");
  await alpha.getByRole("button",{name:"즐겨찾기",exact:true}).click();
  await select(prompts,"Alpha").click();
  await library.getByRole("button",{name:"즐겨찾는 카드",exact:true}).click();
  assert.deepEqual(await cards.locator(".mmc-library-select").allTextContents(),["B","A"]);
  await library.getByRole("button",{name:"즐겨찾는 카드",exact:true}).click();
  await library.getByRole("button",{name:"즐겨찾는 프롬프트",exact:true}).click();
  assert.deepEqual(await prompts.locator(".mmc-library-select").allTextContents(),["GammaB","AlphaA"]);
  await select(cards,"A").click();
  await cards.locator("[data-item='b']").getByRole("button",{name:"위로 이동"}).click();
  await page.waitForFunction(()=>lib.packs[0].id==="b");
  await cards.locator("[data-item='b']").dragTo(cards.locator("[data-item='a']"));
  await page.waitForFunction(()=>lib.packs[0].id==="a");
  await prompts.locator("[data-item='a/a2']").getByRole("button",{name:"위로 이동"}).click();
  await page.waitForFunction(()=>lib.packs.find(p=>p.id==="a").prompts[0].id==="a2");
  await library.getByRole("button",{name:"카드 추가"}).click();
  const addCard=page.getByRole("dialog",{name:"카드 추가"});
  await addCard.getByLabel("제목").fill("New pack");
  await page.evaluate(()=>window.loseReply=true);
  await addCard.getByRole("button",{name:"저장",exact:true}).click();
  await addCard.getByText("프롬프트 라이브러리를 저장하지 못했습니다.",{exact:false}).first().waitFor();
  await addCard.getByRole("button",{name:"저장",exact:true}).click();
  await addCard.getByRole("button",{name:"라이브러리 다시 불러오기"}).click();
  await addCard.getByRole("button",{name:"저장",exact:true}).click(); await addCard.waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>lib.packs.filter(row=>row.title==="New pack").length),1,"response loss does not duplicate a card");
  await library.getByRole("button",{name:"프롬프트 추가"}).click();
  const form=page.getByRole("dialog",{name:"프롬프트 추가"});
  await form.getByLabel("제목").fill("Sunset");
  await form.getByLabel("프롬프트",{exact:true}).fill("Late sun.");
  await form.getByLabel("비고").fill("Muted light.");
  await form.getByRole("button",{name:"이미지·영상 썸네일 선택"}).click();
  await form.locator("video[controls]").waitFor();
  assert.equal(await page.evaluate(()=>pickOptions.browse),true);
  for (const [width,height,scale] of [[320,480,1.6],[640,320,1],[1280,900,1]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(scale=>document.documentElement.style.setProperty("--mmc-type",scale),scale);
    const fit=await form.evaluate(node=>({dialog:node.getBoundingClientRect().toJSON(),
      save:node.querySelector("button[type='submit']").getBoundingClientRect().toJSON(),
      extraX:node.scrollWidth-node.clientWidth,extraY:node.scrollHeight-node.clientHeight}));
    assert.ok(fit.extraX<=1 && fit.extraY<=1 && fit.save.bottom<=fit.dialog.bottom+1 && fit.dialog.bottom<=height+1,JSON.stringify(fit));
  }
  await page.evaluate(()=>{window.conflict=true;});
  await form.getByRole("button",{name:"저장",exact:true}).click();
  await form.getByRole("button",{name:"라이브러리 다시 불러오기"}).click();
  assert.equal(await form.getByLabel("비고").inputValue(),"Muted light.");
  await form.getByRole("button",{name:"저장",exact:true}).click();
  await form.waitFor({state:"detached"});
  const clip=prompts.locator("video[controls]");
  await clip.waitFor();
  await page.waitForFunction(()=>document.querySelector(".mmc-library video[controls]")?.readyState>=1);
  await select(prompts,"Sunset").click();
  assert.equal(await clip.count(),0);
  await select(prompts,"Sunset").click(); await clip.waitFor();
  await page.evaluate(()=>window.mode="refuse");
  await library.getByRole("button",{name:"텍스트로 삽입"}).click(); assert.ok(await library.isVisible());
  await page.evaluate(()=>window.mode="throw");
  await library.getByRole("button",{name:"칩으로 삽입"}).click(); await library.getByText("fixture insertion detail").first().waitFor();
  await page.evaluate(()=>window.mode="success");
  await library.getByRole("button",{name:"칩으로 삽입"}).click(); await library.waitFor({state:"detached"});
  assert.deepEqual(await page.evaluate(()=>[inserted.mode,inserted.entry.prompt,document.activeElement.id]),["chip","Late sun.","destination"]);
  await page.evaluate(()=>openLibrary());
  await select(cards,"New pack").click(); await select(prompts,"Sunset").waitFor();
  await prompts.getByRole("button",{name:"프롬프트 편집"}).click();
  const edit=page.getByRole("dialog",{name:"프롬프트 편집"});
  await edit.getByLabel("제목").fill("New name");
  await edit.getByRole("button",{name:"저장",exact:true}).click(); await edit.waitFor({state:"detached"});
  await select(prompts,"New name").waitFor();
  for (const [width,height] of [[2560,1440],[1920,1080],[1280,900],[390,680],[640,320]]) {
    await page.setViewportSize({width,height});
    const metrics=await library.evaluate(node=>({r:node.getBoundingClientRect().toJSON(),tw:node.scrollWidth,w:node.clientWidth,
      list:node.querySelectorAll(".mmc-library-list")[1].clientHeight}));
    assert.ok(metrics.r.left>=0 && metrics.r.right<=width+1 && metrics.r.bottom<=height+1 && metrics.tw<=metrics.w+1 && metrics.list>40,JSON.stringify(metrics));
    assert.ok(metrics.r.width>=Math.min(1770,width-24) && metrics.r.height>=Math.min(1230,height-24),
      "The main library should use its expanded size within the viewport");
  }
  await page.setViewportSize({width:1280,height:900});
  await prompts.getByRole("button",{name:"프롬프트 편집"}).click();
  await edit.getByRole("button",{name:"삭제",exact:true}).click();
  await page.getByRole("dialog",{name:"이 프롬프트를 삭제할까요?"}).getByRole("button",{name:"삭제",exact:true}).click();
  await edit.waitFor({state:"detached"});
  assert.equal(await select(prompts,"New name").count(),0);
  console.log("Personal library: CRUD, both favorite lists, reorder, video thumbnail, conflict retry, responsive layout and focused insertion passed");
}).catch(e=>{console.error(e); process.exitCode=1;});

