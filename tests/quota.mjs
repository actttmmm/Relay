import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const base = "http://127.0.0.1:32741";
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(6000);
    await page.goto(base);
    await page.locator('[title="Select Model"]').click();
    const dialog = page.locator(".dialog");
    const quota = dialog.locator(".quota").filter({ hasText: "Antigravity" });
    await quota.waitFor();
    await page.waitForTimeout(300);
    const content = await quota.innerText();
    console.log(width, content);
    const data = await (await fetch(base + "/state")).json();
    if (data.status.agy.quota)
      for (const row of data.status.agy.quota.trim().split("\n")) {
        const pct = row.split("\t")[2];
        if (pct) assert.ok(content.includes(pct));
      }
    assert.ok(
      await dialog
        .locator(".form")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    if (width > 1000) {
      assert.ok(
        await quota.evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <=
            el.parentElement.getBoundingClientRect().bottom,
        ),
      );
      await dialog.screenshot({ path: "../Relay-models.png" });
    }
    await dialog.locator("header button").click();
    if (width < 850) await page.locator('[title="Expand sidebar"]').click();
    await page.locator('[title="Settings"]').click();
    assert.equal(await quota.innerText(), content);
    await dialog.locator("header button").click();
  }
} finally {
  await browser.close();
}
