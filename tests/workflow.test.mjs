import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { registerHooks } from "node:module";
import http from "node:http";
import { Readable } from "node:stream";
import { agents } from "../adapters.mjs";
import { Approvals } from "../approvals.mjs";
import { workspaceAccess } from "../protocol.mjs";
import { plan, normalizeAgentOrder, modes } from "../schedule.mjs";

const cwd = process.cwd();
const online = Object.fromEntries(
  Object.keys(agents).map((a) => [a, { ok: true }]),
);
test("五种模式、群聊默认广播与多模型能力过滤", () => {
  assert.deepEqual(modes, ["单模型", "多模型", "交叉复核", "群聊", "自动调度"]);
  const settings = {
    agentOrder: normalizeAgentOrder(["local", "agy", "agy", "bad"]),
  };
  const group = { mode: "群聊", text: "检查", target: "codex", write: true };
  const steps = plan(group, settings, { ...online, deepseek: { ok: false } });
  assert.deepEqual(
    steps.map((s) => s.agent),
    ["agy", "local", "codex"],
  );
  assert.deepEqual(
    steps.map((s) => s.write),
    [true, false, false],
  );
  assert.throws(
    () => plan(group, settings, { codex: { ok: true } }),
    /至少两位/,
  );
  assert.equal(
    plan({ ...group, mode: "多模型" }, settings, online, new Set(["agy"]))[0]
      .agent,
    "codex",
  );
  assert.equal(
    plan(
      { ...group, mode: "自动调度", text: "修复代码" },
      settings,
      online,
      new Set(["codex"]),
    )[0].agent,
    "agy",
  );
  assert.equal(
    plan(
      { ...group, mode: "自动调度", text: "@deepseek 修复代码" },
      settings,
      online,
    )[0].agent,
    "deepseek",
  );
  assert.throws(() =>
    plan(
      { ...group, mode: "自动调度", text: "@本地 修复代码" },
      settings,
      online,
    ),
  );
});

test("同一组 30 次不同的副本读取和编辑从逐次审批降到一次，拒绝跨任务或高风险复用", async () => {
  const run = { cwd, log() {} };
  const step = { write: true, agent: "agy" };
  const job = { c: { id: "chat" }, t: { id: "t" }, p: { name: "test" } };
  const tools = Array.from({ length: 30 }, (_, i) => ({
    kind: i % 3 ? "edit" : "read",
    rawInput: { path: "src/example" + i + ".tsx" },
  }));
  for (const reduced of [false, true]) {
    const q = new Approvals(() => {});
    let clicks = 0;
    for (const tool of tools) {
      const access = reduced ? workspaceAccess(tool, cwd, true) : undefined;
      const result = q.ask(job, run, step, {
        kind: tool.kind,
        detail: JSON.stringify(tool),
        access,
      });
      if (q.view().length) {
        clicks++;
        q.answer({ ...q.view()[0], choice: reduced ? "edits" : "once" });
      }
      assert.equal(await result, true);
    }
    assert.equal(clicks, reduced ? 1 : 30);
  }
  const q = new Approvals(() => {});
  const requests = [
    q.ask({ ...job, t: { id: "other" } }, run, step, {
      kind: "edit",
      access: "edit",
    }),
    q.ask(
      job,
      run,
      { ...step, agent: "codex" },
      { kind: "edit", access: "edit" },
    ),
    q.ask(job, run, step, { kind: "本轮扩展权限", sensitive: true }),
    q.ask(job, run, step, { kind: "执行命令" }),
  ];
  assert.equal(q.view().length, 4);
  assert.throws(() => q.answer({ ...q.view()[2], choice: "task" }));
  q.cancel(run);
  assert.deepEqual(await Promise.all(requests), [false, false, false, false]);
});
test("路径越界、未知参数、删除和只读写入均不纳入常规操作", () => {
  const tool = { kind: "edit", rawInput: { path: "src/main.tsx" } };
  assert.equal(workspaceAccess(tool, cwd, false), undefined);
  for (const x of [
    { ...tool, kind: "delete" },
    { ...tool, kind: "execute" },
    { ...tool, rawInput: { path: "../outside" } },
    { ...tool, rawInput: { path: ".git/config" } },
    { ...tool, rawInput: { path: "src/main.tsx", command: "run" } },
    { ...tool, locations: [{ path: "../other" }] },
    {
      ...tool,
      content: [{ type: "diff", path: "src/main.tsx", newText: null }],
    },
    { kind: "read", title: "src/main.tsx" },
  ])
    assert.equal(workspaceAccess(x, cwd, true), undefined);
});

