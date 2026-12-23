// Run with node tests/workspace-ui.mjs. A temporary server and repository, never the live database.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";
import { once } from "node:events";
const dir = path.resolve(".data/tests", crypto.randomUUID());
process.env.RELAY_DATA = dir;
process.env.RELAY_PORT = "32751";
const { repo, git, projectFiles } = await import("../workspace.mjs");
const root = repo();
git(root, "config", "user.name", "Relay Test");
git(root, "config", "user.email", "relay@example.invalid");
const db = new DatabaseSync(path.join(dir, "relay.sqlite"));
const state = {
  projects: [
    {
      id: "repo",
      name: "临时项目 · 界面验证",
      dir: root,
      memory: "",
      summary: "",
    },
  ],
  chats: [
    {
      id: "new",
      pid: "repo",
      title: "新对话",
      messages: [],
      tasks: [],
      sessions: {},
    },
    {
      id: "source",
      pid: "repo",
      title: "测试副本",
      messages: [],
      sessions: {},
      tasks: [
        {
          id: "test",
          state: "等待验收",
          mode: "单模型",
          start: Date.now() - 1000,
          end: Date.now(),
          steps: [],
          title: "测试文件",
          files: [
            {
              name: "hello.txt",
              patch: "+hello",
              before: null,
              after: "hello\n",
              plus: 1,
              minus: 0,
              kind: "新增",
            },
          ],
        },
      ],
    },
  ],
  usage: [],
  settings: { models: {}, compress: 1800, prefer: "agy" },
};
db.exec("CREATE TABLE relay(id INTEGER PRIMARY KEY,body TEXT)");
db.prepare("INSERT INTO relay VALUES(1,?)").run(JSON.stringify(state));
db.close();
const base = "http://127.0.0.1:32751";
const app = spawn(process.execPath, ["server.mjs"], {
  windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await Promise.race([
    once(app.stdout, "data"),
    once(app, "exit").then(() => {
      throw Error("Test server exited");
    }),
  ]);
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (x) => {
    console.error(x.message);
    errors.push(x.message);
  });
  await page.goto(base);
  const git = page.locator(".p1");
  const button = (n) => page.getByRole("button", { name: n }).first();
  await git.getByText(/Git 干净/).waitFor();
  assert.equal(
    await page.locator("select[aria-label='工作模式'] option").count(),
    5,
  );
  await git.getByText(/测试文件/).click();
  await button("确认写回项目").click();
  await git.getByText(/1 项未提交/).waitFor();
  await git.getByText("hello.txt").click();
  await page.locator(".diff").getByText("+hello", { exact: true }).waitFor();
  await page.locator(".dialog header button").click();
  await button("只读模式").click();
  await button(/副本开发/).click();
  const input = page.locator(".composer textarea");
  await input.fill("未提交时保留草稿测试");
  await input.press("Enter");
  await page
    .locator(".toast")
    .filter({ hasText: /未提交/ })
    .waitFor();
  assert.equal(await input.inputValue(), "未提交时保留草稿测试");
  assert.equal(
    (await (await fetch(base + "/state")).json()).chats[0].tasks.length,
    0,
  );
  await wait(400);
  await page.screenshot({ path: "../Relay-workspace-check.png" });
  await button("检查并提交本次写回").click();
  await button("确认本地提交").click();
  await git.getByText(/Git 干净/).waitFor();
  assert.equal(projectFiles(root).length, 0);
  assert.equal(
    fs.readFileSync(path.join(root, "hello.txt"), "utf8"),
    "hello\n",
  );
  await page.reload();
  await git.getByText(/Git 干净/).waitFor();
  assert.equal(await page.locator(".dialog").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: modes, cross-chat writeback, diff, blocked send, retained draft, scoped commit, reload",
  );
} finally {
  await browser?.close();
  if (app.exitCode === null) app.kill();
}
