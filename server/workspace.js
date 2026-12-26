import fs from "node:fs";
import { join, resolve, relative, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { sandbox } from "./compute.js";
export const folders = [
  "sources",
  "datasets",
  "experiments",
  "calculations",
  "notes",
  "hypotheses",
  "cases",
  "findings",
  "calc",
];
export function init(work) {
  for (const k of folders)
    fs.mkdirSync(join(work, k), { recursive: true, mode: 0o700 });
}
export function allowed(work, name, writing = false) {
  const path = relative(work, resolve(work, name));
  const [dir, file, ...rest] = path.split("/");
  if (
    rest.length ||
    (file &&
      (!folders.includes(dir) ||
        dir === "calc" ||
        (writing && ["sources", "calculations", "cases"].includes(dir))))
  )
    return false;
  if (
    !/^[\p{L}\d_ .-]+\.(md|json|txt|csv|tsv|py|sql|jsonl)$/u.test(file || dir)
  )
    return false;
  if (
    file &&
    fs.lstatSync(join(work, dir), { throwIfNoEntry: false })?.isSymbolicLink()
  )
    return false;
  return !fs
    .lstatSync(join(work, path), { throwIfNoEntry: false })
    ?.isSymbolicLink();
}
export function files(work) {
  const out = [];
  for (const dir of ["", ...folders.filter((x) => x !== "calc")]) {
    const base = join(work, dir);
    if (!fs.existsSync(base) || fs.lstatSync(base).isSymbolicLink()) continue;
    for (const e of fs.readdirSync(base, { withFileTypes: true })) {
      const name = join(dir, e.name);
      if (
        !e.isFile() ||
        (!allowed(work, name) &&
          !/^sources\/[\da-f]+\.(pdf|html|bin)$/.test(name))
      )
        continue;
      const s = fs.statSync(join(work, name));
      out.push({ name, size: s.size, time: s.mtimeMs });
    }
  }
  return out.sort((a, b) => b.time - a.time);
}
export function copyFiles(from, to, dirs) {
  for (const { name } of files(from)) {
    if (name.startsWith("cases/")) continue;
    if (dirs && !dirs.includes(name.split("/")[0])) continue;
    fs.mkdirSync(dirname(join(to, name)), { recursive: true });
    fs.copyFileSync(join(from, name), join(to, name));
  }
}
export function digest(data) {
  return createHash("sha256").update(data).digest("hex");
}
export function snapshot(work, full = false) {
  const dir = join(dirname(work), "inputs");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const names = files(work).map((x) => x.name);
  const calc = join(work, "calc");
  if (fs.existsSync(calc) && !fs.lstatSync(calc).isSymbolicLink())
    for (const x of fs.readdirSync(calc, { withFileTypes: true })) {
      if (x.isFile() && !x.name.startsWith(".")) names.push("calc/" + x.name);
    }
  return names
    .filter(
      (n) =>
        full || (!n.startsWith("calculations/") && !n.startsWith("cases/")),
    )
    .map((name) => {
      const bytes = fs.readFileSync(join(work, name)),
        hash = digest(bytes),
        file = join(dir, hash);
      if (!fs.existsSync(file)) fs.writeFileSync(file, bytes, { mode: 0o600 });
      return { name, hash };
    });
}
export function scores(text) {
  try {
    const data = JSON.parse(text.trim().split("\n").at(-1));
    if (
      !data ||
      Array.isArray(data) ||
      typeof data !== "object" ||
      Object.keys(data).length < 2 ||
      Object.values(data).some((x) => !Number.isFinite(x))
    )
      return;
    return data;
  } catch {
    return;
  }
}
function compare(output, original) {
  const data = scores(output);
  if (!data) return {};
  const ranking = Object.keys(data).sort((a, b) => data[b] - data[a]);
  const groups = [];
  for (const key of ranking) {
    const last = groups.at(-1);
    if (last && data[last[0]] === data[key]) last.push(key);
    else groups.push([key]);
  }
  const before = original && scores(original);
  const comparable =
    before &&
    ranking.length === Object.keys(before).length &&
    ranking.every((k) => Object.hasOwn(before, k));
  const changes = comparable
    ? ranking.map((name) => ({
        name,
        before: before[name],
        after: data[name],
        delta: data[name] - before[name],
      }))
    : undefined;
  return { ranking, groups, changes };
}
export function calculation(
  work,
  t,
  command,
  output,
  error,
  inputs = snapshot(work),
  id = "K" + ((t.calculations?.length || 0) + 1),
) {
  const c = {
    id,
    time: Date.now(),
    command,
    output,
    error: !!error,
    inputs,
    snapshot: true,
    ...(!error && compare(output)),
  };
  (t.calculations ??= []).push(c);
  fs.writeFileSync(
    join(work, "calculations", id + ".json"),
    JSON.stringify(c, null, 2),
  );
  return c;
}
export async function replay(work, t, id, params = {}, options = {}) {
  options.signal?.throwIfAborted();
  const c = t.calculations?.find((x) => x.id === id);
  if (!c || !t.compute) throw Error("没有可重算的实验");
  if (!params || Array.isArray(params) || typeof params !== "object")
    throw Error("参数需为 JSON 对象");
  const tmp = join(dirname(work), "replay-" + randomUUID());
  init(tmp);
  try {
    if (!c.snapshot) copyFiles(work, tmp);
    else
      for (const { name, hash } of c.inputs) {
        const file = join(dirname(work), "inputs", hash);
        if (
          !/^[a-f0-9]{64}$/.test(hash) ||
          relative(tmp, resolve(tmp, name)).startsWith("..") ||
          !fs.existsSync(file) ||
          digest(fs.readFileSync(file)) !== hash
        )
          throw Error("原始输入缺失或已变更");
        fs.copyFileSync(file, join(tmp, name));
      }
    const changed = c.inputs
      .filter(
        (x) =>
          !fs.existsSync(join(work, x.name)) ||
          fs.lstatSync(join(work, x.name)).isSymbolicLink() ||
          digest(fs.readFileSync(join(work, x.name))) !== x.hash,
      )
      .map((x) => x.name);
    const input = join(tmp, "datasets/parameters.json");
    const values = {
      ...(fs.existsSync(input) ? JSON.parse(fs.readFileSync(input)) : {}),
      ...params,
    };
    if (Object.keys(params).length)
      fs.writeFileSync(input, JSON.stringify(values));
    for (const [name, content] of Object.entries(options.files || {})) {
      if (
        !/^datasets\/[\p{L}0-9_. -]+\.(csv|json|txt|tsv|jsonl)$/u.test(name) ||
        typeof content !== "string"
      )
        throw Error("替换数据文件无效");
      fs.writeFileSync(join(tmp, name), content);
    }
    const command = options.command ?? c.command;
    if (typeof command !== "string" || !command.trim())
      throw Error("重算程序无效");
    const x = sandbox({ cwd: tmp, command });
    const result = await new Promise((ok, fail) => {
      const p = spawn("/bin/bash", ["-c", x.command], {
        ...x,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "",
        error = "";
      function stop(msg) {
        error = msg;
        try {
          process.kill(-p.pid, "SIGKILL");
        } catch {}
      }
      const timer = setTimeout(
        () => stop("重算超时"),
        options.timeout ?? 120000,
      );
      const abort = () => stop("复算中断");
      options.signal?.addEventListener("abort", abort, { once: true });
      for (const stream of [p.stdout, p.stderr])
        stream.on("data", (b) => {
          if (output.length < 200000) output += b;
          else stop("输出过长");
        });
      p.on("error", fail);
      p.on("close", (code) => {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abort);
        ok({ output, error: error || (code !== 0 ? "退出码 " + code : "") });
      });
    });
    const run = {
      id,
      time: Date.now(),
      params: values,
      command,
      files: options.files,
      changed,
      ...result,
      ...(!result.error &&
        compare(result.output, c.error ? undefined : c.output)),
      identical: !result.error && result.output.trim() === c.output.trim(),
    };
    if (!options.transient) (t.replays ??= []).push(run);
    return run;
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true });
  }
}
