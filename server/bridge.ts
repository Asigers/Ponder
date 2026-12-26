import { Type } from "typebox";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import { scopes } from "./delegation.js";
export async function request(ctx: any, body: any, signal?: AbortSignal) {
  const value = await ctx.ui.input("ponder:rpc", JSON.stringify(body), {
    signal,
  });
  if (!value) throw Error("工作台连接中断");
  const result = JSON.parse(value);
  if (result.error) throw Error(result.error);
  return result;
}
export function register(pi: any) {
  pi.registerTool({
    name: "subagent",
    executionMode: "parallel",
    label: "独立 Pi 会话",
    description:
      "按需派生独立 Pi 会话，可并行。默认后台执行，立即返回并在完成时通知，可边研究边复核。以 waitFor=返回的会话ID 等待其交付。background=false 可同步等待。共享剩余时间。" +
      JSON.stringify(scopes) +
      "。independent/questions/derive 自动使用原始题目，忽略 task 以防先入为主；derive/source 可用 refs 限定原件，challenge 可指定观点编号。其余需要 task。model=peer 用用户选择的协作模型，main 用当前模型。",
    parameters: Type.Object({
      scope: Type.Optional(
        Type.Union(Object.keys(scopes).map((s) => Type.Literal(s))),
      ),
      leaf: Type.Optional(Type.String()),
      background: Type.Optional(Type.Boolean()),
      waitFor: Type.Optional(Type.String()),
      task: Type.Optional(Type.String()),
      refs: Type.Optional(Type.Array(Type.String())),
      assumptions: Type.Optional(Type.Array(Type.String())),
      datasets: Type.Optional(Type.Array(Type.String())),
      model: Type.Optional(
        Type.Union([Type.Literal("main"), Type.Literal("peer")]),
      ),
    }),
    async execute(_id: any, args: any, signal: any, _update: any, ctx: any) {
      if (args.waitFor) {
        const done = await request(
          ctx,
          { action: "wait", id: args.waitFor },
          signal,
        );
        return {
          content: [{ type: "text", text: done.report }],
          details: { id: done.id },
        };
      }
      const id = randomUUID();
      let snapshot;
      if (args.scope === "inherit") {
        const src = ctx.sessionManager.getSessionFile();
        if (!src) throw Error("会话未保存");
        const fork = SessionManager.forkFrom(
          src,
          resolve("../../" + id + "/work"),
          resolve("../forks"),
        );
        snapshot = basename(fork.getSessionFile()!);
      }
      const result = await request(
        ctx,
        {
          action: "delegate",
          ...args,
          background: args.background ?? true,
          id,
          snapshot,
        },
        signal,
      );
      return {
        content: [{ type: "text", text: result.report }],
        details: { id: result.id, scope: args.scope },
      };
    },
  });
}
