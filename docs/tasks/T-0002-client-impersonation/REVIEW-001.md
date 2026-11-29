# REVIEW-001 · T-0002 网络协议行为与客户端指纹伪装（独立审查）

- **任务 ID**：T-0002
- **审查轮次**：Round 1（首次独立只读审查）
- **对应需求基线**：[TASK.md](TASK.md)（该任务目录未单独建立 `SPEC-00N.md` / `PLAN-00N.md`，TASK.md 同时承载目标、验收口径、已确认事实与关键决定；见 §1.2 记录缺口）
- **所审查实施报告**：[IMPLEMENTATION-001.md](IMPLEMENTATION-001.md)（含 §5 “后续变更” UA 1.5.19）
- **审查角色**：独立代码审查者（只读；未修改业务源码、未改动 IMPLEMENTATION/TASK、未更新共享索引）
- **审查时间**：2026-11-30
- **结论**：**有条件通过（Conditional Pass）** —— 无 P0/P1；1 项 P2（超时语义随传输路径分叉）需维护者确认或修复，1 项 P2 级别的 README 表述缺口建议补齐。

---

## 1. 范围与基准

### 1.1 Git 状态与候选代码

| 项 | 实际值 |
|---|---|
| 分支 | `main`（与 `origin/main` 同起点） |
| 基准提交（HEAD） | `e6948e2` `docs(task): archive T-0001 after maintainer live verification` |
| 候选状态 | **未提交工作区改动**（工作区路径 `D:\project\dsh-antigravity-gateway`） |
| 已修改文件（15） | `AGENTS.md`、`CHANGELOG.md`、`README.md`、`README.us.md`、`TECHNICAL.md`、`TECHNICAL.us.md`、`docs/tasks/INDEX.md`、`package-lock.json`、`package.json`、`src/core/transport/http-client.ts`、`src/dsh/config.ts`、`src/index.ts`、`src/protocol/constants.ts`、`tests/adapter.test.mjs`、`tests/index.test.mjs` |
| 新增路径（6） | `src/protocol/client-shape.ts`、`src/core/transport/wreq.ts`、`tests/client-shape.test.mjs`、`tests/tls-fingerprint.test.mjs`、`tests/transport-fingerprint.test.mjs`、`docs/tasks/T-0002-client-impersonation/`（TASK.md、IMPLEMENTATION-001.md） |
| 候选可识别性 | 以上清单即候选范围；`HEAD` 不含任何 T-0002 内容，审查全部基于工作区（含未跟踪文件），未依赖提交号推断 |

未发现把更高编号草案或已失效实施报告当作基准的情况：INDEX 中 T-0002 仅登记一个实施报告；T-0001 已 `ARCHIVED`，其文档未被本次引用为授权。

### 1.2 实施记录核对（是否可信、是否有缺口）

逐项对照 IMPLEMENTATION-001 与真实代码，**未发现报告与代码不一致、遗漏改动、或把计划写成已完成**：

