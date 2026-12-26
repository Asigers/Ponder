#!/usr/bin/env node
// Native branch transport. Bind Pi's own RPC UI before continuing the tool turn.
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
const sdk = join(
  execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(),
  "@earendil-works/pi-coding-agent/dist",
);
const {
  getAgentDir,
  SessionManager,
  SettingsManager,
  DefaultResourceLoader,
  createAgentSession,
} = await import(sdk + "/index.js");
const { runRpcMode } = await import(sdk + "/modes/rpc/rpc-mode.js");
const args = process.argv.slice(2),
  arg = (k) => args[args.indexOf(k) + 1],
  cwd = process.cwd();
const settingsManager = SettingsManager.create(cwd);
const { applyHttpProxySettings, configureHttpDispatcher } = await import(
  sdk + "/core/http-dispatcher.js"
);
applyHttpProxySettings(settingsManager.getGlobalSettings().httpProxy);
configureHttpDispatcher(settingsManager.getHttpIdleTimeoutMs());
const resourceLoader = new DefaultResourceLoader({
  cwd,
  agentDir: getAgentDir(),
  settingsManager,
  noExtensions: true,
  noContextFiles: true,
  noSkills: true,
  noPromptTemplates: true,
  noThemes: true,
  additionalExtensionPaths: args.filter((_, i) => args[i - 1] === "-e"),
  systemPrompt: arg("--system-prompt"),
});
await resourceLoader.reload();
const tools = arg("--tools").split(",");
const file = arg("--session");
const manager = SessionManager.forkFrom(
  resolve("../prefix.jsonl"),
  cwd,
  resolve(".."),
);
fs.renameSync(manager.getSessionFile(), file);
const { session } = await createAgentSession({
  cwd,
  settingsManager,
  resourceLoader,
  sessionManager: SessionManager.open(arg("--session")),
  tools,
});
if (
  session.model.id !== arg("--model") ||
  session.model.provider !== arg("--provider")
) {
  const model = session.modelRuntime.getPhysicalModel(
    arg("--provider"),
    arg("--model"),
  );
  if (!model) throw Error("分叉模型未加载");
  await session.setModel(model);
}
session.setActiveToolsByName(tools);
assert.equal(session.model.id, arg("--model"));
assert.equal(session.model.provider, arg("--provider"));
assert(
  ["user", "toolResult"].includes(session.agent.state.messages.at(-1).role),
);
const bind = session.bindExtensions.bind(session);
session.bindExtensions = async (opts) => {
  await bind(opts);
  setImmediate(async () => {
    const active = session.getActiveToolNames();
    assert.deepEqual([...active].sort(), [...tools].sort());
    fs.writeFileSync(
      "../native.json",
      JSON.stringify({
        active,
        model: session.model.id,
        leaf: session.sessionManager.getLeafId(),
        thinking: session.thinkingLevel,
      }),
    );
    await session.agent.continue();
    await session._emitAgentSettled();
  });
};
await runRpcMode({
  session,
  setRebindSession() {},
  dispose: async () => session.dispose(),
});
