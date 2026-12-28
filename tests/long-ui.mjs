// Reopen a completed long-live.mjs test, without sending another prompt.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
const id = process.argv[2];
assert.match(id, /^[a-f0-9-]{36}$/);
const dir = path.resolve(".data/tests", id);
assert.ok(fs.existsSync(path.join(dir, "long.json")));
process.env.RELAY_DATA = dir;
process.env.RELAY_PORT = "32768";
await import("../server.mjs");
const base = "http://127.0.0.1:32768";
let browser;
try {
  const state = await (await fetch(base + "/state")).json();
  const chat = state.chats.find((c) => c.tasks[0]?.scheduler === "ready");
  assert.equal(chat.tasks[0].verdict, "pass");
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1650, height: 1260 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((id) => (localStorage.cid = id), chat.id);
  await page.goto(base);
  await page.locator(".stageStats").waitFor({ timeout: 7000 });
  await page.locator("[data-relay-mode]").selectOption("自动调度");
  assert.equal(await page.locator(".assignmentRow").count(), 7);
  assert.equal(await page.locator(".graphNode").count(), 6);
  assert.equal(await page.locator(".graphCanvas > svg > path").count(), 5);
  await page.locator(".openGraph").click();
  await page.waitForFunction(() => {
    const { top, bottom } = document
      .querySelector(".dependencyMap")
      .getBoundingClientRect();
    return top > 0 && bottom < window.innerHeight;
  });
  await page.locator(".graphNode[data-node=E]").click();
  assert.match(await page.locator(".nodeInfo").innerText(), /依赖 (A, C|C, A)/);
  assert.match(await page.locator(".stageStats").innerText(), /并发峰值 2/);
  await page.locator(".stageStats summary").click();
  assert.match(await page.locator(".stageStats").innerText(), /暂不可获取/);
  for (const n of [4, 2])
    await page
      .locator(".p" + n + " .panelhead button")
      .first()
      .click();
  await page.locator(".p0 .content").evaluate((el) => (el.scrollTop = 0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(dir, "dag.png") });
  assert.deepEqual(errors, []);
  console.log(
    "PASS · real run persisted, usage, dependency graph, quota coverage",
    dir,
  );
} finally {
  await browser?.close();
  await fetch(base + "/action", {
    method: "POST",
    headers: { "x-relay": "1", "content-type": "application/json" },
    body: JSON.stringify({ op: "quitIdle" }),
  });
}
