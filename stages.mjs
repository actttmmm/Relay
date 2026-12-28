import { createHash } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { createTwoFilesPatch } from "diff";
import { stageWorkspace, matchesFiles } from "./workspace.mjs";
import { collectProposals } from "./parallel.mjs";
import { compileStages } from "./planner.mjs";
import { t } from "./i18n.mjs";

// A subsequent edit may replace a proposal only along a declared dependency
// path. The before image always remains the original project version.
export function mergeStage(base, files, steps, branches, lineage, authors) {
  const updates = collectProposals(branches);
  const proposed = new Map(files.map((f) => [f.name, f]));
  for (const [i, s] of steps.entries()) {
    const parents = new Set(
      s.dependsOn.flatMap((id) => [id, ...lineage.get(id)]),
    );
    lineage.set(s.node, parents);
    for (const f of branches[i]) {
      const prior = proposed.get(f.name);
      if (
        f.after === null ||
        (prior
          ? prior.after !== f.before ||
            !authors.get(f.name).every((id) => parents.has(id))
          : !matchesFiles(base, [f], "before"))
      )
        throw Error(t("parallelConflict", { name: f.name }));
    }
  }
  for (const f of updates) {
    const prior = proposed.get(f.name);
    authors.set(
      f.name,
      steps
        .filter((_, i) => branches[i].some((x) => x.name === f.name))
        .map((s) => s.node),
    );
    if (!prior) {
      proposed.set(f.name, f);
      continue;
    }
    if (prior.before === f.after) {
      proposed.delete(f.name);
      continue;
    }
    const patch = createTwoFilesPatch(
      f.name,
      f.name,
      prior.before ?? "",
      f.after,
    );
    const lines = patch.split("\n").slice(4);
    proposed.set(f.name, {
      ...prior,
      after: f.after,
      patch,
      plus: lines.filter((x) => x.startsWith("+")).length,
      minus: lines.filter((x) => x.startsWith("-")).length,
    });
  }
  return collectProposals([[...proposed.values()]]);
}

// A node sees a deterministic snapshot made only from its ancestors. Concurrent
// siblings may finish in either order without changing the inputs to a node.
function proposals(base, steps, receipts, target) {
  const lineage = new Map(),
    authors = new Map();
  const subset = target ? new Set(target.dependsOn) : null;
  if (subset)
    for (const s of steps.slice().reverse()) {
      if (subset.has(s.node)) for (const id of s.dependsOn) subset.add(id);
    }
  let files = [];
  const levels = new Map();
  for (const step of steps) {
    if (!receipts.has(step.node) || (subset && !subset.has(step.node)))
      continue;
    if (!levels.has(step.stage)) levels.set(step.stage, []);
    levels.get(step.stage).push(step);
  }
  for (const group of levels.values()) {
    files = mergeStage(
      base,
      files,
      group,
      group.map((s) => receipts.get(s.node).files),
      lineage,
      authors,
    );
  }
  return files;
}

// Recheck descendants after a correction. Only exact input matches can be reused.
export function affectedNodes(steps, seeds) {
  const ids = new Set(seeds);
  if (
    ids.size !== seeds.length ||
    seeds.some((id) => !steps.some((s) => s.node === id))
  )
    throw Error(t("badGraph"));
  // compileStages returns a topological ordering.
  for (const s of steps)
    if (s.dependsOn.some((id) => ids.has(id))) ids.add(s.node);
  return ids;
}

export function checkpointView(task) {
  const cp = task.checkpoint;
  if (!cp) return;
  const review = task.verdict === "changes";
  const fixes = review ? (task.fixes ?? []) : [];
  return {
    resumable: ["已中断", "失败", "权限受阻", "已停止"].includes(task.state),
    saved: cp.done.map((d) => d.node),
    write: cp.write,
    review,
    suggested: fixes.map((x) => x.id),
    needsSelection: review && !fixes.length,
  };
}

export function restartPlan(task, fields) {
  const cp = task.checkpoint,
    view = checkpointView(task);
  if (!view?.resumable || cp.version !== 1)
    throw Error(t("actionUnavailableNow"));
  const selected = fields.nodes ?? view.suggested;
  if (!Array.isArray(selected) || (view.review && !selected.length))
    throw Error(t("chooseRework"));
  const note = fields.note ?? "";
  if (typeof note !== "string" || Buffer.byteLength(note) > 900)
    throw Error(t("badFeedback"));
  const steps = compileStages(cp.planned.tasks, cp.menu).flat();
  const reset = affectedNodes(steps, selected);
  const notes = selected.map((id) => ({
    id,
    reason: note.trim() || task.fixes?.find((x) => x.id === id)?.reason || "",
  }));
  return {
    reset,
    notes,
    steps,
    done: cp.done.filter((d) => !reset.has(d.node)),
  };
}

