import path from "node:path";
// Opt-in real CLI test. Only uses a fresh Relay project.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
process.env.RELAY_DATA = path.resolve(".data/tests", crypto.randomUUID());
process.env.RELAY_PORT = "32763";
await import("../server.mjs");
async function api(body) {
  const r = await fetch(
    "http://127.0.0.1:32763/" + (body ? "action" : "state"),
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
assert.ok(s.projects[0].dir.startsWith(process.env.RELAY_DATA));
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
  const text =
    "帮我生成两份发布清单。分两阶段，每阶段两项任务，分别给本地模型和 DeepSeek，同阶段独立处理。全程只用文本，不用工具或命令。第一阶段 A 从以下清单提取所有产品代号，B 提取所有版本号，均按原顺序用英文逗号连接，不加空格。清单为 LIME:1.1, SKY:2.2, FOX:3.3, MOON:4.4, PINE:5.5, LAKE:6.6, SUN:7.7, MINT:8.8。第二阶段 C 和 D 都必须读取 A、B 的真实输出，分别新建根目录文件草稿 release.txt 和 versions.txt 。C 的正文为两行，第一行是 A 的结果，第二行是 B 的结果；D 的正文也为两行，第一行是 B 的结果，第二行是 A 的结果。无标题、无说明。请自行指派各项工作并最终核对。";
  const rows = [];
  for (const serial of [true, false]) {
    process.env.RELAY_SERIAL_STAGES = serial ? "1" : "0";
    const { cid } = await api({
      op: "create",
      name: serial ? "Serial" : "Parallel",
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
      count = 0;
    for (let i = 0; i < 900; i++) {
      await wait(250);
      state = await api();
      chat = state.chats.find((c) => c.id === cid);
      task = chat.tasks[0];
      if (count !== task.steps.length) {
        count = task.steps.length;
        console.log(
          serial ? "serial" : "parallel",
          task.steps.map((s) => s.agent + "-" + (s.node || s.kind)).join(" "),
        );
      }
      if (task.end) break;
      assert.equal(state.approvals.length, 0);
    }
    const after = await windows();
    const steps = task.steps.map(
      ({ node, stage, agent, kind, dependsOn, start, end, state }) => ({
        node,
        stage,
        agent,
        kind,
        dependsOn,
        start,
        end,
        ms: end - start,
        state,
      }),
    );
    const usage = state.usage
      .filter((u) => u.task === tid)
      .reverse()
      .map(({ agent, model, tokens, ms, kind }) => ({
        agent,
        model,
        tokens,
        ms,
        kind,
      }));
    const workers = steps.filter((s) => s.node);
    const overlap = [1, 2].map((n) => {
      const pair = workers.filter((s) => s.stage === n);
      return Math.max(
        0,
        Math.min(...pair.map((s) => s.end)) -
          Math.max(...pair.map((s) => s.start)),
      );
    });
    const row = {
      serial,
      state: task.state,
      error: task.error,
      verdict: task.verdict,
      ms: task.end - task.start,
      workerMs: workers.at(-1)
        ? Math.max(...workers.map((s) => s.end)) - workers[0].start
        : null,
      overlap,
      steps,
      usage,
      before,
      after,
    };
    console.log(JSON.stringify(row));
    rows.push(row);
    fs.writeFileSync(
      path.join(process.env.RELAY_DATA, "benchmark.json"),
      JSON.stringify(rows, null, 2),
    );
    if (task.verdict !== "pass")
      console.log(chat.messages.slice(1).map((m) => m.text.slice(0, 400)));
    const root = state.projects.find((p) => p.id === chat.pid).dir;
    assert.ok(root.startsWith(process.env.RELAY_DATA));
    assert.deepEqual(fs.readdirSync(root), [".git"]);
    assert.equal(task.state, "等待验收");
    assert.equal(task.verdict, "pass");
    assert.equal(steps.length, 6);
    assert.equal(steps[0].agent, "codex");
    assert.equal(steps[5].agent, "codex");
    assert.ok(steps[5].start >= Math.max(...workers.map((s) => s.end)));
    assert.equal(usage.length, 6);
    for (const n of [1, 2]) {
      const pair = workers.filter((s) => s.stage === n);
      assert.equal(pair.length, 2);
      assert.deepEqual(
        new Set(pair.map((s) => s.agent)),
        new Set(["local", "deepseek"]),
      );
      assert.equal(overlap[n - 1] > 0, !serial);
    }
    assert.ok(
      workers
        .slice(2)
        .every(
          (s) =>
            s.dependsOn.length === 2 &&
            s.start >= Math.max(workers[0].end, workers[1].end),
        ),
    );
    const a = "LIME,SKY,FOX,MOON,PINE,LAKE,SUN,MINT",
      b = "1.1,2.2,3.3,4.4,5.5,6.6,7.7,8.8";
    for (const [name, expected] of [
      ["release.txt", [a, b]],
      ["versions.txt", [b, a]],
    ]) {
      const lines = task.files
        .find((f) => f.name === name)
        .patch.split("\n")
        .slice(4)
        .filter((l) => l.startsWith("+"))
        .map((l) => l.slice(1).trim());
      assert.deepEqual(lines, expected);
    }
  }
  console.log("PASS · verified both file bodies and untouched originals");
} finally {
  await api({ op: "shutdown" });
}
