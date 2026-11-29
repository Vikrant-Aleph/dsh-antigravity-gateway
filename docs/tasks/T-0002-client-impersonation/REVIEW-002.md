# REVIEW-002 · T-0002 网络协议行为与客户端指纹伪装（Round 2 复审）

- **任务 ID**：T-0002
- **审查轮次**：Round 2（针对 [FIXES.md](FIXES.md) 的独立复审）
- **需求基线**：[TASK.md](TASK.md)（目标/验收/决定/未决项；本任务无独立 SPEC/PLAN 文件，见 Round 1 §1.2）
- **上轮审查**：[REVIEW-001.md](REVIEW-001.md)（Round 1，有条件通过）
- **所审查实施记录**：[IMPLEMENTATION-001.md](IMPLEMENTATION-001.md)（含 §6「审查响应」）、[FIXES.md](FIXES.md)、[PROGRESS.md](PROGRESS.md)
- **审查角色**：独立代码审查者（只读；未修改业务源码与既有实施/处置文档）
- **审查时间**：2026-11-30
- **结论**：**通过（Pass）** —— Round 1 的 1 项 P2 与 6 项 P3 全部核实关闭；未发现 P0/P1/P2；仅 2 项 P3 文档精度建议，不构成门禁。

---

## 1. 范围与基准

| 项 | 实际值 |
|---|---|
| 分支 / HEAD | `main` / `e6948e2`（与 `origin/main` 同起点，未提交） |
| 候选状态 | **同一未提交工作区变更集**（工作区 `D:\project\dsh-antigravity-gateway`），相对 Round 1 增加修复增量 |
| 修复增量涉及文件 | `.github/workflows/ci.yml`、`package.json`、`package-lock.json`、`src/core/transport/wreq.ts`、`src/core/transport/http-client.ts`、`README.md`、`README.us.md`、`TECHNICAL.md`、`TECHNICAL.us.md`、`CHANGELOG.md`、`tests/transport-fingerprint.test.mjs`、`tests/tls-fingerprint.test.mjs`、`docs/tasks/{INDEX.md,T-0002-client-impersonation/{FIXES.md,PROGRESS.md,IMPLEMENTATION-001.md}}` |
| 未变化的 T-0002 主体 | `src/protocol/client-shape.ts`、`src/protocol/constants.ts`、`src/dsh/config.ts`、`src/index.ts`、`client.js`（未改）、RPC/凭据格式（未改） |

**记录有效性核对**：INDEX 已更新为 `FIXES-APPLIED …待 Round 2 复审` 并链接 REVIEW-001/FIXES；IMPLEMENTATION-001 新增 §6 摘要；无更高编号未批准草案被当作基准。

---

## 2. 实际验证记录（本机独立执行）

| # | 命令 / 探针 | 结果 |
|---|---|---|
| 1 | `npm run verify` | **PASS**：237 tests / 237 pass / 0 fail / **0 skipped**（2612ms），含类型检查、构建、架构守卫 |
| 2 | `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.2 --archive-dir .` | **PASS**：149 文件、`release-check: v0.2.2 identity verified`；包内含 `lib/core/transport/wreq.js`、`lib/protocol/client-shape.js`，无 `tests/`、`node_modules`、`docs/tasks`；临时 `.tgz` 已清理 |
| 3 | `EXPECT_WREQ=1 node --test tests/tls-fingerprint.test.mjs` | **PASS**（1/1，无 skip） |
| 4 | 负向模拟：`--experimental-loader` 拦截 `wreq-js` 解析 | `EXPECT_WREQ=1` → **fail 1 / exit 1**；未设变量 → **skip 1 / exit 0**。R-007 的正/负路径均按预期工作 |
| 5 | **R-001 慢速流探针**（真实 wreq，SSE 1.9s，`requestTimeoutMs: 700`） | **PASS**：`{"n":1} \| {"n":2} \| [DONE]` 全量送达，耗时 **984ms**（Round 1 同场景 717ms 被中断，证实差异已消除） |
| 6 | **R-001 适配器预算探针**（真实 wreq + 真实 `AntigravityGatewayAdapter`，`requestTimeoutMs: 700`，服务端持续不关流） | **PASS**：已输出 `Hello`，`finish: max-tokens`，耗时 **717ms**——与 T-0001 A2 及 Node 路径一致，未变成传输错误 |
| 7 | 响应头阻塞 + 调用方 abort（100ms） | **PASS**：`ABORTED`，108ms 内结束 |
| 8 | 响应头阻塞、无 abort、`readTimeout=300ms`（`idleTimeoutMs: 300`，`requestTimeoutMs: 600000`） | **PASS（有界）**：317ms 被 `readTimeout` 中止——说明去掉 wreq 整请求期限后，头部等待仍受 `readTimeout` 约束，未引入无限挂起 |
| 9 | 仓库链接扫描 | 全仓 Markdown 链接 **0 断链**；`git diff --check` 无空白错误（仅 Git 的 LF→CRLF 提示） |

