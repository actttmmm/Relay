import test from "node:test";
import assert from "node:assert/strict";
import { plan } from "../schedule.mjs";
import { collectProposals } from "../parallel.mjs";

const ids = ["codex", "agy", "deepseek", "local"];
const online = Object.fromEntries(ids.map((a) => [a, { ok: true }]));
const auto = (text, x = {}, settings = {}, busy = []) =>
  plan({ mode: "自动调度", text, ...x }, settings, online, new Set(busy));

test("Smart dispatch gives each agent only its own work and shared constraints", () => {
  const s = auto(
    "统一用中文：\n1. 修复并发死锁\n2. 优化前端布局\n3. 编写测试用例\n4. 翻译 hello",
    { write: true },
  );
  assert.deepEqual(
    s.map((x) => x.agent),
    ids,
  );
  assert.deepEqual(
    s.map((x) => x.write),
    [true, true, true, false],
  );
  assert.ok(s.every((x) => x.assignment.startsWith("统一用中文：\n")));
  assert.doesNotMatch(s[0].assignment, /布局|翻译/);
  assert.equal(s[3].kind, "text");
  assert.equal(auto("translate hello")[0].agent, "local");
  assert.equal(
    auto("summarize the repository files")[0].agent !== "local",
    true,
  );
});

test("No unintended fan-out on dependencies, code blocks, single dispatch, full access and images", () => {
  for (const text of [
    "先创建模板；然后更新文档",
    "Update a.js; then test it",
    "fix login\n\x60\x60\x60\nadd X\n\x60\x60\x60",
    "开发 API\n不要修改配置",
  ])
    assert.equal(auto(text).length, 1);
  const text = "创建 a.js；创建 b.js";
  for (const options of [
    { parallel: false },
    { full: true, write: true },
    { files: [{ type: "image/png", data: "AA==" }] },
  ])
    assert.equal(auto(text, options).length, 1);
  assert.equal(auto("分析并发死锁").length, 2);
  assert.equal(auto("分析并发死锁", {}, { save: true }).length, 1);
});

test("Named branches, idle slots, overflow grouping, quota and unsupported channels", () => {
  const pinned = auto("@agy 创建 a.js；@codex 创建 b.js", { write: true });
  assert.equal(
    pinned.find((s) => s.agent === "agy").assignment,
    "@agy 创建 a.js",
  );
  assert.equal(pinned.length, 2);
  const s = auto("fix a.js; update b.js; add c.js", { write: true }, {}, [
    "codex",
  ]);
  assert.equal(s.length, 2);
  assert.equal(
    s.some((x) => x.agent === "codex"),
    false,
  );
  assert.equal(
    s
      .map((x) => x.assignment)
      .join("\n")
      .split("\n").length,
    3,
  );
  const quota = plan(
    { mode: "多模型", text: "创建 a.js；创建 b.js", write: true },
    { agentOrder: ["api_1", ...ids] },
    {
      ...online,
      api_1: { ok: true },
      codex: { ok: true, windows: [{ remaining: 0 }] },
    },
  );
  assert.deepEqual(
    quota.map((x) => x.agent),
    ["agy", "deepseek"],
  );
  assert.throws(() =>
    auto("@本地 修改 a.js；@codex 创建 b.js", { write: true }),
  );
});

test("Save mode coalesces light work and fresh near-reserve windows lose priority", () => {
  const text = "翻译 hello；概括一句话";
  const steps = auto(text, {}, { save: true });
  assert.equal(steps.length, 1);
  assert.equal(steps[0].agent, "local");
  assert.equal(steps[0].assignment, text);
  assert.equal(
    plan(
      { mode: "自动调度", text: "修复代码" },
      {},
      {
        ...online,
        codex: { ok: true, quotaAt: Date.now(), windows: [{ remaining: 7 }] },
      },
    )[0].agent,
    "agy",
  );
});
test("Conflicts, aliases and file/directory collisions block the whole proposal", () => {
  const file = { name: "docs/a.txt", before: null, after: "1" };
  assert.deepEqual(collectProposals([[file], [{ ...file }]]), [file]);
  for (const other of [
    { ...file, after: "2" },
    { ...file, name: "DOCS/A.txt" },
    { ...file, name: "docs" },
  ]) {
    assert.throws(() => collectProposals([[file], [other]]), /conflict/i);
    assert.throws(() => collectProposals([[other], [file]]), /conflict/i);
  }
});
