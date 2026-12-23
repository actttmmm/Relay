import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { catalog, connection, capabilities } from "../catalog.mjs";
import { ChatAPI, ExternalACP, acpFlags } from "../adapters.mjs";
import { fiveHour } from "../src/quota.ts";
import { blocked, plan, extend } from "../schedule.mjs";
import { workspaceAccess } from "../protocol.mjs";

test("五小时摘要排除周额度，额度保护仍检查所有窗口", () => {
  const info = {
    windows: [
      { minutes: 300, remaining: 84 },
      { minutes: 10080, remaining: 0 },
    ],
  };
  assert.equal(fiveHour("codex", info), 84);
  assert.match(blocked("codex", {}, info), /reserve limit/i);
  assert.equal(fiveHour("codex", { windows: info.windows.slice(1) }), null);
  const agy = {
    quota:
      "Claude and GPT models\tFive Hour Limit Remaining\t77%\nGemini Models\tFive Hour Limit Remaining\t15%\nGemini Models\tWeekly Limit Remaining\t2%",
  };
  assert.equal(fiveHour("agy", agy, "claude"), 77);
  assert.equal(fiveHour("agy", agy), 15);
});

test("地址与重复项校验，网页不带执行能力", () => {
  const web = {
    kind: "web",
    name: "助手",
    url: "https://example.invalid/chat",
  };
  for (const url of [
    "javascript:alert(1)",
    "file:///demo",
    "http://example.invalid",
    "https://a:b@example.invalid",
    "https://example.invalid/?key=x",
  ])
    assert.throws(() => connection({ ...web, url }, []));
  assert.equal(connection({ ...web, name: "Gemini" }, []).name, "Gemini");
  const entry = connection(web, []);
  assert.throws(() => connection(web, [entry]));
  assert.equal(capabilities(entry.id).write, false);
  assert.throws(() => connection({ kind: "account", id: "constructor" }, []));
  assert.throws(() => connection({ ...web, name: "Codex" }, []));
});

test("API 仅手动文本调用，不泄露密钥，不跟随重定向，不接受截断", async (t) => {
  const entry = connection(
    {
      kind: "api",
      name: "服务",
      url: "https://example.invalid/v1/",
      model: "test",
    },
    [],
  );
  const a = new ChatAPI(entry);
  assert.equal(a.get_status().ok, false);
  a.configure("fixture");
  assert.doesNotMatch(JSON.stringify(a), /fixture/);
  let finish = "stop";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://example.invalid/v1/chat/completions");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer fixture");
    assert.equal(JSON.parse(options.body).messages[0].content, "test");
    return Response.json({
      choices: [{ message: { content: "reply" }, finish_reason: finish }],
    });
  });
  const send = (extra = {}) =>
    a.send_message({ prompt: "test", ...extra }, {}, () => {});
  assert.equal((await send()).text, "reply");
  await assert.rejects(send({ write: true }));
  finish = "length";
  await assert.rejects(send(), /did not finish/i);
  assert.equal(new ChatAPI(entry).get_status().ok, false);
  const local = connection(
    {
      kind: "api",
      name: "LM Studio",
      model: "demo",
      url: "http://127.0.0.1:1234/v1",
    },
    [],
  );
  assert.equal(new ChatAPI(local).get_status().ok, true);
  const settings = { agentOrder: [entry.id, "cursor", "gemini"] };
  assert.equal(
    plan({ mode: "单模型", target: entry.id }, settings)[0].agent,
    entry.id,
  );
  assert.deepEqual(
    plan({ mode: "群聊", text: "@全部" }, settings).map((s) => s.agent),
    ["cursor", "gemini"],
  );
  assert.equal(plan({ mode: "自动调度" }, settings)[0].agent, "cursor");
  assert.throws(
    () => plan({ mode: "多模型", text: "@Codex" }, settings),
    /not been added/i,
  );
});

test("新增 ACP 参数需帮助确认，提及与交接仅匹配已添加通道", () => {
  assert.deepEqual(acpFlags("gemini", "--experimental-acp"), [
    "--experimental-acp",
  ]);
  assert.throws(() => acpFlags("copilot", "--acp"));
  assert.throws(() => acpFlags("cursor", "--acp"));
  const ids = Object.keys(catalog).filter((k) => catalog[k].args);
  for (const id of ids) {
    const flags = catalog[id].args;
    assert.deepEqual(acpFlags(id, flags.join(" ")), flags);
    const settings = { agentOrder: ids };
    const task = {
      mode: "群聊",
      steps: plan({ mode: "群聊", text: "@" + catalog[id].name }, settings),
    };
    assert.equal(task.steps[0].agent, id);
    extend(task, 0, "HANDOFF codex 检查", ids);
    assert.equal(task.steps.length, 1);
  }
  for (const folder of [".claude", ".cursor", ".opencode", ".copilot"]) {
    assert.equal(
      workspaceAccess(
        { kind: "read", rawInput: { path: folder + "/settings" } },
        process.cwd(),
        false,
      ),
      undefined,
    );
  }
});

test(
  "真实 stdio 模拟 ACP 握手、只读阻止、开发逐项授权",
  { timeout: 10000 },
  async () => {
    for (const id of Object.keys(catalog).filter((k) => catalog[k].args)) {
      const adapter = new ExternalACP(id);
      adapter.exe = process.execPath;
      adapter.args = [
        path.resolve("tests/fixture-acp.mjs"),
        ...catalog[id].args,
      ];
      let asks = 0;
      const send = (write) =>
        adapter.send_message(
          { cwd: process.cwd(), prompt: "fixture", write },
          {
            ask: async () => {
              asks++;
              return true;
            },
          },
          () => {},
        );
      await assert.rejects(send(false), /Permission denied/i);
      assert.equal(asks, 0);
      assert.equal((await send(true)).text, "yes");
      assert.equal(asks, 1);
    }
  },
);
