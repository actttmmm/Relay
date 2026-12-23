// Run with node tests/workspace-ui.mjs. A temporary server and repository, never the live database.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";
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
const { agents } = await import("../adapters.mjs");
for (const a of Object.values(agents)) {
  a.detect = async () => (a.status = { ok: true, models: [] });
  a.details = async () => {};
}
await import("../server.mjs");
let browser;
try {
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
  await git.getByText(/Git clean/).waitFor();
  assert.equal(
    await page.locator("select[data-relay-mode] option").count(),
    5,
  );
  await git.getByText(/测试文件/).click();
  await button("Confirm writeback").click();
  await git.getByText(/1 uncommitted/).waitFor();
  await git.getByText("hello.txt").click();
  await page.locator(".diff").getByText("+hello", { exact: true }).waitFor();
  await page.locator(".dialog header button").click();
  await button("Read-only mode").click();
  await button(/Copy-on-write/).click();
  const input = page.locator(".composer textarea");
  await input.fill("Draft retained on dirty repo");
  await input.press("Enter");
  await page
    .locator(".toast")
    .filter({ hasText: /uncommitted/i })
    .waitFor();
  assert.equal(await input.inputValue(), "Draft retained on dirty repo");
  assert.equal(
    (await (await fetch(base + "/state")).json()).chats[0].tasks.length,
    0,
  );
  await wait(400);
  await page.screenshot({ path: path.join(dir, "workspace-check.png") });
  await button("Review & commit writeback").click();
  await button("Confirm local commit").click();
  await git.getByText(/Git clean/).waitFor();
  assert.equal(projectFiles(root).length, 0);
  assert.equal(
    fs.readFileSync(path.join(root, "hello.txt"), "utf8"),
    "hello\n",
  );
  await page.reload();
  await git.getByText(/Git clean/).waitFor();
  assert.equal(await page.locator(".dialog").count(), 0);
  await page.locator('[title="Settings"]').click();
  const dialog = page.locator(".dialog");
  await dialog.getByText("Workbench Settings").waitFor();
  await dialog.getByRole("button", { name: "简体中文", exact: true }).click();
  await dialog.getByText("工作台设置").waitFor();
  await dialog.locator("header button").click();
  await git.getByText(/Git 干净/).waitFor();
  assert.equal((await (await fetch(base + "/state")).json()).settings.lang, "zh-CN");
  await page.reload();
  await git.getByText(/Git 干净/).waitFor();
  await page.locator('[title="设置"]').click();
  await dialog.getByRole("button", { name: "English", exact: true }).click();
  await dialog.getByText("Workbench Settings").waitFor();
  await dialog.locator("header button").click();
  await git.getByText(/Git clean/).waitFor();
  await page.getByRole("button", { name: /Add \/ Manage/ }).click();
  await dialog.getByText("Manage Agents").waitFor();
  await dialog.getByRole("button", { name: "Account / Local", exact: true }).waitFor();
  await dialog.getByRole("button", { name: "API", exact: true }).waitFor();
  await dialog.getByRole("button", { name: "Web Link", exact: true }).waitFor();
  await dialog.locator("header button").click();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: modes, cross-chat writeback, diff, blocked send, retained draft, scoped commit, reload, bilingual toggle, manage agents",
  );
} finally {
  await browser?.close();
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
}
process.exit(0);
