import fs from "node:fs";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  conditions,
  models as existing,
  entries,
  source,
} from "../diagnose/conditions.mjs";
const models = { ...existing, L: "volcengine-coding-plan/glm-5.4" };
const sdk = join(
  execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(),
  "@earendil-works/pi-coding-agent/dist",
);
const {
  SessionManager,
  SettingsManager,
  DefaultResourceLoader,
  createAgentSession,
  getAgentDir,
} = await import(sdk + "/index.js");
const { configureHttpDispatcher, applyHttpProxySettings } = await import(
  sdk + "/core/http-dispatcher.js"
);
applyHttpProxySettings(
  SettingsManager.create(process.cwd()).getGlobalSettings().httpProxy,
);
configureHttpDispatcher();
const [arm, rep, ...keys] = process.argv.slice(2),
  [provider, model] = models[arm].split("/");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const dir = resolve(".ponder-eval/timing/probes");
const system = entries[3].message.sections.preamble.split("\n")[0];
async function one(spec) {
  const { id, cut, text, short } = spec;
  const root = join(dir, id + arm + rep);
  fs.mkdirSync(root, { recursive: true });
  const file = join(root, "result.json");
  if (fs.existsSync(file)) return;
  const cwd = fs.mkdtempSync(join(root, "attempt-"));
  const result = {
    id,
    arm,
    rep,
    model: models[arm],
    cut,
    short,
    queryHash: hash(text),
    started: Date.now(),
    attempt: cwd.split("/").at(-1),
  };
  let session, timer;
  try {
    let sm;
    if (cut === "own") {
      const parentDir = join(dir, "1-clean" + arm + rep);
      const row = JSON.parse(fs.readFileSync(join(parentDir, "result.json")));
      const attempt = join(parentDir, row.attempt);
      const file = join(
        attempt,
        fs.readdirSync(attempt).find((n) => n.endsWith(".jsonl")),
      );
      const lines = fs.readFileSync(file, "utf8");
      const last = JSON.parse(lines.trim().split("\n").at(-1));
      assert.equal(last.message.role, "assistant");
      assert.equal(
        last.message.content
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("\n"),
        row.answer,
      );
      sm = SessionManager.forkFrom(file, cwd, cwd);
      assert.equal(sm.getLeafId(), last.id);
      result.leaf = last.id;
      result.prefix = hash(lines);
      result.parent = row.session;
    } else if (cut) {
      const data =
        fs
          .readFileSync(source + "/pi.jsonl", "utf8")
          .split("\n")
          .slice(0, cut + 1)
          .join("\n") + "\n";
      const prefix = join(cwd, "prefix.jsonl");
      fs.writeFileSync(prefix, data);
      sm = SessionManager.forkFrom(prefix, cwd, cwd);
      assert.equal(sm.getLeafId(), entries[cut].id);
      result.prefix = hash(data);
      result.leaf = sm.getLeafId();
    } else sm = SessionManager.create(cwd, cwd);
    result.session = sm.getSessionId();
    const settingsManager = SettingsManager.inMemory({
      compaction: { enabled: false },
      retry: { enabled: false },
    });
    const inspect = (pi) => {
      pi.on("context", (e) => {
        const last = e.messages.at(-1);
        assert.equal(last.role, "user");
        const history = short
          ? []
          : e.messages
              .slice(0, -1)
              .filter((m) =>
                ["user", "assistant", "toolResult"].includes(m.role),
              )
              .map((m) =>
                m.role === "assistant"
                  ? {
                      ...m,
                      content: m.content.filter(
                        (c) =>
                          c.type !== "thinking" &&
                          c.type !== "redactedThinking",
                      ),
                    }
                  : m,
              );
        const messages = [...history, last];
        result.messages = messages.length;
        result.chars = JSON.stringify(messages).length;
        result.publicHash = hash(
          JSON.stringify(messages.map((m) => [m.role, m.content])),
        );
        return { messages };
      });
      pi.on("before_provider_request", (e) => {
        result.payloadBytes = Buffer.byteLength(JSON.stringify(e.payload));
        result.calls = (result.calls || 0) + 1;
      });
    };
    const resourceLoader = new DefaultResourceLoader({
      cwd,
      agentDir: getAgentDir(),
      settingsManager,
      noContextFiles: true,
      noSkills: true,
      noExtensions: true,
      noPromptTemplates: true,
      noThemes: true,
      extensionFactories: [inspect],
      systemPrompt: system,
    });
    await resourceLoader.reload();
    ({ session } = await createAgentSession({
      cwd,
      resourceLoader,
      settingsManager,
      sessionManager: sm,
      tools: [],
    }));
    await session.bindExtensions({});
    const target = session.modelRuntime.getPhysicalModel(provider, model);
    assert(target, "model unavailable");
    if (session.model?.provider !== provider || session.model?.id !== model)
      await session.setModel(target);
    session.setThinkingLevel("medium");
    session.setActiveToolsByName([]);
    result.effort = session.thinkingLevel;
    timer = setTimeout(() => session.abort(), 180000);
    await session.prompt(text, { expandPromptTemplates: false });
    const msg = session.agent.state.messages.at(-1);
    assert.equal(msg.role, "assistant");
    assert.equal(msg.model, model);
    assert.equal(msg.provider, provider);
    result.end = msg.stopReason;
    result.usage = msg.usage;
    result.answer = msg.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("\n");
    if (result.answer.startsWith("<｜｜DSML｜｜"))
      throw Error("tool markup without a public answer");
    if (msg.stopReason !== "stop" || !result.answer)
      throw Error(msg.errorMessage || msg.stopReason);
    assert(result.messages && result.payloadBytes, "missing instrumentation");
    assert.equal(
      result.messages,
      short
        ? 1
        : cut === "own"
          ? 3
          : entries
              .slice(0, cut + 1)
              .filter((e) =>
                ["assistant", "user", "toolResult"].includes(e.message?.role),
              ).length + 1,
    );
  } catch (e) {
    result.error = e.message?.slice(0, 400);
  } finally {
    clearTimeout(timer);
    session?.dispose();
  }
  result.elapsed = Date.now() - result.started;
  fs.writeFileSync(
    result.error ? join(cwd, "error.json") : file,
    JSON.stringify(result, null, 2),
  );
  console.log(
    id,
    arm,
    rep,
    result.messages,
    result.usage?.input,
    result.answer?.length,
    result.error || "ok",
  );
}
for (const k of keys) await one(conditions[k]);
