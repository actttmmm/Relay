import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import {
  releaseReadyBranches,
  executeBranches,
  collectProposals,
} from "../parallel.mjs";
import { data, repo, snapshot, changes, apply } from "../workspace.mjs";
import { plan } from "../schedule.mjs";

test("Independent workers overlap, see pristine copies, and write back only on acceptance", async () => {
  const root = repo();
  const work = path.join(data, "tests", crypto.randomUUID(), "workspace");
  snapshot(root, work, true);
  const steps = plan({
    mode: "多模型",
    text: "创建 a.txt；创建 b.txt",
    write: true,
  });
  assert.equal(steps.length, 2);
  const started = [];
  const barrier = Promise.withResolvers();
  const workDone = executeBranches(steps, work, async (i, dir) => {
    assert.deepEqual(fs.readdirSync(dir), [".git"]);
    assert.ok(steps[i].write);
    started.push(dir);
    fs.writeFileSync(path.join(dir, i ? "b.txt" : "a.txt"), "test");
    await barrier.promise;
    return changes(dir);
  });
  assert.equal(new Set(started).size, 2);
  assert.deepEqual(fs.readdirSync(root), [".git"]);
  barrier.resolve();
  const batch = collectProposals(await workDone);
  assert.deepEqual(
    batch.map((x) => x.name),
    ["a.txt", "b.txt"],
  );
  assert.deepEqual(fs.readdirSync(root), [".git"]);
  apply(root, batch, false);
  assert.equal(fs.readFileSync(path.join(root, "b.txt"), "utf8"), "test");
  apply(root, batch, true);
  assert.deepEqual(fs.readdirSync(root), [".git"]);
});
test("Pinned waiters acquire the released slot in FIFO order, once per release", () => {
  const starts = [];
  const jobs = [0, 1, 2].map((i) => {
    const step = { agent: "codex" };
    return {
      t: { parallel: true, steps: [step] },
      waiting: i ? new Map([[step, () => starts.push(i)]]) : new Map(),
    };
  });
  releaseReadyBranches(jobs);
  assert.deepEqual(starts, []);
  jobs[0].t.steps[0].end = 1;
  releaseReadyBranches(jobs);
  releaseReadyBranches(jobs);
  assert.deepEqual(starts, [1]);
  jobs[1].t.steps[0].end = 2;
  releaseReadyBranches(jobs);
  assert.deepEqual(starts, [1, 2]);
});
