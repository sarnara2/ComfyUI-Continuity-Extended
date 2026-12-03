const assert = require("node:assert/strict");
const { withTimelinePage } = require("./timeline-page.cjs");

withTimelinePage(async page => {
  await page.evaluate(async () => {
    const { openBfsSwapPreset } = await import("/pack/web/creator/bfs-swap-preset.js");
    const anchor = document.createElement("button");
    anchor.textContent = "교체 프리셋 열기";
    document.body.append(anchor);
    const fixture = window.swapUi = { active: true, closed: 0, applies: 0, rows: undefined };
    fixture.open = () => openBfsSwapPreset({
      anchor, rows: fixture.rows, targets: ["@subject", "@ref-1", "@subject_2", "@ref-2"].map(tag => ({
        tag, kind:tag.startsWith("@subject")?"cast":"image", label:tag.slice(1), filename:tag.slice(1)+".png",
      })),
      isCurrent: () => fixture.active, onClose: () => fixture.closed++,
      onApply: (rows, text) => { fixture.applies++; fixture.rows = structuredClone(rows); fixture.text = text; },
    });
    fixture.open();
  });
  const room = page.getByRole("dialog", { name: "교체 프리셋" });
  const apply = room.getByRole("button", { name: "카드에 적용" });
  const add = room.getByRole("button", { name: "교체 대상 추가" });
  const set = (name, id) => room.locator('[data-field="' + name + '"] select').selectOption(id);
  const openGroup = async title => {
    const summary = room.locator("summary").filter({ hasText: title });
    if (!(await summary.evaluate(s => s.parentElement.open))) await summary.click();
  };
  const read = () => room.locator(".mmc-swap-english").textContent();
  const tab = n => room.getByRole("button", { name: "인물 " + n, exact: true }).click();
  assert.equal(await room.locator(".mmc-swap-tab").count(), 1);
  assert.equal(await room.locator("details[open]").count(), 0);
  assert.equal(await apply.isEnabled(), true);
  assert.match(await read(), /Replace the person in the guide video with @subject\./);
  assert.deepEqual(await room.locator('[data-field="person"] option').allTextContents(), ["인물","여성","남성"]);
  assert.equal(await room.locator('[data-field="tag"] input, [data-field="tag"] select').count(),0);
  assert.ok((await room.boundingBox()).width > 900);
  const picker = room.locator(".mmc-swap-target-picker");
  const targets = page.locator(".mmc-swap-target-gallery");
  await picker.click();
  assert.equal(await targets.locator("button.mmc-swap-target-tile").count(),4);
  await targets.locator('button[data-tag="@ref-1"]').click();
  assert.match(await read(), /with @ref-1\./);
  await picker.click(); await page.keyboard.press("Escape");
  assert.match(await read(), /with @ref-1\./);
  await picker.click(); await targets.locator('button[data-tag="@subject"]').click();

  await set("person", "woman");
  await openGroup("시작 위치");
  await set("depth", "front");
  await openGroup("자세·행동");
  await set("pose", "seated");
  await set("support", "vehicle");
  await set("action", "facing");
  const insideVehicle = await read();
  assert.match(insideVehicle, /the woman who is sitting inside a vehicle in the foreground and facing the camera\./);
  assert.doesNotMatch(insideVehicle, /\b(?:beside|driver|passenger|seat|car|sedan|truck)\b/i);
  assert.match(insideVehicle, /Replace that person with @subject throughout the shot\./);
  await set("support", "vehicleSide");
  assert.match(await read(), /the woman who is sitting beside a vehicle in the foreground and facing the camera\./);
  assert.doesNotMatch(await read(), /inside a vehicle/);
  for (const field of ["depth", "pose", "support", "action"]) await set(field, "");
  await set("x", "slightLeft");
  await openGroup("머리 길이");
  await set("hairColor", "yellow");
  await set("hairColor2", "orange");
  await set("hairLength", "short");
  assert.match(await read(), /short yellow or orange hair/);
  assert.match(await read(), /just left of center/);
  await set("colorMode", "blend");
  assert.match(await read(), /both yellow and orange/);
  await set("colorMode", "either");
  await set("hairTexture", "perm");
  await set("hairStyle", "bob");
  await openGroup("상의");
  await set("top", "tshirt");
  await set("topSleeves", "short");
  await set("top", "tank");
  assert.equal(await apply.isEnabled(), false);
  assert.match(await room.locator(".mmc-swap-messages").textContent(), /소매 길이/);
  await set("top", "tshirt");
  await openGroup("겉옷");
  await set("outer", "jacket");
  await set("outerMaterial", "leather");
  assert.match(await read(), /short-sleeved T-shirt/);
  assert.match(await read(), /leather jacket/);
  await openGroup("하의");
  await set("bottom", "jeans");
  assert.match(await read(), /jeans/);

  await add.click();
  assert.equal(await apply.isEnabled(), false, "second source needs a distinguishing clue");
  await set("person", "man");
  await openGroup("시작 위치");
  await set("x", "slightRight");
  assert.equal(await apply.isEnabled(), true);
  assert.match((await read()).split("\n")[1], /man.*just right of center.*@ref-1/);
  await openGroup("나이대·역할");
  const custom = room.locator('[data-field="role"] input');
  await room.getByRole("button", { name: "역할 직접 입력" }).click();
  await custom.fill("the person at the podium");
  assert.match(await read(), /the person at the podium/);
  await custom.fill("@subject");
  assert.equal(await apply.isEnabled(), false, "replacement handles belong only to the destination");
  await custom.fill("");
  assert.equal(await apply.isEnabled(), true);
  await add.click();
  await openGroup("자세·행동");
  await set("pose", "lying");
  await set("support", "bed");
  assert.match(await read(), /lying on (?:a|the) bed/);
  await set("action", "walking");
  assert.equal(await apply.isEnabled(), false);
  assert.match(await room.locator(".mmc-swap-messages").textContent(), /자세와 행동/);
  await set("pose", "");
  await set("support", "");
  await set("action", "walking");
  await add.click();
  await openGroup("자세·행동");
  await set("action", "walking");
  assert.equal(await apply.isEnabled(), false, "duplicate source descriptions cannot be applied");
  assert.match(await room.locator(".mmc-swap-messages").textContent(), /단서가 같습니다/);
  await set("action", "speaking");
  assert.equal(await add.isEnabled(), false);
  assert.equal(await room.locator(".mmc-swap-tab").count(), 4);
  const prompt = await read();
  const paragraphs = prompt.split("\n");
  assert.match(paragraphs[0], /yellow or orange hair.*@subject /);
  assert.match(paragraphs[1], /man.*@ref-1 /);
  assert.match(paragraphs[2], /walking.*@subject_2 /);
  assert.match(paragraphs[3], /speaking.*@ref-2 /);
  assert.equal(await page.evaluate(() => window.swapUi.applies), 0);
  await apply.click();
  await room.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => window.swapUi.text), prompt);

  await page.evaluate(() => window.swapUi.open());
  await tab(2);
  const target = room.getByRole("group", { name:"인물 2", exact:true });
  const trash = target.getByRole("button", { name:"인물 2 · 이 교체 대상 제거", exact:true });
  const tabBounds = await target.getByRole("button", { name:"인물 2", exact:true }).boundingBox();
  const trashBounds = await trash.boundingBox();
  assert.ok(Math.abs(tabBounds.x + tabBounds.width - trashBounds.x) <= 1);
  assert.ok(Math.abs(tabBounds.y - trashBounds.y) <= 1);
  await trash.click();
  assert.equal(await room.locator(".mmc-swap-tab").count(), 3);
  assert.doesNotMatch(await read(), /with @ref-1\b/);
  assert.match(await read(), /walking.*@subject_2 /);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.swapUi.rows.length), 4, "cancel preserves the saved recipe");

  await page.setViewportSize({ width: 390, height: 550 });
  await page.evaluate(() => window.swapUi.open());
  await openGroup("시작 위치");
  assert.deepEqual(await room.evaluate(panel => {
    const r = panel.getBoundingClientRect(), foot = panel.querySelector("footer").getBoundingClientRect();
    return [r.left >= 0 && r.right <= innerWidth + 1, r.height <= innerHeight, panel.scrollWidth <= panel.clientWidth + 1,
      foot.bottom <= innerHeight && foot.top >= 0, panel.querySelector(".mmc-swap-body").scrollHeight > 0];
  }), [true, true, true, true, true]);
  await room.getByRole("button", { name: "취소", exact: true }).click();
  await room.waitFor({ state: "detached" });

  await page.evaluate(() => { window.swapUi.open(); window.swapUi.active = false; document.body.append(document.createTextNode("")); });
  await room.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => window.swapUi.applies), 1);
  assert.equal(await page.evaluate(() => window.swapUi.closed), 4);

  // An empty project cannot turn a placeholder into a selected identity.
  await page.evaluate(async () => {
    const { openBfsSwapPreset } = await import("/pack/web/creator/bfs-swap-preset.js");
    openBfsSwapPreset({ targets: [], onApply: (rows, text) => { window.swapUi.manual = { rows, text }; } });
  });
  assert.equal(await room.locator(".mmc-swap-remove").count(), 0);
  assert.equal(await room.locator('[data-field="tag"] input').count(), 0);
  assert.equal(await apply.isEnabled(), false);
  await picker.click();
  assert.equal(await targets.locator(".mmc-swap-target-tile").count(), 0);
  assert.ok(await targets.getByRole("status").isVisible());
  await page.keyboard.press("Escape");
  assert.equal(await apply.isEnabled(), false);
  console.log("PASS swap preset modal: 1–4 IDs, source vs replacement, either/blended color, custom, duplicate sources, apply, discard, stale owner and narrow screen");
}).catch(error => { console.error(error); process.exitCode = 1; });
