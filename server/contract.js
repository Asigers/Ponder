import { z } from "zod";
const s = z.string().trim().min(1),
  id = s.regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/),
  links = z.array(id).default([]);
// Only normalize enumerated labels. Preserve every quote and authored claim verbatim.
const labels = new Map(
  Object.entries({
    進行中: "进行中",
    已放棄: "已放弃",
    事實: "事实",
    推論: "推论",
    假設: "假设",
    預測: "预测",
    建議: "建议",
    暫定: "暂定",
    爭議: "争议",
    待驗證: "待验证",
  }),
);
const label = (...values) =>
  z.preprocess((x) => labels.get(x) ?? x, z.enum(values));
const node = z.object({
  id,
  title: s,
  state: label("待探索", "进行中", "已完成", "已放弃"),
  from: links,
  why: s,
  result: z.string().default(""),
});
const source = z.object({
  id,
  title: s,
  url: z.union([z.url({ protocol: /^https?$/ }), z.literal("用户资料")]),
  origin: s,
  date: s,
  location: s,
  quote: s,
  summary: s,
});
const claim = z.object({
  id,
  node: id,
  kind: label("事实", "推论", "假设", "预测", "建议", "未知"),
  text: s,
  basis: s,
  challenge: s,
  limit: s,
  change: s,
  support: links,
  against: links,
  depends: links,
  calculations: z.array(id).optional(),
  alternatives: z.array(s).optional(),
  // Each route is a complete alternative to the original conjunction.
  supportRoutes: z.array(z.array(id).min(1).max(32)).max(16).optional(),
  comparisons: z
    .array(z.array(s.max(120)).min(2).max(16))
    .max(16)
    .optional(),
  assumptions: z.array(s).optional(),
  state: label("成立", "暂定", "争议", "撤回", "待验证"),
});
const prediction = z.object({
  id,
  claim: id,
  text: s,
  due: z.iso.date(),
  metric: s,
  base: s,
  rule: s,
});
export const record = z
  .object({
    nodes: z.array(node),
    sources: z.array(source),
    claims: z.array(claim),
    predictions: z.array(prediction),
    answer: z.string(),
    open: z.string(),
    resolutions: z.array(
      z.object({
        id,
        status: z.enum(["采纳", "驳回", "未决"]),
        result: s,
        claim: id,
      }),
    ),
    responses: z.array(z.object({ id, impact: s, claims: links })),
    stop: z.string(),
  })
  .partial()
  .refine((x) => Object.keys(x).length > 0, "没有有效字段");
