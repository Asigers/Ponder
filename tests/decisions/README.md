# 三组自然续跑

以仓库根为工作目录。依赖本机原始财富归档、Pi SDK、已配置的联网与隔离计算、同一供应商模型。复跑需另外保存现有 .ponder-eval/decisions 与 docs/acceptance/decisions。脚本不会向原 .ponder 库写入实验任务。

- bash tests/decisions/prepare.sh 从本版重建三套隔离代码，校验旧版哈希。P 复用同一套 Pi 工具与原始系统指令，只在测试副本去除工作区观测、投影和成果索引反馈；保留时钟、安全限制、原件与计算回执。O 为原版，N 为新版。P 不等于关闭网络和扩展的空白 Pi CLI。
- python3 tests/decisions/batch.py 运行五个原始财富断点与三个独立题目。119 每组共三次，其他各一次。轮换发起顺序。并发准入在启动预算时钟之前完成。最早断点还需同时恢复原始后台 Pi 子会话，沿用 tests/timing 的原件、事件、工作区和回执边界。每个历史分叉由 tests/timing/pi.mjs 直接执行 agent.continue。原始 Pi 工具历史不改写。供应商失败未取得首答时重建新分叉。每次仅取第一份自主交付，测试器不发送修稿请求。
- python3 tests/decisions/audit.py 读真实 HTTP 发送时钟、模型、推理档、用户与系统指令哈希、工具集合和反例片段，导出隐藏组名的公开登记与报告。核查主会话，不把搜索辅助模型和子会话调用并入请求数。匿名审阅者先看内容，按 plan.md 与 blind.md 判读，在 grades.json 保存编号与评语。人工评分，运行者可见元数据，不是双盲。对交付状态、引用完整性另计。
- python3 tests/decisions/oracle.py 对 Rdatasets 的三个原始 CSV 独立复算。下载目录为 .ponder-eval/decisions，文件名分别为 anscombe.csv、ChickWeight.csv、UCBAdmissions.csv。数据和来源链接见验收报告。
- python3 tests/decisions/audit.py --reveal 要求 30 个正式样本都有匿名评语，输出含组别的 index.md、audit.json、wire.json 和未入选的失败记录。匿名编号随机生成，每次复跑需独立评分。
- npm test、npm run build 和 node tests/decisions/browser.mjs .ponder-eval/decisions/N1/102/new 分别验证程序、构建和工作区交互。
- 每次运行 python3 tests/decisions/review.py 只输出未判卷的短摘录。核查匿名全文后，用 python3 tests/decisions/grade.py 从标准输入写入「编号 五位评分 评语」，每份一行。五位依次为自主发现、有效纠错、错误改判、盲测核心答案正确、已有反例影响决策。1 表示发生，0 表示未发生，- 表示无对应机会。揭盲后用 python3 tests/decisions/metrics.py 按 P、O、N 输出财富发现、财富纠错、财富误改、反例影响、盲测发现、盲测纠错、盲测误改、盲测正确、应用验收完成数。
