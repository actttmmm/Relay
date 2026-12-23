import { capabilities } from "./catalog.mjs";
import { t } from "./i18n.mjs";

// Treat dependent instructions, embedded code and non-task list items as a unit.
const sequence =
  /最后|再执行|执行完|然后|随后|之后|完成后|再根据|接着|依赖于|基于上述|先.{1,60}再|串行|\b(then|afterwards|after that|depends on|sequentially|based on the above)\b/i;
const action =
  /^(?:请|同时|分别|并行|另外|独立|please\s+)*(?:@|开发|设计|实现|新增|增加|创建|修改|更新|修复|优化|重构|编写|写|补充|添加|调整|生成|整理|总结|概括|翻译|提取|解释|分析|检查|审查|评估|列出|给出|计算|对比|比较|前端|后端|测试|文档|界面|implement|add|build|create|fix|write|update|change|optimize|refactor|review|inspect|analyze|check|test|list|explain|compare|calculate|translate|summarize|design|generate|frontend|backend|docs)/i;
const marker = /^\s*(?:[-*•]\s+|\d{1,2}[.、)）]\s*)/;
const editing =
  /开发|实现|修复|创建|新增|编写|补充|添加|修改|更新|重构|优化|增加|调整|写入|\b(implement|fix|build|create|add|edit|patch|write|update|change|refactor|optimize)\b/i;
const repository =
  /代码|项目|文件|仓库|目录|前端|后端|测试|接口|数据库|脚本|模块|组件|源码|README|\.[a-z]{1,5}\b|\b(repos?|repositor(?:y|ies)|projects?|files?|code|coding|tests?|debug|bug|frontend|backend|database|api|component)\b/i;
const difficult =
  /并发|死锁|架构|重构|安全|迁移|调度|性能|复杂|算法|数据库|\b(concurrency|deadlock|architecture|security|migration|performance|algorithm|refactor)\b/i;
const simple =
  /^(?:\s*\d+\s*[-+*/×÷]\s*\d+\s*[=？?]?\s*)$|摘要|简述|简短|翻译|总结|概括|提取|润色|列出|起名|文案|计算|\b(brief|translate|summari[sz]e|extract|rewrite|list|calculate)\b/i;

export function splitRequest(text) {
  if (
    sequence.test(text) ||
    text.includes("\x60\x60\x60") ||
    text.includes("~~~")
  )
    return null;
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  let shared = "";
  if (lines.length > 2 && /[:：]$/.test(lines[0]))
    shared = lines.shift() + "\n";
  let parts = lines;
  if (lines.length === 1) {
    parts = lines[0]
      .split(
        /\s*(?:[；;]|[，,]?\s*(?:同时|另外|并且|以及|并行处理|并(?=编写|修改|创建|实现|更新|添加|修复|优化|生成|翻译|总结))|[，,]|(?:\s+and\s+|\s+in parallel with\s+))\s*/i,
      )
      .filter(Boolean);
  }
  if (parts.length < 2 || parts.length > 32) return null;
  const listed = parts.every((x) => marker.test(x));
  parts = parts.map((x) => x.replace(marker, "").trim());
  if (
    parts.some(
      (x) =>
        !x ||
        (!listed && !action.test(x)) ||
        /^(禁止|不要|不得|只允许|注意|限制|must not|do not|never|only )/i.test(
          x,
        ),
    )
  )
    return null;
  return { shared, parts };
}

function classify(text, write, size) {
  const hard = difficult.test(text) || size > 4500;
  const tools = repository.test(text) || editing.test(text) || hard;
  const light = !tools && size <= 1900 && simple.test(text);
  const kind = hard
    ? "complex"
    : light
      ? "text"
      : /前端|页面|布局|样式|界面|\b(ui|css|frontend|layout)\b/i.test(text)
        ? "ui"
        : /测试|用例|文档|\b(tests?|docs|documentation)\b/i.test(text)
          ? "checks"
          : tools || write
            ? "code"
            : "general";
  return { kind, tools, write: !!write && !light, size };
}