---

## 3. Round 1 发现处置核验（逐项独立确认）

| ID | 级别 | 处置声明 | 独立核验 | 状态 |
|---|---|---|---|---|
| **R-001** | P2 | wreq 不再映射整请求 `timeout`，改 `timeout: 0`；预算归适配器 deadline | [src/core/transport/wreq.ts:91-102, 111](../../../src/core/transport/wreq.ts#L91) 明确注释与 `timeout: 0`；[src/core/transport/http-client.ts:159-162](../../../src/core/transport/http-client.ts#L159) 的 `WreqPoster` 只接收 connect/read；新增用例 [tests/transport-fingerprint.test.mjs:308-342](../../../tests/transport-fingerprint.test.mjs#L308)（真实 wreq、900ms 流 vs 700ms 预算、断言全量送达且 ≥900ms）。探针 #5/#6 复现两条路径语义一致 | **已关闭** |
| **R-002** | P3 | `^3.3.0` → `~3.3.0` + 文档说明 | [package.json:124-126](../../../package.json#L124) 为 `~3.3.0`；锁文件根 `optionalDependencies` 同步、实际安装 3.3.0；TECHNICAL 中英（[TECHNICAL.md:196-197](../../../TECHNICAL.md#L196)、[TECHNICAL.us.md:229-231](../../../TECHNICAL.us.md#L229)）说明字段与 3.3 耦合 | **已关闭** |
| **R-003** | P3（发布条件） | README 中英新增“回退路径”说明 | [README.md:159-161](../../../README.md#L159)、[README.us.md:174-178](../../../README.us.md#L174) 明确 `Host`/`Connection`/`Content-Length` 由 Node/undici 写入、顺序不完全一致且多 `Connection`，并指向 TECHNICAL §2.1 | **已关闭** |
| **R-004** | P3 | 注释记录 AbortSignal 契约 + 新增真实 wreq 中止回归 | [src/core/transport/wreq.ts:98-101](../../../src/core/transport/wreq.ts#L98) 注释明确“不得新增直接读 body 的调用点”；[tests/transport-fingerprint.test.mjs:344-380](../../../tests/transport-fingerprint.test.mjs#L344) 真实 wreq + `iterateSse` abort 断言 `ABORTED` 且 <2s（本机实测毫秒级）；探针 #7 一致 | **已关闭** |
| **R-005** | P3 | 新增 PROGRESS.md / FIXES.md | 两文件存在且内容与代码一致（时间线、237 测试、未决项）；INDEX 已指向它们 | **已关闭** |
| **R-006** | P3 | 6 处 CI 矩阵改为 20/22/24 | 独立 grep：README.md:225、README.us.md:255、TECHNICAL.md:541/558、TECHNICAL.us.md:645/662 均为 20/22/24，与 `ci.yml:28`、AGENTS.md:10 一致 | **已关闭** |
| **R-007** | P3 | Ubuntu+Node24 job 设 `EXPECT_WREQ=1`；缺依赖时失败而非 skip | [.github/workflows/ci.yml:43-47](../../../.github/workflows/ci.yml#L43) 设置 env；[tests/tls-fingerprint.test.mjs:26-30](../../../tests/tls-fingerprint.test.mjs#L26)、[tests/transport-fingerprint.test.mjs:18-21](../../../tests/transport-fingerprint.test.mjs#L18) 在“EXPECT_WREQ=1 且模块缺失”时顶层抛错。探针 #3/#4 验证正负路径 | **已关闭**（CI 实跑待观察） |

**无旧断言被削弱**：本轮修复仅新增测试文件内容与两处 Round 1 已有适配；`git diff -- tests/` 显示仅 `tests/adapter.test.mjs`（Round 1 的头断言适配）与 `tests/index.test.mjs`（tlsFingerprint 默认值）两行变更，无删除或被放宽的既有断言。

---

## 4. 验收矩阵（对照 TASK.md）

| # | 验收口径 | 结论 | 证据 |
|---|---|---|---|
| 1 | 私有请求头集合/顺序/大小写/HTTP 形态与官方抓包一致 | **满足（默认 wreq 路径）；回退差异已在 README + TECHNICAL 双向记录** | 真实 wreq 头序断言（`tests/transport-fingerprint.test.mjs:243+`）；`buildAgyRequestHeaders` 顺序测试；README 回退说明（R-003 已关闭） |
| 2 | TLS 指纹可选生效、不可用自动回退且不阻断 | **满足** | 真实 ClientHello 测试通过（扩展序前 11 项、无 GREASE、ALPN、cipher 集合；JA3/JA4_c 差异如实记录）；坏模块一次告警后永久回退用例；缺依赖时 Node 路径用例 |
| 3 | README（中英）宣传点 + 如实差异 | **满足** | “客户端伪装”节 + “回退路径” + “已知差异”；`~3.3.0` 与字段耦合说明入 TECHNICAL |
| 4 | 不改变线缆协议语义/DSH 契约/凭据与配置格式；`dependencies` 仅 `undici` | **满足** | UA 变更为 TASK 已批准跟进；`client.js`/RPC/凭据未改；`dependencies` 仅 `undici`，wreq 在 `optionalDependencies` |
| 5 | 全部离线测试通过、有回归、不访问 Google | **满足** | 237/237、0 skip；新增测试仅 loopback；探针均为本机回环 |

---

## 5. 发现清单（本轮新增）

### R-008（P3）· IMPLEMENTATION-001 §1 仍写 `WreqPoster` 含“总超时”，与 §6/当前代码不一致

- **位置**：[docs/tasks/T-0002-client-impersonation/IMPLEMENTATION-001.md:19](IMPLEMENTATION-001.md#L19)（§1 表格）vs 同文件 §6 第 106 行与 [src/core/transport/wreq.ts:91-102](../../../src/core/transport/wreq.ts#L91)。
- **实际结果**：§1 的行仍描述 `WreqPoster` 具备“总超时”，而修复后该类不再接收 `requestTimeoutMs`、`post()` 固定 `timeout: 0`；§6 已正确说明变更。
- **影响**：只读 §1 的维护者会误以为传输层仍有整请求期限；不影响运行与测试。
- **最小修复建议**：把 §1 该单元格改为“不设整请求期限（见 §6 / REVIEW-001 R-001）”，或加一行“§1 描述已被 §6 取代”。
- **复验方法**：文档核对。

### R-009（P3，可选）· TECHNICAL 中“响应头由调用方 signal 约束”不完整（`readTimeout` 同样约束头部等待）

- **位置**：[TECHNICAL.md:188-189](../../../TECHNICAL.md#L188)、[TECHNICAL.us.md:218-220](../../../TECHNICAL.us.md#L218)。
- **实际结果**：探针 #8 在没有任何调用方 signal 的情况下，仅靠 `readTimeout`（300ms）即在 317ms 中止了“已连接但迟迟不给响应头”的请求；因此“响应头由调用方 signal 约束”应表述为“由 `readTimeout` 与调用方 signal 共同约束”。
- **影响**：文档精度；不影响行为。
- **最小修复建议**：改为“响应头等待由 `readTimeout`（或调用方 signal）约束”。
- **复验方法**：按探针 #8 复跑或文档核对。

---

## 6. 未验证事项与剩余风险

1. **UA 1.5.19 / `cl=1031513713` 的真实性与目录影响**：仍未实测真实 Google 调用（TASK 未决项）；本审查无法离线复核抓包与二进制扫描声明。
2. **真实 HTTP CONNECT 代理下的 wreq TLS 端到端**：Round 1 已验证 CONNECT 发出与失败分类；完整 TLS 隧道、代理认证未验证。
3. **CI 实跑**：Node 20/22/24 × Ubuntu/Windows 与 `EXPECT_WREQ=1` job 未触发；负向守卫已用 loader 模拟验证（探针 #4）。
4. **`timeout: 0` 的语义**：wreq 类型注释仅写“请求超时毫秒”，未文档化 0=不设限；当前由真实 wreq 慢速流用例（R-001）与 `~3.3.0` 锁定共同护卫，升级时需重跑该用例。
5. **DSH 桌面安装路径**：`dsh plugin add <tgz>` 是否安装 `optionalDependencies` 未在桌面环境验证。

---

## 7. 结论与建议

- **结论**：**通过（Pass）**。Round 1 的发布条件（R-001、R-003）均已落地并经独立探针复现：慢速流不再被传输层截断（984ms 全量送达），适配器仍以 `max-tokens` 保留已输出（717ms），头部等待仍受 `readTimeout` 与 signal 有界（108–317ms）；`~3.3.0`、README 回退说明、R-004 契约、PROGRESS/FIXES、CI 矩阵与 `EXPECT_WREQ` 守卫均核实到位；237/237、0 skip，打包与发布身份校验通过；无 P0/P1/P2。
- **建议（不阻断）**：
  1. R-008：更新 IMPLEMENTATION-001 §1 的“总超时”表述；
  2. R-009：微调 TECHNICAL 超时归属措辞；
  3. 首次推送后观察 CI（尤其 `EXPECT_WREQ=1` job）并记录结果到 PROGRESS。
- **复审范围（若继续修改）**：`src/core/transport/{wreq,http-client,sse}.ts`、两个 fingerprint 测试、`ci.yml`、`package.json/lock`、`README*.md`/`TECHNICAL*.md`；复跑 `npm run verify`、`npm run pack:local` + `release-check.mjs --tag v0.2.2` 及 `EXPECT_WREQ=1` 用例。

审查通过不代表已获准提交、合并或发布；本任务仍未提交、未推送。
