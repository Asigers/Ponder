import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { existsSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
const root = mkdtempSync(join(tmpdir(), "ponder-lab-"));
cpSync(process.argv[2], root, { recursive: true });
const port = 4481,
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
  page.setDefaultTimeout(10000);
  await page.goto(base);
  const items = await (await fetch(base + "/api")).json();
  const t = items.find((x) => x.id.startsWith("761967d0"));
  await page.goto(base + "/#" + t.id);
  await page.getByRole("button", { name: "报告", exact: true }).click();
  await page.getByRole("button", { name: /查看决策对照/ }).click();
  await page
    .locator(".worlds")
    .getByText(/29.485/)
    .first()
    .waitFor();
  await page
    .getByText(/变量与反转条件/)
    .first()
    .click();
  await page
    .getByText(/固定 .*0.12/)
    .first()
    .waitFor();
  await page
    .getByText(/判断依据 · /)
    .first()
    .waitFor();
  await page.getByText(/K4 · 条件比较/).first().click();
  const select=page.locator(".scenario select").first();
  await select.selectOption("0.12");
  await page.locator(".scenario").getByText("639,247",{exact:true}).first().waitFor();
  await page.locator(".scenario").getByText("1,503,247",{exact:true}).first().waitFor();
  await select.selectOption("0.01");
  await page.getByText(/没有严格反转/).first().waitFor();
  await page.setViewportSize({ width: 390, height: 840 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log("工作区决策分歧、报告跳转与移动布局通过");
} finally {
  await browser?.close();
  server.kill();
  rmSync(root, { recursive: true, force: true });
}
