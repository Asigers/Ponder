import { chromium } from "playwright";
import { existsSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
const root = mkdtempSync(join(tmpdir(), "ponder-knowledge-"));
cpSync(process.argv[2], root, { recursive: true });
const port = 4486,
  base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["server/main.js"], {
  env: { ...process.env, PORT: port, PONDER_DIR: root },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(server.stdout, "data");
  browser = await chromium.launch(
    existsSync(chromium.executablePath()) ? {} : { channel: "chrome" },
  );
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(base);
  await page.getByRole("button", { name: "研究要求" }).click();
  assert.equal(await page.getByLabel(/允许主会话查阅/).isChecked(), false);
  assert.equal(await page.getByLabel(/参数化实验/).isChecked(), true);
  const [task] = await (await fetch(base + "/api")).json();
  await page.goto(base + "/#" + task.id);
  await page.getByRole("button", { name: "工作区", exact: true }).click();
  await page
    .getByText(/隔离复算 13 次/)
    .first()
    .waitFor();
  await page.locator(".signals summary").first().click();
  await page.getByText("保存已复核案例").click();
  await page.locator(".caseBank select").first().selectOption("0");
  await page.locator('textarea[name="title"]').fill("数值顺序");
  await page.getByText("确认复核并共享").click();
  await page.getByText(/数值顺序 · K1/).click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.getByText("停止后续共享").click();
  await page.getByText("复核案例 · 0").waitFor();
  assert.deepEqual(errors, []);
  console.log("观测、复算、案例审核与撤销、手机布局通过");
} finally {
  await browser?.close();
  server.kill();
  rmSync(root, { recursive: true, force: true });
}
