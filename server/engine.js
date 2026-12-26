import { reportConflicts } from "./decisions.js";
import { updateRevision, viewRevision } from "./revision.js";
import {
  compareWorlds,
  decisionContext,
  worldView,
  format,
  refreshWorlds,
} from "./worlds.js";
import {
  init,
  copyFiles,
  snapshot,
  calculation,
  replay,
  files,
} from "./workspace.js";
import {
  literals,
  recordPoint,
  forkFiles,
  stress,
  environment,
  compareModels,
  modelView,
  difference,
} from "./models.js";
import { cognition, observation } from "./observations.js";
import { probe } from "./probes.js";
import { reviewCase, prepareCases } from "./experience.js";
import { assignment, scopes, worker, prepareChild } from "./delegation.js";
import { submit, gaps, status } from "./findings.js";
import { archive, publicURL } from "./archive.js";
import { arithmetic } from "./arithmetic.js";
import { teams, reviewer, assess, packetPrompt } from "./team.js";
import { available } from "./compute.js";
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  readdirSync,
  existsSync,
  copyFileSync,
  cpSync,
} from "node:fs";
import { join, basename, resolve, relative } from "node:path";
import { randomUUID } from "node:crypto";
import { launch } from "./pi.js";
import {
  canonicalReport,
  feedback,
  requestUrl,
  recheck,
  remaining,
  active,
  issues,
  add,
  latest,
  review,
} from "./domain.js";
const quota = (msg) =>
  /usage.limit|rate.limit|insufficient.quota|quota.exceeded|exceeded.{0,20}quota|too many requests|\b429\b|限额|额度|限流|配额|用量上限/i.test(
    msg || "",
  );
const text = (m) =>
  m?.content
    ?.filter?.((x) => x.type === "text")
    .map((x) => x.text)
    .join("\n") || "";
