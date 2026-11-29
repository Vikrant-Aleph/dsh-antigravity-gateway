# T-0001 · IMPLEMENTATION-006 · 剩余稳定性项交付

2026-11-29 · 自检通过，待独立复审。落实用户对剩余项的决定：**A2**（正文总预算耗尽保留已产出内容并正常结束）、**B1**（取消优先于上游错误分类）、C 维持现状、**D2**（dump 有界 + 0600）、**E1**（`models` 端到端预算）。不改 RPC 字段、凭据格式或线缆协议。

## 1. 候选

- 工作区 `D:\project\dsh-antigravity-gateway`，`main @ 0228d1a` 加未提交改动；29 个非文档差异路径摘要 `9b375889037bf87470fd9481c4b6df180da7e7f8`。未暂存、未提交。
- 前置交付：[IMPLEMENTATION-004](IMPLEMENTATION-004.md)（`W-006`～`W-011`，见 [REVIEW-006](REVIEW-006.md)）与 [IMPLEMENTATION-005](IMPLEMENTATION-005.md)（`W-009`，见 [REVIEW-008](REVIEW-008.md)）。本报告只覆盖新增的四项。

## 2. 实现

| 决定 | 改动 | 关键行为 |
|---|---|---|
| A2 正文总预算 | [transport](../../../src/core/transport/sse.ts#L69-L120) 的 `iterateSse` 接受 `deadlineAt`，每次读取的等待取「空闲超时」与「剩余预算」的较小值，预算耗尽抛带 `detail: 'total-budget'` 的 `TIMEOUT`；[stream-assembler](../../../src/dsh/stream-assembler.ts#L103-L190) 捕获它：**已有输出**时结束当前块并以 `finish.kind = max-tokens` 正常收尾，**没有任何输出**时仍按 `TIMEOUT` 报错；[adapter](../../../src/dsh/adapter.ts#L430-L440) 按 `transport.requestTimeoutMs` 计算本次尝试的截止时间。 | 长流不会无限挂起；用户已看到的内容不丢；截断用 `max-tokens` 表达，不伪装成完整回答，也不产生错误终态。 |
| B1 取消优先 | [adapter](../../../src/dsh/adapter.ts#L367-L382) 读取错误正文时若被取消，直接以 `ABORTED` 结束并释放响应；其他读取失败仍按原来的宽容分类。 | 用户取消不再被报告为 401/429；未取消时 401/429 的分类与强刷/轮切不变。 |
| D2 dump 边界 | [adapter](../../../src/dsh/adapter.ts#L316-L340)：单文件上限 8 MiB（`dumpMaxBytes` 可覆盖，供测试），达到上限后停止写入并只告警一次；写入带 `mode: 0600` 并修正既有文件权限；[入口](../../../src/index.ts#L81-L86) 在启用时告警“含会话内容，用完删除”。 | 默认仍关闭；开启后不会无限增长，也不会留下全局可读文件。 |
| E1 端到端预算 | [catalog](../../../src/core/catalog.ts#L423-L478) 用 `probeTotalBudgetMs` 约束凭据等待（`AbortSignal.timeout`），并把已消耗时间从后续探测预算中扣除；凭据等待超时降级为 `TRANSPORT`，走既有缓存/快照回退，取消只让本次等待者离开、不终止共享刷新。 | 冷凭据不再把 `models` 拖过客户端 25s；降级报告仍返回。 |
| C | 流内 `AUTH` 重放维持现状，未新增猜测性重放。 | — |

## 3. 验证

| 检查 | 结果 |
|---|---|
| 类型检查（TS + client.js）、构建、`npm run verify` | 退出 0；**218 项**离线用例全部通过 |
| 新增用例 | 总预算截断保留文本并以 `max-tokens` 收尾；无输出时 `TIMEOUT`；错误正文读取期间取消得到 `ABORTED`；dump 达到上限只写一行且权限 0600（POSIX）；冷凭据在预算内降级为 `fallback-snapshot` |
| 负对照 | 去掉 deadline 传递 → 截断用例转红；去掉 dump 上限判断 → dump 用例转红；把错误正文读取改回旧实现（`.catch(() => '')`）→ 取消用例转红并报 `AUTH`；E1 未做破坏性负对照（会让用例一直挂起），改为正向断言耗时上界 |
| `release-check --tag v0.2.0 --archive-dir`、`npm pack --offline`、checksum | 退出 0；归档 141 项、204925 字节，SHA-256 `ade6a725618b08c1eac3ccd568765d350c15cfd5db4c495ec52adcd629e06d11` |

边界：全部使用合成数据与本地流；未访问真实 Google、未读真实凭据。

### 3.1 真实 DSH 安装、覆盖升级与回滚（用户已授权）

在**独立的临时 `DSH_HOME`** 中进行，不触碰用户的 `~/.dsh/profiles/desktop`：

| 步骤 | 结果 |
|---|---|
| `dsh plugin --profile agwtest add <0.2.0 tgz>` | 退出 0；profile 初始化并安装 `dsh-antigravity-gateway 0.2.0`（`lib/index.js` 存在） |
| 覆盖升级到仅在临时副本里改过版本号的 `0.2.1-agwtest`（带标记文件） | 退出 0；版本变为 `0.2.1-agwtest`，标记文件出现 |
| 回滚到 `0.2.0` | 退出 0；版本回到 `0.2.0`，标记文件消失 |
| `dsh --profile agwtest --dump-config` | 退出 0；组合后的 profile 配置包含本插件条目 |

说明：CLI 需要 PATH 上有 `pnpm`，本机未安装；验证时使用临时 shim 调用 `corepack pnpm`，验证后已删除临时 `DSH_HOME`、打包目录与 shim，未修改用户的 pnpm 全局配置。真实 DSH 界面加载、三 tab 交互与主题仍未验证（需要启动 GUI profile，未授权）。

## 3.2 审查后修订 REVIEW-009 的 R-012

[REVIEW-009](REVIEW-009.md) 指出 dump 的上限只在“文件已存在”时生效：文件不存在时首条无条件写入，单条超过上限（例如带内联图片的 envelope）仍会落盘，且既有超限文件不会被修正为 0600。修复：[adapter](../../../src/dsh/adapter.ts#L317-L345) 无论文件是否存在都用 `existing + lineBytes > maxBytes` 判断，超过则跳过并只告警一次；写入前对既有文件 `chmod 0600`。测试补了“单条超限不创建文件”“文件总字节始终 ≤ 上限”，并把旧实现放回隔离副本验证用例转红。

## 3.3 审查后修订 REVIEW-010 的 R-013

[REVIEW-010](REVIEW-010.md) 确认 R-012 的顺序路径已修，但发现并发流仍可突破同一 dump 上限：`stat → 判断 → appendFile` 之间没有互斥。修复：[adapter](../../../src/dsh/adapter.ts#L425-L458) 的 `writeDump` 用单一 promise 队列把检查与写入串行化（失败不影响后续），并新增并发用例：两个流同时写、`dumpMaxBytes: 1200`，断言文件不超过上限；去掉队列后该用例转红。

## 4. 兼容、回滚与复审

- 行为变化（已由用户批准）：正文总预算从“仅头/idle”变成整段尝试；取消在错误正文阶段优先；dump 有上限与权限；`models` 冷凭据等待受限。RPC 字段与凭据/配置格式未变，`requestTimeoutMs` 的语义按 schema 注释（headers + body）补齐。
- 回滚：四项互相独立，可分别还原；还原 A2 会重新允许无限长流，还原 B1 会让取消重新被归类为上游错误。
- 复审建议：重点核对 A2 的 `max-tokens` 收尾与“无输出仍报错”、B1 的取消优先不影响未取消场景、dump 上限与权限、E1 的预算扣减与共享刷新不被中止。可新增 `REVIEW-009.md`。