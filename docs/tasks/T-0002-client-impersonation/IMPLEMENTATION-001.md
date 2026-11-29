# IMPLEMENTATION-001 · T-0002 网络协议行为与指纹伪装

- 日期：2026-11-30
- 工作区：`D:\project\dsh-antigravity-gateway`（基线 `e6948e2`，未提交）
- 需求与边界：[TASK.md](TASK.md)

## 1. 实际修改内容

### 协议层

| 文件 | 改动 |
|---|---|
| `src/protocol/client-shape.ts`（新增） | 单一事实来源：`AGY_CLI_HEADER_ORDER`、`buildAgyRequestHeaders()`（6 个头的顺序/大小写/取值，可选 framing）、`AGY_TLS_PROFILE`（官方 Go ClientHello 抓包：13 cipher、扩展序、groups、sigalgs、ALPN、JA3/JA4）、`buildAgyTlsEmulation()`（wreq/BoringSSL 的 `emulation.tlsOptions`，含无法复刻项的注释）。 |

### 核心层

| 文件 | 改动 |
|---|---|
| `src/core/transport/wreq.ts`（新增） | 可选模块加载（非字面量 `import('wreq-js')`，失败返回 undefined）、`WreqPoster`（按代理 URL 分池，上限 4；`disableDefaultHeaders`；不设整请求期限，见 §6 / REVIEW-001 R-001；AbortSignal；`WreqUnavailableError`）、`close()` 释放连接池。 |
| `src/core/transport/http-client.ts` | `request()` 改用 `buildAgyRequestHeaders()`；新增 `tlsFingerprint`（默认 true）、`wreqLoader`/`postImpl`/`nodePostImpl` 测试缝、`logger`；私有 POST 默认走 `undici.request` 低层写入（去掉 `fetch` 追加的 `accept-language`/`sec-fetch-mode`/`accept`，gzip 自行解码），wreq 可用时走指纹路径，`createTransport` 失败时记录一次 warn 并永久回退；`fetch()`（OAuth）保持原样；`close()` 同时释放 wreq 池。 |
| `src/core/transport/index.ts` | 未改导出（wreq 为内部实现）。 |

### 宿主层 / 入口

| 文件 | 改动 |
|---|---|
| `src/dsh/config.ts` | 新增 `tlsFingerprint: Schema.boolean().default(true)`（含注释）。 |
| `src/index.ts` | 把 `cfg.tlsFingerprint` 与 `logger` 注入 `AgyTransport`。 |

### 依赖与打包

| 文件 | 改动 |
|---|---|
| `package.json` / `package-lock.json` | `optionalDependencies: { "wreq-js": "^3.3.0" }`；`dependencies` 仍只有 `undici`。 |

### 测试

| 文件 | 改动 |
|---|---|
| `tests/client-shape.test.mjs`（新增） | 头顺序/大小写/取值、`framing=false`、抓包数据重算 JA3 等于官方值、TLS 模拟块与抓包一致。 |
| `tests/transport-fingerprint.test.mjs`（新增） | wreq 路径的头对/模拟块/超时/代理/关闭；缺失模块回退；`tlsFingerprint:false` 不加载；坏的 `createTransport` 只告警一次并永久回退；Node 回退的原始报文不含浏览器默认头且能解 gzip；**真实 wreq 对本地回环服务写出的 6 个头与顺序**。 |
| `tests/tls-fingerprint.test.mjs`（新增） | 真实 `wreq-js` 的 loopback ClientHello 捕获：ALPN `http/1.1`、cipher 集合、扩展顺序前 11 项、无 GREASE；wreq 缺失时自动 skip（本机未 skip）。 |
| `tests/adapter.test.mjs` | 一处断言从 `init.headers.Authorization` 改为 `new Headers(init.headers).get('authorization')`：`request()` 现在传有序 pair 数组（有意变更），断言意图不变。 |
| `.github/workflows/ci.yml` | Ubuntu + Node 24 的测试步设 `EXPECT_WREQ=1`，缺失可选依赖时测试失败而非 skip（REVIEW-001 R-007）。 |

### 文档

