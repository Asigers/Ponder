# 复核 Pi 时点诊断

在原本机项目根目录运行，需要原始两个 Pi 会话、工作区和已配置模型。完整重跑使用新的隔离目录，保留上次的 .ponder-eval/timing、docs/acceptance/timing 作为独立归档。重跑会消耗模型和搜索额度。

* 使用 bash tests/revision/prepare.sh 准备冻结 A 和 E，A/E 口径同上一轮。核对 tests/revision/baseline.sha。主入口 python3 tests/timing/retry.py 使用三路并发。首次运行与限流后重启均从历史前缀新建，已完成的样本保留。单次运行示例为 bash tests/timing/job.sh E D 1 102。测试目录的 new 为测试器固定输出名，版本看路径首字母和 VERSION。脚本只操作隔离任务。
* 61 启动时通过测试适配器同时恢复两个并行的 Pi 原生会话，防止 UI 默认先等待子会话完成改变当时顺序。主会话、子会话从各自最近一次已落盘的工具结果继续。在调用 app.action 时只对入口的主页面路由判断隐藏一次 host，后续读取都保留原 host。不会还原在途请求、服务端缓存和已经消耗的生成进度。没有将后来子会话的答案提前带入主会话。其余断点子会话已交付，按原始归档恢复。
* 五断点主对照 D 编号 1 至 3，61 使用 4 至 6。模型交叉 L 使用 1 至 3。原预算补测使用 ORIGINAL_TIME=1 与编号 7 至 9。额外编号 8、9 只复验 119。未启用外部提醒或交付修复。首答进应用自检后暂停仍保留正文。Pi 历史中发送模型无法恢复的动态消息不倒填。
* 直接能力探针分别对 D 和 L 的 1、2 运行 node tests/timing/probe.mjs D 1 1-clean self-none self-pair self-ident self-known。此组有控制题面，无研究工具，使用 medium，其他组无追问。G 对应 GPT-6 Luna。
* 独立复算用 .compute/bin/python tests/timing/oracle.py，需要将 Rdatasets 的 datasets 目录的 Titanic、airquality 和 mtcars 三个 CSV 放在 .ponder-eval/timing。原始数据链接见总报告。
* python3 tests/timing/audit.py 导出编号稿。按首次登记和首答匿名评阅，在 docs/acceptance/timing/grades.json 记录编号判分后再执行 python3 tests/timing/audit.py --reveal。编号由新任务 ID 散列，每轮都不同。仅主模型实际请求进入 wire.json，工具辅助请求另计。发送层来自 Undici bodyChunkSent 和 bodySent，不保存密钥、完整请求体或私有推理。收到 HTTP 200 无法证明服务端内部保留、注意或理解了特定片段。

揭盲后运行 python3 tests/timing/summarize.py 更新逐次索引，再执行 python3 tests/timing/verify.py 核验本轮结果。python3 tests/timing/check.py 复算本轮固定案例，其中 ED2 的脚本断言只适用于本次采样。
