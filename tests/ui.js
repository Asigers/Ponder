// Exercise the browser against disposable copies of real evaluation sessions.
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  existsSync,
  cpSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { once } from "node:events";
const root = process.argv[2];
if (!root)
  throw Error(
    "Pass an evaluation run directory containing cases 1, 4, 4b and 7.",
  );
const work = mkdtempSync(join(tmpdir(), "ponder-ui-"));
const port = process.env.TEST_PORT || "4477";
const env = {
  ...process.env,
  PORT: port,
  PONDER_DIR: work,
  TEST_URL: "http://127.0.0.1:" + port,
};
let server;
try {
  mkdirSync(".playwright-cli", { recursive: true });
  for (const dir of readdirSync(root)) {
    const source = join(root, dir);
    if (!existsSync(join(source, "task.json"))) continue;
    const t = JSON.parse(readFileSync(join(source, "task.json")));
    if (!t.offline || !["已完成", "待补全"].includes(t.state)) continue;
    cpSync(source, join(work, dir), { recursive: true });
  }
  server = spawn(process.execPath, ["server/main.js"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("测试服务器启动失败");
    }),
  ]);
  for (const script of ["browser", "history"]) {
    const child = spawn(process.execPath, ["tests/" + script + ".js"], {
      env,
      stdio: "inherit",
    });
    const [code] = await once(child, "exit");
    if (code) throw Error("浏览器测试失败 " + script);
  }
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  rmSync(work, { force: true, recursive: true });
}
