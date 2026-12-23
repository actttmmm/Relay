import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Adapter, validate } from "../adapters.mjs";
import { plan, extend } from "../schedule.mjs";
import { snapshot, repo, git, changes, apply, data } from "../workspace.mjs";
test("缺失 CLI 仅标为不可用", async (t) => {
  const old = process.env.PATH;
  process.env.PATH = process.cwd();
  t.after(() => {
    process.env.PATH = old;
  });
  let a = new Adapter("relay-does-not-exist");
  await a.detect();
  assert.equal(a.get_status().ok, false);
});
test("exit 0 不能掩盖工具拒绝或缺失终态", () => {
  for (let x of [
    { done: false },
    { done: true, err: "approval request failed" },
    { done: true, err: "auto-denied" },
  ])
    assert.throws(() => validate({ ...x, text: "ok" }, 0));
});
test("持续有变更时不限制轮数，重复副本停止并保留问题", () => {
  const t = {
    mode: "交叉复核",
    steps: plan({ mode: "交叉复核", target: "codex", write: true }),
  };
  for (let i = 0; i < 7; i++) {
    t.files = [{ name: "file.js", after: String(i) }];
    extend(t, 2 + i * 2, "问题");
    assert.equal(t.remaining, undefined);
  }
  extend(t, 16, "未解决");
  assert.equal(t.remaining, "未解决");
  assert.ok(
    t.steps.filter((s) => s.title === "审查修改").every((s) => !s.write),
  );
});
test("DeepSeek 可单独提及并接受交接", () => {
  const t = {
    mode: "群聊",
    steps: plan({
      mode: "群聊",
      text: "@DeepSeek Harness 请检查",
      target: "agy",
    }),
  };
  assert.equal(t.steps[0].agent, "deepseek");
  extend(t, 0, "HANDOFF codex 检查");
  assert.equal(t.steps[1].agent, "codex");
});
test("群聊交接去重、拒绝未知目标", () => {
  let t = { steps: [{ agent: "codex" }], mode: "群聊" };
  extend(t, 0, "HANDOFF foo run");
  assert.equal(t.steps.length, 1);
  extend(t, 0, "HANDOFF agy 检查");
  extend(t, 1, "HANDOFF codex 返回");
  assert.equal(t.steps.length, 2);
});
test("额度不足、节省额度、缺失 CLI", () => {
  const status = {
    agy: { ok: true, quota: "Gemini\t0%" },
    local: { ok: true },
    codex: { ok: false },
  };
  assert.equal(
    plan(
      { mode: "自动调度", target: "agy", text: "说明" },
      { save: true },
      status,
    )[0].agent,
    "local",
  );
  assert.throws(() =>
    plan(
      { mode: "自动调度", target: "agy", text: "开发", write: true },
      { prefer: "agy" },
      status,
    ),
  );
});
test("独立 Git 副本，未提交拦截、差异、回滚与并发编辑保护", () => {
  const root = repo(),
    work = path.join(data, "test", crypto.randomUUID()),
    f = path.join(root, "demo.txt");
  fs.writeFileSync(f, "original\n");
  assert.throws(() => snapshot(root, work, true), /uncommitted/i);
  git(root, "add", ".");
  git(
    root,
    "-c",
    "user.name=Relay Test",
    "-c",
    "user.email=relay@example.invalid",
    "commit",
    "-qm",
    "baseline",
  );
  snapshot(root, work, true);
  fs.writeFileSync(path.join(work, "demo.txt"), "updated\n");
  fs.writeFileSync(path.join(work, "new.txt"), "added\n");
  const files = changes(work);
  assert.equal(files.length, 2);
  assert.equal(fs.readFileSync(f, "utf8"), "original\n");
  apply(root, files, false);
  assert.equal(fs.readFileSync(f, "utf8"), "updated\n");
  fs.writeFileSync(f, "manual");
  assert.throws(() => apply(root, files, true), /changed/i);
  fs.writeFileSync(f, "updated\n");
  apply(root, files, true);
  assert.equal(fs.readFileSync(f, "utf8"), "original\n");
  assert.ok(!fs.existsSync(path.join(root, "new.txt")));
});
import { usageWindows } from "../codex-info.mjs";

test("Codex 额度只保留真实窗口，零剩余仍可见", () => {
  assert.deepEqual(usageWindows(null), []);
  assert.deepEqual(
    usageWindows({
      primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: 100 },
      secondary: { usedPercent: 0, windowDurationMins: 10080 },
    }),
    [
      { remaining: 0, minutes: 300, resetsAt: 100000 },
      { remaining: 100, minutes: 10080, resetsAt: null },
    ],
  );
});
