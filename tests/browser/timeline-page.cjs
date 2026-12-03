// Mounted Korean rail and both dialogs, with the actual styles and card state.
// Every browser URL is fulfilled in memory; no ComfyUI instance is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(process.env.CONTINUITY_SOURCE_ROOT || path.join(__dirname, "../.."));
const web = path.join(root, "web/creator");
const catalog = JSON.parse(execFileSync(process.env.PYTHON || "python", ["-B", "-c",
  "import sys; sys.path.insert(0,'tests'); import layout; print(layout.catalog_json())"],
  { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } }).split(/\r?\n/)[0]);

async function withTimelinePage(run, { nativeScrollbars = false, headerVisibility = "always" } = {}) {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH || undefined,
    ...(nativeScrollbars ? { ignoreDefaultArgs: ["--hide-scrollbars"] } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "seam.test") {
        errors.push(`Unexpected external request: ${url.origin}`);
        return route.abort();
      }
      const send = body => route.fulfill({ contentType: "text/javascript", body });
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body:
        '<!doctype html><html lang="ko"><style>:root{--comfy-menu-bg:#242424;--fg-color:#ddd;--input-text:#ddd;--descrip-text:#a1a1a1}body{margin:0;background:#191919;font:14px sans-serif}</style><main></main></html>' });
      if (url.pathname === "/scripts/api.js") return send(`export const api=Object.assign(new EventTarget(), {
        apiURL: path=>path, fetchApi: async (path,opts={})=>{
          const mock = await window.__continuityApi?.(path, opts);
          if (mock) return mock;
          if (path==='/continuity/settings') return Response.json({settings:{
            ui_locale:'ko',seam_handoff:'masked',...${JSON.stringify(headerVisibility ? { timeline_header_visibility: headerVisibility } : {})}
          }});
          if (opts.method && opts.method !== 'GET') throw Error('Unexpected mock write '+path);
          return Response.json({}); } });`);
      if (url.pathname === "/scripts/app.js") return send("export const app={};");
      if (route.request().resourceType() === "media" || ["/continuity/output/view", "/continuity/thumb", "/view"].includes(url.pathname))
        return route.fulfill({ status: 404, body: "" });
      assert.ok(url.pathname.startsWith("/pack/web/creator/"), url.pathname);
      const file = path.resolve(web, url.pathname.slice("/pack/web/creator/".length));
      assert.ok(file.startsWith(web + path.sep) && file.endsWith(".js"), file);
      let code = fs.readFileSync(file, "utf8");
      if (path.basename(file) === "timeline.js") code = code.replace(/^class Timeline \{/m, "export class Timeline {");
      if (path.basename(file) === "fullscreen.js") code = code.replace(/^class Fullscreen \{/m, "export class Fullscreen {");
      return send(code);
    });
    await page.goto("https://seam.test/");
    await page.evaluate(async ({ families, headerVisibility }) => {
      window.__MMC_FAMILIES = families;
      const base = "/pack/web/creator/";
      const [{Timeline, TimelineBody},S,i18n,styles]=await Promise.all(["timeline","state","i18n","styles"].map(id=>import(base+id+".js")));
      if (headerVisibility) {
        const { noteSettings } = await import(base + "api.js");
        noteSettings({ ui_locale: "ko", timeline_header_visibility: headerVisibility });
      }
      window.fixture={ Timeline, TimelineBody, S, i18n, styles };
      i18n.setUiLocale("ko"); styles.installStyles();
    }, { families: catalog, headerVisibility });
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
async function mountTimeline(page) {
  await page.evaluate(() => {
    const { Timeline,S }=window.fixture;
    const timeline=S.parseTimeline(JSON.stringify({family:"h3",render:"chained",prompt:"Seeded global text",
      soundscape:"Evening street",music:"N/A",
      segments:[{prompt:"First camera",duration_s:5},{prompt:"Second camera",duration_s:6,continue:true},
        {kind:"clip",filename:"mock.mp4",duration_s:4,width:960,height:540}]}));
    const view=new Timeline({timeline, onCommit:()=>{window.fixture.commits++;}},()=>{});
    view.previewMode=false;
    Object.assign(window.fixture,{view,timeline,commits:0});
    view.mount();
  });
}
module.exports = { withTimelinePage, mountTimeline };
