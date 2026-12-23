import { Board, Effort, selectModel } from "./Board";
import React, { useState as use, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import highlight from "rehype-highlight";
import "highlight.js/styles/github.css";
import {
  PanelLeft,
  PanelRight,
  SquarePen,
  Search,
  Folder,
  FolderOpen,
  Plus,
  Ellipsis,
  MessageSquare,
  Pin,
  Settings,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Sun,
  Moon,
  Copy,
  Check,
  Paperclip,
  ArrowUp,
  ArrowDown,
  Square,
  Users,
  Brain,
  Layers,
  RefreshCw,
  ListChecks,
  Files,
  Terminal,
  Maximize2,
  Minimize2,
  X,
  RotateCcw,
  Trash2,
  Archive,
  Pen,
  Monitor,
  Pause,
  Play,
  ShieldCheck,
  FileCode2,
  AtSign,
  MoreHorizontal,
  SlidersHorizontal,
  Clock,
  Download,
  CheckCircle2,
  Circle,
  LoaderCircle,
  TriangleAlert,
  Undo2,
  GitBranch,
  FolderPlus,
  Box,
  ExternalLink,
} from "lucide-react";
import { Changes, Review, Patch, useWorkspace } from "./Changes";
import "./style.css";
const labels: Record<string, string> = {
  codex: "Codex",
  agy: "Antigravity",
  deepseek: "DeepSeek Harness",
  local: "本地模型",
};
const modes: Record<string, string> = {
  单模型: "单模型",
  多模型: "多模型",
  交叉复核: "交叉复核（单一任务接力复核）",
  群聊: "群聊（并行任务）",
  自动调度: "自动调度（按照模型能力向下分配任务）",
};
const panels = ["任务进度", "文件变更", "实时终端", "待审批", "模型看板"];
const icons = [ListChecks, Files, Terminal, ShieldCheck, Brain];
const defaults = {
  left: 19,
  right: 28,
  l: false,
  r: false,
  dark: false,
  order: [3, 4, 0, 1, 2],
  hide: [] as number[],
  fold: [] as number[],
};
const time = (x: number) =>
  new Date(x).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
const formatTokens = (n: number) =>
  n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n);
