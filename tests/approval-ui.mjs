// Isolated UI integration test. Only CLI transport and detection are simulated.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
process.env.RELAY_PORT = "32757";
process.env.RELAY_DATA = path.resolve(".data/tests", crypto.randomUUID());
const { agents } = await import("../adapters.mjs");
for (const a of Object.values(agents)) {
  a.detect = async () => (a.status = { ok: true, models: [] });
  a.details = async () => {};
  a.send_message = async () => {
    throw Error("unexpected agent");
  };
}
let scenario = 0;
agents.codex.send_message = async (o, run, emit) => {
  assert.equal(o.full, false);
  const ask = (n) =>
    run.ask({
      kind: "模拟审批 · 仅用于界面测试",
      detail: "受控测试 " + n,
      sensitive: true,
    });
  if (++scenario === 1) {
    assert.ok(await ask(1));
    assert.ok(await ask(2));
    assert.ok(await ask(3));
  } else if (scenario === 2) {
    assert.deepEqual(await Promise.all([ask(4), ask(5)]), [true, true]);
  } else {
    assert.ok(await ask(6));
    assert.ok(await ask(7));
  }
  emit({ text: "模拟测试完成 " + scenario });
  return { text: "模拟测试完成" };
};
await import("../server.mjs");
const base = "http://127.0.0.1:" + process.env.RELAY_PORT;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1500, height: 970 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", async (d) => {
    errors.push("unexpected native prompt");
    await d.dismiss();
  });
  page.setDefaultTimeout(7000);
  await page.goto(base);
  const click = async (root, name) =>
    root.getByRole("button", { name, exact: true }).click();
  await page.locator('[title="查看与切换文件权限"]').click();
  await page.getByText("副本开发 · 适合修改代码").click();
  const dialog = page.locator(".dialog");
  const send = async () => {
    const box = page.locator(".composer textarea");
    await box.fill("模拟测试，禁止调用实际工具");
    await box.press("Enter");
    await dialog.getByText("待审批窗口").waitFor();
  };
  const done = async (n, expected) => {
    await page.getByText("模拟测试完成 " + n, { exact: true }).waitFor();
    await dialog.waitFor({ state: "hidden" });
    for (let i = 0; i < 25; i++) {
      const s = await (await fetch(base + "/state")).json();
      if (s.active) {
        await wait(100);
        continue;
      }
      const t = s.chats[0].tasks[0];
      assert.equal(t.state, "已完成");
      assert.equal(t.approvalActions, expected);
      assert.equal(t.full, n !== 2);
      assert.equal(s.approvals.length, 0);
      return;
    }
    throw Error("worker did not complete");
  };
  await send();
  await click(dialog, "一键允许本次");
  await page.locator(".p3").getByText("受控测试 2").waitFor();
  assert.equal(await dialog.count(), 0);
  await click(page.locator(".p0"), "本任务全权限");
  await done(1, 2);
  await send();
  await click(dialog, "一键允许当前 2 项");
  await done(2, 1);
  await send();
  await click(dialog, "本任务全权限");
  await done(3, 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: one click, no native confirmation, scoped escalation in progress and modal, batch, next task reset",
  );
} finally {
  await browser.close();
  process.exitCode ??= 0;
}
process.exit(0);
