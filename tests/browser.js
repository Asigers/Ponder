import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.env.TEST_URL || "http://127.0.0.1:4350";
const browser = await chromium.launch(
  existsSync(chromium.executablePath()) ? {} : { channel: "chrome" },
);
const page = await browser.newPage({ viewport: { width: 1366, height: 920 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(8000);
const btn = (name) => page.getByRole("button", { name, exact: true });
try {
  await page.goto(base);
  await page
    .locator(".row")
    .filter({ hasText: "同一组企业" })
    .first()
    .waitFor();
  await page.screenshot({ path: ".playwright-cli/home.png" });
  await page.locator(".row").filter({ hasText: "同一组企业" }).first().click();
  await page.locator("article").waitFor();
  await page
    .locator("article button.cite")
    .filter({ hasText: "S1" })
    .first()
    .click();
  await page.getByText("S1 · 证据原文").waitFor();
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("导出", { exact: true }).click(),
  ]);
  assert.match(dl.suggestedFilename(), /md$/);
  await btn("路径").click();
  await page.locator(".branch").first().click();
  await btn("从此分支继续").click();
  await page.locator(".modal").waitFor();
  await page.locator(".modal header button").click();
  await btn("观点").click();
  await page.locator(".panel .line").first().click();
  await page.getByText("推导依据", { exact: true }).first().waitFor();
  await page.getByText("返回首页").click();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.locator(".question").waitFor();
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.screenshot({ path: ".playwright-cli/mobile.png" });
  if (process.env.RUN_DEADLINE) {
    await page
      .locator(".question")
      .fill("初级岗位人数从100人降为80人，是否下降？");
    await btn("研究要求").click();
    await page.locator("input[type=checkbox]").check();
    await page.getByLabel("研究时长").selectOption("custom");
    await page.locator(".num").fill("0.05");
    await btn("开始研究").click();
    await page
      .getByText("整理中", { exact: true })
      .first()
      .waitFor({ timeout: 12000 });
    console.log("到时收尾", page.url());
  }
  assert.deepEqual(errors, []);
  console.log("浏览器检查通过");
} finally {
  await browser.close();
}
