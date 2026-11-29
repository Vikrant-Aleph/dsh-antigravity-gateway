# T-0001 · IMPLEMENTATION-002 · Phase 2 审查后重新交付

2026-11-28 · 实施者自检通过，待独立复审。仅适用于 [PLAN-001 W-004～W-005](PLAN-001.md#L46-L47) 和本候选，不等于 Phase 3 授权、Phase 5 最终验收或发布。

## 1. 与历史报告的关系

[REVIEW-001](REVIEW-001.md#L40-L81) 未通过本阶段验收：首次候选没有完成计划原有的文件镜像和监听测试接缝（R-001），错误响应清理新增的异步续体也未维持原行为（R-004）。因此不是补一条测试后沿用旧结论：本轮补齐过审所需的核心交付，并恢复原有行为，重新交付有新指纹的候选。无新增需求、公共设计或数据迁移。

[IMPLEMENTATION-001](IMPLEMENTATION-001.md) 保留原文，仅对应旧候选 `23ec954e64c83d4a03f1263d20436175af5e930e`。其中测试数、当时归档和公开声明对照仍可追溯；本轮不沿用其对 `W-005` 完整性、取消重试和错误分类等价的结论。测试、归档及公共声明已绑定新候选复跑。原 [审查报告](REVIEW-001.md) 仍是旧候选的独立结论，不当作此轮复审。

- 当前未提交候选：`D:\project\dsh-antigravity-gateway`，`main @ 0228d1a384b637fcce0a4593ad4f9c727ab00af9`，同一 worktree。相对 HEAD 的 22 个 `src/`、`tests/`、客户端差异路径内容摘要：`4c29662334974ced90b96b6a48d9fce88f8c399f`（[算法](PROGRESS.md#证据快照)）；其中三条新增路径见下表，历史局部修复仍不计入本次实施。候选未暂存，跨工作区不会自动共享。

## 2. 相对首次交付的修订

| 范围 | 新候选处理 |
|---|---|
| W-005 / R-001 | 新增不从包入口导出的 [凭据文件边界](../../../src/core/credential-file.ts) 和 [监听边界](../../../src/core/login-listener.ts)。[凭据](../../../src/core/credentials.ts)仍决定解析、服务优先和回退，[认证](../../../src/core/auth.ts)仍决定 pending 和取消；默认 I/O 和授权流程不变。两个受控替身测试确认原计划的接缝确实接入生产调用路径。 |
| W-004 / R-002、R-003 | [凭据测试](../../../tests/credentials.test.mjs#L253-L263)先检查实际服务记录，再允许回灌路径读取；[适配器测试](../../../tests/adapter.test.mjs#L710-L795)保留畸形响应并验证相同配额错误在输出前/后的差异。 |
| W-005 / R-004、R-005 | [适配器](../../../src/dsh/adapter.ts#L317-L340)去掉清理和重试判断间新增的异步层，[HTTP](../../../src/core/transport/http-client.ts#L111-L167)在原错误映射中构建私有 POST 参数。加 [取消边界对照](../../../tests/adapter-cancellation.test.mjs) 和 [失败分类测试](../../../tests/transport.test.mjs#L206-L233)，都不接触真实服务。 |

本轮源码范围：修改上述四个原实现文件，新增两个内部模块；测试修改 `auth`、`credentials`、`adapter`、`transport` 四个现有测试文件，新增一个取消边界测试文件。未删除测试、未改 manifest／锁文件／CI／客户端／RPC／凭据格式，未改变真实开关或迁移用户数据。逐项复验及当前状态由 [FIXES](FIXES.md) 维护。

## 3. 验证结果

Windows x64、Node `24.18.0`、npm `11.16.0`、TypeScript `5.9.3`。在唯一命名的临时副本复制本地依赖和本候选文件；清理、编译、测试和实包均不覆盖工作区原来的生成物或依赖。

| 检查 | 实际结果 |
|---|---|
| R-004/R-005 对照：`node --test --test-isolation=none --test-name-pattern='^(401 cancellation\|429 cancellation\|private POST maps)' tests/adapter-cancellation.test.mjs tests/transport.test.mjs` | 原工作区保留的 Phase 2 前生成物：7/7 通过、退出 0；重新编译原送审的适配器和传输：4/7，通过项之外恰有边界两例和访问器一例失败、退出 1；新候选七项通过。未用新增假数据触碰真实服务。 |
| `npm run verify`（临时副本，默认测试隔离） | 退出 1。类型检查和编译通过；19 个测试文件的子进程均 `spawn EPERM`，没有执行用例。不能记作默认流程通过。 |
| `tsc -p tsconfig.json --noEmit`、`tsc -p tsconfig.client.json --noEmit`、`node scripts/clean.mjs`、`tsc -p tsconfig.json`（临时副本） | 分别退出 0；按 AST 排除私有成员及附属注释后，30 个已有声明的公开部分无差异。多出的两个声明对应内部模块，通过包 `exports` 核对不新增公共入口。 |
| `node --test --test-isolation=none --test-reporter=tap 'tests/*.test.mjs'`（新构建） | 19 个测试文件、177 项全通过，0 失败/跳过/取消/TODO，退出 0；含原文件/回环测试、架构约束和所有审查回归。合成负对照见 [FIXES](FIXES.md#修复证据与复审依据)。 |
| `node scripts/release-check.mjs --tag v0.2.0`、`npm pack --offline --pack-destination archive`、`node scripts/release-checksum.mjs archive` 及 `--verify` | 退出 0；真实 prepack 构建，归档 141 项、194235 字节。用 npm 的 tar 模块读实际目录：必需项无缺失、任务/源码/测试/工具/依赖/缓存均未进入包，两个内部运行模块在归档内。SHA256 `09ac77f091ff836f7e5ca5b115624f7bcfae070b613f55b61e8dccd41ef649ff`。不把 tar 核对冒称为跑过带归档参数的发布脚本。临时归档和负对照已清理。 |
| `git diff --check HEAD`、工作区和历史报告校验 | 退出 0，候选指纹核对一致、无暂存。两份历史文件 SHA256 前后一致：[REVIEW-001](REVIEW-001.md) `c37edf59f1e2e057fe1aa0ca4ddc2a6b6e8f230c7bf5be797a5822ed96ba3974`；[IMPLEMENTATION-001](IMPLEMENTATION-001.md) `dec4c4a5d9c86492bf060e31a062964f025509096d85c119237058f944b70b22`。 |

## 4. 回滚、限制与复审

仅逆向撤销本轮相对原审查候选的四个实现文件和两个内部模块增量；撤销接缝时同步撤销依赖它的测试，R-002/R-003 无实现依赖可保留。R-004/R-005 的新测试在退回原候选后应重新报红，不将其删掉来通过门禁。适配器和旧测试包含已归档的用户改动，不整文件恢复到 HEAD，不回滚用户数据。

复审依次校验：候选指纹、两套接缝与公开打包契约，v2 后端独立写入，输出前后轮切及终态，401/429 取消窗口和 POST 错误类型及 `cause`；默认 runner、跨平台最低 Node、洁净 `npm ci`、真实 DSH 安装/升级与 Google 不在本次已验证范围。阶段候选未集成、未发布。Phase 3 的存储部分失败、取消提交所有权、总预算及重试政策仍需单独批准。