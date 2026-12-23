// Opt-in. Uses installed account CLIs and local Ollama on an empty test project.
import assert from "node:assert/strict";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";
process.env.RELAY_DATA = path.resolve(".data/tests", crypto.randomUUID());
process.env.RELAY_PORT = "32768";
await import("../server.mjs");
const base = "http://127.0.0.1:32768";
const api = async (body) => {
  const r = await fetch(
    base + (body ? "/action" : "/state"),
    body
      ? {
          method: "POST",
          headers: { "x-relay": "1", "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const x = await r.json();
  assert.ok(r.ok, x.error);
  return x;
};
let browser;
try {
  await wait(300);
  const ids = ["codex", "agy", "local"];
  for (const id of ids)
    await api({ op: "addAgent", entry: { kind: "account", id } });
  for (let i = 0; i < 100 && (await api()).detecting; i++) await wait(500);
  const state = await api();
  for (const id of ids) assert.ok(state.status[id]?.ok, id + " offline");
  await api({ op: "lang", lang: "zh-CN" });
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1560, height: 960 },
  });
  await page.goto(base);
  await page.locator("[data-relay-mode]").selectOption("自动调度");
  assert.equal(await page.locator("[data-routing]").inputValue(), "smart");
  const box = page.locator(".composer textarea");
  await box.fill(
    "仅用一句中文回答，不调用工具：\n1. 分析并发队列丢失任务的一种原因\n2. 设计前端按钮的无障碍提示\n3. 翻译 hello world 为中文",
  );
  await box.press("Enter");
  let task, chat;
  for (let i = 0; i < 240; i++) {
    await wait(500);
    const s = await api();
    chat = s.chats[0];
    task = chat.tasks[0];
    if (task?.end) break;
    if (s.approvals.length) throw Error("Unexpected approval required");
  }
  assert.ok(
    task,
    await page
      .locator("body")
      .innerText()
      .then((t) => t.slice(-400)),
  );
  console.log(
    task.state,
    task.steps.map(({ agent, kind, state, start, end, error }) => ({
      agent,
      kind,
      state,
      start,
      end,
      error: error?.slice(0, 160),
    })),
  );
  console.log(
    chat.messages.slice(1).map((m) => [m.author, m.text.slice(0, 110)]),
  );
  assert.equal(task.state, "已完成");
  assert.deepEqual(new Set(task.steps.map((s) => s.agent)), new Set(ids));
  const overlap =
    Math.min(...task.steps.map((s) => s.end)) -
    Math.max(...task.steps.map((s) => s.start));
  assert.ok(overlap > 0);
  console.log("overlap ms", overlap);
  await page.locator(".stepScope small").first().waitFor({ timeout: 5000 });
  await page.screenshot({
    path: path.join(process.env.RELAY_DATA, "dispatch.png"),
  });
  console.log("screenshot", process.env.RELAY_DATA);
} finally {
  await browser?.close();
  await api({ op: "shutdown" });
}
