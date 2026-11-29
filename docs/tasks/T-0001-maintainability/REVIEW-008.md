# T-0001 · REVIEW-008 · W-009 / R-011 复验

**结论：通过。** R-011 已关闭；W-009 的严格家族、切换/登出/导入/强制刷新代次、旧响应丢弃、已知账号不匹配不发布、模型页不旁路，以及既有 5h/RPC/注销回归均通过。含文档的交接指纹与本次实际快照存在一处非代码差异（见 §1），不影响 29 路径代码身份与本次行为结论；最终归档前应同步该文档摘要。

2026-11-29（UTC+08:00）。审查者未参与实现。候选自交接起冻结；本轮只读工作区与台账，未修改源码、测试或历史报告。

## 1. 候选与核对

- 唯一登记工作区，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空，未提交。按 [PROGRESS](PROGRESS.md#证据快照) 算法独立重算：
  - `src/`、`tests/`、`client.js` 的 29 个差异路径：`888d15ea40fba5affa74864617b8ef0f354e660c`，与交接一致；
  - 含文档的 62 个差异路径（本报告新增前）：`95feb32fb61d96d308c17941d80a01d54720da82`，与交接的 `b70eb3d…` 不一致。交接所述 62 路径计数和 29 路径代码身份均正确，差异只在文档字节；请以实际含文档摘要重算或说明最后一次文档同步。
- 隔离副本逐文件 SHA-256 与工作区一致（含包白名单文件）；编译、测试、打包均在隔离副本执行。`REVIEW-007` 原样保留，只绑定先前的 `afe74116…`。
- 本轮独立夹具覆盖：R-011 首次状态、切换/导入/登出/强制刷新、逆序、AUTH 清空、异账号响应、模型页、严格家族与协议回退。测试使用合成数据，不访问真实 Google 或凭据。

## 2. R-011 关闭

修复位于 [AccountPanel.load](../../../client.js#L770-L790)：状态更新后同时比较：

- 前后状态的活动账号 id；以及
- 已发布报表的 `activeAccount.id` 与 `nextId`。

不一致时 `clearSharedQuota()` 并重新拉取。独立复现：`sharedQuotaState.status` 仍为空时预热 A 报表（5h 87%）；后端在首次状态前切到 B；AccountPanel 首次取得 B 后，徽标先变为 `5h | --`，随后 B 报表到达并显示 B 的数字。当前候选实测通过（旧 A 的 87% 不再出现）。

**负对照**：在隔离副本仅把 `reportMismatch` 强制为 `false`，同一 R-011 夹具立即转红（退出 1，输出 `5h | 87%`）；恢复后重新构建，10/10 夹具通过。候选新增 [client-contract.test.mjs](../../../tests/client-contract.test.mjs#L858-L872) 也覆盖了该路径。

## 3. W-009 其余项复验

- **严格家族**：协议 [selectQuotaForModel](../../../src/protocol/catalog-parser.ts#L271-L313) 与浏览器 [selectCompactQuota](../../../client.js#L574-L612) 都不借用唯一异族/未标注桶；匹配家族的真实 0% 仍显示；协议模型自身 `remainingFactor` 回退保留，徽标不读取。
- **代次与切号**：切号、导入、登出成功后立即清空；强制刷新推进代次；切号/导入/登出后的旧成功不复活；强制刷新慢响应不覆盖快响应；已知活动账号与响应 `activeAccount.id` 不一致时不发布。
- **模型页**：[ModelsPanel](../../../client.js#L946-L969) 只镜像共享状态实际接受的对象；错误经共享清理，不再本地旁路发布。瞬断保留同账号缓存是既有行为，不构成旁路。
- **回归**：全量 **213/213** 通过，既有 5h 恒定额度、RPC 契约、注销清空与挂起用例保持通过。

## 4. 门禁与独立复跑

环境：Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`；隔离副本、离线 npm、合成数据／本机回环。

| 检查 | 结果 |
|---|---|
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`clean.mjs` + `tsc -p tsconfig.json` | 均退出 0。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | **213/213 通过**，0 失败/取消/跳过/TODO。 |
| 独立 W-009 审查夹具（含 R-011） | **10/10 通过**。 |
| `npm run verify` | 退出 **0**，类型检查、构建和 213 项测试全部通过。 |
| `npm pack --offline`（执行 prepack） | **141 项、201514 字节**，SHA-256 `3c1018eb93aa9c17bc6956bcea18fde747d9b24aafa8d680626028526a5a3737`；与交接一致。 |
| `release-check --archive-dir`；checksum 生成与 `--verify` | 均退出 0；无 `spawn EPERM`。 |
| 解包入口 | 包名导入 `apply` 可加载、旧别名相同；`lib/core/{credential-file,login-listener}.js` 均以 `ERR_PACKAGE_PATH_NOT_EXPORTED` 拒绝；任务、源码、测试、脚本、依赖目录均不在包内。 |

## 5. 结论与边界

- R-011 已关闭，未发现新的 W-009 行为回归；W-009 在本候选上通过。
- 唯一非代码事项是含文档快照摘要的实际值 `95feb32f…` 与交接 `b70eb3d…` 不一致；29 路径代码身份完全一致，建议在最终归档前重新同步含文档摘要。`REPORT-001` 中 W-009 待复审及旧候选数字属于上一轮验收记录，不据此改写。
- 真实 DSH 安装/升级、Google 上游、跨平台 CI 未执行；本报告不构成发布授权。

本报告只新增审查记录，不修改源码、测试、台账、状态或历史报告。