# dsh-antigravity-gateway 独立代码审查与验收报告（REVIEW-01）

## 复审更新（Round 4 — 对 `R2-001` 修复与台账状态的独立验收）

> **复审角色**：独立代码审查者（只读审查，未修改业务源码）  
> **复审对象**：`main` @ `0228d1a` 工作区新增的 `R2-001` 测试与过程台账变更（[tests/client-contract.test.mjs](../../tests/client-contract.test.mjs#L459-L485)、[docs/refactoring/FIXES.md](FIXES.md#L13-L18)、[docs/refactoring/PROGRESS.md](PROGRESS.md#L4-L72)）  
> **复审时间**：2026-11-26  
> **历史记录保留**：前序 Round 3、Round 2 与 Round 1 审查原文完整保留于下方。

### 复审结论

- **最终结论**：**通过（Pass）**。
- **通过理由**：
  1. **`R2-001`（P3）已真正解决**：[tests/client-contract.test.mjs:324-331, 469-484](../../tests/client-contract.test.mjs#L469-L484) 通过 `fakeRpc` 注入一次性失败开关，真实验证了 `auto-switch` 返回 `bad-request` 时界面展示错误文案并在 `load(true)` 后维持服务端真实状态（`aria-checked=false`），以及从 `false → true` 回切发送 `{ enabled: true }` 并恢复 `aria-checked=true`（非空壳断言，移除 `load(true)` 或失败渲染即会触发失败）。
  2. **台账与状态记录一致**：[FIXES.md](FIXES.md#L13-L18) 已建立第五轮 `R2-001` 独立台账（准确标为「已修复待复审」），[PROGRESS.md](PROGRESS.md#L4-L72) 准确同步了 `18 文件 / 161 项` 离线测试与打包验证事实。
  3. **独立验证全绿**：`npm run verify`（`tsc` + `checkJs` + `build` + **18 文件 / 161 项离线测试**，耗时 `594.3ms`）与 `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .`（产出 `192.6 kB` / 133 文件 `.tgz`，校验后已清理临时 `.tgz`）全部通过。
  4. **未发现新缺陷**，仅记录 1 条极轻微的过程表格注记（[FIXES.md:25](FIXES.md#L25) 中 `R1-001` 的状态列仍沿用 Round 1 的「已修复待复审」，而 `FIXES.md:7` 与 `PROGRESS.md:62` 已写明 `R1-001`~`R1-003` 在 Round 2 复审通过，不影响任何验收门禁）。

### 复审验证矩阵

| 核查项目 | 核查位置 | 复审结论 | 实证摘要 |
|---|---|---|---|
| **`R2-001` 契约测试** | [tests/client-contract.test.mjs:324-331, 459-485](../../tests/client-contract.test.mjs#L459-L485) | **通过** | 完整覆盖 `true → false`、一次性 RPC 失败回滚保持 `aria-checked=false` 与错误展示、`false → true` 回切恢复。 |
| **`FIXES.md` 与 `PROGRESS.md`** | [docs/refactoring/FIXES.md](FIXES.md)、[docs/refactoring/PROGRESS.md](PROGRESS.md) | **通过** | 准确区分已复审项与待复审项，验证命令、时间戳与 `161` 测试数同实跑一致。 |
| **全量门禁与打包** | `npm run verify` + `npm run pack:local` + `release-check.mjs --tag v0.2.0 --archive-dir .` | **通过** | 161/161 测试通过（`594.3ms`）；`.tgz` 含 133 个白名单文件，无临时文件或开发目录残留。 |

### 未验证事项与剩余风险（沿用外部边界）

1. **真实 DSH Desktop 视觉与上游端到端**：开关控件在真实 DSH Desktop 亮/暗主题下的视觉效果，以及真实 Google 上游阻塞与切号链路仍需真机人工确认。
2. **npm 在线发布状态（待确认）**：`README*.md` 新增的 npm / `plugin_manager` 在线安装指南在离线审查中未联网核验。
3. **未提交工作区**：当前改动尚未执行 `git commit` / `git push`（若后续以新版本发布，需同步把 `CHANGELOG.md` 的 `## [Unreleased]` 归档至对应新版本）。

---

## 增量验收（Round 3 — 设置界面自动切换按钮独立审查）

> **审查角色**：独立代码审查者（只读审查，未修改业务源码）  
> **审查范围**：`main` @ `0228d1a` 工作区围绕「设置界面额度耗尽自动切换开关（`auto-switch`）」的新增与关联变更（涉及 [src/shared/rpc-contracts.ts](../../src/shared/rpc-contracts.ts)、[src/dsh/account-service.ts](../../src/dsh/account-service.ts)、[src/dsh/adapter.ts](../../src/dsh/adapter.ts)、[src/index.ts](../../src/index.ts)、[client.js](../../client.js)、[CHANGELOG.md](../../CHANGELOG.md)、[TECHNICAL.md](../../TECHNICAL.md)、[TECHNICAL.us.md](../../TECHNICAL.us.md)、[README.md](../../README.md)、[README.us.md](../../README.us.md) 及 `tests/{account-service,adapter,client-contract}.test.mjs`）  
> **审查时间**：2026-11-26  
> **历史记录保留**：前两轮针对超时预算与文档修复的审查原文完整保留于下方。

### 1. 验收结论

- **结论**：**通过（Pass）**。
- **通过理由**：
  1. **前后端契约、运行时生效与持久化闭环**：`ACCOUNT_ENDPOINTS` 新增 `'auto-switch'`，由 `registerAccountAccess` 统一挂载 `127.0.0.1` loopback 守卫；`AccountService.setAutoSwitch()` 严格校验布尔入参并通过 `writeFileAtomicSync` 原子持久化到凭据同目录 `preferences.json`（保留其余字段且写盘异常降级不崩）；`src/index.ts` 将 `getAutoSwitchAccount: () => account.getAutoSwitchAccount()` 注入 `AntigravityGatewayAdapter`，实现零重启即时生效并同步反馈给 `/agw status`。
  2. **前端 UI 与无障碍实现合规**：[client.js](../../client.js#L845-L860) 在 `AccountPanel` 渲染标准 `role="switch"`、`aria-checked`、`aria-label` 与 `disabled: busy !== '' || blocked` 防重入开关，使用 DSH 主题 token（含 fallback），中英文案键 100% 对等，未引入多余依赖或破坏 `apply()` 永不抛异常原则。
  3. **独立验证全绿**：`npm run verify`（`tsc` + `checkJs` + `build` + **18 文件 / 161 项离线测试**，耗时 `618.1ms`）、`npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .`（`192.6 kB` / 133 文件 `.tgz`，已清理临时 `.tgz`）及全仓 Markdown 断链扫描（`0` 断链）全部通过。
  4. **未发现 P0、P1 或 P2 缺陷**，仅记录 **1 项 P3 可选测试补充建议**（`R2-001`）。

### 2. 独立验证记录（实测证据）

| 验证项 | 执行命令 | 实际结果 | 备注 |
|---|---|---|---|
| **类型检查** | `npm run typecheck` | **PASS (`exit 0`)** | 覆盖 `tsconfig.json` 与 `tsconfig.client.json`（`checkJs` + `strict`） |
| **清理并编译** | `npm run build` | **PASS (`exit 0`)** | `scripts/clean.mjs` + `tsc -p tsconfig.json` |
| **全量离线测试** | `npm run verify` | **PASS (`exit 0`)** | **18 文件 / 161 用例全部通过**（`618.1ms`），含 `auto-switch` RPC/持久化、动态 `getAutoSwitchAccount` 与前端 `role="switch"` 交互断言 |
| **本地打包与身份校验** | `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .` | **PASS (`exit 0`)** | 产出 `192.6 kB` / 133 文件 `.tgz`，不含 `.npm-cache/`、`node_modules/`、`docs/refactoring/`、`docs/features/` 与测试源码；已清理临时 `.tgz` |
| **词典与链接扫描** | 脚本校验 `client.js` 与全部 `.md` | **PASS（0 缺失 / 0 断链）** | `en`/`zh` 键完全对等；`CHANGELOG.md` `[Unreleased]`、`README*.md`、`TECHNICAL*.md` 均已同步为 `161` |

### 3. 验收矩阵

| 审查维度 | 结论 | 实证摘要 |
|---|---|---|
| **需求与功能完整性** | **通过** | 设置页「账号」tab 渲染开关按钮，点击调用 `/api/antigravity-gateway-account/auto-switch` 更新内存与 `preferences.json`，立即影响 `AntigravityGatewayAdapter.stream()` 故障转移与 `status()`/`/agw status` 展示；未手动切换前遵循 `Config.autoSwitchAccount` 默认值。 |
| **架构与依赖边界** | **通过** | `src/shared/rpc-contracts.ts` 定义端点、`src/dsh/account-service.ts` 持有持久化与状态、`src/dsh/adapter.ts` 通过 `getAutoSwitchAccount` 回调解耦读取、`tests/architecture.test.mjs` 通过。 |
| **安全性、并发与容错** | **通过** | `auto-switch` 复用 `rpc.ts` 动态 loopback 守卫与方法校验；`setAutoSwitch` 对非布尔入参抛 `RpcBadRequestError`（`bad-request`）；`preferences.json` 采用 `writeFileAtomicSync` 写盘且损坏/只读时安全降级；按钮绑定 `busy !== ''` 防止重复连点。 |
| **测试覆盖与文档同步** | **通过** | 新增 3 处关键测试覆盖后端校验+重启恢复、Adapter 动态关闭故障转移及前端开关点击与状态翻转；文档与 `161` 测试数完全对齐。 |

### 4. 发现清单

> 本轮围绕「设置界面自动切换按钮」**未发现 P0、P1 或 P2 缺陷**，仅记录 1 项可选改进建议：

#### [R2-001] 前端契约测试尚未覆盖 `auto-switch` 开关回切（`false → true`）及服务端返回错误时的状态回滚
- **严重级别**：**P3**
- **代码位置**：
  - [client.js:726-745, 849-860](../../client.js#L849-L860)
  - [tests/client-contract.test.mjs:454-462](../../tests/client-contract.test.mjs#L454-L462)
- **触发条件**：当 `auto-switch` RPC 返回错误（如老宿主尚未注册该路由报 404，或返回 `bad-request`）后，验证开关保持真实后端状态并展示错误提示；以及从 `false` 切回 `true` 发送 `{ enabled: true }`。
- **实际或推导结果**：从源码走读看，`act()` 在 `!result.ok` 时设置 `error` 并在随后执行 `await load(true)` 重新同步服务端 `status`，逻辑正确；但 `tests/client-contract.test.mjs` 目前仅断言了 `true → false` 成功路径。
- **预期行为**：补充回切与失败恢复断言可使契约测试更完整（可选改进，不阻断验收）。
- **最小修复建议**：在 [tests/client-contract.test.mjs](../../tests/client-contract.test.mjs) 补充一次 `false → true` 点击及一次失败响应断言。
- **复验方法**：运行 `npm test` 验证通过。

### 5. 未验证事项与剩余风险

1. **真实 DSH Desktop UI 渲染与主题视觉（未执行）**：`.agw-setting-row` 与 `.agw-switch` 在实际 DSH Desktop 亮/暗主题与不同窗口宽度下的视觉表现未在真机打开界面验证；另在旧宿主升级未重启时点击该按钮会报错提示（不会崩溃）。
2. **YAML 配置与 `preferences.json` 优先级提示**：一旦用户在 UI 手动切换开关写入 `preferences.json` 后，后续即使修改插件 YAML 配置中的 `autoSwitchAccount`，仍以 `preferences.json` 为准（已在 [TECHNICAL.md](../../TECHNICAL.md#L357) 与 [TECHNICAL.us.md](../../TECHNICAL.us.md#L398) 明确说明）。
3. **npm 在线发布状态（沿用前轮待确认项）**：[README.md](../../README.md#L46-L56) 中新增的 npm / `plugin_manager` 在线安装说明在离线环境下未联网核验。

---

## 复审更新（Round 2 — 对 `REVIEW-01` 修复的独立验收）

> **复审角色**：独立代码审查者（只读审查，未修改业务源码）  
> **复审对象**：`main` @ `0228d1a` 工作区修复后的 11 个已修改文件（`+452 / -102` 行，针对首轮 `R1-001`~`R1-003`）  
> **复审时间**：2026-11-26  
> **历史首轮记录**：首轮审查原文完整保留于下方第 1–6 节。

### 复审结论

- **最终结论**：**通过（Pass）**。
- **通过理由**：
  1. 首轮阻塞项 **`R1-001`（P1）** 及 **`R1-002`（P2）**、**`R1-003`（P3）** 均已核实**针对根因彻底修复**，未引入新缺陷、功能退化、安全风险或多余抽象。
  2. 独立复跑 `npm run verify`（`typecheck:ts` + `typecheck:client` + `build` + `node --test "tests/*.test.mjs"`）：**18 个测试文件 / 160 项离线测试全部通过**（`643.0ms`）。
  3. 独立复跑 `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .`：**PASS**（生成 `190.8 kB` / 133 文件 `.tgz`，排除 `.npm-cache/`、`node_modules/`、`docs/refactoring/`、`docs/features/` 与测试代码；校验后已清理临时 `.tgz`）。
  4. 全仓 Markdown 链接扫描确认 **0 断链**。

### 复审验证矩阵与逐项核查

| 项目 | 真实代码与文档核查位置 | 复审结论 | 实证说明 |
|---|---|---|---|
| **时序预算对齐（`R1-001`）** | [src/core/catalog.ts:58-59, 113-117, 455-464, 557-600](../../src/core/catalog.ts#L58)、[client.js:46, 636-664](../../client.js#L46)、[tests/catalog.test.mjs:430-441](../../tests/catalog.test.mjs#L430)、[tests/client-contract.test.mjs:528-537](../../tests/client-contract.test.mjs#L528) | **通过** | `DEFAULT_PROBE_TIMEOUT_MS = 6_000`、`DEFAULT_PROBE_TOTAL_BUDGET_MS = 14_000`，`probeAvailableModels` / `probeQuotaSummary` 按 `deadline = Date.now() + this.probeTotalBudgetMs` 截断剩余尝试时长，`getAccountTier` 共用 `AbortSignal.timeout(probeTotalBudgetMs)`；`client.js` 使用 `MODELS_RPC_TIMEOUT_MS = 25_000`（严格大于后端 `14_000ms` 总预算，留有 `11s` 容错余量）。契约测试显式断言 `clientTimeoutMs > DEFAULT_PROBE_TOTAL_BUDGET_MS` 且 `DEFAULT_PROBE_TOTAL_BUDGET_MS >= DEFAULT_PROBE_TIMEOUT_MS * 2`。 |
| **文档与 `[Unreleased]` 划分（`R1-002`）** | [CHANGELOG.md:9-18](../../CHANGELOG.md#L9)、[README.md:166](../../README.md#L166)、[README.us.md:182](../../README.us.md#L182)、[TECHNICAL.md:448](../../TECHNICAL.md#L448)、[TECHNICAL.us.md:514](../../TECHNICAL.us.md#L514) | **通过** | 新增修复与 `README` 改写正确归入 `CHANGELOG.md` 的 `## [Unreleased]` 小节，已标记的 `## [0.2.0]` 历史小节保持原样未改；四份主文档与 `[Unreleased]` 均已同步为 **160** 项离线测试。 |
| **前端超时/新鲜度/缓存保留单测（`R1-003`）** | [tests/client-contract.test.mjs:59, 469-470, 528-660](../../tests/client-contract.test.mjs#L528) | **通过** | 通过可注入 `setTimeoutImpl`/`clearTimeoutImpl` 钩子确定性触发 `MODELS_RPC_TIMEOUT_MS` 回调，验证渲染 `requestTimedOut` 且解锁按钮；验证 15s 新鲜度窗口内跳过重复 `models` RPC（`calls === 1`）；验证 `AccountPanel` 与 `ModelsPanel` 遭遇临时 `TRANSPORT` 错误时保留已缓存状态与 `77%` 配额数据并显示错误提示。 |
| **历史过程记录注记（非阻塞）** | [docs/refactoring/PROGRESS.md:80-86](PROGRESS.md#L80) | **不阻塞** | `PROGRESS.md` 文末 `Next Actions` / `Handoff Notes` 仍保留早期 `refactor/modular-architecture` 合并提示文本，属既有历史记录，不影响代码、构建或发版。 |

### 未验证事项与剩余风险（外部边界）

1. **npm 在线发布状态（待确认）**：[README.md](../../README.md#L46-L56) 与 [README.us.md](../../README.us.md#L53-L63) 中新增的 npm / `plugin_manager` 在线安装方式声明包已发布至 npm；离线审查未访问公网 npm registry 验证该外部状态。
2. **真机 E2E（未执行）**：真实 **DSH Desktop** 中的 `ModelsPanel` 渲染、25s 超时兜底与真实 Google 上游超时降级未运行；当前工作区 11 个修改文件处于未提交状态，待维护者审阅提交（后续发版如切 `0.2.1` 时再按 `release-check.mjs` 升版本并归档 `[Unreleased]`）。

---

## 首轮审查记录（Round 1 — 历史存档）

> **审查角色**：独立代码审查者（只读审查，未修改业务源码）  
> **审查基准**：`main` @ `0228d1a`（`tag: v0.2.0` / `origin/main`）上的未提交工作区变更  
> **审查时间**：2026-11-26  
> **历史基线**：`v0.2.0` 发布前审查报告保留于 [REVIEW.md](REVIEW.md)（未修改）

---

## 1. 审查范围与基准

本轮审查针对 `main`（`0228d1a`）工作区中尚未提交的 6 个修改文件（`+233 / -81` 行），结合其调用方与技术文档进行独立核查：

- **运行与测试变更**：
  - [src/core/catalog.ts](../../src/core/catalog.ts)：新增 `DEFAULT_PROBE_TIMEOUT_MS = 10_000` 与 `CatalogOptions.probeTimeoutMs`；将 `getAvailabilityReport` 的目录/Tier/配额探测改为 `Promise.all` 并行；在 `postJson()` 内为每次端点请求挂载单次 `probeTimeoutMs` 超时。
  - [client.js](../../client.js)：新增 `loadingModels` / `requestTimedOut` 中英文案、`sharedQuotaState.status` 状态缓存、`ModelsPanel` 15 秒本地新鲜度缓存与加载占位卡片、`sharedQuotaState` 订阅同步，以及 `fetchModelsReport()` 15 秒前端 `Promise.race` 超时兜底。
  - [tests/catalog.test.mjs](../../tests/catalog.test.mjs)：新增 `probeTimeoutMs` 挂起超时与降级测试（总用例数由 158 增至 **159**）。
  - [tests/client-contract.test.mjs](../../tests/client-contract.test.mjs)：新增 `ModelsPanel` 冷启动挂起显示 `loadingModels` 占位测试。
- **文档变更**：
  - [README.md](../../README.md)、[README.us.md](../../README.us.md)：精简功能对比表描述，并在安装章节补充 npm 在线安装（方式一）与 DSH Agent `plugin_manager` 安装（方式二），共 4 种安装方式。

---

## 2. 独立验证记录（实测证据）

| 验证项 | 执行命令 | 实际结果 | 备注 |
|---|---|---|---|
| **类型检查** | `npm run typecheck` | **PASS (`exit 0`)** | `tsconfig.json` 与 `tsconfig.client.json`（`checkJs` + `strict`）零错误 |
| **清理并编译** | `npm run build` | **PASS (`exit 0`)** | `scripts/clean.mjs` 清理 `lib/` 并编译通过 |
| **全量离线测试** | `npm run verify` | **PASS (`exit 0`)** | **18 个文件 / 159 项离线测试全部通过**，耗时 `558.6ms`（较基线 158 项新增 1 项） |
| **打包与发布校验** | `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.0 --archive-dir .` | **PASS (`exit 0`)** | 生成 `190.1 kB` / 133 文件 `.tgz`，不含 `.npm-cache/`、`node_modules/`、`docs/refactoring/`、`docs/features/` 与测试代码；验证后已删除临时 `.tgz` |
| **工作区状态核查** | `git status` | **6 个文件未提交** | 除本报告 [REVIEW-01.md](REVIEW-01.md) 外，仅原待审查的 6 个文件处于工作区修改状态 |

---

## 3. 验收矩阵

| 审查维度 | 结论 | 实证摘要 |
|---|---|---|
| **需求与功能完整性** | **部分满足（存在 1 项超时倒挂缺陷）** | 并行探测、加载占位卡片与状态跨 Tab 保留已实现；但多端点失败时前端 `15s` 超时早于后端 `20s` 完成（见 `R1-001`）。 |
| **架构与依赖边界** | **通过** | `tests/architecture.test.mjs` 通过，四层单向依赖（`shared ← protocol ← core ← dsh ← index`）与 `undici` 单依赖约束未被破坏。 |
| **兼容性与稳定性** | **有条件通过** | 未修改线缆协议、凭据存储或 RPC 契约；但 `R1-001` 会导致双端点挂起场景无法看到后端缓存/快照回退结果且可能触发并发重复探测。 |
| **安全与资源释放** | **通过** | `postJson` 在 `finally` 清理 `timer` 与 `signal` 监听，非 2xx 与 403 重试路径均调用 `cancelResponse`；`fetchModelsReport` 在 `finally` 清理 `timer` 并保护 `timer.unref?.()`。 |
| **测试真实性与文档一致性** | **需同步修正** | 现有 159 个离线测试全部通过；但 5 份主文档仍写 `158` 测试（见 `R1-002`），`client.js` 超时与缓存分支缺单测（见 `R1-003`）。 |

---

## 4. 发现清单

### [R1-001] 前端 `fetchModelsReport` 15s 超时短于后端双端点 `probeTimeoutMs` 合计耗时（20s），导致故障回退被前端超时截断
- **严重级别**：**P1**
- **代码位置**：
  - [client.js:635-663](../../client.js#L635-L663)（`fetchModelsReport` 硬编码 `15_000ms` 超时）
  - [src/core/catalog.ts:58, 449-465, 549-592](../../src/core/catalog.ts#L549-L592)（`DEFAULT_PROBE_TIMEOUT_MS = 10_000`，`probeAvailableModels` / `probeQuotaSummary` 按端点循环各最多等待 `probeTimeoutMs`）
- **触发条件**：当用户有 2 个以上上游端点（默认 `[daily-cloudcode-pa, cloudcode-pa]`），且主端点挂起超过 10s、备用端点响应超过 5s 或同样挂起（总耗时 16s–20s）时，打开或刷新设置 → 模型页。
- **实际或推导结果**：
  1. 后端 `probeAvailableModels` 与 `probeQuotaSummary` 在 2 个端点间顺序尝试，单个请求 `postJson` 上限为 `10_000ms`，合计最长 **20,000ms**（而 `getAccountTier` 使用单一 `AbortSignal.timeout(10_000)` 限制总量，两者口径不一致）。
  2. `client.js` 在 **15,000ms** 时先于后端结束 `Promise.race`，抛出 `TIMEOUT` 并显示 `"Probe timed out. Click Check availability to retry."`，同时清空 `sharedQuotaState.inflight`。
  3. 后端在 20,000ms 完成并生成的 `offlineReport`（含历史已验证缓存目录 `source: 'cached'` 或固定快照 `fallback-snapshot`）永远无法送达当前这次 UI 请求；若用户按提示再次点击「重新检测」，会在首轮后端请求尚未结束时发起第二轮并行探测。
- **预期行为**：前端等待上限应严格大于后端全端点总探测预算（或后端对整个 `probeAvailableModels` / `probeQuotaSummary` 共享一次受控预算，使后端总耗时严格小于前端超时），确保主备端点均挂起时 UI 能正常收到后端降级后的 `offlineReport`（保留可用模型与错误说明）。
- **影响范围**：所有在双端点网络卡顿/不可达时打开设置 → 模型页或触发 `fetchModelsReport` 的用户。
- **证据**：
  - `src/core/catalog.ts:58`：`const DEFAULT_PROBE_TIMEOUT_MS = 10_000`
  - `src/core/catalog.ts:551-553`：`for (const endpoint of this.endpoints) { ... await this.postJson(...) }`（每次调用独立创建 `10_000ms` `setTimeout`，与 `src/core/catalog.ts:450` 的总预算 `AbortSignal.timeout(this.probeTimeoutMs)` 不同）
  - `client.js:643`：`setTimeout(..., 15_000)`
  - `tests/catalog.test.mjs:422`：单测使用 `probeTimeoutMs: 40`（双端点 80ms），未暴露生产默认值 `10_000ms * 2 = 20_000ms > 15_000ms` 的倒挂问题。
- **根因线索**：后端 `postJson` 按单端点分配 10s 预算（2 端点 20s），但 `client.js` 侧设置了更短的 15s 固定超时，两者预算未对齐。
- **最小修复建议**：
  - **方案 A（推荐）**：将 `ModelCatalog` 的单端点默认超时设为 `7_000ms`（或为单次 `runFetchLiveState` 设定总超时预算不超过 `12_000ms`），同时将 `client.js` `fetchModelsReport` 安全超时调大至大于后端最大总耗时（如 `25_000ms`），并确保其仅作为最后防线。
  - **方案 B**：在 `runFetchLiveState` 为 `probeAvailableModels` 传入总预算 `AbortSignal`（如 `probeTimeoutMs`），但需注意给备用端点保留切换窗口（如主端点 `Math.floor(probeTimeoutMs / 2)`），以免主端点耗尽全部时间导致备用端点完全没机会尝试。
- **复验方法**：在离线测试中新增预算关系断言（或用 fake timers/可注入超时配置测试 `client.js` 与 `ModelCatalog` 超时配置协调），确保 `ModelCatalog` 多端点全挂起时 `ModelsPanel` 能收到 `offlineReport` 而非优先触发前端 `TIMEOUT`。

---

### [R1-002] 新增测试后，双语主文档与 `CHANGELOG.md` 的测试数量计数仍停留在 `158`（实测为 `159`）
- **严重级别**：**P2**
- **代码位置**：
  - [README.md:155](../../README.md#L155)（`158 个离线测试`）
  - [README.us.md:171](../../README.us.md#L171)（`158 offline tests`）
  - [TECHNICAL.md:448](../../TECHNICAL.md#L448)（`158 项 node:test`）
  - [TECHNICAL.us.md:514](../../TECHNICAL.us.md#L514)（`158 node:test cases`）
  - [CHANGELOG.md:22-23](../../CHANGELOG.md#L22-L23)（`158 tests across 18 suites`）
- **触发条件**：阅读文档或核对 `npm test` 输出时。
- **实际结果**：文档均写为 `158`，而 `npm run verify` 实测运行并全绿通过 **159** 个测试（[tests/catalog.test.mjs](../../tests/catalog.test.mjs#L402-L430) 新增 1 项）。
- **预期行为**：文档记录的测试数量与实际一致。
- **影响范围**：仅文档计数偏差，不影响运行时与打包校验。
- **最小修复建议**：提交本次变更时同步将上述 5 处数字更新为 `159`（或将增量变更记入 `CHANGELOG.md` 的 `## [Unreleased]` 而不是改动已标记的 `[0.2.0]` 历史小节）。
- **复验方法**：`npm run verify` 输出 `tests 159` 并与文档核对一致。

---

### [R1-003] `client.js` 新增超时提示路径与状态缓存保留逻辑缺少自动化契约测试覆盖
- **严重级别**：**P3**
- **代码位置**：
  - [client.js:640-646, 698-709, 858-878](../../client.js#L858-L878)
  - [tests/client-contract.test.mjs:480-510](../../tests/client-contract.test.mjs#L480-L510)
- **触发条件**：前端 `fetchModelsReport` 触发 `TIMEOUT` 错误提示（`requestTimedOut`），或 `AccountPanel` / `ModelsPanel` 在已缓存状态下遭遇非 `AUTH`/非 `loopback-required` 临时 RPC 失败后重绘。
- **实际结果**：当前仅新增了冷启动 `loadingModels` 占位用例，未验证 `requestTimedOut` 文案渲染、15 秒防抖跳过重复拉取，以及临时失败保留旧 `status`/`report` 的行为。
- **预期行为**：补充契约单测护卫上述前端状态分支，防止后续误改导致闪烁或报错丢失。
- **最小修复建议**：在 [tests/client-contract.test.mjs](../../tests/client-contract.test.mjs) 增加 `TIMEOUT` 错误渲染与跨 Tab 缓存保留测试（可允许传入或模拟 timeout 分支）。
- **复验方法**：运行 `npm test` 验证新增断言通过。

---

## 5. 未验证与待确认事项

1. **npm 在线发布状态（待确认）**：本次更改在 [README.md](../../README.md) 与 [README.us.md](../../README.us.md) 增加了 `dsh plugin --profile desktop add dsh-antigravity-gateway` 与 Agent `plugin_manager` 在线安装指引，声称包已发布至 npm。受限于离线审查原则，未联网查询 npm registry 验证 `dsh-antigravity-gateway@0.2.0` 是否已在公网 npm 可安装。
2. **版本与提交归属（待确认）**：当前本地 `v0.2.0` 标签与 `origin/main` 均指向 `0228d1a`，而本轮 6 个文件的改动处于未提交工作区中。提交前需由维护者确认这批改动是作为 `0.2.1`（记录在 `CHANGELOG.md` `[Unreleased]`）发布，还是另有版本安排。
3. **真实 DSH Desktop 与 Google 上游 E2E（未执行）**：`client.js` 真实浏览器定时器行为、`ModelsPanel` 切换渲染、以及真实 Google 上游超时与降级体验均未在真机 DSH Desktop 中运行。

---

## 6. 剩余风险与交付结论

- **验收结论**：**有条件通过（Conditional Pass）**。
  - **理由**：本轮改动在架构隔离、安全脱敏、TypeScript / `checkJs` 类型安全及 159 项离线测试与 `.tgz` 打包方面均通过验证；但存在 **1 项 P1 问题（`R1-001`）** —— 默认双端点探测总耗时（`20s`）大于 `client.js` 硬编码的 `15s` RPC 超时，会导致双端点均阻塞时无法按设计回退展示后端 `offlineReport`，与本轮“超时后干净降级”的目标相冲突。
- **建议修复优先级与复审范围**：
  1. **发布/提交前优先修复 `R1-001`**：对齐 `src/core/catalog.ts` 多端点总预算与 `client.js` 超时阈值（使前端超时严格大于后端多端点最大耗时）；
  2. **顺手修复 `R1-002` 与 `R1-003`**：同步测试计数（`159`）、补充超时/缓存保留前端单测，并在提交前确认 `README` 中 npm 发布状态描述与目标版本号（`CHANGELOG.md` `[Unreleased]` / `0.2.1`）一致；
  3. **复审范围**：修改完成后复查 `src/core/catalog.ts`、`client.js`、`tests/` 及更新文档，复跑 `npm run verify` 与 `npm run pack:local` + `release-check.mjs`。