- `README.md` / `README.us.md`：功能表新增"客户端伪装/Client impersonation"；新增同名小节（头集合、HTTP 形态、可选 wreq TLS、明确差异、开关与账号风险）；配置示例加 `tlsFingerprint`；"已知限制"更新 TLS 条目与 UA 待确认说明。
- `TECHNICAL.md` / `TECHNICAL.us.md`：§2.1 重写（头序表、两条路径差异、UA 待确认）；§2.4 重写（测量对照表、JA3/JA4 结论、回退语义、代理、不保证风控）；§1 模块清单；§6.1 配置表。
- `AGENTS.md`：§1 依赖硬约束补 `optionalDependencies` 例外；§2 核心层文件清单；§4 变更落点加"请求头集合/顺序、TLS 形状"。
- `CHANGELOG.md`：`[Unreleased]` Added/Changed（未改版本号）。
- `docs/tasks/INDEX.md`：登记 T-0002。

## 2. 验证结果（实际执行）

| 命令 | 结果 |
|---|---|
| `npm run typecheck` | 通过（ts + client 两段） |
| `npm run build` | 通过 |
| `npm run test:only` | **237 tests / 237 pass / 0 fail**（新增 16 个用例） |
| `node --test tests/client-shape.test.mjs tests/transport-fingerprint.test.mjs tests/tls-fingerprint.test.mjs` | 16/16 通过；诊断输出实测 JA3 `85d41ad3f156c4cf8f4f5624df3b74aa`、JA4 `t13d1312h1_f57a46bbacb6_0a5e7f90ff84`（官方 `03117a8e…` / `t13d1312h1_f57a46bbacb6_f50d94e863eb`） |
| 干净目录 `npm ci`（复制 package.json + package-lock.json 到临时目录） | 通过，18 packages；`wreq-js` 与 win32 原生绑定正常安装并被 `import()` 加载 |

环境说明：本工作区原地 `npm ci` 被 `node_modules` 上继承的
`Everyone: DeleteSubdirectoriesAndFiles` 拒绝项挡住（DSH 工作区 ACL，`npm install`
只新增/覆盖文件不受影响）。因此锁文件在临时干净目录验证，工作区用
`npm install` 恢复依赖后重跑 `npm run verify`。这属于环境限制，不是本次代码问题。

本机手工实验（临时目录，未入库、无凭据）：

1. loopback TLS 探针捕获 wreq-js 3.3.0 的 ClientHello：cipher 集合与官方一致；扩展 `0 11 65281 23 18 5 10 13 16 43 51 45`；ALPN `http/1.1`；JA3/JA4 见 TASK.md。
2. loopback 原始 HTTP 报文：wreq 路径发送 `Host`、`User-Agent`、`Content-Length`、`Authorization`、`Content-Type`、`Accept-Encoding` 六头，顺序与大小写同抓包；流式 SSE 增量到达；中止信号生效。
3. undici `fetch`（旧路径）报文额外带 `accept`、`accept-language`、`sec-fetch-mode`；`undici.request`（新回退路径）不再带，改为由 undici 补 `host`/`connection`/`content-length`。

未执行：真实 Google 请求、真实代理端到端、CI 矩阵、打包体积对比。原因见 TASK.md"未决与待确认"。

## 3. 自检

- `git status` 仅包含本任务文件（见交付说明；未提交、未推送）。
- 未修改模型路由、凭据格式、RPC 契约、`client.js`。
- 未在日志/文档写入令牌、真实账号信息或未脱敏报文。
- 新增路径的取消/超时/回退均有测试；旧测试全绿（一处断言按新头形态适配）。

## 4. 剩余风险

1. **JA3 仍与官方不同**（BoringSSL 限制），README 已如实标注；不能对外声称"等价官方客户端"。
2. **wreq 代理路径未做真实 CONNECT 端到端验证**；失败会回退 Node（有日志），但回退后失去 TLS 对齐。
3. **CI 可选依赖安装**：`npm ci` 若跳过原生绑定，TLS 测试会 skip；需要在 CI 实跑确认（本机通过）。
4. **UA 目录影响未实测**：固定值已跟进到 1.5.19（`cl=1031513713`），但该版本对本账号模型目录的影响未实测；1.5.20 因缺构建号未跟进。
5. **默认网络路径变化**：装上可选依赖后私有请求默认走 wreq；若用户环境对该原生模块有兼容问题，需用 `tlsFingerprint: false` 关闭或依赖自动回退。
6. **Node 回退路径不再自动跟随 3xx**（旧 `fetch` 会）：观测到的私有 POST 均直接返回 2xx/4xx/5xx；若将来出现重定向，会作为 HTTP 错误暴露，而不是静默跟随。

