import path from "node:path";
// Opt-in real CLI test. Only uses a fresh Relay project.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
process.env.RELAY_DATA = path.resolve(".data/tests", crypto.randomUUID());
process.env.RELAY_PORT = "32765";
await import("../server.mjs");
async function api(body) {
  const r = await fetch(
    "http://127.0.0.1:32765/" + (body ? "action" : "state"),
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
}
await wait(500);
const s = await api();
assert.ok(s.projects[0].dir.startsWith(process.env.RELAY_DATA + path.sep));
try {
  for (const id of ["codex", "deepseek", "local"])
    await api({ op: "addAgent", entry: { kind: "account", id } });
  for (let n = 0; n < 100 && (await api()).detecting; n++) await wait(500);
  const config = await api();
  for (const id of ["codex", "deepseek", "local"])
    assert.ok(config.status[id].ok, id);
  await api({
    op: "settings",
    settings: {
      ...config.settings,
      planner: "codex",
      workers: ["deepseek", "local"],
      models: { local: "qwen3.5:4b" },
      efforts: { deepseek: "low" },
    },
  });
  await api({ op: "lang", lang: "zh-CN" });
  console.log("Data:", process.env.RELAY_DATA);
  const localPort = Number(process.env.RELAY_OLLAMA_PORT || 11434);
  const warm = await fetch("http://127.0.0.1:" + localPort + "/api/generate", {
    method: "POST",
    redirect: "error",
    body: JSON.stringify({ model: "qwen3.5:4b", prompt: "", stream: false }),
  });
  assert.ok(warm.ok);
  await warm.json();
  async function windows() {
    await api({ op: "detect" });
    for (let i = 0; i < 120 && (await api()).detecting; i++) await wait(300);
    const { status } = await api();
    return status.codex.windows?.map(({ remaining, minutes, resetsAt }) => ({
      remaining,
      minutes,
      resetsAt,
    }));
  }
  const text = [
    "在隔离空仓库里实现一个零依赖 Node.js 工单统计小项目。请先确定实现细节、分工，最后对实际提交的源代码和数据做静态审查。需要六个独立工作项，务必保持下列编号和最少依赖，避免重复。不得运行命令、安装依赖、联网或提交。仅允许通过文件工具在当前副本新建列出的文件，不需要执行测试，另有人负责运行。",
    "A：由 DeepSeek 在根目录新建 tracker.mjs ，用 ES module 命名导出 summarize(rows)，输入为工单对象数组。每项必须含非空字符串 id（trim 后唯一），state 必须是 open、doing 或 done，minutes 必须是非负安全整数。非法输入、重复 id 及累加溢出必须抛错。返回 {counts:{open,doing,done},minutes}，包含零值，不修改输入，线性时间。实现时只用文件工具。结束回复接口和文件名即可。",
    "B：由本地模型用纯文本从 done=已完成、open=待办、doing=进行中 里提取中文标签，按 open、doing、done 排序，仅输出含三个字符串的 JSON 数组。",
    "C：只依赖 B，由本地模型根据 B 的输出生成文件 labels.json 的草稿，键依次是 open、doing、done，值为 B 对应中文标签。使用 B 的 JSON 数组中的三个字符串，按数组顺序填值，只交付扁平 JSON 对象。",
    "D：只依赖 C，由本地模型根据 C 的实际结果生成 states.md 文件草稿，给出三个状态与中文翻译的 Markdown 表格。",
    "E：只依赖 A 和 C，由 DeepSeek 在根目录新建 report.mjs ，可读取这两项上游文件，用 ES module 导出 render(rows)，导入 summarize 和 labels.json（Node 26，JSON import 用 with { type: 'json' }），按 open、doing、done 顺序输出一行，例如 待办=1 | 进行中=0 | 已完成=2 | 分钟=60 ，无末尾空格，错误向上抛出。用文件工具实现，结束只回复接口和文件名。",
    "F：只依赖 E，由 DeepSeek 用文件工具在根目录新建 check.mjs ，导入 render 和 node:assert/strict，编写可直接运行的断言覆盖空数组、混合状态、重复 id、非法状态、负分钟数和溢出，不运行它。收尾只回复文件名和测试范围。",
  ].join("\n");
  const runs = [];
  const rejected = [];
  for (const strategy of process.argv[2]
    ? [process.argv[2]]
    : ["barrier", "ready"]) {
    assert.ok(["barrier", "ready"].includes(strategy));
    process.env.RELAY_STAGE_BARRIER = strategy === "barrier" ? "1" : "0";
    process.env.RELAY_SERIAL_STAGES = "0";
    const { cid } = await api({
      op: "create",
      name: strategy === "barrier" ? "分层对照" : "即时调度",
    });
    const before = await windows();
    const { tid } = await api({
      op: "send",
      cid,
      mode: "自动调度",
      target: "codex",
      write: true,
      text,
    });
    assert.ok(tid);
    let task,
      state,
      chat,
      last = "";
    for (let n = 0; n < 7200; n++) {
      await wait(500);
      state = await api();
      chat = state.chats.find((c) => c.id === cid);
      task = chat.tasks.find((x) => x.id === tid);
      const progress = task.steps
        .map((s) => (s.node || s.kind) + "-" + s.state)
        .join(" ");
      if (progress !== last) {
        console.log(strategy, progress);
        last = progress;
      }
      if (task.end) break;
      for (const item of state.approvals) {
        const inRun = path.relative(
          path.join(process.env.RELAY_DATA, "runs", tid),
          item.cwd,
        );
        // Only allow a typed, Relay-validated edit inside this disposable copy.
        if (
          item.tid !== tid ||
          item.agent !== "deepseek" ||
          !item.edit ||
          !item.write ||
          item.sensitive ||
          inRun.startsWith("..") ||
          path.isAbsolute(inRun)
        ) {
          console.log(
            "unexpected permission",
            item.kind,
            item.detail?.slice(0, 250),
          );
          throw Error("Stopped without granting unrecognized permission");
        }
        await api({ op: "approval", tid, id: item.id, choice: "once" });
      }
    }
    assert.ok(task.end);
    const after = await windows();
    const steps = task.steps.map(
      ({
        node,
        stage,
        agent,
        kind,
        dependsOn,
        start,
        end,
        state,
        attempt,
      }) => ({
        node,
        stage,
        agent,
        kind,
        dependsOn,
        start,
        end,
        ms: end - start,
        state,
        attempt,
      }),
    );
    const workers = steps.filter((s) => s.node && s.start);
    const usage = state.usage
      .filter((u) => u.task === tid)
      .reverse()
      .map(({ agent, model, tokens, ms, kind, node }) => ({
        agent,
        model,
        tokens,
        ms,
        kind,
        node,
      }));
    const row = {
      strategy,
      tid,
      state: task.state,
      verdict: task.verdict,
      ms: task.end - task.start,
      workerMs: workers.length
        ? Math.max(...workers.map((s) => s.end)) -
          Math.min(...workers.map((s) => s.start))
        : 0,
      steps,
      usage,
      before,
      after,
    };
    console.log(
      "metrics",
      row.ms,
      row.workerMs,
      task.state,
      task.error?.slice(0, 250),
      task.files.map((f) => f.name),
    );
    runs.push(row);
    fs.writeFileSync(
      path.join(process.env.RELAY_DATA, "long.json"),
      JSON.stringify(runs, null, 2),
    );
    const root = state.projects.find((p) => p.id === chat.pid).dir;
    assert.ok(root.startsWith(process.env.RELAY_DATA + path.sep));
    assert.deepEqual(fs.readdirSync(root), [".git"]);
    if (task.verdict !== "pass") {
      console.log(
        chat.messages
          .slice(1)
          .map((m) => [m.node || m.kind, m.text.slice(0, 240)]),
      );
      rejected.push(
        strategy + " · " + (task.error || task.verdict || task.state),
      );
      continue;
    }
    assert.equal(task.state, "等待验收");
    assert.deepEqual(task.files.map((f) => f.name).sort(), [
      "check.mjs",
      "labels.json",
      "report.mjs",
      "states.md",
      "tracker.mjs",
    ]);
    for (const s of workers) {
      for (const id of s.dependsOn)
        assert.ok(workers.some((x) => x.node === id && x.end <= s.start));
    }
    const find = (id) => workers.find((s) => s.node === id);
    assert.ok(find("C").start >= find("B").end);
    assert.equal(find("C").start < find("A").end, strategy === "ready");
    assert.ok(steps.at(-1).start >= Math.max(...workers.map((s) => s.end)));
    console.log(
      "PASS",
      strategy,
      "A.end - C.start",
      find("A").end - find("C").start,
      "ms",
    );
  }
  assert.deepEqual(rejected, []);
} finally {
  await api({ op: "shutdown" });
}
