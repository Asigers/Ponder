import { blockedBasis } from "./decisions.js";
import { latest, publish, issues } from "./domain.js";
export function submit(t, name, raw) {
  if (name === "research.json") return publish(t, raw);
  const d = JSON.parse(raw);
  if (!d || typeof d !== "object" || Array.isArray(d))
    throw Error("请提交成果对象");
  if (d.sources)
    d.sources = d.sources.map((s) => ({
      title: s.url || "用户资料",
      origin:
        t.library?.find((x) => x.url === s.url)?.hash || s.url || "用户资料",
      date: "未知",
      location: "原文",
      summary: s.quote,
      ...s,
      url:
        (!s.url || ["题面", "用户题面", "用户问题"].includes(s.url)) &&
        s.quote &&
        [t.question, t.context, ...t.inputs.map((x) => x.detail)].some((x) =>
          x?.includes(s.quote),
        )
          ? "用户资料"
          : s.url,
    }));
  if (d.claims) {
    d.claims = d.claims.map((c) => ({
      kind: "推论",
      node: "N1",
      basis: c.text,
      challenge: "未登记",
      limit: "未登记",
      change: "更新判断",
      state: "暂定",
      ...c,
    }));
    if (
      !t.nodes.some((n) => n.id === "N1") &&
      !d.nodes &&
      d.claims.some((c) => c.node === "N1")
    )
      d.nodes = [
        { id: "N1", title: t.question, state: "进行中", why: "研究原问题" },
      ];
  }
  return publish(t, JSON.stringify(d));
}
export function gaps(t) {
  const warnings = issues(t).filter(
    (s) =>
      !s.startsWith("缺少报告") &&
      !s.startsWith("报告缺少") &&
      !s.startsWith("缺少实际"),
  );
  const graph = new Map(latest(t.claims).map((x) => [x.id, x]));
  const seen = new Set(),
    stack = new Set();
  function walk(id) {
    if (stack.has(id)) {
      warnings.push("循环依赖 " + id);
      return;
    }
    if (seen.has(id)) return;
    stack.add(id);
    for (const p of graph.get(id)?.depends || []) walk(p);
    stack.delete(id);
    seen.add(id);
  }
  for (const c of graph.values()) {
    walk(c.id);
    for (const k of c.calculations || [])
      if (!t.calculations?.some((x) => x.id === k && !x.error))
        warnings.push(c.id + " 无有效计算 " + k);
  }
  return [...new Set(warnings)];
}
export function status(t) {
  const cs = latest(t.claims),
    ss = latest(t.sources);
  const blocked = blockedBasis(t);
  const states = new Map();
  function check(c, path = new Set()) {
    if (!c) return "待验证";
    if (blocked.has(c.id) && c.state !== "撤回") return "依据失效";
    if (path.has(c.id)) return "循环依赖";
    if (states.has(c.id)) return states.get(c.id);
    const route = t.revision?.decisions?.basis.find(
      (b) => b.claim === c.id && b.version === c.version,
    )?.route;
    const links = (route || c.depends).map((id) =>
      check(
        cs.find((x) => x.id === id),
        new Set([...path, c.id]),
      ),
    );
    const label =
      c.state === "撤回"
        ? "已撤回"
        : t.stale.includes(c.id)
          ? "需复核"
          : c.state === "争议"
            ? "有争议"
            : c.kind === "假设"
              ? "假设"
              : c.kind === "未知" || c.state === "待验证"
                ? "待验证"
                : links.some((x) =>
                      [
                        "待验证",
                        "已撤回",
                        "需复核",
                        "循环依赖",
                        "有争议",
                      ].includes(x),
                    ) ||
                    c.support.some(
                      (id) => !ss.some((s) => s.id === id && s.verified),
                    )
                  ? "待验证"
                  : links.some((x) => ["假设", "依赖假设"].includes(x))
                    ? "依赖假设"
                    : c.calculations?.length &&
                        c.calculations.every((id) =>
                          t.calculations?.some((k) => k.id === id && !k.error),
                        )
                      ? "关联计算"
                      : c.support.length
                        ? "原文已匹配"
                        : links.length
                          ? "由前提推导"
                          : "待验证";
    states.set(c.id, label);
    return label;
  }
  return cs.map((c) => ({
    id: c.id,
    label: check(c),
    dependencies: c.depends,
    against: c.against,
    support: c.support,
    calculations: c.calculations || [],
    text: c.text,
  }));
}
