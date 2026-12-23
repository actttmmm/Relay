import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
page.on("pageerror", (e) => {
  throw e;
});
const base = "http://127.0.0.1:32741";
const data = await (await fetch(base + "/state")).json();
const history = data.chats.find(
  (c) =>
    c.tasks[0]?.files.length &&
    !data.projects.find((p) => p.id === c.pid)?.archived,
);
if (history)
  await page.addInitScript((cid) => (localStorage.cid ||= cid), history.id);
await page.goto(base);
await page.waitForSelector(".composer");
const snap = async (name) => {
  await page.waitForTimeout(420);
  await page.screenshot({ path: "../" + name + ".png" });
};
await snap("Relay");
await page.locator("[data-relay-theme]").click();
await page.waitForSelector("[data-theme=dark]");
const handle = page.locator(".handle.left");
let b = await handle.boundingBox();
await page.mouse.move(b.x + 3, 250);
await page.mouse.down();
await page.mouse.move(320, 250, { steps: 8 });
await page.mouse.up();
assert.ok((await handle.boundingBox()).x > 305);
const right = page.locator(".rightHandle");
b = await right.boundingBox();
await page.mouse.move(b.x + 3, 250);
await page.mouse.down();
await page.mouse.move(1020, 250, { steps: 8 });
await page.mouse.up();
assert.ok((await right.boundingBox()).x < 1030);
await page.reload();
await page.waitForSelector(".composer");
assert.ok((await handle.boundingBox()).x > 305);
await snap("Relay-dark");
if (history) {
  await page.locator(".file").first().click({ timeout: 3000 });
  await snap("Relay-diff");
  await page.locator(".dialog header button").click();
}
await page
  .locator(".row button")
  .filter({ hasText: /Default Project|默认项目/ })
  .first()
  .click();
await page.locator("[data-relay-theme]").click();
await snap("Relay-home");
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate(() => localStorage.removeItem("layout"));
await page.reload();
await page.waitForSelector(".composer");
assert.ok(await page.evaluate(() => document.body.scrollWidth <= 390));
await snap("Relay-mobile");
await browser.close();
console.log("UI checks passed");
