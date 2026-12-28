import {
  executeBranches,
  collectProposals,
  releaseReadyBranches,
  waitForSlot,
} from "./parallel.mjs";
import {
  dispatchPlan,
  localRequest,
  planningPrompt,
  parsePlan,
  workerMenu,
  reviewPrompt,
  parseReview,
  draftProposal,
} from "./planner.mjs";
import { runStages, checkpointView, restartPlan } from "./stages.mjs";
import { monitor } from "./activity.mjs";
import {
  compact,
  contextView,
  estimate,
  fitPrompt,
  history,
  overflow,
  pressure,
} from "./context.mjs";
import {
  prepareSession,
  snapshotTree,
  projectFiles,
  projectDiff,
  matchesFiles,
  requireClean,
  canCommit,
  commitWriteback,
  headOf,
} from "./workspace.mjs";
import { Approvals } from "./approvals.mjs";
import { report, RemoteAccess, DriveSync } from "./extensions.mjs";

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { catalog, connection, capabilities } from "./catalog.mjs";
import { mac } from "./platform.mjs";
import { agents, ExternalACP, ChatAPI } from "./adapters.mjs";
import {
  extend,
  names,
  blocked,
  normalizeAgentOrder,
  normalizeMode,
  requestBytes,
} from "./schedule.mjs";
import { snapshot, changes, repo, apply, data } from "./workspace.mjs";
import {
  t as tr,
  LANGS,
  getLang,
  setLang,
  normalizeLang,
  localeOf,
  agentName,
  authorName,
  stepTitleLabel,
  defaultMemory,
  isDefaultMemory,
  buildInstructions,
} from "./i18n.mjs";
const port = Number(process.env.RELAY_PORT || 32741),
  host = "127.0.0.1:" + port;
fs.mkdirSync(data, { recursive: true });
if (!fs.existsSync(path.join(data, "package.json")))
  fs.writeFileSync(
    path.join(data, "package.json"),
    JSON.stringify({ private: true, type: "commonjs" }),
  );
const db = new DatabaseSync(path.join(data, "relay.sqlite"));
db.exec("CREATE TABLE IF NOT EXISTS relay(id INTEGER PRIMARY KEY, body TEXT)");
const id = () => crypto.randomUUID(),
  now = Date.now;
function writeLangFile(lang) {
  try {
    fs.writeFileSync(path.join(data, "lang.txt"), normalizeLang(lang));
  } catch {}
}
const state = JSON.parse(
  db.prepare("SELECT body FROM relay WHERE id=1").get()?.body || "null",
) || {
  projects: [],
  chats: [],
  usage: [],
  connections: [],
  settings: {
    lang: "en",
    save: false,
    compress: 1800,
    prefer: "agy",
    models: {},
  },
};
const { projects, chats, usage } = state;
delete state.settings.daily;
delete state.settings.rounds;
state.settings.efforts ??= {};
state.settings.reserve ??= {};
state.settings.lang = normalizeLang(
  state.settings.lang || process.env.RELAY_LANG || "en",
);
setLang(state.settings.lang);
writeLangFile(state.settings.lang);
function register(entry, key = "") {
  const { id, kind, name } = entry;
  if (kind === "web") return;
  if (kind === "api") {
    const adapter = new ChatAPI(entry);
    if (key) adapter.configure(key);
    agents[id] = adapter;
    names[id] = name;
  } else if (catalog[id]?.args) {
    agents[id] = new ExternalACP(id);
  }
}
// Existing installations keep their four channels and priority. New ones opt in.
state.connections ??= normalizeAgentOrder(state.settings.agentOrder).map(
  (id) => ({ kind: "account", id, name: names[id] }),
);
for (const entry of state.connections) register(entry);
function syncOrder() {
  const x = state.settings;
  const enabled = state.connections
    .filter((e) => e.kind !== "web")
    .map((e) => e.id);
  x.agentOrder = normalizeAgentOrder(x.agentOrder, enabled);
  if (!enabled.includes(x.planner)) delete x.planner;
  if (x.workers) x.workers = x.workers.filter((k) => enabled.includes(k));
  if (!enabled.includes(x.prefer) || capabilities(x.prefer).manual)
    x.prefer = x.agentOrder.find((id) => !capabilities(id).manual) || "";
}
syncOrder();
function create(name, dir) {
  let p = {
    id: id(),
    name,
    dir: repo(dir),
    memory: defaultMemory(),
    summary: "",
  };
  projects.push(p);
  return chat(p);
}
function chat(p) {
  let c = {
    id: id(),
    pid: p.id,
    title: tr("newChat"),
    messages: [],
    tasks: [],
    sessions: {},
  };
  chats.unshift(c);
  return c.id;
}
if (!projects.length) create(tr("defaultProject"));
for (const c of chats)
  for (const t of c.tasks) {
    t.title ??= c.messages
      .find(
        (x) => x.task === t.id && (x.author === "用户" || x.author === "User"),
      )
      ?.text.slice(0, 64);
    if (
      !t.corrected &&
      t.state === "部分完成" &&
      !t.files.length &&
      t.log.split("\n").includes("[本地模型] Ollama · stop")
    ) {
      const i = t.steps.findIndex(
        (s) => s.agent === "local" && s.state === "失败",
      );
      const m = c.messages.find(
        (x) => x.task === t.id && x.step === i && x.author === names.local,
      );
      if (
        m?.text?.trim() &&
        m.error === m.text.slice(-900) + " (exit 0)" &&
        m.error === t.steps[i]?.error &&
        t.steps.every((s, j) => j === i || s.state === "已完成")
      ) {
        t.corrected = tr("legacyOllamaCorrected");
        t.state = t.steps[i].state = "已完成";
        delete t.error;
        delete t.steps[i].error;
        delete m.error;
        const u = usage.find((u) => u.task === t.id && u.agent === "local");
        if (u) u.ok = true;
      }
    }
    // Undo only the previous log scanner's exact synthetic error on completed read-only tasks.
    if (
      t.state === "权限受阻" &&
      t.error === "审批失败，未写入文件" &&
      t.steps.every((s) => !s.write && s.state === "已完成") &&
      usage.some((u) => u.task === t.id && u.ok)
    ) {
      t.state = "已完成";
      t.corrected = tr("legacyReadOnlyCorrected");
      delete t.error;
    }
    if (t.error) {
      for (const step of [...t.steps, ...(t.plan || [])])
        if (step.state === "待执行") step.state = "未执行";
      if (t.mode === "交叉复核") t.report = report(t);
    }
  }
