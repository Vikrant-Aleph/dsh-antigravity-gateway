# T-0001 · REVIEW-002 · Phase 2 独立复审

**结论：未通过 `W-004`～`W-005` 阶段验收。** 上轮五项中，R-001、R-002、R-003、R-005 已通过复审。R-004 原先的正文清理窗口已修复，但从 HTTP 响应可用到读取正文还有两处新增异步等待；任一处都能改变取消期间的结束结果。对照确认仍违反 `W-005` 的行为等价要求。R-004 维持 P2，是本阶段门禁；没有发现 P0/P1，不据此推断生产触发率。本轮不作 `T-0001` 整体验收、Phase 3–5 审批、集成或发布判断。

## 1. 有效记录、基线与候选

- **轮次**：第 2 次独立审查，2026-11-29（UTC+08:00）。按[项目指令](../../../AGENTS.md)、[索引](../INDEX.md)、[任务页](TASK.md#L3-L9)恢复；生效规格为 [SPEC-001](SPEC-001.md)，仅 [PLAN-001 的 W-004～W-005](PLAN-001.md#L41-L48)获准实施。方案页首是送审批注，后续范围以任务页与[批准及交接记录](PROGRESS.md#L44-L56)为准。原始批准消息不在仓库；没有把此次审查视为下一阶段授权。
- **报告关系**：[IMPLEMENTATION-002](IMPLEMENTATION-002.md#L5-L21)由任务页指定为本候选有效报告，不是按编号选取。[IMPLEMENTATION-001](IMPLEMENTATION-001.md)只对应摘要 `23ec954e64c83d4a03f1263d20436175af5e930e` 的旧候选，[REVIEW-001](REVIEW-001.md)只对应上一轮结论；两文件的 SHA-256 独立核对与[重交付记录](IMPLEMENTATION-002.md#L34)一致。读取了[修复台账](FIXES.md)、[进度](PROGRESS.md)和[历史决策](../../refactoring/DECISIONS.md)。任务目录没有其他规格、方案、实施报告或 `CHECKPOINT`；历史架构和[局部任务归档](../../../TASK.md)不构成本阶段授权。
- **工作区**：`D:\project\dsh-antigravity-gateway`，唯一 worktree，`main`，无暂存。HEAD、本地 `origin/main` 及解引用后的本地 `v0.2.0` 均为 `0228d1a384b637fcce0a4593ad4f9c727ab00af9`。未 fetch；只有 HEAD 加实测未提交内容才是本候选，标签或其它 worktree 不包含这些改动。
- **对照基线**：HEAD 加 Phase 2 前保留的未提交改动。隔离副本从 HEAD 恢复四个实施文件，重放适配器及其测试中既有的自动轮切默认关闭、动态选项及断言；其余旧差异按原字节复制。按[进度算法](PROGRESS.md#L9-L15)独立重建后，13 个非文档路径指纹 `597eda72cd7d47ae3819b8ded47c5e5c2fef6735`，与[阶段基线](PROGRESS.md#L50-L52)一致。对照基线和候选均重新编译，不使用原工作区 `lib/`。
- **当前候选**：相对 HEAD 26 个已修改的跟踪文件（`+1333/-322`，不含未跟踪文件）、16 个未跟踪文件。审查开始时 42 个路径的内容指纹是 `72433986bff3b265ddb60ec7a4fbc9404d9a5d48`；其中 `src/`、`tests/` 和客户端合计 22 个非文档路径，指纹 `4c29662334974ced90b96b6a48d9fce88f8c399f`，与任务页和有效报告相符。取 `git diff --name-only HEAD` 与 `git ls-files --others --exclude-standard` 的并集，路径排序、逐文件 SHA-256、再用 `git hash-object --stdin` 汇总；审查报告不计入原候选。

| 范围 | 现场路径 |
|---|---|
| Phase 2 原有四个实施文件 | [auth](../../../src/core/auth.ts)、[credentials](../../../src/core/credentials.ts)、[http-client](../../../src/core/transport/http-client.ts)、[adapter](../../../src/dsh/adapter.ts)（适配器的默认关闭与动态 getter 属旧基线） |
| Phase 2 原有四个测试 | [auth 测试](../../../tests/auth.test.mjs)、[credentials 测试](../../../tests/credentials.test.mjs)、[transport 测试](../../../tests/transport.test.mjs)、[adapter 测试](../../../tests/adapter.test.mjs)（此前轮切默认与开关断言同属旧基线） |
| 重交付新增的 3 个非文档路径，均未跟踪 | [credential-file](../../../src/core/credential-file.ts)、[login-listener](../../../src/core/login-listener.ts)、[adapter-cancellation 测试](../../../tests/adapter-cancellation.test.mjs) |
| 其余 11 个非文档路径，实施前已有 | [client](../../../client.js)、[catalog](../../../src/core/catalog.ts)、[account-service](../../../src/dsh/account-service.ts)、[config](../../../src/dsh/config.ts)、[index](../../../src/index.ts)、[catalog-parser](../../../src/protocol/catalog-parser.ts)、[rpc-contracts](../../../src/shared/rpc-contracts.ts)、[account-service 测试](../../../tests/account-service.test.mjs)、[catalog 测试](../../../tests/catalog.test.mjs)、[client-contract 测试](../../../tests/client-contract.test.mjs)、[index 测试](../../../tests/index.test.mjs) |
| 7 个已修改的跟踪文档 | [CHANGELOG](../../../CHANGELOG.md)、[中文 README](../../../README.md)、[英文 README](../../../README.us.md)、[中文 TECHNICAL](../../../TECHNICAL.md)、[英文 TECHNICAL](../../../TECHNICAL.us.md)、历史任务的 [FIXES](../../refactoring/FIXES.md) 与 [PROGRESS](../../refactoring/PROGRESS.md) |
| 报告写入前 13 个未跟踪文档 | [根任务归档](../../../TASK.md)、历史 [REVIEW-01](../../refactoring/REVIEW-01.md)、[REVIEW-02](../../refactoring/REVIEW-02.md)、[任务索引](../INDEX.md)；本任务的 [AUDIT-001](AUDIT-001.md)、[SPEC-001](SPEC-001.md)、[PLAN-001](PLAN-001.md)、[TASK](TASK.md)、[PROGRESS](PROGRESS.md)、[IMPLEMENTATION-001](IMPLEMENTATION-001.md)、[IMPLEMENTATION-002](IMPLEMENTATION-002.md)、[REVIEW-001](REVIEW-001.md)、[FIXES](FIXES.md) |

## 2. 独立验证

Windows x64，Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`。DSH 安装清单显示 `0.2.2-rc.5`，没有加载候选到当前 profile。使用临时副本的本地依赖、合成凭据、内存响应及本机回环。源码、原工作区生成物、依赖目录和既有报告均未改。

| 命令或检查 | 实测结果 |
|---|---|
| `git status --short --branch -uall`、`git worktree list`、`git diff --cached --name-status`、`git diff --check HEAD`，以及内容指纹 | 退出 0；无暂存或空白错误。基线一次零上下文重建指纹不符，未使用其结果；按有上下文的历史 hunks 重建并匹配上述 13 路径指纹后才取对照证据。 |
| `npm run verify`（默认测试隔离） | 退出 **1**；两端类型检查与编译成功，19 个测试文件均在启动子进程时报 `spawn EPERM`，没有执行用例。不是单测断言失败，也不能记为默认门禁通过。 |
| `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`、同命令换 `tsconfig.client.json`、`node scripts/clean.mjs`、`node node_modules/typescript/bin/tsc -p tsconfig.json` | 各退出 0。清理只发生在本轮临时副本。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'`（新构建） | 退出 0；19 个文件，177/177 通过，0 失败、取消、跳过、待办。含既有架构、RPC、默认值、文件格式和流覆盖。 |
| 基线新构建上跑 `node --test --test-isolation=none --test-reporter=tap '--test-name-pattern=^(401 cancellation\|429 cancellation\|private POST maps\|in-stream quota error rotates\|transport fallback sends)' tests/adapter-cancellation.test.mjs tests/transport.test.mjs tests/adapter.test.mjs` | 退出 0；11/11 通过。六个尾部取消用例、私有 POST 分类、输出前/后轮切和端点回退均覆盖原行为。 |
| 合成反例（内存加载）与响应到达对照（临时副本 `node response-boundary.mjs`） | R-002：切换后只删除合成服务记录，保留新断言退出 1；保留旧断言则回灌、凭据组 12/12 退出 0。R-004：在验证过摘要的基线上分别只换适配器、只换传输、两处都换，确认从响应返回时起安排取消即可区分候选，详见 §4。对照脚本退出 0 表示观察到版本差异，**不是行为等价通过**。 |
| 两版 `.d.ts` AST 对照与锁定版本比对 | 均退出 0；排除私有类成员和注释后，30 个已有声明无差异，另有两个内部模块声明；锁内 16 个已装依赖路径及版本均匹配。未执行洁净安装或依赖完整性审计。 |
| `node scripts/release-check.mjs --tag v0.2.0`；`npm pack --offline --pack-destination archive --json`；`node scripts/release-checksum.mjs archive` 及其 `--verify` | 各退出 0；执行了 `prepack`，实际归档 141 项、194235 字节，SHA-256 `09ac77f091ff836f7e5ca5b115624f7bcfae070b613f55b61e8dccd41ef649ff` 与重交付记录一致。 |
| `node scripts/release-check.mjs --tag v0.2.0 --archive-dir archive`；PowerShell 独立 `tar -tzf` / `tar -xzf`；归档包的 Node 导入自检 | 脚本带归档参数时退出 1，内部 `spawnSync tar EPERM`。独立 tar 列表、解包及导入均退出 0；必需的 JS/声明入口、patch、客户端、locale、文档、内部运行模块俱全，未见任务文档、源码/测试/脚本、依赖或缓存。包名入口能加载 `apply`、旧别名仍相同；两个内部模块的包名子路径均不导出。没有执行 `apply` 或在 DSH 安装，临时归档已清理。 |

[CI](../../../.github/workflows/ci.yml#L3-L52)、[Release](../../../.github/workflows/release.yml#L6-L78)、[包 manifest](../../../package.json#L39-L122)及[锁文件](../../../package-lock.json)未改。CI 仍以只读权限在 PR 和 `main` push 运行 Node 22/24 × Ubuntu/Windows；发版仅在 `v*` 标签 push 触发，发布 job 才有写权限，并[拒绝覆盖已有 Release](../../../.github/workflows/release.yml#L104-L134)。未触发远端流程或核验 registry 现状。

## 3. 验收矩阵与上轮发现

| 项目 | 独立状态 | 依据 |
|---|---|---|
| R-001 · P2：文件镜像及登录监听接缝 | **关闭** | [文件边界](../../../src/core/credential-file.ts#L4-L18)不持有状态，沿用原读、原子写及移除行为；[凭据](../../../src/core/credentials.ts#L134-L147)仍拥有解析和回退策略。[监听边界](../../../src/core/login-listener.ts#L1-L4)调用原回调实现，[登录](../../../src/core/auth.ts#L222-L245)通过该入口而不增加公开参数。[镜像测试](../../../tests/credentials.test.mjs#L138-L165)使真实调用走替身读失败、内存写删；[监听测试](../../../tests/auth.test.mjs#L110-L175)控制绑定、等待和取消，真实文件/回环用例仍通过。没有导入反向层或扩展公开入口；此次不要求提前修旧有 owner 竞态。 |
| R-002 · P2：v2 切换断言独立于文件回灌 | **关闭** | [测试](../../../tests/credentials.test.mjs#L250-L262)在服务重读前直接断言服务记录，文件仍独立检查。合成负对照证实新断言能拦住缺失、旧断言会被回灌掩盖（见 §2）。 |
| R-003 · P2：输出后不得重放 | **关闭** | [适配器测试](../../../tests/adapter.test.mjs#L710-L795)保留畸形 JSON 用例，并以同一个合成 quota 事件在文本前后对照；显式开启轮切，有有效备用账号。输出前一次切换并正常结束；输出后只发送一次请求、不换账号、交付已有文本及一个 `HTTP_429` 终态。基线和候选均过，不要求改变现有流内 `AUTH` 语义。 |
| R-004 · P2：取消期间行为等价 | **仍开放，阶段门禁** | [尾部取消六用例](../../../tests/adapter-cancellation.test.mjs#L60-L80)已在基线和候选通过。它们从 `body.cancel()` 开始安排取消，未触及响应刚返回的窗口；该窗口仍观察到取消、错误码、配额标记和成功流结束事件差异。见 §4。 |
| R-005 · P3：POST 的 getter 错误分类 | **关闭** | [POST 参数准备](../../../src/core/transport/http-client.ts#L126-L163)在错误映射范围内求值；[用例](../../../tests/transport.test.mjs#L206-L233)验证 `TRANSPORT` 与原 `cause`，坏 URL 不触发网络、通用 fetch 仍透传原拒绝。本项不与 R-004 的响应返回时序混为一谈。 |
| `W-004` 既有特征、兼容和测试保留 | **离线验收通过** | 旧代码基线复跑、候选全量和上面负对照支持关键断言；RPC、默认关闭及既有偏好、5h、模型与档位、v1/v2、旧别名、客户端契约保留，没有删除或削弱既有测试。新增响应到达回归用例是 R-004 的关闭条件。 |
| `W-005` 最小内部边界和原行为 | **未通过** | 四层、入口、存储格式、线缆/配置/客户端公开形状未改；典型授权与 I/O、回退、响应读取及错误路径有离线证据。但明确要求的行为等价仍被 R-004 的独立反例否定。 |
| 交付证据与分发 | **候选可追溯，等价声明需更正；实包离线通过** | [有效报告](IMPLEMENTATION-002.md#L7-L21)与代码路径、指纹、测试数和归档吻合；“恢复原有行为”仅适用于已复验的尾部窗口，不能据此关闭 R-004。[台账](FIXES.md#L17-L25)仍是实施者声明。请实施者补齐行为、验证和候选记录；本轮不改旧报告或任务状态。 |

## 4. 未关发现：R-004 · P2 · 响应交接仍改变取消结果

**位置和根因。** [适配器](../../../src/dsh/adapter.ts#L317-L344)把清理与重试判断恢复到原续体，关闭了上轮已测的尾部窗口；但 `stream` 等待 [requestStreamResponse](../../../src/dsh/adapter.ts#L403-L429)，它自己已等待传输。与此同时，[私有 POST](../../../src/core/transport/http-client.ts#L111-L165)的公开 `async request` 返回另一个异步 helper 的 Promise；旧版本在 `request` 内直接等待 fetch。两处分别推迟调用方读正文及读取取消状态。`readBoundedText` 可能先观察到取消而失去错误正文；成功路径同样可能在不同读帧时点观察到取消。现有[尾部夹具](../../../tests/adapter-cancellation.test.mjs#L6-L17)是在正文已读后才触发取消，不能区分这两个窗口。

**独立证据。** 在重建基线上分别替换适配器、传输和二者。离线 `fetchImpl`（只换适配器时用假 `transport.request`）在返回合成 `Response` 前发起长度为 N 的连续 `queueMicrotask` 链，最后一轮调用同一个请求的 `AbortController.abort()`。401 强刷替身先等两轮 Promise 再检查信号；429 只记录目录标记且不启用轮切；200 正文含一个 `text-delta` 对应的数据帧后结束；400 正文是合成上下文溢出消息。所有下列对照均仅一次 HTTP 尝试，未使用网络：

| 组合候选的窗口（Node 24.18.0） | Phase 2 前基线 | 新候选 |
|---|---|---|
| 400，N=6 | `CONTEXT_WINDOW_EXCEEDED` | `HTTP_400` |
| 401，N=11 | 强刷一次，`ABORTED` | 未强刷，`AUTH` |
| 429，N=11 | `RATE_LIMIT`，配额标记 1 次 | `RATE_LIMIT`，配额标记 0 次 |
| 200，N=14 | 文本后 `block-end`，发出 `finish:aborted` | 文本后直接抛 `ABORTED`，没有 `block-end` 或 `finish` |

只替换适配器时，400/401/429 在 N=5/10/10 仍分别出现同类差异；只替换传输时，在 N=6/11/11 同样出现。仅在合成调度下实测，微任务序号不是宿主协议或实际触发率。

**预期和影响。** `W-005` 要求重构保留调用方可观察行为。请求重叠取消时，调用方可能丢失错误分类、配额冷却状态或完整的结束事件。此风险来自当前增量，不是要求提前修复 D-003/D-004 的旧取消、总超时或重放政策。

**最小修复和复验。** 保持原调用者的 `await` 边界：可在 `stream` 中直接等待传输并保留纯重试判定；在 `request` 中直接等待底层 fetch，共享同步准备、清理或分类逻辑，不额外接管 Promise。保留 R-005 的异常边界，不顺带重新定义取消或重试语义。增设从响应返回时开始安排取消的 400/401/429 和 200 合成用例，并保留已有 `body.cancel()` 窗口用例；用基线/候选和单层替换定位差异，核对刷新次数、配额标记、错误码、是否发出唯一终态和请求数，再跑常规 401/403、429、503、输出前后重放及正式门禁。

## 5. 剩余风险、建议顺序与复审

- **先修 R-004**，更新与候选匹配的实施报告/台账，再用原 ID 复审；R-001、R-002、R-003、R-005 无需重复立项，随新候选回归。此轮没有发现需要另起 ID 的新增阻断项。上一轮记录的合成可变凭据观察仍无默认宿主影响证据；不扩大账号重试语义。
- 仍需在支持子进程的 runner 复跑默认 `npm run verify` 与带归档参数的校验脚本。未跑洁净 `npm ci`、最低 Node `20.18.1`、跨系统矩阵、真实 DSH 安装/升级/回滚、上游 Google 或真实账号。包入口导入不等于安装或升级成功。
- [审计中的 D-001～D-010](AUDIT-001.md#L44-L59)按既有范围留待后续审批；不把旧双写、登录提交并发、正文总预算、账号轮切与配额问题列成本轮新增阻断。`W-006` 以后尚未授权或交付；本报告不操作 profile、不发布、不合并，也不改原实施报告和共享索引。
