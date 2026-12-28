import path from "node:path";
// Opt-in real CLI test. Only uses a fresh Relay project.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
process.env.RELAY_DATA = path.resolve(".data/tests", crypto.randomUUID());
process.env.RELAY_PORT = "32769";
await import("../server.mjs");
async function api(body) {
  const r = await fetch(
    "http://127.0.0.1:32769/" + (body ? "action" : "state"),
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
const s = await api(),
  cid = s.chats[0].id;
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
      efforts: { deepseek: "low" },
    },
  });
  const { tid } = await api({
    op: "send",
    cid,
    target: "codex",
    mode: "自动调度",
    write: true,
    text: "请为防止重复提交表单选一个幂等方案并说明依据。基于这个结论，在空项目根目录独立创建两个很短的新文件，notice.txt 是一条中文提示，cases.md 是两条英文验收标准。两份新文件分别生成纯文本草稿，不使用任何工具或命令。",
  });
  assert.ok(tid);
  let task;
  for (let n = 0; n < 500; n++) {
    await wait(500);
    const x = await api();
    task = x.chats[0].tasks[0];
    if (task.end) break;
    if (x.approvals.length) throw Error("unexpected approval");
  }
  console.log(
    task.state,
    task.error?.slice(0, 180),
    task.steps.map((s) => [s.agent, s.kind, s.draft, s.state, s.start, s.end]),
    task.files.map((f) => [f.name, f.patch.slice(0, 100)]),
  );
  assert.equal(task.state, "等待验收");
  assert.deepEqual(task.files.map((f) => f.name).sort(), [
    "cases.md",
    "notice.txt",
  ]);
  assert.equal(task.verdict, "pass");
  const workers = task.steps.filter((s) => s.node);
  const overlap =
    Math.min(...workers.map((s) => s.end)) -
    Math.max(...workers.map((s) => s.start));
  assert.ok(workers.length === 2 && overlap > 0);
  assert.deepEqual(fs.readdirSync(s.projects[0].dir), [".git"]);
  console.log("PASS", overlap, "ms overlap, original unchanged");
} finally {
  await api({ op: "shutdown" });
}
