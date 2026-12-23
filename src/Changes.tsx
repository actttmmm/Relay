import { useEffect, useRef, useState } from "react";
import { FileCode2, GitBranch, RefreshCw } from "lucide-react";
import { Lang, t, fileKindLabel, formatFilesCount } from "./i18n";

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
  lang = "en",
}: {
  row?: Row;
  workspace: Workspace;
  dir: string;
  submit: Action;
  commit: boolean;
  lang?: Lang;
}) {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  if (!row) return <small>{t(lang, "noChangesReviewMsg")}</small>;
  const { task: tsk, cid } = row;
  const blocked = commit
    ? w.candidate?.task.id !== tsk.id
    : w.stale(tsk) || !!w.state?.files.length;
  return (
    <>
      <b>{tsk.title}</b>
      <small className="pathText">{dir}</small>
      {tsk.error && <div className="alert">{tsk.error}</div>}
      {tsk.files.map((f) => (
        <details key={f.name} className="reviewFile">
          <summary>
            {fileKindLabel(lang, f.kind)} · {f.name}{" "}
            <span className="success">+{f.plus}</span>{" "}
            <span className="bad">−{f.minus}</span>
          </summary>
          <Patch patch={f.patch} />
        </details>
      ))}
      <small>
        {commit ? t(lang, "commitExplain") : t(lang, "applyExplain")}
      </small>
      {w.state?.self && <small>{t(lang, "selfUpdateNote")}</small>}
      {blocked && (
        <div className="alert">
          {w.stale(tsk)
            ? t(lang, "staleConflictWarning")
            : t(lang, "dirtyRepoWarning")}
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
              tid: tsk.id,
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
        {commit
          ? t(lang, "confirmLocalCommit")
          : t(lang, "confirmWriteback")}{" "}
        · {formatFilesCount(lang, tsk.files.length)}
      </button>
    </>
  );
}
export function Changes({
  workspace: w,
  task: tsk,
  preview,
  review,
  undo,
  lang = "en",
}: {
  workspace: Workspace;
  task?: Task;
  preview: (f: FileChange | ProjectFile) => void;
  review: (row: Row, commit?: boolean) => void;
  undo: (task: Task) => void;
  lang?: Lang;
}) {
  const [tab, setTab] = useState<"" | "project" | "pending" | "task">("");
  const state = w.state;
  const files = state?.files || [];
  const view =
    tab ||
    (files.length || state?.error
      ? "project"
      : tsk?.files.length
        ? "task"
        : w.ready.length
          ? "pending"
          : "project");
  const row = w.pending.find((x) => x.task.id === tsk?.id);
  const tabs: Array<["project" | "pending" | "task", string, number | string]> =
    [
      ["project", t(lang, "tabRepo"), state && !state.error ? files.length : "…"],
      ["pending", t(lang, "tabPending"), w.pending.length],
      ["task", t(lang, "tabTask"), tsk?.files.length || 0],
    ];
  return (
    <div className="content changes">
      <div className="changeTabs">
        {tabs.map(([k, label, n]) => (
          <button
            key={k}
            className={view === k ? "active" : ""}
            onClick={() => setTab(k)}
          >
            {label} {n}
          </button>
        ))}
        <button
          className="end"
          title={t(lang, "refreshGitTitle")}
          onClick={w.refresh}
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {view === "project" ? (
        !state ? (
          <small>{t(lang, "checkingGit")}</small>
        ) : state.error ? (
          <div className="alert">{state.error}</div>
        ) : files.length ? (
          <>
            <small>
              {w.candidate
                ? t(lang, "writtenBackCommitNote")
                : t(lang, "dirtyGitHelp")}
            </small>
            {w.candidate && (
              <button
                className="apply"
                onClick={() => review(w.candidate!, true)}
              >
                {t(lang, "reviewAndCommitWriteback")}
              </button>
            )}
            {files.map((f) => (
              <button
                disabled={f.protected}
                title={f.protected ? t(lang, "protectedNoPreview") : f.name}
                key={f.name}
                className="file"
                onClick={() => preview(f)}
              >
                <FileCode2 />
                <span>{f.name}</span>
                <small className="end">
                  {f.staged ? t(lang, "stagedPrefix") : ""}
                  {fileKindLabel(lang, f.kind)}
                </small>
              </button>
            ))}
          </>
        ) : (
          <small className="success">{t(lang, "repoCleanReady")}</small>
        )
      ) : view === "pending" ? (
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
                {w.stale(r.task)
                  ? t(lang, "staleConflictBadge")
                  : t(lang, "pendingBadge")}{" "}
                · {formatFilesCount(lang, r.task.files.length)}
              </small>
            </button>
          ))
        ) : (
          <small>{t(lang, "noPendingInProject")}</small>
        )
      ) : tsk?.files.length ? (
        <>
          {tsk.files.map((f) => (
            <button
              className="file"
              key={f.name}
              title={f.name}
              onClick={() => preview(f)}
            >
              <FileCode2 />
              <span>{f.name}</span>
              <small>{fileKindLabel(lang, f.kind)}</small>
              <b className="end success">+{f.plus}</b>
              <b className="bad">−{f.minus}</b>
            </button>
          ))}
          {row && (
            <button className="apply" onClick={() => review(row)}>
              {t(lang, "reviewWritebackDetails")}
            </button>
          )}
          {tsk.state === "已应用" && (
            <button className="apply" onClick={() => undo(tsk)}>
              {t(lang, "revertChanges")}
            </button>
          )}
          {tsk.commit && (
            <small>
              {t(lang, "committedPrefix")}
              {tsk.commit.slice(0, 8)}
            </small>
          )}
        </>
      ) : (
        <small>{t(lang, "noTaskFilesMsg")}</small>
      )}
    </div>
  );
}
