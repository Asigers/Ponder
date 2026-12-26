import { project, prioritize } from "./projection.js";
import { Type } from "typebox";
import { register, request } from "./bridge.ts";
import { allowed } from "./workspace.js";
import { submit, gaps, status } from "./findings.js";
import { createBashToolDefinition } from "@earendil-works/pi-coding-agent";
import { sandbox } from "./compute.js";
import { relative, resolve } from "node:path";
import fs from "node:fs";
import { feedback, latest, publish } from "./domain.js";
import { record } from "./contract.js";
export default function (pi: any) {
  const adaptive = process.env.PONDER_ADAPTIVE === "1";
  if (process.env.PONDER_DELEGATE === "1") register(pi);
  if (process.env.PONDER_COMPUTE === "1") {
    const bash = createBashToolDefinition(process.cwd(), {
      shellPath: "/bin/bash",
      spawnHook: sandbox,
      exposeSessionEnvironment: false,
    });
    pi.registerTool({
      ...bash,
      parameters: Type.Object({
        command: Type.Optional(Type.String()),
        timeout: Type.Optional(Type.Number()),
        replay: Type.Optional(Type.String()),
        params: Type.Optional(Type.Record(Type.String(), Type.Number())),
        files: Type.Optional(Type.Record(Type.String(), Type.String())),
      }),
      async execute(id: any, a: any, signal: any, update: any, ctx: any) {
        if (!a.replay) {
          if (!a.command) throw Error("缺少命令");
          return bash.execute(id, a, signal, update, ctx);
        }
        const value = await request(
          ctx,
          {
            action: "replay",
            id: a.replay,
            command: a.command,
            params: a.params,
            files: a.files,
          },
          signal,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(value) }],
          details: { id: a.replay },
          isError: !!value.error,
        };
      },
      name: "compute_bash",
      label: "隔离计算",
      promptGuidelines: [],
      promptSnippet: "Run isolated Bash or Python computations",
      description:
        "隔离 Bash。可用 python、numpy、scipy、sympy、pandas、duckdb、matplotlib。使用 python - <<'PY' 换行代码换行 PY。当前目录 calc 可读写，上层工作目录只读，无网络。输出可核查结果到 stdout。replay=计算ID、分支ID:计算ID 或案例目录中的 replay 值 使用隔离快照，可覆盖 command、params、files（datasets/ 相对路径到文本）。",
    });
  }
  const clock = () => JSON.parse(fs.readFileSync("../clock.json", "utf8"));
  pi.on("context", async (e: any, ctx: any) => {
    const { until, closing } = clock();
    const note = closing
      ? "探索已结束，只能依据已有材料交付报告"
      : "当前剩余有效研究秒数 " +
        Math.max(0, Math.floor((until - Date.now()) / 1000)) +
        "。当前时间 " +
        new Date().toISOString();
    const snapshot = adaptive
      ? await request(ctx, {
          action: "observe",
          leaf: ctx.sessionManager
            .getBranch()
            .findLast((entry: any) =>
              ["user", "toolResult"].includes(entry.message?.role),
            )?.id,
          tool: e.messages.at(-1)?.toolName,
        }).catch(() => null)
      : null;
    const messages = project(e.messages, snapshot?.focus);
    // Keep the changing clock at the end so prior turns remain cacheable.
    const i = messages.findLastIndex(
      (m: any) => m.role === "user" || (adaptive && m.role === "toolResult"),
    );
    if (i < 0) return;
    const m = messages[i];
    const content =
      typeof m.content === "string"
        ? [{ type: "text", text: m.content }]
        : m.content;
    messages[i] = {
      ...m,
      content: [
        ...content,
        ...(snapshot?.data
          ? [
              {
                type: "text",
                text: JSON.stringify({
                  工作区观测: snapshot.focus
                    ? prioritize(snapshot.data)
                    : snapshot.data,
                }),
              },
            ]
          : []),
        { type: "text", text: "环境时钟（非干预，不回应） " + note },
      ],
    };
    return { messages };
  });
  pi.on("tool_result", async (e: any, ctx: any) => {
    if (adaptive && e.toolName === "compute_bash" && !e.input.replay) {
      const info = await request(ctx, {
        action: "calculation",
        call: e.toolCallId,
      }).catch(() => null);
      if (info?.id)
        return {
          content: [
            ...e.content,
            {
              type: "text",
              text:
                "计算记录 " +
                info.id +
                "，工作区 calculations/" +
                info.id +
                ".json。read 路径从工作区开始，不加 ../",
            },
          ],
        };
    }
    if (adaptive && e.toolName === "fetch_content") {
      const body = await request(ctx, {
        action: "archive",
        url: e.input.url || e.input.urls?.[0],
      }).catch((err: any) => ({
        note: "存档失败，不能作为原文证据 " + err.message,
      }));
      return { content: [...e.content, { type: "text", text: body.note }] };
    }
    if (
      adaptive &&
      ["write", "edit"].includes(e.toolName) &&
      !e.isError &&
      relative(process.cwd(), resolve(e.input.path)).startsWith("findings/") &&
      e.input.path.endsWith(".json")
    ) {
      const task = JSON.parse(fs.readFileSync("../task.json", "utf8"));
      try {
        submit(task, e.input.path, fs.readFileSync(e.input.path, "utf8"));
        const details = {
          gaps: gaps(task),
          claims: status(task).map((x) => [x.id, x.label]),
        };
        return {
          content: [
            ...e.content,
            { type: "text", text: "成果索引 " + JSON.stringify(details) },
          ],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text",
              text: "文件已保存，成果未登记 " + String(err).slice(0, 1000),
            },
          ],
        };
      }
    }
    if (
      e.toolName !== "write" ||
      e.isError ||
      relative(process.cwd(), resolve(e.input.path)) !== "research.json"
    )
      return;
    const task = JSON.parse(fs.readFileSync("../task.json", "utf8"));
    // Preview validation before Pi sees the result. The parent process owns
    // the durable state and records the tool result exactly once.
    publish(task, e.input.content);
    const missing = latest(task.sources)
      .filter((s) => !s.verified)
      .map((s) => feedback(task, s))
      .filter(Boolean);
    const checks = [];
    if (missing.length)
      checks.push(
        "原文未匹配：" +
          missing.join("、") +
          "。请核对已获取的页面、连续逐字短原文与标点，保留原 ID 修订。",
      );
    if (task.stale.length)
      checks.push(
        "受上游修改影响、需要复核：" +
          task.stale.join("、") +
          "。包括仍然成立的观点，请用原 ID 记录复核结果。",
      );
    if (checks.length)
      return {
        content: [
          ...e.content,
          {
            type: "text",
            text: "已记录。交付核查结果（不是新指令） " + checks.join(" "),
          },
        ],
      };
  });
  pi.on("tool_call", async (e: any, ctx: any) => {
    const deny = (reason: string) => ({ block: true, reason });
    if (adaptive && e.toolName === "grep") {
      const file = e.input.path;
      if (
        !file ||
        !allowed(process.cwd(), file) ||
        !fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()
      )
        return deny(
          "grep 仅限指定一个已存档的文本文件，请使用工作区内相对路径",
        );
      return;
    }
    if (["write", "read", "edit"].includes(e.toolName)) {
      const path = relative(process.cwd(), resolve(e.input.path));
      if (
        !(adaptive && allowed(process.cwd(), path, e.toolName !== "read")) &&
        (!/^[\p{L}\d_ -]+\.(md|json|txt|csv)$/u.test(path) ||
          fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
      )
        return deny(
          adaptive
            ? "read、write、edit 从工作区根目录起算，不能使用 ../。原件请用 sources 下的 .txt，来源和计算记录只读"
            : "只接受工作目录下单个普通文件名",
        );

      if (path === "research.json" && e.toolName !== "read") {
        if (e.toolName !== "write") return deny("请使用 write 提交增量");
        try {
          record.parse(JSON.parse(e.input.content));
        } catch (err) {
          return deny(String(err).slice(0, 1600));
        }
      }
      return;
    }
    const { until, closing } = clock();
    if (closing || Date.now() >= until) return deny("探索结束");
    if (adaptive && e.toolName === "fetch_content") {
      if (
        e.input.mode === "answer" ||
        e.input.auth ||
        e.input.urls?.length > 1 ||
        !/^https?:\/\//i.test(e.input.url || e.input.urls?.[0] || "")
      )
        return deny(
          "请一次使用一个公开 HTTP(S) URL，使用 readable 或 raw 直接读取原文",
        );
      try {
        await request(ctx, {
          action: "check-url",
          url: e.input.url || e.input.urls?.[0],
        });
      } catch (err) {
        return deny(String(err));
      }
    }
    if (e.toolName === "subagent" && process.env.PONDER_DELEGATE === "1")
      return;
    if (
      ![
        "compute_bash",
        "web_search",
        "fetch_content",
        "get_search_content",
        "source_check",
      ].includes(e.toolName)
    )
      return deny("工具未启用");
  });
}
