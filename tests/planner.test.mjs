import test from "node:test";
import assert from "node:assert/strict";
import {
  dispatchPlan,
  parsePlan,
  allocate,
  draftProposal,
} from "../planner.mjs";
import { waitForSlot } from "../parallel.mjs";
import { repo, apply, data } from "../workspace.mjs";
import fs from "node:fs";
import path from "node:path";

const status = Object.fromEntries(
  ["codex", "agy", "deepseek", "local", "api_x"].map((a) => [a, { ok: true }]),
);
const input = { mode: "auto", text: "需要制定方案并交付说明" };
const route = (o = {}, settings = {}, available = status, busy = []) =>
  dispatchPlan({ ...input, ...o }, settings, available, new Set(busy));
const task = (type, task, file) => ({ type, task, file });
const assign = (tasks, settings = {}, busy = []) =>
  allocate(tasks, "codex", settings, status, new Set(busy));

test("Planning uses an eligible strong CLI, honors pin, reserve, explicit routing and local fast path", () => {
  assert.equal(route()[0].kind, "planner");
  assert.equal(route()[0].agent, "codex");
  assert.equal(route({ write: true })[0].write, false);
  assert.equal(route({}, { planner: "agy" })[0].agent, "agy");
  const low = {
    ...status,
    codex: { ok: true, quotaAt: Date.now(), windows: [{ remaining: 4 }] },
  };
  assert.equal(route({}, {}, low)[0].agent, "agy");
  assert.throws(() =>
    route({}, { planner: "codex", reserve: { codex: 5 } }, low),
  );
  assert.equal(route({ text: "翻译 hello" })[0].agent, "local");
  assert.equal(route({ text: "翻译 hello，同时分析架构" })[0].kind, "planner");
  for (const o of [
    { parallel: false },
    { parallel: true },
    { full: true, write: true },
    { routing: "rules" },
    { text: "@agy 设计" },
    { text: "@全部 设计" },
    { files: [{ type: "image/png" }] },
  ])
    assert.ok(route(o).every((s) => s.kind !== "planner"));
});

test("Workers prefer local and lightweight agents, spread execution, enforce explicit allowlists and reserve tool slots", () => {
  const ts = [task("text", "a"), task("edit", "b"), task("inspect", "c")];
  const branches = assign(ts);
  assert.equal(branches.length, 3);
  assert.ok(branches.every((s) => s.agent !== "codex"));
  assert.equal(branches.find((s) => s.agent === "local").assignment, "a");
  assert.equal(branches.find((s) => s.write).agent, "deepseek");
  assert.equal(assign([ts[0]], {}, ["local"])[0].agent, "deepseek");
  assert.throws(() => assign(ts, { workers: ["local"] }));
  assert.throws(() =>
    assign(ts, {
      workers: ["codex", "api_x"],
      agentOrder: Object.keys(status),
    }),
  );
  assert.equal(
    assign([ts[0], task("text", "second")], { save: true }).length,
    1,
  );
  assert.equal(assign([task("text", "长".repeat(1000))])[0].agent, "deepseek");
});

test("Plan parsing rejects unsafe shapes, edits in read-only, repeated scopes and unrequested paths", () => {
  const parse = (tasks, write = false) =>
    parsePlan(JSON.stringify({ decision: "方案", tasks }), {
      text: "新建 log.txt 和 note.md",
      write,
    });
  assert.equal(parse([]).tasks.length, 0);
  assert.throws(() => parsePlan("not json", {}));
  assert.throws(() => parse([task("edit", "change")]));
  assert.throws(() => parse([{ type: "text", task: "a", full: true }]));
  assert.throws(() => parse([task("text", "a"), task("text", "a")]));
  for (const name of [
    "../log.txt",
    "dir/log.txt",
    "other.md",
    "CON.txt",
    ".env",
    "a.cmd",
  ])
    assert.throws(() => parse([task("draft", "a", name)], true));
  const { tasks } = parse(
    [task("draft", "a", "log.txt"), task("draft", "b", "note.md")],
    true,
  );
  assert.equal(assign(tasks)[0].agent, "local");
  assert.equal(assign(tasks).length, 2);
  assert.throws(() => assign(tasks, { workers: ["local"] }));
});

test("Draft is data only until accepted, cannot overwrite existing work, rejects invalid JSON", () => {
  const root = repo();
  assert.ok(root.startsWith(data));
  const f = draftProposal("note.md", "hello");
  assert.throws(() => draftProposal("thing.json", "hello"));
  assert.throws(() => draftProposal("../note.md", "hello"));
  const target = path.join(root, f.name);
  assert.equal(fs.existsSync(target), false);
  apply(root, [f], false);
  assert.equal(fs.readFileSync(target, "utf8"), "hello");
  assert.throws(() => apply(root, [f], false));
});
test("Quota reserves reject planned workers even in a manual pool", () => {
  const info = {
    ...status,
    agy: {
      ok: true,
      quotaAt: Date.now(),
      quota: "Gemini Models\tRemaining\t4%",
    },
  };
  assert.throws(() =>
    allocate(
      [task("edit", "test")],
      "codex",
      { workers: ["agy"], reserve: { agy: 5 } },
      info,
      new Set(),
    ),
  );
});
test("A queued branch expires without a new model call and never wakes twice", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const job = { waiting: new Map() },
    step = {};
  const wait = waitForSlot(job, step);
  t.mock.timers.tick(3600001);
  assert.equal(await wait, false);
  assert.equal(job.waiting.size, 0);
  assert.equal(step.state, "失败");
  const running = {};
  const acquired = waitForSlot(job, running);
  job.waiting.get(running)();
  t.mock.timers.tick(3600001);
  assert.equal(await acquired, true);
  assert.equal(running.error, undefined);
});
