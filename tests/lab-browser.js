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
  await page.getByRole("button", { name: "研究要求" }).click();
  await page.getByLabel("协作模型", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("研究方式").count(), 0);
  const items = await (await fetch(base + "/api")).json();
  assert.equal(items.filter((x) => x.host).length, 0);
  const t = items.find((x) => x.adaptive && x.children?.length);
  await page.goto(base + "/#" + t.id);
  await page.getByRole("button", { name: "工作区", exact: true }).click();
  await page.locator(".lab a.labblock").first().waitFor();
  await page.locator(".labfile button").first().click();
  await page.locator("dialog pre").waitFor();
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  const detail = await (await fetch(base + "/api/" + t.id)).json();
  if (detail.library?.length) {
    const source = detail.library[0];
    const link = await page
      .getByText("下载原件", { exact: true })
      .first()
      .getAttribute("href");
    const file = await fetch(base + link);
    assert.ok(file.ok);
    assert.equal(
      createHash("sha256")
        .update(Buffer.from(await file.arrayBuffer()))
        .digest("hex"),
      source.hash,
    );
    await page.getByText("阅读全文", { exact: true }).first().click();
    await page.locator("dialog pre").waitFor();
    assert.equal(
      (await page.locator("dialog pre").innerText()).length,
      source.length,
    );
    await page.getByRole("button", { name: "关闭", exact: true }).click();
    console.log("存档原件哈希与全文长度通过");
  }
  const bad = await fetch(
    base + "/api/" + t.id + "/artifact?name=../task.json",
  );
  assert.equal(bad.status, 400);
  if (detail.calculations.length) {
    await page
      .locator(".lab details")
      .filter({
        has: page.getByRole("button", {
          name: "隔离重算",
          exact: true,
          includeHidden: true,
        }),
      })
      .first()
      .locator("summary")
      .first()
      .click();
    await page
      .getByRole("button", { name: "隔离重算", exact: true })
      .first()
      .click();
    await page.getByText("输出一致", { exact: true }).first().waitFor();
  }
  await page.setViewportSize({ width: 390, height: 840 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.locator(".lab a.labblock").first().click();
  await page.getByText("返回主研究", { exact: false }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log("工作区、原始文件、重算和会话跳转通过");
} finally {
  await browser?.close();
  server.kill();
  rmSync(root, { recursive: true, force: true });
}
