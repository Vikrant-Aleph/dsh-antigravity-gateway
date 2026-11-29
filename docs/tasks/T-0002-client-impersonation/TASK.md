# T-0002 · 网络协议行为与客户端指纹伪装

- **状态**：`ARCHIVED`（2026-11-30，维护者确认剩余未验证项可接受后同意归档）。本地提交 `c02742f`（实现，20 文件）+ `2201400`（记录，7 文件），**未推送**、未发布、未改版本号。Round 1 [REVIEW-001.md](REVIEW-001.md)（有条件通过）→ [FIXES.md](FIXES.md) → Round 2 [REVIEW-002.md](REVIEW-002.md)（**通过**）。
- **需求来源**：维护者 2026-11-30 直接请求——为插件加入网络协议行为与指纹伪装，尽量贴近真实 Antigravity 客户端；TLS 指纹可尝试 `wreq-js`；伪装能力要作为宣传点写进 README。参考 [StraviaPlatform 的 Antigravity 接入](https://github.com/Stravia-AI/StraviaPlatform)。
- **工作区边界**：`D:\project\dsh-antigravity-gateway`（`main`，基线 `e6948e2`）。未提交改动只在本地工作区，不跨 worktree/分支共享。
- **实施报告**：[IMPLEMENTATION-001.md](IMPLEMENTATION-001.md)；进度与验证：[PROGRESS.md](PROGRESS.md)。

## 目标与验收口径

1. 私有端点请求的头集合、顺序、大小写、HTTP 形态与官方 CLI 抓包一致。
2. TLS 指纹在可选依赖可用时按官方 Go 客户端抓包参数对齐；不可用时自动回退且不阻断请求。
3. 伪装能力出现在 README（中英）宣传点，并如实记录无法复刻的部分。
4. 不改变 Antigravity 线缆协议语义、DSH 契约、凭据/配置存储格式；`dependencies` 仍只有 `undici`。
5. 全部离线测试通过，新增行为有回归测试；测试不访问 Google。

## 已确认事实（来自参考实现与本机实测）

- 官方 CLI 1.5.18/1.5.19 私有请求头顺序：`Host`、`User-Agent`、`Content-Length`、`Authorization`、`Content-Type`、`Accept-Encoding`；HTTP/1.1、定长正文、无 `Accept`/`Connection`/client hints（Stravia 2026-11-28/29 抓包，见其 `docs/research/antigravity-oauth.md` §5 与 `shape/data/antigravity.json`）。
- 官方 ClientHello：13 个 cipher 套件（TLS 1.3 在后）、12 个扩展（含 `signature_algorithms_cert`=50，无 `psk_key_exchange_modes`=45）、ALPN 仅 `http/1.1`；JA3 `03117a8ed39ef02427ebbc39f121275c`，JA4 `t13d1312h1_f57a46bbacb6_f50d94e863eb`。
- 本机 `wreq-js@3.3.0`（Rust + BoringSSL）实测：原始请求头可逐项复刻上述 6 个头与顺序、HTTP/1.1、流式 SSE 增量到达、AbortSignal 可中止；ClientHello 得到 JA3 `85d41ad3f156c4cf8f4f5624df3b74aa`、JA4 `t13d1312h1_f57a46bbacb6_0a5e7f90ff84`（JA4_c 随 wreq/BoringSSL 版本可能变化，以测试诊断输出为准）。
  - 一致：ALPN、cipher **集合**、`JA4_a`、`JA4_b`、无 GREASE。
  - 不一致：TLS 1.3 套件被 BoringSSL 排在最前；扩展 50 无法发出、45 总会多出；hybrid 曲线组与 PSS-PSS 签名算法不支持；`JA3` 与 `JA4_c` 不同。
- 旧实现用 undici `fetch` 发送私有 POST，会额外追加 `accept: */*`、`accept-language: *`、`sec-fetch-mode: cors`（本机原始报文实测）；这是本次一并修正的线缆差异。

## 关键决定

- **依赖形态**：`wreq-js` 放入 `optionalDependencies`，`dependencies` 仍只有 `undici`（同时更新 `AGENTS.md` §1 的硬约束表述）。理由：用户明确点名该库；同作者 `dsh-opencode-bridge` 已采用 optional 依赖 + 回退模式；原生绑定按平台分发，不能成为硬依赖。**这是对 AGENTS 依赖约束的最小化修订，需维护者确认。**
- **默认开启**：`tlsFingerprint: true`，装上可选依赖即生效；缺失或 `createTransport` 失败时记录一次日志并**永久**回退 Node 栈（不静默、不逐请求重试）。
- **范围**：只作用于私有端点（`AgyTransport.request`，覆盖推理、目录、配额、项目发现）；OAuth 令牌交换与 userinfo 仍走 Node `fetch`，因为官方 CLI 的 OAuth 客户端是另一个 `Go-http-client` 形态。
- **UA 固定值跟进到 1.5.19**：`antigravity/cli/1.5.19 (… cl=1031513713 …)`，来自 2026-11-29 的 consumer 抓包（Stravia 公开记录），并已对官方 1.5.19 Linux x64 发行产物做静态核对（未执行：`cl=1031513713` 内嵌于二进制）。**不做运行时实时更新**：`cl` 与版本一一绑定，官方 updater manifest 只有 `version`/`url`/`sha512`（截至 2026-11-30 为 1.5.20），没有 cl；只换版本会发出真实客户端不会有的组合。`buildCliUserAgent` 在版本不匹配时省略 `cl` 作为防呆。

## 未决与待确认

- **UA 1.5.19 对本账号目录的影响**：待确认（需真实账号目录实测，未授权在本次任务中发起真实 Google 调用）。官方 1.5.20 已发布但缺构建号，待有含 `cl` 的抓包后再跟进。
- **JA3/JA4_c 无法对齐**：受 BoringSSL 能力限制；若必须逐字节一致，需要自建 rustls 指纹层（超出插件范围）。
- **wreq 代理路径**：仅验证了 `createTransport({ proxy })` 的参数传递与 undici 回退；未用真实 HTTP CONNECT 代理做端到端抓包（环境无可用代理）。
- **CI 影响**：`npm ci` 会尝试安装可选原生绑定；安装失败按 npm 语义跳过，测试 `tests/tls-fingerprint.test.mjs` 自动 skip。需要 CI 实跑确认。
- **README 宣传措辞**：已按"能对齐的部分 + 明确差异"表述，避免了"逐字节/等同官方客户端"的过度声明。

## 验证门禁

见 [IMPLEMENTATION-001.md](IMPLEMENTATION-001.md) 的"验证结果"一节：`npm run typecheck`、`npm run build`、`npm run test:only`（237 通过 / 0 失败），以及本机 loopback ClientHello 与原始请求头实测。

## 归档说明

- **归档理由**：维护者 2026-11-30 确认剩余未验证项可接受——UA 1.5.19 对本账号目录的影响、真实 HTTP CONNECT 代理端到端、CI 实跑（含 `EXPECT_WREQ=1`）、DSH Desktop 安装 tgz 时可选依赖的行为。这些项目不阻断本次交付，已记录在 [PROGRESS.md](PROGRESS.md) 与 [REVIEW-002.md](REVIEW-002.md) §6。
- **归档后**：本目录冻结，不再续写；新需求（如跟进官方 1.5.20 UA、真实账号目录实测、代理端到端）按 [任务索引](../INDEX.md) 另立任务。
- **未推送边界**：本地 `main` 领先 `origin/main` 两个提交；推送、合并、发布均未执行，需维护者另行授权。