const clients = new Set();
const jobs = new Map(),
  queues = new Map(),
  paused = new Set();
const active = () => [...jobs.values()];
const occupied = () =>
  new Set(
    active().flatMap((j) =>
      j.t.steps.filter((s) => !j.t.parallel || !s.end).map((s) => s.agent),
    ),
  );
let changed = false,
  detecting = false,
  detectAgain = false;
function save() {
  db.prepare("INSERT OR REPLACE INTO relay VALUES(1,?)").run(
    JSON.stringify(state),
  );
  changed = true;
}
for (let c of chats)
  for (let t of c.tasks)
    if (["执行中", "已暂停", "暂停中"].includes(t.state)) {
      c.abandoned = true;
      t.state = "已中断";
      t.end ??= now();
      if (t.engine === "dag") {
        t.interrupted = true;
        if (t.full) t.previouslyElevated = true;
        t.full = false;
      }
      t.error = tr(t.checkpoint ? "checkpointRestarted" : "serviceRestarted");
      for (let s of [...t.steps, ...(t.plan || [])])
        if (["执行中", "等待审批", "待执行"].includes(s.state)) {
          s.state = "已中断";
          s.lost = true;
        }
    }
for (const c of chats) {
  for (const key of Object.keys(c.sessions))
    if (key.startsWith("codex:")) delete c.sessions[key];
  compact(c, state.settings);
}
save();
const approvals = new Approvals(save);
function statuses() {
  return Object.fromEntries(
    state.settings.agentOrder.map((k) => [k, agents[k].get_status()]),
  );
}
async function detect() {
  if (detecting) {
    detectAgain = true;
    return;
  }
  detecting = true;
  const enabled = state.settings.agentOrder.map((k) => agents[k]);
  await Promise.allSettled(
    enabled.map(async (a) => {
      await a.detect();
      changed = true;
    }),
  );
  await Promise.allSettled(
    enabled
      .filter((a) => a.details && state.settings.agentOrder.includes(a.id))
      .map(async (a) => {
        await a.details();
        changed = true;
      }),
  );
  detecting = false;
  changed = true;
  if (detectAgain) {
    detectAgain = false;
    detect();
  }
}
setInterval(() => {
  if (changed) {
    changed = false;
    for (let c of clients) c.write("data: change\n\n");
  }
}, 130);
setInterval(() => {
  for (let c of clients) c.write(": keepalive\n\n");
}, 15000);
setInterval(() => {
  if (clients.size && !jobs.size) detect();
}, 300000);
function view() {
  return {
    ...state,
    app: "Relay",
    catalog,
    names,
    detecting,
    approvals: approvals.view(),
    activeFull: active().some((j) => j.t.full),
    busyAgents: [...occupied()],
    remote: new RemoteAccess().enabled,
    drive: new DriveSync().enabled,
    status: statuses(),
    active: active()[0]?.c.id,
    chats: chats.map((c) => ({
      ...c,
      queue: (queues.get(c.id) || []).map(({ id, o, error }) => ({
        id,
        text: o.text,
        mode: o.mode,
        target: o.target,
        write: o.write,
        full: o.full,
        error,
      })),
      queuePaused: paused.has(c.id),
      activeIds: active()
        .filter((j) => j.c === c)
        .map((j) => j.t.id),
      context: contextView(c, state.settings),
      tasks: c.tasks.map(({ checkpoint, ...t }) => ({
        ...t,
        recovery: checkpointView({ ...t, checkpoint }),
        files: t.files.map(({ before, after, ...x }) => x),
      })),
    })),
  };
}
function log(t, d) {
  t.log = (t.log + String(d).trimEnd() + "\n").slice(-28000);
  changed = true;
}
function summary(c, n) {
  return c.messages
    .slice(-6)
    .map(
      (x) => authorName(x.author) + " · " + x.text.slice(0, Math.floor(n / 6)),
    )
    .join("\n");
}
async function execute(job, o) {
  const { p, c, t } = job,
    dir = job.dir ?? path.join(data, "runs", t.id),
    settings = state.settings;
  let cwd;
  try {
    fs.mkdirSync(dir, { recursive: true });
    // Concurrent prompts must never rotate another worker's live workspace or native session.
    const isolated = ["多模型", "自动调度"].includes(t.mode);
    const root = isolated
      ? dir
      : prepareSession(c, dir, (line) => log(t, line));
    cwd = path.join(root, "workspace");
    c.lastRun = t.id;
    const projectHead =
      !job.restart && t.steps[0].kind === "planner" ? headOf(p.dir) : undefined;
    if (!job.restart) log(t, snapshot(p.dir, cwd, o.write));
    let attachment = t.checkpoint?.attachment ?? "",
      images = [];
    for (let f of o.files || []) {
      const bytes = Buffer.from(f.data, "base64");
      if (bytes.length > 3000000) throw Error(tr("attachmentTooLarge"));
      if (/^image\/(png|jpeg|webp)$/.test(f.type)) {
        if (!capabilities(t.steps[0].agent).images)
          throw Error(tr("imagesRequireCodex"));
        let dest = path.join(dir, id() + "." + f.type.split("/")[1]);
        fs.writeFileSync(dest, bytes);
        images.push(dest);
      } else {
        if (bytes.includes(0) || bytes.length > 24000)
          throw Error(tr("textAttachmentLimit"));
        attachment +=
          "\n" +
          tr("attachmentLabel", { name: f.name }) +
          "\n" +
          bytes.toString();
      }
    }
    let handoff = "",
      limit = settings.save
        ? Math.min(settings.compress, 900)
        : settings.compress;
    let parallel = t.parallel;
    let planned, assignedMenu;
    const planning = t.steps[0].kind === "planner";
    const end = c.messages.length - 1;
    if (compact(c, settings, "", end)) log(t, tr("autoCompactedOriginalKept"));
    const originalHistory = history(c, end);
    c.meters ??= {};
    c.samples ??= {};
    const initial = t.steps.length;
    const perform = async (i, workdir, evidence = [], onResult) => {
      const cwd = workdir;
      const s = t.steps[i];
      if (job.stop) throw Error(tr("taskStopped"));
      if (job.waiting.has(s)) {
        queueMicrotask(drain);
        if (!(await waitForSlot(job, s))) {
          log(t, s.error);
          save();
          queueMicrotask(drain);
          return;
        }
        if (planning && job.pause && !job.stop) {
          s.deferred = true;
          s.state = "未执行";
          s.end = now();
          queueMicrotask(drain);
          return;
        }
        if (job.stop) {
          s.state = "已停止";
          s.end = now();
          return;
        }
      }
      let a = agents[s.agent];
      const run = {
        step: s,
        cwd,
        log: (line) =>
          log(
            t,
            "[" +
              agentName(s.agent, getLang(), names) +
              "] " +
              new Date().toLocaleTimeString(localeOf(), { hour12: false }) +
              " · " +
              line,
          ),
      };
      let clock,
        meter,
        counted = 0,
        session,
        interrupt;
      run.ask = (detail) =>
        clock.wait(() => approvals.ask(job, run, s, detail));
      run.touch = (connected = false) => {
        if (run.finished) return;
        clock?.touch(connected);
        changed = true;
      };
      run.account = (text) => {
        if (text) counted += estimate(text);
      };
      run.cancel = () => {
        approvals.cancel(run);
        a?.cancel_task(run);
        interrupt?.(Error(tr("taskInterrupted")));
      };
      let m, u;
      job.workers.add(run);
      try {
        if (job.stop) throw Error(tr("taskStopped"));
        if (!planning && job.pause) {
          t.state = "已暂停";
          save();
          await new Promise((r) => (job.wake = r));
          if (job.stop) throw Error(tr("taskStopped"));
          t.state = "执行中";
        }
        a = agents[s.agent];
        if (!a?.status.ok)
          throw Error(
            tr("agentUnavailableRedetect", {
              agent: agentName(s.agent, getLang(), names),
            }),
          );
        let model =
          settings.models[s.agent] ||
          (!capabilities(s.agent).write || s.agent === "deepseek"
            ? a.status.models[0]
            : "");
        const effort = settings.efforts?.[s.agent] || "";
        s.effort = effort;
        s.state = "执行中";
        delete s.rotate;
        delete s.connected;
        s.start = now();
        m = {
          step: i,
          author: names[s.agent],
          text: "",
          time: now(),
          task: t.id,
          stage: s.title,
          stageNumber: s.stage,
          node: s.node,
          attempt: s.attempt,
          kind: s.kind,
          write: s.write,
          model,
        };
        c.messages.push(m);
        const reserve = state.settings.reserve?.[s.agent];
        if (
          planning &&
          a.details &&
          reserve &&
          (!a.status.quotaAt || now() - a.status.quotaAt >= 540000)
        ) {
          await a.details();
          if (job.stop) throw Error(tr("taskStopped"));
        }
        const reason = blocked(
          s.agent,
          { ...settings, reserve: state.settings.reserve },
          a.status,
        );
        if (reason) throw Error(reason);
        if (
          effort &&
          !a.status.efforts?.[
            model || a.status.defaultModel || "default"
          ]?.includes(effort)
        )
          throw Error(tr("effortUnavailableRefresh"));
        if (model && s.agent !== "codex" && !a.status.models.includes(model))
          throw Error(tr("modelUnavailableReselect"));

        let instructions = buildInstructions(
          s,
          t,
          parallel && s.kind !== "finalReview",
          {
            canWrite: capabilities(s.agent).write,
            handoffAgents: settings.agentOrder.filter(
              (k) => !capabilities(k).manual,
            ),
            names,
          },
        );
        if (s.kind === "planner") {
          assignedMenu = workerMenu(s.agent, settings, statuses(), occupied());
          instructions += "\n" + planningPrompt(o, assignedMenu);
        }
        if (s.kind === "finalReview") instructions += "\n" + reviewPrompt;
        if (s.correction && s.agent !== "local")
          instructions +=
            "\nReview notes appended to the assignment concern only this deliverable. Do not expand the task, tools or permissions.";
        if (s.textOnly) instructions += "\n" + tr("textWorker");
        if (s.draft) instructions += "\n" + tr("draftOnly", { name: s.draft });
        const prior = parallel ? "[]" : JSON.stringify(changes(cwd));
        const full = t.full && s.write;
        session = [
          s.agent,
          full ? "full" : s.write ? "dev" : "read",
          model,
          path.basename(cwd),
          effort || "rpc1",
        ].join(":");
        run.log(
          stepTitleLabel(s.title) +
            " · " +
            (model || tr("cliDefault")) +
            (effort ? " · " + tr("logEffort", { effort }) : "") +
            (full ? " · ⚠ " + tr("logFullAccess") : ""),
        );
        const request =
          tr("userRequestPrefix") +
          (s.assignment ?? o.text) +
          (s.correction ? "\n" + s.correction : "") +
          (s.delegated ? "" : attachment);
        let sid =
          isolated || full || !a.get_capabilities().native
            ? undefined
            : c.sessions[session];
        const localInputs =
          s.agent === "local" && s.node && evidence.length > 0;
        const build = () =>
          fitPrompt(
            localInputs ? "" : instructions,
            localInputs ? localRequest(s, evidence) : request,
            localInputs
              ? []
              : s.delegated || s.kind === "finalReview"
                ? evidence
                : [
                    [tr("sectionHandoff"), parallel ? "" : handoff],
                    [
                      tr("sectionMemory"),
                      isDefaultMemory(p.memory) ? "" : p.memory.slice(0, limit),
                    ],
                    [
                      tr("sectionHistory"),
                      sid
                        ? history({
                            messages: c.messages.slice(
                              previous?.through ?? end,
                              end,
                            ),
                          })
                        : originalHistory,
                    ],
                    [
                      tr("sectionSummary"),
                      p.summaryChat === c.id || p.summary === originalHistory
                        ? ""
                        : p.summary.slice(-limit),
                    ],
                  ],
            s.agent === "local",
            c.samples[s.agent]?.model === model ? c.samples[s.agent].size : 0,
          );
        const previous = c.meters[session];
        let packed = build();
        if (sid && (!previous || pressure(previous, estimate(packed.prompt)))) {
          sid = undefined;
          delete c.sessions[session];
          delete c.meters[session];
          packed = build();
          run.log(tr("logSessionRotateNoMeter"));
          s.rotate = true;
        }
        const { prompt, shortened } = packed;
        if (shortened && evidence.length) throw Error(tr("shortEvidence"));
        if (shortened) run.log(tr("logBackgroundShortened"));
        counted = estimate(prompt) + (sid ? previous.used : 0);
        const interrupted = new Promise((_, reject) => {
          interrupt = reject;
        });
        clock = monitor(s, (reason) => {
          run.timed = reason;
          run.cancel();
        });
        let rawPlan = "";
        u = {
          time: now(),
          agent: s.agent,
          model: model || tr("cliDefault"),
          effort,
          task: t.id,
          step: i,
          stage: s.stage,
          kind: s.kind,
          node: s.node,
          attempt: s.attempt,
          mode: t.mode,
        };
        usage.unshift(u);
        save();
        const result = await Promise.race([
          interrupted,
          a.send_message(
            {
              cwd,
              write: s.write,
              full,
              model,
              effort,
              sid,
              images: i ? [] : images,
              prompt,
              delegated: !!s.node,
              history: [],
            },
            run,
            (e) => {
              if (run.finished || job.stop || run.timed) return;
              run.touch();
              if (e.meter) {
                meter = e.meter;
                c.samples[s.agent] = { ...meter, model, at: now() };
              }
              if (e.log) run.log(e.log);
              if (e.warning) s.warning = e.warning;
              if (e.text) {
                if (s.kind === "planner" || s.kind === "finalReview") {
                  rawPlan = e.text;
                  m.text = tr(
                    s.kind === "planner" ? "planningNow" : "reviewingNow",
                  );
                } else m.text = e.text;
                changed = true;
              }
            },
          ),
        ]);
        if (job.stop || run.timed) throw Error(tr("taskInterrupted"));
        const sample = meter || {
          used: counted + estimate(rawPlan || m.text),
          size: null,
          source: tr("meterRelayEstimate"),
          estimated: true,
        };
        const rotate = !!result.sid && pressure(sample);
        c.samples[s.agent] = { ...sample, model, at: now(), rotate };
        if (
          !isolated &&
          !t.full &&
          a.get_capabilities().native &&
          result.sid &&
          !rotate
        ) {
          c.sessions[session] = result.sid;
          c.meters[session] = { ...sample, through: c.messages.indexOf(m) + 1 };
        } else {
          delete c.sessions[session];
          delete c.meters[session];
          if (rotate) {
            s.rotate = true;
            run.log(tr("logSessionRotateAtThreshold"));
          }
        }
        u.tokens = a.get_usage(result);
        s.toolCalls = result.toolCalls ?? (s.agent === "local" ? 0 : undefined);
        if (
          s.title === "自动化测试" &&
          /未执行|未运行|无法执行|不能执行|未能运行|没有运行|not run|could not run|unable to run|did not run|skipped/i.test(
            m.text,
          )
        )
          t.testWarning = tr("testNotVerifiedWarning");
        const files = s.textOnly && parallel ? [] : changes(cwd);
        if (s.textOnly && parallel && fs.readdirSync(cwd).length)
          throw Error(tr("readOnlyWriteDetected"));
        if (!s.write && JSON.stringify(files) !== prior)
          throw Error(tr("readOnlyWriteDetected"));
        if (s.kind === "planner") {
          m.text = rawPlan || result.text || "";
          planned = parsePlan(m.text, o);
          m.text = planned.decision;
          s.scope = planned.decision;
        } else if (s.kind === "finalReview") {
          m.text = rawPlan || result.text || "";
          const review = parseReview(
            m.text,
            t.plan.filter((x) => x.node).map((x) => x.node),
          );
          t.fixes = review.repairs;
          m.text = review.report;
          t.verdict = review.verdict;
          if (review.verdict !== "pass") throw Error(tr("reviewRejected"));
        }
        if (s.delegated && s.write && !files.length)
          throw Error(tr("missingWork"));
        if (!parallel) t.files = files;
        if (s.warning && s.title === "自动化测试")
          t.testWarning = tr("testToolErrorWarning");
        if (s.write && JSON.stringify(files) === prior)
          run.log(tr("logNoFileChangesInCopy"));
        if (s.draft) {
          if (
            fs.existsSync(path.join(cwd, s.draft)) ||
            fs.existsSync(path.join(p.dir, s.draft))
          )
            throw Error(tr("existingDraft", { name: s.draft }));
          files.push(draftProposal(s.draft, m.text));
        }
        const bundle = {
          from: m.author,
          stage: s.title,
          result: m.text.slice(-limit),
          changes: files.map((f) => f.name).slice(0, 25),
          diff: files
            .map((f) => f.patch)
            .join("\n")
            .slice(0, limit),
        };
        const file = path.join(dir, "handoff-" + i + ".json");
        fs.writeFileSync(file, JSON.stringify(bundle, null, 2));
        if (!parallel && !planning) {
          handoff = fs.readFileSync(file, "utf8");
          extend(t, i, m.text, settings.agentOrder);
        }
        onResult?.(files);
        s.state =
          t.testWarning && s.title === "自动化测试" ? "未验证" : "已完成";
        log(
          t,
          "✓ " + agentName(s.agent, getLang(), names) + " · " + tr("logDone"),
        );
        if (parallel && (s.write || s.draft)) return files;
      } catch (e) {
        if (session) {
          delete c.sessions[session];
          delete c.meters[session];
        }
        if (job.stop || run.timed) c.abandoned = true;
        if (overflow(e.message)) s.rotate = true;
        const reason = job.stop
          ? tr("reasonUserStopped")
          : run.timed
            ? run.timed
            : overflow(e.message)
              ? e.message + " · " + tr("reasonOverflowDisconnected")
              : e.message;
        s.error = reason;
        s.state = job.stop
          ? "已停止"
          : /权限|permission|denied|approval|审批/i.test(reason)
            ? "权限受阻"
            : "失败";
        if (m) m.error = reason;
        run.log(reason);
        if (!parallel) throw Error(reason);
      } finally {
        run.finished = true;
        clock?.close();
        approvals.cancel(run);
        job.workers.delete(run);
        s.end = now();
        if (parallel) queueMicrotask(drain);
        if (u) {
          u.ms = s.end - s.start;
          u.ok = s.state === "已完成";
        }
        save();
      }
    };
    if (planning) {
      const initial = job.restart
        ? undefined
        : {
            head: projectHead,
            tree: snapshotTree(cwd),
            write: !!o.write,
            attachment,
            autoRepair: settings.autoRepair !== false,
          };
      if (!job.restart) {
        await perform(0, cwd);
        if (
          snapshotTree(cwd) !== initial.tree ||
          headOf(p.dir) !== initial.head
        )
          throw Error(tr("readOnlyWriteDetected"));
      }
      if (job.stop) throw Error(tr("taskStopped"));
      parallel = t.parallel = true;
      const checkpoint = async () => {
        if (job.pause && !job.stop) {
          t.state = "已暂停";
          save();
          await new Promise((resolve) => (job.wake = resolve));
          job.wake = undefined;
        }
        if (job.stop) throw Error(tr("taskStopped"));
      };
      const reserve = (steps) => {
        const busy = occupied(),
          start = t.steps.length;
        for (const s of steps) {
          s.agentName = names[s.agent];
          if (busy.has(s.agent)) job.waiting.set(s, null);
          busy.add(s.agent);
          t.steps.push(s);
        }
        queueMicrotask(drain);
        save();
        return start;
      };
      await runStages({
        job,
        base: cwd,
        planned,
        menu: assignedMenu,
        perform,
        reserve,
        checkpoint,
        initial,
        restart: job.restart,
        save,
        log: (line) => log(t, line),
        serial: process.env.RELAY_SERIAL_STAGES === "1",
        barrier: process.env.RELAY_STAGE_BARRIER === "1",
      });
      if (job.stop) throw Error(tr("taskStopped"));
      delete t.checkpoint;
    } else if (parallel) {
      const branches = await executeBranches(t.steps, cwd, perform);
      if (job.stop) throw Error(tr("taskStopped"));
      t.files = collectProposals(branches);
      const failures = t.steps.filter((s) => s.error);
      if (failures.length) {
        t.error = failures
          .map((s) => agentName(s.agent, getLang(), names) + " · " + s.error)
          .join("\n");
        t.state = failures.length === initial ? "失败" : "部分完成";
        if (t.files.length && !failures.some((s) => s.write || s.draft))
          t.state = "等待验收";
        if (failures.length < initial) {
          p.summary = summary(c, limit);
          p.summaryChat = c.id;
        }
        return;
      }
    } else {
      for (let i = 0; i < t.steps.length; i++) await perform(i, cwd);
    }
    t.state = t.remaining
      ? "修复未推进"
      : t.files.length || t.mode === "交叉复核"
        ? "等待验收"
        : "已完成";
    if (t.remaining) t.report = report(t);
    p.summary = summary(c, limit);
    p.summaryChat = c.id;
  } catch (e) {
    t.error = job.stop ? tr("reasonUserStopped") : e.message;
    t.state = job.stop
      ? "已停止"
      : /权限|permission|denied|approval|审批/i.test(t.error)
        ? "权限受阻"
        : "失败";
    let s = t.steps.find((x) => x.state === "执行中");
    if (s) s.state = t.state;
    log(t, t.error);
    try {
      if (!t.parallel && cwd && fs.existsSync(path.join(cwd, ".git")))
        t.files = changes(cwd);
    } catch {}
  } finally {
    t.end = now();
    if (t.error) {
      for (const step of [...t.steps, ...(t.plan || [])])
        if (step.state === "待执行") step.state = "未执行";
    }
    if (t.mode === "交叉复核" && t.error && !job.stop) t.report = report(t);
    if (
      compact(
        c,
        settings,
        t.steps.some((s) => s.rotate) ? tr("reasonNativeSessionGuard") : "",
      )
    )
      log(t, tr("autoCompactedOriginalKept"));
    jobs.delete(t.id);
    queueMicrotask(drain);
    save();
  }
}
function stop(job) {
  job.stop = true;
  for (const wake of job.waiting.values()) wake?.();
  job.waiting.clear();
  for (const run of job.workers) run.cancel();
  job.wake?.();
}

