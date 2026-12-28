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
  await page.locator('button[title="选择模型"]').first().click();
  await page.locator("[data-planner]").selectOption("codex");
  await page.getByRole("button", { name: "保存设置", exact: true }).click();
  assert.equal((await api()).settings.planner, "codex");
  const box = page.locator(".composer textarea");
  await box.fill(
    "为队列重试设计一种避免重复扣库存的方案并解释选择依据，再用这个结论分别产出两份独立的简短成品，一份是用户看得到的中文状态提示，另一份是英文测试验收清单。全程不用工具、不读写文件。",
  );
  await box.press("Enter");
  let task, chat;
  for (let i = 0; i < 500; i++) {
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
  assert.equal(task.steps[0].kind, "planner");
  assert.equal(task.verdict, "pass");
  const workers = task.steps.filter((s) => s.node);
  assert.equal(workers.length, 2);
  assert.ok(
    workers.every(
      (s) => s.start >= task.steps[0].end && s.assignment && s.delegated,
    ),
  );
  const overlap =
    Math.min(...workers.map((s) => s.end)) -
    Math.max(...workers.map((s) => s.start));
  assert.ok(overlap > 0);
  console.log("overlap ms", overlap);
  await page.locator(".stepScope small").first().waitFor({ timeout: 5000 });
  await page.locator(".assignmentRow").first().waitFor();
  await page.locator(".assignmentRow").first().scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(process.env.RELAY_DATA, "dispatch.png"),
  });
  console.log("screenshot", process.env.RELAY_DATA);
} finally {
  await browser?.close();
  await api({ op: "shutdown" });
}
