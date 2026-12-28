import { Connections } from "./Connections";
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
import {
  Lang,
  DialogId,
  normalizeLang,
  t,
  agentLabel,
  agentShortLabel,
  agentSubtitle,
  authorLabel,
  authorAgentKey,
  isUserAuthor,
  modeLabel,
  modeShortLabel,
  modeHint,
  routeLabel,
  panelTitle,
  dialogTitle,
  stateLabel,
  stepLabel,
  fileKindLabel,
  approvalKindLabel,
  statusVersionLabel,
  contextReasonLabel,
  meterSourceLabel,
  projectNameLabel,
  chatTitleLabel,
  formatTime,
  formatShortDateTime,
  formatDateTime,
  formatDuration,
  formatFilesCount,
} from "./i18n";
import { StageStats, assignmentList, stageName, progressLabel } from "./Stages";
import { DependencyMap, ContinueTask } from "./TaskGraph";
import "./style.css";
const agentKeys = ["codex", "agy", "deepseek", "local"];
const modeKeys = ["单模型", "多模型", "交叉复核", "群聊", "自动调度"];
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
const formatTokens = (n: number) =>
  n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n);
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
function Avatar({
  a,
  size = 30,
  lang = "en",
}: {
  a: string;
  size?: number;
  lang?: Lang;
}) {
  const [missing, setMissing] = use(false);
  const logo = (
    { codex: "codex.png", agy: "agy.svg", deepseek: "deepseek.png" } as Record<
      string,
      string
    >
  )[a];
  const label = agentLabel(lang, a);
  return (
    <span className={"avatar " + a} style={{ width: size, height: size }}>
      {a === "local" ? (
        <Box size={size * 0.66} />
      ) : logo && !missing && import.meta.env.VITE_RELAY_PUBLIC !== "1" ? (
        <img src={"/" + logo} alt={label} onError={() => setMissing(true)} />
      ) : logo ? (
        <b style={{ fontSize: size * 0.43 }}>{label[0]}</b>
      ) : a && a !== "user" ? (
        <Box size={size * 0.66} />
      ) : null}
    </span>
  );
}
function Code({ children, lang = "en" }: any) {
  const [ok, set] = use(false),
    ref = useRef<HTMLPreElement>(null);
  return (
    <pre ref={ref}>
      <button
        title={t(lang, "copyCode")}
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
  const [dialog, show] = use<DialogId>(""),
    [form, edit] = use<any>({}),
    [notice, warn] = use(""),
    [search, find] = use(""),
    [online, connect] = use(true),
    [text, type] = use(""),
    [mode, choose] = use("单模型"),
    [selected, aim] = use(""),
    [write, allow] = use(false),
    [danger, setDanger] = use(false),
    [files, attach] = use<any[]>([]),
    [latest, jump] = use(true),
    [full, max] = use(-1),
    [taskIndex, pick] = use(0),
    [tick, clock] = use(Date.now()),
    [menu, toggle] = use(""),
    [routing, setRouting] = use("smart"),
    [arch, archives] = use(false);
  const sending = useRef(false),
    previousPending = useRef(false),
    stateSeq = useRef(0);
  async function syncState() {
    const seq = ++stateSeq.current;
    try {
      const b = await (await fetch("/state")).json();
      if (seq === stateSeq.current) {
        set(b);
        connect(true);
      }
    } catch {
      connect(false);
    }
  }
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
    let stream = new EventSource("/events");
    stream.onmessage = () => {
      syncState();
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
    setRouting("smart");
    choose("单模型");
    aim("");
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
  const agents: string[] = d?.settings.agentOrder || [];
  const target = agents.includes(selected) ? selected : agents[0] || "";
  const writable = (k: string) => !!d?.status[k]?.capabilities?.write;
  const group = agents.filter((k) => !d.status[k]?.capabilities?.manual);
  const lang: Lang = normalizeLang(d?.settings?.lang ?? localStorage.lang);
  useEffect(() => {
    localStorage.lang = lang;
    document.documentElement.lang = lang;
    document.title = t(lang, "appTitle");
  }, [lang]);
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
    show(commit ? "commit" : "writeback");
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
    if (mode === "单模型" && !writable(target)) allow(false);
  }, [target, mode, currentChat?.id, project?.defaultWrite]);
  useEffect(() => {
    if (d?.approvals?.length)
      layoutSet((v) =>
        v.fold.includes(3) ? { ...v, fold: v.fold.filter((n) => n !== 3) } : v,
      );
  }, [d?.approvals?.length]);
  useEffect(() => {
    const pending = d?.approvals || [];
    if (!pending.length) {
      if (dialog === "approvals" && previousPending.current) show("");
      previousPending.current = false;
      return;
    }
    previousPending.current = true;
    if (dialog && dialog !== "approvals") return;
    const unseen = pending.filter(
      (a: any) => !sessionStorage.getItem("seen:" + a.tid),
    );
    if (unseen.length) {
      for (const a of unseen) sessionStorage.setItem("seen:" + a.tid, "1");
      show("approvals");
    }
  }, [d?.approvals, dialog]);
  if (!d)
    return (
      <div className="loading">
        {online ? t(lang, "connecting") : t(lang, "cannotConnect")}
      </div>
    );
  const projects = d.projects.filter((p: any) => !p.archived);
  const valid = d.chats.filter((c: any) =>
    projects.some((p: any) => p.id === c.pid),
  );
  const c = valid.find((x: any) => x.id === cid) || valid[0],
    p = projects.find((x: any) => x.id === c?.pid) || projects[0],
    tActiveTask = c?.tasks[taskIndex],
    activeTasks =
      c?.tasks.filter((v: any) => c.activeIds?.includes(v.id)) || [],
    busy = !!activeTasks.length;
  const historicalBlock =
    tActiveTask?.end &&
    /未提交变更|uncommitted (?:item|change)/i.test(tActiveTask.error || "") &&
    workspace.state &&
    !workspace.state.error &&
    !workspace.state.files.length;
  const canUpgrade = (task: any) =>
    !task.full &&
    task.steps.some((s: any) => s.write && !s.end) &&
    (task.plan ?? task.steps).every(
      (s: any) => !s.write || d.status[s.agent]?.capabilities?.full,
    );
  const manage = () => show("connections");
  function moveAgent(index: number, delta: number) {
    const order = [...agents];
    order.splice(index + delta, 0, order.splice(index, 1)[0]);
    run("agentOrder", { order });
  }
  function toggleFull() {
    if (!danger && mode === "单模型" && !d.status[target]?.capabilities?.full) {
      warn(t(lang, "channelNoFull"));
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
      if (
        /未提交|工作区|暂存区|文件已变化|uncommitted|working tree|staging area|file.*changed/i.test(
          e.message,
        )
      ) {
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
  async function switchLang(next: Lang) {
    if (next === lang) return;
    localStorage.lang = next;
    edit((v: any) => ({ ...v, lang: next }));
    await run("lang", { lang: next });
  }
  const settings = () => {
    edit(structuredClone(d.settings));
    show("settings");
  };
  const mem = () => {
    edit({ ...p });
    show("memory");
  };
  const create = () => {
    edit({ name: "", dir: "" });
    show("newProject");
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
        show("context");
      }
      return;
    }
    if (!target) return manage();
    const message = {
      routing,
      parallel: ["smart", "rules"].includes(routing)
        ? undefined
        : routing === "parallel",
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
        title={t(lang, "moreTitle")}
        className="more"
        onClick={() => toggle(menu === k ? "" : k)}
      >
        <Ellipsis />
      </button>
    );
  }
  function modelSelect(k: string, x: any, change: (m: string) => void) {
    const info = d.status[k];
    if (info.capabilities?.manual)
      return (
        <small>
          {t(lang, "apiSingleModelBadge", { model: info.models[0] })}
        </small>
      );
    if (k === "deepseek")
      return (
        <small>
          {info.ok
            ? lang === "zh-CN"
              ? "deepseek-flash · 账号通道"
              : "deepseek-flash · Account Channel"
            : statusVersionLabel(lang, info.version || "Harness CLI 不可用")}
        </small>
      );
    return k === "codex" && !info.models.length ? (
      <input
        aria-label={t(lang, "codexModelIdAria")}
        value={x.models[k] || ""}
        placeholder={
          d.detecting
            ? t(lang, "loadingOfficialModels")
            : t(lang, "codexModelPlaceholder")
        }
        onChange={(e) => change(e.target.value)}
      />
    ) : (
      <select
        aria-label={t(lang, "agentModelAria", { name: agentLabel(lang, k) })}
        value={x.models[k] || ""}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">
          {k === "local"
            ? d.status.local.models[0] || t(lang, "serviceUnavailable")
            : info.defaultModel
              ? t(lang, "defaultPrefix") + info.modelNames[info.defaultModel]
              : t(lang, "cliDefault")}
        </option>
        {x.models[k] && !info.models.includes(x.models[k]) && (
          <option value={x.models[k]}>
            {x.models[k]}
            {t(lang, "unlistedSuffix")}
          </option>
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
  const plannedMode =
    mode === "自动调度" &&
    routing === "smart" &&
    !danger &&
    !files.some((f) => f.type?.startsWith("image/"));
  const planControls = ["settings", "models"].includes(dialog) && (
    <section className="dispatchSetup">
      <label>
        {t(lang, "planner")}
        <select
          data-planner
          value={form.planner || ""}
          onChange={(e) => edit({ ...form, planner: e.target.value })}
        >
          <option value="">{t(lang, "defaultPlanner")}</option>
          {group.filter(writable).map((k) => (
            <option key={k} value={k}>
              {agentLabel(lang, k, d.names)}
              {form.models[k] ? " · " + form.models[k] : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="line">
        <b>{t(lang, "workerPool")}</b>
        <button
          type="button"
          className="end"
          onClick={() => edit({ ...form, workers: undefined })}
        >
          {!form.workers && <Check />}
          {t(lang, "allWorkers")}
        </button>
      </div>
      <div className="workerList">
        {group.map((k) => {
          const chosen: string[] = form.workers ?? group;
          return (
            <label key={k}>
              <input
                type="checkbox"
                data-worker={k}
                disabled={k === form.planner}
                checked={k !== form.planner && chosen.includes(k)}
                onChange={(e) =>
                  edit({
                    ...form,
                    workers: e.target.checked
                      ? [...chosen, k]
                      : chosen.filter((v) => v !== k),
                  })
                }
              />
              {agentShortLabel(lang, k, d.names)}
            </label>
          );
        })}
      </div>
      <small>{t(lang, "workerHelp")}</small>
      <label className="repairToggle">
        <input
          type="checkbox"
          data-auto-repair
          checked={form.autoRepair !== false}
          onChange={(e) => edit({ ...form, autoRepair: e.target.checked })}
        />
        {lang === "zh-CN"
          ? "终审发现问题时自动局部返工"
          : "Automatically rework flagged branches"}
      </label>
      <small>
        {lang === "zh-CN"
          ? "只自动返工一次，重做被指出的问题和受影响的下游，随后再次终审。额外调用会消耗额度。"
          : "One automatic correction pass repeats flagged work and downstream dependencies, then reviews again. Extra calls use quota."}
      </small>
    </section>
  );
  const limits = (
    <>
      {codexInfo && (
        <section className="quota">
          <div className="line">
            <b>
              {t(lang, "codexQuotaTitle", {
                plan: codexInfo.plan?.toUpperCase() || "",
              }).replace("  ·", " ·")}
            </b>
            <button
              className="end"
              disabled={d.detecting}
              onClick={() => run("detect")}
            >
              <RefreshCw />
              {d.detecting ? t(lang, "checking") : t(lang, "refreshAll")}
            </button>
          </div>
          {codexInfo.windows?.length ? (
            codexInfo.windows.map((w: any, i: number) => {
              const period =
                w.minutes === 10080
                  ? t(lang, "weekly")
                  : w.minutes === null
                    ? t(lang, "windowFallback", { n: i + 1 })
                    : w.minutes % 60 === 0
                      ? t(lang, "hoursUnit", { n: w.minutes / 60 })
                      : t(lang, "minutesUnit", { n: w.minutes });
              return (
                <div key={i} className="quotaRow">
                  <span>
                    {t(lang, "periodLeft", { period, pct: w.remaining })}
                  </span>
                  <small>
                    {w.resetsAt
                      ? t(lang, "resetsPrefix") +
                        formatShortDateTime(lang, w.resetsAt)
                      : t(lang, "resetUnavailable")}
                  </small>
                </div>
              );
            })
          ) : (
            <small>
              {d.detecting ? t(lang, "readingQuota") : t(lang, "unavailable")}
            </small>
          )}
          {codexInfo.quotaAt && (
            <small>
              {t(lang, "updatedQuotaAt", {
                time: formatTime(lang, codexInfo.quotaAt),
              })}
            </small>
          )}
        </section>
      )}
      {d.status.agy && (
        <section className="quota">
          <b>{t(lang, "agyQuotaTitle")}</b>
          {d.status.agy.quota ? (
            d.status.agy.quota
              .trim()
              .split(/\r?\n/)
              .map((line: string, i: number) => {
                const [family, window, remaining, reset] = line.split("\t");
                if (!remaining) return <pre key={i}>{line}</pre>;
                const period =
                  window === "Weekly Limit Remaining"
                    ? t(lang, "weekly")
                    : window === "Five Hour Limit Remaining"
                      ? t(lang, "fiveHours")
                      : window;
                const groupLabel =
                  family === "Gemini Models"
                    ? "Gemini"
                    : family === "Claude and GPT models"
                      ? t(lang, "claudeAndGpt")
                      : family;
                return (
                  <div className="quotaRow" key={i}>
                    <span>
                      {t(lang, "agyQuotaLine", {
                        group: groupLabel,
                        period,
                        pct: remaining,
                      })}
                    </span>
                    <small>
                      {reset && Number.isFinite(Date.parse(reset))
                        ? t(lang, "resetsPrefix") +
                          formatShortDateTime(lang, reset)
                        : t(lang, "resetUnavailable")}
                    </small>
                  </div>
                );
              })
          ) : (
            <p>
              {d.detecting ? t(lang, "readingQuota") : t(lang, "unavailable")}
            </p>
          )}
        </section>
      )}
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
        dialog === "approvals" &&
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
        title={t(lang, "fullForTaskTooltip")}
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
        {t(lang, "fullForTask")}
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
            {t(lang, "allowAllCount", { count: pending.length })}
          </button>
          <button
            disabled={!pending.length}
            className="bad"
            onClick={() => batch("deny")}
          >
            {t(lang, "denyAll")}
          </button>
        </div>
      )}
      {!pending.length && <small>{t(lang, "noPendingApprovals")}</small>}
      {workspace.ready.map((row) => (
        <button className="file" key={row.task.id} onClick={() => review(row)}>
          <GitBranch />
          <span>{row.task.title}</span>
          <small className="end">
            {t(lang, "writebackFilesBtn", {
              files: formatFilesCount(lang, row.task.files.length),
            })}
          </small>
        </button>
      ))}

      {pending.map((a: any) => {
        const reply = (choice: string) =>
          decide("approval", { id: a.id, tid: a.tid, choice }, [a.id]);
        const isTurnPerm =
          a.type === "permissions" ||
          a.kind === "本轮扩展权限" ||
          a.kind === "Turn permissions";
        return (
          <section className="approvalCard" key={a.id}>
            <div className="line">
              <TriangleAlert />
              <b>
                {t(lang, "awaitingApprovalAgent", {
                  name: agentLabel(lang, a.agent, d.names),
                })}
              </b>
              <small className="end">
                {projectNameLabel(lang, a.project)} ·{" "}
                {a.write ? t(lang, "modeCopyDev") : t(lang, "modeReadOnlyTask")}
              </small>
            </div>
            <strong>{approvalKindLabel(lang, a.kind, a.type)}</strong>
            {a.reason && <div>{a.reason}</div>}
            <pre>{a.detail}</pre>
            <small>{t(lang, "workingDirPrefix", { cwd: a.cwd })}</small>
            <small>
              {a.edit
                ? t(lang, "approvalEditHint")
                : t(lang, "approvalGeneralHint")}
            </small>
            <div className="line">
              <button className="primary" onClick={() => reply("once")}>
                <Check />
                {isTurnPerm ? t(lang, "allowTurn") : t(lang, "allowOnce")}
              </button>
              <button className="bad" onClick={() => reply("deny")}>
                {t(lang, "deny")}
              </button>
              {!a.sensitive && (
                <button onClick={() => reply("task")}>
                  {t(lang, "allowSameForTask")}
                </button>
              )}
              {a.edit && (
                <button className="primary" onClick={() => reply("edits")}>
                  {t(lang, "allowCopyEditsForTask")}
                </button>
              )}
              {a.canUpgrade && fullButton(a.tid, a.cid)}
            </div>
            {a.canUpgrade && (
              <small className="bad">{t(lang, "fullWarningText")}</small>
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
              title={t(lang, "collapseSidebar")}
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
            {t(lang, "newChatBtn")}
            <Plus className="end" />
          </button>
          <label className="search">
            <Search />
            <input
              placeholder={t(lang, "searchHistoryPlaceholder")}
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <div className="nav">
            <div className="cap">
              {t(lang, "projectsCap")}
              <button
                title={t(lang, "viewArchived")}
                className="end"
                onClick={() => archives(!arch)}
              >
                <Archive />
              </button>
              <button title={t(lang, "newProjectTitle")} onClick={create}>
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
                        {projectNameLabel(lang, v.name)}
                        {v.archived ? t(lang, "archivedSuffix") : ""}
                      </span>
                    </button>
                    {menuBtn(v.id)}
                  </div>
                  {menu === v.id && (
                    <div className="popup">
                      <button
                        onClick={() => {
                          let name = prompt(
                            t(lang, "renamePrompt"),
                            projectNameLabel(lang, v.name),
                          );
                          if (name) run("rename", { pid: v.id, name });
                        }}
                      >
                        <Pen />
                        {t(lang, "rename")}
                      </button>
                      <button onClick={() => run("archive", { pid: v.id })}>
                        <Archive />
                        {v.archived ? t(lang, "restore") : t(lang, "archive")}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            <div className="cap">{t(lang, "historyCap")}</div>
            {valid
              .filter((x: any) =>
                search
                  ? JSON.stringify(x.messages)
                      .toLowerCase()
                      .includes(search.toLowerCase()) ||
                    chatTitleLabel(lang, x.title)
                      .toLowerCase()
                      .includes(search.toLowerCase()) ||
                    x.title.toLowerCase().includes(search.toLowerCase())
                  : x.pid === p?.id,
              )
              .sort((a: any, b: any) => Number(!!b.pin) - Number(!!a.pin))
              .map((x: any) => (
                <div key={x.id} className="rel">
                  <div className={"row " + (c === x ? "active" : "")}>
                    <button
                      title={chatTitleLabel(lang, x.title)}
                      onClick={() => {
                        select(x.id);
                        if (narrow) update({ l: true });
                      }}
                    >
                      {x.pin ? <Pin /> : <MessageSquare />}
                      <span>{chatTitleLabel(lang, x.title)}</span>
                      {!!x.context?.used && (
                        <small
                          className="ctxBadge"
                          title={t(lang, "ctxBadgeTitle", {
                            used: x.context.used,
                            threshold: x.context.threshold,
                          })}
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
                        {x.pin ? t(lang, "unpin") : t(lang, "pin")}
                      </button>
                      <button
                        onClick={() =>
                          confirm(t(lang, "deleteChatConfirm")) &&
                          run("delete", { cid: x.id, confirm: true })
                        }
                      >
                        <Trash2 />
                        {t(lang, "deleteChat")}
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
          <section className="agents">
            <div className="cap">
              {t(lang, "agentsCap")}
              <button title={t(lang, "manageAgentsTitle")} onClick={manage}>
                <Plus />
                {t(lang, "addManageBtn")}
              </button>
              <button
                title={t(lang, "redetect")}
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
                  title={statusVersionLabel(lang, d.status[k].version)}
                  onClick={() => {
                    aim(k);
                    choose("单模型");
                    if (!writable(k)) allow(false);
                    if (narrow) update({ l: true });
                    input.current?.focus();
                  }}
                >
                  <Avatar a={k} size={24} lang={lang} />
                  <span>{agentLabel(lang, k, d.names)}</span>
                  <small className="end">
                    <i className={d.status[k].ok ? "green" : ""} />
                    {d.busyAgents?.includes(k)
                      ? t(lang, "statusRunning")
                      : d.status[k].ok
                        ? d.status[k].capabilities?.manual
                          ? t(lang, "statusConfigured")
                          : d.catalog?.[k]?.args
                            ? t(lang, "statusDetected")
                            : t(lang, "statusOnline")
                        : t(lang, "statusOffline")}
                  </small>
                </button>
                <button
                  title={t(lang, "moveUpAgent", {
                    name: agentLabel(lang, k, d.names),
                  })}
                  disabled={!i}
                  onClick={() => moveAgent(i, -1)}
                >
                  <ChevronUp />
                </button>
                <button
                  title={t(lang, "moveDownAgent", {
                    name: agentLabel(lang, k, d.names),
                  })}
                  disabled={i === agents.length - 1}
                  onClick={() => moveAgent(i, 1)}
                >
                  <ChevronDown />
                </button>
              </div>
            ))}
            {(d.connections || [])
              .filter((e: any) => e.kind === "web")
              .map((e: any) => (
                <a
                  href={e.url}
                  key={e.id}
                  className="webLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t(lang, "openWebOnlyTitle", { url: e.url })}
                >
                  <span>✦</span>
                  {e.name}
                  <ExternalLink className="end" />
                </a>
              ))}
          </section>
          <footer>
            <button onClick={settings}>
              <Avatar a="user" lang={lang} />
              {t(lang, "userLabel")}
            </button>
            <button
              data-relay-theme="true"
              title={t(lang, "themeTitle")}
              className="end"
              onClick={() => update({ dark: !layout.dark })}
            >
              {layout.dark ? <Sun /> : <Moon />}
            </button>
            <button title={t(lang, "settingsTitle")} onClick={settings}>
              <Settings />
            </button>
          </footer>
          <div className="handle left" onPointerDown={(e) => drag("left", e)} />
        </aside>
      )}
      <main>
        <header>
          {layout.l && (
            <button
              title={t(lang, "expandSidebar")}
              onClick={() => update({ l: false })}
            >
              <PanelLeft />
            </button>
          )}
          <span className="crumb" title={p?.dir}>
            <Folder />
            {projectNameLabel(lang, p?.name)}
            <ChevronRight />
          </span>
          <strong>{chatTitleLabel(lang, c?.title)}</strong>
          {!!pending.length && (
            <button className="pendingTag" onClick={() => show("approvals")}>
              <ShieldCheck />
              {t(lang, "pendingApprovalsTag", { count: pending.length })}
            </button>
          )}
          <button
            title={t(lang, "sharedMemoryTitle")}
            className="end"
            disabled={!p}
            onClick={mem}
          >
            <Brain />
          </button>
          <button
            title={t(lang, "toggleWorkspaceTitle")}
            onClick={() => update({ r: !layout.r })}
          >
            <PanelRight />
          </button>
        </header>
        {!online && <div className="alert">{t(lang, "reconnecting")}</div>}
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
              <h1>{t(lang, "welcomeTitle")}</h1>
              {agents.length ? (
                <p>{t(lang, "welcomeSub")}</p>
              ) : (
                <>
                  <p>{t(lang, "welcomeEmptySub")}</p>
                  <button className="primary" onClick={manage}>
                    <Plus />
                    {t(lang, "addAgentBtn")}
                  </button>
                </>
              )}
              <div className="choices">
                {agents.map((k) => (
                  <button
                    className={target === k ? "chosen" : ""}
                    key={k}
                    onClick={() => {
                      aim(k);
                      choose("单模型");
                      if (!writable(k)) allow(false);
                      input.current?.focus();
                    }}
                  >
                    <Avatar a={k} size={35} lang={lang} />
                    <b>{agentShortLabel(lang, k, d.names)}</b>
                    <small>{agentSubtitle(lang, k, d.status[k])}</small>
                  </button>
                ))}
              </div>
              {!c && (
                <button
                  className="primary"
                  onClick={() => (p ? run("chat", { pid: p.id }) : create())}
                >
                  {t(lang, "startNewChat")}
                </button>
              )}
            </div>
          ) : (
            c.messages.map((m: any, i: number) => (
              <article key={i}>
                <Avatar a={authorAgentKey(m.author)} size={34} lang={lang} />
                <div className="body">
                  <div className="meta">
                    <b>{authorLabel(lang, m.author)}</b>
                    {m.stage && (
                      <small>
                        {m.stageNumber &&
                          stageName(lang, m.stageNumber) +
                            " · " +
                            m.node +
                            " · "}
                        {m.kind
                          ? routeLabel(lang, m.kind, m.write)
                          : stepLabel(lang, m.stage)}
                        {m.attempt > 1 && " · ×" + m.attempt}
                      </small>
                    )}
                    <time>{formatTime(lang, m.time)}</time>
                    <button
                      className="end"
                      title={t(lang, "copyMessageTitle")}
                      onClick={() => {
                        navigator.clipboard.writeText(m.text);
                        warn(t(lang, "copied"));
                      }}
                    >
                      <Copy />
                    </button>
                    {isUserAuthor(m.author) && (
                      <button
                        title={t(lang, "resendMessageTitle")}
                        disabled={busy}
                        onClick={() => {
                          if (confirm(t(lang, "resendMessageConfirm")))
                            send(m.text);
                        }}
                      >
                        <RotateCcw />
                      </button>
                    )}
                  </div>
                  <div
                    className={
                      "markdown " + (isUserAuthor(m.author) ? "bubble" : "")
                    }
                  >
                    <Markdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[highlight]}
                      components={{
                        pre: (props) => <Code {...props} lang={lang} />,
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
                          ? t(lang, "waitingReply")
                          : t(lang, "noReplyBody"))}
                    </Markdown>
                  </div>
                  {m.error && m.text && <div className="alert">{m.error}</div>}
                  {m.files?.map((v: string) => (
                    <small key={v}>📎 {v}</small>
                  ))}
                  {m.kind === "planner" &&
                    c.tasks.find(
                      (v: any) =>
                        v.id === m.task && v.engine === "dag" && v.plan,
                    ) && (
                      <DependencyMap
                        key={m.task}
                        lang={lang}
                        task={c.tasks.find((v: any) => v.id === m.task)}
                      />
                    )}
                  {m.kind === "planner" &&
                    assignmentList(
                      c.tasks.find((v: any) => v.id === m.task),
                    ).map((s: any) => (
                      <details
                        className="assignmentRow"
                        key={s.node ? "node-" + s.node : s.agent}
                      >
                        <summary>
                          {s.node && (
                            <strong>
                              {stageName(lang, s.stage)} · {s.node}
                            </strong>
                          )}
                          <Avatar a={s.agent} size={18} lang={lang} />
                          <b>{agentShortLabel(lang, s.agent, d.names)}</b>
                          <span>
                            {s.draft || routeLabel(lang, s.kind, s.write)}
                          </span>
                          <small className="end">
                            {stateLabel(lang, s.state)}
                          </small>
                        </summary>
                        <div>
                          {s.dependsOn?.length > 0 && (
                            <small>
                              {lang === "zh-CN" ? "依赖 " : "Depends on "}
                              {s.dependsOn.join(", ")}
                              <br />
                            </small>
                          )}
                          {s.assignment || s.error || stateLabel(lang, s.state)}
                        </div>
                      </details>
                    ))}
                  {m.stage && (
                    <details>
                      <summary>{t(lang, "execLog")}</summary>
                      <pre>
                        {c.tasks.find((x: any) => x.id === m.task)?.log}
                      </pre>
                    </details>
                  )}
                </div>
              </article>
            ))
          )}
          {tActiveTask?.report && (
            <article>
              <img width={34} height={34} src="/relay.svg" />
              <div className="body markdown">
                <b>{t(lang, "relayLocalSummary")}</b>
                <Markdown>{tActiveTask.report}</Markdown>
              </div>
            </article>
          )}
        </div>
        <div className="bottom">
          {!latest && (
            <button className="latest" onClick={() => jump(true)}>
              <ArrowDown />
              {t(lang, "latestMessages")}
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
                {t(lang, "repoUncommitted", {
                  count: workspace.state.files.length,
                })}
              </button>
              <button
                onClick={() => {
                  setDanger(false);
                  allow(false);
                  if (mode === "交叉复核") choose("单模型");
                }}
              >
                {t(lang, "switchReadOnly")}
              </button>
            </div>
          )}
          {(danger || d.activeFull) && (
            <div className="dangerBar">
              <TriangleAlert />
              {danger ? t(lang, "dangerNextFull") : t(lang, "dangerActiveFull")}
              {danger && (
                <button onClick={toggleFull}>{t(lang, "turnOff")}</button>
              )}
            </div>
          )}
          {activeTasks.map((v: any) => (
            <div className="controls" key={v.id}>
              <LoaderCircle className="spin" />
              <span title={v.title}>{v.title}</span>
              {progressLabel(lang, v)}
              {v.steps
                .filter(
                  (s: any) => s.state === "执行中" || s.state === "等待审批",
                )
                .map(
                  (s: any) => agentLabel(lang, s.agent, d.names) || s.agentName,
                )
                .join(lang === "zh-CN" ? "、" : ", ")}{" "}
              · {stateLabel(lang, v.state)}
              {v.state === "已暂停" || v.state === "暂停中" ? (
                <>
                  <button
                    className="primary"
                    onClick={() => run("resume", { tid: v.id })}
                  >
                    <Play />
                    {t(lang, "startBtn")}
                  </button>
                  {v.steps[0]?.kind !== "planner" &&
                    !v.full &&
                    !d.status[target]?.capabilities?.manual && (
                      <button
                        onClick={() => run("resume", { tid: v.id, target })}
                      >
                        {t(lang, "handoffNextTo", {
                          name: agentLabel(lang, target, d.names),
                        })}
                      </button>
                    )}
                </>
              ) : (
                (v.steps[0]?.kind === "planner"
                  ? v.currentStage !== "review"
                  : !v.parallel &&
                    v.steps.some((s: any) => s.state === "待执行")) && (
                  <button onClick={() => run("pause", { tid: v.id })}>
                    <Pause />
                    {v.engine === "dag"
                      ? lang === "zh-CN"
                        ? "暂停派发"
                        : "Pause dispatch"
                      : t(lang, "pauseAfterStage")}
                  </button>
                )
              )}
              {canUpgrade(v) && fullButton(v.id, c.id)}
              {v.full && <b className="bad">{t(lang, "fullAllowedBadge")}</b>}
              <button
                title={t(lang, "stopGeneratingTitle")}
                onClick={() => run("stop", { tid: v.id })}
              >
                <Square />
                {v.recovery
                  ? lang === "zh-CN"
                    ? "停止并留存断点"
                    : "Stop & save"
                  : t(lang, "stopBtn")}
              </button>
            </div>
          ))}
          {!!c?.queue?.length && (
            <section className="promptQueue">
              <div className="controls">
                <b>{t(lang, "pendingQueueCount", { count: c.queue.length })}</b>
                <button
                  className="end"
                  onClick={() =>
                    run(c.queuePaused ? "queueStart" : "queuePause")
                  }
                >
                  {c.queuePaused ? t(lang, "startBtn") : t(lang, "pauseQueue")}
                </button>
              </div>
              {c.queue.map((v: any, i: number) => (
                <div className="controls" key={v.id}>
                  {i + 1} · {modeShortLabel(lang, v.mode)}{" "}
                  {v.full && <b className="bad">{t(lang, "fullAccessTag")}</b>}
                  <span title={v.text}>{v.text}</span>
                  {v.error && <b className="bad">{v.error}</b>}
                  <button
                    className="end"
                    title={t(lang, "moveUpMsgTitle")}
                    disabled={!i}
                    onClick={() => run("queueMove", { id: v.id, to: i - 1 })}
                  >
                    <ChevronUp />
                  </button>
                  <button
                    title={t(lang, "moveDownMsgTitle")}
                    disabled={i === c.queue.length - 1}
                    onClick={() => run("queueMove", { id: v.id, to: i + 1 })}
                  >
                    <ChevronDown />
                  </button>
                  <button
                    title={t(lang, "cancelQueueTitle")}
                    onClick={() => run("queueRemove", { id: v.id })}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </section>
          )}
          {modeHint(lang, mode) && (
            <small className="modeHint">
              {mode !== "自动调度"
                ? modeHint(lang, mode)
                : plannedMode
                  ? t(lang, "planHint")
                  : routing === "smart"
                    ? t(lang, "bypassHint")
                    : routing === "rules"
                      ? t(lang, "rulesHint")
                      : t(lang, "autoParallelTooltip")}
            </small>
          )}
          {historicalBlock ? (
            <small className="success">
              {t(lang, "historicalBlockBanner")}
            </small>
          ) : (
            tActiveTask?.error &&
            !tActiveTask.report && (
              <div className="alert">{tActiveTask.error}</div>
            )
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
                {[
                  ...group.map((k) => agentLabel(lang, k, d.names)),
                  t(lang, "mentionAll"),
                ].map((v) => (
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
              placeholder={t(lang, "composerPlaceholder")}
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
                      warn(t(lang, "attachLimitError"));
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
                title={t(lang, "attachTitle")}
                onClick={() => upload.current?.click()}
              >
                <Paperclip />
              </button>
              <button
                title={t(lang, "mentionTitle")}
                className="more"
                onClick={() => toggle("at")}
              >
                <AtSign />
              </button>
              <label>
                <Users />
                <select
                  data-relay-mode="true"
                  aria-label={t(lang, "workModeAria")}
                  value={mode}
                  onChange={(e) => {
                    choose(e.target.value);
                    setRouting("smart");
                    if (e.target.value === "单模型" && !writable(target))
                      allow(false);
                    if (e.target.value === "交叉复核") {
                      allow(true);
                      if (!writable(target)) aim(agents.find(writable) || "");
                    }
                  }}
                >
                  {modeKeys.map((v) => (
                    <option key={v} value={v}>
                      {modeLabel(lang, v)}
                    </option>
                  ))}
                </select>
              </label>
              {(mode === "自动调度" || mode === "多模型") && (
                <select
                  data-routing
                  value={routing}
                  title={
                    plannedMode
                      ? t(lang, "planHint")
                      : t(lang, "autoParallelTooltip")
                  }
                  aria-label={t(lang, "autoParallelTooltip")}
                  onChange={(e) => setRouting(e.target.value)}
                >
                  <option value="smart">
                    {t(
                      lang,
                      mode === "自动调度" ? "plannedRoute" : "smartRoute",
                    )}
                  </option>
                  {mode === "自动调度" && (
                    <option value="rules">{t(lang, "rulesRoute")}</option>
                  )}
                  <option value="single">{t(lang, "singleRoute")}</option>
                  <option value="parallel">{t(lang, "parallelSplit")}</option>
                </select>
              )}
              <button
                title={t(lang, "selectModelTitle")}
                onClick={() => {
                  if (!target) return manage();
                  edit(structuredClone(d.settings));
                  show("models");
                }}
              >
                {plannedMode && !d.settings.planner ? (
                  <Layers />
                ) : (
                  <Avatar
                    a={plannedMode ? d.settings.planner : target}
                    size={18}
                    lang={lang}
                  />
                )}
                <span>
                  {plannedMode
                    ? d.settings.planner
                      ? agentLabel(lang, d.settings.planner, d.names)
                      : t(lang, "planner")
                    : d.settings.models[target] ||
                      agentLabel(lang, target, d.names) ||
                      t(lang, "addAgentBtn")}
                </span>
                <ChevronDown />
              </button>
              <button
                title={t(lang, "contextMgmtTitle")}
                className="ctxButton"
                disabled={!c}
                onClick={() => show("context")}
              >
                <Layers />
                <span>
                  ≈{formatTokens(c?.context?.used || 0)} /{" "}
                  {formatTokens(c?.context?.threshold || 32000)}
                </span>
              </button>
              <button
                title={
                  busy && mode === "单模型"
                    ? t(lang, "addToQueueTitle")
                    : t(lang, "sendTitle")
                }
                className="send end"
                disabled={!target || !text.trim() || !c || !online}
                onClick={() => send()}
              >
                <ArrowUp />
              </button>
            </div>
          </div>
          <div className="hint">
            <button
              title={t(lang, "permBtnTitle")}
              onClick={() => show("permissions")}
            >
              <ShieldCheck />
              {danger
                ? t(lang, "permFullOnce")
                : write
                  ? t(lang, "permWrite")
                  : t(lang, "permReadOnly")}
              <ChevronDown />
            </button>
            <button
              className={danger ? "bad" : ""}
              aria-pressed={danger}
              onClick={toggleFull}
            >
              {danger
                ? t(lang, "restoreApproval")
                : busy
                  ? t(lang, "nextFullAccess")
                  : t(lang, "enableFullAccess")}
            </button>
            <span>{t(lang, "composerHint")}</span>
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
            {t(lang, "workspaceHeader")}
            <button
              title={t(lang, "layoutTitle")}
              className="end"
              onClick={() => show("layout")}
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
                          ? show("approvals")
                          : update({
                              fold: fold
                                ? layout.fold.filter((i) => i !== n)
                                : [...layout.fold, n],
                            })
                      }
                    >
                      {fold ? <ChevronRight /> : <ChevronDown />}
                      <Icon />
                      {panelTitle(lang, n)}
                    </button>
                    {n === 3 && (
                      <>
                        <small>
                          {pending.length}
                          {workspace.ready.length > 0
                            ? " · " +
                              t(lang, "pendingBadge") +
                              " " +
                              workspace.ready.length
                            : ""}
                        </small>
                        <button
                          className="windowBtn"
                          onClick={() => show("approvals")}
                        >
                          {t(lang, "viewModalBtn")}
                        </button>
                      </>
                    )}
                    {n === 1 && (
                      <small>
                        {workspace.state?.error
                          ? t(lang, "gitCheckFailed")
                          : workspace.state?.files.length
                            ? t(lang, "gitUncommittedCount", {
                                count: workspace.state.files.length,
                              })
                            : workspace.state
                              ? t(lang, "gitClean")
                              : t(lang, "gitChecking")}
                        {workspace.ready.length
                          ? t(lang, "pendingBatches", {
                              count: workspace.ready.length,
                            })
                          : workspace.state?.stale?.length
                            ? t(lang, "staleBatches", {
                                count: workspace.state.stale.length,
                              })
                            : ""}
                      </small>
                    )}
                    <button
                      className="end"
                      title={t(lang, "maximizeOrRestoreTitle")}
                      onClick={() => {
                        max(full === n ? -1 : n);
                        update({ fold: layout.fold.filter((i) => i !== n) });
                      }}
                    >
                      {full === n ? <Minimize2 /> : <Maximize2 />}
                    </button>
                    <button
                      title={t(lang, "hidePanelTitle")}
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
                        Avatar={(props: any) => (
                          <Avatar {...props} lang={lang} />
                        )}
                        labels={Object.fromEntries(
                          agents.map((k) => [k, agentLabel(lang, k, d.names)]),
                        )}
                        lang={lang}
                        open={(k: string) => {
                          aim(k);
                          if (!writable(k)) allow(false);
                          if (d.status[k]?.capabilities?.manual)
                            choose("单模型");
                          edit(structuredClone(d.settings));
                          show("models");
                        }}
                      />
                    ) : n === 0 ? (
                      <div className="content">
                        {tActiveTask ? (
                          <>
                            {taskIndex > 0 && (
                              <button
                                className="backTask"
                                onClick={() => pick(0)}
                              >
                                {t(lang, "backToLatestTask")}
                              </button>
                            )}
                            <div className="taskbar">
                              <select
                                aria-label={t(lang, "taskHistoryAria")}
                                value={taskIndex}
                                onChange={(e) => pick(+e.target.value)}
                              >
                                {c.tasks.map((v: any, i: number) => (
                                  <option value={i} key={i}>
                                    {formatTime(lang, v.start)} ·{" "}
                                    {modeShortLabel(lang, v.mode)}
                                  </option>
                                ))}
                              </select>
                              <small className="end">
                                {tActiveTask.full
                                  ? t(lang, "fullAllowedBadge") + " · "
                                  : ""}
                                {progressLabel(lang, tActiveTask)}
                                {stateLabel(lang, tActiveTask.state)}
                              </small>
                            </div>
                            {c.activeIds?.includes(tActiveTask.id) &&
                              canUpgrade(tActiveTask) && (
                                <div className="taskUpgrade">
                                  {fullButton(tActiveTask.id, c.id)}
                                  <small>{t(lang, "taskUpgradeHint")}</small>
                                </div>
                              )}
                            {tActiveTask.toolRequests > 0 && (
                              <small>
                                {t(lang, "toolAuditSummary", {
                                  requests: tActiveTask.toolRequests,
                                  actions: tActiveTask.approvalActions || 0,
                                })}
                              </small>
                            )}
                            {tActiveTask.recovery?.resumable && (
                              <ContinueTask
                                key={tActiveTask.id + "-" + tActiveTask.end}
                                task={tActiveTask}
                                lang={lang}
                                run={run}
                                disabled={busy || !!c.queue?.length}
                              />
                            )}
                            {tActiveTask.stageCount > 0 && (
                              <StageStats
                                lang={lang}
                                task={tActiveTask}
                                usage={d.usage}
                                onGraph={() => {
                                  max(-1);
                                  jump(false);
                                  requestAnimationFrame(() =>
                                    document
                                      .getElementById("plan-" + tActiveTask.id)
                                      ?.scrollIntoView({ block: "center" }),
                                  );
                                }}
                              />
                            )}
                            {(tActiveTask.plan
                              ? [tActiveTask.steps[0], ...tActiveTask.plan]
                              : tActiveTask.steps
                            ).map((s: any, i: number) => (
                              <div
                                className="step"
                                key={i}
                                title={stateLabel(lang, s.state)}
                              >
                                {s.state === "已完成" ? (
                                  <CheckCircle2 className="success" />
                                ) : s.state === "执行中" ? (
                                  <LoaderCircle className="spin" />
                                ) : s.state === "待执行" ? (
                                  <Circle />
                                ) : (
                                  <TriangleAlert className="bad" />
                                )}
                                <span
                                  className="stepScope"
                                  title={
                                    s.assignment ||
                                    s.scope ||
                                    s.warning ||
                                    s.effort
                                  }
                                >
                                  {s.node && (
                                    <b>
                                      {s.stage} · {s.node}
                                      {s.attempt > 1 && " ×" + s.attempt}{" "}
                                    </b>
                                  )}
                                  {s.kind
                                    ? routeLabel(lang, s.kind, s.write)
                                    : stepLabel(lang, s.title)}
                                  {!!s.dependsOn?.length && (
                                    <small>
                                      {lang === "zh-CN" ? "依赖 " : "After "}
                                      {s.dependsOn.join(", ")}
                                    </small>
                                  )}
                                  {(s.scope || s.assignment) && (
                                    <small>{s.scope || s.assignment}</small>
                                  )}
                                  {s.warning ? " ⚠" : ""}
                                </span>
                                <small className="end">
                                  {agentLabel(lang, s.agent, d.names) ||
                                    s.agentName}
                                </small>
                                <small>
                                  {s.state === "等待审批" || s.lost || s.error
                                    ? stateLabel(lang, s.state)
                                    : s.start
                                      ? formatDuration(
                                          lang,
                                          (s.end || tActiveTask.end || tick) -
                                            s.start,
                                        )
                                      : stateLabel(lang, s.state)}
                                </small>
                              </div>
                            ))}
                            {tActiveTask.steps.map(
                              (s: any, i: number) =>
                                s.state === "执行中" &&
                                s.deadline && (
                                  <div key={i} className="activity">
                                    <small>
                                      {agentLabel(lang, s.agent, d.names) ||
                                        s.agentName}{" "}
                                      ·{" "}
                                      {s.connected
                                        ? t(lang, "lastActivity")
                                        : t(lang, "connectingStatus")}{" "}
                                      ·{" "}
                                      {formatDuration(
                                        lang,
                                        Math.max(0, tick - s.lastActivity),
                                      )}
                                      {s.connected
                                        ? t(lang, "timeAgoSuffix")
                                        : ""}
                                    </small>
                                    {(tick - s.lastActivity > 120000 ||
                                      s.deadline - tick < 60000) && (
                                      <div>
                                        {t(lang, "idleStopWarning", {
                                          time: formatDuration(
                                            lang,
                                            Math.max(0, s.deadline - tick),
                                          ),
                                        })}{" "}
                                        <button
                                          onClick={() =>
                                            run("extend", {
                                              tid: tActiveTask.id,
                                              step: i,
                                            })
                                          }
                                        >
                                          {t(lang, "extendWait")}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ),
                            )}
                            {tActiveTask.state === "等待验收" &&
                              !tActiveTask.files.length && (
                                <button
                                  className="apply"
                                  onClick={() =>
                                    run("accept", { tid: tActiveTask.id })
                                  }
                                >
                                  {t(lang, "confirmAccept")}
                                </button>
                              )}
                            {tActiveTask.corrected && (
                              <small>{tActiveTask.corrected}</small>
                            )}
                            {tActiveTask.steps
                              .filter((s: any) => s.warning)
                              .map((s: any, i: number) => (
                                <small key={i}>
                                  {agentLabel(lang, s.agent, d.names) ||
                                    s.agentName}{" "}
                                  · {s.warning}
                                </small>
                              ))}
                            {tActiveTask.testWarning && (
                              <div className="alert">
                                {tActiveTask.testWarning}
                              </div>
                            )}
                            {tActiveTask.remaining && (
                              <p>
                                {t(lang, "noNewChangesStopped", {
                                  msg: tActiveTask.remaining,
                                })}
                              </p>
                            )}
                            {tActiveTask.error && (
                              <div
                                className={
                                  historicalBlock ? "success" : "alert"
                                }
                              >
                                {historicalBlock
                                  ? t(lang, "historicalBlockClean")
                                  : tActiveTask.error}
                              </div>
                            )}
                            {c.tasks.length > 1 && (
                              <details className="history" open>
                                <summary>
                                  {t(lang, "historyTasksSummary", {
                                    count: c.tasks.length - 1,
                                  })}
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
                                    <span>
                                      {v.title || modeShortLabel(lang, v.mode)}
                                    </span>
                                    <b>{stateLabel(lang, v.state)}</b>
                                    <small>
                                      {formatShortDateTime(lang, v.start)} ·{" "}
                                      {modeShortLabel(lang, v.mode)} ·{" "}
                                      {[
                                        ...new Set(
                                          v.steps.map(
                                            (s: any) =>
                                              agentLabel(
                                                lang,
                                                s.agent,
                                                d.names,
                                              ) || s.agentName,
                                          ),
                                        ),
                                      ].join(
                                        lang === "zh-CN" ? "、" : ", ",
                                      )}{" "}
                                      ·{" "}
                                      {v.end
                                        ? formatDuration(lang, v.end - v.start)
                                        : "—"}{" "}
                                      · {formatFilesCount(lang, v.files.length)}
                                    </small>
                                  </button>
                                ))}
                              </details>
                            )}
                          </>
                        ) : (
                          <div className="empty">
                            <ListChecks />
                            {t(lang, "emptyTasksTitle")}
                            <small>{t(lang, "emptyTasksSub")}</small>
                          </div>
                        )}
                      </div>
                    ) : n === 1 ? (
                      <Changes
                        key={
                          p?.id +
                          ":" +
                          tActiveTask?.id +
                          ":" +
                          tActiveTask?.state +
                          ":" +
                          workspace.state?.files.length +
                          ":" +
                          focusGit
                        }
                        workspace={workspace}
                        task={tActiveTask}
                        lang={lang}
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
                            show("diff");
                          }
                        }}
                        undo={(task) => {
                          if (
                            confirm(
                              t(lang, "undoConfirmPrefix") +
                                "\n" +
                                p.dir +
                                "\n" +
                                task.files
                                  .map(
                                    (f) =>
                                      fileKindLabel(lang, f.kind) +
                                      " " +
                                      f.name,
                                  )
                                  .join("\n"),
                            )
                          )
                            run("undo", { tid: task.id, confirm: true });
                        }}
                      />
                    ) : (
                      <pre className="terminal" ref={term}>
                        {tActiveTask?.log || t(lang, "waitingCliOutput")}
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
              (["diff", "writeback", "commit"].includes(dialog) ? "wide" : "")
            }
          >
            <header>
              {dialogTitle(lang, dialog)}
              <button className="end" onClick={() => show("")}>
                <X />
              </button>
            </header>
            <div className={dialog === "models" ? "form modelForm" : "form"}>
              {dialog === "connections" && (
                <Connections
                  data={d}
                  lang={lang}
                  run={async (op: string, payload: any) => {
                    const result = await api(op, payload);
                    await syncState();
                    if (result.id && payload.entry?.kind !== "web") {
                      aim(result.id);
                      choose("单模型");
                      allow(false);
                      setDanger(false);
                    }
                    show("");
                  }}
                />
              )}
              {dialog === "approvals" && approvalCards}
              {(dialog === "writeback" || dialog === "commit") && (
                <Review
                  key={reviewId}
                  lang={lang}
                  row={workspace.rows.find(
                    (r) =>
                      r.task.id === reviewId &&
                      r.task.state ===
                        (dialog === "writeback" ? "等待验收" : "已应用"),
                  )}
                  dir={p.dir}
                  workspace={workspace}
                  commit={dialog === "commit"}
                  submit={async (op, opts) => {
                    const result = await run(op, opts);
                    workspace.refresh();
                    if (result) {
                      show("");
                      warn(
                        result.commit
                          ? t(lang, "committedToast", {
                              hash: result.commit.slice(0, 8),
                            })
                          : t(lang, "savedWritebackToast"),
                      );
                    }
                  }}
                />
              )}
              {dialog === "permissions" && (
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
                    <b>{t(lang, "permReadTitle")}</b>
                    <small>{t(lang, "permReadDesc")}</small>
                  </button>
                  <button
                    disabled={mode === "单模型" && !writable(target)}
                    className={
                      "permission " + (write && !danger ? "active" : "")
                    }
                    onClick={() => {
                      setDanger(false);
                      allow(true);
                      show("");
                    }}
                  >
                    <b>{t(lang, "permWriteTitle")}</b>
                    <small>{t(lang, "permWriteDesc")}</small>
                  </button>
                  <button
                    className="permission dangerous"
                    disabled={mode === "单模型" && !writable(target)}
                    onClick={() => {
                      allow(true);
                      setDanger(true);
                      show("");
                    }}
                  >
                    <b>
                      <TriangleAlert /> {t(lang, "permFullTitle")}
                    </b>
                    <small>{t(lang, "permFullDesc")}</small>
                  </button>
                  {p && (
                    <label>
                      {t(lang, "projectDefaultPerm")}
                      <select
                        aria-label={t(lang, "projectDefaultPerm")}
                        value={p.defaultWrite ? "write" : "read"}
                        onChange={(e) =>
                          run("projectMode", {
                            pid: p.id,
                            mode: e.target.value,
                          })
                        }
                      >
                        <option value="read">{t(lang, "permReadOnly")}</option>
                        <option value="write">{t(lang, "modeCopyDev")}</option>
                      </select>
                    </label>
                  )}
                  <small>{t(lang, "permNote1")}</small>
                  <small>{t(lang, "permNote2")}</small>
                </>
              )}
              {dialog === "newProject" && (
                <>
                  <label>
                    {t(lang, "projectNameLabel")}
                    <input
                      autoFocus
                      placeholder={t(lang, "projectNamePlaceholder")}
                      value={form.name}
                      onChange={(e) => edit({ ...form, name: e.target.value })}
                    />
                  </label>
                  <label>
                    {t(lang, "localDirLabel")}
                    <input
                      placeholder={t(lang, "localDirPlaceholder")}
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
                    {t(lang, "chooseGitRoot")}
                  </button>
                  <button
                    className="primary"
                    onClick={async () => {
                      if (await run("create", form)) show("");
                    }}
                  >
                    {t(lang, "createProjectBtn")}
                  </button>
                </>
              )}
              {dialog === "models" && (
                <>
                  {agents.map((k) => (
                    <div key={k} className="model">
                      <button
                        className={target === k ? "active" : ""}
                        onClick={() => {
                          aim(k);
                          if (d.status[k]?.capabilities?.manual)
                            choose("单模型");
                          if (!writable(k) && mode === "单模型") allow(false);
                        }}
                      >
                        <Avatar a={k} size={22} lang={lang} />
                        {agentLabel(lang, k, d.names)}
                        {target === k && <Check />}
                      </button>
                      {modelSelect(k, form, (v) => {
                        aim(k);
                        if (!writable(k) && mode === "单模型") allow(false);
                        edit(selectModel(form, k, v));
                      })}
                      <Effort
                        x={form}
                        k={k}
                        info={d.status[k]}
                        change={edit}
                        lang={lang}
                      />
                    </div>
                  ))}
                  {mode === "自动调度" && planControls}
                  {limits}
                  <small>{t(lang, "modelDialogHint")}</small>
                </>
              )}
              {dialog === "settings" && (
                <>
                  <div className="line">
                    <Avatar a="user" lang={lang} />
                    {t(lang, "userLabel")}
                    <button
                      className="end"
                      onClick={() => update({ dark: !layout.dark })}
                    >
                      {layout.dark
                        ? t(lang, "lightThemeBtn")
                        : t(lang, "darkThemeBtn")}
                    </button>
                    <button onClick={() => show("layout")}>
                      {t(lang, "layoutSettingsBtn")}
                    </button>
                  </div>
                  <div className="line langRow">
                    <span id="relay-lang-label">{t(lang, "language")}</span>
                    <div
                      className="langSwitch end"
                      role="group"
                      aria-labelledby="relay-lang-label"
                    >
                      <button
                        type="button"
                        className={lang === "en" ? "active" : ""}
                        aria-pressed={lang === "en"}
                        onClick={() => switchLang("en")}
                      >
                        English
                      </button>
                      <button
                        type="button"
                        className={lang === "zh-CN" ? "active" : ""}
                        aria-pressed={lang === "zh-CN"}
                        onClick={() => switchLang("zh-CN")}
                      >
                        简体中文
                      </button>
                    </div>
                  </div>
                  <div className="line">
                    <h3>{t(lang, "connectionsAndModels")}</h3>
                    <button className="end" onClick={manage}>
                      <Plus />
                      {t(lang, "manageAgentsTitle")}
                    </button>
                  </div>
                  {agents.map((k) => (
                    <div className="line" key={k}>
                      <Avatar a={k} size={23} lang={lang} />
                      {agentLabel(lang, k, d.names)}
                      <small className="end">
                        {statusVersionLabel(lang, d.status[k].version)}
                      </small>
                    </div>
                  ))}
                  {planControls}
                  <label>
                    {t(lang, "autoDispatchPrefer")}
                    <select
                      value={form.prefer}
                      onChange={(e) =>
                        edit({ ...form, prefer: e.target.value })
                      }
                    >
                      {!group.length && (
                        <option value="">
                          {t(lang, "noSchedulableMembers")}
                        </option>
                      )}
                      {group.map((k) => (
                        <option value={k} key={k}>
                          {agentLabel(lang, k, d.names)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <h3>{t(lang, "quotaAndContext")}</h3>
                  <label>
                    {t(lang, "autoCompactTokens")}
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
                            : t(lang, "defaultThresholdLabel", {
                                val: form.save ? "12,000" : "32,000",
                              })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>{t(lang, "settingsCompactNote")}</small>
                  {limits}
                  <small>{t(lang, "deepseekQuotaNote")}</small>
                  <label>
                    {t(lang, "summaryCharLimit")}
                    <input
                      type="number"
                      value={form.compress}
                      onChange={(e) =>
                        edit({ ...form, compress: +e.target.value })
                      }
                    />
                  </label>
                  <label>
                    {t(lang, "saveQuotaMode")}
                    <input
                      type="checkbox"
                      checked={form.save}
                      onChange={(e) =>
                        edit({ ...form, save: e.target.checked })
                      }
                    />
                  </label>

                  <small>{t(lang, "settingsPrivacyNote")}</small>
                </>
              )}
              {["settings", "models"].includes(dialog) && (
                <button
                  className="primary"
                  onClick={async () => {
                    if (await run("settings", { settings: form })) show("");
                  }}
                >
                  {t(lang, "saveSettings")}
                </button>
              )}
              {dialog === "layout" && (
                <>
                  {layout.order.map((n, i) => (
                    <div className="line" key={n}>
                      {panelTitle(lang, n)}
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
                        {t(lang, "moveUp")}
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
                        {layout.hide.includes(n)
                          ? t(lang, "show")
                          : t(lang, "hide")}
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
                    {t(lang, "resetDefaultLayout")}
                  </button>
                </>
              )}
              {dialog === "context" && c?.context && (
                <>
                  <div className="ctxSummary">
                    <div className="line">
                      <strong>
                        ≈ {c.context.used.toLocaleString()} tokens
                      </strong>
                      <small className="end">
                        {t(lang, "autoCompactEnabled")}
                      </small>
                    </div>
                    <progress
                      value={c.context.used}
                      max={c.context.threshold}
                    />
                    <small>
                      {t(lang, "ctxProgressNote", {
                        threshold: c.context.threshold.toLocaleString(),
                      })}
                    </small>
                  </div>
                  <small>{t(lang, "ctxScopeNote")}</small>
                  <b>{t(lang, "agentRecentUsage")}</b>
                  <div className="ctxAgents">
                    {agents.map((k) => {
                      const a = c.context.samples[k];
                      return (
                        <div key={k}>
                          <div className="line">
                            <Avatar a={k} size={19} lang={lang} />
                            <b>{agentLabel(lang, k, d.names)}</b>
                            <span className="end">
                              {a
                                ? (a.estimated ? "≈ " : "") +
                                  a.used.toLocaleString() +
                                  (a.size
                                    ? " / " + a.size.toLocaleString()
                                    : "")
                                : t(lang, "noUsageYet")}
                            </span>
                          </div>
                          {a && (
                            <small>
                              {meterSourceLabel(lang, a.source)} ·{" "}
                              {formatTime(lang, a.at)}
                              {a.size
                                ? " · " +
                                  ((a.used * 100) / a.size).toFixed(1) +
                                  "%"
                                : " · " + t(lang, "unknownWindowLimit")}
                              {a.rotate
                                ? " · " + t(lang, "switchedToSummary")
                                : ""}
                            </small>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <small>{t(lang, "ctxRotationNote")}</small>
                  {c.context.at && (
                    <>
                      <b>
                        {t(lang, "compactedStats", {
                          count: c.context.count,
                          reason: contextReasonLabel(lang, c.context.reason),
                        })}
                      </b>
                      <small>
                        {t(lang, "compactedSummaryThrough", {
                          time: formatDateTime(lang, c.context.at),
                          through: c.context.through,
                        })}
                      </small>
                      <details>
                        <summary>{t(lang, "viewChatSummary")}</summary>
                        <pre className="ctxText">{c.context.summary}</pre>
                      </details>
                    </>
                  )}
                  <div className="line">
                    <button onClick={mem}>
                      <Brain />
                      {t(lang, "projectMemoryBtn")}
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
                          warn(t(lang, "compactedToast"));
                      }}
                    >
                      {t(lang, "compactNowBtn")}
                    </button>
                  </div>
                </>
              )}
              {dialog === "memory" && (
                <>
                  <small>
                    {projectNameLabel(lang, p.name)} · {p.dir}
                  </small>
                  <textarea
                    rows={12}
                    value={form.memory}
                    onChange={(e) => edit({ ...form, memory: e.target.value })}
                  />
                  <b>{t(lang, "stageSummaryLocal")}</b>
                  <textarea
                    rows={5}
                    value={form.summary}
                    onChange={(e) => edit({ ...form, summary: e.target.value })}
                  />
                  <div className="line">
                    <button
                      onClick={async () => {
                        show("context");
                      }}
                    >
                      {t(lang, "viewAndCompactCtx")}
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(t(lang, "clearMemoryConfirm")))
                          edit({ ...form, memory: "", summary: "" });
                      }}
                    >
                      {t(lang, "clearBtn")}
                    </button>
                    <button
                      onClick={() => {
                        let a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob([form.memory + "\n\n" + form.summary]),
                        );
                        a.download = projectNameLabel(lang, p.name) + ".md";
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
                      run("reset").then(
                        (b) => b && warn(t(lang, "disconnectedNativeToast")),
                      )
                    }
                  >
                    {t(lang, "disconnectNativeBtn")}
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
                    {t(lang, "saveMemoryBtn")}
                  </button>
                </>
              )}
              {dialog === "diff" && (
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
