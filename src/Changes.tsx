import { useEffect, useRef, useState } from "react";
import { FileCode2, GitBranch, RefreshCw } from "lucide-react";

type FileChange = {
  name: string;
  patch: string;
  kind: string;
  plus: number;
  minus: number;
};
type ProjectFile = {
  name: string;
  kind: string;
  code: string;
  staged: boolean;
  protected: boolean;
};
type Task = {
  id: string;
  title: string;
  state: string;
  start: number;
  files: FileChange[];
  commit?: string;
  error?: string;
};
type Row = { cid: string; task: Task };
type Snapshot = {
  pid: string;
  files: ProjectFile[];
  stale: string[];
  candidate?: string;
  self: boolean;
  error?: string;
};
type Action = (op: string, data: any) => Promise<any>;
export function useWorkspace(data: any, pid: string | undefined, api: Action) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [revision, refresh] = useState(0);
  const rows: Row[] = (data?.chats || [])
    .filter((c: any) => c.pid === pid)
    .flatMap((c: any) => c.tasks.map((task: Task) => ({ cid: c.id, task })))
    .sort((a: Row, b: Row) => b.task.start - a.task.start);
  const stamp = rows.map(({ task }) => task.id + task.state).join(",");
  const key = data?.chats.find((c: any) => c.pid === pid)?.id;
  useEffect(() => {
    if (!pid || !key) return;
    let alive = true,
      seq = 0;
    const update = async () => {
      const n = ++seq;
      try {
        const response = await api("workspace", { cid: key, pid });
        if (alive && seq === n) setSnapshot(response);
      } catch (e: any) {
        if (alive && seq === n)
          setSnapshot({
            pid,
            error: e.message,
            files: [],
            stale: [],
            self: false,
          });
      }
    };
    void update();
    window.addEventListener("focus", update);
    return () => {
      alive = false;
      window.removeEventListener("focus", update);
    };
  }, [pid, stamp, key, revision, api]);
  const state = snapshot?.pid === pid ? snapshot : undefined;
  const pending = rows.filter(
    ({ task }) => task.state === "等待验收" && task.files.length,
  );
  const stale = (t: Task) => state?.stale.includes(t.id);
  const ready =
    state && !state.error ? pending.filter(({ task }) => !stale(task)) : [];
  const candidate = rows.find((x) => x.task.id === state?.candidate);
  return {
    rows,
    pending,
    ready,
    candidate,
    state,
    stale,
    refresh: () => refresh((r) => r + 1),
  };
}
type Workspace = ReturnType<typeof useWorkspace>;
export function Patch({ patch }: { patch: string }) {
  return (
    <pre className="diff">
      {patch.split("\n").map((v, i) => (
        <div
          className={v.startsWith("+") ? "add" : v.startsWith("-") ? "del" : ""}
          key={i}
        >
          {v || " "}
        </div>
      ))}
    </pre>
  );
}
export function Review({
  row,
  workspace: w,
  dir,
  submit,
  commit,
}: {
  row?: Row;
  workspace: Workspace;
  dir: string;
  submit: Action;
  commit: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  if (!row) return <small>这批文件已处理或状态已变化，请刷新查看。</small>;
  const { task: t, cid } = row;
  const blocked = commit
    ? w.candidate?.task.id !== t.id
    : w.stale(t) || !!w.state?.files.length;
  return (
    <>
      <b>{t.title}</b>
      <small className="pathText">{dir}</small>
      {t.error && <div className="alert">{t.error}</div>}
      {t.files.map((f) => (
        <details key={f.name} className="reviewFile">
          <summary>
            {f.kind} · {f.name} <span className="success">+{f.plus}</span>{" "}
            <span className="bad">−{f.minus}</span>
          </summary>
          <Patch patch={f.patch} />
        </details>
      ))}
      <small>
        {commit
          ? "仅提交以上原样写回的文件到本地 Git，不推送。提交后不能使用任务回滚。"
          : "确认后会将以上变更写入原项目，包含标记为删除的文件。写回与 Git 提交分开进行。"}
      </small>
      {w.state?.self && (
        <small>
          Relay
          自身的源码更新需停止服务并重新启动，前端改动会在冷启动时重新构建。
        </small>
      )}
      {blocked && (
        <div className="alert">
          {w.stale(t)
            ? "旧副本与原项目内容冲突，请基于最新版重新开发。"
            : "请先检查原项目的未提交变更。"}
        </div>
      )}
      <button
        className="primary"
        disabled={busy || blocked || !w.state || !!w.state.error}
        onClick={async () => {
          if (locked.current) return;
          locked.current = true;
          setBusy(true);
          try {
            await submit(commit ? "commitWriteback" : "apply", {
              cid,
              tid: t.id,
              pid: w.state?.pid,
              confirm: true,
            });
          } finally {
            locked.current = false;
            setBusy(false);
          }
        }}
      >
        <GitBranch />
        {commit ? "确认本地提交" : "确认写回项目"} · {t.files.length} 个文件
      </button>
    </>
  );
}
export function Changes({
  workspace: w,
  task: t,
  preview,
  review,
  undo,
}: {
  workspace: Workspace;
  task?: Task;
  preview: (f: FileChange | ProjectFile) => void;
  review: (row: Row, commit?: boolean) => void;
  undo: (task: Task) => void;
}) {
  const [tab, setTab] = useState("");
  const state = w.state;
  const files = state?.files || [];
  const view =
    tab ||
    (files.length || state?.error
      ? "原项目"
      : t?.files.length
        ? "本次任务"
        : w.ready.length
          ? "待写回"
          : "原项目");
  const row = w.pending.find((x) => x.task.id === t?.id);
  return (
    <div className="content changes">
      <div className="changeTabs">
        {Object.entries({
          原项目: state && !state.error ? files.length : "…",
          待写回: w.pending.length,
          本次任务: t?.files.length || 0,
        }).map(([k, n]) => (
          <button
            key={k}
            className={view === k ? "active" : ""}
            onClick={() => setTab(k)}
          >
            {k} {n}
          </button>
        ))}
        <button className="end" title="刷新 Git 状态" onClick={w.refresh}>
          <RefreshCw size={14} />
        </button>
      </div>
      {view === "原项目" ? (
        !state ? (
          <small>正在检查 Git…</small>
        ) : state.error ? (
          <div className="alert">{state.error}</div>
        ) : files.length ? (
          <>
            <small>
              {w.candidate
                ? "已写回，提交后可继续开发。"
                : "请在 Git 中检查并提交已有修改，或切换只读。"}
            </small>
            {w.candidate && (
              <button
                className="apply"
                onClick={() => review(w.candidate!, true)}
              >
                检查并提交本次写回
              </button>
            )}
            {files.map((f) => (
              <button
                disabled={f.protected}
                title={f.protected ? "受保护文件，不预览" : f.name}
                key={f.name}
                className="file"
                onClick={() => preview(f)}
              >
                <FileCode2 />
                <span>{f.name}</span>
                <small className="end">
                  {f.staged ? "已暂存 · " : ""}
                  {f.kind}
                </small>
              </button>
            ))}
          </>
        ) : (
          <small className="success">原项目干净，可以开始副本开发</small>
        )
      ) : view === "待写回" ? (
        w.pending.length ? (
          w.pending.map((r) => (
            <button
              key={r.task.id}
              className="file"
              onClick={() => review(r)}
              title={r.task.title}
            >
              <span>{r.task.title}</span>
              <small className="end">
                {w.stale(r.task) ? "旧版冲突" : "待写回"} ·{" "}
                {r.task.files.length} 个文件
              </small>
            </button>
          ))
        ) : (
          <small>当前项目没有待写回的文件</small>
        )
      ) : t?.files.length ? (
        <>
          {t.files.map((f) => (
            <button
              className="file"
              key={f.name}
              title={f.name}
              onClick={() => preview(f)}
            >
              <FileCode2 />
              <span>{f.name}</span>
              <small>{f.kind}</small>
              <b className="end success">+{f.plus}</b>
              <b className="bad">−{f.minus}</b>
            </button>
          ))}
          {row && (
            <button className="apply" onClick={() => review(row)}>
              查看写回详情
            </button>
          )}
          {t.state === "已应用" && (
            <button className="apply" onClick={() => undo(t)}>
              回滚本次变更
            </button>
          )}
          {t.commit && <small>已提交 · {t.commit.slice(0, 8)}</small>}
        </>
      ) : (
        <small>
          本次任务没有生成文件。已有修改请查看「原项目」和「待写回」。
        </small>
      )}
    </div>
  );
}
