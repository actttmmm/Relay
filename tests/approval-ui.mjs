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
const addRes = await fetch(base + "/action", {
  method: "POST",
  headers: { "x-relay": "1", "content-type": "application/json" },
  body: JSON.stringify({
    op: "addAgent",
    entry: { kind: "account", id: "codex" },
  }),
});
const addBody = await addRes.json();
assert.equal(addBody.error, undefined, addBody.error);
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
  await page.locator('[title="View & switch file permissions"]').click();
  await page.getByText("Copy-on-write dev · Safe code editing").click();
  const dialog = page.locator(".dialog");
  const send = async () => {
    const box = page.locator(".composer textarea");
    await box.fill("模拟测试，禁止调用实际工具");
    await box.press("Enter");
    await dialog.getByText("Pending Approvals").waitFor();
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
  await click(dialog, "Allow once");
  await page.locator(".p3").getByText("受控测试 2").waitFor();
  assert.equal(await dialog.count(), 0);
  await click(page.locator(".p0"), "Full access for task");
  await done(1, 2);
  await send();
  await click(dialog, "Allow all 2");
  await done(2, 1);
  await send();
  await click(dialog, "Full access for task");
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