// Cache only when the inputs visible to the worker are byte-for-byte the
// same. Tool workers also observe file contents from transitive prerequisites.
function inputKey(job, steps, records, s) {
  const sha = createHash("sha256");
  const ancestors = new Set(s.dependsOn);
  for (const prior of steps.slice().reverse()) {
    if (!ancestors.has(prior.node)) continue;
    const record = records.get(prior.node);
    if (!record) throw Error(t("checkpointInvalid"));
    const source = job.t.steps[record.step];
    if (s.dependsOn.includes(prior.node)) {
      const msg = job.c.messages.find(
        (m) => m.task === job.t.id && m.step === record.step,
      );
      if (msg?.node !== prior.node) throw Error(t("checkpointInvalid"));
      sha.update(
        JSON.stringify([
          prior.node,
          msg.text,
          source.warning,
          record.files.map((f) => f.name),
        ]),
      );
    }
    if (!s.textOnly) {
      sha.update(
        JSON.stringify(record.files.map((f) => [f.name, f.before, f.after])),
      );
      for (const id of prior.dependsOn) ancestors.add(id);
    }
  }
  return sha.digest("hex");
}

function invalidate(job, restart) {
  const task = job.t;
  const cp = task.checkpoint;
  const original = new Map(cp.done.map((r) => [r.node, r]));
  const forced = new Set(restart.notes.map((x) => x.id));
  const cache = new Map((cp.cache || []).map((r) => [r.node, r]));
  const nodes = task.plan.filter((s) => s.node);
  for (const s of nodes) {
    if (forced.has(s.node)) cache.delete(s.node);
    else if (restart.reset.has(s.node) && original.has(s.node))
      cache.set(s.node, {
        ...original.get(s.node),
        key: inputKey(job, nodes, original, s),
      });
  }
  cp.cache = [...cache.values()];
  task.reused = task.reused?.filter((id) => !restart.reset.has(id));
  cp.done = restart.done;
  cp.notes = [
    ...(cp.notes || []).filter((x) => !restart.reset.has(x.id)),
    ...restart.notes,
  ];
  delete task.verdict;
  delete task.fixes;
  task.currentStage = 0;
  task.files = [];
}

// Keep at most one in-flight call per channel. Slots shared with other tasks
// are claimed by the server. A branch failure blocks its descendants only.
export async function scheduleReady({
  steps,
  completed,
  start,
  job,
  checkpoint,
  serial = false,
  barrier = false,
}) {
  const pending = new Set(steps.filter((s) => !completed.has(s.node)));
  const live = new Map();
  const errors = [];
  while (pending.size || live.size) {
    if (!job.stop && !job.pause) {
      const level = Math.min(
        ...[...pending, ...live.keys()].map((s) => s.stage),
      );
      const used = new Set([...live.keys()].map((s) => s.agent));
      const ready = [...pending].filter(
        (s) =>
          s.dependsOn.every((id) => completed.has(id)) &&
          (!barrier || s.stage === level),
      );
      for (const s of ready) {
        if (job.stop || job.pause || (serial && live.size)) break;
        if (used.has(s.agent)) continue;
        pending.delete(s);
        used.add(s.agent);
        // Settle even on setup failure, and drain other running workers on stop.
        const run = async () => start(s);
        live.set(
          s,
          run().then(
            () => ({ s }),
            (e) => ({ s, error: e }),
          ),
        );
      }
    }
    if (!live.size) {
      if (job.stop) break;
      if (job.pause) {
        await checkpoint();
        continue;
      }
      break;
    }
    const { s, error } = await Promise.race(live.values());
    live.delete(s);
    if (s.deferred) {
      // A waiter was released by pause before a model call began.
      const next = { ...s, state: "待执行" };
      for (const k of ["end", "deferred", "attempt"]) delete next[k];
      steps[steps.indexOf(s)] = next;
      job.t.plan[job.t.plan.indexOf(s)] = next;
      pending.add(next);
      continue;
    }
    if (error || !completed.has(s.node)) {
      if (error) {
        s.error = error.message;
        s.end = Date.now();
        s.state = job.stop ? "已停止" : "失败";
      }
      errors.push(s.node + " · " + (s.error || s.state));
    }
  }
  if (job.stop) throw Error(t("taskStopped"));
  if (errors.length) throw Error(errors.join("\n"));
  if (pending.size) throw Error(t("badGraph"));
}

