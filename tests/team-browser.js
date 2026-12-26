import { chromium } from "playwright";
import { existsSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
const root = mkdtempSync(join(tmpdir(), "ponder-team-"));
cpSync(process.argv[2], root, { recursive: true });
const port = 4479,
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
  page.setDefaultTimeout(12000);
  await page.goto(base);
  assert.equal(await page.getByLabel("研究方式").count(), 0);
  await page.getByRole("button", { name: "研究要求" }).click();
  await page.getByLabel("协作模型").waitFor();
  const items = await (await fetch(base + "/api")).json();
  const t = items.find((x) => x.team === "E");
  assert.equal(t.members.length, 4);
  assert.equal(items.filter((x) => x.owner).length, 0);
  await page.goto(base + "/#" + t.id);
  await page.locator(".team").waitFor();
  await page.getByText("并排阅读两份原始报告").click();
  assert.equal(await page.locator(".originals article").count(), 2);
  assert.ok(
    (
      await (await fetch(base + "/api/" + t.id + "/export?full")).text()
    ).includes(t.verification),
  );
  await page.setViewportSize({ width: 390, height: 840 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.locator(".candidates a").nth(2).click();
  await page.getByText("返回联合研究", { exact: false }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log("联合研究浏览器检查通过");
} finally {
  await browser?.close();
  server.kill();
  rmSync(root, { recursive: true, force: true });
}