test("模拟服务端并行、顺位、队列、切换全权限和任务隔离", async (t) => {
  // Capture the request handler without opening a port or invoking detection.
  let handle;
  t.mock.method(http, "createServer", (fn) => {
    handle = fn;
    return { listen() {} };
  });
  t.mock.timers.enable({ apis: ["setInterval"] });
  const root = path.join(cwd, ".data", "tests", crypto.randomUUID());
  const hook = registerHooks({
    load(url, ctx, next) {
      if (url === new URL("../workspace.mjs", import.meta.url).href)
        return {
          format: "module",
          shortCircuit: true,
          source:
            'import fs from "node:fs"; export const data=' +
            JSON.stringify(root) +
            ";" +
            'export const repo=()=>data, prepareSession=(c,dir)=>dir, changes=()=>[], apply=()=>{throw Error("unexpected apply")};' +
            'export const projectFiles=()=>[],projectDiff=()=>"",matchesFiles=()=>true,requireClean=()=>{},canCommit=()=>false,commitWriteback=()=>{},headOf=()=>"fixture";' +
            'export function snapshot(_,cwd){fs.mkdirSync(cwd,{recursive:true});return "fixture"}',
        };
      return next(url, ctx);
    },
  });
  t.after(() => hook.deregister());
  const calls = [];
  for (const [agent, adapter] of Object.entries(agents)) {
    t.mock.method(adapter, "detect", () => {
      throw Error("unexpected detect");
    });
    adapter.status = { ok: true, models: ["fixture"] };
    t.mock.method(
      adapter,
      "send_message",
      (o, run, emit) =>
        new Promise((resolve) => {
          calls.push({
            agent,
            o,
            run,
            finish: (text = "PASS") => {
              emit({ text });
              resolve({ text });
            },
          });
        }),
    );
  }
  await import("../server.mjs");
  const api = async (body) => {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.url = body ? "/action" : "/state";
    req.method = "POST";
    req.headers = {
      host: "127.0.0.1:" + (process.env.RELAY_PORT || 32741),
      "x-relay": "1",
    };
    let result;
    await handle(req, {
      setHeader() {},
      writeHead() {},
      end(raw) {
        result = JSON.parse(raw);
      },
    });
    if (result.error) throw Error(result.error);
    return result;
  };
  const chat = async () => (await api()).chats[0];
  const cid = (await chat()).id;
  const action = (op, x = {}) => api({ op, cid, ...x });
  const send = (mode, text, x = {}) =>
    action("send", { mode, text, target: "codex", write: true, ...x });
  const flush = () => new Promise((r) => setImmediate(r));
  const group = await send("群聊", "一起执行");
  assert.equal(calls.length, 4);
  assert.equal(new Set(calls.map((x) => x.o.cwd)).size, 4);
  assert.equal(calls.filter((x) => x.o.write).length, 1);
  for (const call of calls) call.finish();
  await flush();
  assert.equal((await chat()).tasks[0].state, "已完成");
  await assert.rejects(action("enableFull", group));
  await action("agentOrder", { order: ["agy", "codex", "deepseek", "local"] });
  const first = await send("多模型", "A");
  const second = await send("多模型", "B");
  const [a, b] = calls.slice(-2);
  assert.deepEqual([a.agent, b.agent], ["agy", "codex"]);
  assert.notEqual(a.o.cwd, b.o.cwd);
  const ask = (call) => call.run.ask({ kind: "执行命令", detail: "sample" });
  const pa = ask(a),
    pb = ask(b);
  assert.equal((await api()).approvals.length, 2);
  await action("enableFull", first);
  await assert.rejects(action("enableFull", first));
  assert.equal(await pa, true);
  assert.equal(await ask(a), true);
  const stats = (await chat()).tasks.find((t) => t.id === first.tid);
  assert.equal(stats.toolRequests, 2);
  assert.equal(stats.approvalActions, 1);
  assert.deepEqual(
    (await api()).approvals.map((x) => x.tid),
    [second.tid],
  );
  await send("多模型", "第三顺位");
  const third = calls.at(-1);
  assert.equal(third.agent, "deepseek");
  const overflow = await send("多模型", "等待可开发的执行者");
  assert.ok(overflow.queued);
  assert.equal((await chat()).activeIds.length, 3);
  assert.equal((await chat()).queue.length, 1);
  await action("stop", second);
  assert.equal(await pb, false);
  await flush();
  assert.equal(calls.at(-1).agent, "codex");
  assert.match(calls.at(-1).o.prompt, /需求：等待可开发的执行者$/);
  assert.equal((await chat()).queue.length, 0);
  calls.at(-1).finish();
  third.finish();
  a.finish();
  await flush();
  const start = await send("单模型", "C");
  assert.equal(calls.at(-1).o.full, false);
  await send("单模型", "D");
  const later = await send("单模型", "E", { full: true });
  await action("queueMove", { id: later.queued, to: 0 });
  await action("queuePause");
  calls.at(-1).finish();
  await flush();
  assert.deepEqual(
    (await chat()).queue.map((x) => x.text),
    ["E", "D"],
  );
  assert.equal((await chat()).tasks[0].id, start.tid);
  await action("queueStart");
  assert.equal(calls.at(-1).o.full, true);
  assert.match(calls.at(-1).o.prompt, /需求：E$/);
  calls.at(-1).finish();
  await flush();
  assert.equal(calls.at(-1).o.full, false);
  assert.match(calls.at(-1).o.prompt, /需求：D$/);
  calls.at(-1).finish();
  await flush();
  await send("自动调度", "修复代码", { full: true });
  assert.equal(calls.at(-1).o.full, true);
  calls.at(-1).finish();
  await flush();
  const review = await send("交叉复核", "复核");
  await action("pause", review);
  calls.at(-1).finish();
  await flush();
  assert.equal((await chat()).tasks[0].state, "已暂停");
  await action("resume", review);
  await flush();
  assert.equal(calls.at(-1).agent, "agy");
  for (let i = 0; i < 4; i++) {
    calls.at(-1).finish();
    await flush();
  }
  assert.equal((await chat()).tasks[0].state, "等待验收");
  assert.equal((await chat()).activeIds.length, 0);
});
