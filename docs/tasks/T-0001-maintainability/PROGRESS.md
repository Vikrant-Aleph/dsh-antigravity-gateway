# T-0001 · 进度与证据

截至 2026-11-28（UTC+08:00），当前授权为 Phase 2 的 `W-004`～`W-005`。有效规格、方案与审批状态见 [TASK](TASK.md)。任务定义、依赖、验收和回滚只维护于 [PLAN-001](PLAN-001.md#3-文件对照与分段任务)。

## 证据快照

- 工作区：当前仓库根目录，唯一登记的主 worktree；`main` 跟踪本地 `origin/main` 引用（未 fetch，不能代表远端现状）。HEAD `0228d1a384b637fcce0a4593ad4f9c727ab00af9`；本地 `v0.2.0` 标签指向同一提交；无 staged 改动。审计的是 HEAD 加下列原有工作区内容，**不是只审计标签**。
- 已修改跟踪文件 20 个（原始 `git diff --stat`：`+775/-165`）：[CHANGELOG](../../../CHANGELOG.md)、[README 中文](../../../README.md)、[README 英文](../../../README.us.md)、[TECHNICAL 中文](../../../TECHNICAL.md)、[TECHNICAL 英文](../../../TECHNICAL.us.md)、[client](../../../client.js)、旧任务 [FIXES](../../refactoring/FIXES.md) 与 [PROGRESS](../../refactoring/PROGRESS.md)、[catalog](../../../src/core/catalog.ts)、[account-service](../../../src/dsh/account-service.ts)、[adapter](../../../src/dsh/adapter.ts)、[config](../../../src/dsh/config.ts)、[index](../../../src/index.ts)、[catalog-parser](../../../src/protocol/catalog-parser.ts)、[rpc-contracts](../../../src/shared/rpc-contracts.ts)，以及 [account-service 测试](../../../tests/account-service.test.mjs)、[adapter 测试](../../../tests/adapter.test.mjs)、[catalog 测试](../../../tests/catalog.test.mjs)、[client-contract 测试](../../../tests/client-contract.test.mjs)、[index 测试](../../../tests/index.test.mjs)。原有未跟踪：[根目录 TASK](../../../TASK.md)、[REVIEW-01](../../refactoring/REVIEW-01.md)、[REVIEW-02](../../refactoring/REVIEW-02.md)。
- 上述 23 个文件的复核指纹：`083be0972b203f41835028f3dd2b55f4e055394a`。从仓库根目录用下面的 PowerShell 命令生成，排除此轮新建的任务文档；只读取内容并输出摘要，不披露用户差异内容。

```powershell
$files = @(git diff --name-only HEAD) + @(git ls-files --others --exclude-standard | Where-Object { $_ -notlike 'docs/tasks/*' })
$files = @($files | Sort-Object -Unique)
$files | ForEach-Object { "$_ $((Get-FileHash -Algorithm SHA256 -LiteralPath $_).Hash)" } | git hash-object --stdin
```

- 环境：Windows x64，Node `24.18.0`，npm `11.16.0`，Git `2.51.1.windows.1`，PowerShell `5.1`，本地已装 TypeScript `5.9.3`、undici `7.30.2`；DSH Desktop CLI manifest `0.2.2-rc.5`，未查询或更改已运行 profile。原有忽略的依赖与生成目录不重装、不清理、不覆盖。Phase 0/1 取证时局部任务为 `FIXED_PENDING_REVIEW`；后来用户确认归档，见[工作区交接](#工作区交接)。本任务的并行只读审计不替它完成独立复审。

## 本轮验证

| 检查 | 结果与边界 |
|---|---|
| `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`，随后 `node node_modules/typescript/bin/tsc -p tsconfig.client.json --noEmit` | 均退出 0，无 TS 诊断。只读 PowerShell 包装器有编码设置的 ConstrainedLanguage 提示，与 TS 无关。 |
| TypeScript 内存编译对照 | 退出 0；`readConfigFile → parseJsonConfigFileContent → createProgram → emit` 用写入回调比较现有输出字节；报告 0 diagnostics、120 个生成文件无差异。未执行会清除原产物的原地 `npm run build`。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | 退出 0，18 个测试文件、161 项通过，0 失败/取消/跳过/TODO；另以 `dot` reporter 重跑通过。复用已逐字节对照的生成物，仅伪端点/本机回环。沙箱使用无子进程测试隔离，不等于 CI 的默认隔离/全部矩阵。 |
| `node scripts/release-check.mjs --tag v0.2.0`；`git diff --check` | 退出 0；版本身份检查不是完整包验收。 |
| 包白名单 | npm 自带 `Arborist.loadActual()` + `npm-packlist(tree)` 从当前根目录计算：133 项；入口 JS/声明、客户端、patch、双语 locale、图标、详情与 README/CHANGELOG/许可证均在；任务、缓存、依赖目录 0 个进包。本次 `npm pack --dry-run --ignore-scripts --offline --logs-max=0` 退出 1，npm 未给具体原因；独立工作副本尝试未能在忽略目录下创建隔离子目录，未运行其构建/归档步骤。未改权限，未生成本轮 tgz，也未生成 checksum。 |
| 历史结果（不计为本轮） | [局部任务记录](../../../TASK.md#L20-L26) 记录 `npm run verify` 161 通过及实际打包成功。新产物、最低 Node、跨平台矩阵、真实 DSH Desktop 安装升级/卸载及 Google 未验证。禁止据此宣布最终产物通过、已发布或线上行为兼容。 |

Phase 0 复用已有回归测试，没有写测试：关键正常行为在已通过的离线套件中有断言，新增竞态/故障夹具由 `W-004` 和批准的修复项先建后改。本轮两条只读审计分支各自核对认证/传输与宿主/UI，主审计整合静态证据及独立复跑，不是后续对实施候选的独立审查。

## W 项状态

| ID | 状态 | 证据或下一条件 |
|---|---|---|
| W-001 | DONE | Git、环境、原有未提交改动及指纹已记录；不动其他任务。 |
| W-002 | DONE | 已执行安全的离线基线验证，行为矩阵见 [AUDIT-001](AUDIT-001.md#2-行为基线矩阵)；本轮新归档、真机与外部服务未验证，保留为候选验收项。 |
| W-003 | DONE | 已提交审计与计划供用户审批；交付仅任务记录。 |
| W-004 | DONE | [独立复审](REVIEW-002.md#L44-L50)确认离线验收通过，既有特征测试保留。 |
| W-005 | DONE | [REVIEW-003](REVIEW-003.md#L7-L20) 独立复审通过，R-004 关闭。 |
| W-006 | FIXED_PENDING_REVIEW | 凭据双写/删除确认语义与登录会话归属；见 [IMPLEMENTATION-004 §2](IMPLEMENTATION-004.md#2-实际修改)。 |
| W-007 | DONE | SSE 归类、`[DONE]`、OAuth 正文边界、正文总预算（A2）与取消优先（B1）均已交付并复核。 |
| W-008 | FIXED_PENDING_REVIEW | 偏好写盘失败可见 + CAS 严格化 + 切换时读取偏好。 |
| W-009 | DONE | [REVIEW-008](REVIEW-008.md) 通过：严格家族、账号代次、旧响应丢弃、模型页不旁路、R-011 关闭。见 [IMPLEMENTATION-005](IMPLEMENTATION-005.md)。 |
| W-010 | DONE | 传输关闭/卸载取消、日志单文件、命令动态策略，以及 dump 边界（D2）与端到端预算（E1）已交付。 |
| W-011 | FIXED_PENDING_REVIEW | CI Node 20 通道、release-check 白名单、双语文档与 AGENTS 约束；本地已核对。 |
| W-012 | DONE | 隔离构建、218 项离线用例、实包 141 项 / 204925 字节 / SHA-256 `ade6a725…` 与校验和。 |
| W-013 | DONE | [REVIEW-006](REVIEW-006.md)、[REVIEW-008](REVIEW-008.md)、[REVIEW-009](REVIEW-009.md)、[REVIEW-011](REVIEW-011.md) 均判定通过；无最终发布动作。 |

## 最终门禁（2026-11-29）

| 检查 | 结果 |
|---|---|
| `npm run verify`（本会话，默认测试隔离） | 退出 0；类型检查、构建与 **211/211** 离线用例通过。此前会话受限沙箱的 `spawn EPERM` 不再适用；独立复审者同样实测退出 0。 |
| `scripts/release-check.mjs --tag v0.2.0 --archive-dir` | 独立复审环境退出 0（本会话此前受限环境不可用）。 |
| 实包 | 141 项、199933 字节、SHA-256 `e7c2f70b6c8fe4efb843a09768a3982dc80e26e638008c45b0b9a49c7f3cf86a`，checksum 与解包入口通过。 |
| 候选指纹 | 代码身份 29 路径 `9b375889…`（绑定依据）；含文档摘要随记录更新，归档时实测。 |
| 真实 DSH 安装/升级/回滚（隔离 DSH_HOME） | 安装 0.2.0 退出 0；升级 0.2.1-agwtest 退出 0 且标记文件出现；回滚 0.2.0 退出 0 且标记消失；`--dump-config` 退出 0 且包含插件条目。临时环境已清理。 |

## 归档（2026-11-29）

| 项 | 结果 |
|---|---|
| 提交与推送 | `5febb87`、`0b36a46`、`8847b58`、`b71fad0`、`96f0084`、`cc2e823` 已推送到 `main` |
| CI 矩阵 | `96f0084` 与 `cc2e823` 上 Node 20/22/24 × Ubuntu/Windows **6/6 success** |
| 发布 | `v0.2.2` Release 已创建；归档 141 项、SHA-256 `7b06df0b…` 与 `SHA256SUMS` 一致，已下载复核 |
| 人工验证 | 维护者 2026-11-29 确认完成 Google 上游实测与真实 GUI 交互/主题验证，并同意归档；仓库内不含该证据文件 |
| 本地门禁 | `npm run verify` 退出 0，Node 20/22/24 均为 **221/221** |

任务目录自此冻结，不再续写。新需求按 [任务索引](../INDEX.md) 另立任务。

## 工作区交接

Phase 0/1 交付时只新增任务索引和五份任务文档；已核对本地链接和打包排除，交付当时原有 23 个文件指纹前后一致。上面的指纹是归档决定前的历史快照。

2026-11-28，用户确认 [5h／自动轮切局部修复](../../../TASK.md) 已完成并同意归档，代码原样保留。该决定不等于批准 [PLAN-001](PLAN-001.md) 或 `W-004`～`W-005`，也未授权提交、切换工作区或产生新候选。局部任务仍在当前工作区未提交；跨工作区交接前须重新核对基线。

## Phase 2 实施基线

2026-11-28，用户指示开始实施。采用当前唯一 worktree（`main` / `0228d1a384b637fcce0a4593ad4f9c727ab00af9`）及现有未提交工作作为基线，不迁移或暂存。启动前 `git diff --check` 通过。按上面相同的内容指纹算法（SHA256 逐文件、按路径排序、`git hash-object --stdin` 汇总），当时 29 个 modified/untracked 路径含文档的摘要为 `8e9b5b5bd4b75adcf366c671acb744b4b86b9cb4`，其中 `src/`、`tests/` 和 `client.js` 的 13 个非文档路径为 `597eda72cd7d47ae3819b8ded47c5e5c2fef6735`。不把既有更改计入 Phase 2 实现。未批准 Phase 3 的行为变化。

## Phase 2 审查修复交接

[REVIEW-001](REVIEW-001.md) 的 5 项均核实并在原批准范围内处理。门禁缺口 R-001 和 R-004 导致对首次交付递增报告；[IMPLEMENTATION-001](IMPLEMENTATION-001.md) 和原审查不改。[FIXES](FIXES.md) 统一维护逐项证据与 `FIXED_PENDING_REVIEW`，此处不重复判定。新候选在隔离副本完成类型检查、编译、177 项离线用例与真实打包；默认进程隔离因 `spawn EPERM` 不可用，详见 [IMPLEMENTATION-002](IMPLEMENTATION-002.md#3-验证结果)。复审需使用原 worktree 或核对候选摘要后做隔离复现，不从 `v0.2.0` 标签或旧缓存构建。已将台账、重交付报告及上述候选指纹交给未参与实现的独立复审 Agent；交接不等于通过。

[REVIEW-002](REVIEW-002.md#L53-L70) 仅保留 R-004。本轮恢复 HTTP 响应交接时序；新旧候选及单层对照、回归、实包证据见 [FIXES](FIXES.md#review-002-后的-r-004-修订) 和 [IMPLEMENTATION-003](IMPLEMENTATION-003.md)。2026-11-29 已按新候选摘要向未参与实现的独立复审 Agent 交接，当时状态为 `FIXED_PENDING_REVIEW`。[REVIEW-003](REVIEW-003.md) 已对同一候选确认 Phase 2 通过并关闭 R-004，报告原样归档；现等待下一阶段批准，工作区边界与 Phase 3 授权不变。