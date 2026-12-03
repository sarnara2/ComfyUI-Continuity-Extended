const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

/** Import production ES modules in an isolated page. Every HTTP request is
 * intercepted locally; no server or user ComfyUI account is opened. */
async function mountOfflineModules(page, { sourceRoot, html }) {
  const web = path.join(sourceRoot, "web", "creator");
  const catalog = spawnSync(process.env.PYTHON_EXECUTABLE_PATH || "python", ["-B", "-c",
    "import sys;sys.path.insert(0,'tests');import layout;print(layout.catalog_json())"],
  { cwd: sourceRoot, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
  assert.equal(catalog.status, 0, catalog.stderr);
  const families = JSON.parse(catalog.stdout.split(/\r?\n/).find(line => line.startsWith("{")));
  await page.addInitScript(families => {
    window.__MMC_FAMILIES = families;
    window.app = { extensionManager: { setting: { get: key => key === "Comfy.Locale" ? "en" : undefined } } };
  }, families);
  const stubs = {
    "/scripts/api.js": `export const api = {apiURL: url => url, addEventListener(){}, removeEventListener(){},
      getUserData: async () => ({status:404}), storeUserData:async()=>({status:200}), deleteUserData:async()=>({status:204}),
      fetchApi:async()=>({ok:true,status:200,json:async()=>({})})};`,
    "/scripts/app.js": "export const app = window.app;",
    "/scripts/widgets.js": "export const ComfyWidgets = {};",
  };
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://continuity.test") return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    if (stubs[url.pathname]) return route.fulfill({ contentType: "text/javascript", body: stubs[url.pathname] });
    if (url.pathname.startsWith("/web/creator/") && /\.(js|json)$/.test(url.pathname)) {
      const file = path.resolve(web, "." + url.pathname.slice("/web/creator".length));
      assert.ok(file.startsWith(web + path.sep));
      const contentType=url.pathname.endsWith(".json")?"application/json":"text/javascript";
      return route.fulfill({ contentType, body: fs.readFileSync(file, "utf8") });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto("https://continuity.test/");
}

// For about:blank fixtures which cannot import URL modules, keep the DOM
// helpers and their private animation/ownership dependencies together.
function domFixtureSource(root, names) {
  const read = file => fs.readFileSync(path.join(root, file), "utf8")
    .replace(/^import [^;]+;\r?\n/gm, "").replace(/^export /gm, "");
  return `const { ${names} } = (() => {
    ${read("project-scope.js")}
    ${read("dom.js")}
    return { ${names} };
  })();`;
}

async function bundledVideoUrl(page, root) {
  const bytes = fs.readFileSync(path.join(root, "docs/vid/motion-fix-burst.mp4"));
  return page.evaluate(encoded => {
    const data = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
    return URL.createObjectURL(new Blob([data], { type: "video/mp4" }));
  }, bytes.toString("base64"));
}

module.exports = { mountOfflineModules, domFixtureSource, bundledVideoUrl };