// Pending prompts (including attachments and privilege selections) live only in
// memory. They must not be replayed unattended after a service restart.
function dispatch(c, p, o, enqueue = true) {
  const queue = queues.get(c.id) || [];
  const busy = occupied();
  const size = requestBytes(o);
  if (size > 28000) throw Error(tr("requestTooLongKeepDraft"));
  const steps = dispatchPlan(o, state.settings, statuses(), busy);
  if (o.full && steps.some((s) => s.write && !capabilities(s.agent).full))
    throw Error(tr("agentDoesNotSupportFull"));
  if (steps.length === 1) {
    const k = steps[0].agent;
    const why = blocked(k, state.settings, agents[k]?.status);
    if (why) throw Error(why);
    if (!capabilities(k).write && o.write) throw Error(tr("agentReadOnlyOnly"));
    if (capabilities(k).manual && !agents[k].status.ok)
      throw Error(tr("setApiKeyFirst"));
  }
  if (
    o.full &&
    (o.full !== true || o.write !== true || !steps.some((s) => s.write))
  )
    throw Error(tr("fullRequiresDevAgent"));
  const cap = steps.every((s) => s.agent === "local") ? 2800 : 28000;
  if (size > cap) throw Error(tr("requestTooLongKeepDraft"));
  if (
    o.files?.some((f) => /^image\//.test(f.type)) &&
    !capabilities(steps[0].agent).images
  )
    throw Error(tr("imagesRequireCodexSelect"));
  // Reject before adding a task or consuming the user's draft. Snapshot rechecks.
  if (o.write) requireClean(p.dir);
  const concurrent = ["多模型", "自动调度"].includes(o.mode);
  const blockedByJob = active().some(
    (j) =>
      j.c === c &&
      (!concurrent ||
        !["多模型", "自动调度"].includes(j.t.mode) ||
        j.pause ||
        j.stop),
  );
  if (
    paused.has(c.id) ||
    (enqueue && queue.length) ||
    blockedByJob ||
    (concurrent
      ? steps.every((s) => busy.has(s.agent))
      : steps.some((s) => busy.has(s.agent)))
  ) {
    if (!enqueue) return null;
    const entry = { id: id(), o };
    queue.push(entry);
    queues.set(c.id, queue);
    return { queued: entry.id };
  }
  for (const step of steps) step.agentName = names[step.agent];
  const t = {
    full: o.full === true,
    parallel: o.mode === "群聊" || (concurrent && steps.length > 1),
    title: o.text.slice(0, 64),
    id: id(),
    steps,
    start: now(),
    state: "执行中",
    mode: o.mode,
    log: "",
    files: [],
  };
  c.tasks.unshift(t);
  if (!c.messages.length) c.title = o.text.slice(0, 28);
  c.messages.push({
    author: "用户",
    text: o.text,
    time: now(),
    task: t.id,
    files: o.files?.map((f) => f.name),
  });
  const waiting = new Map(
    steps.filter((s) => busy.has(s.agent)).map((s) => [s, null]),
  );
  const job = { p, c, t, workers: new Set(), waiting };
  jobs.set(t.id, job);
  save();
  void execute(job, o);
  return { tid: t.id };
}
function drain() {
  releaseReadyBranches(active());
  for (const [cid, queue] of queues) {
    const c = chats.find((x) => x.id === cid);
    const p = projects.find((x) => x.id === c?.pid);
    if (!c || !p || p.archived || paused.has(cid)) continue;
    while (queue.length) {
      const item = queue[0];
      try {
        if (!dispatch(c, p, item.o, false)) break;
        queue.shift();
      } catch (e) {
        item.error = e.message;
        paused.add(cid);
        break;
      }
    }
    if (!queue.length) queues.delete(cid);
    changed = true;
  }
}
// Explicit user action only. Nothing is replayed by the startup path.
// Validate before replacing the visible task or submitting any model call.
function resumeFromCheckpoint(c, p, t, o) {
  if (
    !c ||
    !p ||
    p.archived ||
    c.pid !== p.id ||
    !t ||
    jobs.has(t.id) ||
    o.confirm !== true ||
    t.mode !== "自动调度" ||
    t.steps[0].kind !== "planner"
  )
    throw Error(tr("actionUnavailableNow"));
  if (active().some((j) => j.c === c) || queues.has(c.id))
    throw Error(tr("resumeBusy"));
  const restart = restartPlan(t, o),
    cp = t.checkpoint;
  const settings = state.settings,
    status = statuses();
  const lead = t.steps[0].agent;
  if (
    !settings.agentOrder.includes(lead) ||
    !status[lead]?.ok ||
    !capabilities(lead).write ||
    (settings.planner && settings.planner !== lead)
  )
    throw Error(tr("plannerOffline"));
  const reason = blocked(lead, settings, status[lead]);
  if (reason) throw Error(reason);
  const permitted = workerMenu(lead, settings, status, occupied());
  for (const s of restart.steps) {
    if (restart.done.some((d) => d.node === s.node)) continue;
    const type = cp.planned.tasks.find((x) => x.id === s.node).type;
    if (!permitted.some((x) => x.agent === s.agent && x.types.includes(type)))
      throw Error(tr("noWorker"));
  }
  const text = c.messages.find(
    (m) =>
      m.task === t.id && m.step == null && ["用户", "User"].includes(m.author),
  )?.text;
  if (!text) throw Error(tr("checkpointInvalid"));
  const dir = path.join(data, "runs", t.id, "resume-" + id());
  const base = path.join(dir, "workspace");
  if (headOf(p.dir) !== cp.head) throw Error(tr("baselineChanged"));
  const note = snapshot(p.dir, base, cp.write);
  if (snapshotTree(base) !== cp.tree || headOf(p.dir) !== cp.head)
    throw Error(tr("baselineChanged"));
  // Historical attempts keep their own indices and telemetry. Never reserve a stale slot.
  for (const s of t.steps) if (!s.end) s.end = t.end || now();
  if (t.full) t.previouslyElevated = true;
  t.full = false;
  t.resumes = (t.resumes || 0) + 1;
  if (restart.reset.size) t.revisions++;
  t.state = "执行中";
  delete t.error;
  delete t.end;
  t.parallel = true;
  cp.autoRepair = cp.autoRepair && settings.autoRepair !== false;
  log(t, note);
  log(t, tr("resumeLog", { count: restart.done.length }));
  if (restart.reset.size)
    log(t, tr("repairLog", { nodes: [...restart.reset].join(", ") }));
  const job = { p, c, t, workers: new Set(), waiting: new Map(), restart, dir };
  jobs.set(t.id, job);
  void execute(job, { mode: t.mode, write: cp.write, text });
  return { tid: t.id };
}
async function action(o) {
  let c = chats.find((x) => x.id === o.cid),
    p = projects.find((x) => x.id === (o.pid || c?.pid)),
    t = c?.tasks.find((x) => x.id === o.tid);
  let result = {};
  const running = jobs.get(t?.id);
  if (
    [
      "send",
      "apply",
      "undo",
      "workspace",
      "projectDiff",
      "commitWriteback",
    ].includes(o.op) &&
    (!c || p?.id !== c.pid)
  )
    throw Error(tr("chatOrProjectChanged"));
  switch (o.op) {
    case "approvalBatch":
      approvals.answerBatch(o);
      break;
    case "approval":
      approvals.answer(o);
      break;
    case "projectMode":
      if (!p || p.archived || !["read", "write"].includes(o.mode))
        throw Error(tr("invalidProjectMode"));
      p.defaultWrite = o.mode === "write";
      break;
    case "detect":
      detect();
      break;
    case "folder": {
      if (mac) {
        const { stdout } = await promisify(execFile)("/usr/bin/osascript", [
          "-e",
          "try",
          "-e",
          "return POSIX path of (choose folder)",
          "-e",
          "on error number -128",
          "-e",
          'return ""',
          "-e",
          "end try",
        ]);
        return { dir: stdout.trimEnd() };
      }
      const { stdout } = await promisify(execFile)(
        "powershell.exe",
        [
          "-NoProfile",
          "-WindowStyle",
          "Hidden",
          "-NonInteractive",
          "-STA",
          "-Command",
          "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object Windows.Forms.FolderBrowserDialog; if($d.ShowDialog() -eq 'OK'){$d.SelectedPath}",
        ],
        { windowsHide: true },
      );
      return { dir: stdout.trim() };
    }
    case "create":
      result.cid = create(o.name.trim() || tr("newProjectDefault"), o.dir);
      break;
    case "chat":
      result.cid = chat(p);
      break;
    case "rename":
      p.name = o.name.trim() || p.name;
      break;
    case "archive":
      if (
        active().some((j) => j.p === p) ||
        chats.some((x) => x.pid === p.id && queues.has(x.id))
      )
        throw Error(tr("projectInUse"));
      p.archived = !p.archived;
      break;
    case "pin":
      c.pin = !c.pin;
      break;
    case "delete":
      if (
        !c ||
        active().some((j) => j.c === c) ||
        queues.has(c.id) ||
        !o.confirm
      )
        throw Error(tr("cannotDeleteChat"));
      chats.splice(chats.indexOf(c), 1);
      break;
    case "memory":
      p.memory = o.memory;
      p.summary = o.summary;
      delete p.summaryChat;
      break;
    case "compact":
      if (!c || active().some((j) => j.c === c))
        throw Error(tr("waitChatFinish"));
      compact(c, state.settings, tr("compactManualReason"));
      break;
    case "reset":
      if (active().some((j) => j.c === c)) throw Error(tr("stopTaskFirst"));
      c.sessions = {};
      c.meters = {};
      break;
    case "lang": {
      if (!LANGS.includes(o.lang)) throw Error(tr("invalidLanguage"));
      state.settings.lang = o.lang;
      setLang(o.lang);
      writeLangFile(o.lang);
      result = { lang: o.lang };
      break;
    }
    case "settings": {
      let x = o.settings;
      delete x.daily;
      delete x.rounds;
      if (
        !Number.isInteger(x.compress) ||
        x.compress < 300 ||
        x.compress > 8000
      )
        throw Error(tr("summaryLengthRange"));
      if (
        (x.prefer &&
          (!state.settings.agentOrder.includes(x.prefer) ||
            capabilities(x.prefer).manual)) ||
        !x.models ||
        Object.values(x.models).some((v) => v && !/^[\w.:/-]{1,120}$/.test(v))
      )
        throw Error(tr("invalidModelSettings"));
      const validAgent = (k) =>
        state.settings.agentOrder.includes(k) && !capabilities(k).manual;
      if (
        (x.planner &&
          (!validAgent(x.planner) || !capabilities(x.planner).write)) ||
        (x.workers != null &&
          (!Array.isArray(x.workers) || !x.workers.every(validAgent)))
      )
        throw Error(tr("invalidModelSettings"));
      if (x.lang != null && !LANGS.includes(x.lang))
        throw Error(tr("invalidLanguage"));
      if (
        x.threshold != null &&
        (!Number.isInteger(x.threshold) ||
          x.threshold < 4000 ||
          x.threshold > 128000)
      )
        throw Error(tr("thresholdRange"));
      for (const [k, v] of Object.entries(x.reserve || {})) {
        if (
          !["codex", "agy"].includes(k) ||
          !Number.isInteger(v) ||
          v < 0 ||
          v > 100
        )
          throw Error(tr("reserveRange"));
      }
      for (const [k, v] of Object.entries(x.efforts || {})) {
        const info = agents[k]?.status;
        const model =
          x.models[k] ||
          info?.defaultModel ||
          (k === "agy" ? "default" : info?.models?.[0]);
        if (
          v &&
          !info?.efforts?.[model]?.includes(v) &&
          !(
            state.settings.efforts?.[k] === v &&
            x.models[k] === state.settings.models[k]
          )
        )
          throw Error(tr("effortUnavailableRefresh"));
      }
      const nextLang =
        x.lang != null ? normalizeLang(x.lang) : state.settings.lang;
      const {
        compress,
        threshold,
        save,
        prefer,
        models,
        efforts = {},
        reserve = {},
      } = x;
      if (
        [models, efforts, reserve].some(
          (field) =>
            !field ||
            typeof field !== "object" ||
            Array.isArray(field) ||
            Object.keys(field).some(
              (id) => !state.settings.agentOrder.includes(id),
            ),
        )
      )
        throw Error(tr("settingsMembersChanged"));
      setLang(nextLang);
      writeLangFile(nextLang);
      state.settings = {
        compress,
        threshold,
        save,
        prefer,
        models,
        efforts,
        reserve,
        planner: x.planner || undefined,
        autoRepair: x.autoRepair !== false,
        workers: x.workers ?? undefined,
        lang: nextLang,
        agentOrder: state.settings.agentOrder,
      };
      break;
    }
    case "accept":
      if (t.state === "等待验收" && !t.files.length) t.state = "已验收";
      break;
    case "workspace": {
      const files = projectFiles(p.dir);
      const history = chats
        .filter((x) => x.pid === p.id)
        .flatMap((x) => x.tasks);
      const stale = history
        .filter(
          (v) =>
            v.state === "等待验收" &&
            v.files.length &&
            !matchesFiles(p.dir, v.files, "before"),
        )
        .map((v) => v.id);
      const candidate = history.find((v) => canCommit(p.dir, v, files));
      return {
        pid: p.id,
        files,
        stale,
        candidate: candidate?.id,
        self: path.resolve(p.dir).toLowerCase() === process.cwd().toLowerCase(),
      };
    }
    case "projectDiff":
      return { name: o.name, patch: projectDiff(p.dir, o.name) };
    case "commitWriteback":
      if (!t || active().some((j) => j.p === p) || o.confirm !== true)
        throw Error(tr("cannotCommitNow"));
      t.commit = commitWriteback(p.dir, t);
      t.state = "已提交";
      result = { commit: t.commit };
      break;
    case "apply":
    case "undo": {
      let undo = o.op === "undo";
      if (
        active().some((j) => j.p === p) ||
        o.confirm !== true ||
        !t?.files.length ||
        (!undo &&
          t.engine === "dag" &&
          (t.checkpoint || t.verdict !== "pass")) ||
        t.state !== (undo ? "已应用" : "等待验收")
      )
        throw Error(tr("actionUnavailableNow"));
      const head = headOf(p.dir);
      if (undo && t.appliedHead && head !== t.appliedHead)
        throw Error(tr("undoBranchMoved"));
      apply(p.dir, t.files, undo);
      if (!undo) t.appliedHead = head;
      t.state = undo ? "已回滚" : "已应用";
      break;
    }
    case "addAgent": {
      const entry = connection(o.entry || {}, state.connections);
      if (entry.kind !== "web" && (jobs.size || queues.size))
        throw Error(tr("waitTasksBeforeAgentChange"));
      register(entry, o.key);
      state.connections.push(entry);
      syncOrder();
      if (entry.kind === "account") detect();
      result.id = entry.id;
      break;
    }
    case "apiKey": {
      const item = state.connections.find(
        (e) => e.id === o.id && e.kind === "api",
      );
      if (!item || !o.key || occupied().has(o.id))
        throw Error(tr("checkConnectionStateAndKey"));
      agents[o.id].configure(o.key);
      break;
    }
    case "removeAgent": {
      const entry = state.connections.find((e) => e.id === o.id);
      if (!entry) throw Error(tr("connectionNotFound"));
      if (entry.kind !== "web") {
        if (jobs.size || queues.size)
          throw Error(tr("waitTasksBeforeAgentChange"));
        for (const field of ["models", "efforts", "reserve"])
          delete state.settings[field][o.id];
        for (const chat of chats) {
          for (const key of Object.keys(chat.sessions))
            if (key.startsWith(o.id + ":")) delete chat.sessions[key];
        }
        if (entry.kind === "api") {
          delete agents[o.id];
          delete names[o.id];
        }
      }
      state.connections = state.connections.filter((e) => e.id !== o.id);
      syncOrder();
      break;
    }
    case "agentOrder":
      state.settings.agentOrder = normalizeAgentOrder(
        o.order,
        state.settings.agentOrder,
      );
      drain();
      break;
    case "queueMove":
    case "queueRemove":
    case "queuePause":
    case "queueStart": {
      const queue = queues.get(c?.id);
      if (!queue) throw Error(tr("queueChanged"));
      if (o.op === "queueStart") paused.delete(c.id);
      else if (o.op === "queuePause") paused.add(c.id);
      else {
        const index = queue.findIndex((x) => x.id === o.id);
        if (index < 0) throw Error(tr("queueMessageDequeued"));
        if (o.op === "queueMove") {
          if (!Number.isInteger(o.to) || o.to < 0 || o.to >= queue.length)
            throw Error(tr("queuePositionInvalid"));
          queue.splice(o.to, 0, queue.splice(index, 1)[0]);
        } else queue.splice(index, 1);
        if (!queue.length) {
          queues.delete(c.id);
          paused.delete(c.id);
        }
      }
      drain();
      break;
    }
    case "enableFull":
      if (
        !running ||
        running.stop ||
        t.full ||
        (t.plan ?? t.steps).some(
          (s) => s.write && !capabilities(s.agent).full,
        ) ||
        !t.steps.some((s) => s.write && !s.end)
      )
        throw Error(tr("noDevStepToUpgrade"));
      log(t, tr("logUserEnabledFull"));
      approvals.enableFull(running);
      break;
    case "continueTask":
      return resumeFromCheckpoint(c, p, t, o);
    case "send": {
      if (
        !c ||
        !p ||
        p.archived ||
        typeof o.text !== "string" ||
        !o.text.trim() ||
        !state.settings.agentOrder.includes(o.target) ||
        (o.write != null && typeof o.write !== "boolean")
      )
        throw Error(tr("selectValidProjectAndAgent"));
      o.mode = normalizeMode(o.mode);
      const hasAll =
        o.text.includes("@全部") || /@all(?![a-z0-9_])/i.test(o.text);
      if (capabilities(o.target).manual && o.mode === "单模型" && hasAll)
        throw Error(tr("apiSingleModelOnly"));
      if (o.mode === "单模型" && hasAll) o.mode = "群聊";
      result = dispatch(c, p, o);
      break;
    }
    case "extend": {
      if (!running || running.t !== t) throw Error(tr("taskAlreadyEnded"));
      const worker = [...running.workers].find(
        (w) => w.step === t.steps[o.step],
      );
      if (!worker || !worker.step.deadline)
        throw Error(tr("stageNeedsNoExtend"));
      worker.touch();
      worker.log(tr("logUserExtended"));
      break;
    }
    case "stop":
      if (!running) throw Error(tr("taskAlreadyEnded"));
      stop(running);
      break;
    case "pause":
      if (running) {
        if (
          t.steps[0].kind === "planner"
            ? t.currentStage === "review"
            : running.t.parallel || !t.steps.some((s) => s.state === "待执行")
        )
          throw Error(tr("noRemainingStagesToPause"));
        running.pause = true;
        if (t.checkpoint) {
          for (const [s, wake] of running.waiting) {
            if (wake) {
              running.waiting.delete(s);
              wake();
            }
          }
        }
        running.t.state = "暂停中";
      }
      break;
    case "resume":
      if (running) {
        if (
          o.target &&
          (running.t.full ||
            running.t.parallel ||
            t.steps[0].kind === "planner")
        )
          throw Error(tr("cannotReassignFullOrParallel"));
        if (o.target) {
          if (
            !state.settings.agentOrder.includes(o.target) ||
            capabilities(o.target).manual
          )
            throw Error(tr("cannotHandoffToAgent"));
          let s = running.t.steps.find((x) => x.state === "待执行");
          if (
            s &&
            active().some(
              (j) =>
                j !== running && j.t.steps.some((x) => x.agent === o.target),
            )
          )
            throw Error(tr("agentBusy"));
          if (s && !(s.write && !capabilities(o.target).write))
            Object.assign(s, { agent: o.target, agentName: names[o.target] });
          else if (s) throw Error(tr("localCannotWrite"));
        }
        running.pause = false;
        running.wake?.();
        running.t.state = "执行中";
        drain();
      }
      break;
    case "quitIdle":
      if (jobs.size || queues.size || approvals.view().length)
        throw Error(tr("activeTasksOrQueueRunning"));
      setTimeout(() => process.exit(0), 300);
      break;
    case "shutdown":
      queues.clear();
      for (const job of jobs.values()) stop(job);
      setTimeout(() => process.exit(0), 1200);
      break;
    default:
      throw Error(tr("unknownOp"));
  }
  save();
  return result;
}
http
  .createServer(async (req, res) => {
    try {
      if (
        req.headers.host !== host ||
        (req.headers.origin && req.headers.origin !== "http://" + host) ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        throw Error(tr("localhostOnly"));
      res.setHeader("Cache-Control", "no-store");
      if (req.url === "/desktop")
        return res.end(
          "Relay-Windows-1.5.0" +
            (process.env.RELAY_PACKAGED ? "-portable" : ""),
        );
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
      if (req.url === "/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        clients.add(res);
        res.write("data: change\n\n");
        res.on("close", () => clients.delete(res));
        return;
      }
      if (req.url === "/state" || req.url === "/action") {
        res.setHeader("Content-Type", "application/json");
        if (req.url === "/state") return res.end(JSON.stringify(view()));
        if (req.method !== "POST" || req.headers["x-relay"] !== "1")
          throw Error(tr("invalidRequest"));
        let chunks = [],
          len = 0;
        for await (const b of req) {
          if ((len += b.length) > 8e6) throw Error(tr("requestTooLarge"));
          chunks.push(b);
        }
        return res.end(
          JSON.stringify(
            await action(JSON.parse(Buffer.concat(chunks).toString())),
          ),
        );
      }
      const f = req.url === "/" ? "index.html" : req.url.slice(1);
      if (
        !/^(assets\/)?[\w.-]+\.(html|svg|png|js|css)$/.test(f) ||
        !fs.existsSync("dist/" + f)
      ) {
        res.writeHead(404);
        return res.end();
      }
      res.setHeader(
        "Content-Type",
        {
          html: "text/html; charset=utf-8",
          svg: "image/svg+xml",
          png: "image/png",
          js: "text/javascript",
          css: "text/css",
        }[f.split(".").pop()],
      );
      res.end(fs.readFileSync("dist/" + f));
    } catch (e) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: e.message }));
    }
  })
  .listen(port, "127.0.0.1", () => {
    console.log("Relay http://" + host);
    detect();
  });
