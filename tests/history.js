import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.env.TEST_URL || "http://127.0.0.1:4350";
const browser = await chromium.launch(
  existsSync(chromium.executablePath()) ? {} : { channel: "chrome" },
);
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(7000);
const btn = (name) => page.getByRole("button", { name, exact: true });
try {
  await page.goto(base + "/#reviews");
  await page.getByText("错误", { exact: false }).first().waitFor();
  assert.ok((await page.locator(".stats").innerText()).includes("0.0%"));
  await btn("再次复核").click();
  await page.locator("[name=verdict]").selectOption("证据不足");
  await page.locator("[name=evidence]").fill("验收资料区间与原预测口径不一致");
  await page.locator("[name=reason]").fill("无法按原标准判定");
  await btn("保存复核").click();
  await page.locator(".modal").waitFor({ state: "hidden" });
  assert.ok(!(await page.locator(".stats").innerText()).includes("%"));
  await page.goto(base + "/#history");
  await page.getByPlaceholder("搜索课题或结论").fill("校招");
  await page.locator(".row").first().click();
  await btn("对比").click();
  await page.getByText("查看原研究 ↗").waitFor();
  await page.locator("a").filter({ hasText: "查看原研究" }).click();
  await btn("路径").click();
  await page.locator(".branch").first().click();
  await btn("从此分支继续").click();
  if (process.env.RUN_BRANCH) {
    await page
      .locator(".modal textarea")
      .fill("只核查这一分支的数字结论并与此前对照，简明交付。");
    await page.locator(".modal .primary").click();
    await page.waitForFunction(
      () => document.querySelector(".badge")?.innerText === "研究中",
    );
    console.log("延续分支", page.url());
  }
  assert.deepEqual(errors, []);
  console.log("预测复核与历史对比检查通过");
} finally {
  await browser.close();
}
