# FIXES · T-0002 审查发现处置

- 对应审查：[REVIEW-001.md](REVIEW-001.md)（Round 1，有条件通过）→ [REVIEW-002.md](REVIEW-002.md)（Round 2，**通过**）
- 处置时间：2026-11-30
- 处置者：实施方（Round 1 处置时未提交；最终本地提交 `c02742f`，未推送；工作区 `D:\project\dsh-antigravity-gateway`）
- 复验：`npm run verify` → **237 tests / 237 pass / 0 fail / 0 skip**

## 处置汇总

| ID | 级别 | 结论 | 处置 |
|---|---|---|---|
| R-001 | P2 | **已修复（采用建议 1）** | wreq 路径不再把 `requestTimeoutMs` 映射为整请求 `timeout`；改为 `timeout: 0`，总预算仍由适配器 deadline 执行（T-0001 A2：超预算保留已输出、正常结束）。连接/正文停顿仍由 `connectTimeout`/`readTimeout` 约束，响应头由调用方 signal 约束。新增慢速 SSE 回归用例。 |
| R-002 | P3 | **已修复** | `wreq-js` 依赖范围 `^3.3.0` → `~3.3.0`，锁文件已同步；TECHNICAL 说明“emulation 字段与 3.3 绑定，浮动 minor 可能被静默忽略”。 |
| R-003 | P3（发布条件） | **已修复** | README 中英“客户端伪装”节新增“回退路径”条目：`Host`/`Connection`/`Content-Length` 由 Node/undici 写入、顺序不完全一致且多一个 `Connection`，并指向 TECHNICAL §2.1。 |
| R-004 | P3 | **已修复（注释 + 回归用例）** | `wreq.ts` 记录“AbortSignal 不打断已开启的 body 读取，必须由读取函数的 `finally` cancel 兜底”；新增真实 wreq 的 `iterateSse` 中止用例（实测 < 10ms 抛 `ABORTED`）。 |
| R-005 | P3 | **已修复** | 本目录新增本文件与 [PROGRESS.md](PROGRESS.md)。 |
| R-006 | P3 | **已修复** | README 中英、TECHNICAL 中英共 6 处 “Node 22/24” → “Node 20/22/24”，与 `ci.yml`/AGENTS 一致。 |
| R-007 | P3 | **已修复** | `ci.yml` 的 “Offline tests” 步在 Ubuntu + Node 24 上设 `EXPECT_WREQ=1`；两个 fingerprint 测试在该变量为 1 且 wreq-js 缺失时直接失败，而不是 skip。 |
| R-008 | P3（Round 2） | **已修复** | IMPLEMENTATION-001 §1 的 `WreqPoster` 描述去掉“总超时”，改为“不设整请求期限（见 §6 / REVIEW-001 R-001）”。 |
| R-009 | P3（Round 2） | **已修复** | TECHNICAL 中英 §2.4 改为“响应头等待由 `readTimeout` 与调用方 signal 共同约束”；`wreq.ts` 注释同步。 |

## 逐项证据

### R-001

- `src/core/transport/wreq.ts`：`WreqPosterOptions` 去掉 `requestTimeoutMs`；`post()` 传 `timeout: 0` 并注释预算归属。
- `src/core/transport/http-client.ts`：构造 `WreqPoster` 时不再传 `requestTimeoutMs`。
- `tests/transport-fingerprint.test.mjs`：
  - 既有用例断言 `call.init.timeout === 0`；
  - 新增 “a stream longer than the total budget is not preempted by the transport (R-001)”：真实 wreq + 900ms 慢速 SSE + `requestTimeoutMs: 700`，断言两条事件都送达（实测 ~974ms）。
- 既有适配器用例 “the total request budget truncates a long stream but keeps the delivered text” 继续通过，覆盖 Node 路径的超预算语义。

### R-004

- `tests/transport-fingerprint.test.mjs` 新增 “an aborted stream cancels a wreq body read promptly (R-004)”：服务端保持流不关闭，`iterateSse` 在首个事件后 abort，断言 `ABORTED` 且 < 2s（实测 ~6ms）。

### R-002

- `package.json`：`"wreq-js": "~3.3.0"`；`package-lock.json` 根 `optionalDependencies` 同步，安装版本 3.3.0。

### R-007

- `.github/workflows/ci.yml`：
  ```yaml
  env:
    EXPECT_WREQ: ${{ matrix.os == 'ubuntu-latest' && matrix.node == '24' && '1' || '0' }}
  ```
- `tests/tls-fingerprint.test.mjs`、`tests/transport-fingerprint.test.mjs`：模块加载后若 `EXPECT_WREQ=1` 且模块/绑定不可用则抛错。
- 本机模拟：`EXPECT_WREQ=1 node --test tests/tls-fingerprint.test.mjs` 在已安装环境下通过（见 PROGRESS）。

## Round 2（REVIEW-002，通过）

- **R-008**：IMPLEMENTATION-001 §1 的 `WreqPoster` 描述已改为“不设整请求期限（见 §6 / REVIEW-001 R-001）”，与代码和 §6 一致。
- **R-009**：TECHNICAL 中英 §2.4 与 `wreq.ts` 注释已明确响应头等待由 `readTimeout` 与调用方 signal 共同约束。
- 复验：`npm run verify` 237/237、0 skip；`npm run pack:local` + `release-check --tag v0.2.2` 通过；`EXPECT_WREQ=1` 用例通过。

## 未处置 / 仍待确认

- **R-001 的“分类”部分**：采用建议 1 后，传输层不再产生“总预算超时”错误，分类问题随之消失；适配器超预算路径维持既有 `max-tokens` 语义，未改错误码。
- 审查 §5/§6 的未验证项（UA 抓包真实性与目录影响、真实代理端到端、CI 实跑、DSH 桌面安装路径）仍按 TASK.md 未决项处理。
- 本文件不代替审查结论；Round 2 已由审查者判定 **通过**（[REVIEW-002.md](REVIEW-002.md)）。
