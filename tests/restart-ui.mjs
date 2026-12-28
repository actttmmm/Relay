import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const id = crypto.randomUUID(),
  base = "http://127.0.0.1:32767",
  dir = path.resolve(".data/tests", id);
let child, exit, browser;
async function start(stage) {
  child = spawn(process.execPath, ["tests/restart-fixture.mjs", id, stage], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
  });
  exit = once(child, "exit");
  await Promise.race([
    once(child.stdout, "data"),
    exit.then(() => {
      throw Error("fixture died before starting");
    }),
  ]);
}
async function api(body) {
  const r = await fetch(
    base + (body ? "/action" : "/state"),
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json", "x-relay": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const x = await r.json();
  if (!r.ok) throw Error(x.error);
  return x;
}
async function until(test) {
  for (let i = 0; i < 120; i++) {
    const state = await api();
    if (test(state)) return state;
    await wait(100);
  }
  throw Error("time out waiting for recovery state");
}
try {
  await start("boot");
  await api({ op: "lang", lang: "zh-CN" });
  const original = await api();
  const cid = original.chats[0].id;
  const root = original.projects[0].dir;
  assert.ok(root.startsWith(dir + path.sep));
  for (const id of ["codex", "local", "deepseek"])
    await api({ op: "addAgent", entry: { kind: "account", id } });
  const config = await until((x) => !x.detecting);
  await api({
    op: "settings",
    settings: {
      ...config.settings,
      planner: "codex",
      workers: ["local", "deepseek"],
    },
  });
  const { tid } = await api({
    op: "send",
    cid,
    target: "codex",
    mode: "自动调度",
    text: "模拟重启 input.txt output.txt",
    write: true,
  });
  const active = await until((x) => x.approvals.length === 1);
  assert.deepEqual(active.chats[0].tasks[0].recovery.saved, ["A"]);
  assert.equal(active.chats[0].tasks[0].checkpoint, undefined);
  await api({ op: "enableFull", cid, tid });
  assert.equal((await exit)[0], 73);
  await start("restore");
  const interrupted = await until((x) => !x.detecting);
  const history = interrupted.chats[0].tasks[0];
  assert.equal(interrupted.active, undefined);
  assert.equal(history.state, "已中断");
  assert.match(history.error, /断点/);
  assert.equal(history.recovery.resumable, true);
  assert.equal(interrupted.approvals.length, 0);
  const dirty = path.join(root, "uncommitted.txt");
  fs.writeFileSync(dirty, "protect me", { flag: "wx" });
  await assert.rejects(
    api({ op: "continueTask", cid, tid, confirm: true }),
    /未提交|uncommitted/i,
  );
  assert.equal(fs.readFileSync(dirty, "utf8"), "protect me");
  fs.renameSync(dirty, path.join(dir, "shelved.txt"));
  await assert.rejects(
    api({ op: "continueTask", cid, tid, confirm: true, nodes: ["BAD"] }),
  );
  await assert.rejects(api({ op: "continueTask", cid, tid, confirm: false }));
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1550, height: 970 },
  });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.locator("[data-continue-task]").waitFor();
  assert.match(
    await page.locator("[data-continue-card]").innerText(),
    /复用 1/,
  );
  await page.locator("[data-node=B]").click();
  assert.match(await page.locator(".nodeInfo").innerText(), /依赖 A/);
  await page.locator("[data-continue-task]").click();
  const pending = await until((x) => x.approvals.length === 1);
  assert.equal(pending.chats[0].tasks[0].full, false);
  assert.notEqual(pending.approvals[0].id, active.approvals[0].id);
  await assert.rejects(api({ op: "continueTask", cid, tid, confirm: true }));
  await api({
    op: "approval",
    tid,
    id: pending.approvals[0].id,
    choice: "once",
  });
  const blocked = await until((x) => !x.active);
  const pendingReview = blocked.chats[0].tasks[0];
  assert.equal(pendingReview.state, "失败");
  assert.match(pendingReview.error, /保留线/);
  assert.deepEqual(pendingReview.recovery.saved, ["A", "B"]);
  await assert.rejects(
    api({ op: "continueTask", cid, tid, confirm: true }),
    /保留线/,
  );
  await page.getByText("复用 2 项成果 · 只重试终审").waitFor();
  await api({ op: "detect" });
  await until((x) => !x.detecting);
  await page.locator("[data-continue-task]").click();
  const finished = await until(
    (x) => !x.active && x.chats[0].tasks[0].resumes === 2,
  );
  const task = finished.chats[0].tasks[0];
  assert.equal(task.state, "等待验收", task.error);
  assert.equal(task.recovery, undefined);
  assert.equal(task.resumes, 2);
  assert.equal(task.verdict, "pass");
  assert.deepEqual(
    task.files.map((f) => f.name),
    ["input.txt", "output.txt"],
  );
  assert.deepEqual(
    task.steps.map((s) => s.node || s.kind),
    ["planner", "A", "B", "B", "finalReview", "finalReview"],
  );
  assert.equal(
    finished.usage.filter((x) => x.kind === "finalReview").length,
    1,
  );
  assert.deepEqual(fs.readdirSync(root), [".git"]);
  assert.deepEqual(errors, []);
  console.log(
    "PASS · abrupt process exit, protected dirty tree, SQLite restore, quota stop, review-only UI resume, no reused approval/full access, no repeated planner/A or partial files",
  );
} finally {
  await browser?.close();
  if (child?.exitCode === null) {
    try {
      await api({ op: "shutdown" });
    } catch {
      child.kill();
    }
    await exit;
  }
}