const duration = (x: number) => Math.round(x / 1000) + " 秒";
async function api(op: string, o: any = {}) {
  let r = await fetch("/action", {
    method: "POST",
    headers: { "x-relay": "1" },
    body: JSON.stringify({ op, ...o }),
  });
  let b = await r.json();
  if (!r.ok) throw Error(b.error);
  return b;
}
function Avatar({ a, size = 30 }: { a: string; size?: number }) {
  const [missing, setMissing] = use(false);
  const logo = (
    { codex: "codex.png", agy: "agy.svg", deepseek: "deepseek.png" } as Record<
      string,
      string
    >
  )[a];
  return (
    <span className={"avatar " + a} style={{ width: size, height: size }}>
      {a === "local" ? (
        <Box size={size * 0.66} />
      ) : logo && !missing && import.meta.env.VITE_RELAY_PUBLIC !== "1" ? (
        <img
          src={"/" + logo}
          alt={labels[a]}
          onError={() => setMissing(true)}
        />
      ) : logo ? (
        <b style={{ fontSize: size * 0.43 }}>{labels[a][0]}</b>
      ) : null}
    </span>
  );
}
function Code({ children }: any) {
  const [ok, set] = use(false),
    ref = useRef<HTMLPreElement>(null);
  return (
    <pre ref={ref}>
      <button
        title="复制代码"
        onClick={() => {
          navigator.clipboard.writeText(ref.current!.innerText);
          set(true);
          setTimeout(() => set(false), 1200);
        }}
      >
        {ok ? <Check /> : <Copy />}
      </button>
      {children}
    </pre>
  );
}
function App() {
  const [d, set] = use<any>(),
    [cid, select] = use(localStorage.cid || ""),
    [layout, layoutSet] = use<typeof defaults>(() => {
      const saved = JSON.parse(localStorage.layout || "null") || defaults;
      return {
        ...saved,
        order: [
          ...[3, 4].filter((i) => !saved.order.includes(i)),
          ...saved.order,
        ],
        l: innerWidth < 850 || saved.l,
        r: innerWidth < 1050 || saved.r,
      };
    });
  const [dialog, show] = use(""),
    [form, edit] = use<any>({}),
    [notice, warn] = use(""),
    [search, find] = use(""),
    [online, connect] = use(true),
    [text, type] = use(""),
    [mode, choose] = use("单模型"),
    [target, aim] = use("codex"),
    [write, allow] = use(false),
    [danger, setDanger] = use(false),
    [files, attach] = use<any[]>([]),
    [latest, jump] = use(true),
    [full, max] = use(-1),
    [taskIndex, pick] = use(0),
    [tick, clock] = use(Date.now()),
    [menu, toggle] = use(""),
    [multi, setMulti] = use(false),
    [arch, archives] = use(false);
  const sending = useRef(false),
    previousPending = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null),
    upload = useRef<HTMLInputElement>(null),
    scroll = useRef<HTMLDivElement>(null),
    term = useRef<HTMLPreElement>(null);
  const update = (x: Partial<typeof defaults>) =>
    layoutSet((v) => ({ ...v, ...x }));
  useEffect(() => {
    const small = matchMedia("(max-width: 849px)"),
      medium = matchMedia("(max-width: 1049px)");
    const syncPanels = () => {
      const saved = JSON.parse(localStorage.layout || "null") || defaults;
      update({ l: small.matches || saved.l, r: medium.matches || saved.r });
    };
    small.addEventListener("change", syncPanels);
    medium.addEventListener("change", syncPanels);
    let stream = new EventSource("/events"),
      n = 0;
    stream.onmessage = async () => {
      let seq = ++n;
      try {
        let b = await (await fetch("/state")).json();
        if (seq === n) {
          set(b);
          connect(true);
        }
      } catch {
        connect(false);
      }
    };
    stream.onerror = () => connect(false);
    let timer = setInterval(() => clock(Date.now()), 1000);
    return () => {
      small.removeEventListener("change", syncPanels);
      medium.removeEventListener("change", syncPanels);
      stream.close();
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const saved = JSON.parse(localStorage.layout || "null") || defaults;
    localStorage.layout = JSON.stringify({
      ...layout,
      l: innerWidth < 850 ? saved.l : layout.l,
      r: innerWidth < 1050 ? saved.r : layout.r,
    });
    document.documentElement.dataset.theme = layout.dark ? "dark" : "light";
  }, [layout]);
  useEffect(() => {
    if (notice) {
      let t = setTimeout(() => warn(""), 5200);
      return () => clearTimeout(t);
    }
  }, [notice]);
  useEffect(() => {
    localStorage.cid = cid;
    pick(0);
    jump(true);
    type("");
    attach([]);
    setDanger(false);
    setMulti(false);
    choose("单模型");
    aim("codex");
    toggle("");
  }, [cid]);
  useEffect(() => {
    if (latest && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
    if (term.current) term.current.scrollTop = term.current.scrollHeight;
  }, [d, latest, cid, taskIndex, layout.fold]);
  useEffect(() => {
    if (input.current) {
      input.current.style.height = "auto";
      input.current.style.height =
        Math.min(input.current.scrollHeight, 170) + "px";
    }
  }, [text]);
  const currentChat =
    d?.chats.find(
      (x: any) =>
        x.id === cid && !d.projects.find((v: any) => v.id === x.pid)?.archived,
    ) ||
    d?.chats.find((x: any) =>
      d.projects.some((v: any) => !v.archived && v.id === x.pid),
    );
  const project = d?.projects.find((x: any) => x.id === currentChat?.pid);
  const workspace = useWorkspace(d, project?.id, api);
  const [reviewId, setReviewId] = use("");
  const [focusGit, focusChanges] = use(0);
  const approving = useRef(new Set<string>());
  function review(row: { task: { id: string } }, commit = false) {
    setReviewId(row.task.id);
    show(commit ? "提交到本地 Git" : "写回项目");
  }
  const seenTasks = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!d) return;
    const all = d.chats
      .flatMap((chat: any) => chat.tasks)
      .filter((v: any) => v.state === "等待验收" && v.files.length);
    if (!seenTasks.current)
      seenTasks.current = new Set(all.map((v: any) => v.id));
    if (dialog || d.approvals.length) return;
    const row = workspace.pending.find(
      (x) => !seenTasks.current!.has(x.task.id),
    );
    if (row) {
      seenTasks.current.add(row.task.id);
      review(row);
    }
  }, [d, dialog, project?.id]);
  useEffect(() => {
    allow(!!project?.defaultWrite);
    setDanger(false);
  }, [currentChat?.id, project?.defaultWrite]);
  useEffect(() => {
    setDanger(false);
  }, [target, mode]);
  useEffect(() => {
    if (d?.approvals?.length)
      layoutSet((v) =>
        v.fold.includes(3) ? { ...v, fold: v.fold.filter((n) => n !== 3) } : v,
      );
  }, [d?.approvals?.length]);
  useEffect(() => {
    const pending = d?.approvals || [];
    if (!pending.length) {
      if (dialog === "待审批窗口" && previousPending.current) show("");
      previousPending.current = false;
      return;
    }
    previousPending.current = true;
    if (dialog && dialog !== "待审批窗口") return;
    const unseen = pending.filter(
      (a: any) => !sessionStorage.getItem("seen:" + a.tid),
    );
    if (unseen.length) {
      for (const a of unseen) sessionStorage.setItem("seen:" + a.tid, "1");
      show("待审批窗口");
    }
  }, [d?.approvals, dialog]);
  if (!d)
    return (
      <div className="loading">
        {online ? "正在连接 Relay…" : "无法连接 Relay，请启动服务"}
      </div>
    );
  const projects = d.projects.filter((p: any) => !p.archived);
  const valid = d.chats.filter((c: any) =>
    projects.some((p: any) => p.id === c.pid),
  );
  const c = valid.find((x: any) => x.id === cid) || valid[0],
    p = projects.find((x: any) => x.id === c?.pid) || projects[0],
    t = c?.tasks[taskIndex],
    activeTasks =
      c?.tasks.filter((v: any) => c.activeIds?.includes(v.id)) || [],
    busy = !!activeTasks.length;
  const historicalBlock =
    t?.end &&
    t.error?.includes("未提交变更") &&
    workspace.state &&
    !workspace.state.error &&
    !workspace.state.files.length;
  const agents: string[] = d.settings.agentOrder || Object.keys(labels);
  function moveAgent(index: number, delta: number) {
    const order = [...agents];
    order.splice(index + delta, 0, order.splice(index, 1)[0]);
    run("agentOrder", { order });
  }
  function toggleFull() {
    if (!danger && mode === "单模型" && target === "local") {
      warn("本地模型没有文件工具，请选择开发智能体");
      return;
    }
    allow(!danger || mode === "交叉复核" || !!p?.defaultWrite);
    setDanger(!danger);
  }
  async function run(op: string, o: any = {}) {
    try {
      let b = await api(op, { cid: c?.id, ...o });
      if (b.cid) select(b.cid);
      toggle("");
      return b;
    } catch (e: any) {
      if (/未提交|工作区|暂存区|文件已变化/.test(e.message)) {
        workspace.refresh();
        if (!dialog) {
          focusChanges((n) => n + 1);
          max(-1);
          update({
            r: false,
            hide: layout.hide.filter((n) => n !== 1),
            fold: layout.fold.filter((n) => n !== 1),
          });
        }
      }
      warn(e.message);
    }
  }
  const settings = () => {
    edit(structuredClone(d.settings));
    show("工作台设置");
  };
  const mem = () => {
    edit({ ...p });
    show("共享记忆");
  };
  const create = () => {
    edit({ name: "", dir: "" });
    show("新建项目");
  };
  const open = (pid: string) => {
    let x = valid.find((x: any) => x.pid === pid);
    if (x) select(x.id);
    else run("chat", { pid });
    if (innerWidth < 850) update({ l: true });
  };
  async function send(retry?: string) {
    if (!(retry || text).trim() || sending.current) return;
    if (!retry && text.trim() === "/compact" && !files.length) {
      if (await run("compact")) {
        type("");
        show("对话上下文");
      }
      return;
    }
    const message = {
      parallel: mode === "自动调度" && multi,
      text: retry || text,
      files: retry ? [] : files,
      mode,
      target,
      write,
      full: danger,
    };
    sending.current = true;
    const accepted = await run("send", message);
    sending.current = false;
    if (accepted) {
      if (danger) {
        setDanger(false);
        allow(mode === "交叉复核" || !!p.defaultWrite);
      }
      type("");
      attach([]);
      jump(true);
      pick(0);
    }
  }
  function drag(side: "left" | "right", e: React.PointerEvent) {
    e.preventDefault();
    document.body.classList.add("drag");
    document.onpointermove = (v) =>
      update({
        [side]: Math.max(
          15,
          Math.min(
            side === "left" ? 30 : 42,
            ((side === "left" ? v.clientX : innerWidth - v.clientX) * 100) /
              innerWidth,
          ),
        ),
      });
    document.onpointerup = () => {
      document.onpointermove = null;
      document.body.classList.remove("drag");
    };
  }
  function menuBtn(k: string) {
    return (
      <button
        title="更多"
        className="more"
        onClick={() => toggle(menu === k ? "" : k)}
      >
        <Ellipsis />
      </button>
    );
  }
  function modelSelect(k: string, x: any, change: (m: string) => void) {
    const info = d.status[k];
    if (k === "deepseek")
      return (
        <small>
          {info.ok ? "deepseek-flash · 账号通道" : "Harness CLI 不可用"}
        </small>
      );
    return k === "codex" && !info.models.length ? (
      <input
        aria-label="Codex 模型 ID"
        value={x.models[k] || ""}
        placeholder={
          d.detecting ? "正在读取官方模型…" : "CLI 默认 · 可填官方模型 ID"
        }
        onChange={(e) => change(e.target.value)}
      />
    ) : (
      <select
        aria-label={labels[k] + " 模型"}
        value={x.models[k] || ""}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">
          {k === "local"
            ? d.status.local.models[0] || "服务不可用"
            : info.defaultModel
              ? "默认 · " + info.modelNames[info.defaultModel]
              : "CLI 默认"}
        </option>
        {x.models[k] && !info.models.includes(x.models[k]) && (
          <option value={x.models[k]}>{x.models[k]}（未列出）</option>
        )}
        {info.models.map((v: string) => (
          <option key={v} value={v}>
            {info.modelNames?.[v] || v}
          </option>
        ))}
      </select>
    );
  }
  const codexInfo = d.status.codex;
  const limits = (
    <>
      <section className="quota">
        <div className="line">
          <b>Codex {codexInfo.plan?.toUpperCase()} · 官方额度快照</b>
          <button
            className="end"
            disabled={d.detecting}
            onClick={() => run("detect")}
          >
            <RefreshCw />
            {d.detecting ? "检测中" : "刷新全部"}
          </button>
        </div>
        {codexInfo.windows?.length ? (
          codexInfo.windows.map((w: any, i: number) => {
            const period =
              w.minutes === 10080
                ? "每周"
                : w.minutes === null
                  ? "窗口 " + (i + 1)
                  : w.minutes % 60 === 0
                    ? w.minutes / 60 + " 小时"
                    : w.minutes + " 分钟";
            return (
              <div key={i} className="quotaRow">
                <span>
                  {period} · 剩余 {w.remaining}%
                </span>
                <small>
                  {w.resetsAt
                    ? "重置 " +
                      new Date(w.resetsAt).toLocaleString("zh-CN", {
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "重置时间暂不可获取"}
                </small>
              </div>
            );
          })
        ) : (
          <small>{d.detecting ? "正在读取额度…" : "暂不可获取"}</small>
        )}
        {codexInfo.quotaAt && (
          <small>
            更新于 {time(codexInfo.quotaAt)} · 实际消耗随模型与任务而变
          </small>
        )}
      </section>
      <section className="quota">
        <b>Antigravity · 官方额度</b>
        {d.status.agy.quota ? (
          d.status.agy.quota
            .trim()
            .split(/\r?\n/)
            .map((line: string, i: number) => {
              const [family, window, remaining, reset] = line.split("\t");
              if (!remaining) return <pre key={i}>{line}</pre>;
              const period =
                window === "Weekly Limit Remaining"
                  ? "每周"
                  : window === "Five Hour Limit Remaining"
                    ? "5 小时"
                    : window;
              const group =
                family === "Gemini Models"
                  ? "Gemini"
                  : family === "Claude and GPT models"
                    ? "Claude 与 GPT"
                    : family;
              return (
                <div className="quotaRow" key={i}>
                  <span>
                    {group} · {period}剩余 {remaining}
                  </span>
                  <small>
                    {reset && Number.isFinite(Date.parse(reset))
                      ? "重置 " +
                        new Date(reset).toLocaleString("zh-CN", {
                          month: "numeric",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "重置时间暂不可获取"}
                  </small>
                </div>
              );
            })
        ) : (
          <p>{d.detecting ? "正在读取额度…" : "暂不可获取"}</p>
        )}
      </section>
    </>
  );
  const pending = d.approvals || [];
  async function decide(op: string, args: any, ids: string[]) {
    if (ids.some((id) => approving.current.has(id))) return;
    ids.forEach((id) => approving.current.add(id));
    try {
      const response = await run(op, args);
      if (
        response &&
        dialog === "待审批窗口" &&
        pending.every((a: any) => ids.includes(a.id))
      )
        show("");
    } finally {
      ids.forEach((id) => approving.current.delete(id));
    }
  }
  function fullButton(taskId: string, chatId: string) {
    return (
      <button
        className="taskFull"
        title="仅此任务的开发步骤。立即批准待处理及后续请求，可能改动副本外文件。现有进程仍保留 CLI 沙箱。"
        onClick={() =>
          decide("enableFull", { cid: chatId, tid: taskId }, [
            "full:" + taskId,
            ...pending
              .filter((a: any) => a.tid === taskId && a.write)
              .map((a: any) => a.id),
          ])
        }
      >
        <TriangleAlert />
        本任务全权限
      </button>
    );
  }
  const batch = (choice: string) => {
    const items = pending.map(({ id, tid }: any) => ({ id, tid }));
    decide(
      "approvalBatch",
      { items, choice },
      items.map((a: any) => a.id),
    );
  };
  const approvalCards = (
    <div className="queue">
      {pending.length > 1 && (
        <div className="batch">
          <button
            disabled={!pending.length}
            className="primary"
            onClick={() => batch("once")}
          >
            一键允许当前 {pending.length} 项
          </button>
          <button
            disabled={!pending.length}
            className="bad"
            onClick={() => batch("deny")}
          >
            全部拒绝
          </button>
        </div>
      )}
      {!pending.length && <small>当前无待审批工具操作</small>}
      {workspace.ready.map((row) => (
        <button className="file" key={row.task.id} onClick={() => review(row)}>
          <GitBranch />
          <span>{row.task.title}</span>
          <small className="end">写回 {row.task.files.length} 个文件</small>
        </button>
      ))}

      {pending.map((a: any) => {
        const reply = (choice: string) =>
          decide("approval", { id: a.id, tid: a.tid, choice }, [a.id]);
        return (
          <section className="approvalCard" key={a.id}>
            <div className="line">
              <TriangleAlert />
              <b>等待审批 · {labels[a.agent]}</b>
              <small className="end">
                {a.project} · {a.write ? "副本开发" : "只读任务"}
              </small>
            </div>
            <strong>{a.kind}</strong>
            {a.reason && <div>{a.reason}</div>}
            <pre>{a.detail}</pre>
            <small>工作目录 · {a.cwd}</small>
            <small>
              {a.edit
                ? "可一次允许此执行者在本任务副本内的常规编辑。"
                : "请核对命令、路径和网络目标。扩展权限仅限本轮。"}
            </small>
            <div className="line">
              <button className="primary" onClick={() => reply("once")}>
                <Check />
                {a.kind === "本轮扩展权限" ? "一键允许本轮" : "一键允许本次"}
              </button>
              <button className="bad" onClick={() => reply("deny")}>
                拒绝
              </button>
              {!a.sensitive && (
                <button onClick={() => reply("task")}>
                  本任务允许相同操作
                </button>
              )}
              {a.edit && (
                <button className="primary" onClick={() => reply("edits")}>
                  本任务允许副本编辑
                </button>
              )}
              {a.canUpgrade && fullButton(a.tid, a.cid)}
            </div>
            {a.canUpgrade && (
              <small className="bad">
                全权限将放行本任务开发步骤的当前和后续请求，可能修改副本外文件。
              </small>
            )}
          </section>
        );
      })}
    </div>
  );
  const narrow = innerWidth < 850;
  return (
    <div
      className="app"
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest(".more,.popup")) toggle("");
      }}
    >
      {!layout.l && (
        <aside style={{ width: layout.left + "%" }}>
          <div className="brand">
            <img src="/relay.svg" />
            Relay
            <button
              className="end"
              title="折叠侧栏"
              onClick={() => update({ l: true })}
            >
              <PanelLeft />
            </button>
          </div>
          <button
            className="new"
            onClick={() => (p ? run("chat", { pid: p.id }) : create())}
          >
            <SquarePen />
            新建对话
            <Plus className="end" />
          </button>
          <label className="search">
            <Search />
            <input
              placeholder="搜索历史记录"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <div className="nav">
            <div className="cap">
              项目
              <button
                title="查看归档"
                className="end"
                onClick={() => archives(!arch)}
              >
                <Archive />
              </button>
              <button title="新建项目" onClick={create}>
                <Plus />
              </button>
            </div>
            {d.projects
              .filter((v: any) => !v.archived || arch)
              .map((v: any) => (
                <div key={v.id} className="rel">
                  <div className={"row " + (v.id === p?.id ? "selected" : "")}>
                    <button
                      disabled={v.archived}
                      title={v.dir}
                      onClick={() => open(v.id)}
                    >
                      {v.id === p?.id ? <FolderOpen /> : <Folder />}
                      <span>
                        {v.name}
                        {v.archived ? " · 已归档" : ""}
                      </span>
                    </button>
                    {menuBtn(v.id)}
                  </div>
                  {menu === v.id && (
                    <div className="popup">
                      <button
                        onClick={() => {
                          let name = prompt("项目名称", v.name);
                          if (name) run("rename", { pid: v.id, name });
                        }}
                      >
                        <Pen />
                        重命名
                      </button>
                      <button onClick={() => run("archive", { pid: v.id })}>
                        <Archive />
                        {v.archived ? "恢复" : "归档"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            <div className="cap">历史对话</div>
            {valid
              .filter((x: any) =>
                search
                  ? JSON.stringify(x.messages)
                      .toLowerCase()
                      .includes(search.toLowerCase()) ||
                    x.title.includes(search)
                  : x.pid === p?.id,
              )
              .sort((a: any, b: any) => Number(!!b.pin) - Number(!!a.pin))
              .map((x: any) => (
                <div key={x.id} className="rel">
                  <div className={"row " + (c === x ? "active" : "")}>
                    <button
                      title={x.title}
                      onClick={() => {
                        select(x.id);
                        if (narrow) update({ l: true });
                      }}
                    >
                      {x.pin ? <Pin /> : <MessageSquare />}
                      <span>{x.title}</span>
                      {!!x.context?.used && (
                        <small
                          className="ctxBadge"
                          title={
                            "估算上下文 " +
                            x.context.used +
                            " tokens · " +
                            x.context.threshold +
                            " 自动压缩"
                          }
                        >
                          ≈{formatTokens(x.context.used)}
                        </small>
                      )}
                    </button>
                    {menuBtn(x.id)}
                  </div>
                  {menu === x.id && (
                    <div className="popup">
                      <button onClick={() => run("pin", { cid: x.id })}>
                        <Pin />
                        {x.pin ? "取消置顶" : "置顶"}
                      </button>
                      <button
                        onClick={() =>
                          confirm("确认删除此对话和界面中的任务记录？") &&
                          run("delete", { cid: x.id, confirm: true })
                        }
                      >
                        <Trash2 />
                        删除对话
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
          <section className="agents">
            <div className="cap">
              智能体
              <button
                title="重新检测"
                className="end"
                onClick={() => run("detect")}
              >
                <RefreshCw />
              </button>
            </div>
            {agents.map((k, i) => (
              <div className="agentPriority" key={k}>
                <small>{i + 1}</small>
                <button
                  title={d.status[k].version}
                  onClick={() => {
                    aim(k);
                    choose("单模型");
                    if (k === "local") allow(false);
                    if (narrow) update({ l: true });
                    input.current?.focus();
                  }}
                >
                  <Avatar a={k} size={24} />
                  <span>{labels[k]}</span>
                  <small className="end">
                    <i className={d.status[k].ok ? "green" : ""} />
                    {d.busyAgents?.includes(k)
                      ? "运行中"
                      : d.status[k].ok
                        ? "在线"
                        : "离线"}
                  </small>
                </button>
                <button
                  title={"上移" + labels[k]}
                  disabled={!i}
                  onClick={() => moveAgent(i, -1)}
                >
                  <ChevronUp />
                </button>
                <button
                  title={"下移" + labels[k]}
                  disabled={i === agents.length - 1}
                  onClick={() => moveAgent(i, 1)}
                >
                  <ChevronDown />
                </button>
              </div>
            ))}
            <a
              href="https://gemini.google.com/app"
              className="geminiLink"
              target="_blank"
              rel="noopener noreferrer"
              title="在浏览器中打开，不发送 Relay 消息"
            >
              <span>✦</span>Gemini 网页版
              <ExternalLink className="end" />
            </a>
          </section>
          <footer>
            <button onClick={settings}>
              <Avatar a="user" />
              用户
            </button>
            <button
              title="主题"
              className="end"
              onClick={() => update({ dark: !layout.dark })}
            >
              {layout.dark ? <Sun /> : <Moon />}
            </button>
            <button title="设置" onClick={settings}>
              <Settings />
            </button>
          </footer>
          <div className="handle left" onPointerDown={(e) => drag("left", e)} />
        </aside>
      )}
      <main>
        <header>
          {layout.l && (
            <button title="展开侧栏" onClick={() => update({ l: false })}>
              <PanelLeft />
            </button>
          )}
          <span className="crumb" title={p?.dir}>
            <Folder />
            {p?.name || "项目"}
            <ChevronRight />
          </span>
          <strong>{c?.title || "新对话"}</strong>
          {!!pending.length && (
            <button className="pendingTag" onClick={() => show("待审批窗口")}>
              <ShieldCheck />
              待审批 {pending.length}
            </button>
          )}
          <button title="共享记忆" className="end" disabled={!p} onClick={mem}>
            <Brain />
          </button>
          <button
            title="显示或隐藏工作区"
            onClick={() => update({ r: !layout.r })}
          >
            <PanelRight />
          </button>
        </header>
        {!online && <div className="alert">本地连接已断开，正在重连…</div>}
        <div
          className="scroll"
          ref={scroll}
          onScroll={(e) => {
            let b = e.currentTarget;
            jump(b.scrollHeight - b.clientHeight - b.scrollTop < 90);
          }}
        >
          {!c?.messages.length ? (
            <div className="welcome">
              <img src="/relay.svg" />
              <h1>今天，一起完成什么？</h1>
              <p>选择智能体，或用 @ 邀请它们一起协作</p>
              <div className="choices">
                {agents.map((k) => (
                  <button
                    className={target === k ? "chosen" : ""}
                    key={k}
                    onClick={() => {
                      aim(k);
                      choose("单模型");
                      if (k === "local") allow(false);
                      input.current?.focus();
                    }}
                  >
                    <Avatar a={k} size={35} />
                    <b>{k === "deepseek" ? "DeepSeek" : labels[k]}</b>
                    <small>
                      {k === "codex"
                        ? "编程与审查"
                        : k === "agy"
                          ? "开发与协作"
                          : k === "deepseek"
                            ? "Harness"
                            : "本机推理"}
                    </small>
                  </button>
                ))}
              </div>
              {!c && (
                <button
                  className="primary"
                  onClick={() => (p ? run("chat", { pid: p.id }) : create())}
                >
                  开始新对话
                </button>
              )}
            </div>
          ) : (
            c.messages.map((m: any, i: number) => (
              <article key={i}>
                <Avatar
                  a={agents.find((k) => labels[k] === m.author) || "user"}
                  size={34}
                />
                <div className="body">
                  <div className="meta">
                    <b>{m.author}</b>
                    {m.stage && <small>{m.stage}</small>}
                    <time>{time(m.time)}</time>
                    <button
                      className="end"
                      title="复制消息"
                      onClick={() => {
                        navigator.clipboard.writeText(m.text);
                        warn("已复制");
                      }}
                    >
                      <Copy />
                    </button>
                    {m.author === "用户" && (
                      <button
                        title="按当前模式重新发送（不含附件）"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              "按当前模式重新发送这条消息？附件需重新添加。",
                            )
                          )
                            send(m.text);
                        }}
                      >
                        <RotateCcw />
                      </button>
                    )}
                  </div>
                  <div
                    className={
                      "markdown " + (m.author === "用户" ? "bubble" : "")
                    }
                  >
                    <Markdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[highlight]}
                      components={{
                        pre: Code,
                        img: () => null,
                        a: ({ href, children }) => (
                          <a href={href} target="_blank" rel="noreferrer">
                            {children}
                          </a>
                        ),
                      }}
                    >
                      {m.text ||
                        m.error ||
                        (busy && c.activeIds.includes(m.task)
                          ? "正在等待回复…"
                          : "未收到正文")}
                    </Markdown>
                  </div>
                  {m.error && m.text && <div className="alert">{m.error}</div>}
                  {m.files?.map((v: string) => (
                    <small key={v}>📎 {v}</small>
                  ))}
                  {m.stage && (
                    <details>
                      <summary>执行日志</summary>
                      <pre>
                        {c.tasks.find((x: any) => x.id === m.task)?.log}
                      </pre>
                    </details>
                  )}
                </div>
              </article>
            ))
          )}
          {t?.report && (
            <article>
              <img width={34} height={34} src="/relay.svg" />
              <div className="body markdown">
                <b>Relay · 本地汇总</b>
                <Markdown>{t.report}</Markdown>
              </div>
            </article>
          )}
        </div>
        <div className="bottom">
          {!latest && (
            <button className="latest" onClick={() => jump(true)}>
              <ArrowDown />
              最新消息
            </button>
          )}
          {!!workspace.state?.files.length && write && (
            <div className="workspaceWarning">
              <button
                onClick={() => {
                  focusChanges((n) => n + 1);
                  max(1);
                  update({
                    r: false,
                    hide: layout.hide.filter((n) => n !== 1),
                    fold: layout.fold.filter((n) => n !== 1),
                  });
                }}
              >
                原项目有 {workspace.state.files.length} 项未提交 · 查看
              </button>
              <button
                onClick={() => {
                  setDanger(false);
                  allow(false);
                  if (mode === "交叉复核") choose("单模型");
                }}
              >
                切换只读
              </button>
            </div>
          )}
          {(danger || d.activeFull) && (
            <div className="dangerBar">
              <TriangleAlert />
              {danger
                ? "下次发送使用全权限 · 开发执行者可联网并修改副本外文件"
                : "全权限任务运行中 · 可能修改副本外的文件"}
              {danger && <button onClick={toggleFull}>关闭</button>}
            </div>
          )}
          {activeTasks.map((v: any) => (
            <div className="controls" key={v.id}>
              <LoaderCircle className="spin" />
              <span title={v.title}>{v.title}</span>
              {v.parallel ? "并行 · " : ""}
              {v.steps
                .filter(
                  (s: any) => s.state === "执行中" || s.state === "等待审批",
                )
                .map((s: any) => labels[s.agent])
                .join("、")}{" "}
              · {v.state}
              {v.state === "已暂停" || v.state === "暂停中" ? (
                <>
                  <button
                    className="primary"
                    onClick={() => run("resume", { tid: v.id })}
                  >
                    <Play />
                    开始
                  </button>
                  {!v.full && (
                    <button
                      onClick={() => run("resume", { tid: v.id, target })}
                    >
                      下一步交给 {labels[target]}
                    </button>
                  )}
                </>
              ) : (
                !v.parallel &&
                v.steps.some((s: any) => s.state === "待执行") && (
                  <button onClick={() => run("pause", { tid: v.id })}>
                    <Pause />
                    阶段后暂停
                  </button>
                )
              )}
              {!v.full &&
                v.steps.some((s: any) => s.write && !s.end) &&
                fullButton(v.id, c.id)}
              {v.full && <b className="bad">⚠ 已放行</b>}
              <button
                title="停止生成"
                onClick={() => run("stop", { tid: v.id })}
              >
                <Square />
                停止
              </button>
            </div>
          ))}
          {!!c?.queue?.length && (
            <section className="promptQueue">
              <div className="controls">
                <b>待发布排队 · {c.queue.length}</b>
                <button
                  className="end"
                  onClick={() =>
                    run(c.queuePaused ? "queueStart" : "queuePause")
                  }
                >
                  {c.queuePaused ? "开始" : "暂停队列"}
                </button>
              </div>
              {c.queue.map((v: any, i: number) => (
                <div className="controls" key={v.id}>
                  {i + 1} · {v.mode} {v.full && <b className="bad">全权限</b>}
                  <span title={v.text}>{v.text}</span>
                  {v.error && <b className="bad">{v.error}</b>}
                  <button
                    className="end"
                    title="上移消息"
                    disabled={!i}
                    onClick={() => run("queueMove", { id: v.id, to: i - 1 })}
                  >
                    <ChevronUp />
                  </button>
                  <button
                    title="下移消息"
                    disabled={i === c.queue.length - 1}
                    onClick={() => run("queueMove", { id: v.id, to: i + 1 })}
                  >
                    <ChevronDown />
                  </button>
                  <button
                    title="取消排队"
                    onClick={() => run("queueRemove", { id: v.id })}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </section>
          )}
          {mode === "交叉复核" && (
            <small className="modeHint">
              单一任务接力复核 · 所选模型规划和审查，另一位执行开发和测试。
            </small>
          )}
          {mode === "自动调度" && (
            <small className="modeHint">
              按照模型能力向下分配任务 · 结合任务类型、顺位、忙闲和可用额度。
            </small>
          )}
          {mode === "群聊" && (
            <small className="modeHint">
              不指定 @
              将并行发送给所有可用成员，各自计费或消耗额度。仅主执行可编辑。
            </small>
          )}
          {mode === "多模型" && (
            <small className="modeHint">
              按左侧顺位分配给空闲模型，全部忙碌时排队。
            </small>
          )}
          {historicalBlock ? (
            <small className="success">
              上次任务因未提交变更停止。当前 Git 工作区干净，可重新发送。
            </small>
          ) : (
            t?.error && !t.report && <div className="alert">{t.error}</div>
          )}
          <div className="composer">
            {files.map((f, i) => (
              <button
                key={i}
                onClick={() => attach(files.filter((x) => x !== f))}
              >
                {f.name}
                <X />
              </button>
            ))}
            {menu === "at" && (
              <div className="popup at">
                {[...Object.values(labels), "全部"].map((v) => (
                  <button
                    key={v}
                    onClick={() => {
                      choose("群聊");
                      type(text.replace(/@$/, "") + "@" + v + " ");
                      toggle("");
                      input.current?.focus();
                    }}
                  >
                    @{v}
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={input}
              rows={2}
              placeholder="输入消息，使用 @ 指定智能体…"
              value={text}
              onChange={(e) => {
                type(e.target.value);
                toggle(e.target.value.endsWith("@") ? "at" : "");
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <div className="tools">
              <input
                hidden
                multiple
                type="file"
                ref={upload}
                onChange={async (e) => {
                  const items = Array.from(e.target.files || []);
                  e.target.value = "";
                  for (const f of items) {
                    if (f.size > 3000000) {
                      warn("单个附件不能超过 3 MB");
                      continue;
                    }
                    let reader = new FileReader();
                    reader.onload = () =>
                      attach((v) => [
                        ...v,
                        {
                          name: f.name,
                          type: f.type,
                          data: String(reader.result).split(",")[1],
                        },
                      ]);
                    reader.readAsDataURL(f);
                  }
                }}
              />
              <button
                title="添加附件 · 文本 24 KB 内，图片 3 MB 内仅 Codex"
                onClick={() => upload.current?.click()}
              >
                <Paperclip />
              </button>
              <button
                title="提及智能体"
                className="more"
                onClick={() => toggle("at")}
              >
                <AtSign />
              </button>
              <label>
                <Users />
                <select
                  aria-label="工作模式"
                  value={mode}
                  onChange={(e) => {
                    choose(e.target.value);
                    if (e.target.value === "单模型" && target === "local")
                      allow(false);
                    if (e.target.value === "交叉复核") {
                      allow(true);
                      if (target === "local") aim("codex");
                    }
                  }}
                >
                  {Object.entries(modes).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {mode === "自动调度" && (
                <button
                  aria-pressed={multi}
                  className={multi ? "active" : ""}
                  title="并行时向所有可用成员分发，只有主执行可开发，会分别消耗额度"
                  onClick={() => setMulti(!multi)}
                >
                  {multi ? "并行分工" : "单路调度"}
                </button>
              )}
              <button
                title="选择模型"
                onClick={() => {
                  edit(structuredClone(d.settings));
                  show("选择模型");
                }}
              >
                <Avatar a={target} size={18} />
                <span>{d.settings.models[target] || labels[target]}</span>
                <ChevronDown />
              </button>
              <button
                title="上下文管理"
                className="ctxButton"
                disabled={!c}
                onClick={() => show("对话上下文")}
              >
                <Layers />
                <span>
                  ≈{formatTokens(c?.context?.used || 0)} /{" "}
                  {formatTokens(c?.context?.threshold || 32000)}
                </span>
              </button>
              <button
                title={busy && mode === "单模型" ? "加入待发布队列" : "发送"}
                className="send end"
                disabled={!text.trim() || !c || !online}
                onClick={() => send()}
              >
                <ArrowUp />
              </button>
            </div>
          </div>
          <div className="hint">
            <button title="查看与切换文件权限" onClick={() => show("文件权限")}>
              <ShieldCheck />
              {danger
                ? "⚠ 全权限 · 仅本次"
                : write
                  ? "副本开发 · 确认后写回"
                  : "只读模式"}
              <ChevronDown />
            </button>
            <button
              className={danger ? "bad" : ""}
              aria-pressed={danger}
              onClick={toggleFull}
            >
              {danger ? "恢复审批" : busy ? "下一条开启全权限" : "开启全权限"}
            </button>
            <span>Enter 发送 · Shift + Enter 换行</span>
          </div>
        </div>
      </main>

      {!layout.r && (
        <section className="right" style={{ width: layout.right + "%" }}>
          <div
            className="handle rightHandle"
            onPointerDown={(e) => drag("right", e)}
          />
          <header>
            <Layers />
            工作区
            <button
              title="布局设置"
              className="end"
              onClick={() => show("布局设置")}
            >
              <SlidersHorizontal />
            </button>
            {innerWidth < 1050 && (
              <button onClick={() => update({ r: true })}>
                <X />
              </button>
            )}
          </header>
          {layout.order
            .filter((n) => !layout.hide.includes(n) && (full < 0 || full === n))
            .map((n) => {
              let Icon = icons[n],
                fold =
                  layout.fold.includes(n) ||
                  (n === 3 && !pending.length && full !== 3);
              return (
                <section
                  key={n}
                  className={
                    "panel p" +
                    n +
                    (n === 3 && pending.length ? " hasPending" : "") +
                    (fold ? " folded" : "") +
                    (full === n ? " full" : "")
                  }
                >
                  <div className="panelhead">
                    <button
                      onClick={() =>
                        n === 3 && !pending.length
                          ? show("待审批窗口")
                          : update({
                              fold: fold
                                ? layout.fold.filter((i) => i !== n)
                                : [...layout.fold, n],
                            })
                      }
                    >
                      {fold ? <ChevronRight /> : <ChevronDown />}
                      <Icon />
                      {panels[n]}
                    </button>
                    {n === 3 && (
                      <>
                        <small>
                          {pending.length}
                          {workspace.ready.length > 0
                            ? " · 待写回 " + workspace.ready.length
                            : ""}
                        </small>
                        <button
                          className="windowBtn"
                          onClick={() => show("待审批窗口")}
                        >
                          窗口查看
                        </button>
                      </>
                    )}
                    {n === 1 && (
                      <small>
                        {workspace.state?.error
                          ? "Git 检查失败"
                          : workspace.state?.files.length
                            ? workspace.state.files.length + " 项未提交"
                            : workspace.state
                              ? "Git 干净"
                              : "检查中"}
                        {workspace.ready.length
                          ? " · " + workspace.ready.length + " 批待写回"
                          : workspace.state?.stale?.length
                            ? " · " + workspace.state.stale.length + " 批旧副本"
                            : ""}
                      </small>
                    )}
                    <button
                      className="end"
                      title="最大化或还原"
                      onClick={() => {
                        max(full === n ? -1 : n);
                        update({ fold: layout.fold.filter((i) => i !== n) });
                      }}
                    >
                      {full === n ? <Minimize2 /> : <Maximize2 />}
                    </button>
                    <button
                      title="隐藏面板"
                      onClick={() => {
                        max(-1);
                        update({ hide: [...layout.hide, n] });
                      }}
                    >
                      <X />
                    </button>
                  </div>
                  {!fold &&
                    (n === 3 ? (
                      <div className="content">{approvalCards}</div>
                    ) : n === 4 ? (
                      <Board
                        data={d}
                        run={run}
                        Avatar={Avatar}
                        labels={labels}
                        open={(k: string) => {
                          aim(k);
                          if (k === "local") allow(false);
                          edit(structuredClone(d.settings));
                          show("选择模型");
                        }}
                      />
                    ) : n === 0 ? (
                      <div className="content">
                        {t ? (
                          <>
                            {taskIndex > 0 && (
                              <button
                                className="backTask"
                                onClick={() => pick(0)}
                              >
                                返回最新任务
                              </button>
                            )}
                            <div className="taskbar">
                              <select
                                aria-label="任务记录"
                                value={taskIndex}
                                onChange={(e) => pick(+e.target.value)}
                              >
                                {c.tasks.map((v: any, i: number) => (
                                  <option value={i} key={i}>
                                    {time(v.start)} · {v.mode}
                                  </option>
                                ))}
                              </select>
                              <small className="end">
                                {t.full ? "⚠ 全权限 · " : ""}
                                {t.state}
                              </small>
                            </div>
                            {c.activeIds?.includes(t.id) &&
                              !t.full &&
                              t.steps.some((s: any) => s.write && !s.end) && (
                                <div className="taskUpgrade">
                                  {fullButton(t.id, c.id)}
                                  <small>仅此次开发 · 原 CLI 沙箱仍生效</small>
                                </div>
                              )}
                            {t.toolRequests > 0 && (
                              <small>
                                Relay 收到 {t.toolRequests} 项工具请求 ·
                                人工审批 {t.approvalActions || 0} 次
                              </small>
                            )}
                            {t.steps.map((s: any, i: number) => (
                              <div className="step" key={i} title={s.state}>
                                {s.state === "已完成" ? (
                                  <CheckCircle2 className="success" />
                                ) : s.state === "执行中" ? (
                                  <LoaderCircle className="spin" />
                                ) : s.state === "待执行" ? (
                                  <Circle />
                                ) : (
                                  <TriangleAlert className="bad" />
                                )}
                                <span title={s.warning || s.effort}>
                                  {s.title}
                                  {s.warning ? " ⚠" : ""}
                                </span>
                                <small className="end">{labels[s.agent]}</small>
                                <small>
                                  {s.state === "等待审批" || s.error
                                    ? s.state
                                    : s.start
                                      ? duration(
                                          (s.end || t.end || tick) - s.start,
                                        )
                                      : s.state}
                                </small>
                              </div>
                            ))}
                            {t.steps.map(
                              (s: any, i: number) =>
                                s.state === "执行中" &&
                                s.deadline && (
                                  <div key={i} className="activity">
                                    <small>
                                      {labels[s.agent]} ·{" "}
                                      {s.connected ? "上次活动" : "正在连接"} ·{" "}
                                      {duration(
                                        Math.max(0, tick - s.lastActivity),
                                      )}
                                      {s.connected ? "前" : ""}
                                    </small>
                                    {(tick - s.lastActivity > 120000 ||
                                      s.deadline - tick < 60000) && (
                                      <div>
                                        若无进展，
                                        {duration(
                                          Math.max(0, s.deadline - tick),
                                        )}
                                        后停止{" "}
                                        <button
                                          onClick={() =>
                                            run("extend", {
                                              tid: t.id,
                                              step: i,
                                            })
                                          }
                                        >
                                          延长等待
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ),
                            )}
                            {t.state === "等待验收" && !t.files.length && (
                              <button
                                className="apply"
                                onClick={() => run("accept", { tid: t.id })}
                              >
                                确认验收
                              </button>
                            )}
                            {t.corrected && <small>{t.corrected}</small>}
                            {t.steps
                              .filter((s: any) => s.warning)
                              .map((s: any, i: number) => (
                                <small key={i}>
                                  {labels[s.agent]} · {s.warning}
                                </small>
                              ))}
                            {t.testWarning && (
                              <div className="alert">{t.testWarning}</div>
                            )}
                            {t.remaining && (
                              <p>
                                副本没有新变化，已停止重复修复 · {t.remaining}
                              </p>
                            )}
                            {t.error && (
                              <div
                                className={
                                  historicalBlock ? "success" : "alert"
                                }
                              >
                                {historicalBlock
                                  ? "历史拦截 · 当前工作区已干净"
                                  : t.error}
                              </div>
                            )}
                            {c.tasks.length > 1 && (
                              <details className="history" open>
                                <summary>
                                  历史任务 · {c.tasks.length - 1}
                                </summary>
                                {c.tasks.slice(1).map((v: any, j: number) => (
                                  <button
                                    className={
                                      taskIndex === j + 1 ? "active" : ""
                                    }
                                    key={v.id}
                                    title={v.title}
                                    onClick={() => pick(j + 1)}
                                  >
                                    <span>{v.title || v.mode}</span>
                                    <b>{v.state}</b>
                                    <small>
                                      {new Date(v.start).toLocaleString(
                                        "zh-CN",
                                        {
                                          month: "numeric",
                                          day: "numeric",
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        },
                                      )}{" "}
                                      · {v.mode} ·{" "}
                                      {[
                                        ...new Set(
                                          v.steps.map(
                                            (s: any) => labels[s.agent],
                                          ),
                                        ),
                                      ].join("、")}{" "}
                                      ·{" "}
                                      {v.end ? duration(v.end - v.start) : "—"}{" "}
                                      · {v.files.length} 个文件
                                    </small>
                                  </button>
                                ))}
                              </details>
                            )}
                          </>
                        ) : (
                          <div className="empty">
                            <ListChecks />
                            还没有任务<small>发送消息后，在这里跟踪进度</small>
                          </div>
                        )}
                      </div>
                    ) : n === 1 ? (
                      <Changes
                        key={
                          p?.id +
                          ":" +
                          t?.id +
                          ":" +
                          t?.state +
                          ":" +
                          workspace.state?.files.length +
                          ":" +
                          focusGit
                        }
                        workspace={workspace}
                        task={t}
                        review={review}
                        preview={async (f) => {
                          const data =
                            "patch" in f
                              ? f
                              : await run("projectDiff", {
                                  name: f.name,
                                  pid: p.id,
                                });
                          if (data) {
                            edit(data);
                            show("文件差异");
                          }
                        }}
                        undo={(task) => {
                          if (
                            confirm(
                              "回滚以下变更？新增文件将被删除。\n" +
                                p.dir +
                                "\n" +
                                task.files
                                  .map((f) => f.kind + " " + f.name)
                                  .join("\n"),
                            )
                          )
                            run("undo", { tid: task.id, confirm: true });
                        }}
                      />
                    ) : (
                      <pre className="terminal" ref={term}>
                        {t?.log || "等待 CLI 输出…"}
                      </pre>
                    ))}
                </section>
              );
            })}
        </section>
      )}
      {dialog && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show("");
          }}
        >
          <div
            className={
              "dialog " +
              (["文件差异", "写回项目", "提交到本地 Git"].includes(dialog)
                ? "wide"
                : "")
            }
          >
            <header>
              {dialog}
              <button className="end" onClick={() => show("")}>
                <X />
              </button>
            </header>
            <div className={dialog === "选择模型" ? "form modelForm" : "form"}>
              {dialog === "待审批窗口" && approvalCards}
              {(dialog === "写回项目" || dialog === "提交到本地 Git") && (
                <Review
                  key={reviewId}
                  row={workspace.rows.find(
                    (r) =>
                      r.task.id === reviewId &&
                      r.task.state ===
                        (dialog === "写回项目" ? "等待验收" : "已应用"),
                  )}
                  dir={p.dir}
                  workspace={workspace}
                  commit={dialog === "提交到本地 Git"}
                  submit={async (op, opts) => {
                    const result = await run(op, opts);
                    workspace.refresh();
                    if (result) {
                      show("");
                      warn(
                        result.commit
                          ? "已提交到本地 Git · " + result.commit.slice(0, 8)
                          : "已写回原项目，可在「文件变更 → 原项目」检查并提交",
                      );
                    }
                  }}
                />
              )}
              {dialog === "文件权限" && (
                <>
                  <button
                    className={"permission " + (!write ? "active" : "")}
                    onClick={() => {
                      setDanger(false);
                      allow(false);
                      if (mode === "交叉复核") choose("单模型");
                      show("");
                    }}
                  >
                    <b>只读模式 · 适合咨询和审查</b>
                    <small>
                      支持文件工具的智能体可以查看项目副本。Relay
                      不会将修改写回原目录。只读不代表离线，云端智能体仍需处理你发送的内容。
                    </small>
                  </button>
                  <button
                    disabled={mode === "单模型" && target === "local"}
                    className={
                      "permission " + (write && !danger ? "active" : "")
                    }
                    onClick={() => {
                      setDanger(false);
                      allow(true);
                      show("");
                    }}
                  >
                    <b>副本开发 · 适合修改代码</b>
                    <small>
                      工作区干净时，允许执行者在独立副本里编辑和测试。核对差异后，在写回窗口点击「确认写回项目」才会修改原文件。
                    </small>
                  </button>
                  <button
                    className="permission dangerous"
                    disabled={mode === "单模型" && target === "local"}
                    onClick={() => {
                      allow(true);
                      setDanger(true);
                      show("");
                    }}
                  >
                    <b>
                      <TriangleAlert /> 全权限 · 高风险，仅限下一次任务
                    </b>
                    <small>
                      仅开发执行者使用。CLI
                      可以跳过工具确认并访问副本之外的文件、执行命令和联网，可能造成数据泄露或丢失。不能保证原项目只在写回时变化。发送一次后恢复审批。
                    </small>
                  </button>
                  {p && (
                    <label>
                      当前项目默认权限
                      <select
                        aria-label="当前项目默认权限"
                        value={p.defaultWrite ? "write" : "read"}
                        onChange={(e) =>
                          run("projectMode", {
                            pid: p.id,
                            mode: e.target.value,
                          })
                        }
                      >
                        <option value="read">只读模式</option>
                        <option value="write">副本开发</option>
                      </select>
                    </label>
                  )}
                  <small>
                    常规模式下，CLI
                    发起的审批每个任务首次弹窗提醒，后续可在右侧待审批查看。可一次批准本任务的常规副本编辑。已启动的
                    CLI 切到全权限后免 Relay 审批，原沙箱仍生效。
                  </small>
                  <small>
                    本地模型只支持文本问答。群聊并行回复，只有首位执行者可开发。交叉复核需使用副本开发，切换到只读会返回单模型。实际可用工具受各
                    CLI 权限控制。
                  </small>
                </>
              )}
              {dialog === "新建项目" && (
                <>
                  <label>
                    项目名称
                    <input
                      autoFocus
                      placeholder="我的项目"
                      value={form.name}
                      onChange={(e) => edit({ ...form, name: e.target.value })}
                    />
                  </label>
                  <label>
                    本地目录
                    <input
                      placeholder="留空创建独立 Git 仓库"
                      value={form.dir}
                      onChange={(e) => edit({ ...form, dir: e.target.value })}
                    />
                  </label>
                  <button
                    onClick={async () => {
                      let b = await run("folder");
                      if (b?.dir) edit({ ...form, dir: b.dir });
                    }}
                  >
                    <FolderOpen />
                    选择本地 Git 根目录
                  </button>
                  <button
                    className="primary"
                    onClick={async () => {
                      if (await run("create", form)) show("");
                    }}
                  >
                    创建项目
                  </button>
                </>
              )}
              {dialog === "选择模型" && (
                <>
                  {agents.map((k) => (
                    <div key={k} className="model">
                      <button
                        className={target === k ? "active" : ""}
                        onClick={() => {
                          aim(k);
                          if (k === "local") allow(false);
                        }}
                      >
                        <Avatar a={k} size={22} />
                        {labels[k]}
                        {target === k && <Check />}
                      </button>
                      {modelSelect(k, form, (v) => {
                        aim(k);
                        if (k === "local") allow(false);
                        edit(selectModel(form, k, v));
                      })}
                      <Effort x={form} k={k} info={d.status[k]} change={edit} />
                    </div>
                  ))}
                  {limits}
                  <small>
                    群聊默认并行，也可用 @ 指定成员。交叉复核时所选 CLI
                    规划并审查，另一位按左侧顺位执行。图片仅支持首位为 Codex。
                  </small>
                </>
              )}
              {dialog === "工作台设置" && (
                <>
                  <div className="line">
                    <Avatar a="user" />
                    用户
                    <button
                      className="end"
                      onClick={() => update({ dark: !layout.dark })}
                    >
                      {layout.dark ? "浅色" : "深色"}主题
                    </button>
                    <button onClick={() => show("布局设置")}>布局设置</button>
                  </div>
                  <h3>连接与模型</h3>
                  {agents.map((k) => (
                    <div className="line" key={k}>
                      <Avatar a={k} size={23} />
                      {labels[k]}
                      <small className="end">{d.status[k].version}</small>
                    </div>
                  ))}
                  <label>
                    自动调度偏好
                    <select
                      value={form.prefer}
                      onChange={(e) =>
                        edit({ ...form, prefer: e.target.value })
                      }
                    >
                      {agents.map((k) => (
                        <option value={k} key={k}>
                          {labels[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <h3>额度与上下文</h3>
                  <label>
                    自动压缩阈值 · tokens
                    <select
                      value={form.threshold || 0}
                      onChange={(e) =>
                        edit({
                          ...form,
                          threshold: +e.target.value || undefined,
                        })
                      }
                    >
                      {[
                        0, 6000, 12000, 24000, 32000, 48000, 64000, 96000,
                        128000,
                      ].map((n) => (
                        <option key={n} value={n}>
                          {n
                            ? n.toLocaleString()
                            : "默认 · " + (form.save ? "12,000" : "32,000")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    达到阈值后压缩本地历史。实际发送量仍受模型窗口和输入预算保护。连接完成后连续
                    1 小时没有进展才停止，审批不计时。
                  </small>
                  {limits}
                  <small>
                    DeepSeek Harness ·
                    官方额度暂不可获取。右侧模型看板展开额度，可设置保留线。
                  </small>
                  {Object.entries({
                    compress: "摘要字符上限（300–8000）",
                  }).map(([k, v]) => (
                    <label key={k}>
                      {v}
                      <input
                        type="number"
                        value={form[k]}
                        onChange={(e) =>
                          edit({ ...form, [k]: +e.target.value })
                        }
                      />
                    </label>
                  ))}
                  <label>
                    节省额度 · 短问答优先本地
                    <input
                      type="checkbox"
                      checked={form.save}
                      onChange={(e) =>
                        edit({ ...form, save: e.target.checked })
                      }
                    />
                  </label>

                  <small>
                    仅限本机 · 远程访问及 Drive
                    同步关闭。在线表示可执行文件或模型已检测到，授权以调用结果为准。
                  </small>
                </>
              )}
              {["工作台设置", "选择模型"].includes(dialog) && (
                <button
                  className="primary"
                  onClick={async () => {
                    if (await run("settings", { settings: form })) show("");
                  }}
                >
                  保存设置
                </button>
              )}
              {dialog === "布局设置" && (
                <>
                  {layout.order.map((n, i) => (
                    <div className="line" key={n}>
                      {panels[n]}
                      <button
                        className="end"
                        disabled={!i}
                        onClick={() => {
                          let order = [...layout.order];
                          order.splice(i, 1);
                          order.splice(i - 1, 0, n);
                          update({ order });
                        }}
                      >
                        <ChevronUp />
                        上移
                      </button>
                      <button
                        onClick={() =>
                          update({
                            hide: layout.hide.includes(n)
                              ? layout.hide.filter((x) => x !== n)
                              : [...layout.hide, n],
                          })
                        }
                      >
                        {layout.hide.includes(n) ? "显示" : "隐藏"}
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => {
                      layoutSet({ ...defaults, dark: layout.dark });
                      max(-1);
                      show("");
                    }}
                  >
                    <RotateCcw />
                    恢复默认布局
                  </button>
                </>
              )}
              {dialog === "对话上下文" && c?.context && (
                <>
                  <div className="ctxSummary">
                    <div className="line">
                      <strong>
                        ≈ {c.context.used.toLocaleString()} tokens
                      </strong>
                      <small className="end">自动压缩已开启</small>
                    </div>
                    <progress
                      value={c.context.used}
                      max={c.context.threshold}
                    />
                    <small>
                      本对话历史估算 · 达到{" "}
                      {c.context.threshold.toLocaleString()} 时压缩
                    </small>
                  </div>
                  <small>
                    仅统计 Relay
                    保留的摘要与近期消息。项目记忆、附件、工具输出及模型内部提示会另占空间。压缩保留原文，不额外调用模型。
                  </small>
                  <b>各智能体最近用量</b>
                  <div className="ctxAgents">
                    {agents.map((k) => {
                      const a = c.context.samples[k];
                      return (
                        <div key={k}>
                          <div className="line">
                            <Avatar a={k} size={19} />
                            <b>{labels[k]}</b>
                            <span className="end">
                              {a
                                ? (a.estimated ? "≈ " : "") +
                                  a.used.toLocaleString() +
                                  (a.size
                                    ? " / " + a.size.toLocaleString()
                                    : "")
                                : "暂无记录"}
                            </span>
                          </div>
                          {a && (
                            <small>
                              {a.source} · {time(a.at)}
                              {a.size
                                ? " · " +
                                  ((a.used * 100) / a.size).toFixed(1) +
                                  "%"
                                : " · 窗口上限未知"}
                              {a.rotate ? " · 已切换为摘要" : ""}
                            </small>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <small>
                    Codex 每次使用临时线程。原生会话达到已知窗口的 75%
                    时换新。未报告窗口的会话使用本地估算保护，不代表官方额度。
                  </small>
                  {c.context.at && (
                    <>
                      <b>
                        已压缩 {c.context.count} 次 · {c.context.reason}
                      </b>
                      <small>
                        {new Date(c.context.at).toLocaleString("zh-CN")} ·
                        已整理前 {c.context.through} 条消息
                      </small>
                      <details>
                        <summary>查看本对话摘要</summary>
                        <pre className="ctxText">{c.context.summary}</pre>
                      </details>
                    </>
                  )}
                  <div className="line">
                    <button onClick={mem}>
                      <Brain />
                      项目记忆
                    </button>
                    <button
                      className="primary end"
                      disabled={
                        !c.messages.length ||
                        busy ||
                        c.context.through === c.messages.length
                      }
                      onClick={async () => {
                        if (await run("compact"))
                          warn("已压缩当前对话，下次从摘要继续");
                      }}
                    >
                      立即压缩
                    </button>
                  </div>
                </>
              )}
              {dialog === "共享记忆" && (
                <>
                  <small>
                    {p.name} · {p.dir}
                  </small>
                  <textarea
                    rows={12}
                    value={form.memory}
                    onChange={(e) => edit({ ...form, memory: e.target.value })}
                  />
                  <b>阶段摘要 · 本地截取</b>
                  <textarea
                    rows={5}
                    value={form.summary}
                    onChange={(e) => edit({ ...form, summary: e.target.value })}
                  />
                  <div className="line">
                    <button
                      onClick={async () => {
                        show("对话上下文");
                      }}
                    >
                      查看与压缩上下文
                    </button>
                    <button
                      onClick={() => {
                        if (confirm("清空项目记忆及摘要？原始对话保留。"))
                          edit({ ...form, memory: "", summary: "" });
                      }}
                    >
                      清空
                    </button>
                    <button
                      onClick={() => {
                        let a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob([form.memory + "\n\n" + form.summary]),
                        );
                        a.download = p.name + ".md";
                        a.click();
                        URL.revokeObjectURL(a.href);
                      }}
                    >
                      <Download />
                      Markdown
                    </button>
                  </div>
                  <button
                    onClick={() =>
                      run("reset").then((b) => b && warn("下次将新建 CLI 会话"))
                    }
                  >
                    断开当前对话原生会话
                  </button>
                  <button
                    className="primary"
                    onClick={async () => {
                      if (
                        await run("memory", {
                          memory: form.memory,
                          summary: form.summary,
                        })
                      )
                        show("");
                    }}
                  >
                    保存项目记忆
                  </button>
                </>
              )}
              {dialog === "文件差异" && (
                <>
                  <b>{form.name}</b>
                  <Patch patch={form.patch} />
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
