import { spawn } from "node:child_process";
import { conditions, models } from "./conditions.mjs";
import fs from "node:fs";
function run(name, ...args) {
  return new Promise((resolve, reject) => {
    const c = spawn(
      process.execPath,
      ["tests/diagnose/" + name + ".mjs", ...args],
      { stdio: "inherit" },
    );
    c.on("error", reject);
    c.on("close", (code) =>
      code ? reject(Error(name + " exited " + code)) : resolve(),
    );
  });
}
async function controlled(arm, rep) {
  for (const id of Object.keys(conditions)) {
    const file = ".ponder-eval/diagnose/" + id + arm + rep + "/result.json";
    if (!fs.existsSync(file)) await run("run", arm, rep, id);
    if (!fs.existsSync(file)) throw Error("Inspect failed attempt for " + file);
  }
}
const jobs = [];
for (const arm of Object.keys(models))
  for (const rep of ["1", "2"]) {
    jobs.push(controlled(arm, rep), run("natural", arm, rep));
  }
await Promise.all(jobs);
await run("oracle");
await run("audit");