// Prefer free slots first. The role hints are local routing rules, not model benchmarks.
const affinities = {
  complex: "codex",
  code: "codex",
  ui: "agy",
  checks: "deepseek",
  text: "local",
};
function assign(units, ctx) {
  const {
    pool,
    busy,
    settings,
    auto,
    explicit,
    full,
    shared,
    attachmentBytes,
  } = ctx;
  const groups = new Map();
  const info = units.map((text, index) => {
    const profile = classify(
      text,
      ctx.write,
      Buffer.byteLength(shared + text) + attachmentBytes,
    );
    const pin = ctx.mentions(text);
    const eligible = pool.filter((a) => {
      if (pin.length && !pin.includes(a)) return false;
      if (full && profile.write && !capabilities(a).full) return false;
      if (a !== "local") return true;
      return (
        profile.size <= 1900 && !profile.write && (!profile.tools || explicit)
      );
    });
    return { text, index, profile, eligible };
  });
  // Reserve the scarce slots for pinned and demanding work before cheap work.
  info.sort(
    (a, b) =>
      a.eligible.length - b.eligible.length ||
      Number(b.profile.kind === "complex") -
        Number(a.profile.kind === "complex"),
  );
  for (const item of info) {
    const { eligible, profile } = item;
    const preferred =
      auto && !explicit
        ? affinities[profile.kind] ||
          (settings.save && !profile.tools && !profile.write
            ? "local"
            : settings.prefer)
        : "";
    const cheapLocal =
      auto &&
      settings.save &&
      profile.kind === "text" &&
      !explicit &&
      !ctx.force;
    const score = (a) =>
      (busy.has(a) ? 10000 : 0) +
      (cheapLocal && a === "local" ? 0 : groups.get(a)?.items.length || 0) *
        100 +
      (auto && !explicit && ctx.lowQuota.has(a) ? 45 : 0) +
      (a === preferred ? -30 : 0) +
      (auto && !explicit && a === settings.prefer ? -2 : 0) +
      pool.indexOf(a);
    const a = eligible
      .filter(
        (a) =>
          a !== "local" ||
          (groups.get(a)?.bytes || 0) + profile.size + 1 <= 1900,
      )
      .sort((a, b) => score(a) - score(b))[0];
    if (!a) throw Error(t("noEligibleAgent"));
    const group = groups.get(a) || {
      agent: a,
      items: [],
      bytes: 0,
      write: false,
      kind: profile.kind,
    };
    group.items.push(item);
    group.bytes += profile.size + 1;
    group.write ||= profile.write;
    groups.set(a, group);
  }
  return [...groups.values()].map((g) => {
    g.items.sort((a, b) => a.index - b.index);
    return {
      agent: g.agent,
      title: ctx.auto ? "自动调度" : "顺位执行",
      write: g.write,
      state: "待执行",
      kind: g.kind,
      scope: shared ? g.items.map((i) => i.text).join("\n") : undefined,
      assignment: shared + g.items.map((i) => i.text).join("\n"),
    };
  });
}

export function route(o, ctx) {
  const { text = "", full, write } = o;
  const { auto, explicit, all, busy, image, pool, mentions } = ctx;
  const forced =
    all ||
    (pool.length > 1 && explicit && o.parallel !== false) ||
    o.parallel === true;
  const split =
    !image && !full && o.parallel !== false && !all && splitRequest(text);
  const common = { ...ctx, full, write, force: forced, shared: "" };
  if (
    split &&
    (!explicit ||
      (split.parts.every((x) => mentions(x).length === 1) &&
        !mentions(split.shared).length))
  ) {
    const steps = assign(split.parts, { ...common, shared: split.shared });
    if (steps.length > 1) return steps;
    if (!forced && (!write || steps[0].write))
      return [{ ...steps[0], assignment: text, scope: undefined }];
  }
  const candidates = pool.filter(
    (a) =>
      (!image || capabilities(a).images) &&
      (!write || capabilities(a).write) &&
      (!full || capabilities(a).full),
  );
  const [lead] = assign([text], {
    ...common,
    pool: candidates,
    mentions: () => [],
  });
  lead.write = !!write;
  const complex =
    auto &&
    !full &&
    lead.kind === "complex" &&
    difficult.test(text) &&
    !explicit &&
    !ctx.settings.save &&
    o.parallel !== false &&
    !image &&
    !sequence.test(text);
  if (!forced && !complex) return [lead];
  const rest = pool.filter(
    (a) =>
      a !== lead.agent &&
      (all || explicit || !busy.has(a)) &&
      (a !== "local" ||
        Buffer.byteLength(text) + ctx.attachmentBytes <= 1900) &&
      (forced || a !== "local"),
  );
  if (!rest.length) return [lead];
  lead.title = "主执行";
  const roles = ["方案复核", "边界检查", "验收清单"];
  return [
    lead,
    ...rest.slice(0, forced ? rest.length : 1).map((agent, i) => ({
      agent,
      title: roles[i] || "独立复核",
      write: false,
      state: "待执行",
      kind: "review",
    })),
  ];
}
