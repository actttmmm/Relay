import test from "node:test";
import assert from "node:assert/strict";
import {
  scheduleReady,
  affectedNodes,
  checkpointView,
  restartPlan,
  runStages,
} from "../stages.mjs";
import { parseReview, compileStages } from "../planner.mjs";
import { data, repo, snapshot, changes } from "../workspace.mjs";
import fs from "node:fs";
import path from "node:path";

const menu = [
  { agent: "local", types: ["text", "draft"] },
  { agent: "deepseek", types: ["text", "edit", "inspect"] },
];
const node = (id, agent = "local", dependsOn = [], type = "text") => ({
  id,
  agent,
  dependsOn,
  type,
  task: "task " + id,
});
const tasks = [
  node("A", "deepseek"),
  node("B"),
  node("C", "local", ["B"]),
  node("D", "local", ["C"]),
  node("E", "deepseek", ["A", "C"]),
  node("F", "deepseek", ["E"]),
];
const ordered = () => compileStages(tasks, menu).flat();
const flush = () => new Promise((r) => setImmediate(r));

test("B→C→D starts immediately while A is pending; E waits for A and C", async () => {
  const completed = new Set(),
    started = [],
    gates = new Map();
  const job = {};
  const start = async (s) => {
    assert.ok(![...gates.values()].some((x) => x.agent === s.agent));
    started.push(s.node);
    const signal = Promise.withResolvers();
    gates.set(s.node, { agent: s.agent, signal });
    await signal.promise;
    gates.delete(s.node);
    completed.add(s.node);
  };
  const done = scheduleReady({ steps: ordered(), completed, start, job });
  const release = async (id) => {
    gates.get(id).signal.resolve();
    await flush();
  };
  assert.deepEqual(started, ["A", "B"]);
  await release("B");
  assert.deepEqual(started, ["A", "B", "C"]);
  await release("C");
  assert.deepEqual(started, ["A", "B", "C", "D"]);
  await release("A");
  assert.deepEqual(started, ["A", "B", "C", "D", "E"]);
  await release("E");
  assert.equal(started.at(-1), "F");
  await release("F");
  await release("D");
  await done;
  assert.equal(completed.size, 6);
});
test("A failed node blocks only its descendants and no final review is launched", async () => {
  const completed = new Set(),
    started = [];
  await assert.rejects(
    scheduleReady({
      steps: ordered(),
      completed,
      job: {},
      start: async (s) => {
        started.push(s.node);
        if (s.node === "A") throw Error("offline");
        completed.add(s.node);
      },
    }),
    /offline/,
  );
  assert.deepEqual(started, ["A", "B", "C", "D"]);
});
test("Review directives have known unique ids; rework invalidates the transitive closure", () => {
  const ids = tasks.map((x) => x.id);
  const review = (repairs) =>
    parseReview(
      JSON.stringify({ verdict: "changes", report: "problem", repairs }),
      ids,
    );
  const b = { id: "B", reason: "bad" };
  for (const r of [
    [{ id: "X", reason: "??" }],
    [b, b],
    [{ ...b, write: true }],
    [{ id: "B", reason: "" }],
  ])
    assert.throws(() => review(r));
  assert.throws(() =>
    parseReview(
      JSON.stringify({ verdict: "pass", report: "ok", repairs: [b] }),
      ids,
    ),
  );
  assert.deepEqual([...affectedNodes(ordered(), ["A"])], ["A", "E", "F"]);
  const task = {
    state: "失败",
    verdict: "changes",
    fixes: review([b]).repairs,
    checkpoint: {
      version: 1,
      planned: { tasks },
      menu,
      done: ids.map((node) => ({ node })),
    },
  };
  assert.deepEqual(restartPlan(task, {}).done, [{ node: "A" }]);
  assert.throws(() => restartPlan(task, { nodes: ["X"] }));
  assert.throws(() => restartPlan(task, { nodes: [] }));
  assert.throws(() => restartPlan(task, { note: "x".repeat(901) }));
  task.state = "已应用";
  assert.equal(checkpointView(task).resumable, false);
  assert.throws(() => restartPlan(task, {}));
});
async function graphRun({
  spec = tasks,
  output,
  review,
  allow = true,
  job,
  prepare,
}) {
  const base = path.join(data, "tests", crypto.randomUUID(), "workspace");
  snapshot(repo(), base, true);
  const calls = [];
  job ??= {
    t: {
      id: "fixture",
      steps: [{ agent: "codex", kind: "planner" }],
      files: [],
      start: Date.now(),
    },
    c: { messages: [] },
  };
  const { t, c } = job;
  const restart = prepare?.(t);
  t.state = "执行中";
  try {
    await runStages({
      job,
      base,
      planned: { decision: "test", tasks: spec },
      menu,
      initial: { autoRepair: allow },
      restart,
      checkpoint: async () => {},
      save() {},
      log() {},
      reserve(steps) {
        return t.steps.push(...steps) - 1;
      },
      async perform(i, dir, evidence, record) {
        const s = t.steps[i];
        s.start = Date.now();
        calls.push(s.node || "review");
        if (s.kind === "finalReview") {
          const result = review(s, dir, evidence);
          t.verdict = result.verdict;
          t.fixes = result.repairs;
          s.state = t.verdict === "pass" ? "已完成" : "失败";
        } else {
          const text = output(s, dir, evidence);
          c.messages.push({ task: t.id, step: i, node: s.node, text });
          record(s.write ? changes(dir) : []);
          s.state = "已完成";
        }
        s.end = Date.now();
      },
    });
    t.state = "已完成";
  } catch (e) {
    t.state = "失败";
    t.error = e.message;
  }
  return { job, calls };
}
const reject = (id) => ({
  verdict: "changes",
  repairs: [{ id, reason: "please fix " + id }],
});
const pass = { verdict: "pass" };
test("Unchanged C result reuses D, E and F without calls. A stays intact", async () => {
  const { job, calls } = await graphRun({
    output: (s) => {
      if (s.node === "B" && s.attempt > 1) {
        assert.match(s.correction, /please fix B/);
        return "corrected";
      }
      return s.node;
    },
    review: (s) => (s.attempt === 1 ? reject("B") : pass),
  });
  assert.equal(job.t.state, "已完成", job.t.error);
  assert.deepEqual(calls.slice(6), ["review", "B", "C", "review"]);
  assert.deepEqual(job.t.reused, ["D", "E", "F"]);
});
test("Changed bytes flow through a tool chain even when result text stays identical", async () => {
  const spec = [
    node("A", "deepseek", [], "edit"),
    node("B", "local"),
    node("C", "deepseek", ["A"], "inspect"),
    node("D", "deepseek", ["C"], "inspect"),
  ];
  const { job, calls } = await graphRun({
    spec,
    output(s, dir) {
      if (s.node === "A")
        fs.writeFileSync(path.join(dir, "code.txt"), String(s.attempt));
      if (["C", "D"].includes(s.node))
        assert.equal(
          fs.readFileSync(path.join(dir, "code.txt"), "utf8"),
          String(s.attempt),
        );
      return "same";
    },
    review: (s) => (s.attempt === 1 ? reject("A") : pass),
  });
  assert.equal(job.t.state, "已完成", job.t.error);
  assert.deepEqual(calls.slice(5), ["A", "C", "D", "review"]);
  assert.equal(job.t.files[0].after, "2");
});
test("Independent tools cannot see unrelated earlier file changes", async () => {
  const spec = [
    node("A", "deepseek", [], "edit"),
    node("B"),
    node("C", "deepseek", ["B"], "inspect"),
  ];
  const { job } = await graphRun({
    spec,
    output(s, dir) {
      if (s.node === "A")
        fs.writeFileSync(path.join(dir, "not-input.txt"), "text");
      if (s.node === "C")
        assert.equal(fs.existsSync(path.join(dir, "not-input.txt")), false);
      return s.node;
    },
    review: (_s, dir) => {
      assert.ok(fs.existsSync(path.join(dir, "not-input.txt")));
      return pass;
    },
  });
  assert.equal(job.t.state, "已完成", job.t.error);
});
test("No loop after repeated rejection. Manual repair retains plan and unrelated branches", async () => {
  for (const allow of [true, false]) {
    const { job, calls } = await graphRun({
      allow,
      output: (s) => s.node + s.attempt,
      review: () => reject("E"),
    });
    assert.equal(job.t.state, "失败");
    assert.equal(calls.filter((x) => x === "review").length, allow ? 2 : 1);
    const manual = await graphRun({
      job: JSON.parse(JSON.stringify(job)),
      prepare: (t) => restartPlan(t, { nodes: ["E"], note: "manual fix" }),
      output: (s) => {
        if (s.node === "E") assert.equal(s.correction, "manual fix");
        return "updated";
      },
      review: () => pass,
    });
    assert.equal(manual.job.t.state, "已完成", manual.job.t.error);
    assert.deepEqual(manual.calls, ["E", "F", "review"]);
  }
});