| 报告声明 | 独立核对结果 |
|---|---|
| 新增 `client-shape.ts`（头序/构造器/TLS profile/emulation） | 存在且内容与描述一致：[src/protocol/client-shape.ts](../../../src/protocol/client-shape.ts) |
| 新增 `wreq.ts`（非字面量动态导入、按代理分池 ≤4、超时/AbortSignal、`close()`） | 一致：[src/core/transport/wreq.ts](../../../src/core/transport/wreq.ts) |
| `http-client.ts` 改用 CLI 头、新增 tlsFingerprint/wreqLoader/postImpl/nodePostImpl/logger、`undici.request` 低层写入、gzip 自解码、失败一次告警并永久回退、`fetch()` 不变、`close()` 释放 wreq | 一致（见 §3 与 §4 的实测） |
| `config.ts` 新增 `tlsFingerprint` 默认 true；`index.ts` 注入开关与 logger | 一致：[src/dsh/config.ts:43](../../../src/dsh/config.ts#L43)、[src/index.ts:102](../../../src/index.ts#L102) |
| `package.json`：`optionalDependencies: wreq-js ^3.3.0`；`dependencies` 仍仅 `undici` | 一致：[package.json:114-126](../../../package.json#L114) |
| 测试新增 3 文件、适配 1 处旧断言 | 一致；新增用例合计 14（client-shape 5 + transport-fingerprint 8 + tls-fingerprint 1） |
| `npm run test:only` 235/235、无 skip | 独立复跑一致（§2） |
| 未修改 `client.js`、RPC 契约、凭据格式、模型路由 | 独立核对 `git status` 与 `git diff` 一致 |
| §5 UA 1.5.19 + `cl=1031513713` | 代码一致：[src/protocol/constants.ts:76-77](../../../src/protocol/constants.ts#L76)；抓包真实性与目录影响见 §6 待核实 |

**记录缺口（非消除性）**：任务目录缺少 `PROGRESS.md`（也无 SPEC/PLAN 指针）；TASK.md 已覆盖目标、验收、决定与未决项，未妨碍本次核实，但不符合仓库 `docs/tasks/` 的常规记录结构（见 R-005）。

---

## 2. 实际验证记录（本机独立执行）

| # | 命令 / 探针 | 结果 |
|---|---|---|
| 1 | `npm run verify`（`typecheck:ts` + `typecheck:client` + `build` + `node --test`） | **PASS**：235 tests / 235 pass / 0 fail / **0 skipped**，`duration_ms` 2586.6；架构守卫包含在内 |
| 2 | `npm run pack:local` + `node scripts/release-check.mjs --tag v0.2.2 --archive-dir .` | **PASS**：`dsh-antigravity-gateway-0.2.2.tgz`、149 文件、unpacked 883.7 kB、`release-check: v0.2.2 identity verified`；包内仅含 `lib/**`（含 `client-shape.js`、`wreq.js`）与白名单文档，无 `tests/`、`node_modules`、`docs/tasks/`；临时 `.tgz` 已清理 |
| 3 | `npm ci --dry-run --no-audit --no-fund` | **PASS**（`up to date`）；锁文件含 `node_modules/wreq-js` 及 `@wreq-js/binding-*` 平台包，root `optionalDependencies` 正确 |
| 4 | 真实 wreq 的 SSE 端到端探针（loopback HTTP + `AgyTransport.request` + `iterateSse`） | **PASS**：事件按 `111ms / 125ms / 141ms / 142ms` 增量到达（未被缓冲），`[DONE]` 正常 |
| 5 | 真实 wreq 的 gzip JSON 探针（`readBoundedText`） | **PASS**：`content-encoding: gzip` 自动解压后 JSON 可解析 |
| 6 | 真实 wreq 响应头兼容性探针（429 + `retry-after: 42`） | **PASS**：`status/ok/headers.get('retry-after')/text()` 均按 `Response` 契约工作 |
| 7 | 多字节正文 Content-Length 一致性探针（含中文与 emoji，UTF-8 34 字节） | **PASS**：声明 34、服务端实收 34、正文完好 |
| 8 | 显式代理探针（loopback 伪代理 + `proxyUrl`） | **PASS（连接级）**：wreq 发出 `CONNECT probe.invalid:443 HTTP/1.1`；代理返回 502 后请求以 `TRANSPORT` 快速失败（约 11ms），未静默绕过代理 |
| 9 | 超时语义对照探针（`requestTimeoutMs: 700`，服务端 1.5s 后才结束 SSE） | **差异**：wreq 路径 **717ms** 中断（`TRANSPORT`，消息 `operation timed out`）；Node 路径 **1520ms** 正常完成（见 R-001） |
| 10 | 中止语义探针（真实 wreq，直接 `reader.read()`） | **差异**：调用方 abort 不打断已开启的 body 读取，读取在 **180005ms**（= `readTimeout`）后才结束；但 `reader.cancel()` 立即 resolve，`transport.close()` 会让待读 rejected（见 R-004 及缓解） |
| 11 | `close()` 与在途请求竞争探针（延迟 wreq 加载 + close） | **未观察到** dispatcher 在 close 后残留（`dispatchers.size` 归零），即 `assertOpen` + `close()` 清理顺序在本机交错下成立 |
| 12 | 仓库卫生扫描 | 全仓文本扫描无个人路径；仅两处既有测试用伪造令牌形状（`ya29.concurrent-*`、演示串），非真实凭据；Markdown 链接 0 断链 |

**静态隔离核对**：`wreq` 仅出现在 `src/core/transport/{wreq,http-client}.ts` 与 `src/dsh/config.ts` 注释中；无静态 `import 'wreq-js'`，仅 `wreq.ts` 内非字面量动态导入（`src/core/transport/wreq.ts:39-46`），符合“可选依赖不得成为硬依赖”。`client-shape.ts` 只依赖协议层 `constants.js`，未破坏四层单向依赖（架构测试通过）。

---

## 3. 验收矩阵（对照 TASK.md 验收口径）

| # | 验收口径 | 结论 | 证据 |
|---|---|---|---|
| 1 | 私有端点头集合/顺序/大小写/HTTP 形态与官方 CLI 抓包一致 | **满足（默认路径）；回退路径为已记录差异** | wreq 路径：`tests/transport-fingerprint.test.mjs:238-282` 用真实 wreq 断言 6 头精确顺序；`tests/client-shape.test.mjs:13-50` 锁定顺序/大小写/无多余头。Node 回退：`http-client.ts:312-337` 过滤 `host/content-length`，`Connection` 由 undici 追加；[TECHNICAL.md:98-109](../../../TECHNICAL.md#L98) 已逐项记录 |
| 2 | TLS 指纹在可选依赖可用时对齐；不可用自动回退且不阻断 | **满足** | 真实 ClientHello 测试通过（扩展序前 11 项、无 GREASE、ALPN、cipher 集合）；JA3/JA4_c 差异已如实记录（TECHNICAL §2.4、README “已知差异”）；缺失/坏模块回退由 `transport-fingerprint` 3 个用例覆盖，且缺失只告警一次（`http-client.ts:133-171`） |
| 3 | README（中英）出现伪装宣传点并如实记录差异 | **满足** | `README.md`「客户端伪装」节 + 「已知限制」；`README.us.md` 对应小节；差异（BoringSSL 限制、JA3/JA4_c）明示“不宣称逐字节复刻” |
| 4 | 不改变线缆协议语义/DSH 契约/凭据与配置格式；`dependencies` 仅 `undici` | **满足（UA 变更为已批准跟进）** | 仅 UA 版本按 TASK“关键决定”跟进；RPC/凭据/`client.js`/模型路由未改；`dependencies` 未变，`optionalDependencies` 为 AGENTS 已登记的例外 |
| 5 | 全部离线测试通过、有回归、不访问 Google | **满足** | 235/235 通过、0 skip；新增测试仅访问 loopback；无外网调用 |

**通用维度**：模块职责与依赖方向清晰（协议数据与传输能力分离，传输层决定可复刻程度）；无过度抽象（新增两个模块各承担单一职责，未引入 DI/工厂层）；错误封装沿用 `GatewayError`；`close()` 生命周期与连接池上限沿用既有模式；文档与实现基本一致（除 R-003、R-006）。

---

## 4. 发现清单

### R-001（P2）· `requestTimeoutMs` 在 wreq 路径被当作“含流式正文的整请求预算”，Node 路径只约束响应头，且中断被分类为 `TRANSPORT`

- **触发条件**：装了可选 `wreq-js`（本任务后的默认路径），单个流式响应持续时间超过 `requestTimeoutMs`（默认 `600_000ms`，配置上限 1h）。
- **实际结果（实测）**：`requestTimeoutMs: 700` 时，wreq 路径在 **717ms** 中断，`iterateSse` 包装为 `TRANSPORT`（消息 `The Antigravity stream failed: request or response body error: operation timed out`）；同一服务、同一配置的 Node 路径在 **1520ms** 正常收完（头到达后计时器已 `dispose`）。
- **预期行为**：同一配置项在两条路径上语义一致；若保留“整请求总预算”，超过预算应被归类为 `TIMEOUT`（与 AGENTS §5 对超时/读帧错误分类的要求一致），并在文档/CHANGELOG 明示“现在会计入流式正文”。
- **影响范围**：默认路径下所有超长单次流式生成（>10 分钟）会被中途截断，且已发射部分输出无法重试；错误码可误导排障（用户会以为是网络故障而非超时）。
- **证据**：
  - [src/core/transport/wreq.ts:99](../../../src/core/transport/wreq.ts#L99) `timeout: this.options.requestTimeoutMs`
  - wreq-js 类型声明写明 `timeout` = “Request timeout in milliseconds. If the request takes longer than this value, it will be aborted.”
  - [src/core/transport/http-client.ts:231](../../../src/core/transport/http-client.ts#L231) 与 `finally { wait.dispose() }`（:255）→ Node 路径仅约束响应头
  - [src/dsh/config.ts:20-21](../../../src/dsh/config.ts#L20) 注释与 [TECHNICAL.md:379](../../../TECHNICAL.md#L379) 写“总超时”，与 Node 路径实现不一致
  - [src/core/transport/sse.ts:109-117](../../../src/core/transport/sse.ts#L109) 将读取期错误统一归为 `TRANSPORT`
- **根因线索**：新路径直接把插件配置映射到 wreq 的整请求 `timeout`，而未与既有“头阶段超时 + 空闲超时”模型对齐；正文阶段没有“这是总预算”的标识，故落入读帧错误分支。
- **最小修复建议（二选一，由维护者定语义）**：
  1. **保持既有行为**：`wreq.fetch` 不传 `timeout`（仅保留 `connectTimeout`/`readTimeout`），与 Node 路径一致；
  2. **接受总预算**：保留 `timeout`，但（a）CHANGELOG/TECHNICAL/README 明确“wreq 路径把流式正文计入 `requestTimeoutMs`”，且（b）在 `iterateSse`/适配器层识别“总预算超时”并归类 `TIMEOUT`（例如由传输层设置一个 abort reason 标记，供 `requestFailure`/`iterateSse` 判断）。
- **复验方法**：新增离线对照用例——同一慢速 SSE（> 配置值）分别走 wreq 与 Node 路径，断言二者行为/错误码一致（或断言预期差异）；`npm run verify` 通过。

### R-002（P3）· `wreq-js` 使用 `^3.3.0` 浮动范围，而 emulation 选项名与 3.3 强耦合

- **触发条件**：npm 解析到 `3.4+`（本插件未锁定具体 patch/minor）；若上游重命名/移除 `emulation.tlsOptions` 字段或调整 `headers` 传参形态。
- **实际结果**：`buildAgyTlsEmulation()` 输出的 12 个字段名（`alpnProtocols`、`extensionPermutation`、`compress` 等）来自 3.3.0；`wreq.ts` 只做了 `createTransport/fetch` 存在性检查，不校验选项是否被接受。字段被忽略时不会报错，而是**静默退化为较弱指纹**（与“尽量对齐”目标冲突且难被发现）。
- **证据**：[package.json:125](../../../package.json#L125)；[src/protocol/client-shape.ts:179-197](../../../src/protocol/client-shape.ts#L179)；[src/core/transport/wreq.ts:48-52](../../../src/core/transport/wreq.ts#L48)（仅函数存在性检查）。
- **最小修复建议**：改为 `~3.3.0`；或在启用时用一次 loopback 抓握手（或 wreq 暴露的 diagnostics）验证关键字段确实生效，失败则按回退语义处理。
- **复验方法**：安装 3.4（若存在）跑 `tests/tls-fingerprint.test.mjs`，确认断言能暴露差异。

### R-003（P3）· README 未说明“Node 回退路径”的头序/额外 `Connection` 差异，TECHNICAL 已说明

- **触发条件**：未安装 `wreq-js`（或原生绑定不可用、`tlsFingerprint:false`）时阅读 README 的“客户端伪装”宣传点。
- **实际结果**：`README.md:153-158` 表述为“私有端点固定发送 6 头，顺序与大小写按抓包”，但回退路径实际由 undici 决定 `Host`/`Content-Length`/`Connection` 的位置并多一个 `Connection`；该差异仅在 `TECHNICAL.md:98-109` 记录。宣传点与回退事实存在轻微不一致。
- **最小修复建议**：在 README 该节加一句“未安装可选依赖时由 Node/undici 写入 `Host`/`Connection`/`Content-Length`，顺序与抓包不完全一致（详见 TECHNICAL §2.1）”。
- **复验方法**：文档核对；无需代码变更。

### R-004（P3）· 真实 wreq 不把 AbortSignal 传播到已开启的 body 读取；当前由调用方 `cancel()` 兜底（需作为隐含契约保留）

- **触发条件**：调用方中止一个已开始读 body 的 wreq 响应，且直接 `await reader.read()`（不经过本插件的 `readBoundedText`/`iterateSse`）。
- **实际结果（实测）**：abort 后待读仍在 **180005ms**（wreq `readTimeout`=`idleTimeoutMs`）后才结束；但 `reader.cancel()` 立即 resolve，`transport.close()` 可使待读立刻 rejected。现有生产调用点 `readBoundedText`（错误路径 `reader.cancel()`，[sse.ts:41-47](../../../src/core/transport/sse.ts#L41)）与 `iterateSse`（`finally` 中 `reader.cancel()`，[sse.ts:146-151](../../../src/core/transport/sse.ts#L146)）都会取消，因此**用户可见的取消仍是毫秒级**（`tests/adapter.test.mjs` 的 mid-stream abort 用例在 wreq 路径下 <1s 通过）。
- **影响**：当前无缺陷；但这是“必须经由本插件读取函数”的隐含契约，未来新增直接读 body 的调用点会退化为最长 `idleTimeoutMs` 挂起。
- **最小修复建议**：在 `wreq.ts`/`http-client.ts` 注释中记录该行为，并补一条显式回归测试：wreq 路径下 `iterateSse` 在中止后 <1s 抛 `ABORTED`（当前仅由适配器用例间接覆盖）。
- **复验方法**：运行新增用例；或复跑本文 §2 第 10 项探针。

### R-005（P3）· T-0002 任务目录缺少 `PROGRESS.md`（及 SPEC/PLAN 指针）

- **触发条件**：按 `docs/tasks/` 约定恢复任务上下文或交接时。
- **实际结果**：目录仅有 `TASK.md` 与 `IMPLEMENTATION-001.md`；T-0001 使用完整结构（SPEC/PLAN/PROGRESS/IMPLEMENTATION/REVIEW/REPORT）。
- **影响**：不阻断功能验收；但交接时无法从 `PROGRESS.md` 看到阶段、验证时间线与待办，需通读 TASK.md。
- **最小修复建议**：由实施者补一份简短 `PROGRESS.md`（记录状态、验证命令与结果、未决项），不得由审查者代写。
- **复验方法**：文档存在性核对。

### R-006（P3）· CI 矩阵文档滞后：四份用户文档写 Node 22/24，`ci.yml` 与 AGENTS 为 20/22/24

- **触发条件**：读者据此判断兼容性。
- **实际结果**：`README.md:222`、`README.us.md:250`、`TECHNICAL.md:533,550`、`TECHNICAL.us.md:634,651` 均写 “Node 22/24”；[.github/workflows/ci.yml:28](../../../.github/workflows/ci.yml#L28) 为 `['20','22','24']`，AGENTS.md:10 亦写 20/22/24。属 T-0001 引入 Node 20 后的遗留漂移，本次 AGENTS 更新后更显矛盾。
- **影响**：纯文档；但会误导“Node 20 不受支持”的判断（`engines` 声明 `>=20.18.1`）。
- **最小修复建议**：把四份文档统一为 20/22/24。
- **复验方法**：`git grep "22/24"` 仅剩历史 CHANGELOG 时视为完成。

### R-007（P3）· CI 无守卫确认“可选依赖真实路径”确实被执行，缺失时会静默 skip

- **触发条件**：CI runner 上 `wreq-js` 原生绑定未安装/不可加载。
- **实际结果**：`tests/tls-fingerprint.test.mjs:165-168` 与 `transport-fingerprint` 的真实 wreq 用例在模块不可用时 skip；`npm run test:only` 仍全绿。本机实测 `skipped 0`，故本机覆盖有效；CI 上若被 skip，TLS 对齐这一核心新能力将无任何红/绿信号。
- **影响**：覆盖可信度问题，不是运行时缺陷。
- **最小修复建议**：在至少一个 CI job 设 `EXPECT_WREQ=1`（或专用 job），让测试在缺依赖时失败而非 skip。
- **复验方法**：CI 日志中该 job 的 skip 数为 0。

---

## 5. 未验证事项与剩余风险

1. **UA 1.5.19 / `cl=1031513713` 的真实性与目录影响（待确认，TASK 已列）**：本审查未联外网、未发起真实 Google 调用，无法独立复核“抓包值”与“官方 1.5.19 产物静态扫描”两项声明；也无法评估换 UA 后本账号模型目录是否变化。风险真实存在但无证据表明已发生。
2. **官方 JA3/JA4 采集来源**：`AGY_TLS_PROFILE` 的官方哈希由第三方抓包引用；本审查仅验证了内部自洽（用 profile 重算 JA3/JA4 与声明值一致）与本机 wreq 实测差异（JA3 `85d41ad3…`、JA4_c `0a5e7f90ff84`，与 IMPLEMENTATION 一致）。外部来源本身未复核。
3. **真实代理下的 TLS 隧道端到端**：仅验证到 `CONNECT` 与失败分类（§2 第 8 项）；真实企业代理的认证/隧道行为、`NO_PROXY` 组合未验证。
4. **CI 实跑（Node 20/22/24 × Ubuntu/Windows、可选原生绑定安装）**：本地为 Node 24 + Windows + 已装绑定，未执行。
5. **wreq `readTimeout` 是否覆盖响应头阶段**：类型声明只写 “Read timeout (ms)”，未明确是否替代 `responseHeaderTimeoutMs` 语义；若只覆盖正文读，则在 wreq 路径上“响应头 180s 上限”实际由总 `timeout`（600s）兜底（并入 R-001 的语义对齐问题）。
6. **打包安装路径**：`dsh plugin add <tgz>` 是否安装 `optionalDependencies` 取决于 DSH/npm 实现；未在本机 DSH 桌面环境验证（默认应安装，失败则回退）。

---

## 6. 结论与建议

### 结论：**有条件通过（Conditional Pass）**

- **通过依据**：无 P0/P1；`npm run verify` 235/235 全绿且 0 skip、打包与发布身份校验通过；TASK 的 5 条验收口径中 1–5 均满足（第 1 条在默认 wreq 路径严格满足，回退路径差异已在 TECHNICAL 如实记录）；实施报告与真实代码一致，无夸大或遗漏；可选依赖隔离与回退语义经独立探针验证。
- **通过条件（发布/合并前）**：
  1. **确认或修复 R-001**：维护者需明确 `requestTimeoutMs` 是否应覆盖流式正文。若确认为预期语义，应在 CHANGELOG + TECHNICAL + README 明示“装了 wreq 后总预算包含流式正文”，并修正超时错误分类；若视为回归，按 R-001 建议解除 wreq 的整请求超时。
  2. **补齐 R-003**（README 回退路径说明）——一句话级修改，避免宣传点与实际回退行为不一致。
- **其余（R-002、R-004、R-005、R-006、R-007）** 为可选改进，可作为后续小批次处理，不构成发布门禁。

### 建议修复优先级与复审范围

| 优先级 | 项 | 复审范围 |
|---|---|---|
| 1 | R-001（语义确认/修复 + 分类） | `src/core/transport/wreq.ts`、`src/core/transport/http-client.ts`、`src/core/transport/sse.ts`、`src/dsh/config.ts` 注释、`TECHNICAL*.md`、`CHANGELOG.md`；新增对照用例 |
| 1 | R-003（README 回退说明） | `README.md`、`README.us.md` |
| 2 | R-007（CI 守卫）、R-002（版本范围） | `.github/workflows/ci.yml`、`package.json`、`tests/*fingerprint*` |
| 3 | R-004（注释+显式 cancel 回归）、R-005（PROGRESS.md）、R-006（矩阵文档） | 对应文件 |

**复审触发条件**：上述 R-001/R-003 变更落地后重跑 `npm run verify`、`npm run pack:local` + `release-check.mjs --tag v0.2.2`，并复核 `wreq`/Node 两条路径的超时对照用例。审查通过不代表已获准合并或发布。
