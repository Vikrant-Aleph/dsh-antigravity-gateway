# T-0001 · Phase 2 审查修复台账

来源：[REVIEW-001](REVIEW-001.md#L50-L88)（第 1 轮）。执行范围：[PLAN-001 W-004～W-005](PLAN-001.md#L46-L47)。本轮只恢复 Phase 2 行为等价、补计划原有接缝和断言；不实施 `W-006` 以后的产品语义。原 [实施报告](IMPLEMENTATION-001.md) 和原审查报告不改写。

核实基准：当前唯一 worktree `D:\project\dsh-antigravity-gateway`，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，暂存区为空。首次核对的 19 个非文档差异摘要为 `23ec954e64c83d4a03f1263d20436175af5e930e`，与两份报告一致。审查比较的 Phase 2 前源码工作区摘要为 `597eda72cd7d47ae3819b8ded47c5e5c2fef6735`。[进度](PROGRESS.md#phase-2-实施基线)载有摘要方法。候选、报告和台账均未提交，换分支或 worktree 不自动可见。

| ID / 首次发现 | 原级别 → 实际 | 核实、证据与根因 | 当前状态 |
|---|---|---|---|
| R-001 / REVIEW-001 | P2 → P2，阶段门禁 | [W-005](PLAN-001.md#L47)要求可控替身，原候选 [CredentialStore](../../../src/core/credentials.ts#L139-L159) 直调文件操作，[AuthManager](../../../src/core/auth.ts#L222-L245) 直调回调监听；helper 不是接缝。宿主服务原入口已有替身，不需另建接口。原报告缺少交付偏差说明，需随接缝补齐更正候选记录，不覆盖历史。 | `VERIFIED`（依据 [REVIEW-003](REVIEW-003.md#L1-L17) 的独立复审） |
| R-002 / REVIEW-001 | P2 → P2，覆盖缺口 | 原 [v2 测试](../../../tests/credentials.test.mjs#L210-L231)在切换后经双后端读取，若服务记录缺失，镜像回灌可以掩盖缺失；有效但旧的服务记录不属于这一漏检。不据此认定当前候选丢数据。 | `VERIFIED`（依据 [REVIEW-003](REVIEW-003.md#L1-L17) 的独立复审） |
| R-003 / REVIEW-001 | P2 → P2，覆盖缺口 | 原[夹具](../../../tests/adapter.test.mjs#L710-L726)是畸形 JSON，不是能够触发重试的 `AUTH`/配额错误；[流组装器](../../../src/dsh/stream-assembler.ts#L167-L196)对输出前后 quota 的语义已有分支，本轮只补有意义的断言。 | `VERIFIED`（依据 [REVIEW-003](REVIEW-003.md#L1-L17) 的独立复审） |
| R-004 / REVIEW-001 | P2 → P2，阶段门禁 | [独立合成对照](REVIEW-001.md#L70-L75)及源码一致：旧版错误正文清理在 `stream`，新 helper 与调用者各续一次，给取消插入额外时机，能影响 401 结束码和 429 配额标记。只恢复已批准的 Phase 2 前顺序，不改 D-003 取消语义。[REVIEW-002](REVIEW-002.md#L53-L70)确认正文收尾已修，但 HTTP 响应返回后的两处新增等待仍不等价。针对该响应交接的修订与证据见[下节](#review-002-后的-r-004-修订)。 | `VERIFIED`（依据 [REVIEW-003](REVIEW-003.md#L1-L17) 的独立复审） |
| R-005 / REVIEW-001 | P3 → P3，可局部修复 | [独立对照](REVIEW-001.md#L77-L81)及源码一致：body 访问器在调用 helper 前求值，原实现会保留 `TRANSPORT` 和 `cause`，候选直接抛原异常；默认调用传普通 DTO，未证实用户影响。恢复旧分类，不改 `fetch`/坏 URL。 | `VERIFIED`（依据 [REVIEW-003](REVIEW-003.md#L1-L17) 的独立复审） |

## 修复证据与复审依据

复审候选相对 HEAD 的 22 个非文档差异摘要：`4c29662334974ced90b96b6a48d9fce88f8c399f`。上表旧锚点说明送审时的证据，下表为本候选位置。所有状态均为实施者记录；只有独立复审可确认通过。

| ID | 实际修改位置和影响 | 旧版对照、实测与独立复验 |
|---|---|---|
| R-001 | [文件接缝](../../../src/core/credential-file.ts#L1-L18)承接 JSON 文件操作，原子写、权限及路径不变；[凭据解析/回退](../../../src/core/credentials.ts#L139-L147)留在 `CredentialStore`。[监听接缝](../../../src/core/login-listener.ts#L1-L4)默认使用原实现，[登录调用](../../../src/core/auth.ts#L222-L246)改走同一个内部入口，不增构造参数、包导出或取消语义。原回环与文件测试保留。此前交付缺失和不准确的等价结论随 [IMPLEMENTATION-002](IMPLEMENTATION-002.md) 更正；不覆盖历史报告。 | [文件测试](../../../tests/credentials.test.mjs#L138-L165)用替身造成读失败、在内存完成写/删并确认无镜像创建。[登录测试](../../../tests/auth.test.mjs#L110-L175)用门闩控制绑定、验证状态和取消释放、不调用令牌端点。均在本候选全量中通过。复审应确认生产路径确实经过接缝、原默认实现仍在、两个模块不在包导出内。 |
| R-002 | [v2 用例](../../../tests/credentials.test.mjs#L253-L263)在任何可能回灌的读取之前断言伪服务已有切换后的有效记录；仍独立检查文件和两个读取路径。无生产代码政策变化。 | 临时验证在切换后立即删除**合成服务记录**，`node --test --test-isolation=none --test-name-pattern='reopens a persisted v2' tests/r002-mutant.test.mjs`：新断言失败（退出 1）；仅保留原断言时回灌导致通过（退出 0）。未污染实际数据。正常候选全量通过。 |
| R-003 | [既有测试注释](../../../tests/adapter.test.mjs#L710-L726)改为 `MALFORMED_RESPONSE`，不删断言；新增[同一流内 quota 事件](../../../tests/adapter.test.mjs#L733-L795)的正反测试，显式开启轮切和有效备份。无生产重放语义变化。 | 输出前只轮切一次并正常结束；输出后保留已发文本、只请求一次不切号且单一 `HTTP_429` 终态。测试在既有生成物和新候选通过；测试协作者的临时内存变异：去掉流组装器保护会令后半用例抛 `RATE_LIMIT` 而失败；同时绕过适配器保护会多发一次请求且被序列断言捕获。单独移除适配器冗余保护在流组装器完好时不改变结果。 |
| R-004 | [适配器](../../../src/dsh/adapter.ts#L317-L340)让错误正文清理和下一次取消判定留在同一 `stream` 续体；保留端点回退、重试条件及旧终态。未修 D-003 的取消政策。 | [401/429 六个合成用例](../../../tests/adapter-cancellation.test.mjs#L1-L81)逐一验证边界前/边界/边界后。与审查相同的基线生成物 6/6 通过；原送审候选在边界 2 项红（`AUTH` 代替 `ABORTED`、丢配额标记）；新候选六项全绿，仍各仅一次 HTTP 尝试。复验：构建后 `node --test --test-isolation=none tests/adapter-cancellation.test.mjs tests/adapter.test.mjs`。 |
| R-005 | [HTTP](../../../src/core/transport/http-client.ts#L98-L166)把 POST 参数准备推迟到受原错误映射的 `try` 内；保留 URL 分支、原始 OAuth fetch 拒绝和真正的网络错误分类。 | [访问器用例](../../../tests/transport.test.mjs#L206-L233)在 Phase 2 前生成物通过、原送审候选失败（无 `TRANSPORT`），新候选通过（含 `cause`、`INVALID_REQUEST`、普通 fetch 原始异常）；没有前置网络请求。复验：构建后 `node --test --test-isolation=none tests/transport.test.mjs`。 |

全量命令、真实归档、环境边界和回滚见 [IMPLEMENTATION-002 §3–4](IMPLEMENTATION-002.md#3-验证结果)。没有驳回或暂缓上述五项。审查 §5 的可变测试凭据观察未给稳定 ID，且无默认实现影响证据；保留观察，不把未授权的重试/凭据身份设计塞进本轮。Phase 3 已登记的旧债、默认 runner 限制、真实 DSH 安装升级仍在原范围外。本轮不推送、合并或发布。

## 独立复审结果

[REVIEW-002 §3–4](REVIEW-002.md#L40-L70)绑定相同的 22 路径候选，确认 R-001、R-002、R-003、R-005 已关闭；当轮依独立结论，R-004 恢复为 `CONFIRMED`：原六个正文收尾用例仍通过，但响应交接从底层返回时多一层等待即可影响 400 的错误分类、401 的强刷与终态、429 的额度标记、200 的结束事件。下一次复验必须在重建基线和修订候选上补齐这四类响应，并保留正文收尾、网络错误分类及其他已复审通过的测试。该次只同步复审状态，没有修改代码。

## Phase 3–4 独立复审（REVIEW-004 → REVIEW-006）

[REVIEW-004](REVIEW-004.md) 只绑定 `ee63e4ad…`、[REVIEW-005](REVIEW-005.md) 绑定 `16100529…`，二者均判未通过；[REVIEW-006](REVIEW-006.md) 对当前候选 `eaa520e6…` 判定通过。逐项处置如下，证据见 [IMPLEMENTATION-004 §2.1–2.3、§3](IMPLEMENTATION-004.md#21-审查后修订review-004)：

| ID | 首见 / 原级别 | 最终处置 | 状态 |
|---|---|---|---|
| R-006 | REVIEW-004 / P1 | 迁移与全部写入共用同一把写锁，宿主提交不再与删除交错；迁移只在服务记录为空时进行；可解析的并发赢家按服务优先返回，不可解析返回 `undefined` 且不回退旧镜像；写入失败如实报错、不删除既有记录；删除核对包含不可解析记录。 | `VERIFIED`（[REVIEW-006](REVIEW-006.md)） |
| R-007 | REVIEW-004 / P1 | 绑定前登记可取消槽，绑定期取消可中止；开始写凭据后进入不可取消提交点：`cancelLogin()` 返回 `false`、句柄取消不再中止，登录如实结算。 | `VERIFIED`（[REVIEW-006](REVIEW-006.md)） |
| R-008 | REVIEW-004 / P2 | 共享 `shutdown` 信号 + `destroy()`；已交付正文（含 dispatcher 淘汰后）在 `close()` 时可中止；`onUpdated` 生命周期门槛阻止卸载后发布。 | `VERIFIED`（[REVIEW-005](REVIEW-005.md#L24-L26)、[REVIEW-006](REVIEW-006.md)） |
| R-009 | REVIEW-004 / P2 | `switchAccountIfCurrent` 在写锁内复核 guard；`stillAllowed()`（偏好 + 取消 + 已输出）在跟随人工切号与每次允许重放前复检。 | `VERIFIED`（[REVIEW-006](REVIEW-006.md)） |
| R-010 | REVIEW-004 / P3 | 空闲超时改为类型化 `GatewayError(TIMEOUT)`，归类不再匹配文案，普通读故障保留 `cause`。 | `VERIFIED`（[REVIEW-005](REVIEW-005.md#L32-L34)、[REVIEW-006](REVIEW-006.md)） |

独立负对照覆盖：迁移代数/写锁、绑定期占位、`commitGuard`、提交点判定、CAS 复检、恢复分支复检、删除核对、`onUpdated` 门槛；每处单独移除都会让对应用例转红。R-001～R-005 的结论见上文，不因本轮改动重写。

## W-009 增量（用户确认语义后）

| 审计项 | 处置 |
|---|---|
| D-005 账号/配额快照 | 已实施并经 [REVIEW-008](REVIEW-008.md) 关闭：共享额度状态按账号代次发布，旧代次与异账号响应被丢弃，切号/登出/导入/强制刷新推进代次，模型页不再旁路写本地报表。`VERIFIED`。 |
| D-007 唯一 5h 桶 | 已实施并经 [REVIEW-008](REVIEW-008.md) 关闭（用户选择严格家族）：唯一异族桶与唯一未标注桶都不再借用，无匹配显示 `5h \| --`；协议 helper 与浏览器两端一致。`VERIFIED`。 |
| R-011 | 首见 [REVIEW-007](REVIEW-007.md)（W-009，P2）：报表先于首次状态发布、状态随后揭示另一活动账号时，旧报表未被清除。已在 [AccountPanel.load](../../../client.js#L770-L790) 增加“报表账号 vs 当前账号”比较；[REVIEW-008](REVIEW-008.md) 复验关闭。`VERIFIED`。 |

证据与复验方式见 [IMPLEMENTATION-005](IMPLEMENTATION-005.md#3-验证)；用户决定记录在 [TASK](TASK.md#L4-L5)。

## 剩余稳定性项（用户决定后）

| 项 | 处置 |
|---|---|
| D-003 正文总预算 | 已实施（A2）并经 [REVIEW-009](REVIEW-009.md) 关闭：整段尝试受 `requestTimeoutMs` 约束，已有输出时以 `max-tokens` 正常收尾，无输出仍报 `TIMEOUT`。`VERIFIED`。 |
| D-003 错误正文取消 | 已实施（B1）并经 [REVIEW-009](REVIEW-009.md) 关闭：取消优先于上游错误分类；未取消时分类不变。`VERIFIED`。 |
| D-009 dump 边界 | 已实施（D2）并经 [REVIEW-011](REVIEW-011.md) 关闭：8 MiB 上限（含首条与并发写入）、0600、启用告警；默认仍关闭。`VERIFIED`。 |
| D-008 端到端预算 | 已实施（E1）并经 [REVIEW-009](REVIEW-009.md) 关闭：`models` 的凭据等待与探测共用预算，超时降级为缓存报告，不终止共享刷新。`VERIFIED`。 |
| 流内 AUTH 重放 | 维持现状（C），无上游证据，不新增重放。`DEFERRED`（需证据）。 |
| R-012 | 首见 [REVIEW-009](REVIEW-009.md)（D2，P2）：dump 在文件不存在时无条件写入首条，单条超过上限也会落盘；既有超限文件不会被修正为 0600。修复后上限判断同时覆盖首条与累计大小，写入前先修正既有文件权限；新增“单条超限不创建文件”“总字节不超过上限”断言，并把旧实现改回后用例转红。见 [IMPLEMENTATION-006 §3.2](IMPLEMENTATION-006.md#32-审查后修订-review-009-的-r-012)。[REVIEW-010](REVIEW-010.md) 确认顺序路径关闭。`VERIFIED`（并发部分见 R-013）。 |

| R-013 | 首见 [REVIEW-010](REVIEW-010.md)（D2，P3）：同一 adapter 的并发流在 `stat → 判断 → appendFile` 之间没有串行化，两个并发 envelope 可让 dump 超过上限（实测 1436 B > 1200 B）。修复：`writeDump` 用单一 promise 队列串行化检查与写入；新增“两个并发流后 `stat.size <= dumpMaxBytes`”断言，去掉队列即转红。见 [IMPLEMENTATION-006 §3.3](IMPLEMENTATION-006.md#33-审查后修订-review-010-的-r-013)。[REVIEW-011](REVIEW-011.md) 关闭（含队列失败恢复）。`VERIFIED`。 |

## Phase 3–4 与审计债务的映射

本轮没有新的独立审查发现；下表只把 [AUDIT-001](AUDIT-001.md#3-确认的债务和防御性验证) 的债务接到实施证据，逐项改动与验证以 [IMPLEMENTATION-004](IMPLEMENTATION-004.md#2-实际修改) 为准，不在此重复。

| 审计项 | 处置 |
|---|---|
| D-001 凭据双写 | 已修并经 [REVIEW-006](REVIEW-006.md) 独立关闭。 |
| D-002 登录取消 | 已修并经 [REVIEW-006](REVIEW-006.md) 独立关闭。 |
| D-003 超时/错误 | 部分：SSE 归类、`[DONE]`、OAuth 正文边界已修；正文总超时与错误正文取消传播 `DEFERRED`（会改变已复审时序）。 |
| D-004 重放 | 部分：切换偏好按次读取、CAS 拒绝不再强制切号、恢复前复检；流内 AUTH 重放维持现状（无上游证据）。 |
| D-005 账号/配额快照 | `DEFERRED`：依赖未确认的 Q3 与前端发布权重构。 |
| D-006 偏好持久化 | 已修并经 [REVIEW-006](REVIEW-006.md) 覆盖。 |
| D-007 唯一 5h 桶 | `DEFERRED`：产品语义未确认。 |
| D-008 生命周期/预算 | 部分：关闭位、在途中止、预热取消已修；端到端预算 `DEFERRED`。 |
| D-009 诊断 | 部分：日志单文件与不可序列化数据已修；dump 边界未改（Q5）。 |
| D-010 工程门禁 | 已做：CI Node 20、release-check 白名单、文档计数与 AGENTS 约束。 |

## REVIEW-002 后的 R-004 修订

| ID | 逐项处置 | 当前依据 |
|---|---|---|
| R-001、R-002、R-003、R-005 | [REVIEW-002](REVIEW-002.md#L44-L48) 已独立关闭；本轮未重新立项或修改其功能，随全量用例重验。 | 独立结论以该报告为准。 |
| R-004（首见 REVIEW-001，原／实际 P2，W-005 门禁） | [传输](../../../src/core/transport/http-client.ts#L98-L178)和[适配器](../../../src/dsh/adapter.ts#L317-L355)分别消除额外异步等待，只共享同步清理并保留原有错误分类、取消和重试规则。 | [REVIEW-003](REVIEW-003.md#L7-L13) 独立复验通过，覆盖真实 `AgyTransport` 和直接假 transport 两条路径。 |

[新增响应交接七例](../../../tests/adapter-cancellation.test.mjs#L84-L182)叠加在原正文收尾六例上。隔离编译后执行 `node --test --test-isolation=none --test-reporter=tap tests/adapter-cancellation.test.mjs`：已匹配 13 路径指纹的重建基线 13/13，原复审候选 6/13（新增七项失败）。在基线上只换旧候选适配器 6/13、只换旧候选传输 9/13，确认两个职责边界能分别触发差异；红对照均退出 1。修订候选 13/13、退出 0：400 保留上下文分类、401 强刷并报告中止、429 保留一次标记、200 保留文字、`block-end` 和唯一中止终态。常规错误路径与 R-005 随 184 项离线全量通过。

复验代码状态：`main @ 0228d1a` 加当前工作区未提交改动，22 路径摘要 `b51118146310bb6840ca4ffb47eefe834418f3a7`。实际归档 141 项、校验和验证通过；默认子进程检查和带归档参数脚本仍因沙箱 `EPERM` 未通过。参见 [IMPLEMENTATION-003 §3–4](IMPLEMENTATION-003.md#3-验证证据) 的命令、候选关系与回滚。没有新发现待驳回或暂缓，不把已登记的 Phase 3 风险混入本轮；真实宿主与跨平台验证仍未执行。