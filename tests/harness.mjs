import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:32741";
const state = async () => await (await fetch(base + "/state")).json();
const api = async (body) =>
  await (
    await fetch(base + "/action", {
      method: "POST",
      headers: { "x-relay": "1", "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  ).json();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(6000);
page.on("pageerror", (e) => console.error(e.message));
const { cid } = await api({ op: "create", name: "Harness 接入验收" });
const pid = (await state()).chats.find((x) => x.id === cid).pid;
try {
  await page.goto(base);
  await page.waitForSelector(".composer");
  assert.ok(
    (await state()).status.deepseek?.ok,
    "Please add and sign in to DeepSeek Harness first",
  );
  await page.locator(".hint button").first().click();
  await page
    .locator(".permission")
    .filter({ hasText: /Copy-on-write/ })
    .click();
  assert.match(
    await page.locator(".hint button").first().innerText(),
    /Copy-on-write/,
  );
  await page.locator(".hint button").first().click();
  await page.locator(".permission").first().click();
  await page.locator('[title="Settings"]').click();
  assert.doesNotMatch(
    await page.locator(".form").innerText(),
    /每日任务|单日任务|修复轮数|单日预算|daily task|round limit/i,
  );
  await page.locator(".dialog header button").click();
  let sid;
  await page.locator("[data-relay-mode]").selectOption("群聊");
  for (const text of [
    "@DeepSeek 只回复 RELAY_OK，不要使用工具。",
    "@DeepSeek 仅重复上次回复，不使用工具。",
  ]) {
    await page.locator(".composer textarea").fill(text);
    await page.locator(".composer textarea").press("Enter");
    await page.waitForTimeout(500);
    for (let i = 0; i < 45 && (await state()).active; i++)
      await page.waitForTimeout(1000);
    const c = (await state()).chats.find((x) => x.id === cid);
    console.log(
      c.tasks[0]?.state,
      c.tasks[0]?.error,
      c.messages.at(-1)?.author,
      c.messages.at(-1)?.text?.slice(0, 130),
    );
    assert.equal(c.tasks[0].state, "已完成");
    assert.equal(c.messages.at(-1).author, "DeepSeek Harness");
    const current = Object.values(c.sessions)[0];
    assert.ok(current);
    if (sid) assert.equal(sid, current);
    sid = current;
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: "../Relay-DeepSeek.png" });
} finally {
  if (!(await state()).active) await api({ op: "archive", pid });
  await browser.close();
}
