import { route } from "./routing.mjs";
import { createHash } from "node:crypto";
import { catalog, legacy, names, capabilities } from "./catalog.mjs";
import { t } from "./i18n.mjs";
export { names };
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
    return t("quotaMissingSnapshot");
  if (left !== null && left <= reserve)
    return t("quotaReachedReserve", { left });
}
export const modes = ["单模型", "多模型", "交叉复核", "群聊", "自动调度"];
const modeAliases = {
  single: "单模型",
  multi: "多模型",
  review: "交叉复核",
  group: "群聊",
  auto: "自动调度",
};

export function normalizeMode(mode) {
  return modeAliases[mode] || mode;
}
export function normalizeAgentOrder(order, enabled = legacy) {
  return [
    ...new Set([...(Array.isArray(order) ? order : []), ...enabled]),
  ].filter((k) => enabled.includes(k));
}
export function mentions(text) {
  const aliases = Object.entries(catalog).flatMap(([id, spec]) =>
    [id, spec.name, ...(spec.aliases || [])].map((label) => [
      label.toLowerCase(),
      id,
    ]),
  );
  aliases.sort(([a], [b]) => b.length - a.length);
  const lower = text.toLowerCase(),
    found = new Set();
  for (const { index } of lower.matchAll(/@/g)) {
    const tail = lower.slice(index + 1);
    const match = aliases.find(
      ([label]) =>
        tail.startsWith(label) && !/[a-z0-9_]/.test(tail[label.length] || ""),
    );
    if (match) found.add(match[1]);
  }
  return [...found];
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
  const { target, text = "" } = o;
  const mode = normalizeMode(o.mode);
  if (!modes.includes(mode)) throw Error(t("unknownMode"));
  const step = (agent, title, write = false) => ({
    agent,
    title,
    write,
    state: "待执行",
  });
  const order = settings.agentOrder ?? legacy;
  const canWrite = (a) => capabilities(a).write;
  const canSee = (a) => capabilities(a).images;
  const available = (a) =>
    !status || (status[a]?.ok && !blocked(a, settings, status[a]));
  const online = order.filter((a) => !capabilities(a).manual && available(a));
  const image = o.files?.some((f) => /^image\//.test(f.type));
  const localFits = requestBytes(o) <= 2200;
  if (mode === "单模型" || mode === "交叉复核") {
    if (!order.includes(target)) throw Error(t("addOrSelectAgent"));
    if (mode === "单模型")
      return [step(target, "独立执行", o.write && canWrite(target))];
  }
  const all = text.includes("@全部") || /@all(?![a-z0-9_])/i.test(text);
  const named = all ? [] : mentions(text);
  if (named.some((a) => !order.includes(a)))
    throw Error(t("mentionedAgentNotAdded"));
  const explicit = named.length > 0;
  const candidates = explicit ? named : online;
  if (mode === "交叉复核") {
    if (!o.write || !canWrite(target))
      throw Error(t("reviewRequiresCloudAndWrite"));
    const other = online.find((a) => a !== target && canWrite(a));
    if (!other || !available(target)) throw Error(t("reviewRequiresTwoAgents"));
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
    if (!explicit && members.length < 2) throw Error(t("groupNeedsTwoMembers"));
    const lead = members.find(
      (a) => (!o.write || canWrite(a)) && (!image || canSee(a)) && available(a),
    );
    if (!lead) throw Error(t("groupNoLead"));
    return [lead, ...members.filter((a) => a !== lead)].map((a, i) =>
      step(a, "群聊并行", !!o.write && i === 0),
    );
  }
  const pool = candidates.filter(
    (a) => available(a) && !capabilities(a).manual,
  );
  if (explicit && pool.length !== named.length)
    throw Error(t("noEligibleAgent"));
  const lowQuota = new Set(
    pool.filter((a) => {
      const left = remaining(a, settings, status?.[a]);
      return (
        left !== null &&
        status[a].quotaAt &&
        Date.now() - status[a].quotaAt <= 600000 &&
        left - (settings.reserve?.[a] || 0) <= 10
      );
    }),
  );
  return route(o, {
    lowQuota,
    auto: mode === "自动调度",
    pool,
    settings,
    busy,
    image,
    all,
    explicit,
    mentions,
    attachmentBytes: requestBytes({ files: o.files }),
  });
}
export function extend(t, index, answer, enabled = legacy) {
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
    const m = answer.match(/^HANDOFF ([a-z]+) (.{1,500})$/m);
    if (
      m &&
      enabled.includes(m[1]) &&
      Object.hasOwn(catalog, m[1]) &&
      s.agent !== m[1] &&
      !t.steps.some((x) => x.agent === m[1])
    ) {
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