## 5. 后续变更（2026-11-30，维护者选方案 A）

- `src/protocol/constants.ts`：`AGY_CLI_VERSION` `1.5.8` → `1.5.19`，`AGY_CLI_CHANGE_LIST` `1020628950` → `1031513713`；注释改为记录抓包日期与"cl 与版本绑定"的防呆语义。
- `tests/client-shape.test.mjs`：UA 断言改为精确匹配 1.5.19 + `cl=1031513713`；新增"覆盖版本时不携带外来 cl"的回归用例。
- 文档：TECHNICAL 中英 §2.1、README 中英"已知限制"、CHANGELOG `[Unreleased]` 同步；任务页更新决定与未决项。
- 选择理由：Stravia 也采用"固定常量 + 每次抓包跟进"，不做运行时版本发现；官方 1.5.20 的 updater manifest 无 `cl`，只换版本会得到不存在的组合。
- 独立核对：从 GitHub 官方 release 下载 1.5.19 Linux x64 产物（103,658,205 字节），静态扫描 `antigravity` 二进制（未执行），确认 `1031513713` 内嵌；UA 由 `cl=%d`、`%s/%s`、`aidev_client` 等片段拼接，无完整字面量。核对后删除临时产物。
- 未执行：真实账号目录验证（未授权发起真实 Google 调用）。

## 6. 审查响应（REVIEW-001，2026-11-30）

处置明细与证据见 [FIXES.md](FIXES.md)，进度见 [PROGRESS.md](PROGRESS.md)。摘要：

- **R-001（P2，超时语义分叉）**：采用审查建议 1。wreq 路径改为 `timeout: 0`（传输层不设整请求期限），`requestTimeoutMs` 的总预算仍由适配器 deadline 执行——超预算保留已输出并正常结束，与 Node 路径一致；连接/正文停顿仍受 `connectTimeout`/`readTimeout` 约束。新增真实 wreq 慢速 SSE 回归（900ms 流 vs 700ms 预算，全部送达）。
- **R-002**：`wreq-js` 依赖范围改为 `~3.3.0`，锁文件同步；TECHNICAL 说明字段与 3.3 的耦合。
- **R-003（发布条件）**：README 中英新增“回退路径”说明（`Host`/`Connection`/`Content-Length` 由 Node/undici 写入、顺序不完全一致）。
- **R-004**：`wreq.ts` 记录 AbortSignal 不打断已开启 body 读取的隐含契约；新增真实 wreq `iterateSse` 中止回归（实测 ~6ms）。
- **R-005**：新增 `PROGRESS.md` 与本节。
- **R-006**：四份文档的 CI 矩阵统一为 Node 20/22/24。
- **R-007**：CI 的 Ubuntu + Node 24 job 设 `EXPECT_WREQ=1`；两个 fingerprint 测试在缺失可选依赖时直接失败而非 skip。
- 复验：`npm run verify` → **237 / 237 通过，0 skip**。等待 Round 2 复审；未提交。

## 7. Round 2 复审与本地提交（REVIEW-002，2026-11-30）

- 复审结论：**通过（Pass）**，见 [REVIEW-002.md](REVIEW-002.md)；Round 1 的 R-001～R-007 全部核实关闭，无 P0/P1/P2。
- 本轮新增两项 P3 文档精度，已修正：
  - **R-008**：§1 的 `WreqPoster` 描述去掉“总超时”，改为“不设整请求期限（见 §6 / REVIEW-001 R-001）”。
  - **R-009**：TECHNICAL 中英 §2.4 与 `wreq.ts` 注释改为“响应头等待由 `readTimeout` 与调用方 signal 共同约束”。
- 复验：`npm run verify` 237/237、0 skip；`npm run pack:local`（149 文件）+ `release-check --tag v0.2.2` 通过；`EXPECT_WREQ=1` 用例通过。
- 本地提交：`c02742f` `feat(transport): align CLI wire shape and optional TLS fingerprint`（20 文件，**未推送**、未发布）。