export async function runStages({
  job,
  base,
  planned,
  menu,
  perform,
  reserve,
  checkpoint,
  save,
  log,
  initial,
  restart,
  serial = false,
  barrier = false,
}) {
  const { t: task, c } = job;
  if (!task.checkpoint) {
    if (!planned.tasks.length) return;
    compileStages(planned.tasks, menu);
    task.checkpoint = {
      version: 1,
      planned,
      menu,
      done: [],
      notes: [],
      ...initial,
    };
    task.engine = "dag";
    task.stageCount = 0;
    task.revisions = 0;
  }
  const cp = task.checkpoint;
  if (restart) invalidate(job, restart);
  task.serialStages = serial;
  task.scheduler = serial ? "serial" : barrier ? "barrier" : "ready";
  const root = path.dirname(base);
  // Only one automatic repair per task. An additional rejection requires the user.
  for (;;) {
    const stages = compileStages(cp.planned.tasks, cp.menu);
    const receipts = new Map(cp.done.map((r) => [r.node, r]));
    const nodes = stages
      .flat()
      .map((s) =>
        receipts.has(s.node) ? task.steps[receipts.get(s.node).step] : s,
      );
    const reviewer = {
      agent: task.steps[0].agent,
      kind: "finalReview",
      title: "最终审核",
      state: "待执行",
      write: false,
    };
    task.plan = [...nodes, reviewer];
    task.stageCount = stages.length;
    const outputs = new Map();
    function remember(s, record) {
      const message = c.messages.find(
        (m) => m.task === task.id && m.step === record.step,
      );
      if (!message?.text?.trim() || message.node !== s.node)
        throw Error(t("checkpointInvalid"));
      outputs.set(s.node, {
        result: message.text,
        files: record.files.map((f) => f.name),
        warning: s.warning,
      });
    }
    for (const s of nodes)
      if (receipts.has(s.node)) remember(s, receipts.get(s.node));
    task.files = proposals(base, nodes, receipts);
    save();
    const start = async (s) => {
      const cached = cp.cache?.find((x) => x.node === s.node);
      if (cached && cached.key === inputKey(job, nodes, receipts, s)) {
        const prior = task.steps[cached.step];
        const next = new Map(receipts).set(s.node, cached);
        const combined = proposals(base, nodes, next);
        remember(prior, cached);
        receipts.set(s.node, cached);
        cp.done.push(cached);
        cp.cache = cp.cache.filter((x) => x.node !== s.node);
        task.files = combined;
        nodes[nodes.indexOf(s)] = prior;
        task.plan[task.plan.indexOf(s)] = prior;
        task.reused ??= [];
        task.reused.push(prior.node);
        log(t("reusedNode", { node: s.node }));
        save();
        return;
      }
      const folder = fs.mkdtempSync(
        path.join(root, "worker-" + task.steps.length + "-"),
      );
      const dir = path.join(folder, "workspace");
      if (s.textOnly) fs.mkdirSync(dir, { recursive: true });
      else stageWorkspace(base, dir, proposals(base, nodes, receipts, s));
      const evidence = s.dependsOn.map((id) => [
        "Input " + id,
        JSON.stringify(outputs.get(id)),
      ]);
      const correction = cp.notes.find((x) => x.id === s.node)?.reason;
      if (correction) s.correction = correction;
      s.attempt =
        1 + task.steps.filter((x) => x.node === s.node && !x.deferred).length;
      task.currentStage = s.stage;
      const index = reserve([s]);
      // Called inside perform before persisting a successful step. No interval
      // in which SQLite can contain a success without its recoverable outputs.
      await perform(index, dir, evidence, (files) => {
        const record = { node: s.node, step: index, files };
        const next = new Map(receipts).set(s.node, record);
        const combined = proposals(base, nodes, next);
        remember(s, record);
        receipts.set(s.node, record);
        cp.done.push(record);
        if (cp.cache) cp.cache = cp.cache.filter((x) => x.node !== s.node);
        task.files = combined;
      });
    };
    await scheduleReady({
      steps: nodes,
      completed: receipts,
      start,
      job,
      checkpoint,
      serial,
      barrier,
    });
    await checkpoint();
    task.currentStage = "review";
    const dir = path.join(root, "review-" + task.steps.length, "workspace");
    reviewer.textOnly = !task.files.length && nodes.every((s) => s.textOnly);
    if (reviewer.textOnly) fs.mkdirSync(dir, { recursive: true });
    else stageWorkspace(base, dir, task.files);
    const evidence = [["Plan", cp.planned.decision]];
    for (const s of nodes) {
      evidence.push([
        s.node,
        JSON.stringify({
          task: s.assignment,
          agent: s.agent,
          level: s.stage,
          attempt: s.attempt,
          reusedWithSameInputs: task.reused?.includes(s.node),
          startMs: s.start - task.start,
          endMs: s.end - task.start,
          reportedToolCalls: s.toolCalls,
          dependsOn: s.dependsOn,
          ...outputs.get(s.node),
        }),
      ]);
    }
    for (const f of task.files) evidence.push(["Diff", f.patch]);
    reviewer.attempt =
      1 + task.steps.filter((s) => s.kind === "finalReview").length;
    const index = reserve([reviewer]);
    await perform(index, dir, evidence);
    if (job.stop) throw Error(t("taskStopped"));
    if (task.verdict === "pass" && reviewer.state === "已完成") return;
    if (
      task.verdict !== "changes" ||
      !task.fixes?.length ||
      cp.autoUsed ||
      task.full ||
      !cp.autoRepair
    )
      throw Error(reviewer.error || t("reviewRejected"));
    const ids = task.fixes.map((x) => x.id);
    const reset = affectedNodes(nodes, ids);
    cp.autoUsed = true;
    task.revisions++;
    log(t("repairLog", { nodes: [...reset].join(", ") }));
    invalidate(job, {
      reset,
      notes: task.fixes,
      done: cp.done.filter((d) => !reset.has(d.node)),
    });
  }
}
