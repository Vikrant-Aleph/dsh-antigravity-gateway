# T-0001 · REVIEW-001 · Phase 2 独立代码审查

**结论：未通过本阶段验收。** `W-005` 要求保持行为不变；内存对照确认，错误响应收尾时取消可改变 401 的终态及 429 的配额标记（R-004）。批准方案要求的文件镜像和登录会话测试接缝也未交付（R-001）。`W-004` 的四个新增用例在重建基线和候选均通过，但凭据与流重放仍有两个断言缺口。无 P0/P1；当前证据不支持估计取消回归的真实触发率。默认 `verify` 的测试子进程因沙箱限制未启动，进程内全量离线用例通过。结论仅适用于 `W-004`～`W-005`，不对 Phase 3–5、集成或发布作验收。

- **轮次与日期**：T-0001 第 1 次独立审查，2026-11-28（UTC+08:00）。只读检查业务源码，新增本报告，不实施修复。
- **生效依据**：[任务索引](../INDEX.md#L1-L9) → [任务页](TASK.md#L3-L8) → [SPEC-001](SPEC-001.md#L43-L55)、[PLAN-001 的 W-004～W-005](PLAN-001.md#L41-L48)、[IMPLEMENTATION-001](IMPLEMENTATION-001.md)。方案页首是送审时的说明；任务页和[交接记录](PROGRESS.md#L44-L52)记载此后仅批准两项。不把 A-01～A-06 的终局设计或 Phase 3 修复作为本次授权。原始批准消息不在仓库，审批范围以当前任务记录为准。任务目录未见其他 `SPEC`、`PLAN`、`IMPLEMENTATION` 版本或 `CHECKPOINT`；[历史架构决策](../../refactoring/DECISIONS.md)及[局部任务归档](../../../TASK.md#L3-L18)只用于理解原契约。

## 1. 基线与候选

- 工作区：`D:\project\dsh-antigravity-gateway`，唯一列出的 worktree，分支 `main`。HEAD、本地 `origin/main` 引用和本地 `v0.2.0` 标签解引用均为 `0228d1a384b637fcce0a4593ad4f9c727ab00af9`；未 fetch，未核验远端现状。暂存区为空，**没有独立候选提交**。
- **实施前基线**：该 HEAD 加既有未提交改动。在临时副本中，恢复四个实现文件为 HEAD 版本，再将适配器原有的默认关闭、动态 getter 两处变更加回；适配器测试只先加回旧的动态/缺省关闭断言。其余旧路径保留当前字节。重建后的 13 个非文档路径内容摘要为 `597eda72cd7d47ae3819b8ded47c5e5c2fef6735`，与[交接记录](PROGRESS.md#L50-L52)一致；随后才叠加四条新测试验证旧行为。未重建实施前整套文档字节。
- **实际候选**：同一 HEAD 加本工作区未提交内容。相对 HEAD：26 个跟踪文件已修改（`+1155/-321`），10 个未跟踪文件；审查开始时 36 个路径的内容摘要为 `03507d5a3645768e76a356272b1c3546e250335a`。其中 19 个非文档路径（`src/`、`tests/`、浏览器入口）的摘要为 `23ec954e64c83d4a03f1263d20436175af5e930e`，与有效报告完全相符。摘要按[进度所载方法](PROGRESS.md#L9-L15)：由 `git diff --name-only HEAD` 和 `git ls-files --others --exclude-standard` 取路径，排序去重，逐个计算文件 SHA-256，再将 `路径 摘要` 送入 `git hash-object --stdin`。本报告不纳入原候选指纹。

| 分层 | 实际变更路径 |
|---|---|
| Phase 2 实现，4 个 | [auth](../../../src/core/auth.ts)、[credentials](../../../src/core/credentials.ts)、[http-client](../../../src/core/transport/http-client.ts)、[adapter](../../../src/dsh/adapter.ts)（只计内部辅助函数、端点回退和重试条件提取，不计旧的自动轮切选项） |
| Phase 2 测试，4 个 | [auth 测试](../../../tests/auth.test.mjs)、[credentials 测试](../../../tests/credentials.test.mjs)、[transport 测试](../../../tests/transport.test.mjs)、[adapter 测试](../../../tests/adapter.test.mjs#L240-L269)（仅新增备用端点用例；[动态及缺省关闭断言](../../../tests/adapter.test.mjs#L835-L875)在实施前基线） |
| 候选携带的其余 11 个非文档路径，非本轮新增 | [client](../../../client.js)、[catalog](../../../src/core/catalog.ts)、[account-service](../../../src/dsh/account-service.ts)、[config](../../../src/dsh/config.ts)、[index](../../../src/index.ts)、[catalog-parser](../../../src/protocol/catalog-parser.ts)、[rpc-contracts](../../../src/shared/rpc-contracts.ts)；[account-service 测试](../../../tests/account-service.test.mjs)、[catalog 测试](../../../tests/catalog.test.mjs)、[client-contract 测试](../../../tests/client-contract.test.mjs)、[index 测试](../../../tests/index.test.mjs) |
| 相对 HEAD 已修改的 7 个文档 | [CHANGELOG](../../../CHANGELOG.md)、[中文 README](../../../README.md)、[英文 README](../../../README.us.md)、[中文 TECHNICAL](../../../TECHNICAL.md)、[英文 TECHNICAL](../../../TECHNICAL.us.md)、旧任务的 [FIXES](../../refactoring/FIXES.md) 和 [PROGRESS](../../refactoring/PROGRESS.md) |
| 原候选的 10 个未跟踪文件 | [根任务归档](../../../TASK.md)、旧任务 [REVIEW-01](../../refactoring/REVIEW-01.md)、[REVIEW-02](../../refactoring/REVIEW-02.md)、[任务索引](../INDEX.md)，以及本任务的 [AUDIT-001](AUDIT-001.md)、[SPEC-001](SPEC-001.md)、[PLAN-001](PLAN-001.md)、[TASK](TASK.md)、[PROGRESS](PROGRESS.md)、[IMPLEMENTATION-001](IMPLEMENTATION-001.md) |

## 2. 验证记录

Windows x64，PowerShell 5.1，Git `2.51.1.windows.1`，Node `24.18.0`、npm `11.16.0`。构建、测试和打包使用临时副本，不复用原仓库 `lib/`，不写原仓库 `node_modules/`。测试仅用合成数据、内存和本机回环。安装的 DSH CLI 清单为 `0.2.2-rc.5`，不是实机安装或运行验证。

| 命令 / 检查 | 独立结果 |
|---|---|
| `git status --short --branch`、`git worktree list`、`git diff --cached --name-status`、`git diff --check HEAD` | 退出 0；无暂存，未见空白错误。对照上述基线摘要，将历史变更与本轮分开。 |
| `npm run verify`（候选临时副本） | **退出 1**。TS / client 检查与构建阶段成功；默认 `node --test` 的 18 个测试文件均在创建测试进程时 `spawn EPERM`，没有运行任何用例，不是 18 个用例断言失败。 |
| `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`；同命令换 `tsconfig.client.json`；`node scripts/clean.mjs`；`node node_modules/typescript/bin/tsc -p tsconfig.json` | 分别退出 0。清理仅针对临时副本的 `lib/`。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'` | 候选及重建基线加候选测试各退出 0；各 18 个文件、165/165 通过，0 失败、取消、跳过、待办。包括四层守卫、入口与 RPC、登录取消、流和既有账户行为。不等于默认测试进程或 CI 矩阵通过。 |
| 重建基线和候选后分别用 `tsc -p tsconfig.json` 编译（候选输出至独立目录）；对照两个输出的 `.d.ts` AST | 编译和对照均退出 0；对照 30 个声明文件，移除私有类成员与注释后无差异。运行时契约另见下表。 |
| 临时副本编译两版传输和适配器；`node parity.mjs`（独立合成对照） | 退出 0：断言两版在 401/429 错误正文收尾的取消窗口确有差异（R-004），并确认抛错访问器的错误分类差异（R-005）。可变凭据的观察见 §5。没有网络调用或改动原工作区。 |
| `node scripts/release-check.mjs --tag v0.2.0`；本地依赖清单与锁版本比较 | 各退出 0。锁内 16 个依赖路径全部存在且包版本匹配；未从 registry 重装，也不以版本对照替代 `npm ci` 的完整性校验。 |
| `npm pack --offline --pack-destination archive --json` | 退出 0，实际执行了 `prepack` 构建；产出 133 项、193526 字节。SHA-256 `691a16fe0e4912a33e8a72bd2b60a200df5727a9099e25f003707ce57bce2a04`，与实施报告记录的制品一致。 |
| `node scripts/release-check.mjs --tag v0.2.0 --archive-dir archive`；从 PowerShell 独立执行 `tar -tzf <tgz>`；`node scripts/release-checksum.mjs archive` 及其 `--verify` | 脚本带归档参数退出 1：内部 `spawnSync tar EPERM`。独立 tar 列表、生成及验证校验和均退出 0。实际包含 JS/声明入口、客户端、patch、双语 locale、图标、详情和双语文档；无任务档案、开发源码/测试/脚本、依赖目录及 npm 缓存。临时制品已清理。首次临时目录路径检查因末尾反斜杠退出 1，未开始构建；规范化目录路径后完成上述验证。 |

[CI](../../../.github/workflows/ci.yml#L3-L52)、[发布流程](../../../.github/workflows/release.yml#L6-L78)、[包清单及 peers](../../../package.json#L39-L122)和[锁文件](../../../package-lock.json)未变更。CI 在 `main` push 与 PR 上以只读权限运行，覆盖 Ubuntu/Windows × Node 22/24；Release 只在 `v*` 标签 push 触发，校验源码身份及归档，只有发布 job 获 `contents: write` 并[拒绝覆盖已有 Release](../../../.github/workflows/release.yml#L104-L134)。本轮没有触发任何工作流。

## 3. 验收矩阵

| 要求 / 基线 | 结论 | 证据及边界 |
|---|---|---|
| `W-004`：先用特征测试锁定既有行为，不删旧覆盖 | 部分满足 | 四个新增用例确实能在未改实现的重建基线上通过；对照未发现本阶段删改旧断言。备用端点用例检查端点顺序、相同凭据、完全相同包体、档位及正常终态；登录用例验证取消、旧账号保留、同一端口重试。v2 宿主侧独立持久化和部分输出后遇可重放错误的断言分别见 R-002/R-003。离线复跑证明基线兼容，不证明实施当时的实际编辑顺序。 |
| `W-005`：凭据与登录内部边界，原行为不变 | 部分满足 | [凭据](../../../src/core/credentials.ts#L130-L159)收拢了 grant 写入和文件操作，[登录](../../../src/core/auth.ts#L222-L301)抽出 `LoginSession`、完成与取消路径；存储优先、v1/v2、回调/取消、旧账号保留等离线特征与源码一致。文件镜像及回调监听仍不可独立替换，见 R-001。 |
| `W-005`：传输、适配器内部所有权与重试 | 未满足行为等价 | [传输](../../../src/core/transport/http-client.ts#L98-L183)共用等待响应头的清理逻辑，保留调用方持有正文及常规 fetch 拒绝映射；抛错访问器是例外（R-005）。[适配器](../../../src/dsh/adapter.ts#L325-L432)抽出失败正文读取、端点回退和重试前置条件；常规 401、429、容量 503、取消、空响应和原模型测试通过，但取消竞争存在差异（R-004）。R-003 是独立的覆盖缺口，不代表已有输出后重放事故。 |
| B-01/B-02/B-07～B-11：宿主入口、RPC、默认值、目录、客户端、分发 | 已有契约离线保留；实际安装未验 | [入口](../../../tests/index.test.mjs)、[账号](../../../tests/account-service.test.mjs)、[客户端](../../../tests/client-contract.test.mjs)、[日志 RPC](../../../tests/log-service.test.mjs)与[目录](../../../tests/catalog.test.mjs)离线用例通过。架构 AST 无反向依赖；客户端加载方式、默认关闭和已保存偏好、5h、命令/RPC 和凭据格式未发生 Phase 2 差异。实包和公共声明已独立核对。 |
| 实施报告与实际候选一致 | 候选可追溯，完成声明须纠正 | 文件范围、指纹、离线结果和制品相符；[实施报告](IMPLEMENTATION-001.md#L11-L19)未注明 W-005 测试接缝未完成，其“不改重试条件与错误分类”也不足以描述 R-004/R-005；末尾错误测试不是可重放错误的证据。由实施者补齐或按经批准的偏差重新交付，审查者不改写原报告。 |

## 4. 发现清单

### R-001 · P2 · W-005 的文件镜像与登录监听测试接缝未交付

- **位置与证据**：[计划 W-005](PLAN-001.md#L47)要求提取服务读写、文件镜像和登录 owner 的最小内部接口，注入合成替身。[CredentialStore](../../../src/core/credentials.ts#L139-L158)提取的是直接调用 `fs` 的固定 helper，[服务读取](../../../src/core/credentials.ts#L219-L235)仍由 store 直接调用现有服务接口。[AuthManager.login](../../../src/core/auth.ts#L222-L245)仍直接创建 `startCallbackServer`；[新测试](../../../tests/auth.test.mjs#L139-L199)替换 store/fetch，但监听和回调是真实回环。宿主服务原有替身仍可用，不把这部分算作缺失。
- **触发、结果及影响**：要在特征测试中独立控制文件镜像读/写/删的返回时刻，或控制监听器绑定和会话释放的顺序时，当前交付仍需实际文件/端口；内部 helper 与会话数据归组没有形成可替换的边界。影响的是 `W-005` 的阶段交付和后续故障验证，不是已证实的新产品故障。根因是提取调用代码后，没有把这两个 I/O 入口接入最小的内部可替换接口；[实施报告](IMPLEMENTATION-001.md#L13-L19)没有把它列为未完成。
- **预期、最小修复及复验**：在同层以最小的内部入口接入可控文件镜像与监听替身，默认实现和公共声明不变；保留真实回环/文件特征测试，用一个合成文件失败和一个可控的绑定/取消时序证明替身实际经过生产控制流。不提前修改双写失败语义或登录提交所有权；若维护者决定保留真实 I/O 测试而不引入接缝，先确认计划偏差，再由实施者更新真实交付记录。复跑离线全量、目标测试和公共声明对照。

### R-002 · P2 · v2 切换用例可用镜像回灌掩盖宿主记录缺失

- **位置与证据**：[凭据测试](../../../tests/credentials.test.mjs#L219-L229)在首次迁移后直接检查服务记录，却在切换后只经双后端 `readVault` 读取服务值。[回退逻辑](../../../src/core/credentials.ts#L219-L246)在服务记录缺失时读取文件，尝试回写，并返回文件结果。
- **触发、结果及影响**：如果 v2 切换后服务记录缺失而文件已正确更新，两次重开断言仍可能都通过；旧的有效但未更新的服务记录会使现有测试失败，缺口只在缺失/回退一侧。影响双后端持久化的回归检测，不是认定当前候选丢数据。根因是断言的读取路径与受验证的回灌行为共用同一镜像。
- **预期、最小修复及复验**：`setActiveAccount` 后在任何服务重读前检查伪服务实际记录，或用不存在的镜像路径做服务单独重开；继续独立检查文件。用合成服务记录验证正常双写为绿、切换后只有文件命中时为红，不触碰真实凭据。

### R-003 · P2 · “输出后不重放”用例没有触发可重放错误

- **位置与证据**：[适配器测试](../../../tests/adapter.test.mjs#L710-L726)注释称覆盖 `AUTH`，实际在文本后送入非法 JSON 并断言 `MALFORMED_RESPONSE`。[流 catch](../../../src/dsh/adapter.ts#L386-L401)只有 `AUTH` / `RATE_LIMIT` 会进入重放或轮切前置条件；非法 JSON 在两者之前即不具备重放资格。
- **触发、结果及影响**：在评估 `canRetryBeforeOutput` 的保护时，即使去掉部分输出判断，该畸形 JSON 用例仍可保持一次请求。`W-004` 要求有可观察的输出后不重放断言，而本用例只证明畸形流不会重试；这不是本轮删除旧覆盖，也不是生产重放回归。根因是夹具错误分类与用例声称验证的分支不同。
- **预期、最小修复及复验**：保留畸形响应测试并修正注释；用合成流覆盖同一种额度错误在输出前和文本输出后的两种结果，显式开启可选轮切并设置可用备份，断言输出前能按既有策略继续，而输出后不发送第二请求、不更换账号且仅有一个失败终态。沿用[现有配额事件映射](../../../src/dsh/stream-assembler.ts#L167-L196)，不引入未经批准的流内 `AUTH` 重放语义。

### R-004 · P2 · 提取失败响应读取后，取消时序改变终态与配额标记

- **位置与根因**：[readStreamFailure](../../../src/dsh/adapter.ts#L85-L91)内部等待 `cancelResponse`，而 [stream](../../../src/dsh/adapter.ts#L325-L343)再等待 helper。相对旧版在 `stream` 内直接等待 `cancelResponse` 后执行分支，多了一次异步续体；它把读取 `signal.aborted` 的边界向后移。
- **触发及证据**：在临时副本对照已重建的 Phase 2 前适配器和候选。构造带合成正文的内存 `Response`，包裹 `body.cancel()`，仍调用原方法，并在第三次连续 `queueMicrotask` 触发同一个 `AbortController`。假 transport 返回该响应；假 auth 记录 `forceRefresh` 并在等待一轮后按信号返回 `ABORTED`；catalog 只记录标记；保持轮切关闭。两版各收到一次 HTTP 尝试。401：基线取凭据两次（第二次强刷）并以 `ABORTED` 结束；候选只取一次，结束为 `AUTH`。429：两版均为 `RATE_LIMIT`；基线调用一次 `markAccountQuotaExhausted`，候选为 0。相同夹具在第 2 次微任务取消未出现这两项差异。对照断言退出 0。
- **影响及预期**：竞态下，用户取消可能被报告成登录问题；已有配额耗尽信号可能不写入目录状态。未用真实宿主测定触发率。W-005 要求维持旧判定、错误传播和状态副作用；这是重构增量造成的行为差异，不要求顺带修复旧的所有取消异常（D-003）。
- **最小修复及复验**：把响应清理到重试决定的等待边界保留在 `stream`，避免异步 helper 在两者之间再加一层等待；保留可纯提取的分类与重试判断。用 401/429 合成响应对照取消前、边界和取消后，断言终态、认证尝试和配额标记；再跑 401/403、429、503 及无输出重试的现有用例。

### R-005 · P3 · POST 输入访问器抛错时丢失 `TRANSPORT` 分类

- **位置与证据**：[AgyTransport.request](../../../src/core/transport/http-client.ts#L126-L137)在调用 helper 前读取 `input.body`，而[错误映射](../../../src/core/transport/http-client.ts#L154-L182)只覆盖 helper 内的异常。旧版在受 try/catch 保护的 fetch 参数构造中读取正文。
- **触发、结果及影响**：在两版编译产物传入同一个会抛错的 `body` 属性访问器，未调用 fetch。基线抛 `TRANSPORT` 并保留原异常为 `cause`；候选直接抛原异常。影响使用异常访问器的直接调用方；仓库现有调用路径传入普通字符串，没有证据表明默认宿主受影响，因此不单独阻断本轮。
- **预期、最小修复及复验**：如保留这条兼容边界，把参数构造纳回 `request` 的错误映射，但不要改变通用 fetch 原始拒绝或 URL 的 `INVALID_REQUEST`；在同一合成输入上断言分类及 `cause`，再复跑普通 POST。若不支持访问器，实施记录应实事求是注明。

## 5. 未验证项与复审范围

- **另一个边缘差异，实际影响未证实**：[适配器](../../../src/dsh/adapter.ts#L407-L416)现在为一组备用端点固定 token。仅在合成凭据对象由注入方原地改写时，对照看到基线的备用端点读取新值、候选沿用原值。默认 [AuthManager 刷新](../../../src/core/auth.ts#L193-L216)构造新对象；没有发现真实调用需要在同组端点间替换已有对象里的 token，不列为新增产品缺陷。
- 默认 `npm run verify` 的测试隔离和带归档参数的发布脚本仍需在支持子进程的正常 runner 复跑。未执行洁净 `npm ci`、Node 20.18.1/22、Ubuntu/Windows 矩阵、registry 分发或签发；也未在隔离 DSH profile 实测旧包安装、覆盖升级、回滚/卸载及主题。未调用 Google、不使用真实账号或触发真实轮切。
- [D-001～D-010](AUDIT-001.md#L44-L59)是已登记的旧债或后续授权项。双存储部分失败、登录提交竞争、总时限、重放与账号/额度状态仍有已知限制；本轮不把它们改列为新增回归或要求提前修复。是否调整这些语义和是否进行实机验证，仍按[方案中的独立审批](PLAN-001.md#L68-L75)处理。
- **建议顺序**：先修 R-004 的取消行为差异；同时完成 R-001，或由有权维护者明确批准范围偏差。再补 R-002/R-003 的正反断言；R-005 不单独卡验收。实施者交付反映真实状态的记录。复审沿用原 ID，重新绑定基线与候选，验证取消窗口、凭据和登录测试接缝、v2 两端写入、输出前后重放；重跑目标用例、全量门禁、公开声明与本地归档验证。不扩大到 Phase 3，不修改现有实施报告和共享索引，也不授权合并或发布。
