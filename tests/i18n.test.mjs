import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { Readable } from "node:stream";
import { registerHooks } from "node:module";
import {
  getLang,
  setLang,
  normalizeLang,
  defaultMemory,
  isDefaultMemory,
  buildInstructions,
} from "../i18n.mjs";
import { blocked, plan } from "../schedule.mjs";
import { fitPrompt } from "../context.mjs";
import { report } from "../extensions.mjs";
import { monitor } from "../activity.mjs";
import { agents } from "../adapters.mjs";

test("bilingual backend defaults to English and switches cleanly to zh-CN and back", (t) => {
  t.after(() => setLang("en"));
  assert.equal(getLang(), "en");
  assert.equal(normalizeLang("fr"), "en");
  assert.equal(normalizeLang("zh-CN"), "zh-CN");

  const info = {
    ok: true,
    quotaAt: Date.now(),
    quota: "Gemini Models\tFive Hour Limit Remaining\t5%",
  };
  const settings = { models: { agy: "gemini-4-neon-low" }, reserve: { agy: 10 } };

  assert.match(blocked("agy", settings, info), /reserve limit/i);
  setLang("zh-CN");
  assert.match(blocked("agy", settings, info), /保留线/);
  setLang("en");
  assert.match(blocked("agy", settings, info), /reserve limit/i);

  assert.throws(
    () => fitPrompt("read", "x".repeat(3000), [], true),
    /Nothing was truncated or sent/i,
  );
  setLang("zh-CN");
  assert.throws(() => fitPrompt("只读", "测".repeat(3000), [], true), /未发送/);
});

test("English and Chinese @mentions, @all broadcast, and coding keywords dispatch accurately", () => {
  const status = {
    codex: { ok: true },
    agy: { ok: true },
    deepseek: { ok: true },
    local: { ok: true },
  };
  const allEn = plan({ mode: "群聊", text: "@all inspect", target: "codex" }, {}, status);
  assert.equal(allEn.length, 4);

  const localEn = plan(
    { mode: "群聊", text: "@Local Model summarize this", target: "codex" },
    {},
    status,
  );
  assert.deepEqual(
    localEn.map((s) => s.agent),
    ["local"],
  );

  const codeEn = plan(
    { mode: "auto", text: "Please fix and refactor the login handler", target: "agy" },
    { prefer: "agy", save: true },
    status,
  );
  assert.equal(codeEn[0].agent, "codex");
});

test("default memory templates, instructions, timeout errors, and reports localize dynamically", (t) => {
  t.after(() => setLang("en"));
  assert.ok(isDefaultMemory(defaultMemory("en")));
  assert.ok(isDefaultMemory(defaultMemory("zh-CN")));
  assert.ok(!isDefaultMemory("## Project Goal\nBuild Relay"));

  const task = {
    mode: "交叉复核",
    steps: [
      { agent: "codex", title: "制定方案", state: "已完成" },
      { agent: "agy", title: "执行开发", state: "已完成" },
    ],
    files: [{ name: "src/app.tsx", plus: 3, minus: 1 }],
  };
  setLang("en");
  assert.match(report(task), /### Collaboration Report/);
  assert.match(report(task), /Automated tests not yet verified\./);
  assert.match(
    buildInstructions({ agent: "codex", title: "审查修改", write: false }, task, false),
    /PASS/,
  );

  setLang("zh-CN");
  assert.match(report(task), /### 协作报告/);
  assert.match(report(task), /自动化测试尚未验证/);

  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const errs = [];
  const clock = monitor({}, (msg) => errs.push(msg));
  t.mock.timers.tick(120000);
  assert.match(errs[0], /初始化/);
  setLang("en");
  const clock2 = monitor({}, (msg) => errs.push(msg));
  t.mock.timers.tick(120000);
  assert.match(errs[1], /initialization/);
  clock.close();
  clock2.close();
});

test("server lang action persists to settings, lang.txt, and respects settings preservation", async (t) => {
  t.after(() => setLang("en"));
  let handle;
  t.mock.method(http, "createServer", (fn) => {
    handle = fn;
    return { listen() {} };
  });
  t.mock.timers.enable({ apis: ["setInterval"] });
  const root = path.join(process.cwd(), ".data", "tests", crypto.randomUUID());
  const hook = registerHooks({
    load(url, ctx, next) {
      if (url === new URL("../workspace.mjs", import.meta.url).href)
        return {
          format: "module",
          shortCircuit: true,
          source:
            'import fs from "node:fs"; export const data=' +
            JSON.stringify(root) +
            ";" +
            'export const repo=()=>data, prepareSession=(c,dir)=>dir, changes=()=>[], apply=()=>{};' +
            'export const projectFiles=()=>[],projectDiff=()=>"",matchesFiles=()=>true,requireClean=()=>{},canCommit=()=>false,commitWriteback=()=>{},headOf=()=>"fixture";' +
            'export const stageWorkspace=snapshot, snapshotTree=()=>"test-tree"; export function snapshot(_,cwd){fs.mkdirSync(cwd,{recursive:true});return "fixture"}',
        };
      return next(url, ctx);
    },
  });
  t.after(() => {
    hook.deregister();
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {}
  });
  for (const adapter of Object.values(agents)) {
    t.mock.method(adapter, "detect", async () => {});
    adapter.status = { ok: true, models: ["fixture"] };
  }
  await import("../server.mjs");
  const api = async (body) => {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.url = body ? "/action" : "/state";
    req.method = "POST";
    req.headers = {
      host: "127.0.0.1:" + (process.env.RELAY_PORT || 32741),
      "x-relay": "1",
    };
    let result;
    await handle(req, {
      setHeader() {},
      writeHead() {},
      end(raw) {
        result = JSON.parse(raw);
      },
    });
    if (result.error) throw Error(result.error);
    return result;
  };
  assert.equal((await api()).settings.lang, "en");
  assert.equal(fs.readFileSync(path.join(root, "lang.txt"), "utf8"), "en");

  await api({ op: "lang", lang: "zh-CN" });
  assert.equal(getLang(), "zh-CN");
  assert.equal((await api()).settings.lang, "zh-CN");
  assert.equal(fs.readFileSync(path.join(root, "lang.txt"), "utf8"), "zh-CN");

  await assert.rejects(api({ op: "lang", lang: "es" }));

  const current = (await api()).settings;
  delete current.lang;
  await api({ op: "settings", settings: current });
  assert.equal((await api()).settings.lang, "zh-CN");

  await api({ op: "lang", lang: "en" });
  assert.equal(getLang(), "en");
  assert.equal(fs.readFileSync(path.join(root, "lang.txt"), "utf8"), "en");
});
