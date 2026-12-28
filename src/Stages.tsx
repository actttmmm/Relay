import { Lang, t, routeLabel, agentShortLabel } from "./i18n";
export function assignmentList(task: any) {
  return task?.plan ?? task?.steps.slice(1) ?? [];
}
export function stageName(lang: Lang, n: number) {
  return lang === "zh-CN" ? "阶段 " + n : "Stage " + n;
}
export function progressLabel(lang: Lang, task: any) {
  if (!task.stageCount)
    return task.parallel && task.steps.length > 1
      ? t(lang, "parallelPrefix")
      : "";
  if (task.currentStage === "review")
    return (lang === "zh-CN" ? "终审" : "Review") + " · ";
  if (task.engine === "dag") {
    const workers = task.plan.filter((s: any) => s.node);
    const done = workers.filter((s: any) => s.state === "已完成").length;
    return (
      (lang === "zh-CN" ? "任务 " : "Tasks ") +
      done +
      "/" +
      workers.length +
      " · "
    );
  }
  return task.currentStage
    ? stageName(lang, task.currentStage) + "/" + task.stageCount + " · "
    : "";
}
// Sweep real call intervals across levels, retries and restarts. Gaps while
// the service was offline don't count as execution time.
function timing(steps: any[], end: number) {
  const events = steps
    .filter((s) => s.start)
    .flatMap((s) => [
      [s.start, 1],
      [s.end || end || Date.now(), -1],
    ]);
  let current = 0,
    peak = 0,
    previous = 0,
    elapsed = 0;
  for (const [time, change] of events.sort(
    (a, b) => a[0] - b[0] || a[1] - b[1],
  )) {
    if (current > 0) elapsed += time - previous;
    current += change;
    previous = time;
    peak = Math.max(peak, current);
  }
  return { elapsed, peak };
}
export function StageStats({
  lang,
  task,
  usage,
  onGraph,
}: {
  lang: Lang;
  task: any;
  usage: any[];
  onGraph: () => void;
}) {
  const zh = lang === "zh-CN";
  const duration = (ms: number) => (ms / 1000).toFixed(2) + (zh ? " 秒" : "s");
  const dynamic = task.engine === "dag";
  const workers = task.steps.filter((s: any) => s.node && s.start && !s.lost);
  const { elapsed, peak } = timing(workers, task.end);
  const done = task.plan.filter(
    (s: any) => s.node && s.state === "已完成",
  ).length;
  const calls = usage.filter((u) => u.task === task.id);
  const measured = calls.filter(
    (u) =>
      Number.isFinite(u.tokens?.input_tokens) &&
      Number.isFinite(u.tokens?.output_tokens),
  );
  const sum = measured.reduce(
    (total, u) => total + u.tokens.input_tokens + u.tokens.output_tokens,
    0,
  );
  const rows = Array.from({ length: task.stageCount }, (_, i) => {
    const steps = task.plan.filter((s: any) => s.stage === i + 1);
    const { peak } = timing(steps, task.end);
    return (
      <span key={i}>
        {stageName(lang, i + 1)} ·{" "}
        {steps.filter((s: any) => s.state === "已完成").length}/{steps.length}
        {peak > 1 && (
          <b>
            {" "}
            {peak}
            {zh ? " 路并行" : " concurrent"}
          </b>
        )}
      </span>
    );
  });
  return (
    <div className="stageStats">
      {dynamic ? (
        <>
          <div>
            <span>
              {task.scheduler === "barrier"
                ? zh
                  ? "分层对照"
                  : "Barrier control"
                : task.scheduler === "serial"
                  ? zh
                    ? "串行对照"
                    : "Serial control"
                  : zh
                    ? "即时调度"
                    : "Ready queue"}{" "}
              · {done}/{task.plan.length - 1}
            </span>
            {peak > 0 && (
              <b>
                {zh ? "并发峰值 " : "Peak concurrency "}
                {peak}
              </b>
            )}
          </div>
          <button type="button" className="openGraph" onClick={onGraph}>
            {zh ? "查看依赖图" : "View dependencies"}
          </button>
          {!!(task.resumes || task.revisions || task.reused?.length) && (
            <div>
              <span>
                {zh ? "续作 " : "Resumed "}
                {task.resumes || 0} · {zh ? "返工 " : "Reworked "}
                {task.revisions || 0}
                {task.reused?.length > 0 &&
                  (zh ? " · 输入未变，复用 " : " · Reused ") +
                    task.reused.join(", ")}
              </span>
            </div>
          )}
          {task.recovery && !task.recovery.resumable && (
            <div>
              <small>
                {zh ? "已保存 " : "Saved "}
                {task.recovery.saved.length}
                {zh ? " 项成果" : " results"}
              </small>
            </div>
          )}
        </>
      ) : (
        <div>{rows}</div>
      )}
      {task.end && (
        <div>
          <span>
            {zh ? "总历时 " : "Wall time "}
            {duration(task.end - task.start)}
          </span>
          {elapsed > 0 && (
            <span>
              {zh ? "执行占用 " : "Worker activity "}
              {duration(elapsed)}
            </span>
          )}
        </div>
      )}
      {task.interrupted && (
        <small>
          {zh
            ? "已中断调用时长未知，执行占用不含该段。"
            : "Interrupted calls are excluded from worker time."}
        </small>
      )}
      <details>
        <summary>
          {calls.length}
          {zh ? " 次调用" : " calls"} ·{" "}
          {measured.length
            ? sum.toLocaleString() +
              (zh ? " Token（已返回 " : " tokens (reported ") +
              measured.length +
              "/" +
              calls.length +
              (zh ? "）" : ")")
            : zh
              ? "用量暂不可获取"
              : "Usage unavailable"}
        </summary>
        {calls
          .slice()
          .reverse()
          .map((u) => (
            <div key={u.step}>
              <span>
                {u.node || routeLabel(lang, u.kind, false)}
                {u.attempt > 1 && " ×" + u.attempt} ·{" "}
                {agentShortLabel(lang, u.agent)}
              </span>
              <span>
                {u.ms != null && duration(u.ms) + " · "}
                {Number.isFinite(u.tokens?.input_tokens) &&
                Number.isFinite(u.tokens?.output_tokens)
                  ? u.tokens.input_tokens +
                    " ↑ " +
                    u.tokens.output_tokens +
                    " ↓"
                  : zh
                    ? "暂不可获取"
                    : "Unavailable"}
              </span>
            </div>
          ))}
        <small>
          {zh
            ? "只累计已返回的输入 ↑ 和输出 ↓ Token，含本地调用。"
            : "Reported input ↑ and output ↓ tokens only, including local calls."}
        </small>
      </details>
    </div>
  );
}