test("Virtual worker clock compares the same six durations with and without a barrier", async () => {
  // Simulated work, not a measurement of the CLIs. Drive the production
  // scheduler with a deterministic completion queue to isolate waiting time.
  async function run(options) {
    const minutes = { A: 20, B: 4, C: 10, D: 5, E: 10, F: 5 };
    const completed = new Set(),
      events = [];
    let time = 0;
    const result = scheduleReady({
      ...options,
      job: {},
      steps: ordered(),
      completed,
      async start(s) {
        const gate = Promise.withResolvers();
        events.push({ at: time + minutes[s.node], gate });
        await gate.promise;
        completed.add(s.node);
      },
    });
    while (events.length) {
      const next = events.sort((a, b) => a.at - b.at).shift();
      time = next.at;
      next.gate.resolve();
      await flush();
    }
    await result;
    assert.equal(completed.size, 6);
    return time;
  }
  assert.equal(await run({ serial: true }), 54);
  assert.equal(await run({ barrier: true }), 45);
  assert.equal(await run({}), 35);
});
test("Pause releases a busy channel, waits for live branches and only then allows new work", async () => {
  const steps = ordered(),
    completed = new Set(),
    calls = [];
  const job = { t: { plan: steps.slice() } };
  const paused = Promise.withResolvers(),
    running = Promise.withResolvers(),
    resume = Promise.withResolvers();
  const done = scheduleReady({
    job,
    steps,
    completed,
    async checkpoint() {
      paused.resolve();
      await resume.promise;
      job.pause = false;
    },
    async start(s) {
      if (s.node === "A") await running.promise;
      if (s.node === "B" && !job.pause && !completed.has("A")) {
        job.pause = true;
        s.deferred = true;
        return;
      }
      calls.push(s.node);
      completed.add(s.node);
    },
  });
  await flush();
  assert.deepEqual(calls, []);
  running.resolve();
  await paused.promise;
  assert.deepEqual(calls, ["A"]);
  resume.resolve();
  await done;
  assert.equal(calls.length, 6);
  assert.equal(completed.size, 6);
  assert.equal(job.t.plan[1].deferred, undefined);
});
test("A failed final review can be retried alone. No automatic rework in full access", async () => {
  const { job, calls } = await graphRun({
    output: (s) => s.node,
    review: () => {
      throw Error("review offline");
    },
  });
  assert.equal(job.t.state, "失败");
  assert.equal(calls.length, 7);
  assert.equal(checkpointView(job.t).saved.length, 6);
  const manual = await graphRun({
    job: JSON.parse(JSON.stringify(job)),
    prepare: (t) => restartPlan(t, {}),
    review: () => pass,
  });
  assert.equal(manual.job.t.state, "已完成");
  assert.deepEqual(manual.calls, ["review"]);
  const full = await graphRun({
    job: {
      t: {
        id: "full",
        full: true,
        steps: [{ agent: "codex", kind: "planner" }],
        files: [],
        start: Date.now(),
      },
      c: { messages: [] },
    },
    output: (s) => s.node,
    review: () => reject("E"),
  });
  assert.equal(full.job.t.state, "失败");
  assert.equal(full.job.t.revisions, 0);
  assert.equal(full.calls.length, 7);
});
