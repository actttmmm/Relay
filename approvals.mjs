import { capabilities } from "./catalog.mjs";
import { t } from "./i18n.mjs";

// Only the live server can answer a pending RPC. Never persist blanket consent.
export class Approvals {
  pending = new Map();
  constructor(save) {
    this.save = save;
  }
  view() {
    return [...this.pending.values()].map((x) => x.info);
  }
  ask(job, run, step, detail) {
    if (job.stop || run.timed || run.finished) return Promise.resolve(false);
    job.t.toolRequests = (job.t.toolRequests || 0) + 1;
    if (job.t.full && step.write) {
      run.log(t("logFullApproval", { kind: detail.kind }));
      return Promise.resolve(true);
    }
    if (detail.access === "read" && !detail.sensitive) {
      run.log(t("logReadOnlySandbox", { kind: detail.kind }));
      return Promise.resolve(true);
    }
    const info = {
      id: crypto.randomUUID(),
      tid: job.t.id,
      cid: job.c.id,
      project: job.p.name,
      agent: step.agent,
      write: step.write,
      kind: detail.kind,
      type: detail.type || "",
      sensitive: !!detail.sensitive,
      edit: detail.access === "edit" && step.write && !detail.sensitive,
      canUpgrade:
        !!step.write &&
        capabilities(step.agent).full &&
        !job.t.full &&
        !(job.t.plan??job.t.steps)?.some((s) => s.write && !capabilities(s.agent).full),
      detail: detail.detail || "",
      reason: detail.reason,
      cwd: detail.cwd || run.cwd,
      time: Date.now(),
    };
    const key = JSON.stringify([
      job.t.id,
      info.agent,
      info.write,
      info.cwd,
      info.kind,
      info.detail,
      info.reason,
    ]);
    job.grants ??= new Set();
    const scope = info.edit
      ? JSON.stringify([job.t.id, info.agent, info.cwd, "edit"])
      : null;
    if (
      !info.sensitive &&
      (job.grants.has(key) || (scope && job.grants.has(scope)))
    ) {
      run.log(t("logTaskGranted", { kind: info.kind }));
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      step.state = "等待审批";
      const settle = (choice) => {
        if (!this.pending.delete(info.id)) return;
        const yes = choice === "once";
        if (
          ![...this.pending.values()].some((x) => x.run === run) &&
          step.state === "等待审批"
        )
          step.state = "执行中";
        run.log((yes ? t("logAllowed") : t("logDenied")) + " · " + info.kind);
        this.save();
        resolve(yes);
      };
      this.pending.set(info.id, { info, run, settle, job, scope, key });
      run.log(t("logWaitingApproval", { kind: info.kind }));
      this.save();
    });
  }
  answer({ id, tid, choice }) {
    const entry = this.pending.get(id);
    if (
      !entry ||
      entry.info.tid !== tid ||
      !["once", "task", "deny", "edits"].includes(choice) ||
      (choice === "task" && entry.info.sensitive) ||
      (choice === "edits" && !entry.scope)
    )
      throw Error(t("approvalExpired"));
    entry.job.t.approvalActions = (entry.job.t.approvalActions || 0) + 1;
    if (choice === "edits" || choice === "task") {
      const field = choice === "edits" ? "scope" : "key";
      entry.job.grants.add(entry[field]);
      for (const x of this.pending.values())
        if (
          x.job === entry.job &&
          !x.info.sensitive &&
          x[field] === entry[field]
        )
          x.settle("once");
    } else entry.settle(choice);
  }
  enableFull(job) {
    job.t.full = true;
    if (
      Array.from(this.pending.values()).some(
        (x) => x.job === job && x.info.write,
      )
    )
      job.t.approvalActions = (job.t.approvalActions || 0) + 1;
    for (const x of this.pending.values())
      if (x.job === job && x.info.write) x.settle("once");
  }
  answerBatch({ items, choice }) {
    if (
      !Array.isArray(items) ||
      !items.length ||
      !["once", "deny"].includes(choice) ||
      new Set(items.map((v) => v.id)).size !== items.length
    )
      throw Error(t("approvalBatchInvalid"));
    const entries = items.map(({ id, tid }) => {
      const x = this.pending.get(id);
      if (!x || x.info.tid !== tid) throw Error(t("approvalBatchChanged"));
      return x;
    });
    for (const job of new Set(entries.map((x) => x.job)))
      job.t.approvalActions = (job.t.approvalActions || 0) + 1;
    for (const x of entries) x.settle(choice);
  }
  cancel(run) {
    for (const entry of this.pending.values())
      if (entry.run === run) entry.settle("deny");
  }
}
