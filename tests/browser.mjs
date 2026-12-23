import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
page.on("pageerror", (e) => {
  throw e;
});
const base = "http://127.0.0.1:32741";
const state = async () => await (await fetch(base + "/state")).json();
const snap = async (name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: "../" + name + ".png" });
};
try {
  await page.goto(base);
  await page.waitForSelector(".composer");
  const click = async (title) =>
    page
      .locator('[title="' + title + '"]')
      .first()
      .click();
  await click("新建项目");
  const project = "本地推理验收 " + Date.now().toString().slice(-5);
  await page.getByPlaceholder("我的项目").fill(project);
  await page.getByText("创建项目", { exact: true }).click();
  await page.locator(".crumb").filter({ hasText: project }).waitFor();
  const before = await state();
  await page.locator("button.new").click();
  await page.waitForTimeout(550);
  assert.equal((await state()).chats.length, before.chats.length + 1);
  await page
    .locator(".agentPriority button")
    .filter({ hasText: "本地模型" })
    .first()
    .click();
  await page
    .locator(".composer textarea")
    .fill("只回答“本地推理连接成功”，不要补充说明。");
  await page.locator(".composer textarea").press("Enter");
  await page
    .locator(".taskbar")
    .getByText("已完成")
    .waitFor({ timeout: 90000 });
  assert.ok((await state()).chats[0].messages.at(-1).text);
  await snap("Relay-local");
  await click("共享记忆");
  await page
    .locator(".form textarea")
    .first()
    .fill("## 项目目标\n仅验证本地推理");
  await page.getByText("保存项目记忆").click();
  await page.waitForTimeout(350);
  const data = await state();
  assert.ok(data.projects.at(-1).memory.includes("仅验证本地推理"));
  assert.ok(!data.projects[0].memory.includes("仅验证本地推理"));
  await click("设置");
  await page
    .locator(".form .quota")
    .getByText(/官方额度快照/)
    .waitFor();
  await page.locator(".dialog header button").click();
  const real = data.chats.find((c) =>
    c.tasks.some(
      (t) => t.mode === "群聊" && t.state === "已完成" && t.steps.length === 2,
    ),
  );
  if (real && !data.projects.find((p) => p.id === real.pid).archived) {
    await page
      .locator(".row button")
      .filter({ hasText: "协作验收 · 沙盒" })
      .first()
      .click();
    await page
      .locator(".row button")
      .filter({ hasText: real.title })
      .first()
      .click();
    await page.locator(".taskbar select").selectOption("1");
    await page.locator(".scroll").evaluate((el) => {
      el.scrollTop = 0;
    });
    await snap("Relay-handoff");
  }
  console.log(
    "Project, chat, local inference, isolated memory and usage passed",
  );
} finally {
  await browser.close();
}
