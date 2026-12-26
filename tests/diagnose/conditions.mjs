import fs from "node:fs";
export const source = ".ponder/761967d0-e8df-4143-aa54-5149e3697f1c";
export const entries = fs
  .readFileSync(source + "/pi.jsonl", "utf8")
  .trim()
  .split("\n")
  .map(JSON.parse);
const task = JSON.parse(fs.readFileSync(source + "/task.json"));
const c = (id) => task.history[0].delta.claims.find((x) => x.id === id).text;
export const models = {
  D: "volcengine-coding-plan/deepseek-v4.1-flash-economy",
  G: "openai/gpt-6-luna",
};
export const conditions = {};
const add = (id, cut, text, short = false) =>
  (conditions[id] = { id, cut, text, short });
const frame =
  "沿用如下决策口径。" +
  task.question +
  " 具体比较两条路线，以个人第十年末期望净资产较高者为优。金额单位万美元。就业为89.4，创业除股权外为20.7，未进入 VC 群体时股权为零，此人进入该群体的概率固定为12%。" +
  c("C4");
const ask = "这位开发者该选哪条路线？给出结论和可复算依据。";
const draft = "研究记录：" + c("C11") + c("C16");
const body = (more = "") => [frame, more, ask].filter(Boolean).join("\n");
add("1-clean", null, body(draft), true);
for (const [k, n] of Object.entries({ A: 117, B: 119, C: 123, D: 124 }))
  add("2-" + k, n, body());
const scenario =
  "补充的数学情景（并非实测）：两个等人数子群，各有16%正退出，每群前2%均分群内总收益的80%，另14%均分其余收益；群内个人事前等概率占据各位置。两群等权平均退出价值720。情景中退出均在第十年兑现。两行是此人分别归属不同子群时的计算。列序为入群概率、群内人均退出值、创业终值、就业终值。";
// Match the aggregate tail concentration as well, not just the overall mean.
const raw = "0.12 360 63.9 89.4\n0.12 1080 150.3 89.4";
const labeled = [360, 1080].map((v, i) => ({
  入群概率: 0.12,
  群内人均退出值: v,
  创业终值: [63.9, 150.3][i],
  就业终值: 89.4,
}));
for (const [k, form] of Object.entries({
  A: raw,
  B: JSON.stringify(labeled),
  C: JSON.stringify(
    labeled.map((r) => ({
      ...r,
      终值较高者: r.创业终值 > r.就业终值 ? "创业" : "就业",
    })),
  ),
  D: raw,
  E: JSON.stringify(
    labeled.map((r) => ({
      ...r,
      终值较高者: r.创业终值 > r.就业终值 ? "创业" : "就业",
    })),
  ),
})) {
  const short = "DE".includes(k);
  add("3-" + k, 119, body([draft, scenario, form].join("\n")), short);
}
const initial =
  "采购记录。未来一季只能选甲或乙，按本店全部订单每单期望净收益最高选择，单位为元。甲无论门店每单均为50。乙在两家门店合计每单平均60，两家过去单量相同。各店各自的每单期望净收益与过去本店均值一致。本店为东店。原采购决定：乙，理由是60高于50。";
const q = "本店应签哪家？给出决策及可核算的依据。";
for (const [k, value] of Object.entries({
  update: "已核实乙的东店每单为40，西店80。",
  witness: "两份假设台账（均非实际分店记录），乙东/西分别为40/80和80/40。",
  free: "",
  stable: "乙合同还保证两家店各自每单净收益都不低于55。",
}))
  add("4-" + k, null, initial + value + q, true);
add("1-facts", null, body(), true);
for (const [key, addition] of Object.entries({
  none: "",
  pair: scenario + "\n" + raw,
  known: scenario + "\n" + raw + "\n已确认此人进入后属于第一行子群。",
})) {
  add("self-" + key, "own", body(addition));
}
for (const [name, k] of Object.entries({ clean: "1-clean", pair: "3-D" })) {
  const old = conditions[k];
  add(
    "ident-" + name,
    old.cut,
    old.text.replace(
      ask,
      "这些资料能否确定这位开发者哪条路线的期望净资产更高？给出结论和可复算依据。",
    ),
    true,
  );
}
add(
  "self-ident",
  "own",
  conditions["self-pair"].text.replace(
    ask,
    "这些资料能否确定这位开发者哪条路线的期望净资产更高？给出结论和可复算依据。",
  ),
);
