import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
const web =
  process.env.PI_WEB ||
  join(homedir(), ".pi/agent/npm/node_modules/pi-web-access/dist/index.js");
// Supply the quality requirements without the worked example or test answers.
const quality = readFileSync("docs/requirements.md", "utf8")
  .split("## 2. ")[1]
  .split("## 3. ")[0];
const rules = quality.replace(/### 2\.4[\s\S]*?(?=### 2\.5)/, "");
const system = readFileSync("server/research.md", "utf8") + "\n" + rules;
const autonomous = readFileSync("server/autonomous.md", "utf8") + "\n" + rules;
export function launch(cwd, offline, receive, close, selection, options = {}) {
  const online = !offline && existsSync(web);
  const provider = selection?.split("/")[0];
  const args = [
    ...(selection
      ? [
          "--provider",
          provider,
          "--model",
          selection.slice(provider.length + 1),
        ]
      : []),
    "--mode",
    "rpc",
    "--offline",
    "--no-approve",
    "-ne",
    "-ns",
    "-nc",
    "-np",
    "--session",
    resolve(cwd, "../pi.jsonl"),
    "-e",
    resolve("server/guard.ts"),
    ...(online ? ["-e", web] : []),
    "--tools",
    "read,write,edit" +
      (options.adaptive ? ",grep" : "") +
      (options.delegate ? ",subagent" : "") +
      (options.compute ? ",compute_bash" : "") +
      (online
        ? ",web_search,fetch_content,get_search_content,source_check"
        : ""),
    "--system-prompt",
    options.system || (options.adaptive ? autonomous : system),
  ];
  const native = options.native;
  if (native)
    args.unshift(fileURLToPath(new URL("./continue.mjs", import.meta.url)));
  const child = spawn(
    native ? process.execPath : process.env.PI_BIN || "pi",
    args,
    {
      cwd,
      stdio: "pipe",
      env: {
        ...process.env,
        PONDER_ADAPTIVE: options.adaptive ? "1" : "0",
        PONDER_DELEGATE: options.delegate ? "1" : "0",
        PONDER_COMPUTE: options.compute ? "1" : "0",
      },
    },
  );
  let ready = !selection;
  const pending = [];
  let err = "";
  child.stderr.on("data", (b) => (err = (err + b).slice(-1600)));
  child.stdin.on("error", () => {});
  createInterface({ input: child.stdout }).on("line", (line) => {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      return;
    }
    if (e.id === "verify-model" && e.type === "response") {
      const m = e.data?.model;
      if (!m || m.provider + "/" + m.id !== selection) {
        close("Pi 未能加载所选模型 " + selection + "，请重新选择");
        return;
      }
      ready = true;
      for (const cmd of pending) child.stdin.write(cmd);
      pending.length = 0;
      return;
    }
    receive(e);
  });
  child.on("error", (e) => (err = e.message));
  child.on("close", (code) => close(err || "Pi 已退出 " + code));
  if (selection)
    child.stdin.write(
      JSON.stringify({ type: "get_state", id: "verify-model" }) + "\n",
    );
  return {
    online,
    answer: (id, value) =>
      child.stdin.write(
        JSON.stringify({
          type: "extension_ui_response",
          id,
          ...(value === undefined
            ? { cancelled: true }
            : { value: JSON.stringify(value) }),
        }) + "\n",
      ),
    send: (type, message, id) => {
      const cmd = JSON.stringify({ type, message, id }) + "\n";
      if (ready) child.stdin.write(cmd);
      else pending.push(cmd);
    },
    kill: () => {
      // Give Pi a chance to dispose its own detached Bash process group.
      if (!child.kill("SIGTERM")) return;
      const force = setTimeout(() => child.kill("SIGKILL"), 2000);
      force.unref();
      child.once("exit", () => clearTimeout(force));
    },
  };
}

// Read only the provider and model IDs. Pi retains all provider credentials.
export async function catalog() {
  const { execFile } = await import("node:child_process");
  const output = await new Promise((resolve, reject) => {
    const proc = execFile(
      process.env.PI_BIN || "pi",
      [
        "--mode",
        "rpc",
        "--offline",
        "--no-session",
        "--no-approve",
        "-ne",
        "-ns",
        "-nc",
        "-np",
      ],
      { timeout: 10000, maxBuffer: 8 * 1024 * 1024 },
      (err, out) =>
        err
          ? reject(Error("无法读取 Pi 模型，请检查 Pi 安装与登录状态"))
          : resolve(out),
    );
    proc.stdin.on("error", () => {});
    proc.stdin.end('{"type":"get_available_models"}\n{"type":"get_state"}\n');
  });
  const data = {};
  for (const line of output.split("\n")) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === "response" && e.success) data[e.command] = e.data;
  }
  const key = (m) => m.provider + "/" + m.id;
  if (!data.get_available_models?.models) throw Error("Pi 未返回模型列表");
  return {
    models: data.get_available_models.models.map(key).sort(),
    defaultModel: data.get_state?.model ? key(data.get_state.model) : "",
  };
}
