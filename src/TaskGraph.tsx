import { useState } from "react";
import {
  GitBranch,
  RotateCcw,
  Play,
  Check,
  Clock,
  LoaderCircle,
  X,
} from "lucide-react";
import { Lang, agentShortLabel, stateLabel } from "./i18n";

export interface NodeInfo {
  node: string;
  agent: string;
  stage: number;
  state: string;
  dependsOn: string[];
  assignment: string;
  attempt?: number;
  start?: number;
  end?: number;
  error?: string;
}
type TaskInfo = {
  id: string;
  plan: NodeInfo[];
  stageCount: number;
  revisions: number;
  resumes?: number;
  recovery?: {
    saved: string[];
    review: boolean;
    write: boolean;
    suggested: string[];
    resumable: boolean;
  };
  fixes?: { id: string; reason: string }[];
};
const status = (s: NodeInfo) =>
  s.state === "已完成"
    ? "done"
    : s.state === "执行中" || s.state === "等待审批"
      ? "live"
      : s.error
        ? "failed"
        : "idle";
const IconFor = { done: Check, live: LoaderCircle, failed: X, idle: Clock };

export function DependencyMap({ lang, task }: { lang: Lang; task: TaskInfo }) {
  const [focus, setFocus] = useState("");
  const zh = lang === "zh-CN",
    nodes = task.plan.filter((s) => s.node);
  const levels = Array.from({ length: task.stageCount }, (_, i) =>
    nodes.filter((s) => s.stage === i + 1),
  );
  const rows = Math.max(...levels.map((level) => level.length));
  const gap = 44,
    nodeWidth = 108,
    nodeHeight = 50,
    pitch = nodeWidth + gap;
  const hasSkips = nodes.some((s) =>
    s.dependsOn.some(
      (id) => nodes.find((parent) => parent.node === id)!.stage + 1 < s.stage,
    ),
  );
  const gutter = hasSkips ? 16 : 0;
  const width = task.stageCount * pitch - gap,
    height = rows * 66 - 16 + gutter;
  const positions = new Map(
    levels.flatMap((level, i) =>
      level.map(
        (s, j) =>
          [
            s.node,
            { x: i * pitch, y: gutter + (j + (rows - level.length) / 2) * 66 },
          ] as const,
      ),
    ),
  );
  const selected = nodes.find((s) => s.node === focus);
  const active =
    selected ||
    nodes.find((s) => status(s) === "live") ||
    nodes.find((s) => s.error) ||
    nodes[0];
  if (!active) return null;
  return (
    <section
      id={"plan-" + task.id}
      className="dependencyMap"
      aria-label={zh ? "依赖关系" : "Dependencies"}
    >
      <div className="graphTitle">
        <GitBranch size={14} />
        {zh ? "任务依赖" : "Dependencies"}
        <small>
          {zh ? "前置任务完成即可执行" : "Runs when inputs are ready"}
        </small>
        <small className="end">
          {zh ? "完成 " : "Done "}
          {nodes.filter((s) => s.state === "已完成").length}/{nodes.length}
        </small>
      </div>
      <div className="graphScroll">
        <div className="graphCanvas" style={{ width, height }}>
          <svg width={width} height={height} aria-hidden="true">
            {nodes.flatMap((s) =>
              s.dependsOn.map((id) => {
                const a = positions.get(id)!,
                  b = positions.get(s.node)!;
                const x = a.x + nodeWidth,
                  y = a.y + nodeHeight / 2,
                  ey = b.y + nodeHeight / 2;
                // Route edges that skip columns above the intermediate nodes.
                const route =
                  b.x - a.x > pitch
                    ? `M ${x} ${y - 7} q 12 0 12 -12 V 13 q 0 -10 10 -10 H ${b.x - 22} q 10 0 10 10 V ${ey - 19} q 0 12 12 12`
                    : `M ${x} ${y} C ${x + 22} ${y} ${b.x - 22} ${ey} ${b.x} ${ey}`;
                return (
                  <path
                    key={id + ":" + s.node}
                    d={route}
                    className={
                      active.node === id || active.node === s.node
                        ? "related"
                        : ""
                    }
                  />
                );
              }),
            )}
          </svg>
          {nodes.map((s) => {
            const { x, y } = positions.get(s.node)!;
            const kind = status(s),
              Icon = IconFor[kind];
            return (
              <button
                key={s.node}
                className={"graphNode " + kind}
                style={{
                  left: x,
                  top: y,
                  width: nodeWidth,
                  height: nodeHeight,
                }}
                aria-pressed={s === active}
                data-node={s.node}
                onClick={() => setFocus(s.node)}
                title={
                  s.node +
                  " · " +
                  stateLabel(lang, s.state) +
                  "\n" +
                  s.assignment
                }
              >
                <span>
                  <Icon className={kind === "live" ? "spin" : ""} size={13} />
                  <strong>{s.node}</strong>
                  {!!s.start && !!s.end && s.state === "已完成" && (
                    <small className="end">
                      {((s.end - s.start) / 1000).toFixed(1)}s
                    </small>
                  )}
                </span>
                <small>{agentShortLabel(lang, s.agent)}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="nodeInfo">
        <span>
          <b>{active.node}</b> · {stateLabel(lang, active.state)}
          {active.dependsOn.length
            ? " · " + (zh ? "依赖 " : "After ") + active.dependsOn.join(", ")
            : zh
              ? " · 无前置依赖"
              : " · Independent"}
          {(active.attempt || 0) > 1 && " · ×" + active.attempt}
        </span>
        <span>{active.error || active.assignment}</span>
      </div>
    </section>
  );
}

export function ContinueTask({
  task,
  lang,
  run,
  disabled,
}: {
  task: TaskInfo;
  lang: Lang;
  run: (op: string, body: any) => Promise<unknown>;
  disabled: boolean;
}) {
  const zh = lang === "zh-CN",
    r = task.recovery!;
  const [chosen, choose] = useState<string[]>(r.suggested);
  const [note, edit] = useState("");
  const [busy, setBusy] = useState(false);
  const nodes = task.plan.filter((s) => s.node);
  const rerun = new Set(chosen);
  for (const s of nodes)
    if (!r.saved.includes(s.node) || s.dependsOn.some((id) => rerun.has(id)))
      rerun.add(s.node);
  const count = nodes.length - rerun.size;
  const needSelection = r.review && !chosen.length;
  const submit = async () => {
    setBusy(true);
    try {
      await run("continueTask", {
        tid: task.id,
        confirm: true,
        nodes: chosen,
        note: note.trim(),
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="resumeCard" data-continue-card>
      <strong>
        <RotateCcw size={14} />
        {zh ? "断点与返工" : "Resume & rework"}
      </strong>
      <p>
        {zh ? "复用 " + count + " 项成果 · " : "Reuse " + count + " results · "}
        {rerun.size
          ? (zh ? "待检查 " : "Run ") + [...rerun].join(", ")
          : zh
            ? "只重试终审"
            : "Review only"}
      </p>
      {task.fixes?.map((f) => (
        <p key={f.id}>
          <b>{f.id}</b> · {f.reason}
        </p>
      ))}
      <details open={r.review || undefined}>
        <summary>{zh ? "选择返工范围" : "Select branches to redo"}</summary>
        {nodes
          .filter((s) => r.saved.includes(s.node))
          .map((s) => (
            <label key={s.node} title={s.assignment}>
              <input
                type="checkbox"
                checked={chosen.includes(s.node)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...chosen, s.node]
                      : chosen.filter((id) => id !== s.node),
                  )
                }
              />
              <b>{s.node}</b>
              <span>{s.assignment}</span>
            </label>
          ))}
        <small>
          {zh
            ? "会重做所选分支，只有收到不同输入的下游才会重新执行。"
            : "Selected tasks rerun. Descendants only rerun when their inputs change."}
        </small>
        {chosen.length > 0 && (
          <textarea
            rows={2}
            maxLength={220}
            placeholder={
              zh
                ? "给返工分支的说明（可选）"
                : "Correction for selected workers (optional)"
            }
            value={note}
            onChange={(e) => edit(e.target.value)}
          />
        )}
      </details>
      <small>
        {zh
          ? "使用当前模型配置并重新终审，可能消耗额度。不会继承全权限或审批。"
          : "Uses current models with a fresh review. Calls use quota. Grants and full access reset."}
      </small>
      <button
        className="primary"
        disabled={disabled || busy || needSelection}
        onClick={submit}
        data-continue-task
      >
        <Play size={14} />
        {needSelection
          ? zh
            ? "请先选择返工项"
            : "Select a branch first"
          : chosen.length
            ? zh
              ? "局部返工并复审"
              : "Rework & review"
            : zh
              ? "从断点继续"
              : "Resume from checkpoint"}
      </button>
    </section>
  );
}
