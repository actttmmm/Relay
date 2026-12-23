import test from "node:test";
import assert from "node:assert/strict";
import { Approvals } from "../approvals.mjs";
import { plan } from "../schedule.mjs";
import {
  codexDecision,
  acpDecision,
  codexOptions,
  acpOptions,
  fatalItem,
} from "../protocol.mjs";
test("群聊广播、提及去重与单一开发执行者", () => {
  const steps = plan({ mode: "群聊", text: "@全部", write: true });
  assert.deepEqual(
    steps.map((s) => s.agent),
    ["codex", "agy", "deepseek", "local"],
  );
  assert.deepEqual(
    steps.map((s) => s.write),
    [true, false, false, false],
  );
  assert.deepEqual(
    plan({ mode: "群聊", text: "@agy @Antigravity @dsh @Codex" }).map(
      (s) => s.agent,
    ),
    ["agy", "deepseek", "codex"],
  );
});
function request() {
  const q = new Approvals(() => {});
  const job = { p: { name: "test" }, c: { id: "chat" }, t: { id: "task" } };
  const run = { cwd: "test", log: () => {} };
  const step = { agent: "codex", write: false };
  const ask = (detail = "pwd", s = step, j = job) =>
    q.ask(j, run, s, { kind: "execute", detail });
  const decide = (choice) => q.answer({ ...q.view()[0], choice });
  return { q, job, run, step, ask, decide };
}
test("单次审批防重放，拒绝不会影响另一路", async () => {
  const { q, ask, step } = request();
  const a = ask(),
    b = ask("dir", { agent: "agy" });
  const [one, two] = q.view();
  assert.equal(step.state, "等待审批");
  assert.throws(() => q.answer({ ...one, tid: "wrong", choice: "once" }));
  q.answer({ ...one, choice: "deny" });
  assert.equal(await a, false);
  assert.throws(() => q.answer({ ...one, choice: "once" }));
  q.answer({ ...two, choice: "once" });
  assert.equal(await b, true);
  assert.equal(q.view().length, 0);
});
test("本任务相同操作按智能体、目录和内容隔离，停止清空等待", async () => {
  const { q, job, step, run, ask, decide } = request();
  const a = ask();
  decide("task");
  assert.equal(await a, true);
  assert.equal(await ask(), true);
  const pending = [
    ask("other"),
    ask("pwd", { ...step, agent: "agy" }),
    ask("pwd", step, { ...job, t: { id: "next" }, grants: undefined }),
  ];
  run.cwd = "new";
  pending.push(ask());
  assert.equal(q.view().length, 4);
  q.cancel(run);
  assert.deepEqual(await Promise.all(pending), [false, false, false, false]);
  assert.equal(q.view().length, 0);
  job.stop = true;
  assert.equal(await ask(), false);
});
test("Codex 命令、文件、本轮权限与未知请求", async () => {
  const yes = async () => true,
    no = async () => false;
  assert.equal(
    (
      await codexDecision(
        "item/commandExecution/requestApproval",
        { command: "pwd" },
        yes,
      )
    ).decision,
    "accept",
  );
  assert.equal(
    (
      await codexDecision(
        "item/fileChange/requestApproval",
        { itemId: "x" },
        no,
      )
    ).decision,
    "decline",
  );
  assert.deepEqual(
    await codexDecision(
      "item/permissions/requestApproval",
      { permissions: { network: { enabled: true } } },
      no,
    ),
    { permissions: {}, scope: "turn" },
  );
  await assert.rejects(codexDecision("unknown", {}, yes));
});
test("ACP 只返回一次性选项，不会选择永久允许", async () => {
  const options = [
    { kind: "allow_always", optionId: "always" },
    { kind: "reject_once", optionId: "no" },
    { kind: "allow_once", optionId: "yes" },
  ];
  assert.equal(
    (await acpDecision({ options }, async () => true)).outcome.optionId,
    "yes",
  );
  assert.equal(
    (await acpDecision({ options }, async () => false)).outcome.optionId,
    "no",
  );
  assert.equal(
    (await acpDecision({ options: options.slice(0, 1) }, async () => true))
      .outcome.outcome,
    "cancelled",
  );
});
test("默认受限、显式高风险标志与模型参数", () => {
  for (const o of [{}, { write: true }, { write: true, full: true }]) {
    const c = codexOptions({ ...o, model: "selected" });
    assert.equal(c.model, "selected");
    assert.equal(c.approvalPolicy, o.full ? "never" : "on-request");
    assert.equal(
      c.sandbox,
      o.full ? "danger-full-access" : o.write ? "workspace-write" : "read-only",
    );
    const d = acpOptions({ id: "deepseek", bin: "test" }, o);
    assert.equal(d.opts.env.DSH_PERMISSION_MODE, c.sandbox);
    const a = acpOptions({ id: "agy" }, o);
    assert.equal(a.args.includes("--sandbox"), !o.full);
    assert.equal(a.args.includes("--dangerously-skip-permissions"), !!o.full);
  }
});
test("Codex 启动失败不能被成功的文字回复掩盖", () => {
  assert.ok(
    fatalItem({
      type: "commandExecution",
      status: "failed",
      exitCode: 1,
      aggregatedOutput:
        "Failed to create unified exec process: app runtime provisioning service is unavailable",
    }),
  );
  assert.ok(
    !fatalItem({ type: "commandExecution", status: "completed", exitCode: 0 }),
  );
  assert.ok(fatalItem({ type: "fileChange", status: "failed" }));
});
