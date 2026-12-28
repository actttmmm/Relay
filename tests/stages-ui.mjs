// Reopen a completed stages-live.mjs test, without sending another prompt.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
const id = process.argv[2];
assert.match(id, /^[a-f0-9-]{36}$/);
const dir = path.resolve(".data/tests", id);
assert.ok(fs.existsSync(path.join(dir, "benchmark.json")));
process.env.RELAY_DATA = dir;
process.env.RELAY_PORT = "32764";
await import("../server.mjs");
const base = "http://127.0.0.1:32764";
let browser;
try {
  const state = await (await fetch(base + "/state")).json();
  const chat = state.chats.find((c) => c.tasks[0]?.serialStages === false);
  assert.equal(chat.tasks[0].verdict, "pass");
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1650, height: 1080 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((id) => (localStorage.cid = id), chat.id);
  await page.goto(base);
  await page.locator(".stageStats").waitFor({ timeout: 7000 });
  await page.locator("[data-relay-mode]").selectOption("自动调度");
  assert.equal(await page.locator(".assignmentRow").count(), 5);
  const evidence = page.locator(".assignmentRow").nth(2);
  await evidence.locator("summary").click();
  assert.match(await evidence.innerText(), /依赖 (A, B|B, A)/);
  assert.equal(
    await page.locator(".stageStats b").count(),
    chat.tasks[0].engine === "dag" ? 1 : 2,
  );
  await page.locator(".stageStats summary").click();
  assert.match(await page.locator(".stageStats").innerText(), /暂不可获取/);
  for (const n of [4, 2])
    await page
      .locator(".p" + n + " .panelhead button")
      .first()
      .click();
  await page
    .locator(".assignmentRow")
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(dir, "stages.png") });
  assert.deepEqual(errors, []);
  console.log(
    "PASS · real run persisted, timeline, dependency labels, quota coverage",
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
