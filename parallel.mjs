import fs from "node:fs";
import path from "node:path";
import { t } from "./i18n.mjs";

// A busy pinned agent waits independently. Claim slots synchronously before
// resolving promises so two waiting jobs can never take the same slot.
export function releaseReadyBranches(jobs) {
  const used = new Set();
  for (const job of jobs)
    for (const s of job.t.steps) {
      if (!job.t.parallel || (!s.end && !job.waiting.has(s))) used.add(s.agent);
    }
  for (const job of jobs)
    for (const [s, wake] of job.waiting) {
      if (!wake || job.stop || used.has(s.agent)) continue;
      used.add(s.agent);
      job.waiting.delete(s);
      wake();
    }
}

// Waiting for a model slot is separate from waiting for user approval.
export function waitForSlot(job, step) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (job.waiting.delete(step)) {
        step.error = t("slotTimeout");
        step.state = "失败";
        step.end = Date.now();
        resolve(false);
      }
    }, 60 * 60000);
    timer.unref();
    job.waiting.set(step, () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

// Freeze every copy before starting the first worker. Never clone live edits.
export async function executeBranches(steps, cwd, perform, serial = false) {
  const dirs = steps.map((_, i) => {
    if (steps[i].textOnly) {
      const empty = path.join(path.dirname(cwd), "text-" + i);
      fs.mkdirSync(empty);
      return empty;
    }
    if (!i) return cwd;
    const dest = path.join(path.dirname(cwd), "branch-" + i);
    fs.cpSync(cwd, dest, { recursive: true, errorOnExist: true, force: false });
    return dest;
  });
  // Optional single-machine control run with identical frozen copies.
  if (serial) {
    const branches = [];
    for (const [i, dir] of dirs.entries())
      branches.push((await perform(i, dir)) || []);
    return branches;
  }
  const results = await Promise.allSettled(
    dirs.map((dir, i) => perform(i, dir)),
  );
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
  return results.map((r) => r.value || []);
}

// Changes are proposals, never writes into the source project. Reject ambiguous
// targets as a batch, including case aliases and a file shadowing a directory.
export function collectProposals(branches) {
  const files = new Map(),
    parents = new Set();
  for (const batch of branches)
    for (const f of batch) {
      const key = f.name.normalize("NFC").toLowerCase();
      const prior = files.get(key);
      if (
        prior &&
        prior.name === f.name &&
        prior.before === f.before &&
        prior.after === f.after
      )
        continue;
      const paths = key.split("/");
      const dirs = paths
        .slice(1)
        .map((_, i) => paths.slice(0, i + 1).join("/"));
      if (prior || parents.has(key) || dirs.some((p) => files.has(p)))
        throw Error(t("parallelConflict", { name: f.name }));
      dirs.forEach((p) => parents.add(p));
      files.set(key, f);
      if (files.size > 100) throw Error(t("tooManyChangedFiles"));
    }
  return [...files.values()];
}
