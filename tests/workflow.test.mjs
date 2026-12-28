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
    /at least two/i,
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
            'export const stageWorkspace=snapshot, snapshotTree=()=>"test-tree"; export function snapshot(_,cwd){fs.mkdirSync(cwd,{recursive:true});return "fixture"}',
        };
      return next(url, ctx);
    },
  });
  t.after(() => hook.deregister());
  const calls = [];
  for (const [agent, adapter] of Object.entries(agents)) {
    t.mock.method(adapter, "detect", () => {
      return adapter.status;
    });
    if (adapter.details) t.mock.method(adapter, "details", async () => {});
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
  assert.deepEqual((await api()).settings.agentOrder, []);
  assert.deepEqual((await api()).status, {});
  await assert.rejects(send("单模型", "未添加"), /agent/i);
  const add = (entry) => action("addAgent", { entry });
  const web = await add({
    kind: "web",
    name: "链接",
    url: "https://example.invalid",
  });
  await action("agentOrder", { order: [web.id, "codex"] });
  assert.deepEqual((await api()).settings.agentOrder, []);
  await action("removeAgent", web);
  const entry = {
    kind: "api",
    name: "模型",
    url: "https://example.invalid/v1",
    model: "demo",
  };
  const model = await add(entry);
  assert.equal((await api()).status[model.id].ok, false);
  await assert.rejects(
    send("单模型", "测试", { target: model.id, write: false }),
    /API key/i,
  );
  await action("apiKey", { ...model, key: "fixture-not-a-secret" });
  assert.equal(
    JSON.stringify(await api()).includes("fixture-not-a-secret"),
    false,
  );
  await assert.rejects(
    send("单模型", "测试", { target: model.id }),
    /read-only/i,
  );
  await action("removeAgent", model);
  assert.deepEqual((await api()).settings.agentOrder, []);
  for (const id of ["codex", "agy", "deepseek", "local"])
    await add({ kind: "account", id });
  await assert.rejects(
    add({ kind: "account", id: "local" }),
    /not been added/i,
  );
  await action("removeAgent", { id: "local" });
  await action("agentOrder", { order: ["codex", "agy", "deepseek", "local"] });
  assert.deepEqual((await api()).settings.agentOrder, [
    "codex",
    "agy",
    "deepseek",
  ]);
  await add({ kind: "account", id: "local" });
  const group = await send("群聊", "一起执行");
  assert.equal(calls.length, 4);
  await assert.rejects(
    action("removeAgent", { id: "codex" }),
    /Wait for active tasks/i,
  );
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
  assert.match(calls.at(-1).o.prompt, /User request: 等待可开发的执行者$/);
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
  assert.match(calls.at(-1).o.prompt, /User request: E$/);
  calls.at(-1).finish();
  await flush();
  assert.equal(calls.at(-1).o.full, false);
  assert.match(calls.at(-1).o.prompt, /User request: D$/);
  calls.at(-1).finish();
  await flush();
  await send("自动调度", "修复代码", { full: true });
  assert.equal(calls.at(-1).o.full, true);
  calls.at(-1).finish();
  await flush();
  for (const mode of ["自动调度", "多模型", "auto", "multi"]) {
    const start = calls.length;
    await send(mode, "创建 ledger.js；创建 view.js", { routing: "rules" });
    const pair = calls.slice(start);
    assert.equal(pair.length, 2);
    assert.ok(pair.every((x) => x.o.write));
    assert.notEqual(pair[0].o.cwd, pair[1].o.cwd);
    assert.ok(pair[0].o.prompt.endsWith("创建 ledger.js"));
    assert.ok(pair[1].o.prompt.endsWith("创建 view.js"));
    assert.equal((await chat()).tasks[0].parallel, true);
    pair.forEach((x) => x.finish());
    await flush();
  }
  for (const cancel of [false, true]) {
    await send("多模型", "@codex 创建 busy.js");
    const busy = calls.at(-1),
      count = calls.length;
    const batch = await send(
      "自动调度",
      "@codex 创建 next.js；@agy 创建 now.js",
    );
    assert.ok(batch.tid);
    assert.equal(calls.length, count + 1);
    assert.equal(calls.at(-1).agent, "agy");
    if (cancel) await action("stop", batch);
    else calls.at(-1).finish();
    await flush();
    busy.finish();
    await flush();
    assert.equal(calls.length, count + (cancel ? 1 : 2));
    if (!cancel) {
      assert.equal(calls.at(-1).agent, "codex");
      assert.ok(calls.at(-1).o.prompt.endsWith("@codex 创建 next.js"));
      calls.at(-1).finish();
      await flush();
    }
    assert.equal((await chat()).activeIds.length, 0);
  }
  const configured = {
    ...(await api()).settings,
    planner: "codex",
    workers: ["local", "deepseek"],
  };
  await action("settings", { settings: configured });
  await assert.rejects(
    action("settings", { settings: { ...configured, planner: "local" } }),
  );
  const routeStart = calls.length;
  await send("auto", "original-planner-only", {
    write: false,
    files: [
      {
        type: "text/plain",
        name: "private.txt",
        data: Buffer.from("not-in-worker").toString("base64"),
      },
    ],
  });
  assert.equal(calls.length, routeStart + 1);
  const lead = calls.at(-1);
  assert.equal(lead.agent, "codex");
  assert.equal(lead.o.write, false);
  assert.match(lead.o.prompt, /not-in-worker/);
  lead.finish(
    JSON.stringify({
      decision: "reasoning result",
      tasks: [
        { id: "A", agent: "local", dependsOn: [], type: "text", task: "alpha" },
        {
          id: "B",
          agent: "deepseek",
          dependsOn: [],
          type: "text",
          task: "beta",
        },
        {
          id: "C",
          agent: "deepseek",
          dependsOn: ["A"],
          type: "text",
          task: "use A",
        },
        {
          id: "D",
          agent: "local",
          dependsOn: ["B"],
          type: "text",
          task: "use B",
        },
      ],
    }),
  );
  await flush();
  const pair = calls.slice(routeStart + 1);
  assert.deepEqual(
    pair.map((x) => x.agent),
    ["local", "deepseek"],
  );
  assert.notEqual(pair[0].o.cwd, pair[1].o.cwd);
  assert.ok(
    pair.every(
      (x) =>
        !x.o.write &&
        !x.o.full &&
        !/original-planner-only|not-in-worker|busy.js/.test(x.o.prompt),
    ),
  );
  assert.ok(pair[0].o.prompt.endsWith("alpha"));
  assert.ok(pair[1].o.prompt.endsWith("beta"));
  const tid = (await chat()).tasks[0].id;
  pair[0].finish("resultAlpha");
  await flush();
  assert.equal(calls.length, routeStart + 3);
  await action("pause", { tid });
  pair[1].finish("resultBeta");
  await flush();
  assert.equal((await chat()).tasks[0].state, "已暂停");
  await action("resume", { tid });
  await flush();
  const nextPair = calls.slice(routeStart + 3);
  assert.equal(nextPair.length, 2);
  assert.match(nextPair[0].o.prompt, /resultAlpha/);
  assert.doesNotMatch(nextPair[0].o.prompt, /resultBeta/);
  assert.match(nextPair[1].o.prompt, /resultBeta/);
  assert.doesNotMatch(nextPair[1].o.prompt, /resultAlpha/);
  nextPair.forEach((x) => x.finish("second stage"));
  await flush();
  const final = calls.at(-1);
  assert.equal(final.agent, "codex");
  assert.equal(final.o.write, false);
  assert.match(final.o.prompt, /second stage/);
  assert.match(final.o.prompt, /original-planner-only/);
  final.finish(JSON.stringify({ verdict: "pass", report: "verified" }));
  await flush();
  assert.equal((await chat()).tasks[0].state, "已完成");
  assert.equal((await chat()).messages.at(-6).text, "reasoning result");
  const canceled = await send("auto", "cancel me", { write: false });
  await action("stop", canceled);
  await flush();
  assert.equal((await chat()).tasks[0].state, "已停止");
  await send("auto", "unsafe", { write: false });
  calls.at(-1).finish(
    JSON.stringify({
      decision: "bad",
      tasks: [{ type: "edit", task: "change" }],
    }),
  );
  await flush();
  assert.equal((await chat()).tasks[0].state, "失败");
  assert.equal(calls.length, routeStart + 8);
  const testPlan = JSON.stringify({
    decision: "steps",
    tasks: [
      { id: "A", type: "text", agent: "local", task: "A", dependsOn: [] },
      { id: "B", type: "text", agent: "local", task: "B", dependsOn: [] },
      {
        id: "C",
        type: "draft",
        agent: "local",
        file: "final.txt",
        task: "C",
        dependsOn: ["A", "B"],
      },
    ],
  });
  for (const scenario of ["stop", "reject", "invalid", "error"]) {
    const first = calls.length;
    const job = await send("auto", "create final.txt");
    calls.at(-1).finish(testPlan);
    await flush();
    assert.equal(calls.length, first + 2);
    if (scenario === "stop") {
      await action("stop", job);
      await flush();
      assert.equal((await chat()).tasks[0].state, "已停止");
      assert.equal(calls.length, first + 2);
      continue;
    }
    calls.at(-1).finish("first");
    await flush();
    assert.equal(calls.length, first + 3);
    calls.at(-1).finish("second");
    await flush();
    assert.equal(calls.length, first + 4);
    calls.at(-1).finish(scenario === "error" ? "\0" : "file");
    await flush();
    if (scenario === "error") assert.equal(calls.length, first + 4);
    else {
      assert.equal(calls.length, first + 5);
      assert.match(calls.at(-1).o.prompt, /final.txt/);
      calls
        .at(-1)
        .finish(
          scenario === "invalid"
            ? "ok"
            : JSON.stringify({ verdict: "changes", report: "wrong" }),
        );
      await flush();
    }
    const failed = (await chat()).tasks[0];
    assert.equal(failed.state, "失败");
    await assert.rejects(
      action("apply", { tid: failed.id, confirm: true }),
      /unavailable|cannot|not available/i,
    );
    assert.equal((await chat()).activeIds.length, 0);
  }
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
