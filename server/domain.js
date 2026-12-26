import { splitReport } from "../shared/report.js";
import { record } from "./contract.js";
export function latest(items) {
  return [...new Map(items.map((x) => [x.id, x])).values()];
}
export const active = (t) => ["研究中", "整理中"].includes(t.state);
export function remaining(t, now = Date.now()) {
  return Math.max(0, t.left - (t.started ? now - t.started : 0));
}
export const clockDay = () => new Date().toLocaleDateString("sv-SE");
export function add(t, title, detail = "", extra = {}) {
  t.events.push({ time: Date.now(), title, detail, ...extra });
}
const norm = (s) => s.replace(/\\+%/g, "%").replace(/[\s*`]/g, "");
function args(e) {
  try {
    return JSON.parse(e.request) || {};
  } catch {
    return {};
  }
}
function webTool(e) {
  return e.tool || e.title.split(" ")[0];
}
export function requestUrl(events, e) {
  const a = args(e);
  if (webTool(e) === "original") return e.originUrl;
  if (webTool(e) === "fetch_content")
    return a.url || (a.urls?.length === 1 ? a.urls[0] : null);
  if (webTool(e) !== "get_search_content" || !a.responseId) return;
  const batch = events.findLast(
    (b) =>
      b.time <= e.time &&
      b.web &&
      !b.error &&
      webTool(b) === "fetch_content" &&
      b.detail.match(/responseId["']?\s*:\s*["']([\w-]+)["']/)?.[1] ===
        a.responseId,
  );
  if (!batch) return;
  const q = args(batch);
  return (q.urls || [q.url])[a.urlIndex ?? 0];
}
const canonical = (url) => url?.split("?utm_")[0].split("#")[0];
export function recheck(t) {
  for (const s of t.sources) {
    if (t.parent && s.time < t.created) continue;
    const match = locate(t, s);
    s.verified = !!match;
    s.at = match?.at;
  }
}
export function locate(t, x) {
  const q = norm(x.quote);
  if (!q) return;
  if (x.url === "用户资料") {
    const found = [
      { detail: t.question + "\n" + t.context, time: t.created },
      ...t.inputs,
    ].find((i) => norm(i.detail).includes(q));
    if (found) return { at: found.time, excerpt: found.detail };
  } else {
    for (const e of t.events) {
      if (t.adaptive && e.tool !== "original") continue;
      if (
        !e.web ||
        e.error ||
        canonical(requestUrl(t.events, e)) !== canonical(x.url)
      )
        continue;
      if (t.adaptive && x.archiveHash && e.hash && x.archiveHash !== e.hash)
        continue;
      if (norm(e.detail).includes(q))
        return {
          at: e.time,
          excerpt: e.detail,
          ...(e.hash ? { hash: e.hash } : {}),
        };
    }
  }
}
export function feedback(t, s) {
  if (locate(t, s)) return;
  if (s.url === "用户资料") return s.id + " 用户原文不匹配";
  const pages = t.events.filter(
    (e) =>
      (!t.adaptive || e.tool === "original") &&
      e.web &&
      !e.error &&
      requestUrl(t.events, e),
  );
  const page = pages.find(
    (e) => canonical(requestUrl(t.events, e)) === canonical(s.url),
  );
  const wanted = norm(s.quote);
  const fragment = wanted.slice(0, 24);
  if (t.adaptive && fragment.length >= 12) {
    for (const e of pages.filter(
      (x) => canonical(requestUrl(t.events, x)) === canonical(s.url),
    )) {
      const raw = norm(e.detail);
      const offset = raw.indexOf(fragment);
      if (offset < 0) continue;
      let k = fragment.length;
      while (k < wanted.length && wanted[k] === raw[offset + k]) k++;
      if (k < wanted.length)
        return (
          s.id +
          " 前缀匹配 " +
          k +
          " 字符，后续差异 " +
          JSON.stringify({
            登记: wanted.slice(k, k + 16),
            原件: raw.slice(offset + k, offset + k + 16),
          })
        );
    }
  }
  const candidate =
    fragment.length >= 12 &&
    pages.find((e) => norm(e.detail).includes(fragment));
  if (candidate)
    return (
      s.id +
      " 可核对已读页面 " +
      requestUrl(t.events, candidate) +
      "；开头文本匹配，请保留连续原文和原始标点。"
    );
  return s.id + (page ? " 页面已读取但摘录不匹配" : " 地址未匹配抓取记录");
}
// Only a change to the cited material invalidates a premise. A renamed
// source with the same URL, date and quote keeps its original evidence.
function invalidate(t, ids) {
  const affected = new Set([...t.stale, ...ids]);
  const graph = latest(t.claims);
  let count = -1;
  while (count !== affected.size) {
    count = affected.size;
    for (const c of graph)
      if ([...c.depends, ...c.against].some((id) => affected.has(id)))
        affected.add(c.id);
  }
  t.stale = [...affected];
}
export function publish(t, raw) {
  t.resolutions ??= [];
  const data = record.parse(JSON.parse(raw)),
    time = Date.now();
  for (const key of ["answer", "open", "stop"])
    if (data[key] !== undefined) t[key] = data[key];
  for (const key of [
    "nodes",
    "sources",
    "claims",
    "predictions",
    "resolutions",
    "responses",
  ]) {
    for (const item of data[key] || []) {
      const old = t[key].findLast((x) => x.id === item.id);
      if (
        old &&
        Object.keys(item).every(
          (k) => JSON.stringify(item[k]) === JSON.stringify(old[k]),
        ) &&
        !(key === "claims" && t.stale.includes(item.id))
      )
        continue;
      if (key === "sources") {
        const match = locate(t, item);
        if (old && ["quote", "url", "date"].some((k) => old[k] !== item[k])) {
          invalidate(
            t,
            latest(t.claims)
              .filter((c) => [...c.support, ...c.against].includes(item.id))
              .map((c) => c.id),
          );
        }
        item.verified = !!match;
        item.at = match?.at;
        if (match?.hash) item.archiveHash = match.hash;
      }
      if (key === "claims" && old) invalidate(t, [item.id]);
      t[key].push({ ...item, time, version: (old?.version || 0) + 1 });
    }
  }
  t.stale = t.stale.filter((id) => !data.claims?.some((c) => c.id === id));
  t.history.push({ time, answer: t.answer, open: t.open, delta: data });
  add(
    t,
    "成果更新",
    data.answer ||
      data.nodes?.map((n) => n.title + " · " + n.why).join("\n") ||
      data.claims?.map((x) => x.change).join("\n") ||
      data.stop ||
      "研究记录已保存",
  );
}
export function canonicalReport(t, body) {
  // Treat a standalone yes/no at the start of a paragraph as its lead-in.
  // The unformatted model reply remains available in reports[].original.
  if (t.adaptive)
    body = body.replace(
      /^(是|否|是的|不是|对|不对)。[ \t]*(?=[\p{L}\d*])/u,
      "$1，",
    );
  const ids = [
    ...new Set(
      [
        ...t.sources,
        ...t.claims,
        ...t.predictions,
        ...(t.calculations || []),
      ].map((x) => x.id),
    ),
  ];
  if (t.adaptive)
    body = body.replace(
      /```[\s\S]*?```|`[^`\n]*`|(?<![!\\])\[([CSKP]\d+)\](?![([:])/g,
      (full, id) => (id && ids.includes(id) ? full + "(#" + id + ")" : full),
    );
  const linked = body.replace(/\]\(#([\w-]+)\)/g, (full, id) => {
    const matches = ids.filter((k) => k.toLowerCase() === id.toLowerCase());
    return matches.length === 1 ? "](#" + matches[0] + ")" : full;
  });
  const refs = latest(t.claims).filter((c) =>
    linked.includes("](#" + c.id + ")"),
  );
  const evidence = [
    ...new Set(refs.flatMap((c) => [...c.support, ...c.against])),
  ];
  const missing = evidence.filter(
    (id) =>
      !linked.includes("](#" + id + ")") && t.sources.some((s) => s.id === id),
  );
  return (
    linked +
    (missing.length
      ? "\n\n## 关联观点的证据索引\n\n" +
        missing.map((id) => "[" + id + "](#" + id + ")").join(" · ")
      : "")
  );
}
export function issues(t) {
  const out = [];
  const claims = latest(t.claims),
    sources = latest(t.sources);
  if (
    !t.report ||
    !t.answer ||
    !t.open ||
    !t.stop ||
    !claims.length ||
    !t.nodes.length ||
    !sources.length
  )
    out.push("缺少报告、判断、研究路径、证据、未决问题或停止依据");
  if (t.stop.match(/尚未结束|尚未停止|继续探索中/))
    out.push("缺少实际结束依据");
  for (const n of latest(t.nodes))
    if (n.from.some((id) => !t.nodes.some((o) => o.id === id)))
      out.push(n.id + " 上游问题不存在");
  for (const r of latest(t.responses))
    if (r.claims.some((id) => !claims.some((c) => c.id === id)))
      out.push(r.id + " 引用不存在的判断");
  for (const p of latest(t.predictions))
    if (!claims.some((c) => c.id === p.claim)) out.push(p.id + " 未关联观点");
  if (t.stale.length) out.push("前提变化后未复核 " + t.stale.join("、"));
  for (const x of t.inputs)
    if (!t.responses.some((r) => r.id === x.id))
      out.push(x.id + " 尚未说明处理结果");
  const has = (xs, id) => xs.some((x) => x.id === id);
  // A competing claim can be cited as a counterargument, never as raw evidence.
  // Build a grounded set from actual excerpts; a cycle alone cannot qualify.
  const groundRoutes = (c) =>
    c.depends.length || !c.supportRoutes?.length
      ? [c.depends, ...(c.supportRoutes || [])]
      : c.supportRoutes;
  const rejected = new Set(
    (t.revision?.decisions?.basis || [])
      .filter(
        (b) =>
          !b.eligible &&
          claims.some((c) => c.id === b.claim && c.version === b.version),
      )
      .map((b) => b.claim),
  );
  const grounded = new Set();
  for (let size = -1; size !== grounded.size;) {
    size = grounded.size;
    for (const c of claims)
      if (
        c.state !== "撤回" &&
        !rejected.has(c.id) &&
        (c.support.length || c.depends.length || c.supportRoutes?.length) &&
        c.support.every((id) =>
          sources.some((s) => s.id === id && s.verified),
        ) &&
        groundRoutes(c).some((a) => a.every((id) => grounded.has(id)))
      )
        grounded.add(c.id);
  }
  for (const c of claims) {
    if (!has(t.nodes, c.node) || c.depends.some((id) => !has(claims, id)))
      out.push(c.id + " 缺少节点或前提");
    if (
      c.state === "成立" &&
      groundRoutes(c).every((a) =>
        a.some((id) => claims.find((x) => x.id === id)?.state === "撤回"),
      )
    )
      out.push(c.id + " 依赖已撤回判断");
    if (
      c.kind === "预测" &&
      c.state !== "撤回" &&
      !t.predictions.some((p) => p.claim === c.id)
    )
      out.push(c.id + " 缺少预测判定标准");
    if (
      c.state !== "撤回" &&
      !c.support.length &&
      !c.depends.length &&
      !c.supportRoutes?.length &&
      !(
        c.kind === "推论" &&
        c.calculations?.length &&
        c.calculations.every((id) =>
          t.calculations?.some((k) => k.id === id && !k.error),
        )
      ) &&
      ["事实", "推论", "预测", "建议"].includes(c.kind)
    )
      out.push(
        c.id +
          " 缺少支持依据" +
          (c.kind === "推论"
            ? "，若为假设推算，请单列假设并用 depends 关联"
            : ""),
      );
    for (const id of [...c.support, ...c.against]) {
      if (sources.find((x) => x.id === id)?.verified) continue;
      if (
        id !== c.id &&
        !c.support.includes(id) &&
        c.against.includes(id) &&
        grounded.has(id) &&
        !has(sources, id)
      )
        continue;
      out.push(
        has(claims, id) && !has(sources, id)
          ? c.id + " 关联反方判断 " + id + " 未匹配到完整证据链"
          : id + " 未匹配到原文",
      );
    }
  }
  for (const m of t.report.matchAll(/\]\(#([\w-]+)\)/g))
    if (
      !has(
        [
          ...sources,
          ...claims,
          ...t.predictions,
          ...(t.calculations || []).filter((x) => !x.error),
        ],
        m[1],
      )
    )
      out.push("无效引用 " + m[1]);
  for (const s of sources)
    if (t.report.includes("](#" + s.id + ")") && !s.verified)
      out.push(s.id + " 报告引用未匹配到原文");
  if (!sources.some((s) => s.verified && t.report.includes("](#" + s.id + ")")))
    out.push("报告缺少能定位原文的引用");
  return [...new Set(out)];
}
export function review(t, b) {
  const p = t.predictions.find((x) => x.id === b.id && x.version === b.version);
  if (
    !p ||
    p.due > clockDay() ||
    !["正确", "错误", "证据不足"].includes(b.verdict) ||
    !b.evidence?.trim() ||
    !b.reason?.trim()
  )
    throw Error("请按到期预测原标准填写数据来源与判定理由");
  t.reviews.push({ ...b, time: Date.now() });
  add(t, "预测复核", b.id + " · " + b.verdict + " · " + b.reason);
}
export function readerReport(t) {
  const { main } = splitReport(t.report || t.answer);
  const refs = new Set([...main.matchAll(/\]\(#([\w-]+)\)/g)].map((m) => m[1]));
  const all = [
    ...(t.calculations || []).map((k) => ({
      id: k.id,
      text: "计算输出　" + k.output,
    })),
    ...latest(t.claims),
    ...latest(t.predictions),
    ...latest(t.sources),
  ];
  const index = new Map(all.map((x) => [x.id, x]));
  const entries = [];
  for (const id of refs) {
    const x = index.get(id);
    if (!x) continue;
    const links = [
      ...(x.support || []),
      ...(x.against || []),
      ...(x.depends || []),
      ...(x.calculations || []),
      ...(x.claim ? [x.claim] : []),
    ];
    for (const key of links) refs.add(key);
    const label = x.title || x.text;
    const source =
      x.url && x.url !== "用户资料" ? "[" + label + "](" + x.url + ")" : label;
    const detail = x.url
      ? [x.location, x.verified ? "" : "未匹配原文"].filter(Boolean).join(" · ")
      : links.map((k) => "[" + k + "](#" + k + ")").join(" ");
    entries.push(
      '<a id="' + id + '"></a> **' + id + "** " + source + " " + detail,
    );
  }
  return [
    main,
    ...(t.issues || []),
    ...(entries.length ? ["## 引用", ...entries] : []),
  ].join("\n\n");
}
export function exportReport(t) {
  return [
    (t.report || t.answer).replace(/<a id="([\w-]+)"><\/a>/g, ""),
    "## 引用索引",
    ...[
      ...(t.calculations || []).map((k) => ({ id: k.id, text: "隔离计算" })),
      ...latest(t.sources),
      ...latest(t.claims),
      ...latest(t.predictions),
    ].map(
      (x) => '<a id="' + x.id + '"></a> ' + x.id + " · " + (x.text || x.title),
    ),
    ...(t.verification
      ? [
          "## 独立复核",
          t.verification,
          t.assessment,
          ...t.members.map((m) =>
            [m.label, m.role, m.model, m.state, m.answer]
              .filter(Boolean)
              .join(" · "),
          ),
          ...t.disputes.map((d) =>
            [
              d.id,
              d.refs.join("、"),
              d.problem,
              d.test,
              d.status,
              d.result,
              d.claim,
            ]
              .filter(Boolean)
              .join(" · "),
          ),
        ]
      : []),
    ...(t.events || [])
      .filter((e) => e.tool === "compute_bash")
      .map(
        (e) =>
          "### 隔离计算" +
          (e.error ? "失败" : "") +
          "\n\n" +
          [e.request, e.detail]
            .join("\n")
            .split("\n")
            .map((x) => "    " + x)
            .join("\n"),
      ),
    "## 研究记录",
    t.question,
    t.stop,
    t.open,
    ...(t.issues || []),
    "## 依据",
    ...latest(t.sources).map(
      (x) =>
        "### " +
        x.id +
        " " +
        x.title +
        "\n\n" +
        [
          x.url,
          x.date,
          x.location,
          x.origin,
          x.verified ? "原文已匹配" : "未匹配",
          x.at ? new Date(x.at).toISOString() : "未知",
        ].join(" · ") +
        "\n\n> " +
        x.quote +
        "\n\n" +
        x.summary,
    ),
    "## 观点版本",
    ...t.claims.map(
      (c) =>
        "### " +
        c.id +
        " v" +
        c.version +
        " " +
        c.text +
        "\n\n" +
        [
          c.state,
          c.change,
          c.basis,
          c.challenge,
          c.limit,
          [
            "支持 " + c.support.join("、"),
            c.against.length && "反证 " + c.against.join("、"),
            c.depends.length && "前提 " + c.depends.join("、"),
          ]
            .filter((x) => x && x.trim() !== "支持")
            .join("　"),
        ].join("\n\n"),
    ),
    ...(t.predictions.length ? ["## 预测与复核"] : []),
    ...t.predictions.map((p) =>
      [
        p.id,
        "v" + p.version,
        new Date(p.time).toISOString(),
        p.text,
        p.metric,
        p.base,
        p.due,
        p.rule,
      ].join(" · "),
    ),
    ...t.reviews.map((r) =>
      [
        r.id,
        "v" + r.version,
        new Date(r.time).toISOString(),
        r.verdict,
        r.evidence,
        r.reason,
      ].join(" · "),
    ),
  ].join("\n\n");
}