const minutes = (n) => {
  if (!Number.isFinite(n * 60000) || typeof n !== "number" || n <= 0)
    throw Error("时间须大于零");
  return n * 60000;
};
export function engine(root, notify = () => {}, start = launch) {
  root = resolve(root);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const tasks = new Map(),
    runs = new Map();
  const group = teams(tasks, save, spawn, act);
  const path = (t, name) => join(root, t.id, name);
  function write(t, file, data) {
    const dest = path(t, file);
    writeFileSync(dest + ".tmp", JSON.stringify(data), { mode: 0o600 });
    renameSync(dest + ".tmp", dest);
  }
  const knowledge = (t) =>
    cognition(
      t,
      (t.children || []).map((id) => tasks.get(id)),
    );
  function save(t) {
    t.updated = Date.now();
    tasks.set(t.id, t);
    write(t, "task.json", t);
    notify(t.id);
  }
  function clock(t) {
    write(t, "clock.json", { until: t.started + t.left, closing: t.closing });
  }
  function importOriginals(t, parent) {
    const incoming = [];
    for (const item of t.library || []) {
      if (parent.library.some((x) => x.path === item.path)) continue;
      const source = t.events.find(
        (e) =>
          e.tool === "original" &&
          e.time === item.time &&
          e.originUrl === item.url,
      );
      if (!source) continue;
      try {
        for (const name of [
          item.path,
          item.file,
          item.path.replace(/\.txt$/, ".json"),
        ])
          copyFileSync(path(t, "work/" + name), path(parent, "work/" + name));
        parent.library.push({ ...item, child: t.id });
        parent.events.push({ ...source, child: t.id });
        incoming.push([item.url, item.path]);
      } catch (err) {
        add(parent, "原件导入失败", err.message);
      }
    }
    return incoming;
  }
  const peers = (t) =>
    (t.children || []).map((id) => tasks.get(id)).filter(Boolean);
  async function rerun(t, b, signal) {
    const ids = String(b.id).split(":");
    let source = ids.length === 1 ? t : peers(t).find((c) => c.id === ids[0]);
    let ref = ids.at(-1);
    if (ids[0] === "case") {
      const permitted = t.caseIndex?.find((x) => x.replay === b.id);
      source = permitted && tasks.get(permitted.task);
      const item = source?.cases?.find((x) => x.experiment?.replay === b.id);
      if (!item || !t.useCases || t.host) throw Error("无权复算该案例");
      ref = item.ref;
    }
    const original = source?.calculations.find((c) => c.id === ref);
    if (!original) throw Error("实验不存在");
    const result = await replay(
      path(source, "work"),
      source,
      original.id,
      b.params,
      { command: b.command, files: b.files, signal, transient: true },
    );
    result.id = b.id;
    signal?.throwIfAborted();
    if (!result.error) result.diff = difference(original.output, result.output);
    (t.replays ??= []).push(result);
    add(t, "重算 " + b.id, result.output, { error: !!result.error });
    save(t);
    return result;
  }
  function parallel(t) {
    const id = randomUUID();
    const child = spawn(
      {
        ...assignment(t, { scope: "independent" }),
        question: t.question,
        context: [t.context, ...t.inputs.map((i) => i.detail)]
          .filter(Boolean)
          .join("\n"),
      },
      {
        host: t.id,
        adaptive: true,
        scope: "independent",
        role: "独立探索",
        compute: t.compute,
        parallelPeer: true,
      },
      true,
      id,
    );
    child.left = remaining(t);
    for (const file of t.datasetNames || []) {
      if (/^datasets\/[\p{L}0-9_. -]+\.(json|csv|tsv)$/u.test(file))
        copyFileSync(path(t, "work/" + file), path(child, "work/" + file));
    }
    t.children.push(id);
    add(t, "独立探索", child.selection || "Pi", { child: id });
    save(t);
    run(child, "start");
  }
  function stop(t, state, detail) {
    const handle = runs.get(t.id);
    runs.delete(t.id);
    handle?.controller?.abort();
    handle?.pi?.kill();
    for (const id of t.children || []) {
      const child = tasks.get(id);
      if (child && active(child)) {
        const ended = state === "收尾交接" || state.startsWith("已");
        stop(
          child,
          ended ? "已停止" : "暂停",
          ended ? "主会话已结束探索" : "主会话停止，冻结子会话",
        );
        if (ended) {
          const n = t.nodes.findLast((x) => x.child === id);
          if (n)
            t.nodes.push({
              ...n,
              state: "已放弃",
              result: "到收尾时未完成",
              version: n.version + 1,
              time: Date.now(),
            });
          importOriginals(child, t);
        }
      }
    }
    t.left = remaining(t);
    t.started = null;
    t.state = state;
    t.operation = "";
    t.preview = "";
    add(t, state, detail);
    save(t);
    if (t.host) {
      const parent = tasks.get(t.host),
        live = runs.get(t.host);
      if (!live) return;
      if (t.parallelPeer) {
        importOriginals(t, parent);
        add(parent, "独立探索 · " + state, t.report || t.error || detail, {
          child: t.id,
        });
        if (t.report)
          writeFileSync(path(parent, "work/notes/" + t.id + ".md"), t.report);
        save(parent);
        return;
      }
      if (state === "故障") {
        parent.error = t.role + " · " + (t.error || detail);
        parent.quota = t.quota;
        stop(parent, "故障", parent.error);
        return;
      }
      if (t.requestId) {
        const n = parent.nodes.findLast((x) => x.child === t.id);
        if (n)
          parent.nodes.push({
            ...n,
            state: "已完成",
            result: t.report,
            time: Date.now(),
            version: n.version + 1,
          });
        const incoming = importOriginals(t, parent);
        const summary =
          t.role +
          " · " +
          state +
          "\n" +
          t.report +
          (incoming.length
            ? "\n原件已导入，可独立核对 " + JSON.stringify(incoming)
            : "");
        writeFileSync(path(parent, "work/notes/" + t.id + ".md"), summary);
        add(parent, "独立会话返回", summary, { child: t.id });
        save(parent);
        if (live.waiting) {
          if (!parent.children.some((id) => active(tasks.get(id)))) {
            parent.left = remaining(parent);
            parent.started = null;
            run(parent, "resume");
          }
        } else if (t.background) {
          const pending = live.waiters.get(t.id) || [];
          if (pending.length)
            for (const req of pending)
              live.pi.answer(req, { id: t.id, report: summary });
          else
            live.pi.send(
              "steer",
              "独立会话结果（不属于用户干预，作为待核材料） " +
                t.id +
                "\n" +
                summary,
            );
          live.waiters.delete(t.id);
        } else live.pi.answer(t.requestId, { id: t.id, report: summary });
      }
    }
  }
  const legacy = [];
  for (const id of readdirSync(root)) {
    const file = join(root, id, "task.json");
    if (!existsSync(file)) continue;
    const t = JSON.parse(readFileSync(file));
    tasks.set(id, t);
    if (t.team) continue;
    recheck(t);
    if (["待补全", "已完成"].includes(t.state)) {
      t.report = canonicalReport(t, t.report);
      t.issues = validate(t);
      if (t.state === "待补全" && t.reports.at(-1)?.stopReason !== "stop")
        t.issues.push("Pi 未正常交付");
      if (t.issues.length) {
        if (t.state === "待补全") legacy.push(t);
        t.state = "已结束（有缺口）";
      } else if (
        t.state === "待补全" &&
        t.reports.at(-1)?.stopReason === "stop"
      ) {
        t.state = "已完成";
        add(t, "交付复核", "重新解析引用后通过结构检查");
        save(t);
      }
    }
    if (active(t) || t.state === "收尾交接") {
      t.left = remaining(t, t.updated);
      t.started = null;
      stop(t, "故障", "服务中断，保留到最近检查点，请恢复研究");
    }
  }
  // Recover a member saved just before its group index was flushed.
  for (const t of tasks.values()) {
    const g = tasks.get(t.owner);
    if (g?.team && !g.ids.includes(t.id)) {
      g.ids.push(t.id);
      save(g);
    }
  }
  // Only migrate unfinished joint sessions. Never restart historical reports.
  for (const t of legacy) {
    const g = tasks.get(t.owner);
    if (
      g?.team &&
      !g.done &&
      !g.halted &&
      g.state === "研究中" &&
      !t.closing &&
      remaining(t) > 0 &&
      g.ids.every((id) =>
        ["已完成", "已结束（有缺口）", "研究中"].includes(tasks.get(id)?.state),
      )
    ) {
      t.repair = t.issues.join("；");
      t.repairCount = t.issues.length;
      add(t, "自动纠错", t.repair);
      run(t, "repair");
    } else save(t);
  }
  function validate(t) {
    if (t.role === "盲审") return assess(t);
    t.calculationErrors = arithmetic(t.report);
    const problems = t.adaptive ? (t.host ? [] : gaps(t)) : issues(t);
    if (t.adaptive && !t.report.trim()) problems.push("缺少交付正文");
    if (t.adaptive && !t.host) {
      problems.push(...reportConflicts(t));
      for (const m of t.report.matchAll(/\]\(#([\w-]+)\)/g))
        if (
          ![
            ...t.sources,
            ...t.claims,
            ...t.predictions,
            ...(t.calculations || []).filter((x) => !x.error),
          ].some((x) => x.id === m[1])
        )
          problems.push("无效引用 " + m[1]);
      for (const s of latest(t.sources))
        if (!s.verified && t.report.includes("](#" + s.id + ")"))
          problems.push(s.id + " 未匹配到原文");
    }
    // An inconsistent draft is still useful to the blind reviewer.
    if (!t.owner || t.role === "复核与综合") {
      for (const e of t.calculationErrors)
        problems.push(
          "算式不一致 " + e.expression + "，左侧复算为 " + e.computed,
        );
    }
    return [...new Set(problems)];
  }
  function repairMessage(t) {
    return (
      "交付检查发现：" +
      t.repair +
      "。" +
      (t.adaptive
        ? "请核对具体缺口，更正后直接交付完整结果。证据不足可明确说明并结束。"
        : t.role === "盲审"
          ? "核对匿名候选的观点编号，按原格式交付完整 JSON。"
          : "请在原会话修正这些具体问题，沿用原编号，必要时更新 research.json 并重新交付完整报告。证据不足时明确指出缺口，可撤回缺乏支持的判断并结束，不得编造依据。")
    );
  }
  function run(t, mode) {
    const closing = mode === "finish";
    t.state = closing ? "整理中" : "研究中";
    t.started = closing ? null : Date.now();
    t.closing = closing;
    t.calculationErrors = [];
    t.issues = [];
    t.error = "";
    t.quota = false;
    clock(t);
    if (t.adaptive && !t.originLeaf) prepareCases(path(t, "work"), t, tasks);
    const token = {
      controller: new AbortController(),
      waiters: new Map(),
      pending: new Set(),
    };
    runs.set(t.id, token);
    const live = () => runs.get(t.id) === token;
    const tools = new Map(),
      snapshots = new Map();
    let serial = Math.max(
      0,
      ...(t.calculations || []).map((x) => Number(x.id.slice(1)) || 0),
    );
    function fail(msg) {
      if (live()) {
        t.error = String(msg || "Pi 服务异常");
        t.quota = quota(t.error);
        stop(t, "故障", t.error);
      }
    }
    async function bridge(e) {
      const reply = (value) => {
        if (live()) token.pi.answer(e.id, value);
      };
      try {
        const b = JSON.parse(e.placeholder);
        if (t.adaptive && b.action === "observe") {
          const work = path(t, "work");
          const enabled = !closing && t.diagnostics !== false;
          if (enabled && refreshWorlds(work, t)) save(t);
          if (
            !t.host &&
            !closing &&
            b.leaf &&
            recordPoint(work, t, b.leaf, b.tool || "question")
          )
            save(t);
          if (!closing && t.diagnostics !== false && t.compute && !t.host) {
            for (const c of t.calculations.slice(-4)) {
              if (
                (t.stress || []).some(
                  (s) =>
                    s.id === c.id &&
                    (s.splits ||
                      s.splitError ||
                      s.note ||
                      !literals(c.command).some((v) =>
                        /(^|_)(avg|average|mean)(_|$)/i.test(v.name),
                      )),
                ) ||
                token.checked?.has(c.id)
              )
                continue;
              (token.checked ??= new Set()).add(c.id);
              const job = stress(work, t, c, token.controller.signal)
                .then((x) => {
                  if (x && live()) {
                    const prior = t.stress?.find((s) => s.id === c.id);
                    if (prior) {
                      prior.splits = x.splits || [];
                      prior.splitError = x.splitError || x.note;
                    } else (t.stress ??= []).push(x);
                    save(t);
                  }
                })
                .finally(() => token.pending.delete(job));
              token.pending.add(job);
            }
          }
          await Promise.allSettled([...token.pending]);
          if (!live()) return;
          if (enabled) {
            const changed = await updateRevision(work, t, peers(t));
            if (!live()) return;
            if (changed) save(t);
          }
          const revision = enabled ? viewRevision(t) : {};
          const state = knowledge(t);
          const o = observation(t, state);
          const env = environment(t, peers(t));
          if (enabled) {
            const sameEvidence = compareWorlds(t);
            if (sameEvidence.length)
              env.相同约束与选项名下的模型差异 = sameEvidence.slice(0, 3);
            const alternatives = decisionContext(t, peers(t));
            if (alternatives.length) env.决策对照 = alternatives;
            env.有限域计算接口 = format;
          }
          if (!o && !Object.keys(env).length) return reply({});
          if (o && t.observations?.at(-1)?.hash !== o.hash) {
            (t.observations ??= []).push(o);
            save(t);
          }
          if (env.决策对照 || env.分支观测 || env.隔离复算) {
            const log = (t.modelObservations ??= []);
            const data = JSON.stringify([
              env.分支观测,
              env.隔离复算,
              env.决策对照,
            ]);
            if (log.at(-1)?.data !== data) {
              log.push({ time: Date.now(), data });
              save(t);
            }
          }
          return reply({
            focus: revision.focus,
            data: {
              ...revision.data,
              决策对照: env.决策对照,
              ...o?.data,
              变化: o?.delta,
              ...env,
            },
          });
        }
        if (!t.adaptive || closing) throw Error("会话已关闭");
        if (b.action === "replay")
          return reply(await rerun(t, b, token.controller.signal));
        if (b.action === "wait") {
          const child = tasks.get(b.id);
          if (!child?.background || child.host !== t.id)
            throw Error("未找到本研究的后台会话");
          if (!active(child))
            return reply({ id: child.id, report: child.report || child.state });
          const pending = token.waiters.get(child.id) || [];
          token.waiters.set(child.id, [...pending, e.id]);
          return;
        }
        if (b.action === "calculation")
          return reply({ id: snapshots.get(b.call)?.id });
        if (b.action === "check-url" && !t.offline) {
          await publicURL(b.url);
          return reply({ ok: true });
        }
        if (b.action === "archive" && !t.offline) {
          const cached = t.library.findLast(
            (x) => x.url === b.url && (x.checked ?? x.time) >= t.created,
          );
          const item =
            cached ||
            (await archive(
              path(t, "work"),
              b.url,
              AbortSignal.any([
                token.controller.signal,
                AbortSignal.timeout(60000),
              ]),
            ));
          if (!live()) return;
          const duplicate = t.library.find((x) => x.path === item.path);
          if (!cached && duplicate) {
            duplicate.checked = item.time;
            save(t);
          }
          if (!cached && !duplicate) {
            const { text, ...meta } = item;
            t.library.push(meta);
            add(t, "原文存档", text, {
              originUrl: b.url,
              hash: item.hash,
              tool: "original",
              web: true,
              request: b.url,
              time: item.time,
            });
            save(t);
          }
          return reply({
            note:
              "完整原文已存档 " +
              item.path +
              "（" +
              item.length +
              " 字符），可用 read 或隔离计算读全文、定位前后文，引用使用 " +
              item.url,
          });
        }
        if (
          b.action !== "delegate" ||
          t.host ||
          !/^([a-f0-9]{8}-[a-f0-9-]{27})$/.test(b.id) ||
          tasks.has(b.id) ||
          existsSync(join(root, b.id))
        )
          throw Error("委派请求无效");
        const opts = assignment(t, b);
        const child = spawn(
          opts,
          {
            host: t.id,
            requestId: e.id,
            background: b.background === true,
            adaptive: true,
            scope: b.scope,
            assumptions: b.assumptions,
            role: scopes[b.scope],
            compute: t.compute,
          },
          true,
          b.id,
        );
        if (b.scope === "history") forkFiles(root, t, child, b.leaf);
        else prepareChild(root, t, child, b);
        t.children.push(child.id);
        t.nodes.push({
          id: "Q" + t.children.length,
          title: child.question,
          state: "进行中",
          why: child.role,
          result: "",
          from: [],
          time: Date.now(),
          version: 1,
          child: child.id,
        });
        add(t, "发起" + child.role, child.question, { child: child.id });
        save(t);
        run(child, child.originLeaf ? "native" : "start");
        if (child.background)
          reply({
            id: child.id,
            report:
              "后台会话已启动 " +
              child.id +
              "。继续自主研究，结果自动送回。需要等待可传 waitFor。主会话结束将停止尚未交付的会话。",
          });
      } catch (err) {
        if (live() && err.message === "访问验证页，未取得原文") {
          const { url } = JSON.parse(e.placeholder);
          add(t, "访问验证页", url, {
            tool: "access-wall",
            request: url,
            originUrl: url,
            error: true,
          });
          save(t);
        }
        reply({ error: err.message });
      }
    }
    function receive(e) {
      if (!live()) return;
      const reason = e.errorMessage || e.error || e.message?.errorMessage;
      if (
        (e.type === "auto_retry_start" ||
          (e.type === "message_end" && e.message?.stopReason === "error") ||
          (e.type === "response" && !e.success)) &&
        quota(reason)
      )
        return fail(reason);
      if (!closing && remaining(t) <= 0) {
        finish(t.host ? tasks.get(t.host) : t, "时间已到");
        return;
      }
      if (e.type === "response" && !e.success) {
        if (e.command === "steer") {
          add(t, "干预发送失败", e.error);
          save(t);
          return;
        }
        return fail(e.error);
      }
      if (e.type === "extension_ui_request") {
        if (e.method === "input" && e.title === "ponder:rpc")
          return void bridge(e);
        token.pi.answer(e.id);
        return;
      }
      if (e.type === "extension_error") return fail(e.error || "扩展错误");
      if (
        e.type === "message_update" &&
        e.assistantMessageEvent?.type === "text_delta"
      ) {
        t.preview = (t.preview || "") + e.assistantMessageEvent.delta;
        if (Date.now() - (token.previewTime || 0) > 750) {
          token.previewTime = Date.now();
          notify(t.id);
        }
      }
      if (e.type === "message_start" && e.message.role === "assistant") {
        t.preview = "";
        t.model = e.message.model;
        if (!t.selection && e.message.provider && t.model)
          t.selection = e.message.provider + "/" + t.model;
        t.operation = closing ? "正在整理报告" : "Pi 正在研究";
        save(t);
      }
      if (e.type === "message_end") {
        const m = e.message;
        if (m.role === "user") {
          for (const i of t.inputs)
            if (text(m).includes("[" + i.id + "]")) i.received = Date.now();
          save(t);
        }
        if (m.role === "assistant") {
          token.last = m;
          t.tokens = (t.tokens || 0) + (m.usage?.totalTokens || 0);
          t.preview = "";
          if (m.stopReason === "toolUse" && text(m)) {
            add(t, "行动说明", text(m));
            save(t);
          }
        }
      }
      if (e.type === "auto_retry_start") {
        add(t, "服务重试", e.errorMessage || "Pi 正在重试");
        save(t);
      }
      if (e.type === "tool_execution_start") {
        const a = e.args || {};
        tools.set(e.toolCallId, a);
        if (t.adaptive && e.toolName === "compute_bash" && !a.replay) {
          try {
            snapshots.set(e.toolCallId, {
              inputs: snapshot(path(t, "work")),
              id: "K" + ++serial,
            });
          } catch (err) {
            return fail("计算输入存档失败 " + err.message);
          }
        }
        const labels = {
          subagent: "独立会话",
          compute_bash: "隔离计算",
          write: "写入",
          edit: "修订",
          grep: "查找原文",
          read: "读取",
          web_search: "检索",
          fetch_content: "查阅",
          get_search_content: "核对",
          source_check: "检查来源",
        };
        const target = a.path
          ? basename(a.path)
          : (e.toolName === "subagent" && scopes[a.scope]) ||
            a.query ||
            a.queries?.join(" / ") ||
            a.url ||
            a.urls?.join(" / ") ||
            JSON.stringify(a);
        t.operation =
          (labels[e.toolName] || e.toolName) +
          " · " +
          String(target).slice(0, 90);
        add(t, t.operation, "开始执行");
        save(t);
      }
      if (e.type === "tool_execution_end") {
        const a = tools.get(e.toolCallId) || {},
          result =
            e.toolName === "compute_bash"
              ? text(e.result).replace(
                  /\n计算记录 K\d+，工作区 calculations\/K\d+\.json。read 路径从工作区开始，不加 \.\.\/$/,
                  "",
                )
              : text(e.result);
        tools.delete(e.toolCallId);
        const web = ![
          "subagent",
          "compute_bash",
          "write",
          "read",
          "grep",
          "edit",
        ].includes(e.toolName);
        add(t, e.toolName + (e.isError ? " 失败" : " 完成"), result, {
          web,
          tool: e.toolName,
          error: e.isError,
          request:
            e.toolName === "compute_bash"
              ? a.command
              : web
                ? JSON.stringify(a)
                : a.path,
        });
        if (
          t.adaptive &&
          e.toolName === "compute_bash" &&
          a.command &&
          !a.replay
        ) {
          try {
            const experiment = calculation(
              path(t, "work"),
              t,
              a.command,
              result,
              e.isError,
              snapshots.get(e.toolCallId)?.inputs,
              snapshots.get(e.toolCallId)?.id,
            );
            snapshots.delete(e.toolCallId);
            if (t.diagnostics !== false && !closing && experiment.ranking) {
              const job = probe(
                path(t, "work"),
                t,
                experiment,
                token.controller.signal,
              )
                .then((p) => {
                  if (!p || !live()) return;
                  (t.probes ??= []).push(p);
                  add(
                    t,
                    "实验观测 " + p.id,
                    JSON.stringify({
                      范围: p.domain,
                      复算次数: p.runs.length,
                      数值次序变化: p.crossings,
                      异常: p.note,
                    }),
                  );
                  save(t);
                })
                .catch((err) => {
                  if (live()) {
                    add(t, "实验观测异常", err.message);
                    save(t);
                  }
                })
                .finally(() => token.pending.delete(job));
              token.pending.add(job);
            }
          } catch (err) {
            return fail("计算存档失败 " + err.message);
          }
        }
        const name = a.path
          ? relative(path(t, "work"), resolve(path(t, "work"), a.path))
          : "";
        if (
          !e.isError &&
          ((e.toolName === "write" && name === "research.json") ||
            (t.adaptive &&
              ["write", "edit"].includes(e.toolName) &&
              /^findings\/[^/]+\.json$/.test(name)))
        ) {
          try {
            submit(
              t,
              name,
              e.toolName === "edit"
                ? readFileSync(path(t, "work/" + name), "utf8")
                : a.content,
            );
          } catch (err) {
            add(t, "成果格式错误", err.message);
          }
        }
        t.operation = "";
        save(t);
      }
      if (e.type === "agent_settled") {
        const m = token.last;
        if (!m || m.stopReason === "error" || m.stopReason === "aborted")
          return fail(m?.errorMessage || "未取得有效模型响应");
        t.report = canonicalReport(t, text(m));
        if (t.adaptive) {
          writeFileSync(path(t, "work/report.md"), t.report);
          if (!t.nodes.length)
            t.nodes.push({
              id: "N1",
              title: t.question,
              state: "已完成",
              why: "研究原问题",
              result: t.report,
              from: [],
              time: Date.now(),
              version: 1,
            });
          t.answer ||=
            t.report
              .split("\n")
              .find((x) => x.trim() && !x.startsWith("#"))
              ?.slice(0, 400) || t.report.slice(0, 400);
          if (!t.stop) t.stop = t.closing ? t.endReason : "Pi 自主结束";
          for (const n of latest(t.nodes))
            if (n.title === t.question && n.state === "进行中")
              n.state = "已完成";
        }
        t.reports.push({
          time: Date.now(),
          text: t.report,
          original: text(m),
          stopReason: m.stopReason,
        });
        recheck(t);
        t.issues = validate(t);
        if (m.stopReason !== "stop") t.issues.push("Pi 未正常交付");
        t.reports.at(-1).issues = [...t.issues];
        // Keep Pi in the same session. Continue only while the defect count falls.
        if (
          t.issues.length &&
          !t.issues.some((x) => x.startsWith("失效依据 ")) &&
          !t.parallelPeer &&
          !t.originLeaf &&
          !closing &&
          remaining(t) > 0 &&
          (!t.repairCount || t.issues.length < t.repairCount)
        ) {
          t.repairCount = t.issues.length;
          t.repair = t.issues.join("；");
          t.operation = "Pi 正在修正交付问题";
          add(t, "自动纠错", t.repair);
          token.last = undefined;
          save(t);
          pi.send("prompt", repairMessage(t));
          return;
        }
        delete t.repairCount;
        delete t.repair;
        stop(
          t,
          t.issues.length ? "已结束（有缺口）" : "已完成",
          t.issues.join("；") || t.stop,
        );
      }
    }
    const pi = (token.pi = start(
      path(t, "work"),
      t.offline || closing,
      receive,
      fail,
      t.selection,
      {
        native: mode === "native",
        compute: t.compute && !closing,
        adaptive: t.adaptive,
        delegate: t.adaptive && !t.host && !closing,
        system:
          t.host && !t.parallelPeer && !t.originLeaf
            ? worker
            : t.role === "盲审"
              ? reviewer
              : undefined,
      },
    ));
    if (
      !t.host &&
      t.adaptive &&
      !closing &&
      t.parallel &&
      remaining(t) > 0 &&
      !peers(t).some((c) => c.parallelPeer && c.state !== "暂停")
    )
      parallel(t);
    if (mode === "native") {
      add(t, "历史分叉", t.originLeaf);
      save(t);
      return;
    }
    let msg =
      "研究任务：" +
      t.question +
      "\n目标、限制及资料：" +
      t.context +
      packetPrompt(t);
    if (t.adaptive && mode !== "start" && t.children?.length)
      msg +=
        "\n独立会话已有发现：" +
        JSON.stringify(
          t.children.map((id) => {
            const c = tasks.get(id);
            return {
              role: c.role,
              state: c.state,
              report: c.report,
              partial: c.report ? undefined : c.answer,
              materials: c.library.map((x) => [x.url, x.path]),
            };
          }),
        );
    if (t.parent || mode !== "start")
      msg +=
        "\n已有成果（沿用 ID，复核变化，保留有效观点）：" +
        JSON.stringify({
          nodes: latest(t.nodes),
          sources: latest(t.sources),
          claims: latest(t.claims),
          predictions: latest(t.predictions),
          answer: t.answer,
          open: t.open,
          branch: t.branch,
          priorReport: t.report || t.baseline?.report,
          sourceChecks: latest(t.sources)
            .filter((x) => !x.verified)
            .map((x) => feedback(t, x)),
          retrieved: [
            ...new Set(
              t.events
                .filter((e) => e.web && !e.error)
                .map((e) => requestUrl(t.events, e))
                .filter(Boolean),
            ),
          ],
          inputs: t.inputs.map((x) => "[" + x.id + "] " + x.detail),
        });
    if (t.parent)
      msg += "\n继续研究" + (t.branch || "整个课题") + "，解释与原结论的差异。";
    if (!pi.online && !t.offline && !closing) {
      fail(
        "未检测到 pi-web-access，无法检索外部证据。请安装扩展后恢复，或新建仅使用给定资料的研究。",
      );
      return;
    }
    if (!pi.online) msg += "\n只依据已有或用户提供资料，禁止联网。";
    if (t.repair) msg += "\n" + repairMessage(t);
    if (mode === "resume") msg += "\n用户要求恢复研究。请检查未完成事项。";
    if (closing)
      msg +=
        "\n" +
        t.endReason +
        "。停止新探索，仅用已有材料整理并交付。说明哪些未完成，不编造。";
    add(
      t,
      t.state,
      closing
        ? t.endReason
        : mode === "resume"
          ? "从会话恢复"
          : "已提交给 Pi" + (pi.online ? " · 启用网络资料" : " · 仅已有资料"),
    );
    save(t);
    pi.send("prompt", msg);
  }
  function finish(t, reason) {
    stop(t, "收尾交接", reason);
    t.endReason = reason;
    run(t, "finish");
  }
  function create(b) {
    b = { ...b, mode: b.mode ?? "adaptive" };
    if (b.mode && !["adaptive", "A", "B", "C", "D", "E"].includes(b.mode))
      throw Error("研究模式错误");
    const adaptive = b.mode === "adaptive";
    const compute = adaptive ? available : !!b.mode && b.mode !== "A";
    if (compute && !available && start === launch)
      throw Error("请先在 macOS 配置隔离计算环境，或选择单会话模式");
    const team = ["C", "D", "E"].includes(b.mode);
    const source = tasks.get(b.parent);
    if (b.parent && !source) throw Error("找不到原研究");
    if (source && (b.independent || team)) {
      b = {
        ...b,
        parent: undefined,
        question: source.question,
        context: [
          source.context,
          ...source.inputs.map((i) => i.detail),
          b.context,
        ]
          .filter(Boolean)
          .join("\n"),
        branch: "",
      };
    } else if (source?.team) b = { ...b, parent: group.view(source).displayId };
    const t = spawn(
      b,
      {
        mode: b.mode || "A",
        adaptive,
        peer: b.peer,
        parallel: adaptive && b.parallel === true,
        compute,
        origin: source?.id,
      },
      team,
    );
    if (team) group.begin(t, b);
    return t;
  }
  function spawn(b, extra, wait = false, id = randomUUID()) {
    const p = tasks.get(b.parent);
    if (b.parent && !p) throw Error("找不到原研究");
    const t = {
      ...extra,
      id,
      children: [],
      useCases: !extra.host && b.useCases === true,
      diagnostics: extra.host
        ? tasks.get(extra.host)?.diagnostics !== false
        : b.diagnostics !== false,
      library: [],
      calculations: [],
      question: p?.question || b.question?.trim(),
      context: [p?.context, b.context].filter(Boolean).join("\n"),
      selection: b.selection ?? p?.selection,
      offline: !!b.offline,
      created: Date.now(),
      left: minutes(b.minutes),
      total: minutes(b.minutes),
      parent: p?.id,
      branch: b.branch || "",
      answer: p?.answer || "",
      open: p?.open || "",
      stop: "",
      report: "",
      stale: [],
      inputs: [],
      resolutions: [],
      responses: [],
      events: [],
      reports: [],
      reviews: [],
    };
    if (typeof t.question !== "string" || !t.question)
      throw Error("请输入研究问题");
    for (const k of ["nodes", "claims", "sources", "predictions", "history"])
      t[k] = structuredClone(p?.[k] || []);
    mkdirSync(path(t, "work"), { recursive: true, mode: 0o700 });
    if (t.adaptive) init(path(t, "work"));
    if (p) {
      if (t.adaptive) {
        copyFiles(path(p, "work"), path(t, "work"));
        if (existsSync(path(p, "inputs")))
          cpSync(path(p, "inputs"), path(t, "inputs"), { recursive: true });
        t.library = structuredClone(p.library || []);
        t.calculations = structuredClone(p.calculations || []);
        t.probes = structuredClone(p.probes || []);
        t.events = structuredClone(
          p.events.filter((e) => e.tool === "original"),
        );
      }
      t.baseline = {
        answer: p.answer,
        report: p.report,
        claims: latest(p.claims),
      };
      for (const file of readdirSync(path(p, "work")))
        if (/\.(txt|md|json|csv)$/.test(file))
          copyFileSync(path(p, "work/" + file), path(t, "work/" + file));
    }
    if (t.adaptive) {
      const list = b.dataFiles ?? [];
      if (!Array.isArray(list)) throw Error("数据附件无效");
      t.datasetNames = [...(p?.datasetNames || [])];
      for (const file of list) {
        if (
          typeof file?.name !== "string" ||
          !/^[\p{L}\d_ .-]+\.(json|csv|tsv)$/u.test(file.name) ||
          typeof file.content !== "string" ||
          !t.context.includes(file.name + "\n" + file.content)
        )
          throw Error("数据附件与题面不一致");
        const name = "datasets/" + file.name;
        writeFileSync(path(t, "work/" + name), file.content);
        if (!t.datasetNames.includes(name)) t.datasetNames.push(name);
      }
    }
    if (!wait) run(t, "start");
    return t;
  }
  function action(t, b) {
    if (t.host) throw Error("请在主研究页操作");
    if (
      b.action === "fork" &&
      t.adaptive &&
      t.state === "研究中" &&
      !t.closing
    ) {
      if (!t.points?.some((p) => p.leaf === b.leaf)) throw Error("没有该断点");
      const child = spawn(
        assignment(t, { scope: "history", model: b.model }),
        {
          host: t.id,
          adaptive: true,
          scope: "history",
          role: "历史分叉",
          compute: t.compute,
          parallelPeer: true,
        },
        true,
      );
      forkFiles(root, t, child, b.leaf);
      t.children.push(child.id);
      add(t, "历史分叉", b.leaf, { child: child.id });
      save(t);
      run(child, "native");
      return;
    }
    if (b.action === "case" && t.adaptive && !active(t)) {
      reviewCase(t, b);
      add(
        t,
        b.remove ? "取消案例共享" : "已复核的研究案例",
        b.remove || b.title,
      );
      save(t);
      return;
    }
    if (b.action === "replay" && t.adaptive && !active(t)) return rerun(t, b);
    if (
      b.action === "extend" &&
      t.children?.length &&
      ["研究中", "暂停", "故障"].includes(t.state)
    ) {
      for (const id of t.children) {
        const c = tasks.get(id);
        if (c && active(c) && !c.closing) act(c, b);
      }
    }
    if (t.team) return group.action(t, b);
    if (t.owner && b.action === "resume")
      return group.action(tasks.get(t.owner), { ...b, member: t.id });
    if (t.owner && b.action !== "review") throw Error("请从联合研究页操作");
    return act(t, b);
  }
  function act(t, b) {
    const r = runs.get(t.id);
    switch (b.action) {
      case "pause":
        if (t.state === "研究中") {
          stop(t, "暂停", "用户暂停");
          return;
        }
        break;
      case "finish":
        if (["研究中", "暂停"].includes(t.state)) {
          finish(t, "用户提前结束");
          return;
        }
        break;
      case "resume":
        if (["暂停", "故障"].includes(t.state)) {
          if (t.adaptive && b.parallel !== undefined)
            t.parallel = b.parallel === true;
          if (t.adaptive && b.peer !== undefined) t.peer = b.peer;
          if (b.selection && b.selection !== t.selection) {
            add(
              t,
              "切换模型",
              (t.selection || t.model || "Pi 默认") + " → " + b.selection,
            );
            t.selection = b.selection;
            t.model = "";
          }
          t.repair = (t.issues || []).join("；") || t.repair;
          const pending = (t.children || [])
            .map((id) => tasks.get(id))
            .filter(
              (x) => x && !x.parallelPeer && ["暂停", "故障"].includes(x.state),
            );
          if (pending.length && !t.closing && remaining(t) > 0) {
            t.started = Date.now();
            t.state = "研究中";
            t.operation = "等待独立会话恢复";
            t.error = "";
            t.quota = false;
            runs.set(t.id, { waiting: true });
            clock(t);
            save(t);
            for (const c of pending) {
              c.left = t.left;
              act(c, {
                action: "resume",
                selection: b.peer || b.selection || c.selection,
              });
            }
          } else run(t, t.closing || !remaining(t) ? "finish" : "resume");
          return;
        }
        break;
      case "extend":
        if (!t.closing && ["研究中", "暂停", "故障"].includes(t.state)) {
          const extra = minutes(b.minutes);
          t.total += extra;
          t.left += extra;
          clock(t);
          add(t, "延长研究", b.minutes + " 分钟");
          return save(t);
        }
        break;
      case "input":
        if (t.state === "研究中" && b.detail?.trim()) {
          const x = {
            id: "I" + (t.inputs.length + 1),
            time: Date.now(),
            target: b.target || "课题",
            detail: b.detail.trim(),
          };
          t.inputs.push(x);
          add(t, "用户干预 · " + x.target, x.detail);
          save(t);
          r.pi?.send(
            "steer",
            "[" +
              x.id +
              "] 针对 " +
              x.target +
              " 的新要求：" +
              x.detail +
              "。请发布 responses 记录具体处理结果。",
            x.id,
          );
          return;
        }
        break;
      case "review":
        review(t, b);
        return save(t);
    }
    throw Error("当前状态无法执行该操作");
  }
  function tick() {
    for (const t of tasks.values())
      if (t.team) group.advance(t);
      else if (!t.host && t.state === "研究中" && !remaining(t))
        finish(t, "时间已到");
  }
  function shutdown() {
    for (const id of runs.keys())
      stop(tasks.get(id), "故障", "服务停止，可恢复会话");
  }
  function detail(t) {
    if (!t.adaptive) return {};
    return {
      artifacts: files(path(t, "work")),
      graph: status(t),
      cognition: knowledge(t),
      modelView: modelView(t),
      modelPairs: compareWorlds(t),
      worldView: [t, ...peers(t)].flatMap((p) =>
        worldView(p).map((m) => ({ ...m, session: p.id })),
      ),
      comparisons: compareModels(t, peers(t)),
      sessions: t.children
        .map((id) => tasks.get(id))
        .filter(Boolean)
        .map((c) => ({
          id: c.id,
          role: c.role,
          state: c.state,
          question: c.question,
          model: c.selection,
          tokens: c.tokens,
          answer: c.answer,
        })),
    };
  }
  return {
    tasks,
    create,
    action,
    tick,
    shutdown,
    view: group.view,
    detail,
    work: (t) => path(t, "work"),
  };
}
