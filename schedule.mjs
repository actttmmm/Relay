import { createHash } from "node:crypto";
export const names = {
  codex: "Codex",
  agy: "Antigravity",
  deepseek: "DeepSeek Harness",
  local: "本地模型",
};
export function remaining(agent, settings, info) {
  let ratios = [];
  if (agent === "codex") ratios = info?.windows?.map((x) => x.remaining) || [];
  if (agent === "agy") {
    const model = settings.models?.agy || "";
    const rows = (info?.quota || "").trim().split(/\r?\n/);
    ratios = rows
      .filter(
        (line) =>
          !model ||
          (/claude|gpt/i.test(model) ? /claude|gpt/i : /gemini/i).test(
            line.split("\t")[0],
          ),
      )
      .map((line) => Number(line.match(/\t(\d+(?:\.\d+)?)%/)?.[1]))
      .filter(Number.isFinite);
  }
  return ratios.length ? Math.min(...ratios) : null;
}
export function blocked(agent, settings, info) {
  const left = remaining(agent, settings, info);
  const reserve = settings.reserve?.[agent] || 0;
  if (
    reserve &&
    (left === null || !info.quotaAt || Date.now() - info.quotaAt > 600000)
  )
    return "额度暂无有效快照，请刷新模型看板";
  if (left !== null && left <= reserve)
    return "官方剩余 " + left + "%，已到额度保留线";
}
export const modes = ["单模型", "多模型", "交叉复核", "群聊", "自动调度"];

export function normalizeAgentOrder(order) {
  return [
    ...new Set([...(Array.isArray(order) ? order : []), ...Object.keys(names)]),
  ].filter((k) => typeof k === "string" && Object.hasOwn(names, k));
}
function mentions(text) {
  const found = [
    ...text.matchAll(
      /@(Antigravity|Codex|DeepSeek(?: Harness)?|dsh|agy|本地模型|本地|local|qwen)(?![a-z0-9_])/gi,
    ),
  ];
  return [
    ...new Set(
      found.map(([, k]) =>
        /^(agy|antigravity)$/i.test(k)
          ? "agy"
          : /^codex$/i.test(k)
            ? "codex"
            : /^(deepseek|dsh)/i.test(k)
              ? "deepseek"
              : "local",
      ),
    ),
  ];
}
export function requestBytes({ text = "", files = [] }) {
  return (
    Buffer.byteLength(text) +
    files.reduce(
      (n, f) =>
        n + (/^image\//.test(f.type) ? 0 : Buffer.byteLength(f.data, "base64")),
      0,
    )
  );
}
export function plan(o, settings = {}, status, busy = new Set()) {
  const { mode, target, text = "" } = o;
  if (!modes.includes(mode)) throw Error("未知工作模式");
  const step = (agent, title, write = false) => ({
    agent,
    title,
    write,
    state: "待执行",
  });
  const order = normalizeAgentOrder(settings.agentOrder);
  const available = (a) =>
    !status || (status[a]?.ok && !blocked(a, settings, status[a]));
  const online = order.filter(available);
  const image = o.files?.some((f) => /^image\//.test(f.type));
  const localFits = requestBytes(o) <= 2200;
  const all = text.includes("@全部");
  const named = all ? [] : mentions(text);
  const explicit = named.length > 0;
  const candidates = explicit ? named : online;
  if (mode === "单模型")
    return [step(target, "独立执行", o.write && target !== "local")];
  if (mode === "交叉复核") {
    if (!o.write || target === "local")
      throw Error("交叉复核需要选择云端规划者并开启副本开发");
    const other = online.find((a) => a !== target && a !== "local");
    if (!other || !available(target))
      throw Error("交叉复核需要两位可用的开发智能体");
    return [
      step(target, "制定方案"),
      step(other, "执行开发", true),
      step(target, "审查修改"),
      step(other, "自动化测试"),
      step(target, "最终报告"),
    ];
  }
  if (mode === "群聊") {
    const members = candidates.filter(
      (a) => explicit || a !== "local" || localFits,
    );
    if (!explicit && members.length < 2)
      throw Error(
        "群聊并行需要至少两位可用成员，请检查在线状态、额度或输入长度，也可用 @ 指定成员",
      );
    const lead = members.find(
      (a) =>
        (!o.write || a !== "local") &&
        (!image || a === "codex") &&
        available(a),
    );
    if (!lead) throw Error("没有可用的群聊主执行者，请检查成员和附件");
    return [lead, ...members.filter((a) => a !== lead)].map((a, i) =>
      step(a, "群聊并行", !!o.write && i === 0),
    );
  }
  const auto = mode === "自动调度";
  const parallel = auto && (o.parallel || all || named.length > 1);
  const code = /开发|实现|修复|代码|重构|bug|test/i.test(text);
  const pool = candidates.filter(
    (a) => available(a) && (a !== "local" || localFits),
  );
  const eligible = pool.filter(
    (a) =>
      (!image || a === "codex") &&
      (a !== "local" || !(o.write || (auto && code && !explicit))),
  );
  if (auto && !explicit) {
    const preferred =
      !code && !o.write && settings.save
        ? "local"
        : code
          ? "codex"
          : settings.prefer;
    eligible.sort((a, b) => Number(b === preferred) - Number(a === preferred));
  }
  if (!eligible.length)
    throw Error("没有符合任务能力、在线状态和额度要求的智能体");
  const agent = eligible.find((a) => !busy.has(a)) || eligible[0];
  if (!parallel) return [step(agent, auto ? "自动调度" : "顺位执行", o.write)];
  const roles = ["主执行", "方案复核", "边界检查", "验收清单"];
  return [agent, ...pool.filter((a) => a !== agent)].map((a, i) =>
    step(a, roles[i], i === 0 && !!o.write),
  );
}
export function extend(t, index, answer) {
  const s = t.steps[index],
    next = index + 1;
  if (s.title === "审查修改" && !/^\s*PASS\b/i.test(answer)) {
    const fingerprint = createHash("sha256")
      .update(JSON.stringify((t.files || []).map((f) => [f.name, f.after])))
      .digest("hex");
    t.reviewed ??= [];
    if (t.reviewed.includes(fingerprint)) {
      t.remaining = answer;
      t.steps.splice(next);
      return;
    }
    t.reviewed.push(fingerprint);
    t.steps.splice(
      next,
      0,
      {
        agent: t.steps[1].agent,
        title: "修复问题",
        write: true,
        state: "待执行",
      },
      { ...s, state: "待执行", start: undefined, end: undefined },
    );
  }
  if (t.mode === "群聊" && next === t.steps.length) {
    const m = answer.match(/^HANDOFF (codex|agy|deepseek|local) (.{1,500})$/m);
    if (m && s.agent !== m[1] && !t.steps.some((x) => x.agent === m[1])) {
      t.steps.push({
        agent: m[1],
        title: "请求交接",
        note: m[2],
        write: false,
        state: "待执行",
      });
    }
  }
}
