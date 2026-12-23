import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "../adapters.mjs";
import { acpFailures, configureACP, fatalItem } from "../protocol.mjs";
import { plan, blocked } from "../schedule.mjs";
import { contextView, fitPrompt } from "../context.mjs";
import { Approvals } from "../approvals.mjs";

test("批量审批只处理明确列出的请求，拒绝重放和错误任务", async () => {
  const q = new Approvals(() => {}),
    run = { log() {} },
    job = { c: { id: "c" }, p: { name: "demo" }, t: { id: "t" } };
  const ask = () =>
    q.ask(
      job,
      run,
      { agent: "agy" },
      { kind: "command", detail: "Get-Location" },
    );
  const a = ask(),
    b = ask(),
    items = q.view(),
    c = ask();
  assert.throws(() =>
    q.answerBatch({
      items: [items[0], { ...items[1], tid: "bad" }],
      choice: "once",
    }),
  );
  assert.equal(q.view().length, 3);
  assert.throws(() => q.answerBatch({ items, choice: "task" }));
  q.answerBatch({ items, choice: "once" });
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.equal(q.view().length, 1);
  assert.throws(() => q.answerBatch({ items, choice: "once" }));
  q.answerBatch({ items: q.view(), choice: "deny" });
  assert.equal(await c, false);
});
test("不因正文示例误报权限错误，真实失败仍阻断", () => {
  const state = {
    done: true,
    text: "permission denied 拒绝访问 approval request failed",
    err: "",
  };
  assert.equal(validate(state, 0), state);
  assert.throws(() => validate({ ...state, err: "permission denied" }, 0));
  assert.equal(
    fatalItem({
      type: "commandExecution",
      status: "failed",
      exitCode: 1,
      aggregatedOutput: state.text,
    }),
    false,
  );
  assert.equal(
    acpFailures([{ status: "failed", kind: "read" }], true).fatal,
    false,
  );
  assert.equal(
    acpFailures([{ status: "failed", kind: "edit" }], false).fatal,
    true,
  );
});
test("额度保护区分模型组，自动并行只允许一人写入", () => {
  const info = {
    ok: true,
    quotaAt: Date.now(),
    quota:
      "Gemini Models\tFive Hour Limit Remaining\t9%\nClaude and GPT models\tWeekly Limit Remaining\t80%",
  };
  const settings = {
    prefer: "agy",
    models: { agy: "gemini-4-neon-low" },
    reserve: { agy: 10 },
  };
  assert.match(blocked("agy", settings, info), /reserve/i);
  assert.match(blocked("agy", settings, { ...info, quotaAt: 1 }), /refresh/i);
  const status = {
    agy: info,
    codex: { ok: true },
    deepseek: { ok: true },
    local: { ok: true },
  };
  const steps = plan(
    {
      mode: "自动调度",
      target: "agy",
      write: true,
      parallel: true,
      text: "检查",
    },
    settings,
    status,
  );
  assert.equal(steps.length, 3);
  assert.ok(!steps.some((s) => s.agent === "agy"));
  assert.equal(steps.filter((s) => s.write).length, 1);
  settings.models.agy = "claude-opus-5-5-low";
  assert.equal(blocked("agy", settings, info), undefined);
});
test("协议校验实际档位，拒绝未知值及未确认结果", async () => {
  for (const id of ["thought_level", "reasoning_effort"]) {
    const s = {
      configOptions: [
        {
          category: "thought_level",
          id,
          currentValue: "high",
          options: [{ value: "low" }],
        },
      ],
    };
    const api = {
      call: async (method, p) => {
        assert.equal(method, "session/set_config_option");
        assert.equal(p.configId, id);
        return {
          configOptions: [{ ...s.configOptions[0], currentValue: p.value }],
        };
      },
    };
    assert.equal(
      await configureACP(api, s, "test", true, { effort: "low" }),
      "low",
    );
    await assert.rejects(
      configureACP(api, s, "test", true, { effort: "unsupported" }),
    );
    await assert.rejects(
      configureACP({ call: async () => s }, s, "test", true, { effort: "low" }),
    );
  }
});
test("长窗口发送更多历史，本地模型仍严格限制", () => {
  const sections = [["旧记录", "长内容".repeat(7000)]];
  const normal = fitPrompt("", "问题", sections, false, 258400);
  assert.equal(normal.shortened, false);
  assert.equal(fitPrompt("", "问题", sections, true, 258400).shortened, true);
  assert.equal(contextView({ messages: [] }, { save: true }).threshold, 12000);
  assert.equal(
    contextView({ messages: [] }, { threshold: 64000 }).threshold,
    64000,
  );
});
