# dsh-antigravity-gateway 独立代码审查与验收报告（REVIEW-02）

> **审查对象**：[TASK.md](../../TASK.md)（局部任务：5h 恒定额度展示与自动轮切默认关闭）  
> **审查轮次**：Round 1（针对 `TASK.md` 增量变更的首次独立只读审查）  
> **对应任务文档**：[TASK.md](../../TASK.md)（轻量单文件任务记录；本任务无独立编号 `SPEC-00N.md` / `PLAN-00N.md` / `IMPLEMENTATION-00N.md`，以 `TASK.md` 为基线对照源码核实）  
> **基线与候选状态**：`main` @ `0228d1a`（`tag: v0.2.0` / `origin/main`）工作区未提交改动（工作区路径 `D:\project\dsh-antigravity-gateway`，变更范围共 20 个已修改文件 `+756 / -165` 行 + 未跟踪 `TASK.md` / `REVIEW-01.md`）  
> **历史审查记录**：前序工作区优化及自动切换开关审查保留于 [REVIEW-01.md](REVIEW-01.md)，`v0.2.0` 发布审查保留于 [REVIEW.md](REVIEW.md)。  
> **审查时间**：2026-11-28

---

## 1. 验收结论

- **结论**：**通过（Pass）**。
- **通过理由**：
  1. **5h 恒定额度展示修复彻底且前后一致**：[src/protocol/catalog-parser.ts:301-309](../../src/protocol/catalog-parser.ts#L301-L309) 的 `selectQuotaForModel` 与 [client.js:611-619, 1178](../../client.js#L611-L619) 的 `selectCompactQuota` / `ComposerQuotaBadge` 均已去除 `Math.min(matchedBucket.remainingFraction, modelDetail.remainingFraction)` 钳位；`selectCompactQuota` 已移除 `window: 'model'` 单模型回退，使聊天框指示器严格只展示所属家族 `5h` 池余量（`5h | XX%`）或无 `5h` 池时展示 `5h | --`，不再被更低的每周/单模型额度下拉或替换为 `quota | XX%`。
  2. **自动轮切默认关闭与封号风险提示完整对齐**：[src/dsh/config.ts:33](../../src/dsh/config.ts#L33)、[src/dsh/account-service.ts:80](../../src/dsh/account-service.ts#L80)、[src/dsh/adapter.ts:178](../../src/dsh/adapter.ts#L178) 与 [client.js:784](../../client.js#L784) 均统一将 `autoSwitchAccount` 默认值收敛为 `false`（保留既有 `preferences.json` 持久化优先兼容）；[client.js:76-78, 166-168, 372, 837-841](../../client.js#L837-L841) 在自动切换开关说明下渲染双语 `autoSwitchWarning` 琥珀色提示行（`.agw-setting-warn` 使用宿主主题 token `--dsw-alias-state-warn-primary`）。
  3. **独立验证全绿**：在当前工作区独立执行 `npm run verify`（`typecheck:ts` + `typecheck:client` + `build` + **18 文件 / 161 项离线测试**，耗时 `575.7ms`）、`npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .`（`193.2 kB` / 133 文件 `.tgz`，`TASK.md` 与 `REVIEW-*.md` 均未打入发行包，校验后已清理临时 `.tgz`），以及 `client.js` 中英文词典对齐（`0` 缺失）与全仓 Markdown 断链扫描（`0` 断链）全部通过。
  4. **未发现 P0、P1 或 P2 缺陷**，仅记录 **1 项 P3 可选单测补充建议**（`R3-001`）。

---

## 2. 实际验证记录

| 验证项 | 执行命令 | 实际结果 | 备注 |
|---|---|---|---|
| **TypeScript & Client 类型检查** | `npm run typecheck` | **PASS (`exit 0`)** | `tsconfig.json` 与 `tsconfig.client.json`（`checkJs` + `strict`）零报错 |
| **清理并编译** | `npm run build` | **PASS (`exit 0`)** | `scripts/clean.mjs` + `tsc -p tsconfig.json` |
| **全量离线测试** | `npm run verify` | **PASS (`exit 0`)** | **18 文件 / 161 用例全部通过**（`575.7ms`），含 `selectQuotaForModel`、`AccountService` 默认 `false`、`Config` 默认 `false`、`ComposerQuotaBadge` `5h \| 87%` / `5h \| --` 与 `autoSwitchWarning` 断言 |
| **本地打包与身份校验** | `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .` | **PASS (`exit 0`)** | 产出 `193.2 kB` / 133 文件 `.tgz`，`TASK.md` 与 `docs/refactoring/*` 均未进入包内，临时 `.tgz` 已清理 |
| **词典与链接静态检查** | Node 脚本检查 `client.js` 与全仓 `.md` | **PASS（0 缺失 / 0 断链）** | `en`/`zh` 键完全对齐；`TASK.md`、`CHANGELOG.md`、`README*.md`、`TECHNICAL*.md` 链接均有效 |

---

## 3. 验收矩阵

| 审查维度 | 结论 | 实证摘要 |
|---|---|---|
| **目标 1：5h 恒定额度展示** | **通过** | `selectQuotaForModel` 与 `selectCompactQuota` 均移除 `Math.min` 钳位；`selectCompactQuota` 移除 `window: 'model'` 回退；`ComposerQuotaBadge` 固定渲染 `5h \| XX%` 或 `5h \| --`。`tests/catalog.test.mjs` 与 `tests/client-contract.test.mjs` 均构造了低于 `5h` 的单模型余量（`0.30` / `0.42`）及无 `5h` 池模型（`custom-model` `0.65`）验证回归。 |
| **目标 2：自动轮切默认关闭与风险提示** | **通过** | `Config`、`AccountService`、`AntigravityGatewayAdapter` 与 `client.js` `autoSwitchOn` 四层默认值均统一为 `false`；`AccountPanel` 渲染 `autoSwitchWarning` 双语风险提示；`preferences.json` 既有持久化开关继续生效，不破坏老配置。 |
| **架构与依赖隔离** | **通过** | `tests/architecture.test.mjs` 通过，严守 `shared ← protocol ← core ← dsh ← index` 单向边界，`selectQuotaForModel` 仍保持纯协议层零 I/O。 |
| **文档与变更记录一致性** | **通过** | [CHANGELOG.md](../../CHANGELOG.md) `[Unreleased]`、[README.md](../../README.md)、[README.us.md](../../README.us.md)、[TECHNICAL.md](../../TECHNICAL.md) 与 [TECHNICAL.us.md](../../TECHNICAL.us.md) 已同步 `autoSwitchAccount: false` 默认值、封号风险说明及恒定 `5h` 语义，与真实源码和 `161` 测试数一致；[TASK.md](../../TASK.md) 所记范围与实测相符。 |

---

## 4. 发现清单

> 本轮审查**未发现 P0、P1 或 P2 缺陷**，仅记录 1 项可选改进建议：

### [R3-001] `tests/adapter.test.mjs` 缺少省略 `autoSwitchAccount` 选项时默认关闭故障转移的直接单测
- **严重级别**：**P3**
- **代码位置**：
  - [src/dsh/adapter.ts:178](../../src/dsh/adapter.ts#L178)（`const autoSwitch = this.options.getAutoSwitchAccount?.() ?? this.options.autoSwitchAccount ?? false`）
  - [tests/adapter.test.mjs:748-830](../../tests/adapter.test.mjs#L748-L830)
- **触发条件**：在代码外部直接实例化 `new AntigravityGatewayAdapter({ ... })` 且既不传 `autoSwitchAccount` 也不传 `getAutoSwitchAccount` 时遇到 429。
- **实际或推导结果**：源码走读 `?? false` 兜底正确，且 `tests/index.test.mjs` 与 `tests/account-service.test.mjs` 已验证 `Config` 与 `AccountService` 默认 `false`、`tests/adapter.test.mjs:806-830` 验证了 `getAutoSwitchAccount: () => false` 不切号；但 `tests/adapter.test.mjs` 尚未单独覆盖两者均省略时的 `Adapter` 默认行为。
- **预期行为**：补充 1 条省略 `autoSwitchAccount`/`getAutoSwitchAccount` 的 `429` 不切号断言（可选增强，不阻断验收）。
- **最小修复建议**：在 [tests/adapter.test.mjs](../../tests/adapter.test.mjs) 第 5 段后顺手验证省略选项的 `AntigravityGatewayAdapter` 在 429 时直接返回 `RATE_LIMIT` 且 `activeAccountId` 不变。
- **复验方法**：运行 `npm test` 验证通过。

---

## 5. 未验证事项与剩余风险

1. **真实 DSH Desktop 与 Google 上游行为（未执行）**：
   - `ComposerQuotaBadge` 在真实 Google 上游返回「5h 高于 weekly」时的实时刷新表现；
   - `.agw-setting-warn`（`--dsw-alias-state-warn-primary`）在真实 DSH Desktop 亮/暗主题下的对比度与换行排版；
   - 全新安装下 `autoSwitchAccount` 默认关闭且多账号 429 不自动切号的端到端交互。
2. **既有 `preferences.json` 兼容行为**：此前曾通过设置界面手动打开过开关并生成 `{ "autoSwitchAccount": true }` `preferences.json` 的本地环境，升级后仍会保留用户已保存的 `true` 设置（符合 `AccountService` 持久化优先设计，详见 [TASK.md §4](../../TASK.md#L26)）。
3. **npm 发布状态（待确认）** & **工作区状态**：`README*.md` 新增的 npm 在线安装说明在离线环境中未联网核验；当前工作区含 `TASK.md` 与 20 个已修改文件尚未提交（`git commit` / `git push` 需按维护流程另行决策）。
