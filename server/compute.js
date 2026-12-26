import { existsSync, realpathSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const venv = fileURLToPath(new URL("../.compute", import.meta.url));
export const available =
  process.platform === "darwin" &&
  existsSync("/usr/bin/sandbox-exec") &&
  existsSync(venv + "/bin/python");
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
export function sandbox({ cwd, command }) {
  if (!available) throw Error("隔离计算不可用");
  const work = realpathSync(cwd);
  const dir = resolve(work, "calc");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (realpathSync(dir) !== dir) throw Error("计算目录异常");
  const python = dirname(dirname(realpathSync(venv + "/bin/python")));
  const paths = [
    work,
    venv,
    python,
    "/usr",
    "/System",
    "/bin",
    "/opt/homebrew/Cellar",
    "/opt/homebrew/opt",
    "/private/etc/localtime",
  ];
  const policy = `(version 1)(deny default)
 (allow process-exec process-fork sysctl-read file-read-metadata file-map-executable)
 (allow file-read* (literal "/") (literal "/dev/random") (literal "/dev/urandom") ${paths.map((p) => "(subpath " + JSON.stringify(p) + ")").join(" ")})
 (allow file-read* file-write* (literal "/dev/null") (subpath ${JSON.stringify(dir)}))`;
  return {
    cwd: dir,
    command:
      "exec /usr/bin/sandbox-exec -p " +
      quote(policy) +
      " /bin/bash --noprofile --norc -c " +
      quote(command),
    env: {
      HOME: dir,
      PATH: venv + "/bin:/usr/bin:/bin",
      TMPDIR: dir,
      LANG: "en_US.UTF-8",
      MPLBACKEND: "Agg",
      PYTHONDONTWRITEBYTECODE: "1",
      OPENBLAS_NUM_THREADS: "1",
    },
  };
}
