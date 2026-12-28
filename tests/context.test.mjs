import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { monitor } from "../activity.mjs";
import {
  history,
  compact,
  contextView,
  fitPrompt,
  pressure,
  overflow,
} from "../context.mjs";
import { codexOptions } from "../protocol.mjs";
import { prepareSession, data } from "../workspace.mjs";
const settings = { compress: 1800 };
test("Codex 始终创建临时线程，包括开发及全权限", () => {
  for (const o of [{}, { write: true }, { full: true, write: true }])
    assert.equal(codexOptions(o).ephemeral, true);
});
test("长对话自动折叠，保留原文、近期约束与独立会话边界", () => {
  const c = {
    messages: [
      { author: "用户", text: "关键目标" + "历史".repeat(14500) + "保留约束" },
      { author: "Codex", text: "已完成测试" },
    ],
    sessions: { agy: "previous" },
  };
  const original = structuredClone(c.messages);
  assert.equal(compact(c, settings), true);
  assert.deepEqual(c.messages, original);
  assert.deepEqual(c.sessions, {});
  assert.match(history(c), /关键目标.*保留约束/);
  assert.match(history(c), /已完成测试/);
  assert.equal(compact(c, settings), false);
  assert.equal(contextView(c, settings).threshold, 32000);
  c.messages.push({ author: "用户", text: "后续问题" });
  assert.match(history(c), /后续问题/);
  assert.equal(compact(c, settings, "手动压缩"), true);
  assert.equal(c.context.count, 2);
  assert.equal(history({ messages: [] }), "");
});
test("受限预算保留完整需求，空间不足时拒发", () => {
  for (const local of [true, false]) {
    const cap = local ? 2800 : 28000;
    const x = fitPrompt(
      "只读",
      "完整用户需求",
      [
        ["项目", "🟢".repeat(22000)],
        ["历史", "历".repeat(30000)],
      ],
      local,
    );
    assert.ok(Buffer.byteLength(x.prompt) <= cap);
    assert.ok(x.shortened && x.prompt.endsWith("完整用户需求"));
    assert.throws(
      () => fitPrompt("只读", "测".repeat(cap), [], local),
      /Nothing was truncated or sent/i,
    );
  }
  assert.equal(pressure({ used: 740, size: 1000 }, 10), true);
  assert.equal(pressure({ used: 740, size: 1000 }, 9), false);
  assert.equal(pressure({ used: 13000 }), true);
  assert.ok(overflow("context_length_exceeded"));
});
test("在途输出超过原十分钟仍继续，审批期间冻结，静默到期后才停止", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 500 });
  const s = {},
    errors = [];
  const clock = monitor(
    s,
    (msg) => errors.push(msg),
    () => Date.now(),
  );
  clock.touch(true);
  for (let i = 0; i < 9; i++) {
    t.mock.timers.tick(9 * 60000);
    clock.touch();
  }
  let yes, no;
  const p = clock.wait(() => new Promise((r) => (yes = r))),
    q = clock.wait(() => new Promise((r) => (no = r)));
  t.mock.timers.tick(60 * 60000);
  yes(true);
  await p;
  assert.equal(s.deadline, undefined);
  t.mock.timers.tick(60 * 60000);
  no(false);
  await q;
  assert.equal(s.deadline - Date.now(), 60 * 60000);
  t.mock.timers.tick(60 * 60000 - 1);
  assert.deepEqual(errors, []);
  t.mock.timers.tick(1);
  assert.match(errors[0], /1 hour/);
  clock.close();
});
test("初始化超时和取消独立，不影响其他任务", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const errors = [];
  const a = monitor({}, (x) => errors.push(x)),
    b = monitor({}, (x) => errors.push(x));
  b.close();
  t.mock.timers.tick(120000);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /initialization/);
  a.close();
});
test("Windows EPERM 保留旧副本，重试自动换目录且断开旧会话", () => {
  const c = { id: crypto.randomUUID(), sessions: { agy: "old" } };
  const old = path.join(data, "sessions", c.id);
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, "known.txt"), "intact");
  const root = prepareSession(
    c,
    data,
    () => {},
    () => {
      throw Object.assign(Error("locked"), { code: "EPERM" });
    },
  );
  assert.notEqual(root, old);
  assert.equal(fs.readFileSync(path.join(old, "known.txt"), "utf8"), "intact");
  assert.deepEqual(c.sessions, {});
});
test("Uneven dependency sizes retain their order and fit when the total fits", () => {
  const long = "x".repeat(2000);
  const packed = fitPrompt(
    "instructions",
    "task",
    [
      ["A", long],
      ["B", "small"],
    ],
    true,
  );
  assert.equal(packed.shortened, false);
  assert.ok(
    packed.prompt.indexOf(long) >= 0 &&
      packed.prompt.indexOf(long) < packed.prompt.indexOf("small"),
  );
});
